//! Structured JSONL logging for the Droid for Windows host.
//!
//! Logs are written to `%LOCALAPPDATA%\Droid\logs\app.log` (or the equivalent
//! per-user profile location when `LOCALAPPDATA` is absent). A shared temporary
//! directory is never treated as writable log storage: when no per-user base
//! can be resolved the log directory reports itself unwritable. Every message
//! is redacted and sanitized before it reaches disk; raw environment blocks,
//! secrets, and raw error objects are never logged.

use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

/// Maximum size of a single log file before it is rotated.
pub const MAX_LOG_BYTES: u64 = 1024 * 1024;
/// Number of rotated log files kept (`app.log.1` through `app.log.3`).
pub const MAX_ROTATED_FILES: usize = 3;
/// Maximum number of characters kept in a sanitized log message.
pub const MAX_MESSAGE_CHARS: usize = 1024;
/// Maximum number of characters kept in a sanitized event name.
const MAX_EVENT_CHARS: usize = 64;
/// Placeholder written in place of redacted secret values.
const REDACTED: &str = "[REDACTED]";
/// Name of the log file inside the log directory.
const LOG_FILE_NAME: &str = "app.log";
/// Process name recorded on every log entry.
const PROCESS_NAME: &str = "droid-windows";

static LOG_DIR: OnceLock<PathBuf> = OnceLock::new();
static WRITE_LOCK: Mutex<()> = Mutex::new(());

/// A single structured JSONL log record.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LogEntry {
    pub timestamp: String,
    pub level: String,
    pub process: String,
    pub event: String,
    pub message: String,
}

impl LogEntry {
    /// Builds a sanitized entry stamped with the current UTC time.
    pub fn new(level: &str, event: &str, message: &str) -> Self {
        Self {
            timestamp: format_utc_timestamp(utc_now_millis()),
            level: normalize_level(level).to_string(),
            process: PROCESS_NAME.to_string(),
            event: sanitize_event(event),
            message: sanitize_message(message),
        }
    }
}

/// Resolves the per-user local application data base directory.
fn user_local_app_data_dir() -> Option<PathBuf> {
    let non_empty = |name: &str| {
        std::env::var_os(name)
            .filter(|value| !value.is_empty())
            .map(PathBuf::from)
    };
    if let Some(local) = non_empty("LOCALAPPDATA") {
        return Some(local);
    }
    non_empty("USERPROFILE").map(|profile| profile.join("AppData").join("Local"))
}

/// Default log directory: `%LOCALAPPDATA%\Droid\logs`, or the equivalent
/// per-user location when `LOCALAPPDATA` is absent.
pub fn default_log_dir() -> PathBuf {
    match user_local_app_data_dir() {
        Some(base) => base.join("Droid").join("logs"),
        None => std::env::temp_dir().join("Droid").join("logs"),
    }
}

/// Initializes the process-wide log directory once and returns it.
pub fn init_log_dir() -> PathBuf {
    LOG_DIR.get_or_init(default_log_dir).clone()
}

/// Returns the active log directory, falling back to the default path.
pub fn log_dir() -> PathBuf {
    LOG_DIR.get().cloned().unwrap_or_else(default_log_dir)
}

/// Ensures the active log directory exists and returns its path.
///
/// Refuses directories outside the resolved per-user base so a missing
/// `LOCALAPPDATA` cannot silently redirect logs into a shared temp directory.
pub fn ensure_log_dir() -> io::Result<PathBuf> {
    let dir = log_dir();
    let is_per_user = user_local_app_data_dir().is_some_and(|base| dir.starts_with(base));
    if !is_per_user {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "no per-user local app data directory available for logs",
        ));
    }
    ensure_dir(&dir)?;
    Ok(dir)
}

static WRITE_PROBE_COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Returns whether the active log directory can be created and written to.
pub fn log_dir_writable() -> bool {
    let Ok(dir) = ensure_log_dir() else {
        return false;
    };
    let pid = std::process::id();
    let counter = WRITE_PROBE_COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let probe_path = dir.join(format!(".write-probe-{pid}-{nanos}-{counter}"));
    let created = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe_path)
        .is_ok();
    if created {
        let _ = fs::remove_file(&probe_path);
    }
    created
}

/// Logs one structured event, reporting only the error kind on failure.
pub fn log_event(level: &str, event: &str, message: &str) {
    if let Err(error) = try_log_event(level, event, message) {
        let kind = error.kind();
        eprintln!("droid-windows logging failed ({kind:?})");
    }
}

/// Logs one structured event and returns any I/O error to the caller.
pub fn try_log_event(level: &str, event: &str, message: &str) -> io::Result<()> {
    let dir = ensure_log_dir()?;
    let path = dir.join(LOG_FILE_NAME);
    let entry = LogEntry::new(level, event, message);
    let _guard = WRITE_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    write_entry(&path, &entry)
}

/// Appends one normalized JSONL entry, rotating the file at 1 MiB.
pub fn write_entry(path: &Path, entry: &LogEntry) -> io::Result<()> {
    write_entry_with_limits(path, entry, MAX_LOG_BYTES, MAX_ROTATED_FILES)
}

fn write_entry_with_limits(
    path: &Path,
    entry: &LogEntry,
    max_bytes: u64,
    keep_files: usize,
) -> io::Result<()> {
    let process = if entry.process.trim().is_empty() {
        PROCESS_NAME.to_string()
    } else {
        sanitize_event(&entry.process)
    };
    let normalized = LogEntry {
        timestamp: entry.timestamp.clone(),
        level: normalize_level(&entry.level).to_string(),
        process,
        event: sanitize_event(&entry.event),
        message: sanitize_message(&entry.message),
    };
    let line = serde_json::to_string(&normalized).map_err(io::Error::other)?;
    let line_bytes = u64::try_from(line.len()).unwrap_or(u64::MAX);
    let incoming_bytes = line_bytes.saturating_add(1);

    if let Some(parent) = non_empty_parent(path) {
        ensure_dir(parent)?;
    }

    let current_size = fs::metadata(path).map(|meta| meta.len()).unwrap_or(0);
    if current_size > 0 && current_size.saturating_add(incoming_bytes) > max_bytes {
        rotate_log_file(path, keep_files)?;
    }

    let mut file = OpenOptions::new().create(true).append(true).open(path)?;
    file.write_all(line.as_bytes())?;
    file.write_all(b"\n")?;
    file.flush()
}

fn rotate_log_file(path: &Path, keep_files: usize) -> io::Result<()> {
    if keep_files == 0 {
        return remove_if_exists(path);
    }
    for index in (1..=keep_files).rev() {
        let destination = rotated_path(path, index);
        remove_if_exists(&destination)?;
        let source = if index == 1 {
            path.to_path_buf()
        } else {
            rotated_path(path, index - 1)
        };
        if source.exists() {
            fs::rename(&source, &destination)?;
        }
    }
    Ok(())
}

fn rotated_path(path: &Path, index: usize) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(format!(".{index}"));
    PathBuf::from(name)
}

fn remove_if_exists(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
    }
}

fn ensure_dir(dir: &Path) -> io::Result<()> {
    fs::create_dir_all(dir)
}

fn non_empty_parent(path: &Path) -> Option<&Path> {
    match path.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => Some(parent),
        _ => None,
    }
}

/// Redacts secret-like values from a string.
pub fn redact(input: &str) -> String {
    let without_assignments = redact_key_assignments(input);
    let without_schemes = redact_scheme_tokens(&without_assignments);
    let without_urls = redact_url_userinfo(&without_schemes);
    redact_known_tokens(&without_urls)
}

const SENSITIVE_KEYS: [&str; 11] = [
    "droid_provider_api_key",
    "x-api-key",
    "api_key",
    "api-key",
    "apikey",
    "token",
    "secret",
    "password",
    "passwd",
    "authorization",
    "cookie",
];

const AUTH_SCHEMES: [&[u8]; 2] = [b"bearer", b"basic"];

fn redact_key_assignments(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut output = String::with_capacity(input.len());
    let mut copied = 0;
    let mut index = 0;
    while index < bytes.len() {
        let Some((match_end, value_start, value_end)) = match_key_assignment(bytes, index) else {
            index += 1;
            continue;
        };
        if &input[value_start..value_end] != REDACTED {
            output.push_str(&input[copied..value_start]);
            output.push_str(REDACTED);
            copied = value_end;
        }
        index = match_end;
    }
    if copied == 0 {
        input.to_string()
    } else {
        output.push_str(&input[copied..]);
        output
    }
}

fn match_key_assignment(bytes: &[u8], start: usize) -> Option<(usize, usize, usize)> {
    // Allow compound identifiers such as `OPENAI_API_KEY` or `client_secret`,
    // while still rejecting matches embedded in an alphanumeric word.
    if start > 0 && bytes[start - 1].is_ascii_alphanumeric() {
        return None;
    }
    let mut key_len = None;
    for key in SENSITIVE_KEYS {
        if token_matches_ignore_case(&bytes[start..], key.as_bytes()) {
            key_len = Some(key.len());
            break;
        }
    }
    let key_end = start + key_len?;
    if key_end < bytes.len() && is_identifier_byte(bytes[key_end]) {
        return None;
    }
    let is_header = key_is_header(bytes, start, key_end);

    let mut cursor = key_end;
    if cursor < bytes.len() && matches!(bytes[cursor], b'"' | b'\'') {
        cursor += 1;
    }
    cursor = skip_ascii_whitespace(bytes, cursor);
    if cursor >= bytes.len() || !matches!(bytes[cursor], b'=' | b':') {
        return None;
    }
    cursor += 1;
    cursor = skip_ascii_whitespace(bytes, cursor);
    if cursor >= bytes.len() {
        return None;
    }
    // Let the scheme pass preserve `Bearer`/`Basic` while it redacts the token.
    if starts_with_auth_scheme(bytes, cursor) {
        return None;
    }

    let quote = bytes[cursor];
    if matches!(quote, b'"' | b'\'') {
        let value_start = cursor + 1;
        let mut scan = value_start;
        while scan < bytes.len() {
            if bytes[scan] == b'\\' && scan + 1 < bytes.len() {
                scan += 2;
                continue;
            }
            if bytes[scan] == quote {
                break;
            }
            scan += 1;
        }
        if scan == value_start {
            return None;
        }
        let match_end = if scan < bytes.len() { scan + 1 } else { scan };
        Some((match_end, value_start, scan))
    } else if is_header {
        // Header values such as `Cookie: a=b; c=d` span delimiters until the
        // end of the line.
        let value_start = cursor;
        let mut scan = value_start;
        while scan < bytes.len() && !matches!(bytes[scan], b'\r' | b'\n') {
            scan += 1;
        }
        Some((scan, value_start, scan))
    } else {
        let value_start = cursor;
        let mut scan = value_start;
        while scan < bytes.len() && !is_assignment_delimiter(bytes[scan]) {
            scan += 1;
        }
        if scan == value_start {
            return None;
        }
        Some((scan, value_start, scan))
    }
}

fn key_is_header(bytes: &[u8], start: usize, key_end: usize) -> bool {
    let mut ident_start = start;
    while ident_start > 0 && is_identifier_byte(bytes[ident_start - 1]) {
        ident_start -= 1;
    }
    let ident = &bytes[ident_start..key_end];
    [
        "authorization",
        "proxy-authorization",
        "cookie",
        "set-cookie",
    ]
    .iter()
    .any(|header| ident.eq_ignore_ascii_case(header.as_bytes()))
}

fn starts_with_auth_scheme(bytes: &[u8], start: usize) -> bool {
    for scheme in AUTH_SCHEMES {
        if token_matches_ignore_case(&bytes[start..], scheme) {
            let after = start + scheme.len();
            if after < bytes.len() && bytes[after].is_ascii_whitespace() {
                return true;
            }
        }
    }
    false
}

fn redact_scheme_tokens(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut output = String::with_capacity(input.len());
    let mut copied = 0;
    let mut index = 0;
    while index < bytes.len() {
        let preceding_is_word = index > 0 && is_word_byte(bytes[index - 1]);
        if preceding_is_word {
            index += 1;
            continue;
        }
        let Some(scheme_len) = match_auth_scheme(&bytes[index..]) else {
            index += 1;
            continue;
        };
        let Some((token_start, token_end)) = match_scheme_token(bytes, index + scheme_len) else {
            index += 1;
            continue;
        };
        if &input[token_start..token_end] != REDACTED {
            output.push_str(&input[copied..token_start]);
            output.push_str(REDACTED);
            copied = token_end;
        }
        index = token_end;
    }
    if copied == 0 {
        input.to_string()
    } else {
        output.push_str(&input[copied..]);
        output
    }
}

fn match_auth_scheme(bytes: &[u8]) -> Option<usize> {
    for scheme in AUTH_SCHEMES {
        if token_matches_ignore_case(bytes, scheme) {
            return Some(scheme.len());
        }
    }
    None
}

fn match_scheme_token(bytes: &[u8], mut cursor: usize) -> Option<(usize, usize)> {
    if cursor >= bytes.len() || !bytes[cursor].is_ascii_whitespace() {
        return None;
    }
    while cursor < bytes.len() && bytes[cursor].is_ascii_whitespace() {
        cursor += 1;
    }
    let token_start = cursor;
    while cursor < bytes.len() && is_scheme_token_byte(bytes[cursor]) {
        cursor += 1;
    }
    if cursor > token_start {
        Some((token_start, cursor))
    } else {
        None
    }
}

fn redact_url_userinfo(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut output = String::with_capacity(input.len());
    let mut copied = 0;
    let mut index = 0;
    while index < bytes.len() {
        if !is_url_scheme_start(bytes, index) {
            index += 1;
            continue;
        }
        let Some(scheme_end) = scan_url_scheme(bytes, index) else {
            index += 1;
            continue;
        };
        let authority_start = scheme_end + 3;
        let mut cursor = authority_start;
        let mut at_index = None;
        while cursor < bytes.len() {
            let byte = bytes[cursor];
            if matches!(
                byte,
                b'/' | b'?' | b'#' | b'@' | b' ' | b'\t' | b'\r' | b'\n'
            ) {
                if byte == b'@' {
                    at_index = Some(cursor);
                }
                break;
            }
            cursor += 1;
        }
        let Some(at_index) = at_index else {
            index = scheme_end;
            continue;
        };
        if at_index > authority_start && &input[authority_start..at_index] != REDACTED {
            output.push_str(&input[copied..authority_start]);
            output.push_str(REDACTED);
            copied = at_index;
        }
        index = at_index + 1;
    }
    if copied == 0 {
        input.to_string()
    } else {
        output.push_str(&input[copied..]);
        output
    }
}

fn is_url_scheme_start(bytes: &[u8], index: usize) -> bool {
    if index > 0 && is_word_byte(bytes[index - 1]) {
        return false;
    }
    bytes[index].is_ascii_alphabetic()
}

fn scan_url_scheme(bytes: &[u8], start: usize) -> Option<usize> {
    let mut cursor = start + 1;
    while cursor < bytes.len() {
        let byte = bytes[cursor];
        if byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'.' | b'-') {
            cursor += 1;
        } else {
            break;
        }
    }
    if cursor + 3 <= bytes.len()
        && bytes[cursor] == b':'
        && bytes[cursor + 1] == b'/'
        && bytes[cursor + 2] == b'/'
    {
        Some(cursor)
    } else {
        None
    }
}

const MIN_PREFIXED_TOKEN_CHARS: usize = 6;

fn redact_known_tokens(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut output = String::with_capacity(input.len());
    let mut copied = 0;
    let mut index = 0;
    while index < bytes.len() {
        let preceding_is_word = index > 0 && is_word_byte(bytes[index - 1]);
        if preceding_is_word {
            index += 1;
            continue;
        }
        let Some(token_end) = match_known_token(bytes, index) else {
            index += 1;
            continue;
        };
        if &input[index..token_end] != REDACTED {
            output.push_str(&input[copied..index]);
            output.push_str(REDACTED);
            copied = token_end;
        }
        index = token_end;
    }
    if copied == 0 {
        input.to_string()
    } else {
        output.push_str(&input[copied..]);
        output
    }
}

fn match_known_token(bytes: &[u8], index: usize) -> Option<usize> {
    let rest = &bytes[index..];
    for prefix in [b"sk-", b"pk-", b"rk-"] {
        if rest.starts_with(prefix) {
            let token_start = index + prefix.len();
            let mut cursor = token_start;
            while cursor < bytes.len() && is_sk_token_byte(bytes[cursor]) {
                cursor += 1;
            }
            if cursor - token_start >= MIN_PREFIXED_TOKEN_CHARS {
                return Some(cursor);
            }
        }
    }
    if rest.starts_with(b"gh") && index + 3 < bytes.len() {
        let kind = bytes[index + 2];
        if matches!(kind, b'p' | b'o' | b'u' | b's' | b'r') && bytes[index + 3] == b'_' {
            let token_start = index + 4;
            let mut cursor = token_start;
            while cursor < bytes.len() && bytes[cursor].is_ascii_alphanumeric() {
                cursor += 1;
            }
            if cursor - token_start >= 8 {
                return Some(cursor);
            }
        }
    }
    if rest.starts_with(b"github_pat_") {
        let token_start = index + b"github_pat_".len();
        let mut cursor = token_start;
        while cursor < bytes.len()
            && (bytes[cursor].is_ascii_alphanumeric() || bytes[cursor] == b'_')
        {
            cursor += 1;
        }
        if cursor - token_start >= 8 {
            return Some(cursor);
        }
    }
    if rest.starts_with(b"AKIA") {
        let token_start = index + 4;
        let mut cursor = token_start;
        while cursor < bytes.len()
            && (bytes[cursor].is_ascii_uppercase() || bytes[cursor].is_ascii_digit())
        {
            cursor += 1;
        }
        if cursor - token_start >= 12 {
            return Some(cursor);
        }
    }
    if rest.starts_with(b"eyJ") {
        return match_jwt(rest).map(|len| index + len);
    }
    None
}

fn match_jwt(bytes: &[u8]) -> Option<usize> {
    let mut cursor = 0;
    for segment in 0..3 {
        let start = cursor;
        while cursor < bytes.len() && is_jwt_byte(bytes[cursor]) {
            cursor += 1;
        }
        if cursor == start {
            return None;
        }
        if segment < 2 {
            if cursor >= bytes.len() || bytes[cursor] != b'.' {
                return None;
            }
            cursor += 1;
        }
    }
    Some(cursor)
}

fn is_jwt_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-')
}

fn token_matches_ignore_case(haystack: &[u8], needle: &[u8]) -> bool {
    haystack.len() >= needle.len() && haystack[..needle.len()].eq_ignore_ascii_case(needle)
}

fn skip_ascii_whitespace(bytes: &[u8], mut index: usize) -> usize {
    while index < bytes.len() && bytes[index].is_ascii_whitespace() {
        index += 1;
    }
    index
}

fn is_identifier_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-')
}

fn is_word_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_'
}

fn is_assignment_delimiter(byte: u8) -> bool {
    byte.is_ascii_whitespace() || matches!(byte, b',' | b';' | b'&' | b'}' | b')' | b'"' | b'\'')
}

fn is_scheme_token_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'~' | b'+' | b'/' | b'=' | b'-')
}

fn is_sk_token_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-')
}

/// Redacts and collapses a message to a single bounded line.
pub fn sanitize_message(message: &str) -> String {
    let redacted = redact(message);
    let mut output = String::with_capacity(redacted.len().min(MAX_MESSAGE_CHARS));
    let mut pending_space = false;
    for ch in redacted.chars() {
        if ch.is_whitespace() || ch.is_control() {
            if !output.is_empty() {
                pending_space = true;
            }
        } else {
            if pending_space {
                output.push(' ');
                pending_space = false;
            }
            output.push(ch);
        }
    }
    trim_to_max_chars(&output, MAX_MESSAGE_CHARS)
}

fn sanitize_event(event: &str) -> String {
    let redacted = redact(event);
    let filtered: String = redacted
        .trim()
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '_' | '-'))
        .take(MAX_EVENT_CHARS)
        .collect();
    if filtered.is_empty() {
        "log".to_string()
    } else {
        filtered
    }
}

fn normalize_level(level: &str) -> &'static str {
    match level.trim().to_ascii_lowercase().as_str() {
        "debug" => "debug",
        "info" => "info",
        "warn" => "warn",
        "error" => "error",
        _ => "info",
    }
}

fn trim_to_max_chars(value: &str, max_chars: usize) -> String {
    if value.chars().count() <= max_chars {
        return value.to_string();
    }
    const ELLIPSIS: &str = "...";
    let keep = max_chars.saturating_sub(ELLIPSIS.len());
    let mut truncated: String = value.chars().take(keep).collect();
    truncated.push_str(ELLIPSIS);
    truncated
}

fn utc_now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| u64::try_from(duration.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

/// Formats milliseconds since the Unix epoch as `YYYY-MM-DDTHH:MM:SS.mmmZ`.
pub fn format_utc_timestamp(millis: u64) -> String {
    let total_seconds = millis / 1000;
    let ms = millis % 1000;
    let days = total_seconds / 86_400;
    let secs_of_day = total_seconds % 86_400;
    let hour = secs_of_day / 3600;
    let minute = (secs_of_day % 3600) / 60;
    let second = secs_of_day % 60;
    let (year, month, day) = civil_from_days(i64::try_from(days).unwrap_or(i64::MAX));
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{ms:03}Z")
}

/// Converts days since 1970-01-01 to `(year, month, day)` (Howard Hinnant).
fn civil_from_days(days_since_epoch: i64) -> (i64, u32, u32) {
    let shifted = days_since_epoch + 719_468;
    let era = if shifted >= 0 {
        shifted
    } else {
        shifted - 146_096
    } / 146_097;
    let day_of_era = (shifted - era * 146_097) as u64;
    let year_of_era =
        (day_of_era - day_of_era / 1460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era as i64 + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_prime = (5 * day_of_year + 2) / 153;
    let day = (day_of_year - (153 * month_prime + 2) / 5 + 1) as u32;
    let month = if month_prime < 10 {
        month_prime + 3
    } else {
        month_prime - 9
    } as u32;
    (if month <= 2 { year + 1 } else { year }, month, day)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_DIR_COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TestDir {
        path: PathBuf,
    }

    impl TestDir {
        fn new(name: &str) -> Self {
            let counter = TEST_DIR_COUNTER.fetch_add(1, Ordering::Relaxed);
            let pid = std::process::id();
            let unique = format!("{name}-{pid}-{counter}");
            let path = std::env::temp_dir().join(format!("dw-test-{unique}"));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).expect("create test directory");
            Self { path }
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(self.path.as_path());
        }
    }

    fn test_entry(level: &str, event: &str, message: &str) -> LogEntry {
        LogEntry {
            timestamp: "2026-12-20T00:00:00.000Z".to_string(),
            level: level.to_string(),
            process: "droid-windows".to_string(),
            event: event.to_string(),
            message: message.to_string(),
        }
    }

    #[test]
    fn redacts_sk_tokens() {
        let input = "auth failed for sk-proj-abc123456789 and sk-ant-api03-xyz987654";
        let output = redact(input);
        assert_eq!(output.matches(REDACTED).count(), 2);
        assert!(!output.contains("sk-proj"));
        assert!(!output.contains("abc123456789"));
        assert!(!output.contains("sk-ant"));
        assert!(!output.contains("xyz987654"));
    }

    #[test]
    fn does_not_redact_words_containing_sk_dash() {
        assert_eq!(redact("task-1234567890 done"), "task-1234567890 done");
        assert_eq!(redact("sk-short"), "sk-short");
    }

    #[test]
    fn redacts_bearer_tokens() {
        let header = redact("Authorization: Bearer abc.def-123_XYZ");
        assert_eq!(header, "Authorization: Bearer [REDACTED]");
        assert_eq!(redact("bearer topsecret-token"), "bearer [REDACTED]");
        assert_eq!(redact("Bearer [REDACTED]"), "Bearer [REDACTED]");
    }

    #[test]
    fn redacts_quoted_and_bare_key_assignments() {
        assert_eq!(
            redact("api_key=abc123secret next"),
            "api_key=[REDACTED] next"
        );
        let dashed = redact("api-key: xyz987, done");
        assert_eq!(dashed, "api-key: [REDACTED], done");
        let quoted = redact("\"api_key\": \"quoted secret\"");
        assert_eq!(quoted, "\"api_key\": \"[REDACTED]\"");
        let single = redact("'api-key': 'single secret'");
        assert_eq!(single, "'api-key': '[REDACTED]'");
        let env = redact("DROID_PROVIDER_API_KEY=sk-abc123456789");
        assert_eq!(env, "DROID_PROVIDER_API_KEY=[REDACTED]");
        assert_eq!(redact("apiKey = camelSecret"), "apiKey = [REDACTED]");
        let benign = redact("model api_key count is fine");
        assert_eq!(benign, "model api_key count is fine");
    }

    #[test]
    fn redacts_scheme_auth_and_headers() {
        assert_eq!(
            redact("Authorization: Basic dXNlcjpwYXNz"),
            "Authorization: Basic [REDACTED]"
        );
        assert_eq!(
            redact("Authorization:\tBearer abc123"),
            "Authorization:\tBearer [REDACTED]"
        );
        assert_eq!(
            redact("authorization: token abc123"),
            "authorization: [REDACTED]"
        );
        assert_eq!(
            redact("Cookie: session=abc123; theme=dark"),
            "Cookie: [REDACTED]"
        );
        assert_eq!(redact("Set-Cookie: sid=xyz987"), "Set-Cookie: [REDACTED]");
    }

    #[test]
    fn redacts_compound_and_generic_key_assignments() {
        assert_eq!(
            redact("OPENAI_API_KEY=abc123secret"),
            "OPENAI_API_KEY=[REDACTED]"
        );
        assert_eq!(
            redact("ANTHROPIC_API_KEY: xyz987"),
            "ANTHROPIC_API_KEY: [REDACTED]"
        );
        assert_eq!(
            redact("client_secret=plainsecret"),
            "client_secret=[REDACTED]"
        );
        assert_eq!(redact("token=abc123&x=1"), "token=[REDACTED]&x=1");
        assert_eq!(
            redact("password = hunter2, done"),
            "password = [REDACTED], done"
        );
        assert_eq!(redact("passwd=secret"), "passwd=[REDACTED]");
    }

    #[test]
    fn redacts_provider_token_patterns() {
        for token in [
            "pk-live-12345678",
            "rk-test-12345678",
            "ghp_12345678abcdef",
            "github_pat_11AAAAAA_bbbbbb",
            "AKIAIOSFODNN7EXAMPLE",
            "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.signature123",
        ] {
            assert_eq!(redact(token), REDACTED, "token should be redacted");
        }
    }

    #[test]
    fn redacts_url_userinfo() {
        assert_eq!(
            redact("cannot reach https://alice:hunter2@example.invalid/api"),
            "cannot reach https://[REDACTED]@example.invalid/api"
        );
        assert_eq!(
            redact("https://example.invalid/path"),
            "https://example.invalid/path"
        );
    }

    #[test]
    fn redaction_is_idempotent() {
        let input = "Authorization: Bearer sk-secret123456 api_key=\"abc\"";
        let once = redact(input);
        assert_eq!(redact(&once), once);
        let expected = "Authorization: Bearer [REDACTED] api_key=\"[REDACTED]\"";
        assert_eq!(once, expected);
    }

    #[test]
    fn sanitize_collapses_newlines_and_controls() {
        let output = sanitize_message("line one\nline two\r\n\tline three\u{0007}end");
        assert_eq!(output, "line one line two line three end");
        assert!(!output.contains('\n'));
        assert!(!output.contains('\r'));
    }

    #[test]
    fn sanitize_redacts_and_caps_messages() {
        let redacted = sanitize_message("failed with api_key=supersecret\nnext");
        assert_eq!(redacted, "failed with api_key=[REDACTED] next");
        assert!(!redacted.contains("supersecret"));

        let long = "a".repeat(MAX_MESSAGE_CHARS + 100);
        let capped = sanitize_message(&long);
        assert_eq!(capped.chars().count(), MAX_MESSAGE_CHARS);
        assert!(capped.ends_with("..."));
    }

    #[test]
    fn write_entry_creates_directories_and_jsonl_fields() {
        let dir = TestDir::new("jsonl");
        let path = dir.path.join("nested").join("logs").join("app.log");
        let entry = test_entry("info", "app.start", "started");
        write_entry(&path, &entry).expect("write log entry");

        let contents = fs::read_to_string(&path).expect("read log file");
        assert!(contents.ends_with('\n'));
        let mut lines = contents.lines();
        let line = lines.next().expect("first log line");
        assert!(lines.next().is_none());
        let value: serde_json::Value = serde_json::from_str(line).expect("parse jsonl");
        let object = value.as_object().expect("json object");
        assert_eq!(object.len(), 5);
        let timestamp = "2026-12-20T00:00:00.000Z";
        assert_eq!(value["timestamp"].as_str(), Some(timestamp));
        assert_eq!(value["level"].as_str(), Some("info"));
        assert_eq!(value["process"].as_str(), Some("droid-windows"));
        assert_eq!(value["event"].as_str(), Some("app.start"));
        assert_eq!(value["message"].as_str(), Some("started"));
    }

    #[test]
    fn write_entry_sanitizes_untrusted_fields() {
        let dir = TestDir::new("sanitize");
        let path = dir.path.join("app.log");
        let entry = test_entry("INFO", "bad event!", "api_key=topsecret\nsecond line");
        write_entry(&path, &entry).expect("write log entry");

        let contents = fs::read_to_string(&path).expect("read log file");
        assert_eq!(contents.lines().count(), 1);
        assert!(!contents.contains("topsecret"));
        let value: serde_json::Value = serde_json::from_str(&contents).expect("parse jsonl");
        assert_eq!(value["level"].as_str(), Some("info"));
        assert_eq!(value["event"].as_str(), Some("badevent"));
        let message = value["message"].as_str();
        assert_eq!(message, Some("api_key=[REDACTED] second line"));
    }

    #[test]
    fn rotates_logs_and_keeps_at_most_three_backups() {
        let dir = TestDir::new("rotation");
        let path = dir.path.join("app.log");
        let message = "x".repeat(40);
        for _ in 0..24 {
            let entry = test_entry("info", "test.event", &message);
            write_entry_with_limits(&path, &entry, 400, MAX_ROTATED_FILES)
                .expect("write rotated entry");
        }

        assert!(path.exists());
        for index in 1..=MAX_ROTATED_FILES {
            let rotated = rotated_path(&path, index);
            assert!(rotated.exists(), "missing rotated file .{index}");
            let size = fs::metadata(&rotated).expect("rotated metadata").len();
            assert!(size <= 400, "rotated .{index} too large: {size}");
        }
        assert!(!rotated_path(&path, MAX_ROTATED_FILES + 1).exists());

        let file_count = fs::read_dir(dir.path.as_path())
            .expect("read log dir")
            .filter_map(Result::ok)
            .count();
        assert_eq!(file_count, MAX_ROTATED_FILES + 1);

        let current_size = fs::metadata(&path).expect("current metadata").len();
        assert!(current_size <= 400);
    }

    #[test]
    fn default_limits_match_contract() {
        assert_eq!(MAX_LOG_BYTES, 1024 * 1024);
        assert_eq!(MAX_ROTATED_FILES, 3);
    }

    #[test]
    fn default_log_dir_ends_with_droid_logs() {
        let dir = default_log_dir();
        assert!(dir.ends_with(Path::new("Droid").join("logs")));
        let local = std::env::var_os("LOCALAPPDATA");
        let local = local.filter(|value| !value.is_empty());
        if let Some(local) = local {
            assert!(dir.starts_with(PathBuf::from(local)));
        }
    }

    #[test]
    fn ensure_dir_creates_nested_directories() {
        let dir = TestDir::new("ensure");
        let nested = dir.path.join("a").join("b").join("c");
        ensure_dir(&nested).expect("create nested directories");
        ensure_dir(&nested).expect("creating existing directories succeeds");
        assert!(nested.is_dir());
    }

    #[test]
    fn formats_utc_timestamps_with_milliseconds() {
        assert_eq!(format_utc_timestamp(0), "1970-01-01T00:00:00.000Z");
        let known = format_utc_timestamp(1_700_000_000_123);
        assert_eq!(known, "2023-11-14T22:13:20.123Z");
        let entry = LogEntry::new("info", "app.start", "ready");
        assert_eq!(entry.timestamp.len(), 24);
        assert!(entry.timestamp.ends_with('Z'));
        assert_eq!(entry.process, "droid-windows");
    }
}
