//! Host-owned CUA driver bridge.
//!
//! The Rust host is the sole owner of desktop control: it locates an installed
//! `cua-driver` executable, launches its stdio MCP server inside a Job Object,
//! performs the MCP handshake once, and keeps that session alive across tool
//! calls. An exclusive mutex and suspend flag implement the Take Control
//! boundary; Pi never receives the driver path or pipe.
//!
//! The driver process is reused between calls so driver-side state (including
//! any agent cursor/overlay owned by the driver) survives for the whole task.
//! If the process exits or stops answering, the session is torn down and the
//! next call starts a fresh one.

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::process_tree::ProcessTree;

// The individual background/window-scoped surface documented in
// `docs/audit/cua_integration.md` §12 (capability ceiling). Batch/script tools
// (`run_steps`, `run_script`), focus/z-order changes (`bring_to_front`),
// process termination (`kill_app`), app launching (broker-owned separately),
// display-scope capture/input (`get_desktop_state`), clipboard access and
// configuration/extension mutation are intentionally omitted so every call is
// one inspectable action. `droid_launch_app` in `broker.rs` is the only launch
// path and requires approval.
const ALLOWED_ACTIONS: [&str; 21] = [
    "list_apps",
    "list_windows",
    "start_session",
    "end_session",
    "get_window_state",
    "verify_state",
    "click",
    "double_click",
    "right_click",
    "scroll",
    "type_text",
    "press_key",
    "hotkey",
    "set_value",
    "move_cursor",
    "zoom",
    "get_screen_size",
    "get_cursor_position",
    "check_permissions",
    "health_report",
    "get_guide",
];

const INIT_TIMEOUT: Duration = Duration::from_secs(20);
const CALL_TIMEOUT: Duration = Duration::from_secs(90);
/// Default lease deadline for the exclusive desktop-control lease. A lease is
/// renewed by the runtime heartbeat only while the owning Pi run is verified
/// alive, not cancelled, and still owns the lease; a missing/crashed/cancelled
/// run releases it immediately. `expire_idle_lease` remains a defensive TTL
/// backstop for callers without runtime ownership information.
const DEFAULT_LEASE_IDLE_TTL: Duration = Duration::from_secs(90);

fn unix_now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis().min(u128::from(u64::MAX)) as u64)
        .unwrap_or(0)
}

/// The task currently owning desktop control. The lease is exclusive: a
/// different run/conversation cannot drive the desktop until the owner
/// finishes, is cancelled, expires idle, or the user presses Take Control.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ControlLeaseInfo {
    pub run_id: String,
    pub conversation_id: String,
    pub actions: u64,
    pub lease_id: u64,
    pub created_at_ms: u64,
    pub last_activity_ms: u64,
    pub last_heartbeat_ms: u64,
    pub expires_at_ms: u64,
}

/// Details needed to emit a `control-state` release after lease expiry/cleanup.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LeaseExpiry {
    pub run_id: String,
    pub conversation_id: String,
    pub seq: u64,
}

/// Result of asking for the task lease. `seq` orders `control-state` events so
/// the frontend can discard late/duplicate notifications.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LeaseOutcome {
    pub newly_acquired: bool,
    pub seq: u64,
}

/// One MCP call failure with structured metadata. `code` is a stable token,
/// `stage` names where the failure happened (`validate`, `start`, `handshake`,
/// `dispatch`, `response`), and `fatal` marks transport failures that
/// invalidate the persistent session (write error, timeout, driver exit).
/// Driver-level tool errors leave the session usable.
#[derive(Debug, Clone, PartialEq, Eq)]
struct CuaCallError {
    code: &'static str,
    stage: &'static str,
    message: String,
    fatal: bool,
}

impl CuaCallError {
    fn driver(stage: &'static str, code: &'static str, message: String) -> Self {
        Self {
            code,
            stage,
            message,
            fatal: false,
        }
    }

    fn fatal(stage: &'static str, code: &'static str, message: String) -> Self {
        Self {
            code,
            stage,
            message,
            fatal: true,
        }
    }

    fn render(&self, action: Option<&str>) -> String {
        match action {
            Some(action) => format!(
                "CUA error [{}] during {} (action={}): {}",
                self.code, self.stage, action, self.message
            ),
            None => format!(
                "CUA error [{}] during {}: {}",
                self.code, self.stage, self.message
            ),
        }
    }
}

/// Failure from `wait_for_response`: separates read timeouts from a driver
/// that exited mid-call so callers can classify and count them.
struct WaitFailure {
    code: &'static str,
    message: String,
}

/// A live `cua-driver mcp --legacy-mcp` child process with its stdio reader
/// threads and Job Object. Closing the session terminates the whole tree.
struct CuaSession {
    child: Child,
    writer: Option<ChildStdin>,
    receiver: mpsc::Receiver<String>,
    stderr_tail: Arc<Mutex<String>>,
    threads: Vec<thread::JoinHandle<()>>,
    tree: Arc<ProcessTree>,
    next_id: u64,
    closed: bool,
}

impl CuaSession {
    fn start(command: Command) -> Result<Self, CuaCallError> {
        Self::start_with_timeout(command, INIT_TIMEOUT)
    }

    /// Start the driver and complete the MCP handshake within
    /// `handshake_timeout` (readiness budget, separate from the per-call
    /// response timeout).
    fn start_with_timeout(
        mut command: Command,
        handshake_timeout: Duration,
    ) -> Result<Self, CuaCallError> {
        let tree = match ProcessTree::create() {
            Ok(tree) => Arc::new(tree),
            Err(error) => return Err(CuaCallError::fatal("start", "process_tree", error)),
        };
        let mut child = match command.spawn() {
            Ok(child) => child,
            Err(error) => {
                return Err(CuaCallError::fatal(
                    "start",
                    "spawn",
                    format!("Could not start the CUA driver: {error}."),
                ))
            }
        };
        if let Err(error) = tree.assign(&child) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(CuaCallError::fatal("start", "job_assign", error));
        }
        let Some(stdin) = child.stdin.take() else {
            return Err(CuaCallError::fatal(
                "start",
                "stdio",
                "Could not open CUA driver stdin.".to_string(),
            ));
        };
        let Some(stdout) = child.stdout.take() else {
            return Err(CuaCallError::fatal(
                "start",
                "stdio",
                "Could not open CUA driver stdout.".to_string(),
            ));
        };
        let stderr = child.stderr.take();
        let (sender, receiver) = mpsc::channel::<String>();
        let reader = thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines().map_while(Result::ok) {
                if sender.send(line).is_err() {
                    break;
                }
            }
        });
        let stderr_tail = Arc::new(Mutex::new(String::new()));
        let mut threads = vec![reader];
        if let Some(stderr) = stderr {
            let tail = stderr_tail.clone();
            threads.push(thread::spawn(move || {
                let reader = BufReader::new(stderr);
                for line in reader.lines().map_while(Result::ok) {
                    if let Ok(mut last) = tail.lock() {
                        *last = line.chars().take(300).collect();
                    }
                }
            }));
        }
        let mut session = Self {
            child,
            writer: Some(stdin),
            receiver,
            stderr_tail,
            threads,
            tree,
            next_id: 1,
            closed: false,
        };
        session.handshake(handshake_timeout)?;
        Ok(session)
    }

    fn handshake(&mut self, timeout: Duration) -> Result<(), CuaCallError> {
        let initialize = json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-06-18",
                "capabilities": {},
                "clientInfo": { "name": "droid-windows", "version": "0.1.0" }
            }
        });
        let write_result = match self.writer.as_mut() {
            Some(writer) => write_line(writer, &initialize),
            None => Err("The CUA driver session is closed.".to_string()),
        };
        if let Err(error) = write_result {
            return Err(CuaCallError::fatal(
                "handshake",
                "dispatch",
                self.decorate(error),
            ));
        }
        let response = match wait_for_response(&self.receiver, 1, timeout) {
            Ok(response) => response,
            Err(error) => {
                return Err(CuaCallError::fatal(
                    "handshake",
                    error.code,
                    self.decorate(error.message),
                ))
            }
        };
        if let Some(error) = response.get("error") {
            let message = error
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("CUA driver rejected the MCP handshake.");
            return Err(CuaCallError::fatal(
                "handshake",
                "rejected",
                self.decorate(format!("CUA driver handshake failed: {message}")),
            ));
        }
        let notify_result = match self.writer.as_mut() {
            Some(writer) => write_line(
                writer,
                &json!({"jsonrpc": "2.0", "method": "notifications/initialized"}),
            ),
            None => Err("The CUA driver session is closed.".to_string()),
        };
        if let Err(error) = notify_result {
            return Err(CuaCallError::fatal(
                "handshake",
                "dispatch",
                self.decorate(error),
            ));
        }
        self.next_id = 2;
        Ok(())
    }

    fn decorate(&self, message: String) -> String {
        let tail = self
            .stderr_tail
            .lock()
            .ok()
            .map(|value| value.clone())
            .unwrap_or_default();
        if tail.is_empty() {
            message
        } else {
            format!("{message} ({tail})")
        }
    }

    fn alive(&mut self) -> bool {
        !self.closed && matches!(self.child.try_wait(), Ok(None))
    }

    fn call(
        &mut self,
        action: &str,
        args: &Value,
        timeout: Duration,
    ) -> Result<Value, CuaCallError> {
        if self.closed {
            return Err(CuaCallError::fatal(
                "dispatch",
                "session_closed",
                "The CUA driver session is closed.".to_string(),
            ));
        }
        let id = self.next_id;
        self.next_id += 1;
        let call = json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": "tools/call",
            "params": { "name": action, "arguments": args }
        });
        let write_result = match self.writer.as_mut() {
            Some(writer) => write_line(writer, &call),
            None => Err("The CUA driver session is closed.".to_string()),
        };
        if let Err(error) = write_result {
            let failure = CuaCallError::fatal("dispatch", "write", self.decorate(error));
            self.close();
            return Err(failure);
        }
        let response = match wait_for_response(&self.receiver, id, timeout) {
            Ok(response) => response,
            Err(error) => {
                let failure =
                    CuaCallError::fatal("response", error.code, self.decorate(error.message));
                self.close();
                return Err(failure);
            }
        };
        interpret_response(response)
    }

    fn close(&mut self) {
        if self.closed {
            return;
        }
        self.closed = true;
        self.tree.terminate();
        self.writer.take();
        let _ = self.child.kill();
        let _ = self.child.wait();
        for handle in self.threads.drain(..) {
            let _ = handle.join();
        }
    }
}

impl Drop for CuaSession {
    fn drop(&mut self) {
        self.close();
    }
}

pub struct CuaController {
    driver: Option<PathBuf>,
    suspended: Arc<AtomicBool>,
    active_tree: Mutex<Option<Arc<ProcessTree>>>,
    session: Mutex<Option<CuaSession>>,
    lease: Mutex<Option<ControlLeaseInfo>>,
    lease_ttl: Duration,
    control_seq: AtomicU64,
    call_lock: Mutex<()>,
    sessions_started: AtomicU64,
    session_restarts: AtomicU64,
    calls_total: AtomicU64,
    timeouts_total: AtomicU64,
    last_call: Mutex<Option<Value>>,
    last_error: Mutex<Option<Value>>,
}

impl CuaController {
    pub fn new(resource_candidate: PathBuf) -> Self {
        Self::with_lease_ttl(resource_candidate, DEFAULT_LEASE_IDLE_TTL)
    }

    pub fn with_lease_ttl(resource_candidate: PathBuf, lease_ttl: Duration) -> Self {
        let lease_ttl = if lease_ttl.is_zero() {
            DEFAULT_LEASE_IDLE_TTL
        } else {
            lease_ttl
        };
        Self {
            driver: find_driver(&resource_candidate),
            suspended: Arc::new(AtomicBool::new(false)),
            active_tree: Mutex::new(None),
            session: Mutex::new(None),
            lease: Mutex::new(None),
            lease_ttl,
            control_seq: AtomicU64::new(0),
            call_lock: Mutex::new(()),
            sessions_started: AtomicU64::new(0),
            session_restarts: AtomicU64::new(0),
            calls_total: AtomicU64::new(0),
            timeouts_total: AtomicU64::new(0),
            last_call: Mutex::new(None),
            last_error: Mutex::new(None),
        }
    }

    fn next_control_seq(&self) -> u64 {
        self.control_seq.fetch_add(1, Ordering::SeqCst) + 1
    }

    fn current_control_seq(&self) -> u64 {
        self.control_seq.load(Ordering::SeqCst)
    }

    /// Returns the current lease owner, if any.
    pub fn lease(&self) -> Option<ControlLeaseInfo> {
        self.lease
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    /// Release an idle lease whose TTL has elapsed and tear down the
    /// task-scoped driver session. Returns the owner information and ordering
    /// sequence so callers can emit a `control-state` `active:false` event.
    pub fn expire_idle_lease(&self) -> Option<LeaseExpiry> {
        // Never expire while a desktop action is in flight: a long action is
        // bounded by CALL_TIMEOUT and must not be torn down by a status read.
        let Ok(_call_guard) = self.call_lock.try_lock() else {
            return None;
        };
        let now = unix_now_ms();
        let expired = {
            let mut guard = self
                .lease
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if guard
                .as_ref()
                .map(|lease| lease.expires_at_ms <= now)
                .unwrap_or(false)
            {
                guard.take()
            } else {
                None
            }
        }?;
        let seq = self.next_control_seq();
        self.shutdown();
        Some(LeaseExpiry {
            run_id: expired.run_id,
            conversation_id: expired.conversation_id,
            seq,
        })
    }

    /// Acquire (or renew) the exclusive task-scoped desktop-control lease.
    /// Re-acquiring from the same run/conversation is idempotent and reports
    /// `newly_acquired = false` so the caller only announces the task once.
    /// A lease whose idle TTL elapsed is discarded before deciding ownership.
    pub fn acquire_task_lease(
        &self,
        run_id: &str,
        conversation_id: &str,
    ) -> Result<LeaseOutcome, String> {
        if run_id.trim().is_empty() || conversation_id.trim().is_empty() {
            return Err("Desktop control requires an active task.".to_string());
        }
        if self.suspended() {
            return Err(
                "Desktop control is suspended by Take Control. Wait for the user to return control."
                    .to_string(),
            );
        }
        let now = unix_now_ms();
        let ttl_ms = self.lease_ttl.as_millis().max(1).min(u128::from(u64::MAX)) as u64;
        let mut guard = self
            .lease
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let expired_idle = guard
            .as_ref()
            .map(|lease| lease.expires_at_ms <= now)
            .unwrap_or(false);
        if expired_idle {
            // Never tear down a session with an in-flight action; that action
            // owns the call lock and is bounded by CALL_TIMEOUT.
            if let Ok(_call_guard) = self.call_lock.try_lock() {
                guard.take();
                // Keep the ordering monotonic across the expired lease and the
                // new grant while the session is torn down under the lock guard.
                let _ = self.next_control_seq();
                self.shutdown();
            }
        }
        if let Some(lease) = guard.as_mut() {
            if lease.run_id == run_id && lease.conversation_id == conversation_id {
                lease.actions += 1;
                lease.last_activity_ms = now;
                lease.last_heartbeat_ms = now;
                lease.expires_at_ms = now.saturating_add(ttl_ms);
                return Ok(LeaseOutcome {
                    newly_acquired: false,
                    seq: lease.lease_id,
                });
            }
            return Err(format!(
                "Desktop control is busy: task {} is already using desktop control. Wait for it to finish or press Take Control.",
                lease.run_id
            ));
        }
        let seq = self.next_control_seq();
        *guard = Some(ControlLeaseInfo {
            run_id: run_id.to_string(),
            conversation_id: conversation_id.to_string(),
            actions: 1,
            lease_id: seq,
            created_at_ms: now,
            last_activity_ms: now,
            last_heartbeat_ms: now,
            expires_at_ms: now.saturating_add(ttl_ms),
        });
        Ok(LeaseOutcome {
            newly_acquired: true,
            seq,
        })
    }

    /// Renew an existing lease from the runtime heartbeat without counting a
    /// desktop action or rotating the lease id. Returns `true` only when the
    /// exact run/conversation still owns the lease and control is not
    /// suspended by Take Control.
    pub fn renew_task_lease(&self, run_id: &str, conversation_id: &str) -> bool {
        if self.suspended() {
            return false;
        }
        let now = unix_now_ms();
        let ttl_ms = self.lease_ttl.as_millis().max(1).min(u128::from(u64::MAX)) as u64;
        let mut guard = self
            .lease
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let Some(lease) = guard.as_mut() else {
            return false;
        };
        if lease.run_id != run_id || lease.conversation_id != conversation_id {
            return false;
        }
        lease.last_heartbeat_ms = now;
        lease.expires_at_ms = now.saturating_add(ttl_ms);
        true
    }

    /// Release the lease when `run_id` owns it; tears down the persistent driver
    /// session so task-scoped driver state (cursor/overlay) does not outlive
    /// the task. Returns the ordering sequence for the `control-state` event.
    pub fn release_task_lease(&self, run_id: &str) -> Option<u64> {
        let seq = {
            let mut guard = self
                .lease
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let owned = guard
                .as_ref()
                .map(|lease| lease.run_id == run_id)
                .unwrap_or(false);
            if !owned {
                return None;
            }
            guard.take();
            self.next_control_seq()
        };
        self.shutdown();
        Some(seq)
    }

    pub fn available(&self) -> bool {
        self.driver.is_some()
    }

    pub fn driver_path(&self) -> Option<String> {
        self.driver.as_ref().map(|p| p.display().to_string())
    }

    pub fn suspended(&self) -> bool {
        self.suspended.load(Ordering::SeqCst)
    }

    pub fn take_control(&self) -> u64 {
        self.suspended.store(true, Ordering::SeqCst);
        let seq = {
            let mut guard = self
                .lease
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            guard.take();
            self.next_control_seq()
        };
        self.shutdown();
        seq
    }

    pub fn resume(&self) -> u64 {
        self.suspended.store(false, Ordering::SeqCst);
        self.next_control_seq()
    }

    fn session_active(&self) -> bool {
        self.session
            .lock()
            .map(|slot| slot.is_some())
            .unwrap_or(false)
    }

    pub fn status(&self) -> Value {
        let _ = self.expire_idle_lease();
        let now = unix_now_ms();
        let lease = self.lease().map(|lease| {
            json!({
                "runId": lease.run_id,
                "conversationId": lease.conversation_id,
                "actions": lease.actions,
                "leaseId": lease.lease_id,
                "createdAtMs": lease.created_at_ms,
                "lastActivityAtMs": lease.last_activity_ms,
                "lastHeartbeatAtMs": lease.last_heartbeat_ms,
                "expiresAtMs": lease.expires_at_ms,
                "expiresInMs": lease.expires_at_ms.saturating_sub(now),
            })
        });
        let last_call = self
            .last_call
            .lock()
            .ok()
            .and_then(|slot| slot.clone())
            .unwrap_or(Value::Null);
        let last_error = self
            .last_error
            .lock()
            .ok()
            .and_then(|slot| slot.clone())
            .unwrap_or(Value::Null);
        json!({
            "available": self.available(),
            "suspended": self.suspended(),
            "version": self.driver.as_ref().and_then(|path| driver_version(path)),
            "sessionActive": self.session_active(),
            "sessionsStarted": self.sessions_started.load(Ordering::SeqCst),
            "restarts": self.session_restarts.load(Ordering::SeqCst),
            "calls": self.calls_total.load(Ordering::SeqCst),
            "timeouts": self.timeouts_total.load(Ordering::SeqCst),
            "lastCall": last_call,
            "lastError": last_error,
            "controlSeq": self.current_control_seq(),
            "leaseTtlMs": self.lease_ttl.as_millis().min(u128::from(u64::MAX)) as u64,
            "lease": lease,
        })
    }

    fn record_last_call(&self, action: &str, ok: bool, elapsed_ms: u64) {
        if let Ok(mut slot) = self.last_call.lock() {
            *slot = Some(json!({
                "action": action,
                "ok": ok,
                "elapsedMs": elapsed_ms,
            }));
        }
    }

    fn record_error(&self, error: &CuaCallError, action: &str) {
        if let Ok(mut slot) = self.last_error.lock() {
            *slot = Some(json!({
                "code": error.code,
                "stage": error.stage,
                "action": action,
                "fatal": error.fatal,
                "message": crate::logging::redact(&error.message),
            }));
        }
    }

    fn clear_active_tree(&self, tree: &Arc<ProcessTree>) {
        if let Ok(mut active) = self.active_tree.lock() {
            if active
                .as_ref()
                .map(|current| Arc::ptr_eq(current, tree))
                .unwrap_or(false)
            {
                active.take();
            }
        }
    }

    fn discard_session(&self, mut session: CuaSession) {
        session.close();
        self.clear_active_tree(&session.tree);
    }

    fn store_session(&self, session: CuaSession) {
        let tree = session.tree.clone();
        if let Ok(mut active) = self.active_tree.lock() {
            *active = Some(tree);
        }
        if let Ok(mut slot) = self.session.lock() {
            *slot = Some(session);
        }
    }

    fn take_session(&self) -> Option<CuaSession> {
        self.session
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .take()
    }

    fn start_session(&self, driver: &Path) -> Result<CuaSession, CuaCallError> {
        let had_previous = self.sessions_started.load(Ordering::SeqCst) > 0;
        let mut command = driver_command(driver);
        hide_console(&mut command);
        let session = CuaSession::start(command)?;
        self.sessions_started.fetch_add(1, Ordering::SeqCst);
        if had_previous {
            self.session_restarts.fetch_add(1, Ordering::SeqCst);
        }
        if let Ok(mut active) = self.active_tree.lock() {
            *active = Some(session.tree.clone());
        }
        Ok(session)
    }

    pub fn call_tool(&self, action: &str, args: &Value) -> Result<Value, String> {
        let started = std::time::Instant::now();
        match self.call_tool_inner(action, args) {
            Ok(value) => {
                self.record_last_call(action, true, started.elapsed().as_millis() as u64);
                Ok(value)
            }
            Err(error) => {
                if error.code == "timeout" {
                    self.timeouts_total.fetch_add(1, Ordering::SeqCst);
                }
                self.record_error(&error, action);
                self.record_last_call(action, false, started.elapsed().as_millis() as u64);
                Err(error.render(Some(action)))
            }
        }
    }

    fn call_tool_inner(&self, action: &str, args: &Value) -> Result<Value, CuaCallError> {
        if !ALLOWED_ACTIONS.contains(&action) {
            return Err(CuaCallError::driver(
                "validate",
                "unsupported_action",
                format!("Unsupported desktop-control action: {action}"),
            ));
        }
        if self.suspended.load(Ordering::SeqCst) {
            return Err(CuaCallError::driver(
                "validate",
                "suspended",
                "Desktop control is suspended because the user pressed Take Control. Wait for the user to return control."
                    .to_string(),
            ));
        }
        let Some(driver) = self.driver.clone() else {
            return Err(CuaCallError::driver(
                "validate",
                "driver_unavailable",
                "CUA driver is not available. Install trycua/cua cua-driver or bundle it in Droid resources."
                    .to_string(),
            ));
        };
        let _call_guard = self
            .call_lock
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if self.suspended.load(Ordering::SeqCst) {
            return Err(CuaCallError::driver(
                "validate",
                "suspended",
                "Desktop control is suspended by Take Control.".to_string(),
            ));
        }
        self.calls_total.fetch_add(1, Ordering::SeqCst);

        let mut session = match self.take_session() {
            Some(mut existing) => {
                if existing.alive() {
                    existing
                } else {
                    // The driver exited or was terminated between calls;
                    // recover by starting a fresh owned session.
                    self.discard_session(existing);
                    self.start_session(&driver)?
                }
            }
            None => self.start_session(&driver)?,
        };

        match session.call(action, args, CALL_TIMEOUT) {
            Ok(value) => {
                if self.suspended.load(Ordering::SeqCst) || !session.alive() {
                    self.discard_session(session);
                } else {
                    self.store_session(session);
                }
                Ok(value)
            }
            Err(error) if error.fatal => {
                self.discard_session(session);
                Err(error)
            }
            Err(error) => {
                if self.suspended.load(Ordering::SeqCst) || !session.alive() {
                    self.discard_session(session);
                } else {
                    self.store_session(session);
                }
                Err(error)
            }
        }
    }

    /// Tear down any live session (used by tests and shutdown paths).
    pub fn shutdown(&self) {
        if let Ok(mut active) = self.active_tree.lock() {
            if let Some(tree) = active.take() {
                tree.terminate();
            }
        }
        if let Ok(mut slot) = self.session.lock() {
            if let Some(mut session) = slot.take() {
                session.close();
            }
        }
    }
}

impl Drop for CuaController {
    fn drop(&mut self) {
        self.shutdown();
    }
}

fn driver_command(driver: &Path) -> Command {
    let mut command = Command::new(driver);
    command
        .arg("mcp")
        // Bare `mcp` serves the packed `apps`/`computer`/`browser` surface.
        // `--legacy-mcp` advertises the individual tools listed in
        // `ALLOWED_ACTIONS` so a single call can be inspected and gated.
        .arg("--legacy-mcp")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("CUA_TELEMETRY", "0")
        .env("DO_NOT_TRACK", "1");
    command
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

fn driver_version(path: &Path) -> Option<String> {
    let output = Command::new(path).arg("--version").output().ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if text.is_empty() {
        None
    } else {
        Some(text.lines().next().unwrap_or(&text).to_string())
    }
}

fn find_driver(resource_candidate: &Path) -> Option<PathBuf> {
    for key in ["DROID_CUA_DRIVER", "CUA_DRIVER_PATH"] {
        if let Some(value) = std::env::var_os(key) {
            let path = PathBuf::from(value);
            if path.is_file() {
                return Some(path);
            }
        }
    }
    if resource_candidate.is_file() {
        return Some(resource_candidate.to_path_buf());
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let installed = PathBuf::from(local)
            .join("Programs")
            .join("Cua")
            .join("cua-driver")
            .join("bin")
            .join("cua-driver.exe");
        if installed.is_file() {
            return Some(installed);
        }
    }
    if let Some(paths) = std::env::var_os("PATH") {
        for directory in std::env::split_paths(&paths) {
            let candidate = directory.join("cua-driver.exe");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

fn interpret_response(response: Value) -> Result<Value, CuaCallError> {
    if let Some(error) = response.get("error") {
        let message = error
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("CUA driver returned an error.");
        return Err(CuaCallError::driver(
            "response",
            "driver_error",
            message.to_string(),
        ));
    }
    let result = response.get("result").cloned().unwrap_or(Value::Null);
    if result
        .get("isError")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        let message = result
            .get("content")
            .and_then(Value::as_array)
            .and_then(|items| {
                items.iter().find_map(|item| {
                    if item.get("type").and_then(Value::as_str) == Some("text") {
                        item.get("text").and_then(Value::as_str)
                    } else {
                        None
                    }
                })
            })
            .unwrap_or("CUA driver reported an error.");
        return Err(CuaCallError::driver(
            "response",
            "driver_error",
            message.to_string(),
        ));
    }
    Ok(result)
}

fn write_line(writer: &mut ChildStdin, value: &Value) -> Result<(), String> {
    writeln!(writer, "{value}").map_err(|_| "Could not write to the CUA driver.".to_string())?;
    writer
        .flush()
        .map_err(|_| "Could not flush the CUA driver request.".to_string())
}

fn wait_for_response(
    receiver: &mpsc::Receiver<String>,
    id: u64,
    timeout: Duration,
) -> Result<Value, WaitFailure> {
    let deadline = std::time::Instant::now() + timeout;
    loop {
        let remaining = deadline.saturating_duration_since(std::time::Instant::now());
        if remaining.is_zero() {
            return Err(WaitFailure {
                code: "timeout",
                message: format!(
                    "Timed out waiting for the CUA driver after {}s.",
                    timeout.as_secs()
                ),
            });
        }
        match receiver.recv_timeout(remaining.min(Duration::from_millis(200))) {
            Ok(line) => {
                let Ok(value) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                if value.get("id").and_then(Value::as_u64) == Some(id) {
                    return Ok(value);
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                return Err(WaitFailure {
                    code: "disconnected",
                    message: "The CUA driver exited before responding.".to_string(),
                });
            }
        }
    }
}

pub fn content_blocks(value: &Value) -> Vec<Value> {
    let mut blocks = Vec::new();
    if let Some(items) = value.get("content").and_then(Value::as_array) {
        for item in items {
            match item.get("type").and_then(Value::as_str) {
                Some("text") => {
                    if let Some(text) = item.get("text").and_then(Value::as_str) {
                        blocks.push(json!({"type": "text", "text": text}));
                    }
                }
                Some("image") => {
                    if let (Some(data), Some(mime)) = (
                        item.get("data").and_then(Value::as_str),
                        item.get("mimeType").and_then(Value::as_str),
                    ) {
                        blocks.push(json!({"type": "image", "data": data, "mimeType": mime}));
                    }
                }
                _ => {}
            }
        }
    }
    if blocks.is_empty() {
        let text = serde_json::to_string(value).unwrap_or_else(|_| "{}".to_string());
        blocks.push(json!({"type": "text", "text": text}));
    }
    blocks
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn driver_command_uses_legacy_individual_tool_surface() {
        let command = driver_command(Path::new("cua-driver.exe"));
        let args: Vec<String> = command
            .get_args()
            .map(|arg| arg.to_string_lossy().to_string())
            .collect();
        assert_eq!(args, vec!["mcp".to_string(), "--legacy-mcp".to_string()]);
    }

    #[test]
    fn allowlist_excludes_batch_foreground_display_and_clipboard_actions() {
        for forbidden in [
            "run_steps",
            "run_script",
            "bring_to_front",
            "kill_app",
            "launch_app",
            "get_desktop_state",
            "clipboard_read",
            "clipboard_write",
            "set_config",
            "install_extension",
            "parse_visual_regions",
            "set_window_frame",
            "invoke_menu",
        ] {
            assert!(
                !ALLOWED_ACTIONS.contains(&forbidden),
                "{forbidden} must not be allowlisted"
            );
        }
        for allowed in [
            "list_windows",
            "get_window_state",
            "click",
            "type_text",
            "hotkey",
            "move_cursor",
            "zoom",
            "verify_state",
            "health_report",
        ] {
            assert!(
                ALLOWED_ACTIONS.contains(&allowed),
                "{allowed} should be allowed"
            );
        }
    }

    #[test]
    fn call_tool_rejects_disallowed_and_honors_take_control() {
        let controller = CuaController::new(PathBuf::from("missing-cua-driver.exe"));
        let unsupported = controller
            .call_tool("run_steps", &json!({}))
            .expect_err("batch actions must be rejected");
        assert!(unsupported.contains("Unsupported desktop-control action"));
        assert!(unsupported.contains("[unsupported_action]"));
        assert!(unsupported.contains("during validate"));
        assert!(unsupported.contains("action=run_steps"));
        let rejected = controller.status();
        assert_eq!(rejected["lastError"]["code"], "unsupported_action");
        assert_eq!(rejected["lastError"]["stage"], "validate");
        assert_eq!(rejected["lastError"]["action"], "run_steps");
        assert_eq!(rejected["lastError"]["fatal"], json!(false));
        assert_eq!(rejected["lastCall"]["action"], "run_steps");
        assert_eq!(rejected["lastCall"]["ok"], json!(false));
        controller.take_control();
        assert!(controller.suspended());
        let suspended = controller
            .call_tool("click", &json!({}))
            .expect_err("take control must block calls");
        assert!(suspended.contains("suspended"));
        controller.resume();
        assert!(!controller.suspended());
        let unavailable = controller
            .call_tool("click", &json!({}))
            .expect_err("missing driver must be reported");
        assert!(unavailable.contains("not available"));
        assert!(unavailable.contains("[driver_unavailable]"));
        assert!(unavailable.contains("action=click"));
        let status = controller.status();
        assert_eq!(status["sessionActive"], false);
        assert_eq!(status["suspended"], false);
        assert_eq!(status["lastError"]["code"], "driver_unavailable");
        assert_eq!(status["lastError"]["stage"], "validate");
        assert_eq!(status["timeouts"], json!(0));
        assert_eq!(status["lastCall"]["action"], "click");
        assert_eq!(status["lastCall"]["ok"], json!(false));
        assert!(status["lastCall"]["elapsedMs"].as_u64().is_some());
    }

    #[test]
    fn task_lease_is_exclusive_and_released_with_monotonic_sequence() {
        let controller = CuaController::new(PathBuf::from("missing-cua-driver.exe"));
        let first = controller
            .acquire_task_lease("run-a", "conv-a")
            .expect("lease");
        assert!(first.newly_acquired);
        let repeated = controller
            .acquire_task_lease("run-a", "conv-a")
            .expect("renew");
        assert!(!repeated.newly_acquired);
        assert_eq!(repeated.seq, first.seq);
        assert_eq!(controller.status()["lease"]["actions"], json!(2));
        let busy = controller
            .acquire_task_lease("run-b", "conv-b")
            .expect_err("exclusive");
        assert!(busy.contains("busy"));
        assert!(controller.acquire_task_lease("run-a", "conv-b").is_err());
        assert!(controller.release_task_lease("run-b").is_none());
        let released = controller.release_task_lease("run-a").expect("released");
        assert!(released > first.seq);
        assert!(controller.lease().is_none());
        assert_eq!(controller.status()["sessionActive"], false);
        assert!(controller.status()["lastError"].is_null());
        let second = controller
            .acquire_task_lease("run-b", "conv-b")
            .expect("lease after release");
        assert!(second.newly_acquired);
        assert!(second.seq > released);
        assert!(controller.release_task_lease("run-b").is_some());
        assert!(controller
            .acquire_task_lease("", "conv")
            .expect_err("empty run")
            .contains("active task"));
    }

    #[test]
    fn idle_lease_expires_releases_owner_and_rotates_sequence() {
        let controller = CuaController::with_lease_ttl(
            PathBuf::from("missing-cua-driver.exe"),
            Duration::from_millis(30),
        );
        let first = controller
            .acquire_task_lease("run-a", "conv-a")
            .expect("lease");
        assert!(first.newly_acquired);
        let info = controller.lease().expect("lease info");
        assert_eq!(info.lease_id, first.seq);
        assert_eq!(info.actions, 1);
        assert!(info.expires_at_ms > info.last_activity_ms);
        assert!(controller.status()["lease"]["leaseId"].as_u64().is_some());
        assert!(controller.status()["lease"]["expiresInMs"]
            .as_u64()
            .is_some());

        std::thread::sleep(Duration::from_millis(70));
        let expired = controller.expire_idle_lease().expect("expired");
        assert_eq!(expired.run_id, "run-a");
        assert_eq!(expired.conversation_id, "conv-a");
        assert!(expired.seq > first.seq);
        assert!(controller.lease().is_none());
        assert!(controller.status()["lease"].is_null());

        let next = controller
            .acquire_task_lease("run-b", "conv-b")
            .expect("lease after expiry");
        assert!(next.newly_acquired);
        assert!(next.seq > expired.seq);
    }

    #[test]
    fn lease_renewal_refreshes_idle_deadline_without_changing_lease_id() {
        let controller = CuaController::with_lease_ttl(
            PathBuf::from("missing-cua-driver.exe"),
            Duration::from_millis(300),
        );
        let first = controller
            .acquire_task_lease("run-a", "conv-a")
            .expect("lease");
        let before = controller.lease().expect("lease info");
        std::thread::sleep(Duration::from_millis(50));
        let renewed = controller
            .acquire_task_lease("run-a", "conv-a")
            .expect("renew");
        assert!(!renewed.newly_acquired);
        assert_eq!(renewed.seq, first.seq);
        let after = controller.lease().expect("renewed info");
        assert_eq!(after.lease_id, before.lease_id);
        assert_eq!(after.actions, 2);
        assert!(after.last_activity_ms >= before.last_activity_ms);
        assert!(after.expires_at_ms > before.expires_at_ms);
        // Still within the renewed window even though the original deadline
        // would have elapsed by now.
        std::thread::sleep(Duration::from_millis(120));
        assert!(controller.expire_idle_lease().is_none());
        std::thread::sleep(Duration::from_millis(260));
        assert!(controller.expire_idle_lease().is_some());
        assert!(controller.lease().is_none());
    }

    #[test]
    fn runtime_heartbeat_renews_lease_without_counting_actions_and_survives_many_ttls() {
        // A 40ms lease is the same state machine as the 90s production window:
        // heartbeat renewals should keep one lease alive across an inter-action
        // gap several times longer than the nominal TTL.
        let controller = CuaController::with_lease_ttl(
            PathBuf::from("missing-cua-driver.exe"),
            Duration::from_millis(40),
        );
        let first = controller
            .acquire_task_lease("run-heartbeat", "conv-heartbeat")
            .expect("lease");
        let initial = controller.lease().expect("initial lease");
        let mut previous_heartbeat = initial.last_heartbeat_ms;
        let mut previous_expiry = initial.expires_at_ms;
        for _ in 0..8 {
            std::thread::sleep(Duration::from_millis(15));
            assert!(controller.renew_task_lease("run-heartbeat", "conv-heartbeat"));
            let current = controller.lease().expect("still leased");
            assert_eq!(current.lease_id, first.seq);
            assert_eq!(current.actions, 1, "heartbeats are not desktop actions");
            assert_eq!(current.last_activity_ms, initial.last_activity_ms);
            assert!(current.last_heartbeat_ms >= previous_heartbeat);
            assert!(current.expires_at_ms >= previous_expiry);
            previous_heartbeat = current.last_heartbeat_ms;
            previous_expiry = current.expires_at_ms;
        }
        // More than three nominal TTLs have elapsed without a new action and
        // without releasing the lease.
        assert!(controller.expire_idle_lease().is_none());
        assert!(controller.lease().is_some());

        // Wrong run/conversation heartbeats cannot renew or hijack the lease.
        assert!(!controller.renew_task_lease("run-other", "conv-heartbeat"));
        assert!(!controller.renew_task_lease("run-heartbeat", "conv-other"));
        assert!(!controller.renew_task_lease("", ""));
        assert_eq!(
            controller.lease().expect("still owned").run_id,
            "run-heartbeat"
        );

        // An action still counts and refreshes the activity timestamp.
        let acted = controller
            .acquire_task_lease("run-heartbeat", "conv-heartbeat")
            .expect("action");
        assert!(!acted.newly_acquired);
        assert_eq!(controller.lease().expect("acted").actions, 2);

        // Take Control revokes immediately and blocks heartbeat renewal.
        controller.take_control();
        assert!(controller.lease().is_none());
        assert!(!controller.renew_task_lease("run-heartbeat", "conv-heartbeat"));
    }

    #[test]
    fn failed_action_does_not_release_the_task_lease_prematurely() {
        let controller = CuaController::new(PathBuf::from("missing-cua-driver.exe"));
        let lease = controller
            .acquire_task_lease("run-fail", "conv-fail")
            .expect("lease");
        let error = controller
            .call_tool("click", &json!({}))
            .expect_err("driver unavailable");
        assert!(error.contains("driver_unavailable"));
        let held = controller.lease().expect("task-scoped lease stays held");
        assert_eq!(held.lease_id, lease.seq);
        assert_eq!(
            controller.status()["lastError"]["code"],
            "driver_unavailable"
        );
        let released = controller.release_task_lease("run-fail").expect("released");
        assert!(released > lease.seq);
        assert!(controller.lease().is_none());
    }

    #[test]
    fn take_control_revokes_lease_and_resume_starts_new_sequence() {
        let controller = CuaController::new(PathBuf::from("missing-cua-driver.exe"));
        let lease = controller
            .acquire_task_lease("run-a", "conv-a")
            .expect("lease");
        let took = controller.take_control();
        assert!(took > lease.seq);
        assert!(controller.lease().is_none());
        assert_eq!(controller.status()["sessionActive"], false);
        let blocked = controller
            .acquire_task_lease("run-a", "conv-a")
            .expect_err("suspended");
        assert!(blocked.contains("suspended"));
        let resumed = controller.resume();
        assert!(resumed > took);
        let next = controller
            .acquire_task_lease("run-a", "conv-a")
            .expect("after resume");
        assert!(next.newly_acquired);
        assert!(next.seq > resumed);
    }

    fn fake_server_script() -> String {
        r#"
const readline = require("readline");
const rl = readline.createInterface({ input: process.stdin });
let calls = 0;
rl.on("line", (line) => {
  let request;
  try { request = JSON.parse(line); } catch { return; }
  if (!request || request.id === undefined) return;
  if (request.method === "initialize") {
    process.stdout.write(JSON.stringify({
      jsonrpc: "2.0",
      id: request.id,
      result: { protocolVersion: "2025-06-18", serverInfo: { name: "fake-cua" } }
    }) + "\n");
    return;
  }
  if (request.method === "tools/call") {
    const name = request.params && request.params.name;
    if (name === "crash") {
      process.exit(3);
      return;
    }
    if (name === "get_window_state") {
      process.stdout.write(JSON.stringify({
        jsonrpc: "2.0",
        id: request.id,
        result: {
          content: [
            { type: "text", text: "window state" },
            { type: "image", data: "AQID", mimeType: "image/png" }
          ]
        }
      }) + "\n");
      return;
    }
    if (name === "ping") {
      calls += 1;
      process.stdout.write(JSON.stringify({
        jsonrpc: "2.0",
        id: request.id,
        result: { content: [{ type: "text", text: JSON.stringify({ pid: process.pid, calls }) }] }
      }) + "\n");
      return;
    }
    process.stdout.write(JSON.stringify({
      jsonrpc: "2.0",
      id: request.id,
      result: {
        isError: true,
        content: [{ type: "text", text: "background_occluded" }]
      }
    }) + "\n");
  }
});
"#
        .to_string()
    }

    fn fake_command(script: &Path) -> Command {
        let mut command = Command::new("node");
        command
            .arg(script)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        command
    }

    fn fake_script_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "droid-cua-fake-{label}-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        std::fs::create_dir_all(&dir).expect("temp dir");
        std::fs::write(dir.join("fake-mcp.js"), fake_server_script()).expect("write fake server");
        dir
    }

    #[test]
    fn mcp_bridge_handshakes_with_legacy_surface_and_returns_content() {
        // A fake stdio MCP server written to a temp script; skipped only if
        // Node is not available in the test environment.
        let script_dir = fake_script_dir("content");
        let script = script_dir.join("fake-mcp.js");
        let Ok(mut session) = CuaSession::start(fake_command(&script)) else {
            let _ = std::fs::remove_dir_all(&script_dir);
            return;
        };
        let result = session
            .call(
                "get_window_state",
                &json!({"pid": 1, "window_id": 2}),
                CALL_TIMEOUT,
            )
            .expect("mcp result");
        let blocks = content_blocks(&result);
        assert_eq!(blocks[0]["text"], "window state");
        assert_eq!(blocks[1]["type"], "image");
        assert_eq!(blocks[1]["mimeType"], "image/png");
        // A driver-level isError is reported but leaves the session reusable.
        let error = session
            .call("click", &json!({}), CALL_TIMEOUT)
            .expect_err("isError maps to error");
        assert!(!error.fatal);
        assert_eq!(error.code, "driver_error");
        assert_eq!(error.stage, "response");
        assert!(error.message.contains("background_occluded"));
        assert!(error
            .render(Some("click"))
            .contains("CUA error [driver_error] during response (action=click)"));
        assert!(session.alive());
        let after_error = session
            .call("get_window_state", &json!({}), CALL_TIMEOUT)
            .expect("session survives driver-level errors");
        assert_eq!(content_blocks(&after_error)[0]["text"], "window state");
        session.close();
        let _ = std::fs::remove_dir_all(&script_dir);
    }

    #[test]
    fn persistent_session_reuses_one_process_across_calls() {
        let script_dir = fake_script_dir("persist");
        let script = script_dir.join("fake-mcp.js");
        let Ok(mut session) = CuaSession::start(fake_command(&script)) else {
            let _ = std::fs::remove_dir_all(&script_dir);
            return;
        };
        let first = session
            .call("ping", &json!({}), CALL_TIMEOUT)
            .expect("first call");
        let second = session
            .call("ping", &json!({}), CALL_TIMEOUT)
            .expect("second call");
        let first_payload: Value = serde_json::from_str(
            content_blocks(&first)[0]["text"]
                .as_str()
                .expect("text payload"),
        )
        .expect("json payload");
        let second_payload: Value = serde_json::from_str(
            content_blocks(&second)[0]["text"]
                .as_str()
                .expect("text payload"),
        )
        .expect("json payload");
        assert_eq!(first_payload["pid"], second_payload["pid"]);
        assert_eq!(first_payload["calls"], 1);
        assert_eq!(second_payload["calls"], 2);
        session.close();
        let _ = std::fs::remove_dir_all(&script_dir);
    }

    #[test]
    fn crashed_session_reports_fatal_error_and_recovers_with_new_process() {
        let script_dir = fake_script_dir("crash");
        let script = script_dir.join("fake-mcp.js");
        let Ok(mut first) = CuaSession::start(fake_command(&script)) else {
            let _ = std::fs::remove_dir_all(&script_dir);
            return;
        };
        let before = first
            .call("ping", &json!({}), CALL_TIMEOUT)
            .expect("first call");
        let before_payload: Value = serde_json::from_str(
            content_blocks(&before)[0]["text"]
                .as_str()
                .expect("text payload"),
        )
        .expect("json payload");
        let crash = first
            .call("crash", &json!({}), CALL_TIMEOUT)
            .expect_err("crash must fail");
        assert!(crash.fatal);
        assert!(crash.message.contains("exited") || crash.message.contains("Could not"));
        assert!(!first.alive());
        drop(first);

        // Recovery: a fresh session performs a new handshake and answers with a
        // different process id and a reset call counter.
        let mut second = CuaSession::start(fake_command(&script)).expect("restart session");
        let after = second
            .call("ping", &json!({}), CALL_TIMEOUT)
            .expect("call after recovery");
        let after_payload: Value = serde_json::from_str(
            content_blocks(&after)[0]["text"]
                .as_str()
                .expect("text payload"),
        )
        .expect("json payload");
        assert_ne!(before_payload["pid"], after_payload["pid"]);
        assert_eq!(after_payload["calls"], 1);
        second.close();
        let _ = std::fs::remove_dir_all(&script_dir);
    }

    #[test]
    fn call_timeout_is_reported_and_invalidates_the_session() {
        let script_dir = fake_script_dir("timeout");
        let slow_script = script_dir.join("slow-mcp.js");
        std::fs::write(
            &slow_script,
            r#"
const readline = require("readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  let request;
  try { request = JSON.parse(line); } catch { return; }
  if (!request || request.id === undefined) return;
  if (request.method === "initialize") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: {} }) + "\n");
  }
  // tools/call intentionally never answers
});
"#,
        )
        .expect("write slow server");
        let Ok(mut session) = CuaSession::start(fake_command(&slow_script)) else {
            let _ = std::fs::remove_dir_all(&script_dir);
            return;
        };
        let started = Instant::now();
        let error = session
            .call("click", &json!({}), Duration::from_millis(300))
            .expect_err("slow call must time out");
        assert!(error.fatal);
        assert_eq!(error.code, "timeout");
        assert_eq!(error.stage, "response");
        assert!(error
            .message
            .contains("Timed out waiting for the CUA driver"));
        assert!(started.elapsed() >= Duration::from_millis(250));
        let _ = std::fs::remove_dir_all(&script_dir);
    }

    #[test]
    fn closing_session_terminates_driver_process() {
        let script_dir = fake_script_dir("close");
        let script = script_dir.join("fake-mcp.js");
        let Ok(mut session) = CuaSession::start(fake_command(&script)) else {
            let _ = std::fs::remove_dir_all(&script_dir);
            return;
        };
        let _ = session
            .call("ping", &json!({}), CALL_TIMEOUT)
            .expect("ping");
        assert!(session.alive());
        session.close();
        assert!(!session.alive());
        assert!(session.writer.is_none());
        let status = session.child.try_wait().expect("wait for driver exit");
        assert!(status.is_some(), "driver process must be reaped on close");
        // Closing twice is a no-op.
        session.close();
        let _ = std::fs::remove_dir_all(&script_dir);
    }

    #[test]
    fn handshake_timeout_reports_handshake_stage_and_timeout_code() {
        let script_dir = fake_script_dir("handshake-timeout");
        let silent_script = script_dir.join("silent-mcp.js");
        std::fs::write(
            &silent_script,
            r#"
const readline = require("readline");
readline.createInterface({ input: process.stdin }).on("line", () => {});
"#,
        )
        .expect("write silent server");
        let started = Instant::now();
        let error = match CuaSession::start_with_timeout(
            fake_command(&silent_script),
            Duration::from_millis(300),
        ) {
            Ok(mut session) => {
                session.close();
                panic!("silent handshake must time out");
            }
            Err(error) if error.code == "spawn" => {
                let _ = std::fs::remove_dir_all(&script_dir);
                return;
            }
            Err(error) => error,
        };
        assert!(error.fatal);
        assert_eq!(error.code, "timeout");
        assert_eq!(error.stage, "handshake");
        assert!(error
            .message
            .contains("Timed out waiting for the CUA driver"));
        let rendered = error.render(Some("list_windows"));
        assert!(rendered.contains("[timeout]"));
        assert!(rendered.contains("during handshake"));
        assert!(rendered.contains("action=list_windows"));
        assert!(started.elapsed() >= Duration::from_millis(250));
        let _ = std::fs::remove_dir_all(&script_dir);
    }

    #[test]
    fn rejected_handshake_reports_handshake_stage_and_code() {
        let script_dir = fake_script_dir("handshake-reject");
        let rejecting = script_dir.join("reject-mcp.js");
        std::fs::write(
            &rejecting,
            r#"
const readline = require("readline");
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  let request;
  try { request = JSON.parse(line); } catch { return; }
  if (request && request.method === "initialize") {
    process.stdout.write(JSON.stringify({
      jsonrpc: "2.0",
      id: request.id,
      error: { code: -32000, message: "nope" }
    }) + "\n");
  }
});
"#,
        )
        .expect("write rejecting server");
        let error = match CuaSession::start(fake_command(&rejecting)) {
            Ok(mut session) => {
                session.close();
                panic!("rejected handshake must fail");
            }
            Err(error) if error.code == "spawn" => {
                let _ = std::fs::remove_dir_all(&script_dir);
                return;
            }
            Err(error) => error,
        };
        assert!(error.fatal);
        assert_eq!(error.code, "rejected");
        assert_eq!(error.stage, "handshake");
        assert!(error.message.contains("CUA driver handshake failed: nope"));
        let _ = std::fs::remove_dir_all(&script_dir);
    }
}
