//! Tauri IPC commands exposed to the Droid frontend.
//!
//! All inputs are validated here; I/O errors are mapped to short safe strings
//! that never include secrets, paths, or raw error objects.

use serde::{Deserialize, Serialize};

use crate::logging;

/// Application name reported by `app_info`.
const APP_NAME: &str = "Droid";
/// Application identifier reported by `health_check`.
const APPLICATION_ID: &str = "droid-windows";
/// Target platform reported by `app_info`.
const PLATFORM: &str = "windows";
/// Current implementation phase reported by `app_info`.
const PHASE: &str = "phase-1";
/// Maximum accepted length of a frontend event name.
const MAX_EVENT_NAME_LEN: usize = 64;
/// Maximum accepted length of a frontend log message.
const MAX_MESSAGE_CHARS: usize = logging::MAX_MESSAGE_CHARS;

/// Basic application metadata returned to the frontend.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub platform: String,
    pub phase: String,
}

/// Host health snapshot returned to the frontend.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthStatus {
    pub status: String,
    pub application: String,
    pub log_directory: String,
    pub log_writable: bool,
}

/// Builds the application metadata payload.
pub fn build_app_info() -> AppInfo {
    AppInfo {
        name: APP_NAME.to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: PLATFORM.to_string(),
        phase: PHASE.to_string(),
    }
}

/// Builds the health payload from resolved log directory state.
pub fn build_health_status(log_directory: String, log_writable: bool) -> HealthStatus {
    let status = if log_writable { "ok" } else { "degraded" };
    HealthStatus {
        status: status.to_string(),
        application: APPLICATION_ID.to_string(),
        log_directory,
        log_writable,
    }
}

fn validate_level(level: &str) -> Result<&'static str, String> {
    match level {
        "debug" => Ok("debug"),
        "info" => Ok("info"),
        "warn" => Ok("warn"),
        "error" => Ok("error"),
        _ => Err("level must be one of: debug, info, warn, error".to_string()),
    }
}

fn validate_event_name(event: &str) -> Result<&str, String> {
    let valid = !event.is_empty()
        && event.len() <= MAX_EVENT_NAME_LEN
        && event
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'));
    if valid {
        Ok(event)
    } else {
        Err("event must be 1-64 characters of [A-Za-z0-9._-]".to_string())
    }
}

fn validate_message(message: &str) -> Result<&str, String> {
    if message.chars().take(MAX_MESSAGE_CHARS + 1).count() > MAX_MESSAGE_CHARS {
        return Err(format!(
            "message must be at most {MAX_MESSAGE_CHARS} characters"
        ));
    }
    Ok(message)
}

/// Returns static application metadata to the webview.
#[tauri::command]
pub fn app_info() -> AppInfo {
    build_app_info()
}

/// Reports host health, including whether the log directory is writable.
#[tauri::command]
pub fn health_check() -> HealthStatus {
    let log_directory = logging::log_dir();
    let log_writable = logging::log_dir_writable();
    build_health_status(log_directory.display().to_string(), log_writable)
}

/// Validates and writes a frontend-provided log event.
#[tauri::command]
pub fn log_frontend_event(level: String, event: String, message: String) -> Result<(), String> {
    let level = validate_level(&level)?;
    let event = validate_event_name(&event)?;
    let message = validate_message(&message)?;
    logging::try_log_event(level, event, message).map_err(|error| {
        let kind = error.kind();
        format!("failed to write log entry ({kind:?})")
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_info_matches_contract() {
        let info = build_app_info();
        assert_eq!(info.name, "Droid");
        assert_eq!(info.version.as_str(), env!("CARGO_PKG_VERSION"));
        assert_eq!(info.version.as_str(), "0.1.0");
        assert_eq!(info.platform, "windows");
        assert_eq!(info.phase, "phase-1");
    }

    #[test]
    fn app_info_serializes_with_expected_keys() {
        let serialized = serde_json::to_value(build_app_info());
        let value = serialized.expect("serialize AppInfo");
        let object = value.as_object().expect("AppInfo object");
        assert_eq!(object.len(), 4);
        assert_eq!(value["name"].as_str(), Some("Droid"));
        let version = env!("CARGO_PKG_VERSION");
        assert_eq!(value["version"].as_str(), Some(version));
        assert_eq!(value["platform"].as_str(), Some("windows"));
        assert_eq!(value["phase"].as_str(), Some("phase-1"));
    }

    #[test]
    fn health_status_serializes_camel_case() {
        let directory = "C:\\logs".to_string();
        let status = build_health_status(directory, true);
        assert_eq!(status.status, "ok");
        assert_eq!(status.application, "droid-windows");
        assert_eq!(status.log_directory, "C:\\logs");
        assert!(status.log_writable);
        let serialized = serde_json::to_value(status);
        let value = serialized.expect("serialize HealthStatus");
        let object = value.as_object().expect("HealthStatus object");
        assert_eq!(object.len(), 4);
        assert_eq!(value["status"].as_str(), Some("ok"));
        assert_eq!(value["application"].as_str(), Some("droid-windows"));
        assert_eq!(value["logDirectory"].as_str(), Some("C:\\logs"));
        assert_eq!(value["logWritable"].as_bool(), Some(true));
        assert!(value.get("log_directory").is_none());
        assert!(value.get("log_writable").is_none());
    }

    #[test]
    fn health_status_reports_degraded_when_unwritable() {
        let status = build_health_status("C:\\logs".to_string(), false);
        assert_eq!(status.status, "degraded");
        assert!(!status.log_writable);
    }

    #[test]
    fn level_validation_accepts_only_known_levels() {
        for level in ["debug", "info", "warn", "error"] {
            let parsed = validate_level(level).expect("valid level");
            assert_eq!(parsed, level);
        }
        assert!(validate_level("trace").is_err());
        assert!(validate_level("INFO").is_err());
        assert!(validate_level("").is_err());
        let result = validate_level("sk-secret123456");
        let error = result.expect_err("reject unknown level");
        assert!(!error.contains("sk-secret"));
        assert!(!error.contains("123456"));
    }

    #[test]
    fn event_name_validation_enforces_character_rules() {
        for event in ["a", "ui.click", "app-ready_1", "A.Z_0-9"] {
            let parsed = validate_event_name(event).expect("valid event");
            assert_eq!(parsed, event);
        }
        let max_len = "a".repeat(MAX_EVENT_NAME_LEN);
        let parsed_max = validate_event_name(&max_len).expect("max length event");
        assert_eq!(parsed_max, max_len.as_str());
        let too_long = "a".repeat(MAX_EVENT_NAME_LEN + 1);
        assert!(validate_event_name(&too_long).is_err());
        let invalid_names = [
            "",
            "bad event",
            "bad/event",
            "bad:event",
            "line\nbreak",
            "\u{e9}vent",
        ];
        for invalid in invalid_names {
            let result = validate_event_name(invalid);
            assert!(result.is_err(), "expected invalid: {invalid}");
        }
        let result = validate_event_name("bad event sk-secret123456");
        let error = result.expect_err("reject bad event");
        assert!(!error.contains("sk-secret"));
        assert!(!error.contains("123456"));
    }

    #[test]
    fn message_validation_bounds_length() {
        let max_message = "a".repeat(MAX_MESSAGE_CHARS);
        assert!(validate_message(&max_message).is_ok());
        let too_long = "a".repeat(MAX_MESSAGE_CHARS + 1);
        let error = validate_message(&too_long).expect_err("reject long message");
        assert!(error.contains("1024"));
        let call_result = log_frontend_event(
            "info".to_string(),
            "ui.event".to_string(),
            "b".repeat(MAX_MESSAGE_CHARS + 1),
        );
        assert!(call_result.is_err());
    }
}
