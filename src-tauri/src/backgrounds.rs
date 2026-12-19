//! The picture behind a custom theme, kept in the `backgrounds` folder of the app data folder.
//!
//! The window shrinks the picture and turns it into a JPEG before sending it, so this side
//! only checks it and writes it. It never trusts a name from the window: it makes the file
//! name itself, and only names of that exact shape can be read or deleted, so a name can
//! never point outside the folder. `Backgrounds` has no `tauri` imports on purpose, so it can
//! be unit-tested on its own.

use crate::error::AppError;
use std::fs;
use std::io::Write;
use std::path::PathBuf;

/// The window already shrinks the picture, so a real one is far below this.
const MAX_BYTES: usize = 2 * 1024 * 1024;

const JPEG_START: [u8; 3] = [0xFF, 0xD8, 0xFF];

#[derive(Debug, PartialEq, Eq)]
pub enum Failure {
    /// The picture is not acceptable (wrong kind, empty, too big) or the name is wrong.
    Invalid(String),
    /// The folder or the file could not be read or written.
    Io(String),
}

impl From<Failure> for AppError {
    fn from(f: Failure) -> Self {
        match f {
            Failure::Invalid(m) => AppError::invalid(m),
            Failure::Io(m) => AppError::io(m),
        }
    }
}

/// `bg-` + digits + `.jpg`, nothing else.
fn valid_name(name: &str) -> bool {
    match name.strip_prefix("bg-").and_then(|rest| rest.strip_suffix(".jpg")) {
        Some(digits) => !digits.is_empty() && digits.len() <= 20 && digits.bytes().all(|b| b.is_ascii_digit()),
        None => false,
    }
}

pub struct Backgrounds {
    dir: PathBuf,
}

impl Backgrounds {
    pub fn new(dir: PathBuf) -> Self {
        Backgrounds { dir }
    }

    fn path(&self, name: &str) -> Result<PathBuf, Failure> {
        if !valid_name(name) {
            return Err(Failure::Invalid(format!("not a background name: {name}")));
        }
        Ok(self.dir.join(name))
    }

    /// Writes the picture under a new name and returns that name.
    pub fn save(&self, bytes: &[u8]) -> Result<String, Failure> {
        if bytes.is_empty() {
            return Err(Failure::Invalid("the picture is empty".into()));
        }
        if bytes.len() > MAX_BYTES {
            return Err(Failure::Invalid(format!("the picture is too large ({} bytes)", bytes.len())));
        }
        if !bytes.starts_with(&JPEG_START) {
            return Err(Failure::Invalid("the picture is not a JPEG".into()));
        }

        fs::create_dir_all(&self.dir).map_err(|e| Failure::Io(format!("cannot create the backgrounds folder: {e}")))?;

        let mut stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let name = loop {
            let candidate = format!("bg-{stamp}.jpg");
            if !self.dir.join(&candidate).exists() {
                break candidate;
            }
            stamp += 1;
        };

        // Write next to the target, then rename, so a crash never leaves a cut-off picture.
        let path = self.dir.join(&name);
        let tmp = self.dir.join(format!("{name}.tmp"));
        let mut file = fs::File::create(&tmp).map_err(|e| Failure::Io(format!("cannot write the picture: {e}")))?;
        file.write_all(bytes).map_err(|e| Failure::Io(format!("cannot write the picture: {e}")))?;
        file.sync_all().map_err(|e| Failure::Io(format!("cannot write the picture: {e}")))?;
        drop(file);
        fs::rename(&tmp, &path).map_err(|e| Failure::Io(format!("cannot save the picture: {e}")))?;
        Ok(name)
    }

    pub fn read(&self, name: &str) -> Result<Vec<u8>, Failure> {
        let path = self.path(name)?;
        fs::read(&path).map_err(|e| Failure::Io(format!("cannot read {name}: {e}")))
    }

    /// A picture that is already gone counts as deleted.
    pub fn remove(&self, name: &str) -> Result<(), Failure> {
        let path = self.path(name)?;
        match fs::remove_file(&path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(Failure::Io(format!("cannot delete {name}: {e}"))),
        }
    }
}

// ── Tauri commands ────────────────────────────────────────────────────────────

fn backgrounds(app: &tauri::AppHandle) -> Result<Backgrounds, AppError> {
    use tauri::Manager;
    app.path()
        .app_data_dir()
        .map(|dir| Backgrounds::new(dir.join("backgrounds")))
        .map_err(|e| AppError::io(e.to_string()))
}

/// Takes the picture as base64 (a JPEG), returns the name it was saved under.
#[tauri::command(async)]
pub fn background_save(app: tauri::AppHandle, data: String) -> Result<String, AppError> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    let run = || -> Result<String, AppError> {
        // Base64 is a third bigger than the bytes; refuse before decoding something huge.
        if data.len() > MAX_BYTES / 3 * 4 + 8 {
            return Err(AppError::invalid("the picture is too large"));
        }
        let bytes = STANDARD
            .decode(data.trim())
            .map_err(|_| AppError::invalid("the picture is not valid base64"))?;
        Ok(backgrounds(&app)?.save(&bytes)?)
    };
    run().map_err(|e| e.logged("background_save"))
}

/// Returns the picture as a data URL the window can use straight away.
#[tauri::command(async)]
pub fn background_read(app: tauri::AppHandle, name: String) -> Result<String, AppError> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    let run = || -> Result<String, AppError> {
        let bytes = backgrounds(&app)?.read(&name)?;
        Ok(format!("data:image/jpeg;base64,{}", STANDARD.encode(bytes)))
    };
    run().map_err(|e| e.logged("background_read"))
}

#[tauri::command(async)]
pub fn background_delete(app: tauri::AppHandle, name: String) -> Result<(), AppError> {
    let run = || -> Result<(), AppError> { Ok(backgrounds(&app)?.remove(&name)?) };
    run().map_err(|e| e.logged("background_delete"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A fresh folder under the system temp dir for each test.
    fn temp(tag: &str) -> (Backgrounds, PathBuf) {
        let dir = std::env::temp_dir().join(format!("friday-bg-test-{}-{}", std::process::id(), tag));
        let _ = fs::remove_dir_all(&dir);
        (Backgrounds::new(dir.clone()), dir)
    }

    fn jpeg(extra: usize) -> Vec<u8> {
        let mut v = vec![0xFF, 0xD8, 0xFF, 0xE0];
        v.extend(std::iter::repeat(7u8).take(extra));
        v
    }

    #[test]
    fn only_names_of_the_exact_shape_are_valid() {
        assert!(valid_name("bg-1734550000000.jpg"));
        assert!(valid_name("bg-0.jpg"));
        for bad in [
            "", "bg-.jpg", "bg-12.png", "bg-12.jpg.tmp", "bg-1a.jpg", "BG-12.jpg", "../bg-12.jpg",
            "bg-12/../x.jpg", "bg-12\\x.jpg", "sub/bg-12.jpg", "bg- 12.jpg", "settings.json",
            "bg-123456789012345678901.jpg",
        ] {
            assert!(!valid_name(bad), "should be refused: {bad}");
        }
    }

    #[test]
    fn a_saved_picture_reads_back_unchanged() {
        let (bg, dir) = temp("roundtrip");
        let bytes = jpeg(100);
        let name = bg.save(&bytes).unwrap();
        assert!(valid_name(&name));
        assert_eq!(bg.read(&name).unwrap(), bytes);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn refuses_empty_oversized_and_non_jpeg() {
        let (bg, dir) = temp("refuse");
        assert!(matches!(bg.save(&[]), Err(Failure::Invalid(_))));
        assert!(matches!(bg.save(&jpeg(MAX_BYTES)), Err(Failure::Invalid(_))));
        assert!(matches!(bg.save(b"\x89PNG\r\n\x1a\n and more"), Err(Failure::Invalid(_))));
        assert!(matches!(bg.save(b"hello"), Err(Failure::Invalid(_))));
        assert!(!dir.exists() || fs::read_dir(&dir).unwrap().next().is_none());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn a_picture_exactly_at_the_limit_is_accepted() {
        let (bg, dir) = temp("limit");
        assert!(bg.save(&jpeg(MAX_BYTES - 4)).is_ok());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn saves_in_the_same_millisecond_get_different_names() {
        let (bg, dir) = temp("unique");
        let names: Vec<String> = (0..20).map(|_| bg.save(&jpeg(10)).unwrap()).collect();
        let mut sorted = names.clone();
        sorted.sort();
        sorted.dedup();
        assert_eq!(sorted.len(), names.len());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn saving_leaves_no_temp_file() {
        let (bg, dir) = temp("tmpfile");
        bg.save(&jpeg(10)).unwrap();
        assert!(fs::read_dir(&dir).unwrap().all(|e| !e.unwrap().file_name().to_string_lossy().ends_with(".tmp")));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn a_bad_name_is_refused_for_read_and_delete() {
        let (bg, dir) = temp("badname");
        assert!(matches!(bg.read("../secrets.json"), Err(Failure::Invalid(_))));
        assert!(matches!(bg.remove("../secrets.json"), Err(Failure::Invalid(_))));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn delete_removes_the_file_and_a_missing_one_is_fine() {
        let (bg, dir) = temp("delete");
        let name = bg.save(&jpeg(10)).unwrap();
        bg.remove(&name).unwrap();
        assert!(matches!(bg.read(&name), Err(Failure::Io(_))));
        bg.remove(&name).unwrap();
        bg.remove("bg-999.jpg").unwrap();
        let _ = fs::remove_dir_all(dir);
    }
}
