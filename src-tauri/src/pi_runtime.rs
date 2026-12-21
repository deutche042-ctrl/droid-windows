//! Application-owned Pi runtime manager.
//!
//! One manager owns the bundled portable Node + Pi Agent paths, provider
//! configuration, per-turn adapter processes, cancellation, session mapping
//! and conversation persistence. The webview only talks to the typed Tauri
//! commands and `chat-event` stream; it never receives runtime paths or keys.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Output, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

use crate::broker::{self, ApprovalManager, BrokerHandle};
use crate::cua::{CuaController, LeaseExpiry};
use crate::logging;
use crate::process_tree::ProcessTree;
use crate::provider::{
    self, ProviderConfig, ProviderModel, ProviderRecord, ProviderStore, ProviderView,
};
use crate::settings::{AppSettings, SettingsStore};
use crate::store::{
    self, ChatAttachment, ChatMessage, Conversation, ConversationSummary, SendMessageInput,
    SendMessageResponse, SessionStore, Store,
};

const MAX_MESSAGE_CHARS: usize = 200_000;
const MAX_ATTACHMENTS: usize = 10;
const CANCEL_WAIT: Duration = Duration::from_secs(5);
const HELPER_TIMEOUT: Duration = Duration::from_secs(30);
const STDERR_LAST_MAX_CHARS: usize = 300;
/// How often the background watcher checks whether the task-scoped desktop
/// control lease has been idle past its TTL and should release the glow.
const CUA_LEASE_SWEEP_INTERVAL: Duration = Duration::from_millis(1000);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeStatus {
    pub state: String,
    pub message: String,
    pub node_available: bool,
    pub pi_available: bool,
    pub adapter_available: bool,
    pub provider_configured: bool,
    pub pi_version: Option<String>,
}

pub struct RuntimePaths {
    node_exe: PathBuf,
    pi_cli: PathBuf,
    adapter_js: PathBuf,
    provider_js: PathBuf,
    session_dir: PathBuf,
    runs_dir: PathBuf,
    workspace_root: PathBuf,
    conversations_file: PathBuf,
    sessions_file: PathBuf,
    provider_config: PathBuf,
    provider_secret: PathBuf,
    system_brief: PathBuf,
    uploads_root: PathBuf,
    settings_file: PathBuf,
    broker_extension: PathBuf,
    cua_driver: PathBuf,
}

impl RuntimePaths {
    fn new(resources_root: &Path, local_data_root: &Path) -> Self {
        let droid = local_data_root.join("Droid");
        let agent_root = droid.join("agent");
        let pi_root = agent_root.join("pi");
        Self {
            node_exe: resources_root.join("node").join("node.exe"),
            pi_cli: resources_root
                .join("node_modules")
                .join("@earendil-works")
                .join("pi-coding-agent")
                .join("dist")
                .join("bundle")
                .join("cli.js"),
            adapter_js: resources_root.join("adapter").join("adapter.js"),
            provider_js: resources_root.join("adapter").join("provider.js"),
            session_dir: pi_root.join("sessions"),
            runs_dir: pi_root.join("runs"),
            workspace_root: droid.join("workspaces"),
            conversations_file: droid.join("data").join("conversations.json"),
            sessions_file: pi_root.join("sessions.json"),
            provider_config: droid.join("providers").join("provider.json"),
            provider_secret: droid.join("secrets").join("provider.bin"),
            system_brief: agent_root.join("droid").join("system.md"),
            uploads_root: droid.join("data").join("uploads"),
            settings_file: droid.join("data").join("settings.json"),
            broker_extension: resources_root.join("adapter").join("droid-broker.ts"),
            cua_driver: resources_root
                .parent()
                .unwrap_or(resources_root)
                .join("cua-driver")
                .join("cua-driver.exe"),
        }
    }

    fn ensure_directories(&self) -> Result<(), String> {
        for dir in [
            self.session_dir.as_path(),
            self.runs_dir.as_path(),
            self.workspace_root.as_path(),
            self.conversations_file
                .parent()
                .unwrap_or_else(|| Path::new(".")),
            self.provider_config
                .parent()
                .unwrap_or_else(|| Path::new(".")),
            self.provider_secret
                .parent()
                .unwrap_or_else(|| Path::new(".")),
            self.uploads_root.as_path(),
        ] {
            fs::create_dir_all(dir)
                .map_err(|_| format!("Unable to create Droid data directory {}", dir.display()))?;
        }
        Ok(())
    }

    fn pi_version(&self) -> Option<String> {
        let package = self
            .pi_cli
            .parent()
            .and_then(Path::parent)
            .and_then(Path::parent)?
            .join("package.json");
        let text = fs::read_to_string(package).ok()?;
        let value: Value = serde_json::from_str(&text).ok()?;
        value
            .get("version")
            .and_then(Value::as_str)
            .map(str::to_string)
    }
}

type RunControl = Arc<(Mutex<bool>, Condvar)>;

struct ActiveRun {
    run_id: String,
    conversation_id: String,
    child: Child,
    stdin: ChildStdin,
    tree: ProcessTree,
    cancelled: Arc<AtomicBool>,
    control: RunControl,
    run_dir: PathBuf,
    _broker: Option<BrokerHandle>,
}

struct Inner {
    paths: RuntimePaths,
    status: RuntimeStatus,
    store: Store,
    sessions: SessionStore,
    provider_store: ProviderStore,
    provider: Option<ProviderRecord>,
    load_errors: Vec<String>,
    settings_store: SettingsStore,
    settings: Arc<Mutex<AppSettings>>,
    approvals: Arc<ApprovalManager>,
    cua: Arc<CuaController>,
    active: Option<ActiveRun>,
    app_handle: Option<AppHandle>,
}

#[derive(Clone)]
pub struct PiRuntime {
    inner: Arc<Mutex<Inner>>,
}

fn compute_status(
    paths: &RuntimePaths,
    provider: Option<&ProviderRecord>,
    has_key: bool,
) -> RuntimeStatus {
    let node_available = paths.node_exe.is_file();
    let pi_available = paths.pi_cli.is_file();
    let adapter_available = paths.adapter_js.is_file()
        && paths.provider_js.is_file()
        && paths.broker_extension.is_file();
    let provider_configured = provider
        .map(|record| {
            let origin_ok = !has_key
                || provider::normalize_origin(&record.config.base_url)
                    .map(|origin| record.credential_origin.as_deref() == Some(origin.as_str()))
                    .unwrap_or(false);
            origin_ok && provider::validate_provider(&record.config, has_key).is_ok()
        })
        .unwrap_or(false);
    let pi_version = paths.pi_version();
    let state = if node_available && pi_available && adapter_available {
        "ready"
    } else {
        "unavailable"
    };
    let message = if state == "ready" {
        if provider_configured {
            "Pi runtime is ready.".to_string()
        } else {
            "Pi runtime is ready; configure a provider to start chatting.".to_string()
        }
    } else {
        "The bundled Pi runtime is not staged. Run the Windows runtime staging build.".to_string()
    };
    RuntimeStatus {
        state: state.to_string(),
        message,
        node_available,
        pi_available,
        adapter_available,
        provider_configured,
        pi_version,
    }
}

fn compute_inner_status(inner: &Inner) -> RuntimeStatus {
    let has_key = inner
        .provider
        .as_ref()
        .map(|record| inner.provider_store.has_credential(record))
        .unwrap_or(false);
    let mut status = compute_status(&inner.paths, inner.provider.as_ref(), has_key);
    let mut errors = inner.load_errors.clone();
    if let Some(error) = inner.store.load_error() {
        errors.push(error.to_string());
    }
    if let Some(error) = inner.sessions.load_error() {
        errors.push(error.to_string());
    }
    if !errors.is_empty() {
        if status.state == "ready" {
            status.state = "degraded".to_string();
        }
        status.message = format!("{} {}", status.message, errors.join(" "));
    }
    status
}

fn hide_console(command: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = command;
    }
}

fn emit_payload(handle: &Option<AppHandle>, payload: Value) {
    if let Some(app) = handle {
        if let Err(error) = app.emit("chat-event", payload) {
            logging::log_event("warn", "pi.event_emit_failed", &format!("error={error}"));
        }
    }
}

fn emit_control_state(handle: &Option<AppHandle>, payload: Value) {
    if let Some(app) = handle {
        let _ = app.emit("control-state", payload);
    }
}

/// Expire the desktop-control lease if its idle deadline elapsed and emit the
/// terminal `control-state` event once. Callers share this helper so status,
/// turn streaming and the background watcher all report the same expiry.
fn sweep_idle_cua_lease(inner: &Arc<Mutex<Inner>>) -> Option<crate::cua::LeaseExpiry> {
    let (expired, handle) = {
        let inner = inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        (inner.cua.expire_idle_lease(), inner.app_handle.clone())
    };
    if let Some(expired) = &expired {
        emit_control_state(
            &handle,
            json!({
                "active": false,
                "suspended": false,
                "expired": true,
                "reason": "idle_timeout",
                "runId": expired.run_id,
                "conversationId": expired.conversation_id,
                "seq": expired.seq,
            }),
        );
    }
    expired
}

/// Result of the runtime-owned lease heartbeat/cleanup pass.
#[derive(Debug, Clone, PartialEq, Eq)]
struct LeaseRelease {
    expiry: LeaseExpiry,
    reason: &'static str,
    expired: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ActiveLeaseHealth {
    Healthy,
    Cancelled,
    Exited,
    Missing,
    OwnerMismatch,
}

/// Runtime-owned heartbeat for the exclusive desktop-control lease.
///
/// A lease is renewed only when the active Pi run matches the lease owner,
/// is not cancelled, and its adapter child is still running. That keeps the
/// edge glow alive through long model thinking/streaming/waiting gaps without
/// letting a cancelled, crashed, replaced, or abandoned run hold control.
/// Anything that fails verification is released immediately so the UI gets a
/// sequenced `active:false` event with an explicit reason.
fn heartbeat_cua_lease(inner: &Arc<Mutex<Inner>>) -> Option<LeaseRelease> {
    let (release, handle) = {
        let mut inner = inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let lease = inner.cua.lease()?;
        let health = match inner.active.as_mut() {
            Some(active)
                if active.run_id == lease.run_id
                    && active.conversation_id == lease.conversation_id =>
            {
                if active.cancelled.load(Ordering::SeqCst) {
                    ActiveLeaseHealth::Cancelled
                } else {
                    match active.child.try_wait() {
                        Ok(None) => ActiveLeaseHealth::Healthy,
                        Ok(Some(_)) | Err(_) => ActiveLeaseHealth::Exited,
                    }
                }
            }
            Some(_) => ActiveLeaseHealth::OwnerMismatch,
            None => ActiveLeaseHealth::Missing,
        };
        if health == ActiveLeaseHealth::Healthy
            && inner
                .cua
                .renew_task_lease(&lease.run_id, &lease.conversation_id)
        {
            return None;
        }
        let reason = match health {
            ActiveLeaseHealth::Healthy => "lease_invalid",
            ActiveLeaseHealth::Cancelled => "cancelled",
            ActiveLeaseHealth::Exited => "crashed",
            ActiveLeaseHealth::Missing => "abandoned",
            ActiveLeaseHealth::OwnerMismatch => "owner_mismatch",
        };
        let seq = inner.cua.release_task_lease(&lease.run_id)?;
        (
            LeaseRelease {
                expiry: LeaseExpiry {
                    run_id: lease.run_id,
                    conversation_id: lease.conversation_id,
                    seq,
                },
                reason,
                expired: false,
            },
            inner.app_handle.clone(),
        )
    };
    emit_control_state(
        &handle,
        json!({
            "active": false,
            "suspended": false,
            "expired": release.expired,
            "reason": release.reason,
            "runId": release.expiry.run_id,
            "conversationId": release.expiry.conversation_id,
            "seq": release.expiry.seq,
        }),
    );
    Some(release)
}

/// Keep the edge-glow/task lease aligned with the live owning Pi run while the
/// agent streams nothing and the settings panel is closed. The thread holds
/// only a `Weak` reference and exits after the runtime is dropped.
fn spawn_cua_lease_watcher(inner: Arc<Mutex<Inner>>) {
    let weak = Arc::downgrade(&inner);
    drop(inner);
    let _ = thread::Builder::new()
        .name("droid-cua-lease-watcher".to_string())
        .spawn(move || loop {
            thread::sleep(CUA_LEASE_SWEEP_INTERVAL);
            let Some(inner) = weak.upgrade() else {
                break;
            };
            let _ = heartbeat_cua_lease(&inner);
        });
}

fn message_event(run_id: &str, conversation_id: &str, message: &ChatMessage) -> Value {
    json!({
        "type": "message",
        "runId": run_id,
        "conversationId": conversation_id,
        "message": message,
    })
}

fn error_event(run_id: &str, conversation_id: &str, error: &str) -> Value {
    json!({
        "type": "error",
        "runId": run_id,
        "conversationId": conversation_id,
        "error": error,
    })
}

fn done_event(run_id: &str, conversation_id: &str, cancelled: bool) -> Value {
    json!({
        "type": "done",
        "runId": run_id,
        "conversationId": conversation_id,
        "cancelled": cancelled,
    })
}

fn local_data_root() -> PathBuf {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
}

fn sanitize_dir_component(value: &str) -> String {
    let filtered: String = value
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '_' | '-') {
                ch
            } else {
                '_'
            }
        })
        .take(64)
        .collect();
    if filtered.is_empty() {
        "conversation".to_string()
    } else {
        filtered
    }
}

fn cap_chars(value: &str, max: usize) -> String {
    if value.chars().count() <= max {
        value.to_string()
    } else {
        value.chars().take(max).collect()
    }
}

fn wait_child_with_timeout(
    mut child: Child,
    tree: &ProcessTree,
    timeout: Duration,
) -> Result<Output, String> {
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let stdout_thread = thread::spawn(move || {
        let mut buffer = Vec::new();
        if let Some(mut pipe) = stdout {
            let _ = pipe.read_to_end(&mut buffer);
        }
        buffer
    });
    let stderr_thread = thread::spawn(move || {
        let mut buffer = Vec::new();
        if let Some(mut pipe) = stderr {
            let _ = pipe.read_to_end(&mut buffer);
        }
        buffer
    });
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let stdout = stdout_thread.join().unwrap_or_default();
                let stderr = stderr_thread.join().unwrap_or_default();
                return Ok(Output {
                    status,
                    stdout,
                    stderr,
                });
            }
            Ok(None) => {
                if start.elapsed() >= timeout {
                    tree.terminate();
                    let _ = child.kill();
                    let _ = child.wait();
                    let _ = stdout_thread.join();
                    let _ = stderr_thread.join();
                    return Err("The provider helper timed out.".to_string());
                }
                thread::sleep(Duration::from_millis(20));
            }
            Err(_) => {
                tree.terminate();
                let _ = child.kill();
                let _ = child.wait();
                let _ = stdout_thread.join();
                let _ = stderr_thread.join();
                return Err("The provider helper did not complete.".to_string());
            }
        }
    }
}

/// Runs the same runtime readiness check used by the host, resolving the
/// `pi-runtime` resource directory next to the installed executable.
pub fn runtime_check_from_installed() -> RuntimeStatus {
    let resources_root = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| PathBuf::from("."))
        .join("pi-runtime");
    let paths = RuntimePaths::new(&resources_root, &local_data_root());
    compute_status(&paths, None, false)
}

impl PiRuntime {
    pub fn initialize(app: &tauri::App) -> Self {
        let resource_root = app
            .path()
            .resource_dir()
            .map(|dir| dir.join("pi-runtime"))
            .unwrap_or_else(|_| PathBuf::from("resources").join("pi-runtime"));
        let paths = RuntimePaths::new(&resource_root, &local_data_root());
        let runtime = Self::from_paths(paths, Some(app.handle().clone()));
        spawn_cua_lease_watcher(Arc::clone(&runtime.inner));
        runtime
    }

    pub fn from_paths(paths: RuntimePaths, app_handle: Option<AppHandle>) -> Self {
        let mut load_errors = Vec::new();
        if let Err(error) = paths.ensure_directories() {
            load_errors.push(error);
        } else if let Ok(entries) = fs::read_dir(&paths.runs_dir) {
            for entry in entries.filter_map(Result::ok) {
                let path = entry.path();
                if path.is_dir() {
                    if let Err(error) = fs::remove_dir_all(&path) {
                        logging::log_event(
                            "warn",
                            "pi.stale_run_cleanup_failed",
                            &format!("path={} error={error}", path.display()),
                        );
                    }
                }
            }
        }
        let provider_store =
            ProviderStore::new(paths.provider_config.clone(), paths.provider_secret.clone());
        let provider = match provider_store.load_record() {
            Ok(record) => record,
            Err(error) => {
                load_errors.push(error);
                None
            }
        };
        if let Some(record) = &provider {
            if record.credential_file.is_some() {
                match provider_store.load_credential(record) {
                    Ok(Some(_)) => {}
                    Ok(None) => load_errors.push(
                        "The saved provider credential is missing; enter the API key again."
                            .to_string(),
                    ),
                    Err(error) => load_errors.push(error),
                }
            }
        }
        let store = Store::load(paths.conversations_file.clone());
        let sessions = SessionStore::load(paths.sessions_file.clone());
        let settings_store = SettingsStore::new(paths.settings_file.clone());
        let settings = Arc::new(Mutex::new(settings_store.load()));
        let approvals = Arc::new(ApprovalManager::new());
        let cua = Arc::new(CuaController::new(paths.cua_driver.clone()));
        let mut inner = Inner {
            paths,
            status: RuntimeStatus {
                state: "unavailable".to_string(),
                message: String::new(),
                node_available: false,
                pi_available: false,
                adapter_available: false,
                provider_configured: false,
                pi_version: None,
            },
            store,
            sessions,
            provider_store,
            provider,
            load_errors,
            settings_store,
            settings,
            approvals,
            cua,
            active: None,
            app_handle,
        };
        let status = compute_inner_status(&inner);
        inner.status = status;
        Self {
            inner: Arc::new(Mutex::new(inner)),
        }
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn status(&self) -> RuntimeStatus {
        self.lock().status.clone()
    }

    pub fn list_conversations(&self) -> Result<Vec<ConversationSummary>, String> {
        Ok(self.lock().store.list_summaries())
    }

    pub fn get_conversation(&self, id: &str) -> Result<Conversation, String> {
        self.lock()
            .store
            .get(id)
            .ok_or_else(|| "Conversation was not found.".to_string())
    }

    pub fn create_conversation(&self) -> Result<Conversation, String> {
        let mut inner = self.lock();
        let id = Store::new_conversation_id();
        inner.store.create(id)
    }

    pub fn rename_conversation(&self, id: &str, title: &str) -> Result<Conversation, String> {
        self.lock().store.rename(id, title)
    }

    pub fn set_conversation_pinned(&self, id: &str, pinned: bool) -> Result<Conversation, String> {
        self.lock().store.set_pinned(id, pinned)
    }

    pub fn set_conversation_archived(
        &self,
        id: &str,
        archived: bool,
    ) -> Result<Conversation, String> {
        self.lock().store.set_archived(id, archived)
    }

    pub fn delete_conversation(&self, id: &str) -> Result<(), String> {
        let mut inner = self.lock();
        if inner
            .active
            .as_ref()
            .map(|run| run.conversation_id == id)
            .unwrap_or(false)
        {
            return Err("Stop the active response before deleting this conversation.".to_string());
        }
        if !inner.store.conversation_exists(id) {
            return Err("Conversation was not found.".to_string());
        }
        inner.store.delete(id)?;
        if let Err(error) = inner.sessions.remove(id) {
            logging::log_event("error", "sessions.remove_failed", &error);
        }
        let uploads = inner.paths.uploads_root.join(id);
        let workspace = inner.paths.workspace_root.join(id);
        let _ = fs::remove_dir_all(&uploads);
        let _ = fs::remove_dir_all(&workspace);
        Ok(())
    }

    pub fn settings(&self) -> AppSettings {
        self.lock()
            .settings
            .lock()
            .map(|settings| settings.clone())
            .unwrap_or_default()
    }

    pub fn save_settings(&self, settings: AppSettings) -> Result<AppSettings, String> {
        let inner = self.lock();
        inner.settings_store.save(&settings)?;
        if let Ok(mut shared) = inner.settings.lock() {
            *shared = settings.clone();
        }
        Ok(settings)
    }

    pub fn approval_respond(&self, id: &str, approved: bool) -> bool {
        let approvals = self.lock().approvals.clone();
        approvals.respond(id, approved)
    }

    pub fn expire_idle_cua_lease(&self) -> Option<LeaseExpiry> {
        sweep_idle_cua_lease(&self.inner)
    }

    pub fn cua_status(&self) -> Value {
        let _ = heartbeat_cua_lease(&self.inner);
        let inner = self.lock();
        let mut status = inner.cua.status();
        if let Some(obj) = status.as_object_mut() {
            obj.insert("available".to_string(), Value::Bool(inner.cua.available()));
            obj.insert("suspended".to_string(), Value::Bool(inner.cua.suspended()));
        }
        status
    }

    pub fn cua_take_control(&self) -> Value {
        let (seq, revoked, app, denied, active_info) = {
            let mut inner = self.lock();
            let revoked = inner.cua.lease();
            let seq = inner.cua.take_control();
            let denied = inner.approvals.deny_all();
            let app = inner.app_handle.clone();
            let active_info = inner.active.as_mut().map(|active| {
                active.cancelled.store(true, Ordering::SeqCst);
                let _ = active.stdin.write_all(b"{\"type\":\"cancel\"}\n");
                let _ = active.stdin.flush();
                (
                    active.run_id.clone(),
                    active.conversation_id.clone(),
                    active.control.clone(),
                )
            });
            (seq, revoked, app, denied, active_info)
        };

        // Take Control must never leave the agent running in the background
        // while the user works. Wait for the cancelled run to confirm, then
        // force-kill its process tree if it did not.
        let mut cancel_confirmed: Option<bool> = None;
        if let Some((run_id, _, control)) = &active_info {
            let (done_lock, done_cvar) = &**control;
            let guard = done_lock
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let (guard, _) = done_cvar
                .wait_timeout_while(guard, CANCEL_WAIT, |done| !*done)
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let confirmed = *guard;
            drop(guard);
            cancel_confirmed = Some(confirmed);
            if !confirmed {
                let mut inner = self.lock();
                if let Some(active) = inner.active.as_mut() {
                    if active.run_id == *run_id {
                        active.tree.terminate();
                        let _ = active.child.kill();
                        let _ = active.child.wait();
                    }
                }
            }
        }

        let cancelled_run_id = active_info
            .as_ref()
            .map(|(run_id, _, _)| run_id.clone())
            .or_else(|| revoked.as_ref().map(|lease| lease.run_id.clone()));
        let cancelled_conversation_id = active_info
            .as_ref()
            .map(|(_, conversation_id, _)| conversation_id.clone())
            .or_else(|| revoked.as_ref().map(|lease| lease.conversation_id.clone()));
        emit_control_state(
            &app,
            json!({
                "active": false,
                "suspended": true,
                "runId": &cancelled_run_id,
                "conversationId": &cancelled_conversation_id,
                "seq": seq,
            }),
        );
        json!({
            "suspended": true,
            "seq": seq,
            "cancelledRunId": cancelled_run_id,
            "cancelledConversationId": cancelled_conversation_id,
            "cancelled": active_info.is_some(),
            "cancelConfirmed": cancel_confirmed,
            "deniedApprovals": denied,
        })
    }

    pub fn cua_resume(&self) -> Value {
        let inner = self.lock();
        let seq = inner.cua.resume();
        let app = inner.app_handle.clone();
        drop(inner);
        emit_control_state(
            &app,
            json!({"active": false, "suspended": false, "seq": seq}),
        );
        json!({"suspended": false, "seq": seq})
    }

    pub fn provider_view(&self) -> ProviderView {
        let inner = self.lock();
        match inner.provider.as_ref() {
            Some(record) => inner.provider_store.view(record),
            None => ProviderView::from((&ProviderConfig::default(), false)),
        }
    }

    pub fn save_provider(
        &self,
        config: ProviderConfig,
        api_key: Option<String>,
    ) -> Result<ProviderView, String> {
        let mut inner = self.lock();
        let record = inner.provider_store.commit(config, api_key)?;
        let view = inner.provider_store.view(&record);
        inner.provider = Some(record);
        let status = compute_inner_status(&inner);
        inner.status = status;
        logging::log_event("info", "provider.saved", "Provider configuration updated");
        Ok(view)
    }

    fn resolve_provider_key(
        &self,
        base_url: &str,
        supplied: Option<String>,
    ) -> Result<Option<String>, String> {
        if let Some(value) = supplied {
            let trimmed = value.trim();
            return Ok(if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            });
        }
        let origin = provider::normalize_origin(base_url)
            .ok_or_else(|| "Provider base URL is not a valid URL.".to_string())?;
        let inner = self.lock();
        let Some(record) = inner.provider.as_ref() else {
            return Ok(None);
        };
        if record.credential_file.is_none() {
            return Ok(None);
        }
        if record.credential_origin.as_deref() != Some(origin.as_str()) {
            return Err(
                "The saved API key is bound to a different provider origin; enter a new API key for this origin."
                    .to_string(),
            );
        }
        if !inner.provider_store.has_credential(record) {
            return Err(
                "The saved provider credential is missing; enter the API key again.".to_string(),
            );
        }
        inner.provider_store.load_credential(record)
    }

    fn provider_helper(
        &self,
        mode: &str,
        payload: Value,
        api_key: Option<String>,
    ) -> Result<Value, String> {
        let (node_exe, provider_js) = {
            let inner = self.lock();
            (
                inner.paths.node_exe.clone(),
                inner.paths.provider_js.clone(),
            )
        };
        if !node_exe.is_file() || !provider_js.is_file() {
            return Err("The bundled provider helper is unavailable.".to_string());
        }
        let mut command = Command::new(node_exe);
        command
            .arg(provider_js)
            .arg(mode)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .env_remove("DROID_PROVIDER_API_KEY");
        if let Some(key) = api_key.filter(|value| !value.is_empty()) {
            command.env("DROID_PROVIDER_API_KEY", key);
        }
        hide_console(&mut command);
        let tree = ProcessTree::create()?;
        let mut child = command
            .spawn()
            .map_err(|_| "Could not start the provider helper.".to_string())?;
        if let Err(error) = tree.assign(&child) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error);
        }
        if let Some(mut stdin) = child.stdin.take() {
            if stdin.write_all(payload.to_string().as_bytes()).is_err() {
                tree.terminate();
                let _ = child.kill();
                let _ = child.wait();
                return Err("Could not send the provider request.".to_string());
            }
        }
        let output = wait_child_with_timeout(child, &tree, HELPER_TIMEOUT)?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        let line = stdout
            .lines()
            .rev()
            .find(|line| !line.trim().is_empty())
            .unwrap_or("");
        let value: Value = serde_json::from_str(line)
            .map_err(|_| "The provider helper returned an invalid response.".to_string())?;
        if value.get("ok").and_then(Value::as_bool) == Some(true) {
            Ok(value)
        } else {
            let error = value
                .get("error")
                .and_then(Value::as_str)
                .unwrap_or("Provider request failed.");
            Err(logging::redact(error))
        }
    }

    pub fn fetch_provider_models(
        &self,
        base_url: &str,
        api_key: Option<String>,
    ) -> Result<Vec<ProviderModel>, String> {
        let key = self.resolve_provider_key(base_url, api_key)?;
        let has_key = key
            .as_deref()
            .map(|value| !value.is_empty())
            .unwrap_or(false);
        provider::validate_base_url(base_url, has_key)?;
        let value = self.provider_helper("models", json!({"baseUrl": base_url.trim()}), key)?;
        let models = value
            .get("models")
            .cloned()
            .unwrap_or_else(|| Value::Array(Vec::new()));
        let parsed: Vec<ProviderModel> = serde_json::from_value(models)
            .map_err(|_| "The provider returned an unrecognized model list.".to_string())?;
        logging::log_event(
            "info",
            "provider.models_fetched",
            &format!("count={}", parsed.len()),
        );
        Ok(parsed)
    }

    pub fn test_provider(
        &self,
        config: &ProviderConfig,
        api_key: Option<String>,
    ) -> Result<String, String> {
        let key = self.resolve_provider_key(&config.base_url, api_key)?;
        let has_key = key
            .as_deref()
            .map(|value| !value.is_empty())
            .unwrap_or(false);
        provider::validate_base_url(&config.base_url, has_key)?;
        if config.model.trim().is_empty() {
            return Err("Select a model before testing the provider.".to_string());
        }
        let value = self.provider_helper(
            "test",
            json!({"baseUrl": config.base_url.trim(), "model": config.model.trim()}),
            key,
        )?;
        let message = value
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("Provider connection succeeded.");
        Ok(message.to_string())
    }

    fn update_assistant_streaming(
        &self,
        run_id: &str,
        conversation_id: &str,
        assistant_id: &str,
        update: impl FnOnce(&mut ChatMessage),
    ) -> Option<ChatMessage> {
        let mut inner = self.lock();
        let conversation = inner.store.get(conversation_id)?;
        let mut message = conversation
            .messages
            .into_iter()
            .find(|item| item.id == assistant_id)?;
        update(&mut message);
        inner.store.update_message(conversation_id, message.clone());
        let handle = inner.app_handle.clone();
        drop(inner);
        emit_payload(&handle, message_event(run_id, conversation_id, &message));
        Some(message)
    }

    fn finalize_early_error(
        &self,
        run_id: &str,
        conversation_id: &str,
        assistant_id: &str,
        error: &str,
    ) {
        let mut inner = self.lock();
        let Some(conversation) = inner.store.get(conversation_id) else {
            return;
        };
        let Some(mut message) = conversation
            .messages
            .into_iter()
            .find(|item| item.id == assistant_id)
        else {
            return;
        };
        message.status = "error".to_string();
        message.error = Some(error.to_string());
        inner.store.update_message(conversation_id, message.clone());
        if let Err(save_error) = inner.store.save() {
            logging::log_event("error", "store.save_failed", &save_error);
            message.error = Some(format!(
                "{error} (Unable to save the conversation: {save_error})"
            ));
            inner.store.update_message(conversation_id, message.clone());
        }
        let handle = inner.app_handle.clone();
        drop(inner);
        emit_payload(&handle, message_event(run_id, conversation_id, &message));
    }

    pub fn send_message(&self, input: SendMessageInput) -> Result<SendMessageResponse, String> {
        if self.lock().cua.suspended() {
            return Err(
                "Desktop control is taken by the user. Choose Return control before sending another message."
                    .to_string(),
            );
        }
        let text = input.text.trim().to_string();
        if text.is_empty() && input.attachments.is_empty() {
            return Err("Message is empty.".to_string());
        }
        if text.chars().count() > MAX_MESSAGE_CHARS {
            return Err("Message is too long.".to_string());
        }
        if input.attachments.len() > MAX_ATTACHMENTS {
            return Err("Too many attachments for one message.".to_string());
        }

        let mut inner = self.lock();
        if inner.active.is_some() {
            return Err("A response is already in progress.".to_string());
        }
        if inner.status.state != "ready" {
            return Err(format!(
                "Pi runtime is unavailable: {}",
                inner.status.message
            ));
        }
        let Some(record) = inner.provider.clone() else {
            return Err(
                "Set up a provider in Provider settings before sending a message.".to_string(),
            );
        };
        let config = record.config.clone();
        let api_key = inner.provider_store.load_credential(&record)?;
        let has_key = api_key
            .as_deref()
            .map(|value| !value.is_empty())
            .unwrap_or(false);
        provider::validate_provider(&config, has_key)?;
        if has_key {
            let origin = provider::normalize_origin(&config.base_url)
                .ok_or_else(|| "Provider base URL is not a valid URL.".to_string())?;
            if record.credential_origin.as_deref() != Some(origin.as_str()) {
                return Err(
                    "The saved API key is bound to a different provider origin; enter a new API key."
                        .to_string(),
                );
            }
        }
        if !inner.store.conversation_exists(&input.conversation_id) {
            return Err("Conversation was not found.".to_string());
        }
        if !inner.store.is_writable() {
            return Err(inner
                .store
                .load_error()
                .unwrap_or("The conversation store is read-only.")
                .to_string());
        }
        let session_id = inner.sessions.get_or_create(&input.conversation_id)?;
        let workspace = inner
            .paths
            .workspace_root
            .join(sanitize_dir_component(&input.conversation_id));
        fs::create_dir_all(&workspace)
            .map_err(|_| "Unable to create the chat workspace.".to_string())?;
        let selected_image_support = config
            .models
            .iter()
            .find(|model| model.id.trim() == config.model.trim())
            .and_then(|model| model.image);
        let include_attachment_text = inner
            .settings
            .lock()
            .map(|settings| settings.include_attachment_text)
            .unwrap_or(true);
        let mut stored_attachments: Vec<ChatAttachment> = Vec::new();
        let mut prompt_images: Vec<Value> = Vec::new();
        let mut attachment_notes: Vec<String> = Vec::new();
        let mut total_attachment_bytes = 0u64;
        for attachment in &input.attachments {
            let is_image = attachment.kind == "image"
                || attachment
                    .mime_type
                    .as_deref()
                    .map(|mime| mime.starts_with("image/"))
                    .unwrap_or(false);
            if is_image && selected_image_support != Some(true) {
                return Err(
                    "The selected model is not confirmed to support image input. Enable image input in Provider setup or remove the image attachment."
                        .to_string(),
                );
            }
            if attachment.data_base64.is_none() {
                attachment_notes.push(format!(
                    "Attached file \"{}\" ({} bytes).",
                    attachment.name, attachment.size
                ));
            }
            let (stored, image, note) = broker::prepare_attachment(
                attachment,
                &input.conversation_id,
                &workspace,
                &inner.paths.uploads_root,
                include_attachment_text,
            )?;
            total_attachment_bytes = total_attachment_bytes.saturating_add(stored.size);
            if total_attachment_bytes > 25 * 1024 * 1024 {
                return Err("Total attachment size exceeds the 25 MB limit.".to_string());
            }
            if let Some(image) = image {
                prompt_images.push(image);
            }
            if let Some(note) = note {
                attachment_notes.push(note);
            }
            stored_attachments.push(stored);
        }
        if !prompt_images.is_empty() {
            attachment_notes.push(format!(
                "{} image attachment(s) are included with this message as real image content; analyze them rather than guessing.",
                prompt_images.len()
            ));
        }

        let run_id = store::new_run_id();
        let user_message_id = store::new_message_id("user");
        let assistant_message_id = store::new_message_id("assistant");
        let user_message = ChatMessage {
            id: user_message_id.clone(),
            conversation_id: input.conversation_id.clone(),
            role: "user".to_string(),
            text: text.clone(),
            created_at: store::now_iso(),
            status: "complete".to_string(),
            attachments: if stored_attachments.is_empty() {
                None
            } else {
                Some(stored_attachments)
            },
            error: None,
        };
        let assistant_message = ChatMessage {
            id: assistant_message_id.clone(),
            conversation_id: input.conversation_id.clone(),
            role: "assistant".to_string(),
            text: String::new(),
            created_at: store::now_iso(),
            status: "streaming".to_string(),
            attachments: None,
            error: None,
        };
        inner
            .store
            .append_messages(&input.conversation_id, &[user_message, assistant_message])?;

        let run_dir = inner
            .paths
            .runs_dir
            .join(format!("{}-{}", std::process::id(), run_id));
        let setup_result = (|| -> Result<(), String> {
            fs::create_dir_all(&run_dir)
                .map_err(|_| "Unable to create the Pi run directory.".to_string())?;
            fs::create_dir_all(&workspace)
                .map_err(|_| "Unable to create the chat workspace.".to_string())?;
            let models = serde_json::to_vec_pretty(&provider::pi_models_config(&config, has_key))
                .map_err(|_| "Unable to serialize Pi models.".to_string())?;
            fs::write(run_dir.join("models.json"), models)
                .map_err(|_| "Unable to write Pi models.".to_string())?;
            let settings = serde_json::to_vec_pretty(&provider::pi_settings_config())
                .map_err(|_| "Unable to serialize Pi settings.".to_string())?;
            fs::write(run_dir.join("settings.json"), settings)
                .map_err(|_| "Unable to write Pi settings.".to_string())?;
            let brief = fs::read_to_string(&inner.paths.system_brief).unwrap_or_else(|_| {
                "You are Droid, a helpful desktop assistant running on Windows. Use the droid_* tools to read, create or edit files, search, run PowerShell commands, launch apps or control the desktop. Do not merely print commands or code as text when the user asked you to perform an action: execute the action with the appropriate tool and report what actually happened. Ask for approval when the broker requires it. Never expose provider API keys or secrets.".to_string()
            });
            fs::write(run_dir.join("AGENTS.md"), brief)
                .map_err(|_| "Unable to write Pi instructions.".to_string())?;
            Ok(())
        })();
        if let Err(error) = setup_result {
            let _ = fs::remove_dir_all(&run_dir);
            drop(inner);
            self.finalize_early_error(
                &run_id,
                &input.conversation_id,
                &assistant_message_id,
                &error,
            );
            return Err(error);
        }

        let broker = match broker::start_broker(
            workspace.clone(),
            inner.settings.clone(),
            inner.approvals.clone(),
            inner.cua.clone(),
            inner.app_handle.clone(),
            run_id.clone(),
            input.conversation_id.clone(),
        ) {
            Ok(handle) => handle,
            Err(error) => {
                let _ = fs::remove_dir_all(&run_dir);
                drop(inner);
                self.finalize_early_error(
                    &run_id,
                    &input.conversation_id,
                    &assistant_message_id,
                    &error,
                );
                return Err(error);
            }
        };

        let node_exe = inner.paths.node_exe.clone();
        let pi_cli = inner.paths.pi_cli.clone();
        let adapter_js = inner.paths.adapter_js.clone();
        let session_dir = inner.paths.session_dir.clone();
        let mut command = Command::new(node_exe);
        command
            .arg(adapter_js)
            .arg("--pi-cli")
            .arg(pi_cli)
            .arg("--model")
            .arg(config.model.trim())
            .arg("--thinking")
            .arg(&config.thinking_level)
            .arg("--session-id")
            .arg(&session_id)
            .current_dir(&workspace)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .env("PI_CODING_AGENT_DIR", &run_dir)
            .env("PI_CODING_AGENT_SESSION_DIR", &session_dir)
            .env("PI_OFFLINE", "1")
            .env("PI_SKIP_VERSION_CHECK", "1")
            .env("PI_SELF_UPDATE_COMMAND", "droid-update-disabled")
            .env("DROID_BROKER_URL", broker.url())
            .env("DROID_BROKER_TOKEN", broker.token())
            .env_remove("DROID_PROVIDER_API_KEY");
        if inner.paths.broker_extension.is_file() {
            command
                .arg("--broker-extension")
                .arg(&inner.paths.broker_extension);
        }
        if let Some(key) = api_key.filter(|value| !value.is_empty()) {
            command.env("DROID_PROVIDER_API_KEY", key);
        }
        let system_root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        if let Ok(paths) = std::env::join_paths([
            run_dir.clone(),
            PathBuf::from(&system_root).join("System32"),
            PathBuf::from(&system_root),
        ]) {
            command.env("PATH", paths);
        }
        hide_console(&mut command);
        let tree = match ProcessTree::create() {
            Ok(tree) => tree,
            Err(error) => {
                let _ = fs::remove_dir_all(&run_dir);
                drop(broker);
                drop(inner);
                self.finalize_early_error(
                    &run_id,
                    &input.conversation_id,
                    &assistant_message_id,
                    &error,
                );
                return Err(error);
            }
        };
        let mut child = match command.spawn() {
            Ok(child) => child,
            Err(_) => {
                let _ = fs::remove_dir_all(&run_dir);
                let error = "Could not start the Pi runtime adapter.".to_string();
                drop(broker);
                drop(inner);
                self.finalize_early_error(
                    &run_id,
                    &input.conversation_id,
                    &assistant_message_id,
                    &error,
                );
                return Err(error);
            }
        };
        if let Err(error) = tree.assign(&child) {
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_dir_all(&run_dir);
            drop(broker);
            drop(inner);
            self.finalize_early_error(
                &run_id,
                &input.conversation_id,
                &assistant_message_id,
                &error,
            );
            return Err(error);
        }
        let Some(stdin) = child.stdin.take() else {
            tree.terminate();
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_dir_all(&run_dir);
            let error = "Could not open the Pi runtime prompt channel.".to_string();
            drop(broker);
            drop(inner);
            self.finalize_early_error(
                &run_id,
                &input.conversation_id,
                &assistant_message_id,
                &error,
            );
            return Err(error);
        };
        let Some(stdout) = child.stdout.take() else {
            tree.terminate();
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_dir_all(&run_dir);
            let error = "Could not open the Pi runtime output channel.".to_string();
            drop(broker);
            drop(inner);
            self.finalize_early_error(
                &run_id,
                &input.conversation_id,
                &assistant_message_id,
                &error,
            );
            return Err(error);
        };
        let stderr = child.stderr.take();
        let mut prompt_message = text.clone();
        for note in &attachment_notes {
            prompt_message.push_str("\n\n");
            prompt_message.push_str(note);
        }
        let mut prompt_line = json!({
            "type": "prompt",
            "message": prompt_message,
        });
        if !prompt_images.is_empty() {
            prompt_line["images"] = Value::Array(prompt_images);
        }
        // The adapter does not spawn Pi until this first valid prompt arrives;
        // Job Object assignment above has completed, so Pi inherits membership.
        let mut stdin = stdin;
        if writeln!(stdin, "{prompt_line}").is_err() || stdin.flush().is_err() {
            tree.terminate();
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_dir_all(&run_dir);
            let error = "Could not send the prompt to the Pi runtime.".to_string();
            drop(broker);
            drop(inner);
            self.finalize_early_error(
                &run_id,
                &input.conversation_id,
                &assistant_message_id,
                &error,
            );
            return Err(error);
        }

        let cancelled = Arc::new(AtomicBool::new(false));
        let control = Arc::new((Mutex::new(false), Condvar::new()));
        let stderr_tail: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
        if let Some(stderr) = stderr {
            let tail = stderr_tail.clone();
            thread::spawn(move || {
                let reader = BufReader::new(stderr);
                for line in reader.lines().map_while(Result::ok) {
                    let trimmed = line.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    let capped = cap_chars(trimmed, STDERR_LAST_MAX_CHARS);
                    if let Ok(mut last) = tail.lock() {
                        *last = Some(capped);
                    }
                }
            });
        }

        inner.active = Some(ActiveRun {
            run_id: run_id.clone(),
            conversation_id: input.conversation_id.clone(),
            child,
            stdin,
            tree,
            cancelled: cancelled.clone(),
            control: control.clone(),
            run_dir: run_dir.clone(),
            _broker: Some(broker),
        });
        let handle = inner.app_handle.clone();
        drop(inner);

        let runtime = self.clone();
        let conversation_id = input.conversation_id.clone();
        let run_id_for_thread = run_id.clone();
        let assistant_for_thread = assistant_message_id.clone();
        let run_dir_for_thread = run_dir;
        thread::spawn(move || {
            runtime.read_turn(
                run_id_for_thread,
                conversation_id,
                assistant_for_thread,
                stdout,
                stderr_tail,
                cancelled,
                control,
                run_dir_for_thread,
                handle,
            );
        });

        Ok(SendMessageResponse {
            run_id,
            conversation_id: input.conversation_id,
            user_message_id,
            assistant_message_id,
        })
    }

    #[allow(clippy::too_many_arguments)]
    fn read_turn(
        &self,
        run_id: String,
        conversation_id: String,
        assistant_message_id: String,
        stdout: ChildStdout,
        stderr_tail: Arc<Mutex<Option<String>>>,
        cancelled: Arc<AtomicBool>,
        control: RunControl,
        run_dir: PathBuf,
        handle: Option<AppHandle>,
    ) {
        let mut assistant_text = String::new();
        let mut final_error: Option<String> = None;
        let mut done_received = false;
        let mut done_ok = false;
        let mut cancelled_by_event = false;

        let reader = BufReader::new(stdout);
        for line in reader.lines().map_while(Result::ok) {
            let _ = heartbeat_cua_lease(&self.inner);
            if line.trim().is_empty() {
                continue;
            }
            let Ok(event) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            match event.get("type").and_then(Value::as_str).unwrap_or("") {
                "session" => {
                    if let Some(session_id) = event.get("sessionId").and_then(Value::as_str) {
                        let mut inner = self.lock();
                        if let Err(error) = inner.sessions.set(&conversation_id, session_id) {
                            logging::log_event("warn", "pi.session_map_failed", &error);
                            final_error.get_or_insert_with(|| {
                                format!("Unable to save the Pi session mapping: {error}")
                            });
                        }
                    }
                }
                "assistant_text" => {
                    if let Some(text) = event.get("text").and_then(Value::as_str) {
                        assistant_text = text.to_string();
                        self.update_assistant_streaming(
                            &run_id,
                            &conversation_id,
                            &assistant_message_id,
                            |message| {
                                message.text = assistant_text.clone();
                                message.status = "streaming".to_string();
                            },
                        );
                    }
                }
                "tool_start" => {
                    let name = event.get("name").and_then(Value::as_str).unwrap_or("tool");
                    logging::log_event(
                        "info",
                        "pi.tool",
                        &format!("conversation={conversation_id} tool={name}"),
                    );
                    emit_payload(
                        &handle,
                        json!({
                            "type": "tool",
                            "runId": &run_id,
                            "conversationId": &conversation_id,
                            "name": name,
                            "description": event.get("description").and_then(Value::as_str).unwrap_or(""),
                        }),
                    );
                }
                "tool_end" => {}
                "error" => {
                    let message = event
                        .get("message")
                        .and_then(Value::as_str)
                        .unwrap_or("The Pi runtime reported an error.");
                    final_error = Some(logging::redact(message));
                }
                "done" => {
                    done_received = true;
                    done_ok = event.get("ok").and_then(Value::as_bool).unwrap_or(false);
                    cancelled_by_event = event
                        .get("cancelled")
                        .and_then(Value::as_bool)
                        .unwrap_or(false);
                    if let Some(session_id) = event.get("sessionId").and_then(Value::as_str) {
                        let mut inner = self.lock();
                        if let Err(error) = inner.sessions.set(&conversation_id, session_id) {
                            logging::log_event("warn", "pi.session_map_failed", &error);
                            final_error.get_or_insert_with(|| {
                                format!("Unable to save the Pi session mapping: {error}")
                            });
                        }
                    }
                    if !done_ok {
                        if let Some(error) = event.get("error").and_then(Value::as_str) {
                            final_error = Some(logging::redact(error));
                        }
                    }
                }
                _ => {}
            }
        }

        let was_cancelled = cancelled.load(Ordering::SeqCst) || cancelled_by_event;
        let stderr_last = stderr_tail.lock().ok().and_then(|value| value.clone());
        let (mut status, mut error_message) = if was_cancelled {
            ("stopped", None)
        } else if let Some(error) = final_error {
            ("error", Some(error))
        } else if done_received && done_ok {
            ("complete", None)
        } else {
            let fallback = stderr_last
                .filter(|line| !line.trim().is_empty())
                .map(|line| logging::redact(&line))
                .unwrap_or_else(|| "Pi ended before the turn finished.".to_string());
            ("error", Some(fallback))
        };

        let mut inner = self.lock();
        let mut final_message: Option<ChatMessage> = None;
        if let Some(conversation) = inner.store.get(&conversation_id) {
            if let Some(mut message) = conversation
                .messages
                .into_iter()
                .find(|message| message.id == assistant_message_id)
            {
                message.text = assistant_text.clone();
                message.status = status.to_string();
                message.error = error_message.clone();
                inner
                    .store
                    .update_message(&conversation_id, message.clone());
                if let Err(error) = inner.store.save() {
                    logging::log_event("error", "store.save_failed", &error);
                    let save_message = format!("Unable to save the conversation: {error}");
                    status = "error";
                    error_message = Some(save_message.clone());
                    message.status = "error".to_string();
                    message.error = Some(save_message);
                    inner
                        .store
                        .update_message(&conversation_id, message.clone());
                }
                final_message = Some(message);
            }
        }
        if inner
            .active
            .as_ref()
            .map(|active| active.run_id == run_id)
            .unwrap_or(false)
        {
            if let Some(mut active) = inner.active.take() {
                active.tree.terminate();
                let _ = active.child.kill();
                let _ = active.child.wait();
            }
        }
        // Task end always releases the desktop-control lease (if this run
        // acquired one) and tears down the task-scoped driver session.
        let control_released = inner.cua.release_task_lease(&run_id);
        drop(inner);
        let _ = fs::remove_dir_all(&run_dir);

        if let Some(seq) = control_released {
            emit_control_state(
                &handle,
                json!({
                    "active": false,
                    "suspended": false,
                    "runId": &run_id,
                    "conversationId": &conversation_id,
                    "seq": seq,
                }),
            );
        }
        if let Some(message) = &final_message {
            emit_payload(&handle, message_event(&run_id, &conversation_id, message));
        }
        if let Some(error) = &error_message {
            emit_payload(&handle, error_event(&run_id, &conversation_id, error));
        }
        emit_payload(
            &handle,
            done_event(&run_id, &conversation_id, was_cancelled),
        );

        let (done_lock, done_cvar) = &*control;
        let mut done = done_lock
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *done = true;
        done_cvar.notify_all();
        logging::log_event(
            "info",
            "pi.turn_finished",
            &format!("conversation={conversation_id} status={status}"),
        );
    }

    pub fn cancel_run(&self, conversation_id: &str) -> Result<(), String> {
        let (control, run_id) = {
            let mut inner = self.lock();
            let Some(active) = inner.active.as_mut() else {
                return Ok(());
            };
            if active.conversation_id != conversation_id {
                return Err("No active run for that conversation.".to_string());
            }
            active.cancelled.store(true, Ordering::SeqCst);
            let _ = active.stdin.write_all(b"{\"type\":\"cancel\"}\n");
            let _ = active.stdin.flush();
            (active.control.clone(), active.run_id.clone())
        };

        let (done_lock, done_cvar) = &*control;
        let guard = done_lock
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let (guard, _) = done_cvar
            .wait_timeout_while(guard, CANCEL_WAIT, |done| !*done)
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let confirmed = *guard;
        drop(guard);

        if !confirmed {
            let mut inner = self.lock();
            if let Some(active) = inner.active.as_mut() {
                if active.run_id == run_id {
                    active.tree.terminate();
                    let _ = active.child.kill();
                    let _ = active.child.wait();
                }
            }
            return Err("The Pi runtime did not confirm cancellation in time.".to_string());
        }
        Ok(())
    }

    pub fn shutdown_all(&self) {
        let mut cleanup: Option<(RunControl, PathBuf)> = None;
        let mut release_control: Option<(Arc<CuaController>, String, Option<AppHandle>)> = None;
        {
            let mut inner = self.lock();
            if let Some(mut active) = inner.active.take() {
                active.cancelled.store(true, Ordering::SeqCst);
                let _ = active.stdin.write_all(b"{\"type\":\"cancel\"}\n");
                let _ = active.stdin.flush();
                active.tree.terminate();
                let _ = active.child.kill();
                let _ = active.child.wait();
                release_control = Some((
                    inner.cua.clone(),
                    active.run_id.clone(),
                    inner.app_handle.clone(),
                ));
                cleanup = Some((active.control.clone(), active.run_dir.clone()));
            }
        }
        if let Some((cua, run_id, handle)) = release_control {
            if let Some(seq) = cua.release_task_lease(&run_id) {
                emit_control_state(
                    &handle,
                    json!({
                        "active": false,
                        "suspended": false,
                        "runId": run_id,
                        "seq": seq,
                    }),
                );
            }
        }
        if let Some((control, run_dir)) = cleanup {
            let (done_lock, done_cvar) = &*control;
            let guard = done_lock
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let (guard, _) = done_cvar
                .wait_timeout_while(guard, CANCEL_WAIT, |done| !*done)
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let finished = *guard;
            drop(guard);
            if !finished {
                let _ = fs::remove_dir_all(run_dir);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_root(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "droid-pi-runtime-test-{}-{}-{name}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|duration| duration.as_nanos())
                .unwrap_or_default()
        ))
    }

    fn stage_resources(resources: &Path) {
        fs::create_dir_all(resources.join("node")).expect("node dir");
        fs::create_dir_all(resources.join("adapter")).expect("adapter dir");
        let pi_dir = resources
            .join("node_modules")
            .join("@earendil-works")
            .join("pi-coding-agent");
        fs::create_dir_all(pi_dir.join("dist").join("bundle")).expect("pi dir");
        fs::write(resources.join("node").join("node.exe"), b"stub").expect("node");
        fs::write(pi_dir.join("dist").join("bundle").join("cli.js"), b"stub").expect("cli");
        fs::write(pi_dir.join("package.json"), r#"{"version":"1.10.0"}"#).expect("package");
        fs::write(resources.join("adapter").join("adapter.js"), b"stub").expect("adapter");
        fs::write(resources.join("adapter").join("provider.js"), b"stub").expect("provider");
        fs::write(resources.join("adapter").join("droid-broker.ts"), b"stub")
            .expect("broker extension");
    }

    fn attach_active_run(
        runtime: &PiRuntime,
        run_id: &str,
        conversation_id: &str,
        cancelled: bool,
        exited: bool,
    ) {
        let mut command = Command::new("cmd");
        if exited {
            command.args(["/C", "exit", "0"]);
        } else {
            command.args(["/C", "ping", "-n", "30", "127.0.0.1"]);
        }
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn test run");
        let tree = ProcessTree::create().expect("job");
        let stdin = child.stdin.take().expect("stdin");
        if exited {
            let _ = child.wait();
        } else {
            tree.assign(&child).expect("assign test run");
        }
        runtime.lock().active = Some(ActiveRun {
            run_id: run_id.to_string(),
            conversation_id: conversation_id.to_string(),
            child,
            stdin,
            tree,
            cancelled: Arc::new(AtomicBool::new(cancelled)),
            control: Arc::new((Mutex::new(false), Condvar::new())),
            run_dir: std::env::temp_dir().join(format!("droid-test-run-{run_id}")),
            _broker: None,
        });
    }

    fn clear_active_run(runtime: &PiRuntime) {
        if let Some(mut active) = runtime.lock().active.take() {
            active.tree.terminate();
            let _ = active.child.kill();
            let _ = active.child.wait();
        }
    }

    #[test]
    fn heartbeat_renews_live_owner_across_many_scaled_ttls_and_rejects_competing_run() {
        let _guard = crate::process_tree::ASSIGN_TEST_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let root = temp_root("lease-heartbeat");
        let paths = RuntimePaths::new(&root.join("resources"), &root.join("local"));
        let runtime = PiRuntime::from_paths(paths, None);
        let cua = Arc::new(CuaController::with_lease_ttl(
            root.join("missing-cua-driver.exe"),
            Duration::from_millis(60),
        ));
        let first = cua
            .acquire_task_lease("run-live", "conv-live")
            .expect("lease");
        runtime.lock().cua = cua.clone();
        attach_active_run(&runtime, "run-live", "conv-live", false, false);
        let initial = cua.lease().expect("initial");

        // Scaled equivalent of waiting through several >90s production lease
        // windows while the model is thinking and no CUA action is dispatched.
        for _ in 0..8 {
            std::thread::sleep(Duration::from_millis(15));
            assert!(
                heartbeat_cua_lease(&runtime.inner).is_none(),
                "live owner should renew without releasing"
            );
        }
        let held = cua.lease().expect("lease remains held");
        assert_eq!(held.lease_id, first.seq);
        assert_eq!(held.actions, 1);
        assert_eq!(held.last_activity_ms, initial.last_activity_ms);
        assert!(held.last_heartbeat_ms >= initial.last_heartbeat_ms);
        assert!(held.expires_at_ms >= initial.expires_at_ms);

        // A concurrent run still sees the lease as exclusive while the live
        // owner is being renewed.
        let busy = cua
            .acquire_task_lease("run-other", "conv-other")
            .expect_err("competing run must stay blocked");
        assert!(busy.contains("busy"));

        clear_active_run(&runtime);
        let released = heartbeat_cua_lease(&runtime.inner).expect("abandoned cleanup");
        assert_eq!(released.reason, "abandoned");
        assert_eq!(released.expiry.run_id, "run-live");
        assert!(released.expiry.seq > first.seq);
        assert!(cua.lease().is_none());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn heartbeat_releases_cancelled_crashed_and_wrong_owner_leases_immediately() {
        let _guard = crate::process_tree::ASSIGN_TEST_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let root = temp_root("lease-cleanup");
        let paths = RuntimePaths::new(&root.join("resources"), &root.join("local"));
        let runtime = PiRuntime::from_paths(paths, None);
        let cua = Arc::new(CuaController::with_lease_ttl(
            root.join("missing-cua-driver.exe"),
            Duration::from_secs(90),
        ));
        runtime.lock().cua = cua.clone();

        cua.acquire_task_lease("run-cancel", "conv-cancel")
            .expect("lease");
        attach_active_run(&runtime, "run-cancel", "conv-cancel", true, false);
        let cancelled = heartbeat_cua_lease(&runtime.inner).expect("cancelled cleanup");
        assert_eq!(cancelled.reason, "cancelled");
        assert!(!cancelled.expired);
        assert!(cua.lease().is_none());
        clear_active_run(&runtime);

        cua.acquire_task_lease("run-crash", "conv-crash")
            .expect("lease");
        attach_active_run(&runtime, "run-crash", "conv-crash", false, true);
        let crashed = heartbeat_cua_lease(&runtime.inner).expect("crashed cleanup");
        assert_eq!(crashed.reason, "crashed");
        assert!(!crashed.expired);
        assert!(cua.lease().is_none());
        clear_active_run(&runtime);

        cua.acquire_task_lease("run-old", "conv-old")
            .expect("lease");
        attach_active_run(&runtime, "run-new", "conv-new", false, false);
        let mismatch = heartbeat_cua_lease(&runtime.inner).expect("wrong owner cleanup");
        assert_eq!(mismatch.reason, "owner_mismatch");
        assert_eq!(mismatch.expiry.run_id, "run-old");
        assert!(cua.lease().is_none());
        clear_active_run(&runtime);

        // Take Control still revokes immediately and no later heartbeat can
        // recreate or renew the lease.
        cua.acquire_task_lease("run-take", "conv-take")
            .expect("lease");
        let took = runtime.cua_take_control();
        assert_eq!(took.get("suspended").and_then(Value::as_bool), Some(true));
        assert!(cua.lease().is_none());
        assert!(heartbeat_cua_lease(&runtime.inner).is_none());
        let resumed = runtime.cua_resume();
        assert_eq!(
            resumed.get("suspended").and_then(Value::as_bool),
            Some(false)
        );
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn unavailable_status_when_resources_are_missing() {
        let root = temp_root("unavailable");
        let paths = RuntimePaths::new(&root.join("resources"), &root.join("local"));
        let runtime = PiRuntime::from_paths(paths, None);
        let status = runtime.status();
        assert_eq!(status.state, "unavailable");
        assert!(!status.node_available);
        assert!(!status.pi_available);
        assert!(!status.provider_configured);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn runtime_reports_ready_when_staged_files_exist() {
        let root = temp_root("ready");
        let resources = root.join("resources");
        stage_resources(&resources);
        let paths = RuntimePaths::new(&resources, &root.join("local"));
        let runtime = PiRuntime::from_paths(paths, None);
        let status = runtime.status();
        assert_eq!(status.state, "ready");
        assert_eq!(status.pi_version.as_deref(), Some("1.10.0"));
        assert!(!status.provider_configured);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn lease_sweeper_expires_idle_cua_lease_once() {
        let root = temp_root("lease-sweep");
        let paths = RuntimePaths::new(&root.join("resources"), &root.join("local"));
        let runtime = PiRuntime::from_paths(paths, None);
        let cua = Arc::new(CuaController::with_lease_ttl(
            root.join("missing-cua-driver.exe"),
            Duration::from_millis(25),
        ));
        let lease = cua
            .acquire_task_lease("run-sweep", "conv-sweep")
            .expect("lease");
        runtime.lock().cua = cua;
        assert!(runtime.expire_idle_cua_lease().is_none());
        std::thread::sleep(Duration::from_millis(60));
        let expired = runtime
            .expire_idle_cua_lease()
            .expect("idle lease should expire");
        assert_eq!(expired.run_id, "run-sweep");
        assert_eq!(expired.conversation_id, "conv-sweep");
        assert!(expired.seq > lease.seq);
        assert!(runtime.expire_idle_cua_lease().is_none());
        assert!(runtime.lock().cua.lease().is_none());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn conversation_create_and_list_work_through_runtime() {
        let root = temp_root("conversations");
        let paths = RuntimePaths::new(&root.join("resources"), &root.join("local"));
        let runtime = PiRuntime::from_paths(paths, None);
        let created = runtime.create_conversation().expect("create");
        assert_eq!(created.title, "New chat");
        assert_eq!(runtime.list_conversations().expect("list").len(), 1);
        assert_eq!(
            runtime.get_conversation(&created.id).expect("get").id,
            created.id
        );
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn provider_save_validates_and_returns_view() {
        let root = temp_root("provider-save");
        let resources = root.join("resources");
        stage_resources(&resources);
        let paths = RuntimePaths::new(&resources, &root.join("local"));
        let runtime = PiRuntime::from_paths(paths, None);
        let config = ProviderConfig {
            name: "Example".to_string(),
            base_url: "https://api.example.com/v1".to_string(),
            api: "openai-completions".to_string(),
            model: "model-1".to_string(),
            context_window: 32_000,
            max_tokens: 4_096,
            reasoning: true,
            thinking_levels: provider::THINKING_LEVELS
                .iter()
                .map(|level| level.to_string())
                .collect(),
            thinking_level: "off".to_string(),
            thinking_format: None,
            models: Vec::new(),
        };
        let view = runtime.save_provider(config, None).expect("save");
        assert_eq!(view.model, "model-1");
        assert!(!view.has_api_key);
        assert!(runtime.status().provider_configured);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn startup_removes_stale_run_directories() {
        let root = temp_root("stale-runs");
        let resources = root.join("resources");
        stage_resources(&resources);
        let local = root.join("local");
        let stale = local
            .join("Droid")
            .join("agent")
            .join("pi")
            .join("runs")
            .join("stale-run");
        fs::create_dir_all(&stale).expect("stale");
        fs::write(stale.join("models.json"), b"{}").expect("file");
        let paths = RuntimePaths::new(&resources, &local);
        let runtime = PiRuntime::from_paths(paths, None);
        assert_eq!(runtime.status().state, "ready");
        assert!(!stale.exists());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn corrupt_runtime_data_degrades_status() {
        let root = temp_root("degraded");
        let resources = root.join("resources");
        stage_resources(&resources);
        let local = root.join("local");
        let data = local.join("Droid").join("data");
        fs::create_dir_all(&data).expect("data");
        fs::write(data.join("conversations.json"), b"not-json").expect("corrupt");
        // A .bad directory makes the backup fail, leaving the store read-only.
        fs::create_dir_all(data.join("conversations.bad")).expect("bad dir");
        let paths = RuntimePaths::new(&resources, &local);
        let runtime = PiRuntime::from_paths(paths, None);
        let status = runtime.status();
        assert_eq!(status.state, "degraded");
        assert!(status.message.contains("read-only"));
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn early_failure_finalization_persists_error_instead_of_streaming() {
        let root = temp_root("early-finalize");
        let paths = RuntimePaths::new(&root.join("resources"), &root.join("local"));
        let runtime = PiRuntime::from_paths(paths, None);
        let conversation = runtime.create_conversation().expect("create");
        let (user_message, assistant_message) = {
            let mut inner = runtime.lock();
            let timestamp = store::now_iso();
            let user = ChatMessage {
                id: "user-1".to_string(),
                conversation_id: conversation.id.clone(),
                role: "user".to_string(),
                text: "hello".to_string(),
                created_at: timestamp.clone(),
                status: "complete".to_string(),
                attachments: None,
                error: None,
            };
            let assistant = ChatMessage {
                id: "assistant-1".to_string(),
                conversation_id: conversation.id.clone(),
                role: "assistant".to_string(),
                text: String::new(),
                created_at: timestamp,
                status: "streaming".to_string(),
                attachments: None,
                error: None,
            };
            inner
                .store
                .append_messages(&conversation.id, &[user.clone(), assistant.clone()])
                .expect("append");
            (user, assistant)
        };
        assert_eq!(user_message.status, "complete");
        runtime.finalize_early_error(
            "run-early",
            &conversation.id,
            &assistant_message.id,
            "Could not start the Pi runtime adapter.",
        );
        let loaded = runtime.get_conversation(&conversation.id).expect("get");
        let assistant = loaded
            .messages
            .iter()
            .find(|message| message.id == assistant_message.id)
            .expect("assistant");
        assert_eq!(assistant.status, "error");
        assert_eq!(
            assistant.error.as_deref(),
            Some("Could not start the Pi runtime adapter.")
        );
        let path = runtime.lock().paths.conversations_file.clone();
        let reloaded = Store::load(path);
        let persisted = reloaded
            .get(&conversation.id)
            .expect("reloaded")
            .messages
            .into_iter()
            .find(|message| message.id == assistant_message.id)
            .expect("persisted assistant");
        assert_eq!(persisted.status, "error");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn shutdown_waits_for_run_finalization_and_removes_run_dir() {
        let _guard = crate::process_tree::ASSIGN_TEST_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let root = temp_root("shutdown-wait");
        let paths = RuntimePaths::new(&root.join("resources"), &root.join("local"));
        let runtime = PiRuntime::from_paths(paths, None);
        let run_dir = runtime.lock().paths.runs_dir.join("run-shutdown");
        fs::create_dir_all(&run_dir).expect("run dir");
        let tree = ProcessTree::create().expect("job");
        let mut child = Command::new("cmd")
            .args(["/C", "ping -n 30 127.0.0.1"])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn");
        tree.assign(&child).expect("assign");
        let stdin = child.stdin.take().expect("stdin");
        let cancelled = Arc::new(AtomicBool::new(false));
        let control = Arc::new((Mutex::new(false), Condvar::new()));
        runtime.lock().active = Some(ActiveRun {
            run_id: "run-shutdown".to_string(),
            conversation_id: "conv-shutdown".to_string(),
            child,
            stdin,
            tree,
            cancelled,
            control: control.clone(),
            run_dir: run_dir.clone(),
            _broker: None,
        });
        let cleanup_dir = run_dir.clone();
        let cleanup_control = control.clone();
        let cleaner = thread::spawn(move || {
            thread::sleep(Duration::from_millis(150));
            let _ = fs::remove_dir_all(&cleanup_dir);
            let (lock, cvar) = &*cleanup_control;
            let mut done = lock.lock().expect("done lock");
            *done = true;
            cvar.notify_all();
        });
        let started = Instant::now();
        runtime.shutdown_all();
        assert!(started.elapsed() >= Duration::from_millis(100));
        cleaner.join().expect("join");
        assert!(runtime.lock().active.is_none());
        assert!(!run_dir.exists());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn diagnostic_tail_is_capped_at_300_characters() {
        let capped = cap_chars(&"z".repeat(500), STDERR_LAST_MAX_CHARS);
        assert_eq!(capped.chars().count(), 300);
        assert_eq!(capped, "z".repeat(300));
        assert_eq!(
            cap_chars("short diagnostic", STDERR_LAST_MAX_CHARS),
            "short diagnostic"
        );
    }

    #[cfg(target_os = "windows")]
    mod host_integration {
        use super::*;
        use crate::process_tree::{wait_for_process_exit, ASSIGN_TEST_LOCK};
        use serde_json::{json, Value};
        use std::io::{BufRead, Write};
        use std::sync::mpsc::{self, RecvTimeoutError};

        struct TestEnvGuard {
            key: &'static str,
        }

        impl TestEnvGuard {
            fn set(key: &'static str, value: &str) -> Self {
                std::env::set_var(key, value);
                Self { key }
            }
        }

        impl Drop for TestEnvGuard {
            fn drop(&mut self) {
                std::env::remove_var(self.key);
            }
        }

        fn node_executable() -> PathBuf {
            if let Some(explicit) = std::env::var_os("NODE_EXE") {
                let path = PathBuf::from(explicit);
                if path.is_file() {
                    return path;
                }
            }
            if let Some(paths) = std::env::var_os("PATH") {
                for directory in std::env::split_paths(&paths) {
                    let candidate = directory.join("node.exe");
                    if candidate.is_file() {
                        return candidate;
                    }
                }
            }
            panic!("node.exe was not found on PATH for host integration tests");
        }

        fn repo_root() -> PathBuf {
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .expect("repo root")
                .to_path_buf()
        }

        fn mock_pi_path() -> PathBuf {
            repo_root()
                .join("pi-runtime")
                .join("adapter")
                .join("tests")
                .join("mock-pi.js")
        }

        fn integration_paths(root: &Path, node_exe: &Path, pi_cli: &Path) -> RuntimePaths {
            let droid = root.join("local").join("Droid");
            let agent_root = droid.join("agent");
            let pi_root = agent_root.join("pi");
            RuntimePaths {
                node_exe: node_exe.to_path_buf(),
                pi_cli: pi_cli.to_path_buf(),
                adapter_js: repo_root()
                    .join("pi-runtime")
                    .join("adapter")
                    .join("adapter.js"),
                provider_js: repo_root()
                    .join("pi-runtime")
                    .join("adapter")
                    .join("provider.js"),
                session_dir: pi_root.join("sessions"),
                runs_dir: pi_root.join("runs"),
                workspace_root: droid.join("workspaces"),
                conversations_file: droid.join("data").join("conversations.json"),
                sessions_file: pi_root.join("sessions.json"),
                provider_config: droid.join("providers").join("provider.json"),
                provider_secret: droid.join("secrets").join("provider.bin"),
                system_brief: agent_root.join("droid").join("system.md"),
                uploads_root: droid.join("data").join("uploads"),
                settings_file: droid.join("data").join("settings.json"),
                broker_extension: repo_root()
                    .join("pi-runtime")
                    .join("adapter")
                    .join("droid-broker.ts"),
                cua_driver: root.join("cua-driver").join("cua-driver.exe"),
            }
        }

        fn runtime_with_mock(root: &Path) -> PiRuntime {
            let paths = integration_paths(root, &node_executable(), &mock_pi_path());
            let runtime = PiRuntime::from_paths(paths, None);
            assert_eq!(runtime.status().state, "ready");
            let config = ProviderConfig {
                name: "Integration Test".to_string(),
                base_url: "https://api.example.com/v1".to_string(),
                api: "openai-completions".to_string(),
                model: "mock-model".to_string(),
                context_window: 8_192,
                max_tokens: 1_024,
                reasoning: true,
                thinking_levels: provider::THINKING_LEVELS
                    .iter()
                    .map(|level| level.to_string())
                    .collect(),
                thinking_level: "off".to_string(),
                thinking_format: None,
                models: Vec::new(),
            };
            runtime.save_provider(config, None).expect("save provider");
            assert!(runtime.status().provider_configured);
            runtime
        }

        fn wait_for_file(path: &Path, timeout: Duration) -> bool {
            wait_until(timeout, || path.is_file())
        }

        fn wait_until(timeout: Duration, mut predicate: impl FnMut() -> bool) -> bool {
            let deadline = Instant::now() + timeout;
            loop {
                if predicate() {
                    return true;
                }
                if Instant::now() >= deadline {
                    return false;
                }
                thread::sleep(Duration::from_millis(20));
            }
        }

        fn read_pid(path: &Path) -> u32 {
            fs::read_to_string(path)
                .expect("pid file")
                .trim()
                .parse::<u32>()
                .expect("pid value")
        }

        fn wait_for_assistant<F>(
            runtime: &PiRuntime,
            conversation_id: &str,
            assistant_id: &str,
            timeout: Duration,
            predicate: F,
        ) -> ChatMessage
        where
            F: Fn(&ChatMessage) -> bool,
        {
            let deadline = Instant::now() + timeout;
            let mut last = None;
            loop {
                if let Ok(conversation) = runtime.get_conversation(conversation_id) {
                    if let Some(message) = conversation
                        .messages
                        .into_iter()
                        .find(|message| message.id == assistant_id)
                    {
                        if predicate(&message) {
                            return message;
                        }
                        last = Some(message);
                    }
                }
                if Instant::now() >= deadline {
                    panic!("timed out waiting for assistant message; last={last:?}");
                }
                thread::sleep(Duration::from_millis(20));
            }
        }

        fn contains_file_named(directory: &Path, name: &str) -> bool {
            let Ok(entries) = fs::read_dir(directory) else {
                return false;
            };
            for entry in entries.filter_map(Result::ok) {
                let path = entry.path();
                if path.is_dir() {
                    if contains_file_named(&path, name) {
                        return true;
                    }
                } else if path.file_name().and_then(|value| value.to_str()) == Some(name) {
                    return true;
                }
            }
            false
        }

        fn send_slow_turn(runtime: &PiRuntime, conversation_id: &str) -> SendMessageResponse {
            runtime
                .send_message(SendMessageInput {
                    conversation_id: conversation_id.to_string(),
                    text: "slow response".to_string(),
                    attachments: Vec::new(),
                })
                .expect("send slow turn")
        }

        #[test]
        fn handshake_keeps_adapter_pi_and_descendant_in_same_job() {
            let _guard = ASSIGN_TEST_LOCK
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let root = temp_root("handshake-job");
            let agent_dir = root.join("agent");
            fs::create_dir_all(&agent_dir).expect("agent dir");
            let workspace = root.join("workspace");
            fs::create_dir_all(&workspace).expect("workspace");
            let tree = ProcessTree::create().expect("job");
            let mut command = Command::new(node_executable());
            command
                .arg(
                    repo_root()
                        .join("pi-runtime")
                        .join("adapter")
                        .join("adapter.js"),
                )
                .arg("--pi-cli")
                .arg(mock_pi_path())
                .arg("--model")
                .arg("mock-model")
                .arg("--thinking")
                .arg("off")
                .arg("--session-id")
                .arg("droid-job-handshake")
                .current_dir(&workspace)
                .env("PI_CODING_AGENT_DIR", &agent_dir)
                .env("MOCK_PI_SPAWN_CHILD", "1")
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            let mut child = command.spawn().expect("spawn adapter");
            tree.assign(&child).expect("assign adapter");
            let stdout = child.stdout.take().expect("stdout");
            let (sender, receiver) = mpsc::channel::<String>();
            let reader = thread::spawn(move || {
                let reader = BufReader::new(stdout);
                for line in reader.lines().map_while(Result::ok) {
                    if sender.send(line).is_err() {
                        break;
                    }
                }
            });

            let mut saw_ready = false;
            let deadline = Instant::now() + Duration::from_secs(20);
            while Instant::now() < deadline {
                match receiver.recv_timeout(Duration::from_millis(100)) {
                    Ok(line) => {
                        if let Ok(event) = serde_json::from_str::<Value>(&line) {
                            if event.get("type").and_then(Value::as_str) == Some("ready") {
                                saw_ready = true;
                                break;
                            }
                        }
                    }
                    Err(RecvTimeoutError::Timeout) => {}
                    Err(RecvTimeoutError::Disconnected) => break,
                }
            }
            assert!(
                saw_ready,
                "adapter must emit ready before receiving a prompt"
            );
            assert!(
                !agent_dir.join("pi.pid").exists(),
                "Pi must not spawn before the host start/prompt handshake"
            );
            assert!(tree.contains(&child).expect("adapter membership"));
            assert!(!contains_file_named(&agent_dir, "pi.pid"));

            {
                let stdin = child.stdin.as_mut().expect("adapter stdin");
                let prompt = json!({"type": "prompt", "message": "slow response"});
                writeln!(stdin, "{prompt}").expect("write start/prompt");
                stdin.flush().expect("flush start/prompt");
            }
            assert!(
                wait_for_file(&agent_dir.join("pi.pid"), Duration::from_secs(20)),
                "Pi must spawn after the startup handshake"
            );
            assert!(
                wait_for_file(&agent_dir.join("pi-child.pid"), Duration::from_secs(20)),
                "Pi descendant must spawn"
            );
            let pi_pid = read_pid(&agent_dir.join("pi.pid"));
            let child_pid = read_pid(&agent_dir.join("pi-child.pid"));
            let adapter_pid = child.id();

            let mut saw_partial = false;
            let deadline = Instant::now() + Duration::from_secs(20);
            while Instant::now() < deadline {
                match receiver.recv_timeout(Duration::from_millis(100)) {
                    Ok(line) => {
                        if let Ok(event) = serde_json::from_str::<Value>(&line) {
                            if event.get("type").and_then(Value::as_str) == Some("assistant_text") {
                                saw_partial = true;
                                break;
                            }
                        }
                    }
                    Err(RecvTimeoutError::Timeout) => {}
                    Err(RecvTimeoutError::Disconnected) => break,
                }
            }
            assert!(saw_partial, "actual adapter should stream Pi text");
            assert!(tree.contains_pid(adapter_pid).expect("adapter membership"));
            assert!(tree.contains_pid(pi_pid).expect("Pi membership"));
            assert!(tree.contains_pid(child_pid).expect("descendant membership"));

            tree.terminate();
            let status = child.wait().expect("wait adapter");
            assert!(!status.success());
            assert!(wait_for_process_exit(adapter_pid, Duration::from_secs(10)));
            assert!(wait_for_process_exit(pi_pid, Duration::from_secs(10)));
            assert!(wait_for_process_exit(child_pid, Duration::from_secs(10)));
            let _ = reader.join();
            let _ = fs::remove_dir_all(root);
        }

        #[test]
        fn job_assignment_failure_prevents_pi_start() {
            let _guard = ASSIGN_TEST_LOCK
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let root = temp_root("assign-fail");
            let runtime = runtime_with_mock(&root);
            let conversation = runtime.create_conversation().expect("create conversation");
            crate::process_tree::fail_next_assign();
            let result = runtime.send_message(SendMessageInput {
                conversation_id: conversation.id.clone(),
                text: "hello".to_string(),
                attachments: Vec::new(),
            });
            let error = result.expect_err("assignment failure must reject send");
            assert!(error.contains("simulated Job Object assignment failure"));
            let conversation = runtime
                .get_conversation(&conversation.id)
                .expect("conversation");
            let assistant = conversation.messages.last().expect("assistant placeholder");
            assert_eq!(assistant.role, "assistant");
            assert_eq!(assistant.status, "error");
            assert!(assistant
                .error
                .as_deref()
                .unwrap_or("")
                .contains("simulated Job Object assignment failure"));
            let (active, runs, workspace_root) = {
                let inner = runtime.lock();
                (
                    inner.active.is_none(),
                    fs::read_dir(&inner.paths.runs_dir)
                        .expect("runs dir")
                        .count(),
                    inner.paths.workspace_root.clone(),
                )
            };
            assert!(active);
            assert_eq!(runs, 0, "failed assignment must remove the run directory");
            assert!(!contains_file_named(&workspace_root, "pi.pid"));
            assert!(!contains_file_named(&root, "pi.pid"));
            assert!(!contains_file_named(&root, "pi-child.pid"));
            let _ = fs::remove_dir_all(root);
        }

        #[test]
        fn cancellation_terminates_adapter_pi_and_descendant() {
            let _guard = ASSIGN_TEST_LOCK
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let _env = TestEnvGuard::set("MOCK_PI_SPAWN_CHILD", "1");
            let root = temp_root("cancel-tree");
            let runtime = runtime_with_mock(&root);
            let conversation = runtime.create_conversation().expect("create conversation");
            let response = send_slow_turn(&runtime, &conversation.id);
            let run_dir = {
                let inner = runtime.lock();
                inner.active.as_ref().expect("active run").run_dir.clone()
            };
            assert!(wait_for_file(
                &run_dir.join("pi.pid"),
                Duration::from_secs(20)
            ));
            assert!(wait_for_file(
                &run_dir.join("pi-child.pid"),
                Duration::from_secs(20)
            ));
            let pi_pid = read_pid(&run_dir.join("pi.pid"));
            let descendant_pid = read_pid(&run_dir.join("pi-child.pid"));
            let _ = wait_for_assistant(
                &runtime,
                &conversation.id,
                &response.assistant_message_id,
                Duration::from_secs(20),
                |message| message.text.contains("Partial"),
            );
            let adapter_pid = {
                let inner = runtime.lock();
                let active = inner.active.as_ref().expect("active run");
                assert!(active.tree.contains_pid(pi_pid).expect("Pi membership"));
                assert!(active
                    .tree
                    .contains_pid(descendant_pid)
                    .expect("descendant membership"));
                active.child.id()
            };
            runtime.cancel_run(&conversation.id).expect("cancel run");
            assert!(wait_for_process_exit(adapter_pid, Duration::from_secs(10)));
            assert!(wait_for_process_exit(pi_pid, Duration::from_secs(10)));
            assert!(wait_for_process_exit(
                descendant_pid,
                Duration::from_secs(10)
            ));
            assert!(runtime.lock().active.is_none());
            assert!(!run_dir.exists());
            let message = runtime
                .get_conversation(&conversation.id)
                .expect("conversation")
                .messages
                .into_iter()
                .find(|message| message.id == response.assistant_message_id)
                .expect("assistant message");
            assert_eq!(message.status, "stopped");
            assert!(!contains_file_named(&root, "pi.pid"));
            let _ = fs::remove_dir_all(root);
        }

        #[test]
        fn take_control_cancels_active_run_and_blocks_sends_until_resume() {
            let _guard = ASSIGN_TEST_LOCK
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let _env = TestEnvGuard::set("MOCK_PI_SPAWN_CHILD", "1");
            let root = temp_root("take-control");
            let runtime = runtime_with_mock(&root);
            let conversation = runtime.create_conversation().expect("create conversation");
            let response = send_slow_turn(&runtime, &conversation.id);
            let run_dir = {
                let inner = runtime.lock();
                inner.active.as_ref().expect("active run").run_dir.clone()
            };
            assert!(wait_for_file(
                &run_dir.join("pi.pid"),
                Duration::from_secs(20)
            ));
            let _ = wait_for_assistant(
                &runtime,
                &conversation.id,
                &response.assistant_message_id,
                Duration::from_secs(20),
                |message| message.text.contains("Partial"),
            );

            let took = runtime.cua_take_control();
            assert_eq!(took.get("suspended").and_then(Value::as_bool), Some(true));
            assert_eq!(took.get("cancelled").and_then(Value::as_bool), Some(true));
            assert_eq!(
                took.get("cancelConfirmed").and_then(Value::as_bool),
                Some(true)
            );
            assert_eq!(
                took.get("cancelledRunId").and_then(Value::as_str),
                Some(response.run_id.as_str())
            );
            assert_eq!(
                took.get("cancelledConversationId").and_then(Value::as_str),
                Some(conversation.id.as_str())
            );
            assert_eq!(took.get("deniedApprovals").and_then(Value::as_u64), Some(0));
            assert!(took.get("seq").and_then(Value::as_u64).unwrap_or(0) > 0);
            assert!(runtime.lock().active.is_none());
            assert!(!run_dir.exists());
            let message = runtime
                .get_conversation(&conversation.id)
                .expect("conversation")
                .messages
                .into_iter()
                .find(|message| message.id == response.assistant_message_id)
                .expect("assistant message");
            assert_eq!(message.status, "stopped");

            let blocked = runtime
                .send_message(SendMessageInput {
                    conversation_id: conversation.id.clone(),
                    text: "hello while suspended".to_string(),
                    attachments: Vec::new(),
                })
                .expect_err("suspended control must block sends");
            assert!(blocked.contains("taken by the user"));
            assert_eq!(
                runtime
                    .cua_status()
                    .get("suspended")
                    .and_then(Value::as_bool),
                Some(true)
            );

            let resumed = runtime.cua_resume();
            assert_eq!(
                resumed.get("suspended").and_then(Value::as_bool),
                Some(false)
            );
            let took_seq = took.get("seq").and_then(Value::as_u64).unwrap_or(0);
            let resumed_seq = resumed.get("seq").and_then(Value::as_u64).unwrap_or(0);
            assert!(resumed_seq > took_seq);
            assert_eq!(
                runtime
                    .cua_status()
                    .get("suspended")
                    .and_then(Value::as_bool),
                Some(false)
            );
            let _ = fs::remove_dir_all(root);
        }

        #[test]
        fn shutdown_terminates_adapter_pi_and_descendant() {
            let _guard = ASSIGN_TEST_LOCK
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let _env = TestEnvGuard::set("MOCK_PI_SPAWN_CHILD", "1");
            let root = temp_root("shutdown-tree");
            let runtime = runtime_with_mock(&root);
            let conversation = runtime.create_conversation().expect("create conversation");
            let response = send_slow_turn(&runtime, &conversation.id);
            let run_dir = {
                let inner = runtime.lock();
                inner.active.as_ref().expect("active run").run_dir.clone()
            };
            assert!(wait_for_file(
                &run_dir.join("pi.pid"),
                Duration::from_secs(20)
            ));
            assert!(wait_for_file(
                &run_dir.join("pi-child.pid"),
                Duration::from_secs(20)
            ));
            let pi_pid = read_pid(&run_dir.join("pi.pid"));
            let descendant_pid = read_pid(&run_dir.join("pi-child.pid"));
            let _ = wait_for_assistant(
                &runtime,
                &conversation.id,
                &response.assistant_message_id,
                Duration::from_secs(20),
                |message| message.text.contains("Partial"),
            );
            let adapter_pid = {
                let inner = runtime.lock();
                let active = inner.active.as_ref().expect("active run");
                assert!(active.tree.contains_pid(pi_pid).expect("Pi membership"));
                assert!(active
                    .tree
                    .contains_pid(descendant_pid)
                    .expect("descendant membership"));
                active.child.id()
            };
            runtime.shutdown_all();
            assert!(wait_for_process_exit(adapter_pid, Duration::from_secs(10)));
            assert!(wait_for_process_exit(pi_pid, Duration::from_secs(10)));
            assert!(wait_for_process_exit(
                descendant_pid,
                Duration::from_secs(10)
            ));
            assert!(runtime.lock().active.is_none());
            assert!(!run_dir.exists());
            let message = runtime
                .get_conversation(&conversation.id)
                .expect("conversation")
                .messages
                .into_iter()
                .find(|message| message.id == response.assistant_message_id)
                .expect("assistant message");
            assert_eq!(message.status, "stopped");
            assert!(!contains_file_named(&root, "pi.pid"));
            let _ = fs::remove_dir_all(root);
        }

        #[test]
        fn host_streams_turn_through_actual_adapter() {
            let _guard = ASSIGN_TEST_LOCK
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let root = temp_root("host-stream");
            let runtime = runtime_with_mock(&root);
            let conversation = runtime.create_conversation().expect("create conversation");
            let response = runtime
                .send_message(SendMessageInput {
                    conversation_id: conversation.id.clone(),
                    text: "hello tool".to_string(),
                    attachments: Vec::new(),
                })
                .expect("send turn");
            let message = wait_for_assistant(
                &runtime,
                &conversation.id,
                &response.assistant_message_id,
                Duration::from_secs(20),
                |message| message.status != "streaming",
            );
            assert_eq!(message.status, "complete");
            assert!(message.text.contains("Hello from Pi."));
            assert!(runtime.lock().active.is_none());
            let stored = runtime
                .get_conversation(&conversation.id)
                .expect("conversation");
            assert_eq!(stored.title, "Hello tool");
            let assistant = stored
                .messages
                .into_iter()
                .find(|message| message.id == response.assistant_message_id)
                .expect("assistant message");
            assert_eq!(assistant.status, "complete");
            assert!(runtime.lock().paths.sessions_file.is_file());
            let _ = fs::remove_dir_all(root);
        }
    }
}
