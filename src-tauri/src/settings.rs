//! Non-secret user settings stored under `%LOCALAPPDATA%\Droid\data\settings.json`.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

use crate::atomic_file::write_atomic;

pub const SETTINGS_SCHEMA_VERSION: u32 = 2;

fn default_schema_version() -> u32 {
    SETTINGS_SCHEMA_VERSION
}

fn default_theme() -> String {
    "system".to_string()
}

fn default_palette() -> String {
    "periwinkle".to_string()
}

fn default_custom_accent() -> String {
    "#5A5FD6".to_string()
}

fn default_material() -> String {
    "glass".to_string()
}

fn default_animation_style() -> String {
    "gentle".to_string()
}

fn default_animation_intensity() -> String {
    "balanced".to_string()
}

fn default_animation_speed() -> f64 {
    1.0
}

fn default_density() -> String {
    "comfortable".to_string()
}

fn default_sidebar_width() -> u32 {
    264
}

fn default_spacing_scale() -> f64 {
    1.0
}

fn default_typography_family() -> String {
    "system".to_string()
}

fn default_typography_size() -> u32 {
    15
}

fn default_typography_weight() -> u32 {
    400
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

fn default_false() -> bool {
    false
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceSettings {
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_palette")]
    pub palette: String,
    #[serde(default = "default_custom_accent")]
    pub custom_accent: String,
    #[serde(default = "default_material")]
    pub material: String,
    #[serde(default = "default_animation_style")]
    pub animation_style: String,
    #[serde(default = "default_animation_intensity")]
    pub animation_intensity: String,
    #[serde(default = "default_animation_speed")]
    pub animation_speed: f64,
    #[serde(default = "default_false")]
    pub reduced_motion: bool,
    #[serde(default = "default_true")]
    pub follow_system_motion: bool,
    #[serde(default = "default_density")]
    pub density: String,
    #[serde(default = "default_sidebar_width")]
    pub sidebar_width: u32,
    #[serde(default = "default_spacing_scale")]
    pub spacing_scale: f64,
    #[serde(default = "default_true")]
    pub open_sidebar_on_launch: bool,
    #[serde(default = "default_typography_family")]
    pub typography_family: String,
    #[serde(default = "default_typography_size")]
    pub typography_size: u32,
    #[serde(default = "default_typography_weight")]
    pub typography_weight: u32,
    #[serde(default = "default_true")]
    pub enable_blur: bool,
    #[serde(default = "default_true")]
    pub enable_transparency: bool,
    #[serde(default = "default_true")]
    pub enable_glow: bool,
    #[serde(default = "default_true")]
    pub enable_shadows: bool,
    #[serde(default = "default_false")]
    pub enable_refraction: bool,
    #[serde(default = "default_true")]
    pub enable_highlights: bool,
    #[serde(default = "default_false")]
    pub always_show_focus: bool,
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self {
            theme: default_theme(),
            palette: default_palette(),
            custom_accent: default_custom_accent(),
            material: default_material(),
            animation_style: default_animation_style(),
            animation_intensity: default_animation_intensity(),
            animation_speed: default_animation_speed(),
            reduced_motion: false,
            follow_system_motion: true,
            density: default_density(),
            sidebar_width: default_sidebar_width(),
            spacing_scale: default_spacing_scale(),
            open_sidebar_on_launch: true,
            typography_family: default_typography_family(),
            typography_size: default_typography_size(),
            typography_weight: default_typography_weight(),
            enable_blur: true,
            enable_transparency: true,
            enable_glow: true,
            enable_shadows: true,
            enable_refraction: false,
            enable_highlights: true,
            always_show_focus: false,
        }
    }
}

impl AppearanceSettings {
    pub fn validate(&self) -> Result<(), String> {
        if !matches!(self.theme.as_str(), "system" | "dark" | "light") {
            return Err("Theme must be system, dark or light.".to_string());
        }
        if !matches!(
            self.palette.as_str(),
            "periwinkle" | "oled" | "warm" | "custom"
        ) {
            return Err("Palette must be periwinkle, oled, warm or custom.".to_string());
        }
        let accent = self.custom_accent.trim();
        if accent.len() != 7
            || !accent.starts_with('#')
            || !accent[1..].chars().all(|ch| ch.is_ascii_hexdigit())
        {
            return Err("Custom accent must be a six-digit hex colour.".to_string());
        }
        if !matches!(
            self.material.as_str(),
            "solid" | "glass" | "acrylic" | "frosted" | "minimal"
        ) {
            return Err("Material must be solid, glass, acrylic, frosted or minimal.".to_string());
        }
        if !matches!(
            self.animation_style.as_str(),
            "gentle" | "snappy" | "playful"
        ) {
            return Err("Animation style is not supported.".to_string());
        }
        if !matches!(
            self.animation_intensity.as_str(),
            "subtle" | "balanced" | "expressive"
        ) {
            return Err("Animation intensity is not supported.".to_string());
        }
        if !self.animation_speed.is_finite() || !(0.5..=2.0).contains(&self.animation_speed) {
            return Err("Animation speed must be between 0.5 and 2.".to_string());
        }
        if !matches!(
            self.density.as_str(),
            "compact" | "comfortable" | "spacious"
        ) {
            return Err("Layout density is not supported.".to_string());
        }
        if !(220..=360).contains(&self.sidebar_width) {
            return Err("Sidebar width must be between 220 and 360 pixels.".to_string());
        }
        if !self.spacing_scale.is_finite() || !(0.85..=1.25).contains(&self.spacing_scale) {
            return Err("Spacing scale must be between 0.85 and 1.25.".to_string());
        }
        if !matches!(
            self.typography_family.as_str(),
            "system" | "segoe" | "rounded" | "mono"
        ) {
            return Err("Typography family is not supported.".to_string());
        }
        if !(13..=20).contains(&self.typography_size) {
            return Err("Typography size must be between 13 and 20 pixels.".to_string());
        }
        if !(300..=700).contains(&self.typography_weight)
            || !self.typography_weight.is_multiple_of(100)
        {
            return Err("Typography weight must be 300-700 in steps of 100.".to_string());
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    #[serde(default)]
    pub appearance: AppearanceSettings,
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
            schema_version: SETTINGS_SCHEMA_VERSION,
            appearance: AppearanceSettings::default(),
            permission_mode: default_permission_mode(),
            workspace_roots: Vec::new(),
            default_thinking_level: default_thinking_level(),
            include_attachment_text: true,
        }
    }
}

/// Migrates legacy v1 flat settings (and tolerates partial payloads) into the
/// nested v2 shape before deserializing. Unknown fields are ignored by serde.
pub fn migrate_legacy_settings(mut value: Value) -> Value {
    let Some(object) = value.as_object_mut() else {
        return serde_json::to_value(AppSettings::default()).unwrap_or(Value::Null);
    };
    let legacy_theme = object
        .remove("theme")
        .and_then(|theme| theme.as_str().map(str::to_string));
    let version = object
        .get("schemaVersion")
        .and_then(Value::as_u64)
        .unwrap_or(1);
    if version < u64::from(SETTINGS_SCHEMA_VERSION) || !object.contains_key("appearance") {
        let mut appearance = match object.get("appearance").cloned() {
            Some(Value::Object(map)) => Value::Object(map),
            _ => json!({}),
        };
        if let Some(map) = appearance.as_object_mut() {
            if !map.contains_key("theme") {
                if let Some(theme) = legacy_theme {
                    map.insert("theme".to_string(), Value::String(theme));
                }
            }
        }
        object.insert("appearance".to_string(), appearance);
        object.insert("schemaVersion".to_string(), json!(SETTINGS_SCHEMA_VERSION));
    }
    value
}

impl AppSettings {
    pub fn validate(&self) -> Result<(), String> {
        if self.schema_version != SETTINGS_SCHEMA_VERSION {
            return Err(format!(
                "Settings schema version must be {SETTINGS_SCHEMA_VERSION}."
            ));
        }
        self.appearance.validate()?;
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
        let Ok(raw) = serde_json::from_str::<Value>(&text) else {
            return AppSettings::default();
        };
        let migrated = migrate_legacy_settings(raw);
        let Ok(settings) = serde_json::from_value::<AppSettings>(migrated) else {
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
        let mut settings = AppSettings {
            permission_mode: "full_access".to_string(),
            workspace_roots: vec![root.join("work").display().to_string()],
            ..AppSettings::default()
        };
        settings.appearance.theme = "dark".to_string();
        settings.appearance.palette = "oled".to_string();
        store.save(&settings).expect("save");
        assert_eq!(store.load(), settings);
        let mut bad = settings.clone();
        bad.permission_mode = "yolo".to_string();
        assert!(store.save(&bad).is_err());
        let mut bad_appearance = settings.clone();
        bad_appearance.appearance.sidebar_width = 999;
        assert!(store.save(&bad_appearance).is_err());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn legacy_v1_settings_migrate_to_v2_without_losing_values() {
        let legacy = json!({
            "theme": "light",
            "permissionMode": "full_access",
            "workspaceRoots": ["C:\\Projects"],
            "defaultThinkingLevel": "medium",
            "includeAttachmentText": false
        });
        let migrated: AppSettings =
            serde_json::from_value(migrate_legacy_settings(legacy)).expect("migrated settings");
        assert_eq!(migrated.schema_version, SETTINGS_SCHEMA_VERSION);
        assert_eq!(migrated.appearance.theme, "light");
        assert_eq!(migrated.appearance.palette, "periwinkle");
        assert_eq!(migrated.permission_mode, "full_access");
        assert_eq!(migrated.workspace_roots, vec!["C:\\Projects".to_string()]);
        assert_eq!(migrated.default_thinking_level, "medium");
        assert!(!migrated.include_attachment_text);
        migrated.validate().expect("valid migrated settings");
    }
}
