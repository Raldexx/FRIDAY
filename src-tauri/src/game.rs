//! Game detection. The engine calls `on_sample` after every reading; this module looks
//! whether a program from the user's game list is running and tells the window when a
//! game session starts or ends. It lives in Rust because the window stops looking at
//! the programs while it is hidden, which is where it usually is during a game.

use crate::insights::{build_report, Report};
use crate::metrics::{refresh_processes_throttled, with_sys, Sample};
use serde::Serialize;
use std::collections::HashSet;
use std::sync::Mutex;
use tauri::{Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

const EVENT: &str = "game-state";
const REPORT_EVENT: &str = "game-report";

/// A game that disappears and comes back within this time is still the same session
/// (some games restart themselves when they switch from launcher to game).
const GRACE_MS: u64 = 6_000;

#[derive(Debug, PartialEq)]
enum Event {
    Started,
    /// `ended_ms` is when the game was last seen, not when the grace time ran out.
    Ended { name: String, since_ms: u64, ended_ms: u64 },
}

struct Session {
    name: String,
    since_ms: u64,
    last_seen_ms: u64,
}

struct Watch {
    /// Game names as `normalize` writes them.
    list: Vec<String>,
    session: Option<Session>,
}

/// Lower case and without ".exe", the same as `normalizeProcess` in the window.
fn normalize(name: &str) -> String {
    let n = name.trim().to_lowercase();
    n.strip_suffix(".exe").map(str::to_string).unwrap_or(n)
}

impl Watch {
    const fn new() -> Self {
        Watch { list: Vec::new(), session: None }
    }

    fn set_list(&mut self, list: &[String]) {
        self.list = list.iter().map(|n| normalize(n)).filter(|n| !n.is_empty()).collect();
    }

    /// Nothing to look for and nothing to close: the process scan can be skipped.
    fn idle(&self) -> bool {
        self.list.is_empty() && self.session.is_none()
    }

    fn update(&mut self, now_ms: u64, running: &HashSet<String>) -> Option<Event> {
        if let Some(s) = &mut self.session {
            // A game that was taken off the list counts as gone.
            if running.contains(&s.name) && self.list.contains(&s.name) {
                s.last_seen_ms = now_ms;
                return None;
            }
            if now_ms.saturating_sub(s.last_seen_ms) <= GRACE_MS {
                return None;
            }
            let ended = Event::Ended { name: s.name.clone(), since_ms: s.since_ms, ended_ms: s.last_seen_ms };
            self.session = None;
            return Some(ended);
        }
        let name = self.list.iter().find(|n| running.contains(*n))?.clone();
        self.session = Some(Session { name, since_ms: now_ms, last_seen_ms: now_ms });
        Some(Event::Started)
    }

    fn state(&self) -> GameState {
        match &self.session {
            Some(s) => GameState { running: true, name: s.name.clone(), since_ms: s.since_ms },
            None => GameState { running: false, name: String::new(), since_ms: 0 },
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameState {
    running: bool,
    name: String,
    since_ms: u64,
}

static WATCH: Mutex<Watch> = Mutex::new(Watch::new());

fn watch() -> std::sync::MutexGuard<'static, Watch> {
    WATCH.lock().unwrap_or_else(|e| e.into_inner())
}

/// Called by the engine after every sample.
pub fn on_sample(app: &tauri::AppHandle, sample: &Sample) {
    if watch().idle() {
        return;
    }
    // Scan without holding the watch lock, so the commands never wait for the scan.
    let running: HashSet<String> = with_sys(|st| {
        refresh_processes_throttled(st);
        st.sys.processes().values().map(|p| normalize(&p.name().to_string_lossy())).collect()
    });
    let (event, state) = {
        let mut w = watch();
        (w.update(sample.ts_ms, &running), w.state())
    };
    let Some(event) = event else { return };
    match event {
        Event::Started => crate::engine::set_long_history(true),
        Event::Ended { name, since_ms, ended_ms } => {
            // Read the history first: shrinking it drops everything older than an hour.
            let report = session_report(name, since_ms, ended_ms, crate::engine::samples_since(since_ms));
            crate::engine::set_long_history(false);
            let _ = app.emit(REPORT_EVENT, report);
        }
    }
    let _ = app.emit(EVENT, state);
}

/// One finished game session.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameReport {
    name: String,
    started_ms: u64,
    ended_ms: u64,
    report: Report,
}

/// The samples taken while waiting to see whether the game comes back are left out.
fn session_report(name: String, since_ms: u64, ended_ms: u64, mut samples: Vec<Sample>) -> GameReport {
    samples.retain(|s| s.ts_ms >= since_ms && s.ts_ms <= ended_ms);
    let minutes = (ended_ms.saturating_sub(since_ms).div_ceil(60_000)) as u32;
    GameReport { name, started_ms: since_ms, ended_ms, report: build_report(&samples, minutes) }
}

// ── Tauri commands ────────────────────────────────────────────────────────────

/// Shows a system notification, but only when the window cannot be seen. Returns whether
/// it did, so the window knows if it has to say it itself.
#[tauri::command]
pub fn game_notify(app: tauri::AppHandle, body: String) -> bool {
    let seen = app
        .get_webview_window("main")
        .is_some_and(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false));
    if seen {
        return false;
    }
    if let Err(e) = app.notification().builder().title("F.R.I.D.A.Y.").body(body).show() {
        crate::applog::warn("game", &format!("notification could not be shown: {e}"));
    }
    true
}

/// The games to look for. An empty list turns detection off.
#[tauri::command]
pub fn game_set_list(list: Vec<String>) {
    watch().set_list(&list);
}

#[tauri::command]
pub fn game_status() -> GameState {
    watch().state()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn running(names: &[&str]) -> HashSet<String> {
        names.iter().map(|n| normalize(n)).collect()
    }

    fn watching(list: &[&str]) -> Watch {
        let mut w = Watch::new();
        w.set_list(&list.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        w
    }

    #[test]
    fn names_ignore_case_and_exe() {
        let mut w = watching(&["CS2.exe"]);
        assert_eq!(w.update(1000, &running(&["cs2"])), Some(Event::Started));
        assert_eq!(w.state().name, "cs2");
    }

    #[test]
    fn a_short_gap_does_not_split_the_session() {
        let mut w = watching(&["cs2"]);
        w.update(1000, &running(&["cs2"]));
        assert_eq!(w.update(5000, &running(&[])), None);
        assert_eq!(w.update(6000, &running(&["cs2"])), None);
        assert_eq!(w.state().since_ms, 1000);
    }

    #[test]
    fn the_session_ends_after_the_grace_time() {
        let mut w = watching(&["cs2"]);
        w.update(1000, &running(&["cs2"]));
        // one hidden-window step (5 s) is still within the grace time, two are not
        assert_eq!(w.update(6000, &running(&[])), None);
        assert_eq!(w.update(11000, &running(&[])), Some(Event::Ended { name: "cs2".into(), since_ms: 1000, ended_ms: 1000 }));
        assert!(!w.state().running);
    }

    #[test]
    fn an_emptied_list_ends_the_session_and_then_goes_idle() {
        let mut w = watching(&["cs2"]);
        w.update(1000, &running(&["cs2"]));
        w.set_list(&[]);
        assert!(!w.idle());
        assert_eq!(w.update(10000, &running(&["cs2"])), Some(Event::Ended { name: "cs2".into(), since_ms: 1000, ended_ms: 1000 }));
        assert!(w.idle());
    }

    #[test]
    fn other_programs_are_not_games() {
        let mut w = watching(&["cs2"]);
        assert_eq!(w.update(1000, &running(&["notepad.exe"])), None);
    }
}
