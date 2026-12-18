use std::collections::HashMap;
use std::sync::Mutex;

// ── Process icons ─────────────────────────────────────────────────────────────

static ICON_CACHE: Mutex<Option<HashMap<String, Option<String>>>> = Mutex::new(None);

/// PNG data-URL of an app's icon (Windows only, `None` elsewhere or on failure).
/// Cached per exe path, so each icon is extracted only once.
#[tauri::command]
pub async fn get_process_icon(exe: String) -> Option<String> {
    cached_icon(exe, extract_icon).await
}

/// Same for a Start Menu shortcut (the Application Manager's launcher list). Only a
/// shortcut that really sits in the Start Menu is read, any other path gets `None`.
#[tauri::command]
pub async fn get_shortcut_icon(path: String) -> Option<String> {
    if !crate::apps::is_start_menu_shortcut(std::path::Path::new(&path)) { return None; }
    cached_icon(path, extract_shortcut_icon).await
}

async fn cached_icon(key: String, extract: fn(&str) -> Option<String>) -> Option<String> {
    let cached = ICON_CACHE.lock().unwrap_or_else(|e| e.into_inner()).as_ref().and_then(|m| m.get(&key).cloned());
    if let Some(hit) = cached { return hit; }

    let path = key.clone();
    let icon = tauri::async_runtime::spawn_blocking(move || extract(&path)).await.ok().flatten();
    ICON_CACHE.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new).insert(key, icon.clone());
    icon
}

#[cfg(target_os = "windows")]
fn extract_icon(exe: &str) -> Option<String> {
    let path = std::path::Path::new(exe);
    if !path.is_file() || !path.extension().map_or(false, |e| e.eq_ignore_ascii_case("exe")) { return None; }
    icon_from_path(exe)
}

#[cfg(target_os = "windows")]
fn extract_shortcut_icon(path: &str) -> Option<String> {
    icon_from_path(path)
}

#[cfg(target_os = "windows")]
fn icon_from_path(file: &str) -> Option<String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    // The path goes in through an environment variable, never into the script text,
    // so odd characters in a file name can not break (or inject into) the script.
    let script = "Add-Type -AssemblyName System.Drawing; \
        $i=[System.Drawing.Icon]::ExtractAssociatedIcon($env:FRIDAY_ICON_PATH); \
        if($i){$m=New-Object IO.MemoryStream; $i.ToBitmap().Save($m,[System.Drawing.Imaging.ImageFormat]::Png); [Convert]::ToBase64String($m.ToArray())}";
    let out = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .env("FRIDAY_ICON_PATH", file)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    let b64 = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let looks_ok = out.status.success()
        && !b64.is_empty()
        && b64.len() < 200_000
        && b64.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'+' || c == b'/' || c == b'=');
    if looks_ok { Some(format!("data:image/png;base64,{b64}")) } else { None }
}

#[cfg(not(target_os = "windows"))]
fn extract_icon(_exe: &str) -> Option<String> { None }

#[cfg(not(target_os = "windows"))]
fn extract_shortcut_icon(_path: &str) -> Option<String> { None }
