//! Background sampler. One thread reads CPU, RAM, disk, temperatures and network on its
//! own schedule, keeps the last hour in memory and pushes every reading to the window as
//! a `metrics://sample` event. Other modules read from here instead of measuring
//! on their own.

use crate::error::AppError;
use crate::metrics::{sample_now, Sample};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::Emitter;

const EVENT: &str = "metrics://sample";

/// Sent to the window whenever it is hidden to the tray, minimized or shown again.
const VISIBILITY_EVENT: &str = "window://visibility";

/// About one hour at the normal 1 s rate.
const HISTORY_SIZE: usize = 3600;

/// While a game runs: about five hours at the 1 s rate (roughly 2 MB).
const GAME_HISTORY_SIZE: usize = 18_000;

/// sysinfo needs some time between two CPU readings, otherwise the number is meaningless.
const MIN_GAP: Duration = Duration::from_millis(250);

/// While the window is hidden nobody watches the graphs, so sample no faster than this.
const HIDDEN_INTERVAL: Duration = Duration::from_secs(5);

// ── Mode and timing ───────────────────────────────────────────────────────────

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Mode {
    Eco,
    Normal,
    Turbo,
}

impl Mode {
    fn parse(name: &str) -> Result<Mode, String> {
        match name {
            "eco" => Ok(Mode::Eco),
            "normal" => Ok(Mode::Normal),
            "turbo" => Ok(Mode::Turbo),
            other => Err(format!("unknown performance mode: {other}")),
        }
    }
}

/// Same rates the frontend used to poll with (PERF_CONFIG in system.ts).
fn interval_for(mode: Mode, visible: bool) -> Duration {
    let base = match mode {
        Mode::Eco => Duration::from_millis(5000),
        Mode::Normal => Duration::from_millis(1000),
        Mode::Turbo => Duration::from_millis(500),
    };
    if visible { base } else { base.max(HIDDEN_INTERVAL) }
}

// ── History ───────────────────────────────────────────────────────────────────

struct Ring<T> {
    items: VecDeque<T>,
    cap: usize,
}

impl<T: Clone> Ring<T> {
    const fn new(cap: usize) -> Self {
        Ring { items: VecDeque::new(), cap }
    }

    fn push(&mut self, item: T) {
        if self.items.len() == self.cap {
            self.items.pop_front();
        }
        self.items.push_back(item);
    }

    /// Changes how much is kept; when it gets smaller the oldest items go.
    fn set_capacity(&mut self, cap: usize) {
        self.cap = cap;
        while self.items.len() > cap {
            self.items.pop_front();
        }
    }

    /// The newest `n` items, oldest first.
    fn last(&self, n: usize) -> Vec<T> {
        let skip = self.items.len().saturating_sub(n);
        self.items.iter().skip(skip).cloned().collect()
    }
}

// ── Pacing ────────────────────────────────────────────────────────────────────

struct Control {
    mode: Mode,
    visible: bool,
    /// Set when mode or visibility changed, so the sampler stops waiting at once.
    changed: bool,
}

/// Decides when the next sample is due, and lets a mode or visibility change cut the
/// wait short.
struct Pacer {
    ctl: Mutex<Control>,
    wake: Condvar,
}

impl Pacer {
    const fn new() -> Self {
        Pacer {
            ctl: Mutex::new(Control { mode: Mode::Normal, visible: true, changed: false }),
            wake: Condvar::new(),
        }
    }

    /// Blocks until the next sample is due. Returns at once if something changed since
    /// the last call, even if the change came before this call started waiting.
    fn wait(&self) {
        let mut ctl = self.ctl.lock().unwrap_or_else(|e| e.into_inner());
        if !ctl.changed {
            let timeout = interval_for(ctl.mode, ctl.visible);
            ctl = self.wake.wait_timeout(ctl, timeout).unwrap_or_else(|e| e.into_inner()).0;
        }
        ctl.changed = false;
    }

    fn set_mode(&self, mode: Mode) {
        let mut ctl = self.ctl.lock().unwrap_or_else(|e| e.into_inner());
        if ctl.mode != mode {
            ctl.mode = mode;
            ctl.changed = true;
            self.wake.notify_all();
        }
    }

    fn set_visible(&self, visible: bool) {
        let mut ctl = self.ctl.lock().unwrap_or_else(|e| e.into_inner());
        if ctl.visible != visible {
            ctl.visible = visible;
            ctl.changed = true;
            self.wake.notify_all();
        }
    }
}

static PACER: Pacer = Pacer::new();
static HISTORY: Mutex<Ring<Sample>> = Mutex::new(Ring::new(HISTORY_SIZE));

/// Keeps a longer history while a game runs, and the normal hour otherwise.
pub fn set_long_history(long: bool) {
    let cap = if long { GAME_HISTORY_SIZE } else { HISTORY_SIZE };
    HISTORY.lock().unwrap_or_else(|e| e.into_inner()).set_capacity(cap);
}

/// Start the sampler thread. Call once, from `setup`.
pub fn start(app: tauri::AppHandle) {
    let spawned = std::thread::Builder::new().name("metrics-engine".into()).spawn(move || {
        let mut last = Instant::now() - MIN_GAP;
        loop {
            let since = last.elapsed();
            if since < MIN_GAP {
                std::thread::sleep(MIN_GAP - since);
            }
            let sample = sample_now();
            last = Instant::now();

            HISTORY.lock().unwrap_or_else(|e| e.into_inner()).push(sample.clone());
            let _ = app.emit(EVENT, &sample);
            crate::alerts::on_sample(&app, &sample);
            crate::game::on_sample(&app, &sample);

            PACER.wait();
        }
    });
    if let Err(e) = spawned {
        crate::applog::error("engine", &format!("metrics engine could not start: {e}"));
    }
}

// ── Commands ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn metrics_set_mode(mode: String) -> Result<(), AppError> {
    let mode = Mode::parse(&mode).map_err(|e| AppError::invalid(e).logged("metrics_set_mode"))?;
    PACER.set_mode(mode);
    Ok(())
}

#[tauri::command]
pub fn metrics_set_visible(visible: bool) {
    PACER.set_visible(visible);
}

/// The window's last known visibility, as far as Rust is concerned.
static WINDOW_VISIBLE: AtomicBool = AtomicBool::new(true);

/// `true` when `visible` is a change from `last` (and remembers it).
fn visibility_changed(last: &AtomicBool, visible: bool) -> bool {
    last.swap(visible, Ordering::SeqCst) != visible
}

/// Rust hides and shows the window itself (tray icon), so it must not wait for the web page
/// to notice. A hidden window can still report `document.hidden == false`, and then the page
/// keeps polling the process list and Spotify every couple of seconds for nobody.
/// This slows the sampler down and tells the page to pause. Calling it with the same value
/// again does nothing.
pub fn set_window_visible<R: tauri::Runtime>(app: &tauri::AppHandle<R>, visible: bool) {
    if visibility_changed(&WINDOW_VISIBLE, visible) {
        PACER.set_visible(visible);
        crate::webview_memory::follow_visibility(app, visible);
        let _ = app.emit(VISIBILITY_EVENT, visible);
    }
}

/// Every sample taken at or after `since_ms` (Unix milliseconds), oldest first. Used by
/// the Hardware Insights report.
pub fn samples_since(since_ms: u64) -> Vec<Sample> {
    let history = HISTORY.lock().unwrap_or_else(|e| e.into_inner());
    history.items.iter().filter(|s| s.ts_ms >= since_ms).cloned().collect()
}

/// The newest `count` samples, oldest first. The window asks for this when it opens, so
/// the graphs are already filled.
#[tauri::command]
pub fn metrics_history(count: usize) -> Vec<Sample> {
    HISTORY.lock().unwrap_or_else(|e| e.into_inner()).last(count.min(HISTORY_SIZE))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ring_keeps_only_the_newest_items() {
        let mut ring = Ring::new(3);
        for n in 1..=5 {
            ring.push(n);
        }
        assert_eq!(ring.last(10), vec![3, 4, 5]);
    }

    #[test]
    fn ring_capacity_can_grow_and_shrink() {
        let mut ring = Ring::new(2);
        ring.set_capacity(4);
        for n in 1..=4 {
            ring.push(n);
        }
        ring.set_capacity(2);
        assert_eq!(ring.last(10), vec![3, 4]);
        ring.push(5);
        assert_eq!(ring.last(10), vec![4, 5]);
    }

    #[test]
    fn ring_last_returns_oldest_first() {
        let mut ring = Ring::new(10);
        for n in 1..=6 {
            ring.push(n);
        }
        assert_eq!(ring.last(2), vec![5, 6]);
        assert_eq!(ring.last(0), Vec::<i32>::new());
    }

    #[test]
    fn ring_asked_for_more_than_it_has() {
        let mut ring = Ring::new(10);
        ring.push(1);
        assert_eq!(ring.last(60), vec![1]);
    }

    #[test]
    fn a_visibility_change_is_reported_once() {
        let last = AtomicBool::new(true);
        assert!(!visibility_changed(&last, true));   // still visible: nothing to do
        assert!(visibility_changed(&last, false));   // hidden now
        assert!(!visibility_changed(&last, false));  // same again: nothing to do
        assert!(visibility_changed(&last, true));    // shown again
    }

    #[test]
    fn intervals_follow_the_mode() {
        assert_eq!(interval_for(Mode::Eco, true), Duration::from_millis(5000));
        assert_eq!(interval_for(Mode::Normal, true), Duration::from_millis(1000));
        assert_eq!(interval_for(Mode::Turbo, true), Duration::from_millis(500));
    }

    #[test]
    fn hidden_window_never_samples_faster_than_five_seconds() {
        assert_eq!(interval_for(Mode::Turbo, false), HIDDEN_INTERVAL);
        assert_eq!(interval_for(Mode::Normal, false), HIDDEN_INTERVAL);
        // eco is already slower than the limit, so it stays as it is
        assert_eq!(interval_for(Mode::Eco, false), Duration::from_millis(5000));
    }

    #[test]
    fn mode_names_are_parsed_strictly() {
        assert_eq!(Mode::parse("turbo"), Ok(Mode::Turbo));
        assert!(Mode::parse("Turbo").is_err());
        assert!(Mode::parse("").is_err());
    }

    #[test]
    fn a_real_sample_has_sane_values() {
        let sample = sample_now();
        assert!(sample.ts_ms > 0);
        assert!(sample.stats.ram_total_gb > 0.0);
        assert!((0.0..=100.0).contains(&sample.stats.ram_percent));
        assert!(sample.stats.cpu_percent >= 0.0);
    }

    // The pacer tests use their own instance and real (short) waits.

    #[test]
    fn a_change_cuts_the_wait_short() {
        use std::sync::Arc;
        let pacer = Arc::new(Pacer::new());
        pacer.set_mode(Mode::Eco);
        pacer.wait(); // consumes the change from set_mode, returns at once

        let other = Arc::clone(&pacer);
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(150));
            other.set_mode(Mode::Turbo);
        });
        let started = Instant::now();
        pacer.wait(); // eco would wait 5 s
        let waited = started.elapsed();
        assert!(waited >= Duration::from_millis(100), "returned too early: {waited:?}");
        assert!(waited < Duration::from_millis(1500), "was not woken: {waited:?}");
    }

    #[test]
    fn a_change_made_before_waiting_is_not_lost() {
        let pacer = Pacer::new();
        pacer.set_mode(Mode::Eco);
        pacer.wait();
        pacer.set_visible(false);
        let started = Instant::now();
        pacer.wait();
        assert!(started.elapsed() < Duration::from_millis(500));
    }

    #[test]
    fn setting_the_same_value_does_not_wake_anything() {
        let pacer = Pacer::new();
        pacer.set_mode(Mode::Normal); // already Normal
        pacer.set_visible(true);      // already visible
        let started = Instant::now();
        pacer.wait(); // a normal-mode wait is 1 s
        assert!(started.elapsed() >= Duration::from_millis(900));
    }
}
