//! The profile list in the tray menu (right click on the tray icon).
//!
//! The window sends the list whenever it changes (`tray_set_profiles`). Choosing an entry does
//! not change anything here: it only tells the window (event `tray-profile`), which treats it
//! like the user tapping a profile in the window, so there is one set of rules for switching.
//!
//! The profile entries go into the menu that already exists, in front of "Show / Hide" and
//! "Quit", so the menu keeps its tray icon and its event handler. The checks on ids and
//! labels do not need `tauri` and are unit-tested on their own.

use crate::error::AppError;
use serde::Deserialize;
use std::collections::HashSet;
use std::sync::Mutex;
use tauri::{
    menu::{CheckMenuItem, Menu, PredefinedMenuItem},
    Wry,
};

/// The window allows 12 profiles; more would not fit a menu sensibly.
const MAX_PROFILES: usize = 12;
const MAX_LABEL_CHARS: usize = 24;
const MENU_ID_PREFIX: &str = "profile:";
/// The event the window listens for. The payload is the profile id.
pub const EVENT: &str = "tray-profile";

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct TrayProfile {
    pub id: String,
    pub label: String,
}

/// Ids the window makes are letters, digits and dashes. Anything else is left out of the menu.
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// A label for the menu: no control characters, at most 24 characters, never empty.
fn clean_label(label: &str, id: &str) -> String {
    let text: String = label
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .trim()
        .chars()
        .take(MAX_LABEL_CHARS)
        .collect();
    let text = if text.is_empty() { id.to_string() } else { text };
    // In a Windows menu "&" marks a shortcut letter; doubled it shows as a plain "&".
    text.replace('&', "&&")
}

fn menu_id(id: &str) -> String {
    format!("{MENU_ID_PREFIX}{id}")
}

/// The profile id inside a menu item id, if it is one of ours.
pub fn profile_of_menu_id(menu_id: &str) -> Option<&str> {
    menu_id.strip_prefix(MENU_ID_PREFIX).filter(|id| valid_id(id))
}

/// The entries to show: valid ids only, each id once, at most MAX_PROFILES, in the given order.
fn usable(profiles: Vec<TrayProfile>) -> Vec<TrayProfile> {
    let mut seen = HashSet::new();
    profiles
        .into_iter()
        .filter(|p| valid_id(&p.id) && seen.insert(p.id.clone()))
        .take(MAX_PROFILES)
        .collect()
}

pub struct TrayMenu {
    menu: Menu<Wry>,
    items: Mutex<Vec<CheckMenuItem<Wry>>>,
    divider: Mutex<Option<PredefinedMenuItem<Wry>>>,
    active: Mutex<String>,
}

impl TrayMenu {
    pub fn new(menu: Menu<Wry>) -> Self {
        TrayMenu { menu, items: Mutex::new(Vec::new()), divider: Mutex::new(None), active: Mutex::new(String::new()) }
    }

    /// Clicking a check item toggles its tick by itself. Put the ticks back to what the window last said,
    /// so tapping the profile that is already active does not leave it unticked.
    pub fn restore_ticks(&self) {
        let (Ok(items), Ok(active)) = (self.items.lock(), self.active.lock()) else { return };
        let wanted = menu_id(&active);
        for item in items.iter() {
            let _ = item.set_checked(item.id().as_ref() == wanted);
        }
    }
}

// ── Tauri command ─────────────────────────────────────────────────────────────

/// A lock that a crashed thread left poisoned. A function (not a closure) so it fits every kind of lock above.
fn busy<T>(_: std::sync::PoisonError<T>) -> AppError {
    AppError::io("the tray menu is busy")
}

/// Replaces the profile entries of the tray menu. `active_id` gets the tick.
#[tauri::command(async)]
pub fn tray_set_profiles(
    app: tauri::AppHandle,
    state: tauri::State<'_, TrayMenu>,
    profiles: Vec<TrayProfile>,
    active_id: String,
) -> Result<(), AppError> {
    let run = || -> Result<(), AppError> {
        let entries = usable(profiles);
        let mut items = state.items.lock().map_err(busy)?;
        let mut divider = state.divider.lock().map_err(busy)?;
        *state.active.lock().map_err(busy)? = active_id.clone();

        for old in items.drain(..) {
            let _ = state.menu.remove(&old);
        }
        if let Some(old) = divider.take() {
            let _ = state.menu.remove(&old);
        }

        for (position, p) in entries.iter().enumerate() {
            let item = CheckMenuItem::with_id(&app, menu_id(&p.id), clean_label(&p.label, &p.id), true, p.id == active_id, None::<&str>)
                .map_err(|e| AppError::io(e.to_string()))?;
            state.menu.insert(&item, position).map_err(|e| AppError::io(e.to_string()))?;
            items.push(item);
        }
        if !entries.is_empty() {
            let line = PredefinedMenuItem::separator(&app).map_err(|e| AppError::io(e.to_string()))?;
            state.menu.insert(&line, entries.len()).map_err(|e| AppError::io(e.to_string()))?;
            *divider = Some(line);
        }
        Ok(())
    };
    run().map_err(|e| e.logged("tray_set_profiles"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(id: &str, label: &str) -> TrayProfile {
        TrayProfile { id: id.into(), label: label.into() }
    }

    #[test]
    fn ids_the_window_makes_are_valid_and_odd_ones_are_not() {
        for ok in ["standard", "work-2", "custom-12", "a_b", "X1"] {
            assert!(valid_id(ok), "{ok}");
        }
        for bad in ["", "has space", "a:b", "a/b", "../x", "é", &"x".repeat(41)] {
            assert!(!valid_id(bad), "{bad}");
        }
    }

    #[test]
    fn menu_ids_round_trip_and_foreign_ones_are_ignored() {
        assert_eq!(profile_of_menu_id(&menu_id("night")), Some("night"));
        assert_eq!(profile_of_menu_id("show"), None);
        assert_eq!(profile_of_menu_id("quit"), None);
        assert_eq!(profile_of_menu_id("profile:"), None);
        assert_eq!(profile_of_menu_id("profile:a b"), None);
    }

    #[test]
    fn labels_are_trimmed_cut_and_never_empty() {
        assert_eq!(clean_label("  Night  ", "night"), "Night");
        assert_eq!(clean_label("", "night"), "night");
        assert_eq!(clean_label("\n\t", "night"), "night");
        assert_eq!(clean_label("a\u{0}b\nc", "x"), "abc");
        assert_eq!(clean_label(&"x".repeat(60), "x").chars().count(), MAX_LABEL_CHARS);
        assert_eq!(clean_label("Tom & Jerry", "x"), "Tom && Jerry");
        assert_eq!(clean_label("İş Gece", "x"), "İş Gece");
    }

    #[test]
    fn usable_drops_bad_and_repeated_ids_and_keeps_the_order() {
        let got = usable(vec![p("a", "A"), p("bad id", "B"), p("c", "C"), p("a", "again"), p("d", "D")]);
        assert_eq!(got.iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), ["a", "c", "d"]);
        assert_eq!(got[0].label, "A");
    }

    #[test]
    fn usable_stops_at_the_limit() {
        let many: Vec<TrayProfile> = (0..40).map(|i| p(&format!("p{i}"), "x")).collect();
        assert_eq!(usable(many).len(), MAX_PROFILES);
    }
}
