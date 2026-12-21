//! Minimal Droid conversation store and Pi session mapping for Phase 3.
//!
//! Data lives under `%LOCALAPPDATA%\Droid` (or a test-provided root) and is
//! written with Windows-safe temp-file flush + replace via `atomic_file`.
//! The current product uses this Windows-native conversation persistence
//! behavior only. Android-exported conversation JSON import is explicitly out
//! of current Windows product scope: not implemented or supported, not
//! scheduled for any future phase, and with no committed delivery date.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::atomic_file::write_atomic;

static ID_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatAttachment {
    pub id: String,
    pub name: String,
    pub size: u64,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mime_type: Option<String>,
    /// Inline attachment payload accepted on send input only; stripped before persistence.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub data_base64: Option<String>,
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
    /// True once the user renamed the conversation manually; auto-title must
    /// never overwrite an explicit name.
    #[serde(default)]
    pub named: bool,
    /// Archived conversations stay recoverable but are separated from active lists.
    #[serde(default)]
    pub archived: bool,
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
    #[serde(default)]
    pub named: bool,
    #[serde(default)]
    pub archived: bool,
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
    let trimmed = line.trim_end_matches(['.', '!', '?', ',', ';', ':']);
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

fn backup_file(path: &Path) -> bool {
    let bad = path.with_extension("bad");
    fs::copy(path, bad).is_ok()
}

pub struct Store {
    path: PathBuf,
    conversations: Vec<Conversation>,
    writable: bool,
    load_error: Option<String>,
}

impl Store {
    pub fn load(path: PathBuf) -> Self {
        let mut conversations = Vec::new();
        let mut writable = true;
        let mut load_error = None;
        let mut recovered = false;
        if path.exists() {
            match fs::read_to_string(&path) {
                Ok(text) => match serde_json::from_str::<Vec<Conversation>>(&text) {
                    Ok(mut parsed) => {
                        for conversation in &mut parsed {
                            for message in &mut conversation.messages {
                                if message.status == "streaming" {
                                    message.status = "error".to_string();
                                    message.error = Some("Interrupted".to_string());
                                    recovered = true;
                                }
                            }
                        }
                        conversations = parsed;
                    }
                    Err(_) => {
                        if backup_file(&path) {
                            conversations = Vec::new();
                        } else {
                            writable = false;
                            load_error = Some(
                                "Conversation store is unreadable and the .bad backup could not be created; the file was preserved read-only."
                                    .to_string(),
                            );
                        }
                    }
                },
                Err(_) => {
                    if backup_file(&path) {
                        conversations = Vec::new();
                    } else {
                        writable = false;
                        load_error = Some(
                            "Conversation store could not be read and the .bad backup could not be created; the file was preserved read-only."
                                .to_string(),
                        );
                    }
                }
            }
        }
        let mut store = Self {
            path,
            conversations,
            writable,
            load_error,
        };
        if recovered && store.writable {
            if let Err(error) = store.save() {
                store.writable = false;
                store.load_error = Some(format!(
                    "Interrupted conversation recovery could not be saved: {error}"
                ));
            }
        }
        store
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn load_error(&self) -> Option<&str> {
        self.load_error.as_deref()
    }

    pub fn is_writable(&self) -> bool {
        self.writable
    }

    pub fn save(&self) -> Result<(), String> {
        if !self.writable {
            return Err(self
                .load_error
                .clone()
                .unwrap_or_else(|| "The conversation store is read-only.".to_string()));
        }
        let bytes = serde_json::to_vec_pretty(&self.conversations)
            .map_err(|_| "Unable to serialize conversations.".to_string())?;
        write_atomic(&self.path, &bytes)
    }

    fn commit(&mut self, next: Vec<Conversation>) -> Result<(), String> {
        if !self.writable {
            return Err(self
                .load_error
                .clone()
                .unwrap_or_else(|| "The conversation store is read-only.".to_string()));
        }
        let bytes = serde_json::to_vec_pretty(&next)
            .map_err(|_| "Unable to serialize conversations.".to_string())?;
        write_atomic(&self.path, &bytes)?;
        self.conversations = next;
        Ok(())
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
                    named: conversation.named,
                    archived: conversation.archived,
                }
            })
            .collect();
        summaries.sort_by(|left, right| {
            let left_pinned = left.pinned.unwrap_or(false) && !left.archived;
            let right_pinned = right.pinned.unwrap_or(false) && !right.archived;
            left.archived
                .cmp(&right.archived)
                .then_with(|| right_pinned.cmp(&left_pinned))
                .then_with(|| right.updated_at.cmp(&left.updated_at))
        });
        summaries
    }

    fn summary_of(conversation: &Conversation) -> ConversationSummary {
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
            named: conversation.named,
            archived: conversation.archived,
        }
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
            named: false,
            archived: false,
        };
        let mut next = self.conversations.clone();
        next.insert(0, conversation.clone());
        self.commit(next)?;
        Ok(conversation)
    }

    fn update_conversation<F>(
        &mut self,
        conversation_id: &str,
        mutate: F,
    ) -> Result<Conversation, String>
    where
        F: FnOnce(&mut Conversation),
    {
        let mut next = self.conversations.clone();
        let Some(conversation) = next.iter_mut().find(|item| item.id == conversation_id) else {
            return Err("Conversation was not found.".to_string());
        };
        mutate(conversation);
        let updated = conversation.clone();
        self.commit(next)?;
        Ok(updated)
    }

    pub fn rename(&mut self, conversation_id: &str, title: &str) -> Result<Conversation, String> {
        let collapsed = title.split_whitespace().collect::<Vec<_>>().join(" ");
        if collapsed.is_empty() {
            return Err("Conversation title cannot be empty.".to_string());
        }
        let bounded = if collapsed.chars().count() <= 80 {
            collapsed
        } else {
            let short: String = collapsed.chars().take(79).collect();
            format!("{}…", short.trim_end())
        };
        self.update_conversation(conversation_id, |conversation| {
            conversation.title = bounded;
            conversation.named = true;
        })
    }

    pub fn set_pinned(
        &mut self,
        conversation_id: &str,
        pinned: bool,
    ) -> Result<Conversation, String> {
        self.update_conversation(conversation_id, |conversation| {
            conversation.pinned = if pinned { Some(true) } else { None };
        })
    }

    pub fn set_archived(
        &mut self,
        conversation_id: &str,
        archived: bool,
    ) -> Result<Conversation, String> {
        self.update_conversation(conversation_id, |conversation| {
            conversation.archived = archived;
            if archived {
                conversation.pinned = None;
            }
        })
    }

    pub fn delete(&mut self, conversation_id: &str) -> Result<(), String> {
        if !self
            .conversations
            .iter()
            .any(|item| item.id == conversation_id)
        {
            return Err("Conversation was not found.".to_string());
        }
        let next = self
            .conversations
            .iter()
            .filter(|item| item.id != conversation_id)
            .cloned()
            .collect::<Vec<_>>();
        self.commit(next)
    }

    pub fn summary(&self, conversation_id: &str) -> Option<ConversationSummary> {
        self.conversations
            .iter()
            .find(|item| item.id == conversation_id)
            .map(Self::summary_of)
    }

    pub fn new_conversation_id() -> String {
        unique_id("conv")
    }

    pub fn append_messages(
        &mut self,
        conversation_id: &str,
        messages: &[ChatMessage],
    ) -> Result<(), String> {
        let mut next = self.conversations.clone();
        let Some(conversation) = next.iter_mut().find(|item| item.id == conversation_id) else {
            return Err("Conversation was not found.".to_string());
        };
        for message in messages {
            if !conversation.named
                && conversation.title == "New chat"
                && message.role == "user"
                && !message.text.trim().is_empty()
            {
                conversation.title = make_title(&message.text);
            }
            conversation.updated_at = message.created_at.clone();
            conversation.messages.push(message.clone());
        }
        self.commit(next)
    }

    pub fn append_message(
        &mut self,
        conversation_id: &str,
        message: ChatMessage,
    ) -> Result<(), String> {
        self.append_messages(conversation_id, &[message])
    }

    pub fn update_message(&mut self, conversation_id: &str, message: ChatMessage) {
        if !self.writable {
            return;
        }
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
    writable: bool,
    load_error: Option<String>,
}

impl SessionStore {
    pub fn load(path: PathBuf) -> Self {
        let mut map = HashMap::new();
        let mut writable = true;
        let mut load_error = None;
        if path.exists() {
            match fs::read_to_string(&path) {
                Ok(text) => match serde_json::from_str::<HashMap<String, String>>(&text) {
                    Ok(parsed) => map = parsed,
                    Err(_) => {
                        if !backup_file(&path) {
                            writable = false;
                            load_error = Some(
                                "Pi session mapping is unreadable and the .bad backup could not be created; the file was preserved read-only."
                                    .to_string(),
                            );
                        }
                    }
                },
                Err(_) => {
                    if !backup_file(&path) {
                        writable = false;
                        load_error = Some(
                            "Pi session mapping could not be read and the .bad backup could not be created; the file was preserved read-only."
                                .to_string(),
                        );
                    }
                }
            }
        }
        Self {
            path,
            map,
            writable,
            load_error,
        }
    }

    pub fn load_error(&self) -> Option<&str> {
        self.load_error.as_deref()
    }

    pub fn get(&self, conversation_id: &str) -> Option<String> {
        self.map.get(conversation_id).cloned()
    }

    fn persist(&self, map: &HashMap<String, String>) -> Result<(), String> {
        if !self.writable {
            return Err(self
                .load_error
                .clone()
                .unwrap_or_else(|| "Pi session mapping is read-only.".to_string()));
        }
        let bytes = serde_json::to_vec_pretty(map)
            .map_err(|_| "Unable to serialize Pi session mappings.".to_string())?;
        write_atomic(&self.path, &bytes)
    }

    pub fn get_or_create(&mut self, conversation_id: &str) -> Result<String, String> {
        match self.map.get(conversation_id) {
            Some(existing) if valid_session_id(existing) => return Ok(existing.clone()),
            _ => {}
        }
        let session_id = derive_session_id(conversation_id);
        let mut next = self.map.clone();
        next.insert(conversation_id.to_string(), session_id.clone());
        self.persist(&next)?;
        self.map = next;
        Ok(session_id)
    }

    pub fn remove(&mut self, conversation_id: &str) -> Result<(), String> {
        if !self.map.contains_key(conversation_id) {
            return Ok(());
        }
        let mut next = self.map.clone();
        next.remove(conversation_id);
        self.persist(&next)?;
        self.map = next;
        Ok(())
    }

    pub fn set(&mut self, conversation_id: &str, session_id: &str) -> Result<(), String> {
        if !valid_session_id(session_id) {
            return Err("Pi returned an invalid session identifier.".to_string());
        }
        if self.map.get(conversation_id).map(String::as_str) == Some(session_id) {
            return Ok(());
        }
        let mut next = self.map.clone();
        next.insert(conversation_id.to_string(), session_id.to_string());
        self.persist(&next)?;
        self.map = next;
        Ok(())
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

    fn sample_message(id: &str, text: &str) -> ChatMessage {
        ChatMessage {
            id: id.to_string(),
            conversation_id: "conv".to_string(),
            role: "assistant".to_string(),
            text: text.to_string(),
            created_at: now_iso(),
            status: "streaming".to_string(),
            attachments: None,
            error: None,
        }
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
    fn startup_recovers_interrupted_streaming_messages() {
        let root = temp_dir("recover");
        let path = root.join("data").join("conversations.json");
        fs::create_dir_all(path.parent().expect("parent")).expect("dir");
        let conversation = Conversation {
            id: "conv".to_string(),
            title: "Chat".to_string(),
            messages: vec![sample_message("a1", "partial")],
            created_at: now_iso(),
            updated_at: now_iso(),
            pinned: None,
            named: false,
            archived: false,
        };
        fs::write(
            &path,
            serde_json::to_vec(&vec![conversation]).expect("json"),
        )
        .expect("write");
        let store = Store::load(path.clone());
        let recovered = store.get("conv").expect("conversation");
        assert_eq!(recovered.messages[0].status, "error");
        assert_eq!(recovered.messages[0].error.as_deref(), Some("Interrupted"));
        let text = fs::read_to_string(&path).expect("read");
        assert!(!text.contains("\"streaming\""));
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn corrupt_store_with_failed_backup_stays_read_only_and_preserved() {
        let root = temp_dir("corrupt");
        let path = root.join("store.json");
        fs::create_dir_all(&root).expect("dir");
        fs::write(&path, b"not-json").expect("write");
        // A .bad path that is a directory must make the backup copy fail.
        fs::create_dir_all(path.with_extension("bad")).expect("bad dir");
        let mut store = Store::load(path.clone());
        assert!(store.load_error().is_some());
        assert!(!store.is_writable());
        assert!(store.create(Store::new_conversation_id()).is_err());
        assert_eq!(fs::read(&path).expect("preserved"), b"not-json");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn corrupt_session_mapping_with_failed_backup_stays_read_only() {
        let root = temp_dir("corrupt-sessions");
        let path = root.join("sessions.json");
        fs::create_dir_all(&root).expect("dir");
        fs::write(&path, b"not-json").expect("write");
        fs::create_dir_all(path.with_extension("bad")).expect("bad dir");
        let mut sessions = SessionStore::load(path.clone());
        assert!(sessions.load_error().is_some());
        assert!(sessions.get_or_create("conv-123").is_err());
        assert_eq!(fs::read(&path).expect("preserved"), b"not-json");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn session_ids_are_stable_valid_and_persisted_only_after_write() {
        let derived = derive_session_id("conv-123");
        assert!(valid_session_id(&derived));
        assert_eq!(derived, derive_session_id("conv-123"));
        let root = temp_dir("sessions");
        let path = root.join("sessions.json");
        let mut sessions = SessionStore::load(path.clone());
        let first = sessions.get_or_create("conv-123").expect("create");
        assert_eq!(first, derived);
        let mut reloaded = SessionStore::load(path.clone());
        assert_eq!(reloaded.get_or_create("conv-123").expect("reload"), first);
        // A failed write must not modify the in-memory map.
        let blocker = root.join("sessions.json.tmp-blocked");
        let _ = blocker;
        fs::remove_file(&path).expect("remove");
        fs::create_dir_all(&path).expect("make path a directory so replace fails");
        let mut failing = SessionStore::load(path);
        assert!(failing.set("conv-123", "valid-session-id").is_err());
        assert_eq!(failing.get("conv-123"), None);
        let _ = fs::remove_dir_all(root);
    }

    fn user_message(id: &str, conversation_id: &str, text: &str) -> ChatMessage {
        ChatMessage {
            id: id.to_string(),
            conversation_id: conversation_id.to_string(),
            role: "user".to_string(),
            text: text.to_string(),
            created_at: now_iso(),
            status: "complete".to_string(),
            attachments: None,
            error: None,
        }
    }

    #[test]
    fn manual_rename_wins_over_auto_title_and_persists() {
        let root = temp_dir("rename");
        let path = root.join("conversations.json");
        let mut store = Store::load(path.clone());
        let id = Store::new_conversation_id();
        store.create(id.clone()).expect("create");
        let renamed = store.rename(&id, "  My   project plan  ").expect("rename");
        assert_eq!(renamed.title, "My project plan");
        assert!(renamed.named);
        store
            .append_message(&id, user_message("u1", &id, "Different first prompt"))
            .expect("append");
        let reloaded = Store::load(path);
        let conversation = reloaded.get(&id).expect("conversation");
        assert_eq!(conversation.title, "My project plan");
        assert!(conversation.named);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn rename_rejects_empty_and_bounds_length() {
        let root = temp_dir("rename-bounds");
        let mut store = Store::load(root.join("conversations.json"));
        let id = Store::new_conversation_id();
        store.create(id.clone()).expect("create");
        assert!(store.rename(&id, "   ").is_err());
        let long = "x".repeat(120);
        let renamed = store.rename(&id, &long).expect("rename");
        assert_eq!(renamed.title.chars().count(), 80);
        assert!(store.rename("missing", "Name").is_err());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn pin_archive_and_unarchive_keep_conversation_recoverable() {
        let root = temp_dir("archive");
        let path = root.join("conversations.json");
        let mut store = Store::load(path.clone());
        let first = Store::new_conversation_id();
        let second = Store::new_conversation_id();
        store.create(first.clone()).expect("create first");
        store.create(second.clone()).expect("create second");
        let pinned = store.set_pinned(&first, true).expect("pin");
        assert_eq!(pinned.pinned, Some(true));
        let archived = store.set_archived(&first, true).expect("archive");
        assert!(archived.archived);
        assert_eq!(archived.pinned, None);
        let summaries = store.list_summaries();
        assert!(summaries.last().expect("last").archived);
        assert_eq!(summaries.last().expect("last").id, first);
        let restored = store.set_archived(&first, false).expect("unarchive");
        assert!(!restored.archived);
        let reloaded = Store::load(path);
        assert_eq!(reloaded.get(&first).expect("first").archived, false);
        assert_eq!(
            reloaded.summary(&first).expect("summary").title,
            "New chat"
        );
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn deleting_conversation_removes_it_and_session_mapping() {
        let root = temp_dir("delete");
        let store_path = root.join("conversations.json");
        let sessions_path = root.join("sessions.json");
        let mut store = Store::load(store_path.clone());
        let mut sessions = SessionStore::load(sessions_path.clone());
        let id = Store::new_conversation_id();
        store.create(id.clone()).expect("create");
        sessions.get_or_create(&id).expect("session");
        store.delete(&id).expect("delete");
        sessions.remove(&id).expect("remove session");
        assert!(store.get(&id).is_none());
        assert!(store.delete(&id).is_err());
        assert!(sessions.get(&id).is_none());
        let reloaded_sessions = SessionStore::load(sessions_path);
        assert!(reloaded_sessions.get(&id).is_none());
        let reloaded_store = Store::load(store_path);
        assert!(reloaded_store.get(&id).is_none());
        let _ = fs::remove_dir_all(root);
    }
}
