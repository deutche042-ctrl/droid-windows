//! OpenAI-compatible provider configuration and Pi `models.json` generation.
//!
//! Non-secret provider metadata is stored in `%LOCALAPPDATA%\Droid\providers\provider.json`;
//! the API key lives only in Windows DPAPI storage (`credentials.rs`).

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

use crate::credentials;

pub const PI_PROVIDER_ID: &str = "droid-custom";
pub const THINKING_LEVELS: [&str; 7] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
pub const PROVIDER_APIS: [&str; 2] = ["openai-completions", "openai-responses"];
pub const DEFAULT_CONTEXT_WINDOW: u32 = 128_000;
pub const DEFAULT_MAX_TOKENS: u32 = 16_384;

fn default_context_window() -> u32 {
    DEFAULT_CONTEXT_WINDOW
}

fn default_max_tokens() -> u32 {
    DEFAULT_MAX_TOKENS
}

fn default_reasoning() -> bool {
    true
}

fn default_thinking_level() -> String {
    "off".to_string()
}

fn default_thinking_levels() -> Vec<String> {
    THINKING_LEVELS
        .iter()
        .map(|level| level.to_string())
        .collect()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderModel {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub context_window: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_tokens: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thinking_levels: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderConfig {
    pub name: String,
    pub base_url: String,
    pub api: String,
    pub model: String,
    #[serde(default = "default_context_window")]
    pub context_window: u32,
    #[serde(default = "default_max_tokens")]
    pub max_tokens: u32,
    #[serde(default = "default_reasoning")]
    pub reasoning: bool,
    #[serde(default = "default_thinking_levels")]
    pub thinking_levels: Vec<String>,
    #[serde(default = "default_thinking_level")]
    pub thinking_level: String,
    #[serde(default)]
    pub models: Vec<ProviderModel>,
}

impl Default for ProviderConfig {
    fn default() -> Self {
        Self {
            name: String::new(),
            base_url: String::new(),
            api: "openai-completions".to_string(),
            model: String::new(),
            context_window: DEFAULT_CONTEXT_WINDOW,
            max_tokens: DEFAULT_MAX_TOKENS,
            reasoning: true,
            thinking_levels: default_thinking_levels(),
            thinking_level: default_thinking_level(),
            models: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderView {
    pub name: String,
    pub base_url: String,
    pub api: String,
    pub model: String,
    pub context_window: u32,
    pub max_tokens: u32,
    pub reasoning: bool,
    pub thinking_levels: Vec<String>,
    pub thinking_level: String,
    pub models: Vec<ProviderModel>,
    pub has_api_key: bool,
}

impl From<(&ProviderConfig, bool)> for ProviderView {
    fn from((config, has_key): (&ProviderConfig, bool)) -> Self {
        Self {
            name: config.name.clone(),
            base_url: config.base_url.clone(),
            api: config.api.clone(),
            model: config.model.clone(),
            context_window: config.context_window,
            max_tokens: config.max_tokens,
            reasoning: config.reasoning,
            thinking_levels: config.thinking_levels.clone(),
            thinking_level: config.thinking_level.clone(),
            models: config.models.clone(),
            has_api_key: has_key,
        }
    }
}

fn valid_thinking_levels(levels: &[String]) -> bool {
    levels
        .iter()
        .all(|level| THINKING_LEVELS.contains(&level.as_str()))
}

fn host_from_url(raw: &str) -> Option<(String, String)> {
    let scheme_end = raw.find("://")?;
    let scheme = raw[..scheme_end].to_ascii_lowercase();
    let rest = &raw[scheme_end + 3..];
    let authority = rest
        .split(['/', '?', '#'])
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    if authority.is_empty() || authority.contains('@') {
        return None;
    }
    let host = if authority.starts_with('[') {
        authority
            .split(']')
            .next()
            .map(|value| format!("{value}]"))
            .unwrap_or_default()
    } else {
        authority.split(':').next().unwrap_or_default().to_string()
    };
    Some((scheme, host))
}

pub fn validate_base_url(raw: &str, has_key: bool) -> Result<(), String> {
    let trimmed = raw.trim();
    let Some((scheme, host)) = host_from_url(trimmed) else {
        return Err("Provider base URL is not a valid URL.".to_string());
    };
    if !trimmed.contains('.') && host != "localhost" {
        return Err("Provider base URL must name a valid host.".to_string());
    }
    if scheme == "https" {
        return Ok(());
    }
    if scheme == "http" {
        if has_key {
            return Err(
                "Plain HTTP is not allowed when an API key is supplied; use HTTPS.".to_string(),
            );
        }
        let local = host == "localhost" || host == "127.0.0.1" || host == "[::1]" || host == "::1";
        if local {
            return Ok(());
        }
        return Err(
            "Plain HTTP is allowed only for credential-free localhost provider requests."
                .to_string(),
        );
    }
    Err("Provider base URL must use HTTPS.".to_string())
}

pub fn validate_provider(config: &ProviderConfig, has_key: bool) -> Result<(), String> {
    if config.name.trim().is_empty() || config.name.chars().count() > 80 {
        return Err("Provider name is required (1-80 characters).".to_string());
    }
    validate_base_url(&config.base_url, has_key)?;
    if !PROVIDER_APIS.contains(&config.api.as_str()) {
        return Err("Provider API must be openai-completions or openai-responses.".to_string());
    }
    if config.model.trim().is_empty() {
        return Err("A provider model identifier is required.".to_string());
    }
    if config.context_window < 1_024 || config.context_window > 10_000_000 {
        return Err("Context window must be between 1,024 and 10,000,000.".to_string());
    }
    if config.max_tokens == 0 || config.max_tokens > config.context_window {
        return Err(
            "Maximum output tokens must be positive and not exceed the context window.".to_string(),
        );
    }
    if config.thinking_levels.is_empty() || !valid_thinking_levels(&config.thinking_levels) {
        return Err("Thinking levels contain an unsupported level.".to_string());
    }
    if !THINKING_LEVELS.contains(&config.thinking_level.as_str())
        || !config
            .thinking_levels
            .iter()
            .any(|level| level == &config.thinking_level)
    {
        return Err(
            "The selected reasoning level must be one of the configured thinking levels."
                .to_string(),
        );
    }
    let mut seen = std::collections::HashSet::new();
    for model in &config.models {
        let id = model.id.trim();
        if id.is_empty() || id.chars().count() > 200 {
            return Err("Provider model identifiers must be 1-200 characters.".to_string());
        }
        if !seen.insert(id.to_string()) {
            return Err("Provider model identifiers must be unique.".to_string());
        }
        if let Some(context) = model.context_window {
            if context < 1_024 {
                return Err("Model context windows must be at least 1,024.".to_string());
            }
        }
        if let Some(max_tokens) = model.max_tokens {
            if max_tokens == 0 {
                return Err("Model maximum output tokens must be positive.".to_string());
            }
        }
        if let Some(levels) = &model.thinking_levels {
            if levels.is_empty() || !valid_thinking_levels(levels) {
                return Err("Model thinking levels contain an unsupported level.".to_string());
            }
        }
    }
    Ok(())
}

fn model_entry(config: &ProviderConfig, model: &ProviderModel) -> Value {
    let id = model.id.trim();
    let context = model
        .context_window
        .unwrap_or(config.context_window)
        .max(1_024);
    let max_tokens = model.max_tokens.unwrap_or(config.max_tokens).min(context);
    let levels = model
        .thinking_levels
        .clone()
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| config.thinking_levels.clone());
    let mut level_map = serde_json::Map::new();
    for level in THINKING_LEVELS {
        let value = if level == "off" {
            if levels.iter().any(|item| item == "off") {
                Some("none")
            } else {
                None
            }
        } else if levels.iter().any(|item| item == level) {
            Some(level)
        } else {
            None
        };
        level_map.insert(
            level.to_string(),
            value.map_or(Value::Null, |text| Value::String(text.to_string())),
        );
    }
    json!({
        "id": id,
        "name": model.name.as_deref().unwrap_or(id),
        "reasoning": model.reasoning.unwrap_or(config.reasoning),
        "contextWindow": context,
        "maxTokens": max_tokens,
        "input": ["text", "image"],
        "thinkingLevelMap": Value::Object(level_map),
    })
}

pub fn pi_models_config(config: &ProviderConfig, has_key: bool) -> Value {
    let selected = config.model.trim();
    let mut models = config.models.clone();
    if !models.iter().any(|model| model.id.trim() == selected) && !selected.is_empty() {
        models.insert(
            0,
            ProviderModel {
                id: selected.to_string(),
                name: Some(selected.to_string()),
                context_window: Some(config.context_window),
                max_tokens: Some(config.max_tokens),
                reasoning: Some(config.reasoning),
                thinking_levels: Some(config.thinking_levels.clone()),
            },
        );
    }
    let entries: Vec<Value> = models
        .iter()
        .map(|model| model_entry(config, model))
        .collect();
    let api_key = if has_key {
        "$DROID_PROVIDER_API_KEY"
    } else {
        "droid"
    };
    json!({
        "providers": {
            PI_PROVIDER_ID: {
                "baseUrl": config.base_url.trim(),
                "api": config.api,
                "apiKey": api_key,
                "models": entries,
            }
        }
    })
}

pub fn pi_settings_config() -> Value {
    json!({
        "defaultTools": ["read", "write", "edit", "grep", "find", "ls"],
    })
}

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|_| "Unable to create the provider directory.".to_string())?;
    }
    let temp = path.with_extension("tmp");
    fs::write(&temp, bytes).map_err(|_| "Unable to write provider configuration.".to_string())?;
    if fs::rename(&temp, path).is_err() {
        let _ = fs::remove_file(path);
        fs::rename(&temp, path)
            .map_err(|_| "Unable to replace provider configuration.".to_string())?;
    }
    Ok(())
}

pub struct ProviderStore {
    config_path: PathBuf,
    secret_path: PathBuf,
}

impl ProviderStore {
    pub fn new(config_path: PathBuf, secret_path: PathBuf) -> Self {
        Self {
            config_path,
            secret_path,
        }
    }

    pub fn load_config(&self) -> Option<ProviderConfig> {
        fs::read_to_string(&self.config_path)
            .ok()
            .and_then(|text| serde_json::from_str::<ProviderConfig>(&text).ok())
    }

    pub fn save_config(&self, config: &ProviderConfig) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(config)
            .map_err(|_| "Unable to serialize provider configuration.".to_string())?;
        atomic_write(&self.config_path, &bytes)
    }

    pub fn has_key(&self) -> bool {
        credentials::has_secret(&self.secret_path)
    }

    pub fn load_key(&self) -> Result<Option<String>, String> {
        credentials::load_secret(&self.secret_path)
    }

    pub fn save_key(&self, key: &str) -> Result<(), String> {
        credentials::save_secret(&self.secret_path, key)
    }

    pub fn delete_key(&self) -> Result<(), String> {
        credentials::delete_secret(&self.secret_path)
    }

    pub fn view(&self, config: &ProviderConfig) -> ProviderView {
        ProviderView::from((config, self.has_key()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_config() -> ProviderConfig {
        ProviderConfig {
            name: "Example".to_string(),
            base_url: "https://api.example.com/v1".to_string(),
            api: "openai-completions".to_string(),
            model: "gpt-example".to_string(),
            context_window: 32_000,
            max_tokens: 4_096,
            reasoning: true,
            thinking_levels: default_thinking_levels(),
            thinking_level: default_thinking_level(),
            models: vec![ProviderModel {
                id: "gpt-example".to_string(),
                name: Some("Example Model".to_string()),
                context_window: Some(64_000),
                max_tokens: Some(8_192),
                reasoning: Some(true),
                thinking_levels: Some(vec!["off".to_string(), "high".to_string()]),
            }],
        }
    }

    #[test]
    fn url_policy_enforces_https_and_keyless_localhost() {
        assert!(validate_base_url("https://api.example.com/v1", true).is_ok());
        assert!(validate_base_url("http://127.0.0.1:8080/v1", false).is_ok());
        assert!(validate_base_url("http://127.0.0.1:8080/v1", true).is_err());
        assert!(validate_base_url("http://example.com/v1", false).is_err());
        assert!(validate_base_url("https://user:pass@api.example.com/v1", true).is_err());
    }

    #[test]
    fn provider_validation_and_models_json_match_contract() {
        let config = sample_config();
        assert!(validate_provider(&config, true).is_ok());
        let models = pi_models_config(&config, true);
        let provider = &models["providers"][PI_PROVIDER_ID];
        assert_eq!(provider["baseUrl"], "https://api.example.com/v1");
        assert_eq!(provider["api"], "openai-completions");
        assert_eq!(provider["apiKey"], "$DROID_PROVIDER_API_KEY");
        let entry = &provider["models"][0];
        assert_eq!(entry["id"], "gpt-example");
        assert_eq!(entry["contextWindow"], 64_000);
        assert_eq!(entry["maxTokens"], 8_192);
        assert_eq!(entry["thinkingLevelMap"]["off"], "none");
        assert_eq!(entry["thinkingLevelMap"]["high"], "high");
        assert!(entry["thinkingLevelMap"]["medium"].is_null());

        let keyless = pi_models_config(&config, false);
        assert_eq!(keyless["providers"][PI_PROVIDER_ID]["apiKey"], "droid");
    }

    #[test]
    fn provider_config_store_round_trips_without_key() {
        let root = std::env::temp_dir().join(format!(
            "droid-provider-test-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        let config_path = root.join("providers").join("provider.json");
        let secret_path = root.join("secrets").join("provider.bin");
        let store = ProviderStore::new(config_path, secret_path);
        let config = sample_config();
        store.save_config(&config).expect("save config");
        assert_eq!(store.load_config(), Some(config.clone()));
        assert!(!store.has_key());
        let view = store.view(&config);
        assert!(!view.has_api_key);
        let _ = fs::remove_dir_all(root);
    }
}
