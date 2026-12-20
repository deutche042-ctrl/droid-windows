//! Windows-safe atomic file replacement.
//!
//! Writes a flushed temporary file on the same volume, validates the staged
//! bytes, then replaces the destination with MoveFileExW(REPLACE_EXISTING |
//! WRITE_THROUGH) so the committed file is never deleted before replacement
//! succeeds. If replacement fails the temporary recovery copy is left in place.

use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(1);

fn temp_path_for(path: &Path) -> PathBuf {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let name = path
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_else(|| "data".to_string());
    let counter = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    parent.join(format!("{name}.tmp-{}-{counter}", std::process::id()))
}

#[cfg(target_os = "windows")]
fn default_replace(from: &Path, to: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    let from_wide: Vec<u16> = from.as_os_str().encode_wide().chain(Some(0)).collect();
    let to_wide: Vec<u16> = to.as_os_str().encode_wide().chain(Some(0)).collect();
    #[link(name = "kernel32")]
    extern "system" {
        fn MoveFileExW(existing: *const u16, new: *const u16, flags: u32) -> i32;
    }
    const MOVEFILE_REPLACE_EXISTING: u32 = 0x1;
    const MOVEFILE_WRITE_THROUGH: u32 = 0x8;
    let result = unsafe {
        MoveFileExW(
            from_wide.as_ptr(),
            to_wide.as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if result == 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(())
    }
}

#[cfg(not(target_os = "windows"))]
fn default_replace(from: &Path, to: &Path) -> io::Result<()> {
    fs::rename(from, to)
}

/// Writes `bytes` atomically to `path`, preserving the previous file on any
/// failure and leaving the staged temporary file in place if replacement fails.
pub fn write_atomic_with<F>(path: &Path, bytes: &[u8], replace: F) -> Result<(), String>
where
    F: FnOnce(&Path, &Path) -> io::Result<()>,
{
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|_| "Unable to create the data directory.".to_string())?;
    }
    let temp = temp_path_for(path);
    let write_result = (|| -> io::Result<()> {
        let mut file = OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        Ok(())
    })();
    if write_result.is_err() {
        return Err("Unable to write the temporary data file.".to_string());
    }
    let staged =
        fs::read(&temp).map_err(|_| "Unable to validate the staged data file.".to_string())?;
    if staged != bytes {
        return Err("Staged data validation failed.".to_string());
    }
    replace(&temp, path).map_err(|error| {
        format!(
            "Unable to replace the data file ({}); the previous file was preserved.",
            error.kind()
        )
    })
}

/// Windows-safe atomic replacement using MoveFileExW with replace/write-through.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    write_atomic_with(path, bytes, default_replace)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "droid-atomic-test-{}-{}-{name}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|duration| duration.as_nanos())
                .unwrap_or_default()
        ))
    }

    #[test]
    fn replaces_existing_file_only_after_staging() {
        let root = temp_dir("success");
        let path = root.join("data.json");
        write_atomic(&path, b"first").expect("first");
        write_atomic(&path, b"second").expect("second");
        assert_eq!(fs::read(&path).expect("read"), b"second");
        let leftovers = fs::read_dir(&root)
            .expect("dir")
            .filter_map(Result::ok)
            .filter(|entry| entry.file_name().to_string_lossy().contains(".tmp-"))
            .count();
        assert_eq!(leftovers, 0);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn preserves_committed_file_and_temp_copy_when_replacement_fails() {
        let root = temp_dir("failure");
        let path = root.join("data.json");
        write_atomic(&path, b"committed").expect("initial");
        let result = write_atomic_with(&path, b"new-data", |_from, _to| {
            Err(io::Error::new(io::ErrorKind::PermissionDenied, "injected"))
        });
        assert!(result.is_err());
        assert_eq!(fs::read(&path).expect("read"), b"committed");
        let temp_files: Vec<PathBuf> = fs::read_dir(&root)
            .expect("dir")
            .filter_map(Result::ok)
            .map(|entry| entry.path())
            .filter(|candidate| candidate.to_string_lossy().contains(".tmp-"))
            .collect();
        assert_eq!(temp_files.len(), 1);
        assert_eq!(fs::read(&temp_files[0]).expect("temp"), b"new-data");
        let _ = fs::remove_dir_all(root);
    }
}
