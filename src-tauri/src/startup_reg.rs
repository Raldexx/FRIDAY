//! Windows registry access for the startup apps list (used by `apps.rs`, Windows only).
//!
//! Three things are done here, nothing else:
//! - read the "Run" keys (the apps that start with Windows),
//! - read the on/off flag Windows keeps in `StartupApproved`,
//! - write that flag, for the current user only.
//!
//! Writing is limited to the current user's own `StartupApproved` keys, so this file can
//! never change an entry for other users or delete anything.

use crate::apps::{utf16_bytes_to_string, ApprovedKind};
use windows::core::{HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{
    ERROR_FILE_NOT_FOUND, ERROR_MORE_DATA, ERROR_SUCCESS, WIN32_ERROR,
};
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegEnumValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WRITE, REG_BINARY,
    REG_OPTION_NON_VOLATILE,
};

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_32BIT: &str = r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run";
const APPROVED_RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
const APPROVED_FOLDER: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder";

// Registry value types that hold text (REG_SZ and REG_EXPAND_SZ)
const TYPE_SZ: u32 = 1;
const TYPE_EXPAND_SZ: u32 = 2;

#[derive(Clone, Copy)]
pub(crate) enum Hive {
    User,
    Machine,
}

impl Hive {
    fn root(self) -> HKEY {
        match self {
            Hive::User => HKEY_CURRENT_USER,
            Hive::Machine => HKEY_LOCAL_MACHINE,
        }
    }
}

/// An open registry key that closes itself when it goes out of scope.
struct Key(HKEY);

impl Drop for Key {
    fn drop(&mut self) {
        unsafe {
            let _ = RegCloseKey(self.0);
        }
    }
}

fn open_read(hive: Hive, path: &str) -> Result<Key, WIN32_ERROR> {
    let mut handle = HKEY::default();
    let status = unsafe { RegOpenKeyExW(hive.root(), &HSTRING::from(path), 0, KEY_READ, &mut handle) };
    if status == ERROR_SUCCESS {
        Ok(Key(handle))
    } else {
        Err(status)
    }
}

/// Opens the current user's key for writing, creating it if it is not there yet.
fn open_or_create_user_key(path: &str) -> Result<Key, WIN32_ERROR> {
    let mut handle = HKEY::default();
    let status = unsafe {
        RegCreateKeyExW(
            HKEY_CURRENT_USER,
            &HSTRING::from(path),
            0,
            PCWSTR::null(),
            REG_OPTION_NON_VOLATILE,
            KEY_READ | KEY_WRITE,
            None,
            &mut handle,
            None,
        )
    };
    if status == ERROR_SUCCESS {
        Ok(Key(handle))
    } else {
        Err(status)
    }
}

/// Every value in a key as (name, type, raw bytes).
fn enum_values(key: &Key) -> Vec<(String, u32, Vec<u8>)> {
    let mut values = Vec::new();
    let mut index = 0u32;
    let mut name = vec![0u16; 16384]; // 16383 characters is the longest value name allowed
    let mut data = vec![0u8; 2048];

    loop {
        let mut name_len = name.len() as u32;
        let mut data_len = data.len() as u32;
        let mut value_type = 0u32;
        let status = unsafe {
            RegEnumValueW(
                key.0,
                index,
                PWSTR(name.as_mut_ptr()),
                &mut name_len,
                None,
                Some(&mut value_type as *mut u32),
                Some(data.as_mut_ptr()),
                Some(&mut data_len as *mut u32),
            )
        };

        if status == ERROR_SUCCESS {
            values.push((
                String::from_utf16_lossy(&name[..name_len as usize]),
                value_type,
                data[..data_len as usize].to_vec(),
            ));
            index += 1;
        } else if status == ERROR_MORE_DATA {
            // The buffer was too small for this value: grow it and ask for the same one again
            let needed = (data_len as usize).max(data.len() * 2);
            data.resize(needed, 0);
        } else {
            // ERROR_NO_MORE_ITEMS is the normal end; any other error also ends the list
            break;
        }
    }
    values
}

/// The apps in a "Run" key as (name, command). `wow32` reads the 32-bit part of the
/// machine registry, which only exists for the machine hive.
pub(crate) fn run_values(hive: Hive, wow32: bool) -> Vec<(String, String)> {
    let path = match (hive, wow32) {
        (Hive::User, true) => return Vec::new(),
        (_, true) => RUN_32BIT,
        (_, false) => RUN,
    };
    let Ok(key) = open_read(hive, path) else { return Vec::new() };
    enum_values(&key)
        .into_iter()
        .filter(|(_, kind, _)| *kind == TYPE_SZ || *kind == TYPE_EXPAND_SZ)
        .map(|(name, _, data)| (name, utf16_bytes_to_string(&data)))
        .collect()
}

fn approved_path(kind: ApprovedKind) -> &'static str {
    match kind {
        ApprovedKind::Run => APPROVED_RUN,
        ApprovedKind::Folder => APPROVED_FOLDER,
    }
}

fn query_binary(hive: Hive, path: &str, name: &str) -> Option<Vec<u8>> {
    let key = open_read(hive, path).ok()?;
    let name = HSTRING::from(name);

    // First ask how big the value is, then read it
    let mut size = 0u32;
    let status = unsafe { RegQueryValueExW(key.0, &name, None, None, None, Some(&mut size as *mut u32)) };
    if status != ERROR_SUCCESS || size == 0 {
        return None;
    }
    let mut data = vec![0u8; size as usize];
    let status = unsafe {
        RegQueryValueExW(
            key.0,
            &name,
            None,
            None,
            Some(data.as_mut_ptr()),
            Some(&mut size as *mut u32),
        )
    };
    if status != ERROR_SUCCESS {
        return None;
    }
    data.truncate(size as usize);
    Some(data)
}

/// The on/off flag of an entry. The current user's flag counts first, then the machine's.
/// `None` means there is no flag, which Windows treats as "on".
pub(crate) fn read_approved(kind: ApprovedKind, name: &str) -> Option<Vec<u8>> {
    let path = approved_path(kind);
    query_binary(Hive::User, path, name).or_else(|| query_binary(Hive::Machine, path, name))
}

/// Writes the on/off flag for the current user.
pub(crate) fn write_approved(kind: ApprovedKind, name: &str, flag: &[u8]) -> Result<(), String> {
    let key = open_or_create_user_key(approved_path(kind))
        .map_err(|e| format!("Could not open the startup settings (Windows error {})", e.0))?;
    let status = unsafe { RegSetValueExW(key.0, &HSTRING::from(name), 0, REG_BINARY, Some(flag)) };
    if status == ERROR_SUCCESS {
        Ok(())
    } else if status == ERROR_FILE_NOT_FOUND {
        Err("The startup entry could not be found".to_string())
    } else {
        Err(format!("Could not change the startup entry (Windows error {})", status.0))
    }
}
