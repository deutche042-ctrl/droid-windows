//! OpenAI-compatible provider configuration and Pi `models.json` generation.
//!
//! Non-secret provider metadata plus credential-origin binding is committed as
//! immutable generations under `%LOCALAPPDATA%\Droid\providers/generations/`
//! with an atomic `provider.current` pointer. The API key lives only in Windows
//! DPAPI storage under `%LOCALAPPDATA%\Droid\secrets/`.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

use crate::atomic_file::write_atomic;
use crate::credentials;

pub const PI_PROVIDER_ID: &str = "droid-custom";
pub const THINKING_LEVELS: [&str; 7] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
pub const PROVIDER_APIS: [&str; 2] = ["openai-completions", "openai-responses"];
pub const THINKING_FORMATS: [&str; 9] = [
    "openai",
    "openrouter",
    "deepseek",
    "together",
    "zai",
    "qwen",
    "qwen-chat-template",
    "chat-template",
    "string-thinking",
];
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
    /// Explicit image/vision capability override. None means the provider did
    /// not report it; the UI must not claim detection and the model stays
    /// text-only until the user explicitly confirms image input.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image: Option<bool>,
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
    /// Optional Pi compatibility thinking format for custom providers; omitted
    /// means Pi auto-detects from the endpoint/model.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thinking_format: Option<String>,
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
            thinking_format: None,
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
    pub thinking_format: Option<String>,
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
            thinking_format: config.thinking_format.clone(),
            models: config.models.clone(),
            has_api_key: has_key,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProviderRecord {
    #[serde(flatten)]
    pub config: ProviderConfig,
    pub generation: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub credential_file: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub credential_origin: Option<String>,
}

fn valid_thinking_levels(levels: &[String]) -> bool {
    levels
        .iter()
        .all(|level| THINKING_LEVELS.contains(&level.as_str()))
}

fn parse_url_parts(raw: &str) -> Option<(String, String, u16)> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed
            .chars()
            .any(|ch| ch.is_whitespace() || ch.is_control())
    {
        return None;
    }
    let (scheme, rest) = trimmed.split_once("://")?;
    let scheme = scheme.to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        return None;
    }
    let authority = rest.split(['/', '?', '#']).next()?;
    if authority.is_empty() || authority.contains('@') {
        return None;
    }
    let (host, port_text) = if authority.starts_with('[') {
        let end = authority.find(']')?;
        let host = &authority[..=end];
        let rest = &authority[end + 1..];
        let port = if rest.is_empty() {
            None
        } else {
            Some(rest.strip_prefix(':')?)
        };
        (host, port)
    } else {
        let mut parts = authority.splitn(2, ':');
        let host = parts.next()?;
        let port = parts.next();
        (host, port)
    };
    let bracket_host = host.starts_with('[') && host.ends_with(']');
    if host.is_empty()
        || (!bracket_host && (host.contains('[') || host.contains(']')))
        || host.contains('/')
        || host.contains('\\')
    {
        return None;
    }
    let default_port = if scheme == "https" { 443 } else { 80 };
    let port = match port_text {
        Some("") => return None,
        Some(value) => value.parse::<u16>().ok()?,
        None => default_port,
    };
    Some((scheme, host.to_ascii_lowercase(), port))
}

/// Normalizes a provider base URL to `scheme://host[:port]` for credential binding.
pub fn normalize_origin(raw: &str) -> Option<String> {
    let (scheme, host, port) = parse_url_parts(raw)?;
    let default_port = if scheme == "https" { 443 } else { 80 };
    if port == default_port {
        Some(format!("{scheme}://{host}"))
    } else {
        Some(format!("{scheme}://{host}:{port}"))
    }
}

fn host_is_loopback(host: &str) -> bool {
    host == "localhost" || host == "127.0.0.1" || host == "[::1]" || host == "::1"
}

pub fn validate_base_url(raw: &str, has_key: bool) -> Result<(), String> {
    let Some((scheme, host, _port)) = parse_url_parts(raw) else {
        return Err("Provider base URL is not a valid URL.".to_string());
    };
    if scheme == "https" {
        return Ok(());
    }
    if has_key {
        return Err(
            "Plain HTTP is not allowed when an API key is supplied; use HTTPS.".to_string(),
        );
    }
    if host_is_loopback(&host) {
        Ok(())
    } else {
        Err(
            "Plain HTTP is allowed only for credential-free localhost provider requests."
                .to_string(),
        )
    }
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
    if let Some(format) = config.thinking_format.as_deref() {
        let trimmed = format.trim();
        if !trimmed.is_empty() && trimmed != "auto" && !THINKING_FORMATS.contains(&trimmed) {
            return Err("Unsupported custom-provider thinking format.".to_string());
        }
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

fn model_entry(config: &ProviderConfig, model: &ProviderModel, selected: bool) -> Value {
    let id = model.id.trim();
    let context = if selected {
        config.context_window
    } else {
        model.context_window.unwrap_or(config.context_window)
    }
    .max(1_024);
    let max_tokens = if selected {
        config.max_tokens
    } else {
        model.max_tokens.unwrap_or(config.max_tokens)
    }
    .min(context);
    let levels = if selected {
        config.thinking_levels.clone()
    } else {
        model
            .thinking_levels
            .clone()
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| config.thinking_levels.clone())
    };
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
    let reasoning = if selected {
        config.reasoning
    } else {
        model.reasoning.unwrap_or(config.reasoning)
    };
    let input = match model.image {
        Some(true) => json!(["text", "image"]),
        _ => json!(["text"]),
    };
    json!({
        "id": id,
        "name": model.name.as_deref().unwrap_or(id),
        "reasoning": reasoning,
        "contextWindow": context,
        "maxTokens": max_tokens,
        "input": input,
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
                image: None,
            },
        );
    }
    let entries: Vec<Value> = models
        .iter()
        .map(|model| model_entry(config, model, model.id.trim() == selected))
        .collect();
    let api_key = if has_key {
        "$DROID_PROVIDER_API_KEY"
    } else {
        "droid"
    };
    let mut provider = json!({
        "baseUrl": config.base_url.trim(),
        "api": config.api,
        "apiKey": api_key,
        "models": entries,
    });
    if let Some(format) = config
        .thinking_format
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty() && *value != "auto")
    {
        provider["compat"] = json!({"thinkingFormat": format});
    }
    json!({
        "providers": {
            PI_PROVIDER_ID: provider,
        }
    })
}

pub fn pi_settings_config() -> Value {
    // Built-in Pi tools stay disabled; the extension exposes only Droid
    // broker-owned tools whose execution is authorized by the Rust host.
    json!({
        "defaultTools": [
            "droid_read_file",
            "droid_write_file",
            "droid_edit_file",
            "droid_list_dir",
            "droid_search_files",
            "droid_run_command",
            "droid_launch_app",
            "droid_desktop_control"
        ],
    })
}

pub struct ProviderStore {
    pointer_path: PathBuf,
    generations_dir: PathBuf,
    secrets_dir: PathBuf,
}

impl ProviderStore {
    pub fn new(config_path: PathBuf, secret_path: PathBuf) -> Self {
        let providers_dir = config_path
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| PathBuf::from("."));
        let secrets_dir = secret_path
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| PathBuf::from("."));
        Self {
            pointer_path: providers_dir.join("provider.current"),
            generations_dir: providers_dir.join("generations"),
            secrets_dir,
        }
    }

    pub fn load_record(&self) -> Result<Option<ProviderRecord>, String> {
        if !self.pointer_path.exists() {
            return Ok(None);
        }
        let pointer = fs::read_to_string(&self.pointer_path).map_err(|_| {
            "Provider configuration pointer is unreadable; the existing file was preserved."
                .to_string()
        })?;
        let generation = pointer.trim().parse::<u64>().map_err(|_| {
            "Provider configuration pointer is malformed; the existing file was preserved."
                .to_string()
        })?;
        let path = self
            .generations_dir
            .join(format!("provider-{generation}.json"));
        let text = fs::read_to_string(&path).map_err(|_| {
            "The active provider configuration generation is unreadable; it was preserved."
                .to_string()
        })?;
        let record: ProviderRecord = serde_json::from_str(&text).map_err(|_| {
            "The active provider configuration generation is not valid JSON; it was preserved."
                .to_string()
        })?;
        if record.generation != generation {
            return Err(
                "The active provider configuration generation does not match its pointer."
                    .to_string(),
            );
        }
        Ok(Some(record))
    }

    pub fn load_credential(&self, record: &ProviderRecord) -> Result<Option<String>, String> {
        let Some(file) = record.credential_file.as_deref() else {
            return Ok(None);
        };
        let path = self.secrets_dir.join(file);
        if !path.exists() {
            return Err(
                "The saved provider credential is missing; enter the API key again.".to_string(),
            );
        }
        credentials::load_secret(&path)
    }

    pub fn has_credential(&self, record: &ProviderRecord) -> bool {
        record
            .credential_file
            .as_deref()
            .map(|file| self.secrets_dir.join(file).exists())
            .unwrap_or(false)
    }

    pub fn view(&self, record: &ProviderRecord) -> ProviderView {
        ProviderView::from((&record.config, self.has_credential(record)))
    }

    fn next_generation(previous: Option<u64>) -> u64 {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(1);
        match previous {
            Some(value) if stamp <= value => value + 1,
            _ => stamp,
        }
    }

    pub fn commit(
        &self,
        config: ProviderConfig,
        api_key: Option<String>,
    ) -> Result<ProviderRecord, String> {
        let current = self.load_record()?;
        let current_has_key = current
            .as_ref()
            .map(|record| self.has_credential(record))
            .unwrap_or(false);
        let new_origin = normalize_origin(&config.base_url)
            .ok_or_else(|| "Provider base URL is not a valid URL.".to_string())?;
        let raw_key = api_key.as_deref();
        let new_key_supplied = raw_key
            .map(|value| !value.trim().is_empty())
            .unwrap_or(false);
        let clear_key = raw_key.is_some() && !new_key_supplied;
        let has_key_after = if new_key_supplied {
            true
        } else if clear_key {
            false
        } else {
            current_has_key
        };
        validate_provider(&config, has_key_after)?;

        let current_origin = current
            .as_ref()
            .and_then(|record| record.credential_origin.clone());
        if current_has_key
            && !new_key_supplied
            && !clear_key
            && current_origin.as_deref() != Some(new_origin.as_str())
        {
            return Err(
                "Enter a new API key when changing the provider origin; the saved key is bound to the previous origin."
                    .to_string(),
            );
        }

        let previous_generation = current.as_ref().map(|record| record.generation);
        let generation = Self::next_generation(previous_generation);
        let mut new_credential_written: Option<PathBuf> = None;
        let (credential_file, credential_origin) = if new_key_supplied {
            let file = format!("provider-{generation}.bin");
            let path = self.secrets_dir.join(&file);
            credentials::save_secret(&path, raw_key.unwrap_or("").trim()).map_err(|error| {
                format!(
                    "Unable to store the provider credential; previous configuration preserved: {error}"
                )
            })?;
            new_credential_written = Some(path);
            (Some(file), Some(new_origin.clone()))
        } else if clear_key {
            (None, None)
        } else if current_has_key {
            let Some(record) = current.as_ref() else {
                return Err("The saved provider credential is unavailable.".to_string());
            };
            let Some(file) = record.credential_file.clone() else {
                return Err("The saved provider credential is unavailable.".to_string());
            };
            if !self.secrets_dir.join(&file).exists() {
                return Err(
                    "The saved provider credential is missing; enter the API key again."
                        .to_string(),
                );
            }
            let origin = record.credential_origin.clone().ok_or_else(|| {
                "The saved provider credential has no origin binding; enter the API key again."
                    .to_string()
            })?;
            (Some(file), Some(origin))
        } else {
            (None, None)
        };

        let record = ProviderRecord {
            config,
            generation,
            credential_file,
            credential_origin,
        };
        let generation_path = self
            .generations_dir
            .join(format!("provider-{generation}.json"));
        let bytes = serde_json::to_vec_pretty(&record)
            .map_err(|_| "Unable to serialize provider configuration.".to_string())?;
        if let Err(error) = write_atomic(&generation_path, &bytes) {
            if let Some(path) = &new_credential_written {
                let _ = fs::remove_file(path);
            }
            return Err(error);
        }
        if let Err(error) = write_atomic(&self.pointer_path, generation.to_string().as_bytes()) {
            let _ = fs::remove_file(&generation_path);
            if let Some(path) = &new_credential_written {
                let _ = fs::remove_file(path);
            }
            return Err(error);
        }
        Ok(record)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "droid-provider-test-{}-{}-{name}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ))
    }

    fn store_at(root: &Path) -> ProviderStore {
        ProviderStore::new(
            root.join("providers").join("provider.json"),
            root.join("secrets").join("provider.bin"),
        )
    }

    fn sample_config(base_url: &str) -> ProviderConfig {
        ProviderConfig {
            name: "Example".to_string(),
            base_url: base_url.to_string(),
            api: "openai-completions".to_string(),
            model: "gpt-example".to_string(),
            context_window: 32_000,
            max_tokens: 4_096,
            reasoning: true,
            thinking_levels: vec!["off".to_string(), "high".to_string()],
            thinking_level: default_thinking_level(),
            thinking_format: None,
            models: vec![ProviderModel {
                id: "gpt-example".to_string(),
                name: Some("Example Model".to_string()),
                context_window: Some(64_000),
                max_tokens: Some(8_192),
                reasoning: Some(true),
                thinking_levels: Some(vec!["off".to_string(), "high".to_string()]),
                image: None,
            }],
        }
    }

    #[test]
    fn url_policy_enforces_https_keyless_loopback_and_ipv6() {
        assert!(validate_base_url("https://api.example.com/v1", true).is_ok());
        assert!(validate_base_url("http://127.0.0.1:8080/v1", false).is_ok());
        assert!(validate_base_url("http://[::1]:8080/v1", false).is_ok());
        assert!(validate_base_url("http://[::1]:8080/v1", true).is_err());
        assert!(validate_base_url("http://127.0.0.1:8080/v1", true).is_err());
        assert!(validate_base_url("http://example.com/v1", false).is_err());
        assert!(validate_base_url("https://user:pass@api.example.com/v1", true).is_err());
        assert_eq!(
            normalize_origin("https://API.Example.com:443/v1").as_deref(),
            Some("https://api.example.com")
        );
        assert_eq!(
            normalize_origin("http://[::1]:8080/v1").as_deref(),
            Some("http://[::1]:8080")
        );
    }

    #[test]
    fn provider_validation_and_models_json_match_contract() {
        let config = sample_config("https://api.example.com/v1");
        assert!(validate_provider(&config, true).is_ok());
        let models = pi_models_config(&config, true);
        let provider = &models["providers"][PI_PROVIDER_ID];
        assert_eq!(provider["baseUrl"], "https://api.example.com/v1");
        assert_eq!(provider["api"], "openai-completions");
        assert_eq!(provider["apiKey"], "$DROID_PROVIDER_API_KEY");
        let entry = &provider["models"][0];
        assert_eq!(entry["id"], "gpt-example");
        assert_eq!(entry["contextWindow"], 32_000);
        assert_eq!(entry["maxTokens"], 4_096);
        assert_eq!(entry["thinkingLevelMap"]["off"], "none");
        assert_eq!(entry["thinkingLevelMap"]["high"], "high");
        assert!(entry["thinkingLevelMap"]["medium"].is_null());

        let keyless = pi_models_config(&config, false);
        assert_eq!(keyless["providers"][PI_PROVIDER_ID]["apiKey"], "droid");
        assert_eq!(
            pi_settings_config()["defaultTools"][0],
            "droid_read_file"
        );
        assert_eq!(
            entry["input"],
            json!(["text"]),
            "unknown vision support must default to text-only"
        );

        let mut custom = config.clone();
        custom.thinking_format = Some("deepseek".to_string());
        custom.models[0].image = Some(true);
        let custom_models = pi_models_config(&custom, true);
        assert_eq!(
            custom_models["providers"][PI_PROVIDER_ID]["compat"]["thinkingFormat"],
            "deepseek"
        );
        assert_eq!(
            custom_models["providers"][PI_PROVIDER_ID]["models"][0]["input"],
            json!(["text", "image"])
        );

        let mut text_only = config.clone();
        text_only.models[0].image = Some(false);
        let text_only_models = pi_models_config(&text_only, true);
        assert_eq!(
            text_only_models["providers"][PI_PROVIDER_ID]["models"][0]["input"],
            json!(["text"])
        );
    }

    #[test]
    fn provider_transaction_commits_generations_and_binds_origin() {
        let root = temp_root("transaction");
        let store = store_at(&root);
        let first = store
            .commit(sample_config("https://origin-a.example.com/v1"), None)
            .expect("first commit");
        assert_eq!(first.credential_file, None);
        assert!(store.load_record().expect("load").is_some());

        let second = store
            .commit(
                sample_config("https://origin-a.example.com/v1"),
                Some("key-A".to_string()),
            )
            .expect("key commit");
        assert!(store.has_credential(&second));
        assert_eq!(
            second.credential_origin.as_deref(),
            Some("https://origin-a.example.com")
        );

        let third = store
            .commit(sample_config("https://origin-a.example.com/v1"), None)
            .expect("preserve key");
        assert_eq!(third.credential_file, second.credential_file);

        let rejected = store.commit(sample_config("https://origin-b.example.com/v1"), None);
        assert!(rejected.is_err());
        assert_eq!(
            store
                .load_record()
                .expect("load")
                .expect("active")
                .config
                .base_url,
            "https://origin-a.example.com/v1"
        );

        let fourth = store
            .commit(
                sample_config("https://origin-b.example.com/v1"),
                Some("key-B".to_string()),
            )
            .expect("new key origin change");
        assert_eq!(
            fourth.credential_origin.as_deref(),
            Some("https://origin-b.example.com")
        );
        assert!(fourth.generation > third.generation);

        let fifth = store
            .commit(
                sample_config("https://origin-b.example.com/v1"),
                Some(String::new()),
            )
            .expect("clear key");
        assert_eq!(fifth.credential_file, None);
        assert_eq!(
            store.load_credential(&fifth).expect("load credential"),
            None
        );

        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn corrupt_pointer_is_reported_and_preserved() {
        let root = temp_root("corrupt-pointer");
        let store = store_at(&root);
        fs::create_dir_all(root.join("providers")).expect("providers dir");
        let pointer = root.join("providers").join("provider.current");
        fs::write(&pointer, b"not-a-number").expect("pointer");
        assert!(store.load_record().is_err());
        let rejected = store.commit(sample_config("https://origin-a.example.com/v1"), None);
        assert!(rejected.is_err());
        assert_eq!(fs::read(&pointer).expect("preserved"), b"not-a-number");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn credential_write_failure_preserves_previous_active_generation() {
        let root = temp_root("cred-failure");
        let store = store_at(&root);
        let first = store
            .commit(
                sample_config("https://origin-a.example.com/v1"),
                Some("key-A".to_string()),
            )
            .expect("initial");
        let secrets_dir = root.join("secrets");
        let _ = fs::remove_dir_all(&secrets_dir);
        fs::write(&secrets_dir, b"blocker").expect("blocker");
        let failed = store.commit(
            sample_config("https://origin-a.example.com/v1"),
            Some("key-B".to_string()),
        );
        assert!(failed.is_err());
        let active = store.load_record().expect("load").expect("active");
        assert_eq!(active.generation, first.generation);
        let _ = fs::remove_dir_all(root);
    }
}
