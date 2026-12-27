//! The window is drawn by WebView2 (the Edge engine), which holds most of the app's memory.
//! While nobody can see it, WebView2 is asked to keep as little of it as it can. The page
//! keeps running, so the tray menu, profiles and automation work as before.

use tauri::{AppHandle, Manager, Runtime};

#[cfg(target_os = "windows")]
pub fn follow_visibility<R: Runtime>(app: &AppHandle<R>, visible: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows_core::Interface;

    let Some(window) = app.get_webview_window("main") else { return };
    let level = if visible {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
    } else {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
    };
    let asked = window.with_webview(move |webview| {
        // An older WebView2 runtime lacks this setting; the app then simply keeps its memory.
        let result = unsafe {
            webview
                .controller()
                .CoreWebView2()
                .and_then(|core| core.cast::<ICoreWebView2_19>())
                .and_then(|core| core.SetMemoryUsageTargetLevel(level))
        };
        if let Err(e) = result {
            crate::applog::error("webview", &format!("cannot set the memory level: {e}"));
        }
    });
    if let Err(e) = asked {
        crate::applog::error("webview", &format!("cannot reach the webview: {e}"));
    }
}

#[cfg(not(target_os = "windows"))]
pub fn follow_visibility<R: Runtime>(_app: &AppHandle<R>, _visible: bool) {}
