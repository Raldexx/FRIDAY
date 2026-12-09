use crate::error::AppError;

// ── Folder Picker ─────────────────────────────────────────────────────────────

#[tauri::command(async)]
pub fn open_folder_picker() -> Result<String, AppError> {
    folder_picker().map_err(|e| {
        if e == "cancelled" { AppError::cancelled() } else { AppError::io(e).logged("open_folder_picker") }
    })
}

fn folder_picker() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        let out = std::process::Command::new("powershell")
            .args(["-Command",
                "[System.Reflection.Assembly]::LoadWithPartialName('System.windows.forms') | Out-Null;\
                $f = New-Object System.Windows.Forms.FolderBrowserDialog;\
                $f.Description = 'Select folder';\
                if($f.ShowDialog() -eq 'OK'){$f.SelectedPath}else{''}"])
            .output()
            .map_err(|e| e.to_string())?;
        let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if path.is_empty() { return Err("cancelled".into()); }
        return Ok(path);
    }

    #[cfg(target_os = "macos")]
    {
        let out = std::process::Command::new("osascript")
            .args(["-e", "POSIX path of (choose folder with prompt \"Select folder\")"])
            .output()
            .map_err(|e| e.to_string())?;
        if !out.status.success() { return Err("cancelled".into()); }
        let path = String::from_utf8_lossy(&out.stdout).trim().trim_end_matches('/').to_string();
        if path.is_empty() { return Err("cancelled".into()); }
        return Ok(path);
    }

    #[cfg(target_os = "linux")]
    {
        // Try zenity, then kdialog, then yad
        for (cmd, args) in &[
            ("zenity",  vec!["--file-selection", "--directory", "--title=Select folder"]),
            ("kdialog", vec!["--getexistingdirectory", "."]),
            ("yad",     vec!["--file", "--directory"]),
        ] {
            if let Ok(out) = std::process::Command::new(cmd).args(args).output() {
                if out.status.success() {
                    let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    if !path.is_empty() { return Ok(path); }
                }
            }
        }
        return Err("No folder picker found. Install zenity (GNOME) or kdialog (KDE).".into());
    }
}

// ── File Sorter ───────────────────────────────────────────────────────────────

#[tauri::command(async)]
pub fn sort_files(folder: String, output: String, mode: String) -> Result<String, AppError> {
    sort_files_in(folder, output, mode).map_err(|e| AppError::io(e).logged("sort_files"))
}

fn sort_files_in(folder: String, output: String, mode: String) -> Result<String, String> {
    use std::fs;
    use std::collections::HashMap;

    let src = std::path::Path::new(&folder);
    let out_base = std::path::Path::new(&output);

    if !src.exists() { return Err(format!("Folder not found: {folder}")); }

    let ext_map: HashMap<&str, &str> = [
        ("jpg","Images"),("jpeg","Images"),("png","Images"),("gif","Images"),
        ("bmp","Images"),("webp","Images"),("tiff","Images"),("svg","Images"),("ico","Images"),
        ("mp4","Videos"),("mkv","Videos"),("avi","Videos"),("mov","Videos"),
        ("wmv","Videos"),("flv","Videos"),("webm","Videos"),
        ("mp3","Music"),("flac","Music"),("wav","Music"),("aac","Music"),
        ("ogg","Music"),("m4a","Music"),("wma","Music"),
        ("pdf","Documents"),("doc","Documents"),("docx","Documents"),
        ("xls","Documents"),("xlsx","Documents"),("ppt","Documents"),
        ("pptx","Documents"),("txt","Documents"),("rtf","Documents"),("csv","Documents"),
        ("py","Code"),("js","Code"),("ts","Code"),("html","Code"),("css","Code"),
        ("json","Code"),("xml","Code"),("yaml","Code"),("yml","Code"),("sql","Code"),
        ("rs","Code"),("go","Code"),("cpp","Code"),("c","Code"),("h","Code"),
        ("zip","Archives"),("rar","Archives"),("7z","Archives"),("tar","Archives"),("gz","Archives"),
        ("exe","Applications"),("msi","Applications"),("dmg","Applications"),("apk","Applications"),
        ("ttf","Fonts"),("otf","Fonts"),("woff","Fonts"),
    ].iter().cloned().collect();

    let mut moved = 0u32;
    let mut errors: Vec<String> = vec![];

    let entries = fs::read_dir(src).map_err(|e| e.to_string())?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() { continue; }
        let ext = path.extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())
            .unwrap_or_default();
        let group = ext_map.get(ext.as_str()).copied().unwrap_or("Other");
        let dest_dir = out_base.join(group);
        if let Err(e) = fs::create_dir_all(&dest_dir) {
            errors.push(format!("{}: {e}", path.display())); continue;
        }
        let mut dest = dest_dir.join(path.file_name().unwrap());
        let mut counter = 1u32;
        while dest.exists() {
            let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
            let ext2 = path.extension().and_then(|e| e.to_str()).unwrap_or("");
            dest = dest_dir.join(format!("{stem}_{counter}.{ext2}"));
            counter += 1;
        }
        let result = if mode == "move" {
            fs::rename(&path, &dest).or_else(|_| fs::copy(&path, &dest).map(|_| ()).and_then(|_| fs::remove_file(&path)))
        } else {
            fs::copy(&path, &dest).map(|_| ())
        };
        match result {
            Ok(_)  => moved += 1,
            Err(e) => errors.push(format!("{}: {e}", path.display())),
        }
    }

    if errors.is_empty() {
        Ok(format!("✅ {moved} files sorted into {}", out_base.display()))
    } else {
        Ok(format!("⚠️ {moved} sorted, {} errors: {}", errors.len(), errors.join("; ")))
    }
}
