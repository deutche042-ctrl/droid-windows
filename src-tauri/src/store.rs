//! Minimal Droid conversation store and Pi session mapping for Phase 3.
//!
//! Data lives under `%LOCALAPPDATA%\Droid` (or a test-provided root) and is
//! written with temp-file + replace semantics. The full Phase 4 persistence
//! surface (pages, uploads, later.json, etc.) is intentionally out of scope.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static ID_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatAttachment {
    pub id: String,
    pub name: String,
    pub size: u64,
    pub kind: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub conversation_id: String,
    pub role: String,
    pub text: String,
    pub created_at: String,
    pub status: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attachments: Option<Vec<ChatAttachment>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: String,
    pub title: String,
    pub messages: Vec<ChatMessage>,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pinned: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationSummary {
    pub id: String,
    pub title: String,
    pub preview: String,
    pub updated_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pinned: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub needs_you: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendMessageInput {
    pub conversation_id: String,
    pub text: String,
    #[serde(default)]
    pub attachments: Vec<ChatAttachment>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendMessageResponse {
    pub run_id: String,
    pub conversation_id: String,
    pub user_message_id: String,
    pub assistant_message_id: String,
}

pub fn now_iso() -> String {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let seconds = duration.as_secs();
    let days = (seconds / 86_400) as i64;
    let remainder = seconds % 86_400;
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.000Z",
        remainder / 3_600,
        (remainder % 3_600) / 60,
        remainder % 60
    )
}

fn civil_from_days(days_since_epoch: i64) -> (i64, u32, u32) {
    let z = days_since_epoch + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let day_of_era = z - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let mp = (5 * day_of_year + 2) / 153;
    let day = (day_of_year - (153 * mp + 2) / 5 + 1) as u32;
    let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if month <= 2 { year + 1 } else { year }, month, day)
}

fn unique_id(prefix: &str) -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or_default();
    let counter = ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{millis}-{counter}")
}

pub fn make_title(prompt: &str) -> String {
    let line = prompt
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("New chat");
    let trimmed = line.trim_end_matches(|ch: char| matches!(ch, '.' | '!' | '?' | ',' | ';' | ':'));
    let mut chars = trimmed.chars();
    let Some(first) = chars.next() else {
        return "New chat".to_string();
    };
    let capitalized: String = first.to_uppercase().chain(chars).collect();
    if capitalized.chars().count() <= 60 {
        capitalized
    } else {
        let short: String = capitalized.chars().take(59).collect();
        format!("{}…", short.trim_end())
    }
}

fn preview_of(message: &ChatMessage) -> String {
    let single = message
        .text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if single.is_empty() {
        "No messages yet".to_string()
    } else if single.chars().count() <= 80 {
        single
    } else {
        let short: String = single.chars().take(79).collect();
        format!("{}…", short.trim_end())
    }
}

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|_| "Unable to create the Droid data directory.".to_string())?;
    }
    let temp = path.with_extension("tmp");
    fs::write(&temp, bytes).map_err(|_| "Unable to write the Droid data file.".to_string())?;
    if fs::rename(&temp, path).is_err() {
        let _ = fs::remove_file(path);
        fs::rename(&temp, path)
            .map_err(|_| "Unable to replace the Droid data file.".to_string())?;
    }
    Ok(())
}

pub struct Store {
    path: PathBuf,
    conversations: Vec<Conversation>,
}

impl Store {
    pub fn load(path: PathBuf) -> Self {
        let mut conversations = Vec::new();
        if path.exists() {
            match fs::read_to_string(&path) {
                Ok(text) => match serde_json::from_str::<Vec<Conversation>>(&text) {
                    Ok(parsed) => conversations = parsed,
                    Err(_) => {
                        let bad = path.with_extension("bad");
                        let _ = fs::copy(&path, bad);
                    }
                },
                Err(_) => {}
            }
        }
        Self {
            path,
            conversations,
        }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn save(&self) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(&self.conversations)
            .map_err(|_| "Unable to serialize conversations.".to_string())?;
        atomic_write(&self.path, &bytes)
    }

    pub fn list_summaries(&self) -> Vec<ConversationSummary> {
        let mut summaries: Vec<ConversationSummary> = self
            .conversations
            .iter()
            .map(|conversation| {
                let last = conversation.messages.last();
                ConversationSummary {
                    id: conversation.id.clone(),
                    title: conversation.title.clone(),
                    preview: last
                        .map(preview_of)
                        .unwrap_or_else(|| "No messages yet".to_string()),
                    updated_at: conversation.updated_at.clone(),
                    pinned: conversation.pinned,
                    needs_you: None,
                }
            })
            .collect();
        summaries.sort_by(|left, right| {
            let left_pinned = left.pinned.unwrap_or(false);
            let right_pinned = right.pinned.unwrap_or(false);
            right_pinned
                .cmp(&left_pinned)
                .then_with(|| right.updated_at.cmp(&left.updated_at))
        });
        summaries
    }

    pub fn get(&self, id: &str) -> Option<Conversation> {
        self.conversations
            .iter()
            .find(|conversation| conversation.id == id)
            .cloned()
    }

    pub fn create(&mut self, id: String) -> Result<Conversation, String> {
        let timestamp = now_iso();
        let conversation = Conversation {
            id,
            title: "New chat".to_string(),
            messages: Vec::new(),
            created_at: timestamp.clone(),
            updated_at: timestamp,
            pinned: None,
        };
        self.conversations.insert(0, conversation.clone());
        self.save()?;
        Ok(conversation)
    }

    pub fn new_conversation_id() -> String {
        unique_id("conv")
    }

    pub fn append_message(
        &mut self,
        conversation_id: &str,
        message: ChatMessage,
    ) -> Result<(), String> {
        let Some(conversation) = self
            .conversations
            .iter_mut()
            .find(|item| item.id == conversation_id)
        else {
            return Err("Conversation was not found.".to_string());
        };
        if conversation.title == "New chat"
            && message.role == "user"
            && !message.text.trim().is_empty()
        {
            conversation.title = make_title(&message.text);
        }
        conversation.updated_at = message.created_at.clone();
        conversation.messages.push(message);
        self.save()
    }

    pub fn update_message(&mut self, conversation_id: &str, message: ChatMessage) {
        let Some(conversation) = self
            .conversations
            .iter_mut()
            .find(|item| item.id == conversation_id)
        else {
            return;
        };
        if let Some(existing) = conversation
            .messages
            .iter_mut()
            .find(|item| item.id == message.id)
        {
            *existing = message;
        } else {
            conversation.messages.push(message);
        }
        conversation.updated_at = now_iso();
    }

    pub fn conversation_exists(&self, id: &str) -> bool {
        self.conversations.iter().any(|item| item.id == id)
    }
}

pub fn new_run_id() -> String {
    unique_id("run")
}

pub fn new_message_id(prefix: &str) -> String {
    unique_id(prefix)
}

pub fn valid_session_id(session_id: &str) -> bool {
    let bytes = session_id.as_bytes();
    if bytes.len() < 8 || bytes.len() > 80 {
        return false;
    }
    let first_ok = bytes
        .first()
        .map(|byte| byte.is_ascii_alphanumeric())
        .unwrap_or(false);
    let last_ok = bytes
        .last()
        .map(|byte| byte.is_ascii_alphanumeric())
        .unwrap_or(false);
    first_ok
        && last_ok
        && bytes
            .iter()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
}

/// Derives a stable, Pi-valid session id for a Droid conversation.
pub fn derive_session_id(conversation_id: &str) -> String {
    fn fnv1a(input: &[u8], offset: u64) -> u64 {
        let mut hash = offset;
        for byte in input {
            hash ^= u64::from(*byte);
            hash = hash.wrapping_mul(0x100_0000_01b3);
        }
        hash
    }
    let first = fnv1a(conversation_id.as_bytes(), 0xcbf2_9ce4_8422_2325);
    let second = fnv1a(conversation_id.as_bytes(), 0x8422_2325_cbf2_9ce4);
    format!("droid-{first:016x}{second:016x}")
}

pub struct SessionStore {
    path: PathBuf,
    map: HashMap<String, String>,
}

impl SessionStore {
    pub fn load(path: PathBuf) -> Self {
        let map = fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str::<HashMap<String, String>>(&text).ok())
            .unwrap_or_default();
        Self { path, map }
    }

    pub fn get(&self, conversation_id: &str) -> Option<String> {
        self.map.get(conversation_id).cloned()
    }

    pub fn get_or_create(&mut self, conversation_id: &str) -> Result<String, String> {
        match self.map.get(conversation_id) {
            Some(existing) if valid_session_id(existing) => return Ok(existing.clone()),
            _ => {}
        }
        let session_id = derive_session_id(conversation_id);
        self.map
            .insert(conversation_id.to_string(), session_id.clone());
        self.save()?;
        Ok(session_id)
    }

    pub fn set(&mut self, conversation_id: &str, session_id: &str) -> Result<(), String> {
        if !valid_session_id(session_id) {
            return Err("Pi returned an invalid session identifier.".to_string());
        }
        if self.map.get(conversation_id).map(String::as_str) != Some(session_id) {
            self.map
                .insert(conversation_id.to_string(), session_id.to_string());
            self.save()?;
        }
        Ok(())
    }

    pub fn save(&self) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(&self.map)
            .map_err(|_| "Unable to serialize Pi session mappings.".to_string())?;
        atomic_write(&self.path, &bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "droid-store-test-{}-{}-{name}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|duration| duration.as_nanos())
                .unwrap_or_default()
        ))
    }

    #[test]
    fn timestamps_are_valid_iso() {
        let iso = now_iso();
        assert_eq!(iso.len(), 24);
        assert!(iso.ends_with('Z'));
        assert!(iso.contains('T'));
    }

    #[test]
    fn titles_and_previews_are_bounded() {
        assert_eq!(make_title("\n  plan a trip!  \nsecond"), "Plan a trip");
        let long = "a".repeat(80);
        assert_eq!(make_title(&long).chars().count(), 60);
        assert_eq!(make_title("   "), "New chat");
    }

    #[test]
    fn store_round_trips_conversations_and_messages() {
        let root = temp_dir("store");
        let path = root.join("data").join("conversations.json");
        let mut store = Store::load(path.clone());
        let id = Store::new_conversation_id();
        store.create(id.clone()).expect("create");
        let message = ChatMessage {
            id: "m1".to_string(),
            conversation_id: id.clone(),
            role: "user".to_string(),
            text: "Plan my week".to_string(),
            created_at: now_iso(),
            status: "complete".to_string(),
            attachments: None,
            error: None,
        };
        store.append_message(&id, message.clone()).expect("append");
        let reloaded = Store::load(path);
        let conversation = reloaded.get(&id).expect("conversation");
        assert_eq!(conversation.title, "Plan my week");
        assert_eq!(conversation.messages, vec![message]);
        assert_eq!(reloaded.list_summaries()[0].id, id);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn session_ids_are_stable_valid_and_persisted() {
        let derived = derive_session_id("conv-123");
        assert!(valid_session_id(&derived));
        assert_eq!(derived, derive_session_id("conv-123"));
        let root = temp_dir("sessions");
        let path = root.join("sessions.json");
        let mut sessions = SessionStore::load(path.clone());
        let first = sessions.get_or_create("conv-123").expect("create");
        assert_eq!(first, derived);
        let mut reloaded = SessionStore::load(path);
        assert_eq!(reloaded.get_or_create("conv-123").expect("reload"), first);
        let _ = fs::remove_dir_all(root);
    }
}
