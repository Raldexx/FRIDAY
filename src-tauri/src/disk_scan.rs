//! Storage Analyzer, the Rust side.
//!
//! The window picks a folder (or a whole drive). A scan then runs on its own thread, so the
//! window never freezes, and the window asks for progress every half second. A scan can be
//! cancelled at any moment. It only ever reads: nothing is changed or deleted.
//!
//! The result answers three questions about the scanned folder:
//! - which sub-folders take the most room,
//! - which kinds of files (by extension) take the most room,
//! - which single files are the biggest.
//!
//! Sizes are the sizes the files report (what Explorer shows as "Size"), not the room they
//! take on the disk. Links to other places are skipped, so nothing is counted twice or
//! walked in a circle.

use crate::error::AppError;
use serde::Serialize;
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

/// How many of the biggest files are kept.
const BIGGEST_FILES: usize = 20;
/// How many file types are listed one by one; the rest are added up as "other".
const TOP_TYPES: usize = 10;
/// How many sub-folders are listed.
const MAX_FOLDERS: usize = 100;

// ── Result ────────────────────────────────────────────────────────────────────

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct FolderSize {
    pub name: String,
    pub path: String,
    pub bytes: u64,
    pub files: u64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct TypeSize {
    /// Lower case, without the dot. Empty for files that have no extension.
    pub ext: String,
    pub bytes: u64,
    pub files: u64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct BigFile {
    pub path: String,
    pub bytes: u64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct ScanResult {
    pub root: String,
    pub total_bytes: u64,
    pub total_files: u64,
    /// Sub-folders of the scanned folder, biggest first
    pub folders: Vec<FolderSize>,
    /// Files that lie directly in the scanned folder (not in a sub-folder)
    pub root_files_bytes: u64,
    pub root_files_count: u64,
    /// The biggest file types, biggest first
    pub types: Vec<TypeSize>,
    /// Everything that did not make the list above, added up
    pub other_types_bytes: u64,
    pub other_types_files: u64,
    /// The biggest single files, biggest first
    pub biggest: Vec<BigFile>,
    /// Folders that could not be read (no permission). Their content is not counted.
    pub skipped_folders: u64,
    pub elapsed_ms: u64,
}

// ── The scan itself ───────────────────────────────────────────────────────────

/// Counters the window reads while a scan is running.
#[derive(Default)]
pub(crate) struct Progress {
    pub dirs: AtomicU64,
    pub files: AtomicU64,
    pub bytes: AtomicU64,
}

#[derive(Debug, PartialEq)]
pub(crate) enum ScanStop {
    Cancelled,
    Failed(String),
}

#[derive(Default)]
struct Totals {
    bytes: u64,
    files: u64,
    skipped: u64,
    types: HashMap<String, (u64, u64)>, // extension -> (bytes, files)
    biggest: BinaryHeap<Reverse<(u64, String)>>,
}

impl Totals {
    fn add_file(&mut self, path: &Path, len: u64, progress: &Progress) {
        self.bytes += len;
        self.files += 1;
        progress.files.fetch_add(1, Ordering::Relaxed);
        progress.bytes.fetch_add(len, Ordering::Relaxed);

        let ext = path
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        let slot = self.types.entry(ext).or_insert((0, 0));
        slot.0 += len;
        slot.1 += 1;

        // A small "smallest on top" heap: when it is full, the smallest one drops out
        self.biggest.push(Reverse((len, path.to_string_lossy().to_string())));
        if self.biggest.len() > BIGGEST_FILES {
            self.biggest.pop();
        }
    }
}

/// Adds up everything under `start` (a sub-folder). Returns (bytes, files).
fn walk_folder(
    start: &Path,
    totals: &mut Totals,
    cancel: &AtomicBool,
    progress: &Progress,
) -> Result<(u64, u64), ScanStop> {
    // A list of folders still to visit instead of a function that calls itself, so a very
    // deep folder tree can never overflow the stack.
    let mut pending = vec![start.to_path_buf()];
    let (mut bytes, mut files) = (0u64, 0u64);

    while let Some(dir) = pending.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            totals.skipped += 1;
            continue;
        };
        progress.dirs.fetch_add(1, Ordering::Relaxed);
        for entry in entries.flatten() {
            if cancel.load(Ordering::Relaxed) {
                return Err(ScanStop::Cancelled);
            }
            let Ok(kind) = entry.file_type() else { continue };
            if kind.is_symlink() {
                continue;
            }
            if kind.is_dir() {
                pending.push(entry.path());
            } else if kind.is_file() {
                let Ok(meta) = entry.metadata() else { continue };
                totals.add_file(&entry.path(), meta.len(), progress);
                bytes += meta.len();
                files += 1;
            }
        }
    }
    Ok((bytes, files))
}

pub(crate) fn scan(root: &Path, cancel: &AtomicBool, progress: &Progress) -> Result<ScanResult, ScanStop> {
    let started = Instant::now();
    let meta = std::fs::metadata(root)
        .map_err(|e| ScanStop::Failed(format!("Cannot read {}: {e}", root.display())))?;
    if !meta.is_dir() {
        return Err(ScanStop::Failed("That is not a folder".to_string()));
    }
    let entries = std::fs::read_dir(root)
        .map_err(|e| ScanStop::Failed(format!("Cannot read {}: {e}", root.display())))?;

    let mut totals = Totals::default();
    let mut folders: Vec<FolderSize> = Vec::new();
    let (mut root_files_bytes, mut root_files_count) = (0u64, 0u64);

    for entry in entries.flatten() {
        if cancel.load(Ordering::Relaxed) {
            return Err(ScanStop::Cancelled);
        }
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_symlink() {
            continue;
        }
        let path = entry.path();
        if kind.is_file() {
            let Ok(meta) = entry.metadata() else { continue };
            totals.add_file(&path, meta.len(), progress);
            root_files_bytes += meta.len();
            root_files_count += 1;
        } else if kind.is_dir() {
            let (bytes, files) = walk_folder(&path, &mut totals, cancel, progress)?;
            folders.push(FolderSize {
                name: entry.file_name().to_string_lossy().to_string(),
                path: path.to_string_lossy().to_string(),
                bytes,
                files,
            });
        }
    }

    folders.sort_by(|a, b| b.bytes.cmp(&a.bytes).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    folders.truncate(MAX_FOLDERS);

    let mut types: Vec<TypeSize> = totals
        .types
        .into_iter()
        .map(|(ext, (bytes, files))| TypeSize { ext, bytes, files })
        .collect();
    types.sort_by(|a, b| b.bytes.cmp(&a.bytes).then_with(|| a.ext.cmp(&b.ext)));
    let rest = if types.len() > TOP_TYPES { types.split_off(TOP_TYPES) } else { Vec::new() };

    let mut biggest: Vec<BigFile> = totals
        .biggest
        .into_iter()
        .map(|Reverse((bytes, path))| BigFile { path, bytes })
        .collect();
    biggest.sort_by(|a, b| b.bytes.cmp(&a.bytes).then_with(|| a.path.cmp(&b.path)));

    Ok(ScanResult {
        root: root.to_string_lossy().to_string(),
        total_bytes: totals.bytes,
        total_files: totals.files,
        folders,
        root_files_bytes,
        root_files_count,
        types,
        other_types_bytes: rest.iter().map(|t| t.bytes).sum(),
        other_types_files: rest.iter().map(|t| t.files).sum(),
        biggest,
        skipped_folders: totals.skipped,
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

// ── The running job ───────────────────────────────────────────────────────────

enum JobState {
    Running,
    Done(Box<ScanResult>),
    Cancelled,
    Failed(String),
}

struct Job {
    id: u64,
    root: String,
    cancel: Arc<AtomicBool>,
    progress: Arc<Progress>,
    state: JobState,
}

/// Only one scan is kept: the current one, or the last one that finished.
static JOB: Mutex<Option<Job>> = Mutex::new(None);
static NEXT_ID: AtomicU64 = AtomicU64::new(1);

fn job() -> std::sync::MutexGuard<'static, Option<Job>> {
    JOB.lock().unwrap_or_else(|e| e.into_inner())
}

/// What the window gets when it asks how the scan is going.
#[derive(Serialize, Clone, Debug)]
pub struct ScanStatus {
    /// "idle", "running", "done", "cancelled" or "failed"
    pub state: &'static str,
    pub root: String,
    pub dirs: u64,
    pub files: u64,
    pub bytes: u64,
    pub error: Option<String>,
    pub result: Option<ScanResult>,
}

fn start_scan(path: &str) -> Result<(), AppError> {
    let root = PathBuf::from(path);
    if path.trim().is_empty() || !root.is_dir() {
        return Err(AppError::invalid("Pick a folder or a drive to scan"));
    }

    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let cancel = Arc::new(AtomicBool::new(false));
    let progress = Arc::new(Progress::default());
    {
        let mut slot = job();
        // Starting a new scan stops the one that is still running
        if let Some(old) = slot.as_ref() {
            old.cancel.store(true, Ordering::Relaxed);
        }
        *slot = Some(Job {
            id,
            root: path.to_string(),
            cancel: cancel.clone(),
            progress: progress.clone(),
            state: JobState::Running,
        });
    }

    std::thread::spawn(move || {
        let outcome = scan(&root, &cancel, &progress);
        let state = match outcome {
            Ok(result) => JobState::Done(Box::new(result)),
            Err(ScanStop::Cancelled) => JobState::Cancelled,
            Err(ScanStop::Failed(message)) => {
                crate::applog::error("disk_scan", &message);
                JobState::Failed(message)
            }
        };
        // If a newer scan has replaced this one in the meantime, its result is not wanted
        let mut slot = job();
        if let Some(current) = slot.as_mut() {
            if current.id == id {
                current.state = state;
            }
        }
    });
    Ok(())
}

fn status() -> ScanStatus {
    let slot = job();
    let Some(current) = slot.as_ref() else {
        return ScanStatus { state: "idle", root: String::new(), dirs: 0, files: 0, bytes: 0, error: None, result: None };
    };
    let (state, error, result) = match &current.state {
        JobState::Running => ("running", None, None),
        JobState::Done(result) => ("done", None, Some((**result).clone())),
        JobState::Cancelled => ("cancelled", None, None),
        JobState::Failed(message) => ("failed", Some(message.clone()), None),
    };
    ScanStatus {
        state,
        root: current.root.clone(),
        dirs: current.progress.dirs.load(Ordering::Relaxed),
        files: current.progress.files.load(Ordering::Relaxed),
        bytes: current.progress.bytes.load(Ordering::Relaxed),
        error,
        result,
    }
}

fn cancel_scan() {
    if let Some(current) = job().as_ref() {
        current.cancel.store(true, Ordering::Relaxed);
    }
}

#[tauri::command(async)]
pub fn disk_scan_start(path: String) -> Result<(), AppError> {
    start_scan(&path).map_err(|e| e.logged("disk_scan_start"))
}

#[tauri::command(async)]
pub fn disk_scan_status() -> ScanStatus {
    status()
}

#[tauri::command(async)]
pub fn disk_scan_cancel() {
    cancel_scan();
}

// ── Show in Explorer ──────────────────────────────────────────────────────────

/// Opens a folder in Explorer, or opens the folder of a file with that file selected.
/// Only something that exists can be shown, and a file is never started, only selected.
#[tauri::command(async)]
pub fn disk_reveal(path: String) -> Result<(), AppError> {
    reveal(Path::new(&path)).map_err(|e| e.logged("disk_reveal"))
}

fn reveal(path: &Path) -> Result<(), AppError> {
    if !path.exists() {
        return Err(AppError::invalid("That path no longer exists"));
    }
    show_in_explorer(path)
}

#[cfg(target_os = "windows")]
fn show_in_explorer(path: &Path) -> Result<(), AppError> {
    use std::os::windows::process::CommandExt;
    let mut command = std::process::Command::new("explorer.exe");
    if path.is_dir() {
        command.arg(path);
    } else {
        // Explorer wants this as one piece of text: /select,"C:\some folder\file.txt"
        command.raw_arg(format!("/select,\"{}\"", path.display()));
    }
    command
        .spawn()
        .map(|_| ())
        .map_err(|e| AppError::failed(format!("Could not open Explorer: {e}")))
}

#[cfg(not(target_os = "windows"))]
fn show_in_explorer(_path: &Path) -> Result<(), AppError> {
    Err(AppError::failed("Showing a path in the file manager only works on Windows"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::Duration;

    /// A throwaway folder that deletes itself.
    struct TempDir(PathBuf);
    impl TempDir {
        fn new(tag: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("friday-scan-{}-{}", tag, std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            TempDir(dir)
        }
        fn file(&self, rel: &str, size: usize) {
            let path = self.0.join(rel);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, vec![b'x'; size]).unwrap();
        }
        fn dir(&self, rel: &str) {
            fs::create_dir_all(self.0.join(rel)).unwrap();
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn run(dir: &TempDir) -> ScanResult {
        scan(&dir.0, &AtomicBool::new(false), &Progress::default()).unwrap()
    }

    #[test]
    fn sizes_are_added_up_per_folder_type_and_file() {
        let d = TempDir::new("sizes");
        d.file("a.txt", 10);
        d.file("sub1/b.TXT", 20);
        d.file("sub1/deep/c.bin", 30);
        d.file("sub2/d.txt", 5);
        d.dir("empty");
        let r = run(&d);

        assert_eq!((r.total_bytes, r.total_files), (65, 4));
        assert_eq!((r.root_files_bytes, r.root_files_count), (10, 1));

        let folders: Vec<(&str, u64, u64)> = r.folders.iter().map(|f| (f.name.as_str(), f.bytes, f.files)).collect();
        assert_eq!(folders, [("sub1", 50, 2), ("sub2", 5, 1), ("empty", 0, 0)]);

        // txt and TXT are one type
        let types: Vec<(&str, u64, u64)> = r.types.iter().map(|t| (t.ext.as_str(), t.bytes, t.files)).collect();
        assert_eq!(types, [("txt", 35, 3), ("bin", 30, 1)]);
        assert_eq!((r.other_types_bytes, r.other_types_files), (0, 0));

        let biggest: Vec<u64> = r.biggest.iter().map(|b| b.bytes).collect();
        assert_eq!(biggest, [30, 20, 10, 5]);
        assert!(r.biggest[0].path.ends_with("c.bin"));
        assert_eq!(r.skipped_folders, 0);
    }

    #[test]
    fn files_without_an_extension_have_an_empty_type() {
        let d = TempDir::new("noext");
        d.file("README", 7);
        let r = run(&d);
        assert_eq!(r.types[0].ext, "");
    }

    #[test]
    fn only_the_biggest_types_are_listed_and_the_rest_are_added_up() {
        let d = TempDir::new("types");
        for n in 0..12usize {
            d.file(&format!("f{n}.e{n:02}"), 100 + n);
        }
        let r = run(&d);
        assert_eq!(r.types.len(), TOP_TYPES);
        assert_eq!(r.types[0].ext, "e11"); // 111 bytes, the biggest
        // the two smallest types (100 and 101 bytes) are the "other" group
        assert_eq!((r.other_types_bytes, r.other_types_files), (201, 2));
        let listed: u64 = r.types.iter().map(|t| t.bytes).sum();
        assert_eq!(listed + r.other_types_bytes, r.total_bytes);
    }

    #[test]
    fn only_the_biggest_files_are_kept() {
        let d = TempDir::new("big");
        for n in 0..(BIGGEST_FILES + 5) {
            d.file(&format!("f{n:02}.dat"), n + 1);
        }
        let r = run(&d);
        assert_eq!(r.biggest.len(), BIGGEST_FILES);
        assert_eq!(r.biggest[0].bytes, (BIGGEST_FILES + 5) as u64);
        // the five smallest files (1 to 5 bytes) were dropped
        assert_eq!(r.biggest.last().unwrap().bytes, 6);
    }

    #[test]
    fn an_empty_folder_gives_an_empty_result() {
        let d = TempDir::new("empty");
        let r = run(&d);
        assert_eq!((r.total_bytes, r.total_files), (0, 0));
        assert!(r.folders.is_empty() && r.types.is_empty() && r.biggest.is_empty());
    }

    #[test]
    fn a_cancelled_scan_stops_and_says_so() {
        let d = TempDir::new("cancel");
        d.file("a.txt", 1);
        d.file("sub/b.txt", 1);
        let cancel = AtomicBool::new(true);
        assert_eq!(scan(&d.0, &cancel, &Progress::default()).unwrap_err(), ScanStop::Cancelled);
    }

    #[test]
    fn a_missing_path_or_a_file_is_a_clear_failure() {
        let d = TempDir::new("bad");
        d.file("a.txt", 1);
        let missing = scan(&d.0.join("nope"), &AtomicBool::new(false), &Progress::default()).unwrap_err();
        assert!(matches!(missing, ScanStop::Failed(m) if m.contains("Cannot read")));
        let file = scan(&d.0.join("a.txt"), &AtomicBool::new(false), &Progress::default()).unwrap_err();
        assert_eq!(file, ScanStop::Failed("That is not a folder".to_string()));
    }

    #[test]
    fn progress_counts_what_was_found() {
        let d = TempDir::new("progress");
        d.file("a.txt", 10);
        d.file("sub/b.txt", 20);
        let progress = Progress::default();
        scan(&d.0, &AtomicBool::new(false), &progress).unwrap();
        assert_eq!(progress.files.load(Ordering::Relaxed), 2);
        assert_eq!(progress.bytes.load(Ordering::Relaxed), 30);
        assert_eq!(progress.dirs.load(Ordering::Relaxed), 1); // the sub-folder
    }

    #[cfg(unix)]
    #[test]
    fn links_are_not_followed() {
        let outside = TempDir::new("link-target");
        outside.file("huge.bin", 1000);
        let d = TempDir::new("link");
        d.file("real.txt", 5);
        std::os::unix::fs::symlink(&outside.0, d.0.join("shortcut")).unwrap();
        std::os::unix::fs::symlink(outside.0.join("huge.bin"), d.0.join("file-link")).unwrap();
        let r = run(&d);
        assert_eq!((r.total_bytes, r.total_files), (5, 1));
    }

    #[cfg(unix)]
    #[test]
    fn a_folder_that_cannot_be_read_is_skipped_and_counted() {
        use std::os::unix::fs::PermissionsExt;
        // Root can read everything, so there is nothing to test when running as root
        if running_as_root() {
            return;
        }
        let d = TempDir::new("denied");
        d.file("ok/a.txt", 3);
        d.file("locked/b.txt", 100);
        let locked = d.0.join("locked");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o000)).unwrap();
        let r = run(&d);
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(r.total_bytes, 3);
        assert_eq!(r.skipped_folders, 1);
    }

    #[cfg(unix)]
    fn running_as_root() -> bool {
        std::fs::read_dir("/root").is_ok()
    }

    #[test]
    fn a_background_scan_runs_to_the_end_and_reports_the_result() {
        let d = TempDir::new("job");
        d.file("a.txt", 10);
        d.file("sub/b.bin", 20);

        start_scan(d.0.to_str().unwrap()).unwrap();
        let mut last = status();
        for _ in 0..200 {
            if last.state != "running" {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
            last = status();
        }
        assert_eq!(last.state, "done", "status: {:?}", last);
        assert_eq!(last.files, 2);
        assert_eq!(last.bytes, 30);
        let result = last.result.unwrap();
        assert_eq!(result.total_bytes, 30);
        assert_eq!(result.folders.len(), 1);

        // cancelling after the end changes nothing
        cancel_scan();
        assert_eq!(status().state, "done");
    }

    #[test]
    fn a_scan_needs_a_real_folder() {
        assert!(start_scan("").is_err());
        assert!(start_scan("/friday/no/such/folder").is_err());
        let err = start_scan("   ").unwrap_err();
        assert_eq!(err.to_string(), "Pick a folder or a drive to scan");
    }

    #[test]
    fn revealing_something_that_does_not_exist_is_refused() {
        let err = reveal(Path::new("/friday/no/such/path")).unwrap_err();
        assert_eq!(err.to_string(), "That path no longer exists");
    }
}
