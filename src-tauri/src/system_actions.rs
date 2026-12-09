use crate::error::AppError;

// ── System Actions ────────────────────────────────────────────────────────────

#[tauri::command(async)]
pub fn system_action(action: String) -> Result<(), AppError> {
    match action.as_str() {
        "restart" => {
            #[cfg(target_os = "windows")]
            std::process::Command::new("shutdown").args(["/r", "/t", "1"]).spawn().ok();
            #[cfg(target_os = "macos")]
            std::process::Command::new("osascript").args(["-e", "tell app \"System Events\" to restart"]).spawn().ok();
            #[cfg(target_os = "linux")]
            std::process::Command::new("systemctl").arg("reboot").spawn()
                .or_else(|_| std::process::Command::new("reboot").spawn()).ok();
        }
        "shutdown" => {
            #[cfg(target_os = "windows")]
            std::process::Command::new("shutdown").args(["/s", "/t", "1"]).spawn().ok();
            #[cfg(target_os = "macos")]
            std::process::Command::new("osascript").args(["-e", "tell app \"System Events\" to shut down"]).spawn().ok();
            #[cfg(target_os = "linux")]
            std::process::Command::new("systemctl").arg("poweroff").spawn()
                .or_else(|_| std::process::Command::new("poweroff").spawn()).ok();
        }
        "sleep" => {
            #[cfg(target_os = "windows")]
            std::process::Command::new("rundll32.exe").args(["powrprof.dll,SetSuspendState", "0,1,0"]).spawn().ok();
            #[cfg(target_os = "macos")]
            std::process::Command::new("pmset").arg("sleepnow").spawn().ok();
            #[cfg(target_os = "linux")]
            std::process::Command::new("systemctl").arg("suspend").spawn()
                .or_else(|_| std::process::Command::new("sh").args(["-c", "echo mem > /sys/power/state"]).spawn()).ok();
        }
        "taskmgr" => {
            #[cfg(target_os = "windows")]
            std::process::Command::new("taskmgr").spawn().ok();
            #[cfg(target_os = "macos")]
            std::process::Command::new("open").args(["-a", "Activity Monitor"]).spawn().ok();
            #[cfg(target_os = "linux")]
            // Try common task managers in order of preference
            for tm in &["gnome-system-monitor", "xfce4-taskmanager", "ksysguard", "htop"] {
                if std::process::Command::new(tm).spawn().is_ok() { break; }
            }
        }
        _ => return Err(AppError::invalid(format!("Unknown action: {action}")).logged("system_action")),
    }
    Ok(())
}
