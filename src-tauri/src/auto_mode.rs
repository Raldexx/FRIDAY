use crate::active_window::get_active_window;
use crate::metrics::{refresh_processes_throttled, with_sys};

// ── Auto Performance Mode Detection ────────────────────────────────────────────

#[tauri::command(async)]
pub fn get_running_apps() -> Vec<String> {
    with_sys(|st| {
        refresh_processes_throttled(st);
        st.sys.processes()
            .values()
            .map(|p| p.name().to_string_lossy().to_string())
            .collect()
    })
}

/// Heavy apps are matched by their exact process name (lowercase, no ".exe").
/// The old code used `contains()` on every running process, so e.g. an idle Steam
/// service in the background kept forcing Eco mode.
const HEAVY_PROCESSES: &[&str] = &[
    "fortniteclient-win64-shipping", "valorant-win64-shipping", "cs2", "csgo", "dota2",
    "league of legends", "ffxiv_dx11", "ffxiv", "wow", "wow-64", "eldenring", "cyberpunk2077",
    "unrealeditor", "ue4editor", "unity", "blender", "obs64", "obs", "resolve", "acad",
];

/// Launchers and tools that sit idle in the background all day are only counted
/// when their window is the one in front.
const HEAVY_WINDOW_TITLES: &[&str] = &[
    "steam", "epic games launcher", "geforce now", "obs studio", "blender", "autocad",
    "davinci resolve", "unreal engine", "unity",
    "fortnite", "valorant", "counter-strike", "dota 2", "league of legends",
    "final fantasy xiv", "world of warcraft", "elden ring", "cyberpunk",
];

/// Pure decision logic (kept separate so it can be unit-tested).
fn classify_performance_mode(active_window: &str, running_apps: &[String]) -> &'static str {
    let active_window = active_window.to_lowercase();
    if HEAVY_WINDOW_TITLES.iter().any(|t| active_window.contains(t)) {
        return "eco";
    }
    let heavy_running = running_apps.iter().any(|name| {
        let n = name.to_lowercase();
        let n = n.strip_suffix(".exe").unwrap_or(&n);
        HEAVY_PROCESSES.contains(&n)
    });
    if heavy_running { "eco" } else { "normal" }
}

#[tauri::command(async)]
pub fn detect_auto_performance_mode() -> String {
    classify_performance_mode(&get_active_window().unwrap_or_default(), &get_running_apps()).to_string()
}

#[cfg(test)]
mod auto_mode_tests {
    use super::*;
    fn apps(v: &[&str]) -> Vec<String> { v.iter().map(|s| s.to_string()).collect() }

    #[test]
    fn background_launchers_do_not_force_eco() {
        // These used to match through substring search ("steam", "obs", "wow", "lol", "unity")
        let running = apps(&["steamwebhelper.exe", "steamservice.exe", "ObsidianHelper.exe", "Showcase.exe", "protocolhandler.exe", "UnityHub.exe"]);
        assert_eq!(classify_performance_mode("Notepad", &running), "normal");
    }
    #[test]
    fn real_game_process_gives_eco() {
        assert_eq!(classify_performance_mode("", &apps(&["cs2.exe"])), "eco");
        assert_eq!(classify_performance_mode("", &apps(&["Blender.EXE"])), "eco");
        assert_eq!(classify_performance_mode("", &apps(&["eldenring"])), "eco");
    }
    #[test]
    fn launcher_only_counts_when_in_front() {
        assert_eq!(classify_performance_mode("Steam", &apps(&[])), "eco");
        assert_eq!(classify_performance_mode("Steam", &apps(&["steam.exe"])), "eco");
        assert_eq!(classify_performance_mode("Visual Studio Code", &apps(&["steam.exe"])), "normal");
    }
}
