//! Host-owned tool permission broker and loopback HTTP bridge for Pi.
//!
//! The trusted Pi extension (`droid-broker.ts`) posts tool requests to a
//! per-turn loopback server authenticated by a random token. All filesystem,
//! command, app-launch and desktop-control operations execute in Rust with
//! canonical-root checks, Full Access/Ask policy, approval waits and Job Object
//! process cleanup.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::{Component, Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

use crate::atomic_file::write_atomic;
use crate::cua::{content_blocks, CuaController};
use crate::encoding::{decode_base64, encode_base64, is_text_like, safe_file_name};
use crate::logging;
use crate::process_tree::ProcessTree;
use crate::settings::AppSettings;

const MAX_REQUEST_BYTES: usize = 16 * 1024 * 1024;
const MAX_READ_BYTES: usize = 300_000;
const MAX_WRITE_BYTES: usize = 2 * 1024 * 1024;
const MAX_INLINE_TEXT_CHARS: usize = 120_000;
const MAX_OUTPUT_CHARS: usize = 100_000;
const APPROVAL_TIMEOUT: Duration = Duration::from_secs(120);
const COMMAND_TIMEOUT: Duration = Duration::from_secs(60);

static APPROVAL_COUNTER: AtomicU64 = AtomicU64::new(1);

type ApprovalSlot = Arc<(Mutex<Option<bool>>, Condvar)>;

pub struct ApprovalManager {
    pending: Mutex<HashMap<String, ApprovalSlot>>,
}

impl Default for ApprovalManager {
    fn default() -> Self {
        Self::new()
    }
}

impl ApprovalManager {
    pub fn new() -> Self {
        Self {
            pending: Mutex::new(HashMap::new()),
        }
    }

    pub fn respond(&self, id: &str, approved: bool) -> bool {
        let slot = self
            .pending
            .lock()
            .ok()
            .and_then(|map| map.get(id).cloned());
        if let Some(slot) = slot {
            let (lock, cvar) = &*slot;
            if let Ok(mut value) = lock.lock() {
                *value = Some(approved);
                cvar.notify_all();
            }
            true
        } else {
            false
        }
    }

    /// Denies every approval currently waiting on the user (Take Control).
    /// Waiters wake with `Some(false)`; their own cleanup emits
    /// `approval-settled` and removes the entry. Returns how many were denied.
    pub fn deny_all(&self) -> usize {
        let slots: Vec<ApprovalSlot> = match self.pending.lock() {
            Ok(map) => map.values().cloned().collect(),
            Err(poisoned) => poisoned.into_inner().values().cloned().collect(),
        };
        let mut denied = 0;
        for slot in slots {
            let (lock, cvar) = &*slot;
            if let Ok(mut value) = lock.lock() {
                if value.is_none() {
                    *value = Some(false);
                    denied += 1;
                }
                cvar.notify_all();
            }
        }
        denied
    }

    pub fn request(
        &self,
        app_handle: &Option<AppHandle>,
        run_id: &str,
        conversation_id: &str,
        tool: &str,
        description: &str,
        details: Value,
    ) -> bool {
        let id = format!(
            "approval-{}-{}",
            std::process::id(),
            APPROVAL_COUNTER.fetch_add(1, Ordering::Relaxed)
        );
        let slot = Arc::new((Mutex::new(None::<bool>), Condvar::new()));
        if let Ok(mut map) = self.pending.lock() {
            map.insert(id.clone(), slot.clone());
        }
        let Some(app) = app_handle else {
            if let Ok(mut map) = self.pending.lock() {
                map.remove(&id);
            }
            return false;
        };
        let payload = json!({
            "type": "approval-request",
            "id": id,
            "runId": run_id,
            "conversationId": conversation_id,
            "tool": tool,
            "description": description,
            "details": details,
        });
        if app.emit("approval-request", payload).is_err() {
            if let Ok(mut map) = self.pending.lock() {
                map.remove(&id);
            }
            return false;
        }
        let (lock, cvar) = &*slot;
        let guard = lock.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let (guard, _) = cvar
            .wait_timeout_while(guard, APPROVAL_TIMEOUT, |value| value.is_none())
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let approved = *guard == Some(true);
        drop(guard);
        if let Ok(mut map) = self.pending.lock() {
            map.remove(&id);
        }
        if !approved {
            let _ = app.emit("approval-settled", json!({"id": id, "approved": false}));
        }
        approved
    }
}

struct BrokerContext {
    workspace: PathBuf,
    settings: Arc<Mutex<AppSettings>>,
    approvals: Arc<ApprovalManager>,
    cua: Arc<CuaController>,
    app_handle: Option<AppHandle>,
    run_id: String,
    conversation_id: String,
}

pub struct BrokerHandle {
    url: String,
    token: String,
    stop: Arc<AtomicBool>,
    addr: SocketAddr,
}

impl BrokerHandle {
    pub fn url(&self) -> &str {
        &self.url
    }

    pub fn token(&self) -> &str {
        &self.token
    }
}

impl Drop for BrokerHandle {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect_timeout(&self.addr, Duration::from_millis(200));
    }
}

#[allow(clippy::too_many_arguments)]
pub fn start_broker(
    workspace: PathBuf,
    settings: Arc<Mutex<AppSettings>>,
    approvals: Arc<ApprovalManager>,
    cua: Arc<CuaController>,
    app_handle: Option<AppHandle>,
    run_id: String,
    conversation_id: String,
) -> Result<BrokerHandle, String> {
    let workspace = fs::canonicalize(&workspace)
        .map_err(|_| "Unable to resolve the chat workspace for the broker.".to_string())?;
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
        .map_err(|_| "Unable to start the Droid tool broker.".to_string())?;
    let addr = listener
        .local_addr()
        .map_err(|_| "Unable to read the Droid tool broker address.".to_string())?;
    listener
        .set_nonblocking(true)
        .map_err(|_| "Unable to configure the Droid tool broker.".to_string())?;
    let token = random_token();
    let stop = Arc::new(AtomicBool::new(false));
    let context = Arc::new(BrokerContext {
        workspace,
        settings,
        approvals,
        cua,
        app_handle,
        run_id,
        conversation_id,
    });
    let stop_thread = stop.clone();
    let thread_token = token.clone();
    thread::spawn(move || {
        while !stop_thread.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
                    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
                    handle_connection(&mut stream, &context, &thread_token);
                }
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(20));
                }
                Err(_) => break,
            }
        }
    });
    Ok(BrokerHandle {
        url: format!("http://{addr}"),
        token,
        stop,
        addr,
    })
}

fn random_token() -> String {
    #[cfg(target_os = "windows")]
    {
        #[link(name = "bcrypt")]
        extern "system" {
            fn BCryptGenRandom(
                h_algorithm: *mut std::ffi::c_void,
                pb_buffer: *mut u8,
                cb_buffer: u32,
                dw_flags: u32,
            ) -> i32;
        }
        let mut bytes = [0u8; 32];
        let ok = unsafe {
            BCryptGenRandom(
                std::ptr::null_mut(),
                bytes.as_mut_ptr(),
                bytes.len() as u32,
                0x2,
            )
        };
        if ok == 0 {
            return bytes.iter().map(|byte| format!("{byte:02x}")).collect();
        }
    }
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default();
    format!("{:x}{:x}", nanos, std::process::id())
}

fn handle_connection(stream: &mut TcpStream, context: &Arc<BrokerContext>, token: &str) {
    let mut buffer = Vec::new();
    let mut chunk = [0u8; 8192];
    let header_end;
    loop {
        match stream.read(&mut chunk) {
            Ok(0) => return,
            Ok(read) => {
                buffer.extend_from_slice(&chunk[..read]);
                if buffer.len() > MAX_REQUEST_BYTES + 8192 {
                    let _ = write_response(
                        stream,
                        &json!({"ok": false, "error": "Request too large."}),
                    );
                    return;
                }
                if let Some(index) = find_header_end(&buffer) {
                    header_end = index;
                    break;
                }
                if buffer.len() > 8192 {
                    let _ =
                        write_response(stream, &json!({"ok": false, "error": "Invalid request."}));
                    return;
                }
            }
            Err(_) => return,
        }
    }
    let header_text = String::from_utf8_lossy(&buffer[..header_end]).to_string();
    let mut lines = header_text.lines();
    let request_line = lines.next().unwrap_or("");
    if !request_line.starts_with("POST /tool ") {
        let _ = write_response(stream, &json!({"ok": false, "error": "Not found."}));
        return;
    }
    let mut content_length = 0usize;
    let mut supplied_token = String::new();
    for line in lines {
        if let Some((name, value)) = line.split_once(':') {
            let name = name.trim().to_ascii_lowercase();
            let value = value.trim();
            if name == "content-length" {
                content_length = value.parse::<usize>().unwrap_or(0);
            } else if name == "x-droid-token" {
                supplied_token = value.to_string();
            }
        }
    }
    if supplied_token != token {
        let _ = write_response(
            stream,
            &json!({"ok": false, "error": "Unauthorized broker request."}),
        );
        return;
    }
    if content_length == 0 || content_length > MAX_REQUEST_BYTES {
        let _ = write_response(
            stream,
            &json!({"ok": false, "error": "Invalid request size."}),
        );
        return;
    }
    let body_start = header_end + 4;
    while buffer.len() < body_start + content_length {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(read) => buffer.extend_from_slice(&chunk[..read]),
            Err(_) => return,
        }
    }
    if buffer.len() < body_start + content_length {
        let _ = write_response(
            stream,
            &json!({"ok": false, "error": "Incomplete request body."}),
        );
        return;
    }
    let body = &buffer[body_start..body_start + content_length];
    let request: Value = match serde_json::from_slice(body) {
        Ok(value) => value,
        Err(_) => {
            let _ = write_response(
                stream,
                &json!({"ok": false, "error": "Invalid JSON request."}),
            );
            return;
        }
    };
    let tool = request.get("tool").and_then(Value::as_str).unwrap_or("");
    let args = request.get("args").cloned().unwrap_or_else(|| json!({}));
    let response = execute_tool(context, tool, &args);
    let _ = write_response(stream, &response);
}

fn find_header_end(buffer: &[u8]) -> Option<usize> {
    buffer.windows(4).position(|window| window == b"\r\n\r\n")
}

fn write_response(stream: &mut TcpStream, value: &Value) -> std::io::Result<()> {
    let body = value.to_string();
    write!(
        stream,
        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    )?;
    stream.flush()
}

fn execute_tool(context: &BrokerContext, tool: &str, args: &Value) -> Value {
    let outcome = match tool {
        "droid_read_file" => execute_read_file(context, args),
        "droid_write_file" => execute_write_file(context, args),
        "droid_edit_file" => execute_edit_file(context, args),
        "droid_list_dir" => execute_list_dir(context, args),
        "droid_search_files" => execute_search_files(context, args),
        "droid_run_command" => execute_run_command(context, args),
        "droid_launch_app" => execute_launch_app(context, args),
        "droid_desktop_control" => execute_desktop_control(context, args),
        _ => Err(format!("Unknown Droid tool: {tool}")),
    };
    match outcome {
        Ok(content) => json!({"ok": true, "content": content}),
        Err(error) => json!({"ok": false, "error": logging::redact(&error)}),
    }
}

fn text_content(text: impl Into<String>) -> Vec<Value> {
    vec![json!({"type": "text", "text": text.into()})]
}

fn current_settings(context: &BrokerContext) -> AppSettings {
    context
        .settings
        .lock()
        .map(|settings| settings.clone())
        .unwrap_or_default()
}

fn allowed_roots(context: &BrokerContext, settings: &AppSettings) -> Vec<PathBuf> {
    let mut roots = vec![context.workspace.clone()];
    for root in &settings.workspace_roots {
        let trimmed = root.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(canonical) = fs::canonicalize(trimmed) {
            if canonical.is_dir()
                && !roots
                    .iter()
                    .any(|existing| path_key(existing) == path_key(&canonical))
            {
                roots.push(canonical);
            }
        }
    }
    roots
}

fn path_key(path: &Path) -> String {
    path.to_string_lossy()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_ascii_lowercase()
}

fn path_within(root: &Path, target: &Path) -> bool {
    let root = path_key(root);
    let target = path_key(target);
    target == root || target.starts_with(&format!("{root}\\"))
}

fn inside_roots(target: &Path, roots: &[PathBuf]) -> bool {
    roots.iter().any(|root| path_within(root, target))
}

fn resolve_path(
    raw: &str,
    workspace: &Path,
    roots: &[PathBuf],
    allow_missing: bool,
) -> Result<PathBuf, String> {
    let cleaned = raw.trim().trim_start_matches('@');
    if cleaned.is_empty() {
        return Err("A path is required.".to_string());
    }
    if cleaned.contains('\0') {
        return Err("Path contains invalid characters.".to_string());
    }
    let raw_path = Path::new(cleaned);
    if raw_path
        .components()
        .any(|component| matches!(component, Component::ParentDir))
    {
        return Err(
            "Paths containing '..' are not allowed; use a path inside an authorized root."
                .to_string(),
        );
    }
    let joined = if raw_path.is_absolute() {
        raw_path.to_path_buf()
    } else {
        workspace.join(raw_path)
    };
    if !allow_missing {
        let canonical =
            fs::canonicalize(&joined).map_err(|_| "Path does not exist.".to_string())?;
        if !inside_roots(&canonical, roots) {
            return Err("Path is outside the authorized workspace roots.".to_string());
        }
        return Ok(canonical);
    }
    if joined.exists() {
        let canonical =
            fs::canonicalize(&joined).map_err(|_| "Path could not be resolved.".to_string())?;
        if !inside_roots(&canonical, roots) {
            return Err("Path is outside the authorized workspace roots.".to_string());
        }
        return Ok(canonical);
    }
    let mut existing = joined.as_path();
    let mut tail: Vec<std::ffi::OsString> = Vec::new();
    while !existing.exists() {
        let Some(name) = existing.file_name() else {
            return Err("Path could not be resolved.".to_string());
        };
        tail.push(name.to_os_string());
        let Some(parent) = existing.parent() else {
            return Err("Path could not be resolved.".to_string());
        };
        existing = parent;
    }
    let canonical_existing =
        fs::canonicalize(existing).map_err(|_| "Path could not be resolved.".to_string())?;
    if !inside_roots(&canonical_existing, roots) {
        return Err("Path is outside the authorized workspace roots.".to_string());
    }
    let mut result = canonical_existing;
    for name in tail.into_iter().rev() {
        result.push(name);
    }
    if !inside_roots(&result, roots) {
        return Err("Path is outside the authorized workspace roots.".to_string());
    }
    Ok(result)
}

fn require_approval(
    context: &BrokerContext,
    tool: &str,
    description: &str,
    details: Value,
) -> Result<(), String> {
    let approved = context.approvals.request(
        &context.app_handle,
        &context.run_id,
        &context.conversation_id,
        tool,
        description,
        details,
    );
    if approved {
        Ok(())
    } else {
        Err(format!("The user denied the {tool} action."))
    }
}

fn execute_read_file(context: &BrokerContext, args: &Value) -> Result<Vec<Value>, String> {
    let settings = current_settings(context);
    let roots = allowed_roots(context, &settings);
    let raw = args
        .get("path")
        .and_then(Value::as_str)
        .ok_or("path is required")?;
    let path = resolve_path(raw, &context.workspace, &roots, false)?;
    if !path.is_file() {
        return Err("Path is not a file.".to_string());
    }
    let lower = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let image_mime = if lower.ends_with(".png") {
        Some("image/png")
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Some("image/jpeg")
    } else if lower.ends_with(".webp") {
        Some("image/webp")
    } else if lower.ends_with(".gif") {
        Some("image/gif")
    } else {
        None
    };
    if let Some(mime) = image_mime {
        let metadata =
            fs::metadata(&path).map_err(|_| "Unable to inspect the image file.".to_string())?;
        if metadata.len() > 4 * 1024 * 1024 {
            return Err("Image is too large to return inline (4 MB limit).".to_string());
        }
        let bytes = fs::read(&path).map_err(|_| "Unable to read the image file.".to_string())?;
        return Ok(vec![
            json!({"type": "text", "text": format!("Image file {} ({} bytes)", path.display(), bytes.len())}),
            json!({"type": "image", "data": encode_base64(&bytes), "mimeType": mime}),
        ]);
    }
    let metadata = fs::metadata(&path).map_err(|_| "Unable to inspect the file.".to_string())?;
    let mut file = fs::File::open(&path).map_err(|_| "Unable to open the file.".to_string())?;
    let mut bytes = Vec::new();
    (&mut file)
        .take((MAX_READ_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|_| "Unable to read the file.".to_string())?;
    let truncated = bytes.len() > MAX_READ_BYTES || metadata.len() > MAX_READ_BYTES as u64;
    if bytes.len() > MAX_READ_BYTES {
        bytes.truncate(MAX_READ_BYTES);
    }
    if bytes.contains(&0) {
        return Err(
            "Binary file cannot be returned as text; use PowerShell or an appropriate tool."
                .to_string(),
        );
    }
    let text = String::from_utf8_lossy(&bytes);
    let mut output = format!("File: {}\n", path.display());
    if truncated {
        output.push_str("(truncated to 300 KB)\n");
    }
    output.push_str(&text);
    Ok(text_content(output))
}

fn execute_write_file(context: &BrokerContext, args: &Value) -> Result<Vec<Value>, String> {
    let settings = current_settings(context);
    let roots = allowed_roots(context, &settings);
    let raw = args
        .get("path")
        .and_then(Value::as_str)
        .ok_or("path is required")?;
    let content = args
        .get("content")
        .and_then(Value::as_str)
        .ok_or("content is required")?;
    if content.len() > MAX_WRITE_BYTES {
        return Err("Content is too large (2 MB limit).".to_string());
    }
    let path = resolve_path(raw, &context.workspace, &roots, true)?;
    if path.is_dir() {
        return Err("Target path is a directory.".to_string());
    }
    if settings.is_ask() {
        require_approval(
            context,
            "droid_write_file",
            &format!("Write {}", path.display()),
            json!({"path": path.display().to_string(), "bytes": content.len()}),
        )?;
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|_| "Unable to create the target directory.".to_string())?;
        let canonical_parent = fs::canonicalize(parent)
            .map_err(|_| "Unable to resolve the target directory.".to_string())?;
        if !inside_roots(&canonical_parent, &roots) {
            return Err("Path is outside the authorized workspace roots.".to_string());
        }
    }
    write_atomic(&path, content.as_bytes())?;
    Ok(text_content(format!(
        "Wrote {} bytes to {}",
        content.len(),
        path.display()
    )))
}

fn execute_edit_file(context: &BrokerContext, args: &Value) -> Result<Vec<Value>, String> {
    let settings = current_settings(context);
    let roots = allowed_roots(context, &settings);
    let raw = args
        .get("path")
        .and_then(Value::as_str)
        .ok_or("path is required")?;
    let old_text = args
        .get("old_text")
        .and_then(Value::as_str)
        .ok_or("old_text is required")?;
    let new_text = args
        .get("new_text")
        .and_then(Value::as_str)
        .ok_or("new_text is required")?;
    if old_text.is_empty() {
        return Err("old_text must not be empty.".to_string());
    }
    let path = resolve_path(raw, &context.workspace, &roots, false)?;
    if !path.is_file() {
        return Err("Path is not a file.".to_string());
    }
    if settings.is_ask() {
        require_approval(
            context,
            "droid_edit_file",
            &format!("Edit {}", path.display()),
            json!({"path": path.display().to_string(), "old_text": old_text.chars().take(200).collect::<String>()}),
        )?;
    }
    let current =
        fs::read_to_string(&path).map_err(|_| "Unable to read the file as text.".to_string())?;
    if !current.contains(old_text) {
        return Err("old_text was not found in the file.".to_string());
    }
    let updated = current.replacen(old_text, new_text, 1);
    if updated.len() > MAX_WRITE_BYTES {
        return Err("Updated content is too large (2 MB limit).".to_string());
    }
    write_atomic(&path, updated.as_bytes())?;
    Ok(text_content(format!("Edited {}", path.display())))
}

fn execute_list_dir(context: &BrokerContext, args: &Value) -> Result<Vec<Value>, String> {
    let settings = current_settings(context);
    let roots = allowed_roots(context, &settings);
    let raw = args.get("path").and_then(Value::as_str).unwrap_or(".");
    let path = resolve_path(raw, &context.workspace, &roots, false)?;
    if !path.is_dir() {
        return Err("Path is not a directory.".to_string());
    }
    let mut entries: Vec<(String, bool, u64)> = Vec::new();
    for entry in fs::read_dir(&path)
        .map_err(|_| "Unable to list the directory.".to_string())?
        .filter_map(Result::ok)
        .take(300)
    {
        let name = entry.file_name().to_string_lossy().to_string();
        let metadata = entry.metadata().ok();
        let is_dir = metadata
            .as_ref()
            .map(|value| value.is_dir())
            .unwrap_or(false);
        let size = metadata.as_ref().map(|value| value.len()).unwrap_or(0);
        entries.push((name, is_dir, size));
    }
    entries.sort_by(|left, right| right.1.cmp(&left.1).then_with(|| left.0.cmp(&right.0)));
    let mut output = format!("Directory: {}\n", path.display());
    for (name, is_dir, size) in entries.into_iter().take(200) {
        if is_dir {
            output.push_str(&format!("{name}/\n"));
        } else {
            output.push_str(&format!("{name} ({size} bytes)\n"));
        }
    }
    Ok(text_content(output))
}

fn wildcard_match(pattern: &str, value: &str) -> bool {
    let pattern = pattern.to_ascii_lowercase();
    let value = value.to_ascii_lowercase();
    let p = pattern.as_bytes();
    let v = value.as_bytes();
    let (mut pi, mut vi) = (0usize, 0usize);
    let mut star: Option<usize> = None;
    let mut mark = 0usize;
    while vi < v.len() {
        if pi < p.len() && (p[pi] == b'?' || p[pi] == v[vi]) {
            pi += 1;
            vi += 1;
        } else if pi < p.len() && p[pi] == b'*' {
            star = Some(pi);
            pi += 1;
            mark = vi;
        } else if let Some(star_index) = star {
            pi = star_index + 1;
            mark += 1;
            vi = mark;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == b'*' {
        pi += 1;
    }
    pi == p.len()
}

fn execute_search_files(context: &BrokerContext, args: &Value) -> Result<Vec<Value>, String> {
    let settings = current_settings(context);
    let roots = allowed_roots(context, &settings);
    let pattern = args
        .get("pattern")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    if pattern.is_empty() {
        return Err("pattern is required.".to_string());
    }
    let glob = args
        .get("glob")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let raw = args.get("path").and_then(Value::as_str).unwrap_or(".");
    let root_path = resolve_path(raw, &context.workspace, &roots, false)?;
    if !root_path.is_dir() {
        return Err("Search path is not a directory.".to_string());
    }
    let needle = pattern.to_ascii_lowercase();
    let mut matches: Vec<String> = Vec::new();
    let mut visited = 0usize;
    search_directory(
        &root_path,
        &context.workspace,
        &needle,
        glob,
        &mut matches,
        &mut visited,
        0,
    );
    let mut output = format!(
        "Search results for `{pattern}` ({} matches):\n",
        matches.len()
    );
    for line in matches {
        output.push_str(&line);
        output.push('\n');
    }
    Ok(text_content(output))
}

#[allow(clippy::too_many_arguments)]
fn search_directory(
    directory: &Path,
    workspace: &Path,
    needle: &str,
    glob: Option<&str>,
    matches: &mut Vec<String>,
    visited: &mut usize,
    depth: usize,
) {
    if depth > 8 || matches.len() >= 80 || *visited > 4000 {
        return;
    }
    let Ok(entries) = fs::read_dir(directory) else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        if matches.len() >= 80 || *visited > 4000 {
            return;
        }
        *visited += 1;
        let name = entry.file_name().to_string_lossy().to_string();
        let lower = name.to_ascii_lowercase();
        let path = entry.path();
        if path.is_dir() {
            if matches!(
                lower.as_str(),
                ".git" | "node_modules" | "target" | "dist" | ".venv"
            ) {
                continue;
            }
            search_directory(&path, workspace, needle, glob, matches, visited, depth + 1);
            continue;
        }
        if let Some(pattern) = glob {
            if !wildcard_match(pattern, &name) {
                continue;
            }
        }
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if metadata.len() > 1_000_000 || !is_text_like(&name, None) {
            continue;
        }
        let Ok(bytes) = fs::read(&path) else {
            continue;
        };
        if bytes.contains(&0) {
            continue;
        }
        let text = String::from_utf8_lossy(&bytes);
        let display = path
            .strip_prefix(workspace)
            .unwrap_or(&path)
            .display()
            .to_string();
        for (line_number, line) in text.lines().enumerate() {
            if line.to_ascii_lowercase().contains(needle) {
                let snippet: String = line.trim().chars().take(300).collect();
                matches.push(format!("{display}:{}: {snippet}", line_number + 1));
                if matches.len() >= 80 {
                    return;
                }
            }
        }
    }
}

fn command_is_risky(command: &str) -> bool {
    let lower = command.to_ascii_lowercase();
    const RISKY: [&str; 35] = [
        "remove-item",
        "rm -",
        "rmdir",
        "del ",
        "erase ",
        "format ",
        "diskpart",
        "shutdown",
        "restart-computer",
        "stop-computer",
        "reg delete",
        "reg add",
        "set-executionpolicy",
        "invoke-webrequest",
        "invoke-restmethod",
        "curl ",
        "wget ",
        "start-bitstransfer",
        "git push",
        "npm publish",
        "ssh ",
        "scp ",
        "net user",
        "icacls",
        "takeown",
        "runas",
        "taskkill",
        "stop-process",
        "kill ",
        "set-itemproperty",
        "new-itemproperty",
        "schtasks",
        "wmic",
        "bcdedit",
        "clear-disk",
    ];
    RISKY.iter().any(|pattern| lower.contains(pattern))
}

fn execute_run_command(context: &BrokerContext, args: &Value) -> Result<Vec<Value>, String> {
    let settings = current_settings(context);
    let command = args
        .get("command")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or("command is required")?;
    if command.chars().count() > 8_000 {
        return Err("Command is too long.".to_string());
    }
    let timeout_seconds = args
        .get("timeout_seconds")
        .and_then(Value::as_u64)
        .unwrap_or(COMMAND_TIMEOUT.as_secs())
        .clamp(1, 120);
    let risky = command_is_risky(command);
    if settings.is_ask() || risky {
        let reason = if risky {
            "Run potentially consequential PowerShell command"
        } else {
            "Run PowerShell command (Ask mode)"
        };
        require_approval(
            context,
            "droid_run_command",
            &format!(
                "{reason}: {}",
                command.chars().take(240).collect::<String>()
            ),
            json!({"command": command, "cwd": context.workspace.display().to_string(), "risky": risky}),
        )?;
    }
    let tree = ProcessTree::create()?;
    let system_root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
    let powershell = PathBuf::from(&system_root)
        .join("System32")
        .join("WindowsPowerShell")
        .join("v1.0")
        .join("powershell.exe");
    let shell = if powershell.is_file() {
        powershell
    } else {
        PathBuf::from("powershell.exe")
    };
    let mut process = Command::new(shell);
    process
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            command,
        ])
        .current_dir(&context.workspace)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env_clear()
        .env("SystemRoot", &system_root)
        .env("WINDIR", &system_root)
        .env(
            "PATH",
            std::env::join_paths([
                PathBuf::from(&system_root)
                    .join("System32")
                    .join("WindowsPowerShell")
                    .join("v1.0"),
                PathBuf::from(&system_root).join("System32"),
                PathBuf::from(&system_root),
            ])
            .unwrap_or_default(),
        )
        .env("TEMP", std::env::temp_dir())
        .env("TMP", std::env::temp_dir());
    hide_console(&mut process);
    let mut child = process
        .spawn()
        .map_err(|_| "Could not start PowerShell.".to_string())?;
    if let Err(error) = tree.assign(&child) {
        let _ = child.kill();
        let _ = child.wait();
        return Err(error);
    }
    let output = wait_with_timeout(child, &tree, Duration::from_secs(timeout_seconds))?;
    let status = output.status.code().unwrap_or(-1);
    let stdout = truncate_output(&String::from_utf8_lossy(&output.stdout));
    let stderr = truncate_output(&String::from_utf8_lossy(&output.stderr));
    let mut result = format!("Exit code: {status}\n");
    if !stdout.is_empty() {
        result.push_str(&format!("STDOUT:\n{stdout}\n"));
    }
    if !stderr.is_empty() {
        result.push_str(&format!("STDERR:\n{stderr}\n"));
    }
    Ok(text_content(result))
}

fn truncate_output(text: &str) -> String {
    if text.chars().count() <= MAX_OUTPUT_CHARS {
        text.to_string()
    } else {
        let short: String = text.chars().take(MAX_OUTPUT_CHARS).collect();
        format!("{short}\n…[output truncated]")
    }
}

fn wait_with_timeout(
    mut child: Child,
    tree: &ProcessTree,
    timeout: Duration,
) -> Result<std::process::Output, String> {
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
                return Ok(std::process::Output {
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
                    return Err(
                        "Command timed out and the process tree was terminated.".to_string()
                    );
                }
                thread::sleep(Duration::from_millis(20));
            }
            Err(_) => {
                tree.terminate();
                let _ = child.kill();
                let _ = child.wait();
                let _ = stdout_thread.join();
                let _ = stderr_thread.join();
                return Err("Command did not complete.".to_string());
            }
        }
    }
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

fn execute_launch_app(context: &BrokerContext, args: &Value) -> Result<Vec<Value>, String> {
    let app = args
        .get("app")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or("app is required")?;
    if app.chars().count() > 500 {
        return Err("App name or path is too long.".to_string());
    }
    // Launching an application is foreground-affecting, so it always requires
    // explicit approval even in Full Access mode.
    require_approval(
        context,
        "droid_launch_app",
        &format!("Launch application (foreground-affecting): {app}"),
        json!({"app": app}),
    )?;
    let tree = ProcessTree::create()?;
    let escaped = app.replace('\'', "''");
    let script = format!("Start-Process -FilePath '{escaped}'");
    let mut process = Command::new("powershell.exe");
    process
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &script,
        ])
        .current_dir(&context.workspace)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env_clear()
        .env(
            "SystemRoot",
            std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into()),
        )
        .env(
            "PATH",
            std::env::var_os("SystemRoot")
                .map(PathBuf::from)
                .unwrap_or_else(|| PathBuf::from("C:\\Windows"))
                .join("System32")
                .display()
                .to_string(),
        )
        .env("TEMP", std::env::temp_dir());
    hide_console(&mut process);
    let mut child = process
        .spawn()
        .map_err(|_| "Could not start PowerShell to launch the app.".to_string())?;
    if let Err(error) = tree.assign(&child) {
        let _ = child.kill();
        let _ = child.wait();
        return Err(error);
    }
    let output = wait_with_timeout(child, &tree, Duration::from_secs(15))?;
    if output.status.success() {
        Ok(text_content(format!("Launched application: {app}")))
    } else {
        let detail = truncate_output(&String::from_utf8_lossy(&output.stderr));
        Err(format!("Could not launch application: {detail}"))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct DesktopCallPolicy {
    /// Foreground takeovers, shell-owned hotkeys and similar high-impact
    /// actions require explicit approval even in Full Access mode.
    always_approve: bool,
    foreground: bool,
}

fn collect_string_values(value: &Value, out: &mut Vec<String>) {
    match value {
        Value::String(text) => out.push(text.clone()),
        Value::Array(items) => {
            for item in items {
                collect_string_values(item, out);
            }
        }
        Value::Object(map) => {
            for item in map.values() {
                collect_string_values(item, out);
            }
        }
        _ => {}
    }
}

fn desktop_control_policy(action: &str, args: &Value) -> Result<DesktopCallPolicy, String> {
    if let Some(target) = args.get("target") {
        if target.get("kind").and_then(Value::as_str) == Some("desktop") {
            return Err(
                "Desktop-scope targets are disabled; use an exact window target (pid and window_id)."
                    .to_string(),
            );
        }
    }
    let mut policy = DesktopCallPolicy {
        always_approve: false,
        foreground: false,
    };
    if let Some(delivery) = args.get("delivery_mode").and_then(Value::as_str) {
        match delivery.trim().to_ascii_lowercase().as_str() {
            "background" | "" => {}
            "foreground" => {
                policy.always_approve = true;
                policy.foreground = true;
            }
            other => {
                return Err(format!(
                    "Unsupported delivery_mode '{other}'; use background or foreground."
                ));
            }
        }
    }
    if action == "move_cursor" {
        match args
            .get("scope")
            .and_then(Value::as_str)
            .unwrap_or("window")
        {
            "window" => {}
            "desktop" => {
                return Err(
                    "move_cursor with scope 'desktop' moves the real pointer and is disabled."
                        .to_string(),
                );
            }
            other => {
                return Err(format!(
                    "Unsupported move_cursor scope '{other}'; only 'window' is allowed."
                ));
            }
        }
    }
    if action == "hotkey" {
        let mut strings = Vec::new();
        collect_string_values(args, &mut strings);
        let chord = strings
            .iter()
            .map(|value| value.trim().to_ascii_lowercase())
            .collect::<Vec<_>>()
            .join("+");
        let serialized = serde_json::to_string(args)
            .unwrap_or_default()
            .to_ascii_lowercase();
        let shell_key = chord
            .split('+')
            .any(|key| matches!(key.trim(), "win" | "meta" | "super"));
        let blocked_chord = [
            "win+",
            "alt+tab",
            "alt+f4",
            "ctrl+alt+del",
            "ctrl+shift+esc",
        ]
        .iter()
        .any(|blocked| chord.contains(blocked) || serialized.contains(blocked));
        if shell_key || blocked_chord {
            policy.always_approve = true;
        }
    }
    Ok(policy)
}

fn execute_desktop_control(context: &BrokerContext, args: &Value) -> Result<Vec<Value>, String> {
    let settings = current_settings(context);
    let action = args
        .get("action")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or("action is required")?;
    let action_args = args.get("args").cloned().unwrap_or_else(|| json!({}));
    if !action_args.is_object() {
        return Err("args must be a JSON object.".to_string());
    }
    let policy = desktop_control_policy(action, &action_args)?;
    if policy.always_approve {
        // Suspend/approval is enforced before dispatch; foreground takeovers
        // are visible in the approval prompt and never auto-retried.
        let label = format!(
            "Foreground desktop takeover: {action}{}",
            if policy.foreground {
                " (user-visible)"
            } else {
                ""
            }
        );
        require_approval(
            context,
            "droid_desktop_control",
            &label,
            json!({"action": action, "args": action_args}),
        )?;
    } else if settings.is_ask() {
        require_approval(
            context,
            "droid_desktop_control",
            &format!("Desktop control action: {action}"),
            json!({"action": action, "args": action_args}),
        )?;
    }
    // The control lease is task-scoped: the first desktop action announces the
    // whole task as controlling, further calls reuse the same lease without
    // toggling the glow, and run end / Take Control / idle expiry releases it.
    if let Some(expired) = context.cua.expire_idle_lease() {
        if let Some(app) = &context.app_handle {
            let _ = app.emit(
                "control-state",
                json!({
                    "active": false,
                    "suspended": false,
                    "expired": true,
                    "runId": expired.run_id,
                    "conversationId": expired.conversation_id,
                    "seq": expired.seq,
                }),
            );
        }
    }
    let lease = context
        .cua
        .acquire_task_lease(&context.run_id, &context.conversation_id)?;
    if lease.newly_acquired {
        if let Some(app) = &context.app_handle {
            let _ = app.emit(
                "control-state",
                json!({
                    "active": true,
                    "suspended": false,
                    "foreground": policy.foreground,
                    "runId": context.run_id,
                    "conversationId": context.conversation_id,
                    "action": action,
                    "leaseId": lease.seq,
                    "seq": lease.seq,
                }),
            );
        }
    }
    let result = context.cua.call_tool(action, &action_args);
    result.map(|value| content_blocks(&value))
}

/// Processes an inline attachment payload into prompt content, storage and optional image blocks.
pub fn prepare_attachment(
    attachment: &crate::store::ChatAttachment,
    conversation_id: &str,
    workspace: &Path,
    uploads_root: &Path,
    include_text: bool,
) -> Result<(crate::store::ChatAttachment, Option<Value>, Option<String>), String> {
    let safe_name = safe_file_name(&attachment.name);
    let mut stored = attachment.clone();
    stored.data_base64 = None;
    let Some(data) = attachment.data_base64.as_deref() else {
        return Ok((stored, None, None));
    };
    let bytes = decode_base64(data)?;
    if bytes.len() > 10 * 1024 * 1024 {
        return Err(format!(
            "Attachment {} exceeds the 10 MB limit.",
            attachment.name
        ));
    }
    stored.size = bytes.len() as u64;
    let mime = attachment.mime_type.clone().unwrap_or_default();
    let is_image = mime.starts_with("image/") || attachment.kind == "image";
    if is_image {
        if !matches!(
            mime.as_str(),
            "image/png" | "image/jpeg" | "image/webp" | "image/gif"
        ) {
            return Err(format!(
                "Unsupported image format for {}; use PNG, JPEG, WebP or GIF.",
                attachment.name
            ));
        }
        let image = json!({
            "type": "image",
            "data": encode_base64(&bytes),
            "mimeType": mime,
        });
        let upload_dir = uploads_root.join(conversation_id);
        fs::create_dir_all(&upload_dir)
            .map_err(|_| "Unable to create the uploads directory.".to_string())?;
        let upload_path = upload_dir.join(format!("{}-{}", attachment.id, safe_name));
        write_atomic(&upload_path, &bytes)?;
        let workspace_file = workspace
            .join("attachments")
            .join(format!("{}-{}", attachment.id, safe_name));
        if let Some(parent) = workspace_file.parent() {
            fs::create_dir_all(parent)
                .map_err(|_| "Unable to create the workspace attachments directory.".to_string())?;
        }
        write_atomic(&workspace_file, &bytes)?;
        return Ok((stored, Some(image), None));
    }
    let upload_dir = uploads_root.join(conversation_id);
    fs::create_dir_all(&upload_dir)
        .map_err(|_| "Unable to create the uploads directory.".to_string())?;
    let upload_path = upload_dir.join(format!("{}-{}", attachment.id, safe_name));
    write_atomic(&upload_path, &bytes)?;
    let relative_workspace = format!("attachments/{}-{}", attachment.id, safe_name);
    let workspace_file = workspace
        .join("attachments")
        .join(format!("{}-{}", attachment.id, safe_name));
    if let Some(parent) = workspace_file.parent() {
        fs::create_dir_all(parent)
            .map_err(|_| "Unable to create the workspace attachments directory.".to_string())?;
    }
    write_atomic(&workspace_file, &bytes)?;
    let mut note = format!(
        "Attached file \"{}\" is available in the workspace at {relative_workspace} ({} bytes).",
        attachment.name,
        bytes.len()
    );
    if include_text && is_text_like(&attachment.name, attachment.mime_type.as_deref()) {
        let text = String::from_utf8_lossy(&bytes);
        let short: String = text.chars().take(MAX_INLINE_TEXT_CHARS).collect();
        note.push_str(&format!(
            "\n--- BEGIN ATTACHMENT {} ---\n{}\n--- END ATTACHMENT {} ---",
            attachment.name, short, attachment.name
        ));
    } else {
        note.push_str(" Use the workspace file tools or PowerShell to inspect this file.");
    }
    Ok((stored, None, Some(note)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn path_policy_denies_traversal_and_outside_roots() {
        let root = std::env::temp_dir().join(format!(
            "droid-broker-test-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        let workspace = root.join("workspace");
        fs::create_dir_all(&workspace).expect("workspace");
        let canonical = fs::canonicalize(&workspace).expect("canonical");
        let roots = vec![canonical.clone()];
        assert!(resolve_path("notes.txt", &canonical, &roots, true).is_ok());
        assert!(resolve_path("../outside.txt", &canonical, &roots, true).is_err());
        assert!(resolve_path("C:\\Windows\\win.ini", &canonical, &roots, false).is_err());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn risky_command_detection() {
        assert!(command_is_risky("Remove-Item -Recurse .\\tmp"));
        assert!(command_is_risky("git push origin main"));
        assert!(command_is_risky("Invoke-WebRequest https://example.com"));
        assert!(!command_is_risky("Get-ChildItem"));
        assert!(!command_is_risky("Get-Content notes.txt"));
    }

    #[test]
    fn wildcard_matching() {
        assert!(wildcard_match("*.rs", "main.rs"));
        assert!(wildcard_match("src/*.js", "src/a.js"));
        assert!(!wildcard_match("*.rs", "main.ts"));
    }

    #[test]
    fn attachment_preparation_sends_image_block_and_stores_file() {
        let root = std::env::temp_dir().join(format!(
            "droid-broker-att-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        let workspace = root.join("workspace");
        let uploads = root.join("uploads");
        fs::create_dir_all(&workspace).expect("workspace");
        let attachment = crate::store::ChatAttachment {
            id: "att-1".to_string(),
            name: "pixel.png".to_string(),
            size: 4,
            kind: "image".to_string(),
            mime_type: Some("image/png".to_string()),
            data_base64: Some(encode_base64(&[1u8, 2, 3, 4])),
        };
        let (stored, image, note) =
            prepare_attachment(&attachment, "conv-1", &workspace, &uploads, true).expect("prepare");
        assert!(stored.data_base64.is_none());
        assert!(image.is_some());
        assert!(note.is_none());
        assert!(workspace
            .join("attachments")
            .join("att-1-pixel.png")
            .is_file());
        assert!(uploads.join("conv-1").join("att-1-pixel.png").is_file());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn broker_rejects_missing_token_and_serves_tool_calls() {
        let root = std::env::temp_dir().join(format!(
            "droid-broker-http-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        let workspace = root.join("workspace");
        fs::create_dir_all(&workspace).expect("workspace");
        let settings = Arc::new(Mutex::new(AppSettings::default()));
        let approvals = Arc::new(ApprovalManager::new());
        let cua = Arc::new(CuaController::new(root.join("cua-driver.exe")));
        let handle = start_broker(
            workspace,
            settings,
            approvals,
            cua,
            None,
            "run-1".to_string(),
            "conv-1".to_string(),
        )
        .expect("broker");
        let response = post_broker(handle.url(), "", "droid_list_dir", json!({}));
        assert_eq!(response.get("ok").and_then(Value::as_bool), Some(false));
        let allowed = post_broker(handle.url(), handle.token(), "droid_list_dir", json!({}));
        assert_eq!(allowed.get("ok").and_then(Value::as_bool), Some(true));
        drop(handle);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn deny_all_wakes_every_pending_approval_as_denied() {
        let manager = Arc::new(ApprovalManager::new());
        let first: ApprovalSlot = Arc::new((Mutex::new(None), Condvar::new()));
        let second: ApprovalSlot = Arc::new((Mutex::new(None), Condvar::new()));
        {
            let mut map = manager.pending.lock().expect("pending");
            map.insert("approval-a".to_string(), first.clone());
            map.insert("approval-b".to_string(), second.clone());
        }
        let waiters: Vec<_> = [first.clone(), second.clone()]
            .into_iter()
            .map(|slot| {
                std::thread::spawn(move || {
                    let (lock, cvar) = &*slot;
                    let guard = lock.lock().expect("approval lock");
                    let (guard, _) = cvar
                        .wait_timeout_while(guard, Duration::from_secs(5), |value| value.is_none())
                        .unwrap_or_else(|poisoned| poisoned.into_inner());
                    *guard
                })
            })
            .collect();
        assert_eq!(manager.deny_all(), 2);
        for waiter in waiters {
            assert_eq!(waiter.join().expect("waiter"), Some(false));
        }
        // Already-decided approvals are not counted again.
        assert_eq!(manager.deny_all(), 0);
    }

    #[test]
    fn desktop_control_policy_fails_closed_and_requires_approval_for_foreground() {
        assert!(desktop_control_policy("click", &json!({"target": {"kind": "desktop"}})).is_err());
        assert!(desktop_control_policy("move_cursor", &json!({"scope": "desktop"})).is_err());
        assert!(desktop_control_policy("click", &json!({"delivery_mode": "auto"})).is_err());

        // Omitting delivery_mode is background-first; a background refusal is
        // never silently retried as a foreground takeover.
        let default_delivery = desktop_control_policy(
            "click",
            &json!({"target": {"kind": "window", "pid": 1, "window_id": 2}}),
        )
        .expect("default delivery allowed");
        assert!(!default_delivery.always_approve);
        assert!(!default_delivery.foreground);

        let background = desktop_control_policy(
            "click",
            &json!({"target": {"kind": "window", "pid": 1, "window_id": 2}, "delivery_mode": "background"}),
        )
        .expect("background allowed");
        assert!(!background.always_approve);
        assert!(!background.foreground);

        let foreground = desktop_control_policy(
            "type_text",
            &json!({"target": {"kind": "window", "pid": 1, "window_id": 2}, "delivery_mode": "foreground"}),
        )
        .expect("foreground is parsed");
        assert!(foreground.always_approve);
        assert!(foreground.foreground);

        let window_cursor = desktop_control_policy("move_cursor", &json!({"scope": "window"}))
            .expect("window cursor allowed");
        assert!(!window_cursor.always_approve);

        assert!(
            desktop_control_policy("hotkey", &json!({"keys": ["win", "r"]}))
                .expect("hotkey parsed")
                .always_approve
        );
        assert!(
            !desktop_control_policy("hotkey", &json!({"keys": ["ctrl", "c"]}))
                .expect("hotkey parsed")
                .always_approve
        );
    }

    #[test]
    fn full_access_file_tools_round_trip_inside_workspace() {
        let root = std::env::temp_dir().join(format!(
            "droid-broker-tools-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        let workspace = root.join("workspace");
        fs::create_dir_all(&workspace).expect("workspace");
        let settings = AppSettings {
            permission_mode: "full_access".to_string(),
            ..AppSettings::default()
        };
        let handle = start_broker(
            workspace.clone(),
            Arc::new(Mutex::new(settings)),
            Arc::new(ApprovalManager::new()),
            Arc::new(CuaController::new(root.join("cua-driver.exe"))),
            None,
            "run-tools".to_string(),
            "conv-tools".to_string(),
        )
        .expect("broker");

        let written = post_broker(
            handle.url(),
            handle.token(),
            "droid_write_file",
            json!({"path": "notes.txt", "content": "alpha needle omega"}),
        );
        assert_eq!(written.get("ok").and_then(Value::as_bool), Some(true));
        assert!(workspace.join("notes.txt").is_file());

        let read = post_broker(
            handle.url(),
            handle.token(),
            "droid_read_file",
            json!({"path": "notes.txt"}),
        );
        let read_text = read["content"][0]["text"].as_str().unwrap_or_default();
        assert!(read_text.contains("alpha needle omega"));

        let edited = post_broker(
            handle.url(),
            handle.token(),
            "droid_edit_file",
            json!({"path": "notes.txt", "old_text": "alpha", "new_text": "beta"}),
        );
        assert_eq!(edited.get("ok").and_then(Value::as_bool), Some(true));
        let content = fs::read_to_string(workspace.join("notes.txt")).expect("read");
        assert_eq!(content, "beta needle omega");

        let search = post_broker(
            handle.url(),
            handle.token(),
            "droid_search_files",
            json!({"pattern": "needle", "glob": "*.txt"}),
        );
        assert_eq!(search.get("ok").and_then(Value::as_bool), Some(true));
        let search_text = search["content"][0]["text"].as_str().unwrap_or_default();
        assert!(search_text.contains("notes.txt:1"));

        let escaped = post_broker(
            handle.url(),
            handle.token(),
            "droid_write_file",
            json!({"path": "../outside.txt", "content": "nope"}),
        );
        assert_eq!(escaped.get("ok").and_then(Value::as_bool), Some(false));
        assert!(!root.join("outside.txt").exists());
        drop(handle);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn ask_mode_denies_writes_without_user_approval() {
        let root = std::env::temp_dir().join(format!(
            "droid-broker-ask-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        let workspace = root.join("workspace");
        fs::create_dir_all(&workspace).expect("workspace");
        let handle = start_broker(
            workspace.clone(),
            Arc::new(Mutex::new(AppSettings::default())),
            Arc::new(ApprovalManager::new()),
            Arc::new(CuaController::new(root.join("cua-driver.exe"))),
            None,
            "run-ask".to_string(),
            "conv-ask".to_string(),
        )
        .expect("broker");
        let denied = post_broker(
            handle.url(),
            handle.token(),
            "droid_write_file",
            json!({"path": "blocked.txt", "content": "should not exist"}),
        );
        assert_eq!(denied.get("ok").and_then(Value::as_bool), Some(false));
        assert!(!workspace.join("blocked.txt").exists());

        let read = post_broker(handle.url(), handle.token(), "droid_list_dir", json!({}));
        assert_eq!(read.get("ok").and_then(Value::as_bool), Some(true));
        drop(handle);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn full_access_still_requires_approval_for_launch_risk_and_foreground() {
        let root = std::env::temp_dir().join(format!(
            "droid-broker-gate-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        let workspace = root.join("workspace");
        fs::create_dir_all(&workspace).expect("workspace");
        let settings = AppSettings {
            permission_mode: "full_access".to_string(),
            ..AppSettings::default()
        };
        let handle = start_broker(
            workspace,
            Arc::new(Mutex::new(settings)),
            Arc::new(ApprovalManager::new()),
            Arc::new(CuaController::new(root.join("cua-driver.exe"))),
            None,
            "run-gate".to_string(),
            "conv-gate".to_string(),
        )
        .expect("broker");

        let launch = post_broker(
            handle.url(),
            handle.token(),
            "droid_launch_app",
            json!({"app": "notepad.exe"}),
        );
        assert_eq!(launch.get("ok").and_then(Value::as_bool), Some(false));

        let risky = post_broker(
            handle.url(),
            handle.token(),
            "droid_run_command",
            json!({"command": "Remove-Item -Recurse .\\nonexistent"}),
        );
        assert_eq!(risky.get("ok").and_then(Value::as_bool), Some(false));

        let foreground = post_broker(
            handle.url(),
            handle.token(),
            "droid_desktop_control",
            json!({"action": "click", "args": {"target": {"kind": "window", "pid": 1, "window_id": 2}, "delivery_mode": "foreground"}}),
        );
        assert_eq!(foreground.get("ok").and_then(Value::as_bool), Some(false));

        let desktop_scope = post_broker(
            handle.url(),
            handle.token(),
            "droid_desktop_control",
            json!({"action": "click", "args": {"target": {"kind": "desktop"}}}),
        );
        let error = desktop_scope["error"].as_str().unwrap_or_default();
        assert!(error.contains("Desktop-scope targets are disabled"));
        drop(handle);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn desktop_control_lease_is_task_scoped_and_held_across_calls() {
        let root = std::env::temp_dir().join(format!(
            "droid-broker-lease-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        let workspace = root.join("workspace");
        fs::create_dir_all(&workspace).expect("workspace");
        let settings = AppSettings {
            permission_mode: "full_access".to_string(),
            ..AppSettings::default()
        };
        let cua = Arc::new(CuaController::new(root.join("missing-cua-driver.exe")));
        let handle = start_broker(
            workspace,
            Arc::new(Mutex::new(settings)),
            Arc::new(ApprovalManager::new()),
            cua.clone(),
            None,
            "run-lease".to_string(),
            "conv-lease".to_string(),
        )
        .expect("broker");
        let call = || {
            post_broker(
                handle.url(),
                handle.token(),
                "droid_desktop_control",
                json!({"action": "list_windows", "args": {}}),
            )
        };
        let first = call();
        assert_eq!(first.get("ok").and_then(Value::as_bool), Some(false));
        let lease = cua.lease().expect("lease acquired on first action");
        assert_eq!(lease.run_id, "run-lease");
        assert_eq!(lease.conversation_id, "conv-lease");
        assert_eq!(lease.actions, 1);

        // A second action from the same task keeps the same lease (no toggle).
        let second = call();
        assert_eq!(second.get("ok").and_then(Value::as_bool), Some(false));
        assert_eq!(cua.lease().expect("still held").actions, 2);

        // Any other task is refused while the lease is held.
        let busy = cua
            .acquire_task_lease("run-other", "conv-other")
            .expect_err("lease is exclusive");
        assert!(busy.contains("busy"));

        // The lease belongs to the run, not the broker handle.
        drop(handle);
        assert!(cua.lease().is_some());
        assert!(cua.release_task_lease("run-lease").is_some());
        assert!(cua.lease().is_none());
        let _ = fs::remove_dir_all(root);
    }

    fn post_broker(url: &str, token: &str, tool: &str, args: Value) -> Value {
        let address = url.trim_start_matches("http://");
        let mut stream = TcpStream::connect(address).expect("connect");
        let body = json!({"tool": tool, "args": args}).to_string();
        write!(
            stream,
            "POST /tool HTTP/1.1\r\nHost: localhost\r\nContent-Length: {}\r\nX-Droid-Token: {}\r\n\r\n{}",
            body.len(),
            token,
            body
        )
        .expect("write");
        stream.flush().expect("flush");
        let mut response = String::new();
        stream.read_to_string(&mut response).expect("read");
        let body = response
            .split_once("\r\n\r\n")
            .map(|(_, body)| body)
            .unwrap_or("{}");
        serde_json::from_str(body).unwrap_or_else(|_| json!({}))
    }
}
