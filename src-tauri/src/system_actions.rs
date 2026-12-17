use crate::error::AppError;
use std::process::Command;

// ── System Actions ────────────────────────────────────────────────────────────

/// Starts a program. If it cannot be started the error says which one, so the window can
/// show it and the log has it (this used to be `.spawn().ok()`, which hid every failure).
fn run(program: &str, args: &[&str]) -> Result<(), AppError> {
    Command::new(program)
        .args(args)
        .spawn()
        .map(|_| ())
        .map_err(|e| AppError::failed(format!("Could not start {program}: {e}")))
}

fn perform(action: &str) -> Result<(), AppError> {
    match action {
        "restart" => {
            #[cfg(target_os = "windows")]
            run("shutdown", &["/r", "/t", "1"])?;
            #[cfg(target_os = "macos")]
            run("osascript", &["-e", "tell app \"System Events\" to restart"])?;
            #[cfg(target_os = "linux")]
            run("systemctl", &["reboot"]).or_else(|_| run("reboot", &[]))?;
        }
        "shutdown" => {
            #[cfg(target_os = "windows")]
            run("shutdown", &["/s", "/t", "1"])?;
            #[cfg(target_os = "macos")]
            run("osascript", &["-e", "tell app \"System Events\" to shut down"])?;
            #[cfg(target_os = "linux")]
            run("systemctl", &["poweroff"]).or_else(|_| run("poweroff", &[]))?;
        }
        "sleep" => {
            #[cfg(target_os = "windows")]
            run("rundll32.exe", &["powrprof.dll,SetSuspendState", "0,1,0"])?;
            #[cfg(target_os = "macos")]
            run("pmset", &["sleepnow"])?;
            #[cfg(target_os = "linux")]
            run("systemctl", &["suspend"])
                .or_else(|_| run("sh", &["-c", "echo mem > /sys/power/state"]))?;
        }
        "taskmgr" => {
            #[cfg(target_os = "windows")]
            run("taskmgr", &[])?;
            #[cfg(target_os = "macos")]
            run("open", &["-a", "Activity Monitor"])?;
            #[cfg(target_os = "linux")]
            {
                // Try common task managers in order of preference
                let started = ["gnome-system-monitor", "xfce4-taskmanager", "ksysguard", "htop"]
                    .iter()
                    .any(|tm| run(tm, &[]).is_ok());
                if !started {
                    return Err(AppError::failed("Could not start a task manager"));
                }
            }
        }
        _ => return Err(AppError::invalid(format!("Unknown action: {action}"))),
    }
    Ok(())
}

#[tauri::command(async)]
pub fn system_action(action: String) -> Result<(), AppError> {
    // One place writes the log entry, so a failure is logged exactly once.
    perform(&action).map_err(|e| e.logged("system_action"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_that_cannot_start_is_an_error_that_names_it() {
        let err = run("friday-no-such-program-xyz", &[]).unwrap_err();
        assert!(err.to_string().contains("friday-no-such-program-xyz"), "got: {err}");
    }

    #[test]
    fn an_unknown_action_is_refused() {
        let err = system_action("nope".into()).unwrap_err();
        assert_eq!(err.to_string(), "Unknown action: nope");
    }

    #[cfg(unix)]
    #[test]
    fn a_program_that_starts_is_ok() {
        assert!(run("true", &[]).is_ok());
    }
}
