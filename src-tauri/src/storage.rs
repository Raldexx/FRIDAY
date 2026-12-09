//! User data kept as small JSON files in the app data folder:
//! `settings.json`, `notes.json` and `secrets.json`.
//!
//! Every file is wrapped as `{ "schema_version": N, "data": ... }` so a later version
//! can tell which layout it is reading and migrate it. The `Store` type below has no
//! `tauri` imports on purpose, so it can be unit-tested on its own.

use crate::error::AppError;
use serde::Serialize;
use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

/// Bump this when the layout of a file changes, and add a step to `migrate`.
pub const SCHEMA_VERSION: u32 = 1;

/// Nothing the app stores comes close to this; it only guards against a runaway write.
const MAX_BYTES: usize = 5 * 1024 * 1024;

/// The only names the frontend may use. Anything else is refused, so a name can never
/// point outside the data folder.
const NAMES: [&str; 3] = ["settings", "notes", "secrets"];

pub struct Store {
    dir: PathBuf,
}

impl Store {
    pub fn new(dir: PathBuf) -> Self {
        Store { dir }
    }

    fn path(&self, name: &str) -> Result<PathBuf, String> {
        if !NAMES.contains(&name) {
            return Err(format!("unknown storage name: {name}"));
        }
        Ok(self.dir.join(format!("{name}.json")))
    }

    /// `Ok(None)` means there is nothing usable yet (no file, or the file was damaged).
    /// A damaged file is moved aside instead of deleted, so it can still be inspected.
    pub fn read(&self, name: &str) -> Result<Option<Value>, String> {
        let path = self.path(name)?;
        if !path.exists() {
            return Ok(None);
        }
        let text = fs::read_to_string(&path).map_err(|e| format!("cannot read {name}: {e}"))?;

        let parsed: Option<(u32, Value)> = serde_json::from_str::<Value>(&text).ok().and_then(|v| {
            let version = v.get("schema_version")?.as_u64()? as u32;
            let data = v.get("data")?.clone();
            Some((version, data))
        });

        match parsed {
            None => {
                self.quarantine(&path);
                Ok(None)
            }
            Some((version, _)) if version > SCHEMA_VERSION => Err(format!(
                "{name} was saved by a newer version of the app (schema {version})"
            )),
            Some((version, data)) => Ok(Some(migrate(version, data))),
        }
    }

    pub fn write(&self, name: &str, data: &Value) -> Result<(), String> {
        let path = self.path(name)?;
        let text = serde_json::to_string_pretty(&json!({
            "schema_version": SCHEMA_VERSION,
            "data": data,
        }))
        .map_err(|e| e.to_string())?;
        if text.len() > MAX_BYTES {
            return Err(format!("{name} is too large to save ({} bytes)", text.len()));
        }

        fs::create_dir_all(&self.dir).map_err(|e| format!("cannot create data folder: {e}"))?;

        // Write next to the target, then rename over it. If the app dies halfway the old
        // file is still intact instead of ending up cut off.
        let tmp = path.with_extension("json.tmp");
        let mut file = fs::File::create(&tmp).map_err(|e| format!("cannot write {name}: {e}"))?;
        file.write_all(text.as_bytes()).map_err(|e| format!("cannot write {name}: {e}"))?;
        file.sync_all().map_err(|e| format!("cannot write {name}: {e}"))?;
        drop(file);
        fs::rename(&tmp, &path).map_err(|e| format!("cannot save {name}: {e}"))
    }

    fn quarantine(&self, path: &PathBuf) {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("data");
        let kept = format!("{stem}.corrupt-{stamp}.json");
        match fs::rename(path, self.dir.join(&kept)) {
            Ok(()) => crate::applog::warn("storage", &format!("{stem}.json could not be read and was moved to {kept}")),
            Err(e) => crate::applog::error("storage", &format!("{stem}.json could not be read and could not be moved aside: {e}")),
        }
    }
}

/// Only schema 1 exists so far. When the version goes up, upgrade old data here.
fn migrate(_from: u32, data: Value) -> Value {
    data
}

// ── Tauri commands ────────────────────────────────────────────────────────────

/// Writes from different windows or quick repeated saves must not interleave.
static WRITE_LOCK: Mutex<()> = Mutex::new(());

fn store(app: &tauri::AppHandle) -> Result<Store, String> {
    use tauri::Manager;
    app.path().app_data_dir().map(Store::new).map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct Snapshot {
    settings: Option<Value>,
    notes: Option<Value>,
    secrets: Option<Value>,
}

/// Everything the app needs at start-up, in one call.
#[tauri::command(async)]
pub fn storage_load(app: tauri::AppHandle) -> Result<Snapshot, AppError> {
    load_all(&app).map_err(|e| AppError::io(e).logged("storage_load"))
}

fn load_all(app: &tauri::AppHandle) -> Result<Snapshot, String> {
    let store = store(app)?;
    let _guard = WRITE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    Ok(Snapshot {
        settings: store.read("settings")?,
        notes: store.read("notes")?,
        secrets: store.read("secrets")?,
    })
}

#[tauri::command(async)]
pub fn storage_save(app: tauri::AppHandle, name: String, data: Value) -> Result<(), AppError> {
    save_one(&app, &name, &data).map_err(|e| AppError::io(e).logged("storage_save"))
}

fn save_one(app: &tauri::AppHandle, name: &str, data: &Value) -> Result<(), String> {
    let store = store(app)?;
    let _guard = WRITE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    store.write(name, data)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A fresh folder under the system temp dir for each test.
    fn temp_store(tag: &str) -> (Store, PathBuf) {
        let dir = std::env::temp_dir().join(format!("friday-storage-test-{}-{}", std::process::id(), tag));
        let _ = fs::remove_dir_all(&dir);
        (Store::new(dir.clone()), dir)
    }

    #[test]
    fn missing_file_reads_as_none() {
        let (store, dir) = temp_store("missing");
        assert_eq!(store.read("settings").unwrap(), None);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn write_then_read_round_trips() {
        let (store, dir) = temp_store("roundtrip");
        let data = json!({ "darkTheme": true, "language": "tr" });
        store.write("settings", &data).unwrap();
        assert_eq!(store.read("settings").unwrap(), Some(data));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn file_carries_the_schema_version() {
        let (store, dir) = temp_store("version");
        store.write("notes", &json!([])).unwrap();
        let raw: Value = serde_json::from_str(&fs::read_to_string(dir.join("notes.json")).unwrap()).unwrap();
        assert_eq!(raw["schema_version"], SCHEMA_VERSION);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn overwrite_leaves_no_temp_file() {
        let (store, dir) = temp_store("tmpfile");
        store.write("notes", &json!([1])).unwrap();
        store.write("notes", &json!([1, 2])).unwrap();
        assert_eq!(store.read("notes").unwrap(), Some(json!([1, 2])));
        assert!(!dir.join("notes.json.tmp").exists());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn damaged_file_is_moved_aside() {
        let (store, dir) = temp_store("corrupt");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("settings.json"), "{ not json").unwrap();
        assert_eq!(store.read("settings").unwrap(), None);
        assert!(!dir.join("settings.json").exists());
        let kept = fs::read_dir(&dir).unwrap().filter_map(|e| e.ok())
            .any(|e| e.file_name().to_string_lossy().starts_with("settings.corrupt-"));
        assert!(kept);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn valid_json_without_the_wrapper_counts_as_damaged() {
        let (store, dir) = temp_store("nowrapper");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("notes.json"), "[1,2,3]").unwrap();
        assert_eq!(store.read("notes").unwrap(), None);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn newer_schema_is_refused_and_left_untouched() {
        let (store, dir) = temp_store("newer");
        fs::create_dir_all(&dir).unwrap();
        let text = r#"{ "schema_version": 99, "data": {} }"#;
        fs::write(dir.join("settings.json"), text).unwrap();
        assert!(store.read("settings").is_err());
        assert_eq!(fs::read_to_string(dir.join("settings.json")).unwrap(), text);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn unknown_names_are_rejected() {
        let (store, dir) = temp_store("names");
        assert!(store.write("../evil", &json!(1)).is_err());
        assert!(store.write("spotify", &json!(1)).is_err());
        assert!(store.read("..\\evil").is_err());
        assert!(!dir.exists());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn oversized_write_is_refused() {
        let (store, dir) = temp_store("big");
        let big = json!("x".repeat(MAX_BYTES + 1));
        assert!(store.write("notes", &big).is_err());
        assert!(!dir.join("notes.json").exists());
        let _ = fs::remove_dir_all(dir);
    }
}
