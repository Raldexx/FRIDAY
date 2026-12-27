mod active_window;
mod alerts;
mod applog;
mod apps;
mod auto_mode;
mod backgrounds;
mod disk_scan;
mod engine;
mod error;
mod files;
mod game;
mod gpu;
mod insights;
mod metrics;
mod process_icon;
mod spotify;
mod spotify_api;
#[cfg(target_os = "windows")]
mod startup_reg;
mod storage;
mod system_info;
mod tray_profiles;
mod update;
mod webview_memory;
mod weather;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, Runtime,
};

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Minimizing and restoring change the size, so this is where a minimize is noticed.
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::Resized(_) = event {
                    let visible = window.is_visible().unwrap_or(true) && !window.is_minimized().unwrap_or(false);
                    engine::set_window_visible(window.app_handle(), visible);
                }
            }
        })
        .setup(|app| {
            if let Ok(dir) = app.path().app_data_dir() {
                applog::init(dir.join("logs"));
            }

            let show = MenuItem::with_id(app, "show", "Show / Hide", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit P.D.C.C.", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            // The window adds its profile list to this same menu (tray_set_profiles).
            app.manage(tray_profiles::TrayMenu::new(menu.clone()));

            // The tray icon is built here only. tauri.conf.json used to define one as well,
            // which gave two icons (one of them blank and without any menu).
            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("P.D.C.C.")
                .menu(&menu)
                .show_menu_on_left_click(false) // left click = show/hide, right click = menu
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => toggle_window(app),
                    "quit" => app.exit(0),
                    other => {
                        // A profile chosen in the tray: the window decides what that means.
                        if let Some(id) = tray_profiles::profile_of_menu_id(other) {
                            let _ = app.emit(tray_profiles::EVENT, id);
                            app.state::<tray_profiles::TrayMenu>().restore_ticks();
                        }
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event {
                        toggle_window(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            #[cfg(target_os = "macos")]
            {
                tray = tray.icon_as_template(true);
            }
            tray.build(app)?;

            engine::start(app.handle().clone());

            #[cfg(target_os = "windows")]
            if let Some(win) = app.get_webview_window("main") {
                square_window_corners(&win);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            applog::log_from_ui,
            update::update_check,
            update::update_install,
            engine::metrics_set_mode,
            engine::metrics_set_visible,
            engine::metrics_history,
            insights::insights_report,
            game::game_set_list,
            game::game_status,
            game::game_notify,
            alerts::alerts_set_config,
            alerts::alerts_recent,
            alerts::alerts_send_test,
            apps::apps_running,
            apps::apps_launchable,
            apps::apps_launch,
            apps::apps_startup_list,
            apps::apps_startup_set,
            backgrounds::background_save,
            backgrounds::background_read,
            backgrounds::background_delete,
            tray_profiles::tray_set_profiles,
            disk_scan::disk_scan_start,
            disk_scan::disk_scan_status,
            disk_scan::disk_scan_cancel,
            disk_scan::disk_reveal,
            metrics::get_processes,
            process_icon::get_process_icon,
            process_icon::get_shortcut_icon,
            weather::get_weather,
            storage::storage_load,
            storage::storage_save,
            spotify::get_spotify,
            spotify::get_spotify_api,
            spotify::spotify_login,
            spotify::spotify_logout,
            spotify::spotify_status,
            system_info::get_system_info,
            files::open_folder_picker,
            files::sort_files,
            active_window::get_active_window,
            auto_mode::get_running_apps,
            auto_mode::detect_auto_performance_mode,
        ])
        .run(tauri::generate_context!())
        .expect("error running P.D.C.C.");
}

/// Windows 11 rounds the corners of undecorated windows on its own. The app wants a square
/// window, so tell DWM not to (DWMWA_WINDOW_CORNER_PREFERENCE = 33, DWMWCP_DONOTROUND = 1).
/// Windows 10 does not know this setting and simply ignores the call.
#[cfg(target_os = "windows")]
fn square_window_corners<R: Runtime>(win: &tauri::WebviewWindow<R>) {
    use winapi::um::dwmapi::DwmSetWindowAttribute;
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_DONOTROUND: u32 = 1;
    if let Ok(hwnd) = win.hwnd() {
        let preference: u32 = DWMWCP_DONOTROUND;
        unsafe {
            DwmSetWindowAttribute(
                hwnd.0 as _,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &preference as *const u32 as *const _,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }
}

fn toggle_window<R: Runtime>(app: &tauri::AppHandle<R>) {
    if let Some(win) = app.get_webview_window("main") {
        let visible   = win.is_visible().unwrap_or(false);
        let minimized = win.is_minimized().unwrap_or(false);
        // A minimized window still counts as "visible": bring it back instead of hiding it
        if visible && !minimized {
            let _ = win.hide();
            engine::set_window_visible(app, false);
        } else {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_focus();
            engine::set_window_visible(app, true);
        }
    }
}
