use crate::error::AppError;
use serde::Serialize;

#[derive(Serialize)]
pub struct SpotifyInfo {
    pub playing: bool,
    pub track:   String,
    pub artist:  String,
}

// ── Spotify / Now Playing ─────────────────────────────────────────────────────

#[tauri::command(async)]
pub fn get_spotify() -> SpotifyInfo {
    #[cfg(target_os = "windows")]
    if let Some(title) = find_spotify_title_windows() {
        return parse_spotify_title(title);
    }

    #[cfg(target_os = "macos")]
    if let Some(title) = find_spotify_title_macos() {
        return parse_spotify_title(title);
    }

    #[cfg(target_os = "linux")]
    if let Some(title) = find_spotify_title_linux() {
        return parse_spotify_title(title);
    }

    SpotifyInfo { playing: false, track: String::new(), artist: String::new() }
}

// Spotify Web API (PKCE). Logic lives in spotify_api.rs; these are thin wrappers.

fn spotify_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    app.path().app_data_dir().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn spotify_login(app: tauri::AppHandle, client_id: String) -> Result<(), AppError> {
    let dir = spotify_dir(&app).map_err(|e| AppError::io(e).logged("spotify_login"))?;
    crate::spotify_api::login(&dir, &client_id).await.map_err(|e| AppError::failed(e).logged("spotify_login"))
}

#[tauri::command(async)]
pub fn spotify_logout(app: tauri::AppHandle) -> Result<(), AppError> {
    let dir = spotify_dir(&app).map_err(|e| AppError::io(e).logged("spotify_logout"))?;
    crate::spotify_api::logout(&dir);
    Ok(())
}

#[tauri::command(async)]
pub fn spotify_status(app: tauri::AppHandle) -> Result<crate::spotify_api::Status, AppError> {
    let dir = spotify_dir(&app).map_err(|e| AppError::io(e).logged("spotify_status"))?;
    Ok(crate::spotify_api::status(&dir))
}

/// None = not connected (or API error) -> frontend falls back to get_spotify.
#[tauri::command]
pub async fn get_spotify_api(app: tauri::AppHandle) -> Option<crate::spotify_api::NowPlaying> {
    let dir = spotify_dir(&app).ok()?;
    crate::spotify_api::now_playing(&dir).await
}

fn parse_spotify_title(title: String) -> SpotifyInfo {
    if title.contains(" - ") {
        let mut p = title.splitn(2, " - ");
        let artist = p.next().unwrap_or("").trim().to_string();
        let track  = p.next().unwrap_or("").trim().to_string();
        return SpotifyInfo { playing: true, track, artist };
    }
    SpotifyInfo { playing: true, track: title, artist: "Unknown".into() }
}

#[cfg(target_os = "windows")]
fn find_spotify_title_windows() -> Option<String> {
    use std::ptr;
    use winapi::shared::minwindef::{BOOL, LPARAM};
    use winapi::shared::windef::HWND;
    use winapi::um::winuser::{EnumWindows, GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible};
    use winapi::um::processthreadsapi::OpenProcess;
    use winapi::um::psapi::GetModuleBaseNameW;
    use winapi::um::winnt::PROCESS_QUERY_INFORMATION;

    static mut RESULT: Option<String> = None;

    unsafe extern "system" fn cb(hwnd: HWND, _: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) == 0 { return 1; }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        let h = OpenProcess(PROCESS_QUERY_INFORMATION | 0x0010, 0, pid);
        if h.is_null() { return 1; }
        let mut name = [0u16; 260];
        GetModuleBaseNameW(h, ptr::null_mut(), name.as_mut_ptr(), 260);
        let pname = String::from_utf16_lossy(&name).trim_matches('\0').to_lowercase();
        if pname.contains("spotify") {
            let mut title = [0u16; 512];
            let len = GetWindowTextW(hwnd, title.as_mut_ptr(), 512);
            if len > 0 {
                let s = String::from_utf16_lossy(&title[..len as usize]).to_string();
                let skip = ["", "Spotify", "Spotify Premium", "Spotify Free", "GDI+ Window"];
                if !skip.contains(&s.as_str()) { RESULT = Some(s); }
            }
        }
        1
    }

    unsafe { RESULT = None; EnumWindows(Some(cb), 0); RESULT.clone() }
}

/// macOS: query Spotify via AppleScript
#[cfg(target_os = "macos")]
fn find_spotify_title_macos() -> Option<String> {
    let out = std::process::Command::new("osascript")
        .args([
            "-e",
            r#"tell application "Spotify"
                 if player state is playing then
                   set t to name of current track
                   set a to artist of current track
                   return a & " - " & t
                 end if
               end tell"#,
        ])
        .output()
        .ok()?;
    if !out.status.success() { return None; }
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if s.is_empty() { None } else { Some(s) }
}

/// Linux: query Spotify via D-Bus (playerctl preferred, falls back to dbus-send)
#[cfg(target_os = "linux")]
fn find_spotify_title_linux() -> Option<String> {
    // Try playerctl first (most distros have it or it's one apt install away)
    if let Ok(out) = std::process::Command::new("playerctl")
        .args(["--player=spotify", "metadata", "--format", "{{artist}} - {{title}}"])
        .output()
    {
        if out.status.success() {
            let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !s.is_empty() && s != " - " { return Some(s); }
        }
    }
    // Fallback: dbus-send
    let out = std::process::Command::new("dbus-send")
        .args([
            "--print-reply", "--dest=org.mpris.MediaPlayer2.spotify",
            "/org/mpris/MediaPlayer2",
            "org.freedesktop.DBus.Properties.Get",
            "string:org.mpris.MediaPlayer2.Player",
            "string:Metadata",
        ])
        .output()
        .ok()?;
    if !out.status.success() { return None; }
    // Parse the dbus-send output for xesam:title and xesam:artist
    let raw = String::from_utf8_lossy(&out.stdout);
    let title = raw.lines()
        .skip_while(|l| !l.contains("xesam:title"))
        .nth(1)
        .and_then(|l| { let s = l.trim().trim_matches('"'); if s.is_empty() { None } else { Some(s.to_string()) } });
    let artist = raw.lines()
        .skip_while(|l| !l.contains("xesam:artist"))
        .find(|l| l.contains("string"))
        .and_then(|l| { let s = l.trim().trim_matches('"'); if s.is_empty() { None } else { Some(s.to_string()) } });
    match (artist, title) {
        (Some(a), Some(t)) => Some(format!("{a} - {t}")),
        (None, Some(t))    => Some(t),
        _                  => None,
    }
}
