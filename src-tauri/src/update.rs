//! Looks for a newer release on GitHub and installs it when the user says so.
//! The plugin refuses any download that is not signed with the project's key.

use crate::error::AppError;
use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Serialize)]
pub struct AvailableUpdate {
    version: String,
}

async fn find(app: &AppHandle) -> Result<Option<Update>, String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    updater.check().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<Option<AvailableUpdate>, AppError> {
    let found = find(&app)
        .await
        .map_err(|e| AppError::failed(format!("cannot check for updates: {e}")).logged("update_check"))?;
    Ok(found.map(|u| AvailableUpdate { version: u.version }))
}

/// On Windows the installer closes the app itself, so a successful call does not come back.
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), AppError> {
    let fail = |e: String| AppError::failed(format!("cannot install the update: {e}")).logged("update_install");
    let update = find(&app)
        .await
        .map_err(fail)?
        .ok_or_else(|| fail("no newer version found".into()))?;
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| fail(e.to_string()))?;
    app.restart();
}
