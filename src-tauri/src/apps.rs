//! Application Manager, the Rust side.
//!
//! Three jobs live here:
//!
//! 1. The running apps list: the processes that are running now, grouped by program (a
//!    browser with twenty processes is one line). It reads the same process scan the rest
//!    of the app shares, so it adds no extra measuring.
//! 2. The launcher list: every Start Menu shortcut (`.lnk`), so the window can show a
//!    searchable list and start one. Only a shortcut that was found in the Start Menu can
//!    be started, never an arbitrary path the window sends.
//! 3. The startup list: the apps that start with Windows, and a switch for the ones that
//!    belong to the current user. The switch works the way Task Manager does it: nothing is
//!    deleted, a small "approved / disabled" flag is written next to the entry, and
//!    flipping it back restores the entry exactly as it was.
//!
//! The registry part is in `startup_reg.rs` (Windows only). Everything in this file is
//! plain Rust that also runs, and is tested, on any system.

// The startup helpers are only called on Windows; on other systems they are still built
// and tested, so they must not count as unused code there.
#![cfg_attr(not(target_os = "windows"), allow(dead_code))]

use crate::error::AppError;
use crate::metrics::{is_background_process, refresh_processes_throttled, with_sys};
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// How deep the Start Menu folders are searched. Real menus are 2-3 levels deep.
const MAX_DEPTH: usize = 6;
/// A safety ceiling so a strange folder can never make the list huge.
const MAX_APPS: usize = 2000;
/// The running list shows the biggest programs only.
const MAX_RUNNING: usize = 60;

// ── Running apps ──────────────────────────────────────────────────────────────

/// One program that is running, with all of its processes added together.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct RunningApp {
    pub name: String,
    /// How many processes the program is using
    pub count: u32,
    pub cpu_percent: f32,
    pub mem_mb: u64,
    /// Path of the program, used for its icon
    pub exe: Option<String>,
}

/// One process, before grouping.
pub(crate) struct ProcRow {
    pub name: String,
    pub cpu_percent: f32,
    pub mem_bytes: u64,
    pub exe: Option<String>,
}

/// Groups processes by program name (same name in any letter case = same program), adds
/// their CPU and memory together and puts the biggest memory users first.
pub(crate) fn group_running(rows: Vec<ProcRow>) -> Vec<RunningApp> {
    let mut groups: Vec<(RunningApp, u64)> = Vec::new();
    let mut index: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for row in rows {
        let key = row.name.to_lowercase();
        match index.get(&key) {
            Some(&i) => {
                let (app, bytes) = &mut groups[i];
                app.count += 1;
                app.cpu_percent += row.cpu_percent;
                *bytes += row.mem_bytes;
                if app.exe.is_none() {
                    app.exe = row.exe;
                }
            }
            None => {
                index.insert(key, groups.len());
                groups.push((
                    RunningApp {
                        name: row.name,
                        count: 1,
                        cpu_percent: row.cpu_percent,
                        mem_mb: 0,
                        exe: row.exe,
                    },
                    row.mem_bytes,
                ));
            }
        }
    }
    groups.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.name.to_lowercase().cmp(&b.0.name.to_lowercase())));
    groups
        .into_iter()
        .take(MAX_RUNNING)
        .map(|(mut app, bytes)| {
            app.mem_mb = bytes / (1024 * 1024);
            app
        })
        .collect()
}

#[tauri::command(async)]
pub fn apps_running() -> Vec<RunningApp> {
    with_sys(|st| {
        refresh_processes_throttled(st);
        let rows = st
            .sys
            .processes()
            .values()
            .filter(|p| p.exe().is_some()) // processes with no readable program are system internals
            .filter(|p| !is_background_process(&p.name().to_string_lossy()))
            .map(|p| ProcRow {
                name: p.name().to_string_lossy().to_string(),
                cpu_percent: p.cpu_usage(),
                mem_bytes: p.memory(),
                exe: p.exe().map(|e| e.to_string_lossy().to_string()),
            })
            .collect();
        group_running(rows)
    })
}

// ── Launcher ──────────────────────────────────────────────────────────────────

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct LaunchableApp {
    pub name: String,
    pub path: String,
}

/// The two Start Menu "Programs" folders: the user's own first, then the shared one.
/// Without the environment variables (not Windows) the list is empty.
pub(crate) fn start_menu_roots() -> Vec<PathBuf> {
    ["APPDATA", "ProgramData"]
        .iter()
        .filter_map(|var| std::env::var_os(var))
        .map(|base| {
            PathBuf::from(base)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
        })
        .collect()
}

fn is_lnk(path: &Path) -> bool {
    path.extension().map_or(false, |e| e.eq_ignore_ascii_case("lnk"))
}

fn walk_shortcuts(dir: &Path, depth: usize, out: &mut Vec<LaunchableApp>) {
    if depth > MAX_DEPTH || out.len() >= MAX_APPS {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        // file_type() does not follow links, so a linked folder can never cause a loop
        let Ok(kind) = entry.file_type() else { continue };
        let path = entry.path();
        if kind.is_dir() {
            walk_shortcuts(&path, depth + 1, out);
        } else if kind.is_file() && is_lnk(&path) {
            if let Some(name) = path.file_stem().and_then(|s| s.to_str()) {
                out.push(LaunchableApp {
                    name: name.to_string(),
                    path: path.to_string_lossy().to_string(),
                });
            }
        }
    }
}

/// Collects the shortcuts under `roots`. Uninstall shortcuts are left out, a name that
/// appears twice is shown once (the first folder wins), and the result is sorted by name.
pub(crate) fn scan_shortcuts(roots: &[PathBuf]) -> Vec<LaunchableApp> {
    let mut found = Vec::new();
    for root in roots {
        walk_shortcuts(root, 0, &mut found);
    }
    let mut seen = HashSet::new();
    let mut apps: Vec<LaunchableApp> = found
        .into_iter()
        .filter(|a| !a.name.to_lowercase().contains("uninstall"))
        .filter(|a| seen.insert(a.name.to_lowercase()))
        .collect();
    apps.sort_by_key(|a| a.name.to_lowercase());
    apps
}

/// True only for a `.lnk` file that really sits inside one of the Start Menu folders.
fn is_allowed_shortcut(path: &Path, roots: &[PathBuf]) -> bool {
    if !is_lnk(path) {
        return false;
    }
    let Ok(real) = path.canonicalize() else { return false };
    roots
        .iter()
        .filter_map(|root| root.canonicalize().ok())
        .any(|root| real.starts_with(&root))
}

/// Used by the icon reader: is this a shortcut from the Start Menu?
pub(crate) fn is_start_menu_shortcut(path: &Path) -> bool {
    is_allowed_shortcut(path, &start_menu_roots())
}

fn launch(path: &Path, roots: &[PathBuf]) -> Result<(), AppError> {
    if !is_allowed_shortcut(path, roots) {
        return Err(AppError::invalid("That is not a Start Menu shortcut"));
    }
    start_shortcut(path)
}

#[cfg(target_os = "windows")]
fn start_shortcut(path: &Path) -> Result<(), AppError> {
    // Explorer opens a .lnk the same way a double click does. The path goes in as one
    // argument, so spaces and odd characters need no quoting.
    std::process::Command::new("explorer.exe")
        .arg(path)
        .spawn()
        .map(|_| ())
        .map_err(|e| AppError::failed(format!("Could not start {}: {e}", path.display())))
}

#[cfg(not(target_os = "windows"))]
fn start_shortcut(_path: &Path) -> Result<(), AppError> {
    Err(AppError::failed("Starting apps from the Start Menu only works on Windows"))
}

#[tauri::command(async)]
pub fn apps_launchable() -> Vec<LaunchableApp> {
    scan_shortcuts(&start_menu_roots())
}

#[tauri::command(async)]
pub fn apps_launch(path: String) -> Result<(), AppError> {
    launch(Path::new(&path), &start_menu_roots()).map_err(|e| e.logged("apps_launch"))
}

// ── Startup apps ──────────────────────────────────────────────────────────────

/// Where a startup entry lives. The two "user" places can be switched; the two "machine"
/// places belong to every user of the PC, so they are shown but never changed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum StartupSource {
    UserRegistry,
    MachineRegistry,
    UserFolder,
    MachineFolder,
}

/// Windows keeps the on/off flag in one of two places, depending on the entry type.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ApprovedKind {
    /// Entries from the registry "Run" keys.
    Run,
    /// Shortcuts from a Startup folder.
    Folder,
}

impl StartupSource {
    fn as_str(self) -> &'static str {
        match self {
            StartupSource::UserRegistry => "user-registry",
            StartupSource::MachineRegistry => "machine-registry",
            StartupSource::UserFolder => "user-folder",
            StartupSource::MachineFolder => "machine-folder",
        }
    }

    fn parse(text: &str) -> Option<Self> {
        match text {
            "user-registry" => Some(StartupSource::UserRegistry),
            "machine-registry" => Some(StartupSource::MachineRegistry),
            "user-folder" => Some(StartupSource::UserFolder),
            "machine-folder" => Some(StartupSource::MachineFolder),
            _ => None,
        }
    }

    fn can_toggle(self) -> bool {
        matches!(self, StartupSource::UserRegistry | StartupSource::UserFolder)
    }

    pub(crate) fn approved_kind(self) -> ApprovedKind {
        match self {
            StartupSource::UserRegistry | StartupSource::MachineRegistry => ApprovedKind::Run,
            StartupSource::UserFolder | StartupSource::MachineFolder => ApprovedKind::Folder,
        }
    }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct StartupEntry {
    /// `<source>|<name>`, handed back unchanged to switch the entry.
    pub id: String,
    pub name: String,
    pub command: String,
    pub source: String,
    pub enabled: bool,
    pub can_toggle: bool,
}

/// The flag is 12 bytes. An even first byte (02 or 06) means "on", an odd one (03) means
/// "off". No flag at all means "on", which is what Windows does too.
pub(crate) fn approved_is_enabled(flag: &[u8]) -> bool {
    flag.first().map_or(true, |b| b % 2 == 0)
}

/// Builds the flag to write. "On" is 02 followed by zeros. "Off" is 03 followed by the
/// time it was switched off (a Windows FILETIME), the same as Task Manager writes.
pub(crate) fn approved_flag(enabled: bool, filetime: u64) -> Vec<u8> {
    let mut flag = vec![0u8; 12];
    if enabled {
        flag[0] = 2;
    } else {
        flag[0] = 3;
        flag[4..12].copy_from_slice(&filetime.to_le_bytes());
    }
    flag
}

/// Now as a FILETIME: 100 ns steps since 1601. (Unix time starts 11,644,473,600 s later.)
pub(crate) fn filetime_now() -> u64 {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    (secs + 11_644_473_600) * 10_000_000
}

/// Registry text comes as UTF-16 bytes with a zero at the end. Turns it into a String.
pub(crate) fn utf16_bytes_to_string(bytes: &[u8]) -> String {
    let units: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
        .take_while(|&unit| unit != 0)
        .collect();
    String::from_utf16_lossy(&units)
}

fn entry_id(source: StartupSource, name: &str) -> String {
    format!("{}|{}", source.as_str(), name)
}

fn parse_id(id: &str) -> Option<(StartupSource, &str)> {
    let (source, name) = id.split_once('|')?;
    if name.is_empty() {
        return None;
    }
    Some((StartupSource::parse(source)?, name))
}

pub(crate) fn make_entry(
    source: StartupSource,
    name: String,
    command: String,
    flag: Option<&[u8]>,
) -> StartupEntry {
    StartupEntry {
        id: entry_id(source, &name),
        name,
        command,
        source: source.as_str().to_string(),
        enabled: flag.map_or(true, approved_is_enabled),
        can_toggle: source.can_toggle(),
    }
}

/// The two Startup folders: the user's own and the shared one.
pub(crate) fn startup_folders() -> Vec<(StartupSource, PathBuf)> {
    let mut folders = Vec::new();
    for (var, source, last) in [
        ("APPDATA", StartupSource::UserFolder, "Startup"),
        ("ProgramData", StartupSource::MachineFolder, "StartUp"),
    ] {
        if let Some(base) = std::env::var_os(var) {
            folders.push((
                source,
                PathBuf::from(base)
                    .join("Microsoft")
                    .join("Windows")
                    .join("Start Menu")
                    .join("Programs")
                    .join(last),
            ));
        }
    }
    folders
}

/// The files in a Startup folder as (file name, full path). Folders and the hidden
/// `desktop.ini` that Windows puts there are not startup apps.
pub(crate) fn list_folder_files(dir: &Path) -> Vec<(String, String)> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut files: Vec<(String, String)> = entries
        .flatten()
        .filter(|e| e.file_type().map_or(false, |t| t.is_file()))
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            if name.eq_ignore_ascii_case("desktop.ini") {
                return None;
            }
            Some((name, e.path().to_string_lossy().to_string()))
        })
        .collect();
    files.sort_by_key(|(name, _)| name.to_lowercase());
    files
}

#[cfg(target_os = "windows")]
fn collect_startup() -> Vec<StartupEntry> {
    use crate::startup_reg::{read_approved, run_values, Hive};

    let mut entries = Vec::new();
    let registry_places = [
        (StartupSource::UserRegistry, Hive::User, false),
        (StartupSource::MachineRegistry, Hive::Machine, false),
        // 32-bit programs register in a separate part of the machine registry
        (StartupSource::MachineRegistry, Hive::Machine, true),
    ];
    for (source, hive, wow32) in registry_places {
        for (name, command) in run_values(hive, wow32) {
            let flag = read_approved(source.approved_kind(), &name);
            entries.push(make_entry(source, name, command, flag.as_deref()));
        }
    }
    for (source, dir) in startup_folders() {
        for (name, path) in list_folder_files(&dir) {
            let flag = read_approved(source.approved_kind(), &name);
            entries.push(make_entry(source, name, path, flag.as_deref()));
        }
    }

    // The same id twice (a name in both registry views) is shown once
    let mut seen = HashSet::new();
    entries.retain(|e| seen.insert(e.id.clone()));
    entries.sort_by_key(|e| e.name.to_lowercase());
    entries
}

#[cfg(not(target_os = "windows"))]
fn collect_startup() -> Vec<StartupEntry> {
    Vec::new()
}

#[cfg(target_os = "windows")]
fn write_flag(source: StartupSource, name: &str, enabled: bool) -> Result<(), AppError> {
    crate::startup_reg::write_approved(
        source.approved_kind(),
        name,
        &approved_flag(enabled, filetime_now()),
    )
    .map_err(AppError::failed)
}

#[cfg(not(target_os = "windows"))]
fn write_flag(_source: StartupSource, _name: &str, _enabled: bool) -> Result<(), AppError> {
    Err(AppError::failed("Startup apps can only be managed on Windows"))
}

fn set_startup(id: &str, enabled: bool) -> Result<(), AppError> {
    let (source, name) = parse_id(id).ok_or_else(|| AppError::invalid("Unknown startup entry"))?;
    if !source.can_toggle() {
        return Err(AppError::invalid(
            "This entry belongs to every user of the PC, so it can only be viewed here",
        ));
    }
    // Only an entry that really exists right now can be switched
    if !collect_startup().iter().any(|e| e.id == id) {
        return Err(AppError::invalid("That startup entry no longer exists"));
    }
    write_flag(source, name, enabled)
}

#[tauri::command(async)]
pub fn apps_startup_list() -> Vec<StartupEntry> {
    collect_startup()
}

#[tauri::command(async)]
pub fn apps_startup_set(id: String, enabled: bool) -> Result<(), AppError> {
    set_startup(&id, enabled).map_err(|e| e.logged("apps_startup_set"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// A throwaway folder that deletes itself.
    struct TempDir(PathBuf);
    impl TempDir {
        fn new(tag: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("friday-apps-{}-{}", tag, std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            TempDir(dir)
        }
        fn touch(&self, rel: &str) {
            let path = self.0.join(rel);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, b"x").unwrap();
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn row(name: &str, cpu: f32, mb: u64, exe: Option<&str>) -> ProcRow {
        ProcRow { name: name.into(), cpu_percent: cpu, mem_bytes: mb * 1024 * 1024, exe: exe.map(String::from) }
    }

    #[test]
    fn processes_of_one_program_become_one_line() {
        let apps = group_running(vec![
            row("chrome.exe", 1.5, 300, Some("C:\\chrome.exe")),
            row("Code.exe", 0.5, 400, None),
            row("Chrome.exe", 2.0, 200, None),
            row("chrome.exe", 0.0, 100, None),
        ]);
        assert_eq!(apps.len(), 2);
        // chrome: 600 MB in 3 processes, so it comes before Code (400 MB)
        assert_eq!(apps[0].name, "chrome.exe");
        assert_eq!(apps[0].count, 3);
        assert_eq!(apps[0].mem_mb, 600);
        assert!((apps[0].cpu_percent - 3.5).abs() < 0.001);
        assert_eq!(apps[0].exe.as_deref(), Some("C:\\chrome.exe"));
        assert_eq!(apps[1].name, "Code.exe");
        assert_eq!(apps[1].count, 1);
    }

    #[test]
    fn the_icon_path_comes_from_the_first_process_that_has_one() {
        let apps = group_running(vec![row("a.exe", 0.0, 1, None), row("a.exe", 0.0, 1, Some("C:\\a.exe"))]);
        assert_eq!(apps[0].exe.as_deref(), Some("C:\\a.exe"));
    }

    #[test]
    fn the_running_list_is_capped_and_equal_sizes_sort_by_name() {
        let many: Vec<ProcRow> = (0..100).map(|i| row(&format!("app{i:03}.exe"), 0.0, 10, None)).collect();
        let apps = group_running(many);
        assert_eq!(apps.len(), MAX_RUNNING);
        assert_eq!(apps[0].name, "app000.exe");
        assert!(group_running(Vec::new()).is_empty());
    }

    fn names(apps: &[LaunchableApp]) -> Vec<&str> {
        apps.iter().map(|a| a.name.as_str()).collect()
    }

    #[test]
    fn shortcuts_are_found_in_subfolders_and_sorted() {
        let dir = TempDir::new("scan");
        dir.touch("Zoom.lnk");
        dir.touch("Office/Word.LNK");
        dir.touch("Office/Notes.txt");
        dir.touch("alpha.lnk");
        let apps = scan_shortcuts(&[dir.0.clone()]);
        assert_eq!(names(&apps), ["alpha", "Word", "Zoom"]);
    }

    #[test]
    fn uninstall_shortcuts_are_left_out() {
        let dir = TempDir::new("uninst");
        dir.touch("Tool/Uninstall Tool.lnk");
        dir.touch("Tool/Tool.lnk");
        assert_eq!(names(&scan_shortcuts(&[dir.0.clone()])), ["Tool"]);
    }

    #[test]
    fn a_name_in_two_folders_shows_once_and_the_first_folder_wins() {
        let user = TempDir::new("dup-user");
        let machine = TempDir::new("dup-machine");
        user.touch("Chrome.lnk");
        machine.touch("chrome.lnk");
        machine.touch("Edge.lnk");
        let apps = scan_shortcuts(&[user.0.clone(), machine.0.clone()]);
        assert_eq!(names(&apps), ["Chrome", "Edge"]);
        assert!(apps[0].path.starts_with(user.0.to_str().unwrap()));
    }

    #[test]
    fn a_missing_folder_gives_an_empty_list() {
        assert!(scan_shortcuts(&[PathBuf::from("/friday/no/such/folder")]).is_empty());
    }

    #[test]
    fn only_a_shortcut_inside_the_start_menu_can_be_launched() {
        let menu = TempDir::new("menu");
        let outside = TempDir::new("outside");
        menu.touch("App.lnk");
        menu.touch("Readme.txt");
        outside.touch("Evil.lnk");
        let roots = [menu.0.clone()];

        assert!(is_allowed_shortcut(&menu.0.join("App.lnk"), &roots));
        // wrong type, wrong place, missing file, and a path that climbs out of the menu
        assert!(!is_allowed_shortcut(&menu.0.join("Readme.txt"), &roots));
        assert!(!is_allowed_shortcut(&outside.0.join("Evil.lnk"), &roots));
        assert!(!is_allowed_shortcut(&menu.0.join("Missing.lnk"), &roots));
        let sneaky = menu.0.join("..").join(outside.0.file_name().unwrap()).join("Evil.lnk");
        assert!(!is_allowed_shortcut(&sneaky, &roots));

        let err = launch(&outside.0.join("Evil.lnk"), &roots).unwrap_err();
        assert_eq!(err.to_string(), "That is not a Start Menu shortcut");
    }

    #[test]
    fn the_on_off_flag_is_read_the_way_windows_writes_it() {
        assert!(approved_is_enabled(&[2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
        assert!(approved_is_enabled(&[6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
        assert!(!approved_is_enabled(&[3, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]));
        // no flag means on
        assert!(approved_is_enabled(&[]));
    }

    #[test]
    fn the_flag_we_write_reads_back_correctly() {
        let on = approved_flag(true, 123);
        let off = approved_flag(false, 0x0102_0304_0506_0708);
        assert_eq!(on, vec![2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        assert_eq!(off, vec![3, 0, 0, 0, 8, 7, 6, 5, 4, 3, 2, 1]);
        assert!(approved_is_enabled(&on));
        assert!(!approved_is_enabled(&off));
    }

    #[test]
    fn the_filetime_is_after_the_year_2020() {
        // 2020-01-01 as a FILETIME is 132_223_104_000_000_000
        assert!(filetime_now() > 132_223_104_000_000_000);
    }

    #[test]
    fn registry_text_is_cut_at_the_zero() {
        let bytes: Vec<u8> = "C:\\Tools\\app.exe -x\0junk"
            .encode_utf16()
            .flat_map(|u| u.to_le_bytes())
            .collect();
        assert_eq!(utf16_bytes_to_string(&bytes), "C:\\Tools\\app.exe -x");
        assert_eq!(utf16_bytes_to_string(&[]), "");
    }

    #[test]
    fn an_entry_is_on_without_a_flag_and_machine_entries_cannot_be_switched() {
        let user = make_entry(StartupSource::UserRegistry, "Steam".into(), "steam.exe".into(), None);
        assert!(user.enabled && user.can_toggle);
        assert_eq!(user.id, "user-registry|Steam");

        let machine = make_entry(
            StartupSource::MachineRegistry,
            "Driver".into(),
            "drv.exe".into(),
            Some(&[3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
        );
        assert!(!machine.enabled && !machine.can_toggle);
    }

    #[test]
    fn an_id_is_split_on_the_first_bar_only() {
        let (source, name) = parse_id("user-folder|Odd|Name.lnk").unwrap();
        assert_eq!(source, StartupSource::UserFolder);
        assert_eq!(name, "Odd|Name.lnk");
        assert!(parse_id("nonsense|x").is_none());
        assert!(parse_id("user-registry|").is_none());
        assert!(parse_id("no-bar").is_none());
    }

    #[test]
    fn the_flag_place_depends_on_the_entry_type() {
        assert_eq!(StartupSource::UserRegistry.approved_kind(), ApprovedKind::Run);
        assert_eq!(StartupSource::MachineRegistry.approved_kind(), ApprovedKind::Run);
        assert_eq!(StartupSource::UserFolder.approved_kind(), ApprovedKind::Folder);
        assert_eq!(StartupSource::MachineFolder.approved_kind(), ApprovedKind::Folder);
    }

    #[test]
    fn switching_a_machine_entry_or_a_bad_id_is_refused() {
        let err = set_startup("machine-registry|Driver", false).unwrap_err();
        assert!(err.to_string().contains("every user"), "got: {err}");
        let err = set_startup("garbage", true).unwrap_err();
        assert_eq!(err.to_string(), "Unknown startup entry");
    }

    #[test]
    fn startup_folder_files_skip_desktop_ini_and_folders() {
        let dir = TempDir::new("startup");
        dir.touch("b.lnk");
        dir.touch("A.lnk");
        dir.touch("desktop.ini");
        dir.touch("Sub/inner.lnk");
        let files = list_folder_files(&dir.0);
        let found: Vec<&str> = files.iter().map(|(n, _)| n.as_str()).collect();
        assert_eq!(found, ["A.lnk", "b.lnk"]);
    }
}
