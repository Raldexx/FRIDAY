// ── Weather ───────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn get_weather() -> String {
    match reqwest::get("https://wttr.in/?format=%t+%C").await {
        Ok(r) => r.text().await.unwrap_or_else(|_| "Offline".into()),
        Err(_) => "Offline".into(),
    }
}
