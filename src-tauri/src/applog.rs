//! A plain text log in the app data folder (`logs/friday.log`).
//!
//! The file is capped: once it passes `MAX_SIZE` it is renamed to `friday.log.1` and a
//! new one is started, and only `BACKUPS` old files are kept. That puts a ceiling of
//! about 1.5 MB on everything the log can ever take up.
//!
//! Times are UTC. Notes, settings and keys are never written here, only what went wrong.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const FILE_NAME: &str = "friday.log";
const MAX_SIZE: u64 = 512 * 1024;
const BACKUPS: usize = 2;
const MAX_MESSAGE_CHARS: usize = 2000;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Level {
    Info,
    Warn,
    Error,
}

impl Level {
    fn label(self) -> &'static str {
        match self {
            Level::Info => "INFO ",
            Level::Warn => "WARN ",
            Level::Error => "ERROR",
        }
    }
}

// ── Formatting ────────────────────────────────────────────────────────────────

/// Days since 1970-01-01 to (year, month, day). Standard civil-calendar arithmetic.
fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + if month <= 2 { 1 } else { 0 };
    (year, month, day)
}

fn utc_stamp(unix_secs: u64) -> String {
    let (y, m, d) = civil_from_days((unix_secs / 86_400) as i64);
    let rest = unix_secs % 86_400;
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", rest / 3600, rest % 3600 / 60, rest % 60)
}

/// One entry is always exactly one line, and never longer than `MAX_MESSAGE_CHARS`.
fn format_line(unix_secs: u64, level: Level, target: &str, message: &str) -> String {
    let flat = message.replace('\r', "").replace('\n', "\\n");
    let msg = if flat.chars().count() > MAX_MESSAGE_CHARS {
        let cut: String = flat.chars().take(MAX_MESSAGE_CHARS).collect();
        format!("{cut}...[cut]")
    } else {
        flat
    };
    format!("{} {} [{}] {}", utc_stamp(unix_secs), level.label(), target, msg)
}

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

// ── The file ──────────────────────────────────────────────────────────────────

struct Logger {
    dir: PathBuf,
    /// `None` only for the moment the file is being rotated.
    file: Option<File>,
    size: u64,
    max: u64,
}

impl Logger {
    fn open(dir: PathBuf, max: u64) -> std::io::Result<Logger> {
        fs::create_dir_all(&dir)?;
        let file = OpenOptions::new().create(true).append(true).open(dir.join(FILE_NAME))?;
        let size = file.metadata().map(|m| m.len()).unwrap_or(0);
        Ok(Logger { dir, file: Some(file), size, max })
    }

    fn write_line(&mut self, line: &str) {
        let bytes = line.len() as u64 + 1;
        if self.size > 0 && self.size + bytes > self.max {
            self.rotate();
        }
        if let Some(file) = self.file.as_mut() {
            if writeln!(file, "{line}").is_ok() {
                self.size += bytes;
            }
        }
    }

    /// friday.log -> friday.log.1 -> friday.log.2, and whatever was in the last slot goes.
    fn rotate(&mut self) {
        self.file = None; // close it first, renaming an open file is not safe everywhere
        let numbered = |n: usize| self.dir.join(format!("{FILE_NAME}.{n}"));
        let _ = fs::remove_file(numbered(BACKUPS));
        for n in (1..BACKUPS).rev() {
            let _ = fs::rename(numbered(n), numbered(n + 1));
        }
        let _ = fs::rename(self.dir.join(FILE_NAME), numbered(1));

        self.file = OpenOptions::new().create(true).append(true).open(self.dir.join(FILE_NAME)).ok();
        self.size = 0;
    }
}

static LOGGER: Mutex<Option<Logger>> = Mutex::new(None);

/// Opens the log and starts recording panics. Call once, from `setup`. If the folder
/// cannot be used the app carries on without a log file.
pub fn init(dir: PathBuf) {
    match Logger::open(dir, MAX_SIZE) {
        Ok(logger) => *LOGGER.lock().unwrap_or_else(|e| e.into_inner()) = Some(logger),
        Err(e) => {
            eprintln!("log file not available: {e}");
            return;
        }
    }
    info("app", &format!("started, version {}", env!("CARGO_PKG_VERSION")));

    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        error("panic", &info.to_string());
        previous(info);
    }));
}

fn write(level: Level, target: &str, message: &str) {
    let line = format_line(now_secs(), level, target, message);
    if cfg!(debug_assertions) {
        eprintln!("{line}");
    }
    if let Some(logger) = LOGGER.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
        logger.write_line(&line);
    }
}

pub fn info(target: &str, message: &str) {
    write(Level::Info, target, message);
}

pub fn warn(target: &str, message: &str) {
    write(Level::Warn, target, message);
}

pub fn error(target: &str, message: &str) {
    write(Level::Error, target, message);
}

// ── Messages from the window ──────────────────────────────────────────────────

/// A broken page can report the same thing in a tight loop. Let a minute's worth through,
/// drop the rest.
struct Budget {
    window_start: Instant,
    used: u32,
}

const BUDGET_WINDOW: Duration = Duration::from_secs(60);
const BUDGET_MAX: u32 = 60;

impl Budget {
    fn allow(&mut self, now: Instant) -> bool {
        if now.duration_since(self.window_start) >= BUDGET_WINDOW {
            self.window_start = now;
            self.used = 0;
        }
        if self.used >= BUDGET_MAX {
            return false;
        }
        self.used += 1;
        true
    }
}

static UI_BUDGET: Mutex<Option<Budget>> = Mutex::new(None);

#[tauri::command]
pub fn log_from_ui(level: String, message: String) {
    let now = Instant::now();
    let mut guard = UI_BUDGET.lock().unwrap_or_else(|e| e.into_inner());
    let budget = guard.get_or_insert(Budget { window_start: now, used: 0 });
    if !budget.allow(now) {
        return;
    }
    drop(guard);

    let level = match level.as_str() {
        "error" => Level::Error,
        "warn" => Level::Warn,
        _ => Level::Info,
    };
    write(level, "ui", &message);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("friday-log-test-{}-{}", std::process::id(), tag));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn timestamps_match_known_dates() {
        assert_eq!(utc_stamp(0), "1970-01-01T00:00:00Z");
        assert_eq!(utc_stamp(1_000_000_000), "2001-09-09T01:46:40Z");
        assert_eq!(utc_stamp(1_709_164_800), "2024-02-29T00:00:00Z"); // leap day
        assert_eq!(utc_stamp(1_709_251_199), "2024-02-29T23:59:59Z");
        assert_eq!(utc_stamp(1_709_251_200), "2024-03-01T00:00:00Z");
        assert_eq!(utc_stamp(4_102_444_800), "2100-01-01T00:00:00Z"); // 2100 is not a leap year
    }

    #[test]
    fn a_line_has_time_level_source_and_message() {
        let line = format_line(0, Level::Warn, "storage", "settings was damaged");
        assert_eq!(line, "1970-01-01T00:00:00Z WARN  [storage] settings was damaged");
    }

    #[test]
    fn an_entry_never_spans_two_lines() {
        let line = format_line(0, Level::Error, "ui", "first\r\nsecond\nthird");
        assert!(!line.contains('\n') && !line.contains('\r'));
        assert!(line.ends_with("first\\nsecond\\nthird"));
    }

    #[test]
    fn very_long_messages_are_cut() {
        let line = format_line(0, Level::Error, "ui", &"x".repeat(5000));
        assert!(line.ends_with("...[cut]"));
        assert!(line.chars().count() < 2100);
    }

    #[test]
    fn rotation_keeps_the_log_small_and_the_newest_lines() {
        let dir = temp_dir("rotate");
        let mut logger = Logger::open(dir.clone(), 200).unwrap();
        for n in 0..60 {
            logger.write_line(&format!("entry number {n:03}"));
        }
        assert!(dir.join("friday.log").exists());
        assert!(dir.join("friday.log.1").exists());
        assert!(dir.join("friday.log.2").exists());
        assert!(!dir.join("friday.log.3").exists());

        let total: u64 = fs::read_dir(&dir).unwrap().filter_map(|e| e.ok()).map(|e| e.metadata().unwrap().len()).sum();
        assert!(total <= 200 * 3, "log grew to {total} bytes");

        let current = fs::read_to_string(dir.join("friday.log")).unwrap();
        assert!(current.contains("entry number 059"));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn an_existing_log_is_appended_to_not_replaced() {
        let dir = temp_dir("append");
        Logger::open(dir.clone(), 10_000).unwrap().write_line("first run");
        Logger::open(dir.clone(), 10_000).unwrap().write_line("second run");
        let text = fs::read_to_string(dir.join("friday.log")).unwrap();
        assert_eq!(text, "first run\nsecond run\n");
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn the_window_may_report_a_limited_number_of_messages_per_minute() {
        let start = Instant::now();
        let mut budget = Budget { window_start: start, used: 0 };
        let allowed = (0..100).filter(|_| budget.allow(start)).count();
        assert_eq!(allowed as u32, BUDGET_MAX);
        // a minute later the budget is back
        assert!(budget.allow(start + BUDGET_WINDOW));
    }
}
