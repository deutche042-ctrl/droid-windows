//! Non-secret user settings stored under `%LOCALAPPDATA%\Droid\data\settings.json`.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

use crate::atomic_file::write_atomic;

fn default_theme() -> String {
    "system".to_string()
}

fn default_permission_mode() -> String {
    "ask".to_string()
}

fn default_thinking_level() -> String {
    "off".to_string()
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_permission_mode")]
    pub permission_mode: String,
    #[serde(default)]
    pub workspace_roots: Vec<String>,
    #[serde(default = "default_thinking_level")]
    pub default_thinking_level: String,
    #[serde(default = "default_true")]
    pub include_attachment_text: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: default_theme(),
            permission_mode: default_permission_mode(),
            workspace_roots: Vec::new(),
            default_thinking_level: default_thinking_level(),
            include_attachment_text: true,
        }
    }
}

impl AppSettings {
    pub fn validate(&self) -> Result<(), String> {
        if !matches!(self.theme.as_str(), "system" | "dark" | "light") {
            return Err("Theme must be system, dark or light.".to_string());
        }
        if !matches!(self.permission_mode.as_str(), "full_access" | "ask") {
            return Err("Permission mode must be full_access or ask.".to_string());
        }
        if self.workspace_roots.len() > 16 {
            return Err("At most 16 workspace roots can be configured.".to_string());
        }
        for root in &self.workspace_roots {
            let trimmed = root.trim();
            if trimmed.is_empty() || trimmed.chars().count() > 500 {
                return Err("Workspace roots must be non-empty paths.".to_string());
            }
        }
        if !crate::provider::THINKING_LEVELS.contains(&self.default_thinking_level.as_str()) {
            return Err("Default thinking level is not supported.".to_string());
        }
        Ok(())
    }

    pub fn is_ask(&self) -> bool {
        self.permission_mode == "ask"
    }
}

pub struct SettingsStore {
    path: PathBuf,
}

impl SettingsStore {
    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn load(&self) -> AppSettings {
        let Ok(text) = fs::read_to_string(&self.path) else {
            return AppSettings::default();
        };
        let Ok(settings) = serde_json::from_str::<AppSettings>(&text) else {
            return AppSettings::default();
        };
        if settings.validate().is_err() {
            return AppSettings::default();
        }
        settings
    }

    pub fn save(&self, settings: &AppSettings) -> Result<(), String> {
        settings.validate()?;
        let bytes = serde_json::to_vec_pretty(settings)
            .map_err(|_| "Unable to serialize settings.".to_string())?;
        write_atomic(&self.path, &bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_round_trip_and_validate() {
        let root = std::env::temp_dir().join(format!(
            "droid-settings-test-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        let store = SettingsStore::new(root.join("settings.json"));
        assert!(
            AppSettings::default().is_ask(),
            "first-run permission mode must be Ask"
        );
        assert!(!store.path().exists());
        assert!(store.load().is_ask());
        let settings = AppSettings {
            permission_mode: "full_access".to_string(),
            theme: "dark".to_string(),
            workspace_roots: vec![root.join("work").display().to_string()],
            ..AppSettings::default()
        };
        store.save(&settings).expect("save");
        assert_eq!(store.load(), settings);
        let mut bad = settings.clone();
        bad.permission_mode = "yolo".to_string();
        assert!(store.save(&bad).is_err());
        let _ = fs::remove_dir_all(root);
    }
}
