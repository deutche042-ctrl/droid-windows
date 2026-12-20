//! Per-user secret storage using Windows DPAPI (CurrentUser scope).
//!
//! Secrets are encrypted before touching disk and only decrypted inside the
//! Rust host when launching a Pi turn or provider request. The frontend never
//! receives the stored key.

use std::fs;
use std::path::Path;

#[cfg(target_os = "windows")]
mod windows_dpapi {
    use std::ffi::c_void;
    use std::ptr;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            p_data_in: *const DataBlob,
            sz_data_descr: *const u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
        fn CryptUnprotectData(
            p_data_in: *const DataBlob,
            ppsz_data_descr: *mut *mut u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(h_mem: *mut c_void) -> *mut c_void;
    }

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

    pub fn protect(data: &[u8]) -> Result<Vec<u8>, String> {
        let length = u32::try_from(data.len()).map_err(|_| "secret is too large".to_string())?;
        let input = DataBlob {
            cb_data: length,
            pb_data: data.as_ptr() as *mut u8,
        };
        let mut output = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let result = unsafe {
            CryptProtectData(
                &input,
                ptr::null(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if result == 0 {
            return Err("Windows DPAPI failed to encrypt the credential.".to_string());
        }
        let bytes = if output.pb_data.is_null() || output.cb_data == 0 {
            Vec::new()
        } else {
            unsafe { std::slice::from_raw_parts(output.pb_data, output.cb_data as usize) }.to_vec()
        };
        if !output.pb_data.is_null() {
            unsafe {
                LocalFree(output.pb_data as *mut c_void);
            }
        }
        Ok(bytes)
    }

    pub fn unprotect(data: &[u8]) -> Result<Vec<u8>, String> {
        let length = u32::try_from(data.len()).map_err(|_| "secret is too large".to_string())?;
        let input = DataBlob {
            cb_data: length,
            pb_data: data.as_ptr() as *mut u8,
        };
        let mut output = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let result = unsafe {
            CryptUnprotectData(
                &input,
                ptr::null_mut(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if result == 0 {
            return Err("Windows DPAPI failed to decrypt the credential.".to_string());
        }
        let bytes = if output.pb_data.is_null() || output.cb_data == 0 {
            Vec::new()
        } else {
            unsafe { std::slice::from_raw_parts(output.pb_data, output.cb_data as usize) }.to_vec()
        };
        if !output.pb_data.is_null() {
            unsafe {
                LocalFree(output.pb_data as *mut c_void);
            }
        }
        Ok(bytes)
    }
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|_| "Unable to create the credential directory.".to_string())?;
    }
    let temp = path.with_extension("tmp");
    fs::write(&temp, bytes).map_err(|_| "Unable to write the credential file.".to_string())?;
    if fs::rename(&temp, path).is_err() {
        let _ = fs::remove_file(path);
        fs::rename(&temp, path)
            .map_err(|_| "Unable to replace the credential file.".to_string())?;
    }
    Ok(())
}

/// Encrypts and stores a secret at `path` using current-user Windows DPAPI.
pub fn save_secret(path: &Path, secret: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let encrypted = windows_dpapi::protect(secret.as_bytes())?;
        write_atomic(path, &encrypted)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (path, secret);
        Err("DPAPI credential storage is available on Windows only.".to_string())
    }
}

/// Loads and decrypts a secret from `path`; returns `None` when no file exists.
pub fn load_secret(path: &Path) -> Result<Option<String>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let encrypted =
        fs::read(path).map_err(|_| "Unable to read the credential file.".to_string())?;
    #[cfg(target_os = "windows")]
    {
        let decrypted = windows_dpapi::unprotect(&encrypted)?;
        String::from_utf8(decrypted)
            .map(Some)
            .map_err(|_| "The stored credential is not valid UTF-8.".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = encrypted;
        Err("DPAPI credential storage is available on Windows only.".to_string())
    }
}

/// Returns whether a non-empty credential file is present without decrypting it.
pub fn has_secret(path: &Path) -> bool {
    fs::metadata(path)
        .map(|metadata| metadata.len() > 0)
        .unwrap_or(false)
}

/// Deletes the stored credential if present.
pub fn delete_secret(path: &Path) -> Result<(), String> {
    if path.exists() {
        fs::remove_file(path).map_err(|_| "Unable to delete the credential file.".to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_path(name: &str) -> std::path::PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or_default();
        std::env::temp_dir().join(format!("droid-cred-test-{stamp}-{name}.bin"))
    }

    #[test]
    fn has_secret_is_false_for_missing_file() {
        let path = temp_path("missing");
        assert!(!has_secret(&path));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn dpapi_round_trip_and_delete() {
        let path = temp_path("roundtrip");
        save_secret(&path, "sk-test-secret-value").expect("save");
        assert!(has_secret(&path));
        let loaded = load_secret(&path).expect("load").expect("present");
        assert_eq!(loaded, "sk-test-secret-value");
        let raw = fs::read(&path).expect("read");
        assert!(!raw
            .windows("sk-test-secret-value".len())
            .any(|window| window == b"sk-test-secret-value"));
        delete_secret(&path).expect("delete");
        assert!(!path.exists());
    }
}
