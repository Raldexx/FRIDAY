//! Game detection. The engine calls `on_sample` after every reading; this module looks
//! whether a program from the user's game list is running and tells the window when a
//! game session starts or ends. It lives in Rust because the window stops looking at
//! the programs while it is hidden, which is where it usually is during a game.

use crate::metrics::{refresh_processes_throttled, with_sys, Sample};
use serde::Serialize;
use std::collections::HashSet;
use std::sync::Mutex;
use tauri::Emitter;

const EVENT: &str = "game-state";

/// A game that disappears and comes back within this time is still the same session
/// (some games restart themselves when they switch from launcher to game).
const GRACE_MS: u64 = 6_000;

#[derive(Debug, PartialEq)]
enum Event {
    Started,
    Ended,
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
            self.session = None;
            return Some(Event::Ended);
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
    if let Some(event) = event {
        // Step C (the game report) has to read the history before it shrinks again.
        crate::engine::set_long_history(event == Event::Started);
        let _ = app.emit(EVENT, state);
    }
}

// ── Tauri commands ────────────────────────────────────────────────────────────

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
        assert_eq!(w.update(11000, &running(&[])), Some(Event::Ended));
        assert!(!w.state().running);
    }

    #[test]
    fn an_emptied_list_ends_the_session_and_then_goes_idle() {
        let mut w = watching(&["cs2"]);
        w.update(1000, &running(&["cs2"]));
        w.set_list(&[]);
        assert!(!w.idle());
        assert_eq!(w.update(10000, &running(&["cs2"])), Some(Event::Ended));
        assert!(w.idle());
    }

    #[test]
    fn other_programs_are_not_games() {
        let mut w = watching(&["cs2"]);
        assert_eq!(w.update(1000, &running(&["notepad.exe"])), None);
    }
}
