//! Smart Notifications. The metrics engine hands every new sample to `on_sample`; when a
//! value stays above its limit for long enough, a Windows notification is shown.
//!
//! This runs in Rust on purpose: the window is often hidden in the tray, and a hidden
//! window must not be the thing that decides whether you hear about a hot CPU.
//!
//! To avoid noise a value must stay above its limit for `sustain_secs` (a one-second
//! spike is not an alert), and the same alert is not repeated before `cooldown_mins` passed.

use crate::metrics::Sample;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::sync::Mutex;
use tauri_plugin_notification::NotificationExt;

const RECENT_KEEP: usize = 20;

// ── Settings (sent by the window) ─────────────────────────────────────────────

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct Rule {
    pub enabled: bool,
    pub threshold: f32,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct AlertConfig {
    /// Master switch.
    pub enabled: bool,
    pub cpu: Rule,
    pub ram: Rule,
    pub disk: Rule,
    pub temp: Rule,
    pub sustain_secs: u32,
    pub cooldown_mins: u32,
    /// `en`, `tr` or `es`. Anything else falls back to English.
    pub lang: String,
}

impl AlertConfig {
    fn off() -> Self {
        let rule = |threshold| Rule { enabled: true, threshold };
        AlertConfig {
            enabled: false,
            cpu: rule(90.0),
            ram: rule(90.0),
            disk: rule(90.0),
            temp: rule(85.0),
            sustain_secs: 30,
            cooldown_mins: 10,
            lang: "en".into(),
        }
    }

    /// The window is trusted, but a wrong number must not be able to turn every sample
    /// into an alert (threshold 0) or silence the alert for good (cooldown of years).
    fn sanitized(mut self) -> Self {
        let percent = |r: &mut Rule| r.threshold = if r.threshold.is_finite() { r.threshold.clamp(1.0, 100.0) } else { 90.0 };
        percent(&mut self.cpu);
        percent(&mut self.ram);
        percent(&mut self.disk);
        self.temp.threshold = if self.temp.threshold.is_finite() { self.temp.threshold.clamp(40.0, 120.0) } else { 85.0 };
        self.sustain_secs = self.sustain_secs.min(600);
        self.cooldown_mins = self.cooldown_mins.clamp(1, 1440);
        self
    }
}

// ── Deciding when to alert ────────────────────────────────────────────────────

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Cpu,
    Ram,
    Disk,
    Temp,
}

const KINDS: [Kind; 4] = [Kind::Cpu, Kind::Ram, Kind::Disk, Kind::Temp];

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Alert {
    pub kind: Kind,
    pub value: f32,
    pub threshold: f32,
    pub ts_ms: u64,
}

#[derive(Default)]
struct Track {
    /// When the value first went above the limit (and has stayed there since).
    above_since: Option<u64>,
    last_fired: Option<u64>,
}

#[derive(Default)]
pub struct Evaluator {
    tracks: [Track; 4],
}

fn rule_of(cfg: &AlertConfig, kind: Kind) -> &Rule {
    match kind {
        Kind::Cpu => &cfg.cpu,
        Kind::Ram => &cfg.ram,
        Kind::Disk => &cfg.disk,
        Kind::Temp => &cfg.temp,
    }
}

/// The value to compare for this kind, or `None` when it cannot be read. The hotter of
/// the two temperature sensors counts, and a nonsense reading counts as "cannot be read".
fn value_of(s: &Sample, kind: Kind) -> Option<f32> {
    let valid = |t: Option<f32>| t.filter(|v| (1.0..=150.0).contains(v));
    match kind {
        Kind::Cpu => Some(s.stats.cpu_percent),
        Kind::Ram => Some(s.stats.ram_percent),
        Kind::Disk => Some(s.stats.disk_percent as f32),
        Kind::Temp => match (valid(s.stats.cpu_temp), valid(s.stats.gpu_temp)) {
            (Some(a), Some(b)) => Some(a.max(b)),
            (a, b) => a.or(b),
        },
    }
}

impl Evaluator {
    /// Feed one sample, get back the alerts that should be shown now (usually none).
    pub fn feed(&mut self, s: &Sample, cfg: &AlertConfig) -> Vec<Alert> {
        let mut fired = Vec::new();
        for (i, kind) in KINDS.iter().enumerate() {
            let rule = rule_of(cfg, *kind);
            let track = &mut self.tracks[i];

            let value = value_of(s, *kind).filter(|v| v.is_finite());
            let on = cfg.enabled && rule.enabled;
            let above = match value {
                Some(v) if on && v >= rule.threshold => Some(v),
                _ => None,
            };

            let Some(v) = above else {
                // Below the limit, switched off or unreadable: start counting from scratch.
                track.above_since = None;
                if !on {
                    track.last_fired = None;
                }
                continue;
            };

            let since = *track.above_since.get_or_insert(s.ts_ms);
            let held_ms = s.ts_ms.saturating_sub(since);
            let cooled_down = track
                .last_fired
                .map_or(true, |t| s.ts_ms.saturating_sub(t) >= cfg.cooldown_mins as u64 * 60_000);

            if held_ms >= cfg.sustain_secs as u64 * 1000 && cooled_down {
                track.last_fired = Some(s.ts_ms);
                fired.push(Alert { kind: *kind, value: v, threshold: rule.threshold, ts_ms: s.ts_ms });
            }
        }
        fired
    }
}

// ── Text ──────────────────────────────────────────────────────────────────────

/// Title and body of the notification, in the app's language.
pub fn message(alert: &Alert, lang: &str) -> (String, String) {
    let v = alert.value.round() as i32;
    let t = alert.threshold.round() as i32;
    let body = match (lang, alert.kind) {
        ("tr", Kind::Cpu) => format!("CPU kullanımı yüksek: %{v} (sınır %{t})"),
        ("tr", Kind::Ram) => format!("Bellek kullanımı yüksek: %{v} (sınır %{t})"),
        ("tr", Kind::Disk) => format!("Disk neredeyse dolu: %{v} dolu (sınır %{t})"),
        ("tr", Kind::Temp) => format!("Sıcaklık yüksek: {v}°C (sınır {t}°C)"),
        ("es", Kind::Cpu) => format!("Uso de CPU alto: {v}% (límite {t}%)"),
        ("es", Kind::Ram) => format!("Uso de memoria alto: {v}% (límite {t}%)"),
        ("es", Kind::Disk) => format!("Disco casi lleno: {v}% usado (límite {t}%)"),
        ("es", Kind::Temp) => format!("Temperatura alta: {v}°C (límite {t}°C)"),
        (_, Kind::Cpu) => format!("CPU usage is high: {v}% (limit {t}%)"),
        (_, Kind::Ram) => format!("Memory usage is high: {v}% (limit {t}%)"),
        (_, Kind::Disk) => format!("Disk is almost full: {v}% used (limit {t}%)"),
        (_, Kind::Temp) => format!("Temperature is high: {v}°C (limit {t}°C)"),
    };
    ("F.R.I.D.A.Y.".to_string(), body)
}

// ── Live state ────────────────────────────────────────────────────────────────

/// `None` until the window sends its settings, which counts as "off".
static CONFIG: Mutex<Option<AlertConfig>> = Mutex::new(None);
static EVAL: Mutex<Option<Evaluator>> = Mutex::new(None);
static RECENT: Mutex<VecDeque<Alert>> = Mutex::new(VecDeque::new());

fn show(app: &tauri::AppHandle, title: &str, body: &str) {
    if let Err(e) = app.notification().builder().title(title).body(body).show() {
        crate::applog::warn("alerts", &format!("notification could not be shown: {e}"));
    }
}

/// Called by the metrics engine for every sample.
pub fn on_sample(app: &tauri::AppHandle, sample: &Sample) {
    let (alerts, lang) = {
        let cfg = CONFIG.lock().unwrap_or_else(|e| e.into_inner());
        let off = AlertConfig::off();
        let cfg = cfg.as_ref().unwrap_or(&off);
        let mut eval = EVAL.lock().unwrap_or_else(|e| e.into_inner());
        (eval.get_or_insert_with(Evaluator::default).feed(sample, cfg), cfg.lang.clone())
    };

    for alert in alerts {
        let (title, body) = message(&alert, &lang);
        crate::applog::info("alerts", &body);
        show(app, &title, &body);
        let mut recent = RECENT.lock().unwrap_or_else(|e| e.into_inner());
        if recent.len() == RECENT_KEEP {
            recent.pop_front();
        }
        recent.push_back(alert);
    }
}

// ── Commands ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn alerts_set_config(config: AlertConfig) {
    *CONFIG.lock().unwrap_or_else(|e| e.into_inner()) = Some(config.sanitized());
}

/// The last alerts that were shown, newest first.
#[tauri::command]
pub fn alerts_recent() -> Vec<Alert> {
    RECENT.lock().unwrap_or_else(|e| e.into_inner()).iter().rev().cloned().collect()
}

/// Shows a sample notification so the user can check that Windows lets it through
/// (Focus Assist / Do Not Disturb can hide it).
#[tauri::command]
pub fn alerts_send_test(app: tauri::AppHandle, lang: String) {
    let sample = Alert { kind: Kind::Cpu, value: 95.0, threshold: 90.0, ts_ms: 0 };
    let (title, body) = message(&sample, &lang);
    show(&app, &title, &body);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::metrics::{NetworkStats, SystemStats};

    fn sample(ts_ms: u64, cpu: f32) -> Sample {
        Sample {
            ts_ms,
            stats: SystemStats {
                cpu_percent: cpu,
                ram_percent: 10.0,
                ram_used_gb: 1.0,
                ram_total_gb: 16.0,
                disk_percent: 10.0,
                disk_free_gb: 100.0,
                uptime_secs: 1,
                cpu_temp: None,
                gpu_temp: None,
                gpu_percent: None,
                gpu_mem_used_gb: None,
                gpu_mem_total_gb: None,
                battery: None,
            },
            net: NetworkStats { download_bytes: 0, upload_bytes: 0, total_recv_mb: 0.0, total_sent_mb: 0.0 },
        }
    }

    fn on() -> AlertConfig {
        AlertConfig { enabled: true, sustain_secs: 30, cooldown_mins: 10, ..AlertConfig::off() }
    }

    const SEC: u64 = 1000;
    const MIN: u64 = 60 * SEC;

    fn kinds(alerts: &[Alert]) -> Vec<Kind> {
        alerts.iter().map(|a| a.kind).collect()
    }

    #[test]
    fn nothing_happens_while_the_master_switch_is_off() {
        let mut ev = Evaluator::default();
        let cfg = AlertConfig::off();
        for i in 0..100 {
            assert!(ev.feed(&sample(i * SEC, 100.0), &cfg).is_empty());
        }
    }

    #[test]
    fn a_short_spike_is_not_an_alert() {
        let mut ev = Evaluator::default();
        let cfg = on();
        assert!(ev.feed(&sample(0, 99.0), &cfg).is_empty());
        assert!(ev.feed(&sample(10 * SEC, 99.0), &cfg).is_empty());
        // back to normal before 30 s passed
        assert!(ev.feed(&sample(20 * SEC, 20.0), &cfg).is_empty());
        // a new spike starts the count again
        assert!(ev.feed(&sample(25 * SEC, 99.0), &cfg).is_empty());
        assert!(ev.feed(&sample(50 * SEC, 99.0), &cfg).is_empty());
    }

    #[test]
    fn staying_above_the_limit_fires_once_after_the_sustain_time() {
        let mut ev = Evaluator::default();
        let cfg = on();
        assert!(ev.feed(&sample(0, 95.0), &cfg).is_empty());
        assert!(ev.feed(&sample(29 * SEC, 95.0), &cfg).is_empty());
        let fired = ev.feed(&sample(30 * SEC, 96.0), &cfg);
        assert_eq!(kinds(&fired), vec![Kind::Cpu]);
        assert_eq!(fired[0].value, 96.0);
        assert_eq!(fired[0].threshold, 90.0);
    }

    #[test]
    fn the_same_alert_waits_for_the_cooldown() {
        let mut ev = Evaluator::default();
        let cfg = on();
        ev.feed(&sample(0, 95.0), &cfg);
        assert_eq!(ev.feed(&sample(30 * SEC, 95.0), &cfg).len(), 1);
        // still high, but inside the 10 minute cooldown
        assert!(ev.feed(&sample(5 * MIN, 95.0), &cfg).is_empty());
        assert!(ev.feed(&sample(10 * MIN + 29 * SEC, 95.0), &cfg).is_empty());
        // cooldown over and still high: reminded once more
        assert_eq!(ev.feed(&sample(10 * MIN + 30 * SEC, 95.0), &cfg).len(), 1);
    }

    #[test]
    fn the_limit_itself_counts_as_above() {
        let mut ev = Evaluator::default();
        let cfg = AlertConfig { sustain_secs: 0, ..on() };
        assert_eq!(ev.feed(&sample(0, 90.0), &cfg).len(), 1);
    }

    #[test]
    fn a_rule_switched_off_never_fires_but_others_still_do() {
        let mut ev = Evaluator::default();
        let mut cfg = AlertConfig { sustain_secs: 0, ..on() };
        cfg.cpu.enabled = false;
        let mut s = sample(0, 100.0);
        s.stats.ram_percent = 95.0;
        assert_eq!(kinds(&ev.feed(&s, &cfg)), vec![Kind::Ram]);
    }

    #[test]
    fn temperature_uses_the_hotter_sensor() {
        let mut ev = Evaluator::default();
        let cfg = AlertConfig { sustain_secs: 0, ..on() };
        let mut s = sample(0, 10.0);
        s.stats.cpu_temp = Some(60.0);
        s.stats.gpu_temp = Some(88.0);
        let fired = ev.feed(&s, &cfg);
        assert_eq!(kinds(&fired), vec![Kind::Temp]);
        assert_eq!(fired[0].value, 88.0);
    }

    #[test]
    fn unreadable_or_broken_temperature_never_alerts() {
        let mut ev = Evaluator::default();
        let cfg = AlertConfig { sustain_secs: 0, ..on() };
        assert!(ev.feed(&sample(0, 10.0), &cfg).is_empty()); // no sensor
        let mut s = sample(1000, 10.0);
        s.stats.cpu_temp = Some(0.0);
        s.stats.gpu_temp = Some(900.0);
        assert!(ev.feed(&s, &cfg).is_empty());
    }

    #[test]
    fn several_alerts_can_fire_on_the_same_sample() {
        let mut ev = Evaluator::default();
        let cfg = AlertConfig { sustain_secs: 0, ..on() };
        let mut s = sample(0, 99.0);
        s.stats.ram_percent = 99.0;
        s.stats.disk_percent = 99.0;
        assert_eq!(kinds(&ev.feed(&s, &cfg)), vec![Kind::Cpu, Kind::Ram, Kind::Disk]);
    }

    #[test]
    fn turning_alerts_off_and_on_again_starts_clean() {
        let mut ev = Evaluator::default();
        let cfg = AlertConfig { sustain_secs: 0, ..on() };
        assert_eq!(ev.feed(&sample(0, 99.0), &cfg).len(), 1);
        assert!(ev.feed(&sample(SEC, 99.0), &cfg).is_empty()); // cooldown
        ev.feed(&sample(2 * SEC, 99.0), &AlertConfig::off());
        assert_eq!(ev.feed(&sample(3 * SEC, 99.0), &cfg).len(), 1); // not held back by the old cooldown
    }

    #[test]
    fn a_clock_that_jumps_back_does_not_break_anything() {
        let mut ev = Evaluator::default();
        let cfg = on();
        ev.feed(&sample(100 * SEC, 95.0), &cfg);
        assert!(ev.feed(&sample(50 * SEC, 95.0), &cfg).is_empty());
    }

    #[test]
    fn settings_from_the_window_are_clamped() {
        let mut cfg = on();
        cfg.cpu.threshold = 0.0;
        cfg.ram.threshold = f32::NAN;
        cfg.disk.threshold = 5000.0;
        cfg.temp.threshold = 5.0;
        cfg.sustain_secs = 999_999;
        cfg.cooldown_mins = 0;
        let cfg = cfg.sanitized();
        assert_eq!(cfg.cpu.threshold, 1.0);
        assert_eq!(cfg.ram.threshold, 90.0);
        assert_eq!(cfg.disk.threshold, 100.0);
        assert_eq!(cfg.temp.threshold, 40.0);
        assert_eq!(cfg.sustain_secs, 600);
        assert_eq!(cfg.cooldown_mins, 1);
    }

    #[test]
    fn the_window_can_send_its_settings_as_json() {
        let json = r#"{"enabled":true,"cpu":{"enabled":true,"threshold":85},"ram":{"enabled":false,"threshold":90},
            "disk":{"enabled":true,"threshold":95},"temp":{"enabled":true,"threshold":80},
            "sustain_secs":20,"cooldown_mins":5,"lang":"tr"}"#;
        let cfg: AlertConfig = serde_json::from_str(json).unwrap();
        assert!(cfg.enabled && !cfg.ram.enabled);
        assert_eq!((cfg.cpu.threshold, cfg.sustain_secs, cfg.cooldown_mins), (85.0, 20, 5));
        assert_eq!(cfg.lang, "tr");
    }

    #[test]
    fn messages_follow_the_language_and_fall_back_to_english() {
        let a = Alert { kind: Kind::Cpu, value: 94.6, threshold: 90.0, ts_ms: 0 };
        assert_eq!(message(&a, "en").1, "CPU usage is high: 95% (limit 90%)");
        assert_eq!(message(&a, "tr").1, "CPU kullanımı yüksek: %95 (sınır %90)");
        assert_eq!(message(&a, "es").1, "Uso de CPU alto: 95% (límite 90%)");
        assert_eq!(message(&a, "de").1, message(&a, "en").1);
        let t = Alert { kind: Kind::Temp, value: 91.0, threshold: 85.0, ts_ms: 0 };
        assert_eq!(message(&t, "en").1, "Temperature is high: 91°C (limit 85°C)");
    }
}
