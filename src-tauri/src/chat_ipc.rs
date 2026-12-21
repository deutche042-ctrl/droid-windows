//! Tauri commands for the Pi-backed chat service and provider configuration.
//!
//! All provider keys stay in the Rust host (DPAPI) or child environment; the
//! frontend only sees the provider view without the key.

use tauri::State;

use crate::pi_runtime::{PiRuntime, RuntimeStatus};
use crate::provider::{ProviderConfig, ProviderModel, ProviderView};
use crate::settings::AppSettings;
use crate::store::{Conversation, ConversationSummary, SendMessageInput, SendMessageResponse};

#[tauri::command]
pub fn runtime_status(runtime: State<'_, PiRuntime>) -> RuntimeStatus {
    runtime.status()
}

#[tauri::command]
pub fn chat_list_conversations(
    runtime: State<'_, PiRuntime>,
) -> Result<Vec<ConversationSummary>, String> {
    runtime.list_conversations()
}

#[tauri::command]
pub fn chat_get_conversation(
    runtime: State<'_, PiRuntime>,
    id: String,
) -> Result<Conversation, String> {
    runtime.get_conversation(&id)
}

#[tauri::command]
pub fn chat_create_conversation(runtime: State<'_, PiRuntime>) -> Result<Conversation, String> {
    runtime.create_conversation()
}

#[tauri::command]
pub fn chat_rename_conversation(
    runtime: State<'_, PiRuntime>,
    id: String,
    title: String,
) -> Result<Conversation, String> {
    runtime.rename_conversation(&id, &title)
}

#[tauri::command]
pub fn chat_set_conversation_pinned(
    runtime: State<'_, PiRuntime>,
    id: String,
    pinned: bool,
) -> Result<Conversation, String> {
    runtime.set_conversation_pinned(&id, pinned)
}

#[tauri::command]
pub fn chat_set_conversation_archived(
    runtime: State<'_, PiRuntime>,
    id: String,
    archived: bool,
) -> Result<Conversation, String> {
    runtime.set_conversation_archived(&id, archived)
}

#[tauri::command]
pub fn chat_delete_conversation(runtime: State<'_, PiRuntime>, id: String) -> Result<(), String> {
    runtime.delete_conversation(&id)
}

#[tauri::command]
pub fn chat_send_message(
    runtime: State<'_, PiRuntime>,
    input: SendMessageInput,
) -> Result<SendMessageResponse, String> {
    runtime.send_message(input)
}

#[tauri::command]
pub async fn chat_cancel_run(
    runtime: State<'_, PiRuntime>,
    conversation_id: String,
) -> Result<(), String> {
    let runtime = runtime.inner().clone();
    tauri::async_runtime::spawn_blocking(move || runtime.cancel_run(&conversation_id))
        .await
        .map_err(|_| "Cancellation task failed.".to_string())?
}

#[tauri::command]
pub fn provider_get(runtime: State<'_, PiRuntime>) -> ProviderView {
    runtime.provider_view()
}

#[tauri::command]
pub fn provider_save(
    runtime: State<'_, PiRuntime>,
    config: ProviderConfig,
    api_key: Option<String>,
) -> Result<ProviderView, String> {
    runtime.save_provider(config, api_key)
}

#[tauri::command]
pub async fn provider_fetch_models(
    runtime: State<'_, PiRuntime>,
    base_url: String,
    api_key: Option<String>,
) -> Result<Vec<ProviderModel>, String> {
    let runtime = runtime.inner().clone();
    tauri::async_runtime::spawn_blocking(move || runtime.fetch_provider_models(&base_url, api_key))
        .await
        .map_err(|_| "Provider model request failed.".to_string())?
}

#[tauri::command]
pub async fn provider_test(
    runtime: State<'_, PiRuntime>,
    config: ProviderConfig,
    api_key: Option<String>,
) -> Result<String, String> {
    let runtime = runtime.inner().clone();
    tauri::async_runtime::spawn_blocking(move || runtime.test_provider(&config, api_key))
        .await
        .map_err(|_| "Provider test failed.".to_string())?
}

#[tauri::command]
pub fn settings_get(runtime: State<'_, PiRuntime>) -> AppSettings {
    runtime.settings()
}

#[tauri::command]
pub fn settings_save(
    runtime: State<'_, PiRuntime>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    runtime.save_settings(settings)
}

#[tauri::command]
pub fn approval_respond(runtime: State<'_, PiRuntime>, id: String, approved: bool) -> bool {
    runtime.approval_respond(&id, approved)
}

#[tauri::command]
pub fn cua_status(runtime: State<'_, PiRuntime>) -> serde_json::Value {
    runtime.cua_status()
}

#[tauri::command]
pub async fn cua_take_control(runtime: State<'_, PiRuntime>) -> Result<serde_json::Value, String> {
    let runtime = runtime.inner().clone();
    tauri::async_runtime::spawn_blocking(move || runtime.cua_take_control())
        .await
        .map_err(|_| "Take Control task failed.".to_string())
}

#[tauri::command]
pub fn cua_resume(runtime: State<'_, PiRuntime>) -> serde_json::Value {
    runtime.cua_resume()
}
