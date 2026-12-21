//! Host-owned CUA driver bridge.
//!
//! The Rust host is the sole owner of desktop control: it locates an installed
//! `cua-driver` executable, launches its stdio MCP server inside a Job Object,
//! performs the MCP handshake, and forwards allowlisted tool calls. An exclusive
//! mutex and suspend flag implement the Take Control boundary; Pi never receives
//! the driver path or pipe.

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;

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

pub struct CuaController {
    driver: Option<PathBuf>,
    suspended: Arc<AtomicBool>,
    active_tree: Mutex<Option<Arc<ProcessTree>>>,
    call_lock: Mutex<()>,
}

impl CuaController {
    pub fn new(resource_candidate: PathBuf) -> Self {
        Self {
            driver: find_driver(&resource_candidate),
            suspended: Arc::new(AtomicBool::new(false)),
            active_tree: Mutex::new(None),
            call_lock: Mutex::new(()),
        }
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

    pub fn take_control(&self) {
        self.suspended.store(true, Ordering::SeqCst);
        if let Ok(mut active) = self.active_tree.lock() {
            if let Some(tree) = active.take() {
                tree.terminate();
            }
        }
    }

    pub fn resume(&self) {
        self.suspended.store(false, Ordering::SeqCst);
    }

    pub fn status(&self) -> Value {
        json!({
            "available": self.available(),
            "suspended": self.suspended(),
            "version": self.driver.as_ref().and_then(|path| driver_version(path)),
        })
    }

    pub fn call_tool(&self, action: &str, args: &Value) -> Result<Value, String> {
        if !ALLOWED_ACTIONS.contains(&action) {
            return Err(format!("Unsupported desktop-control action: {action}"));
        }
        if self.suspended.load(Ordering::SeqCst) {
            return Err(
                "Desktop control is suspended because the user pressed Take Control. Wait for the user to return control."
                    .to_string(),
            );
        }
        let Some(driver) = self.driver.clone() else {
            return Err(
                "CUA driver is not available. Install trycua/cua cua-driver or bundle it in Droid resources."
                    .to_string(),
            );
        };
        let _call_guard = self
            .call_lock
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if self.suspended.load(Ordering::SeqCst) {
            return Err("Desktop control is suspended by Take Control.".to_string());
        }
        let tree = Arc::new(ProcessTree::create()?);
        let mut command = driver_command(&driver);
        hide_console(&mut command);
        let mut child = command
            .spawn()
            .map_err(|_| "Could not start the CUA driver.".to_string())?;
        if let Err(error) = tree.assign(&child) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error);
        }
        if let Ok(mut active) = self.active_tree.lock() {
            *active = Some(tree.clone());
        }
        let result = run_mcp_call(&mut child, action, args, &tree);
        if let Ok(mut active) = self.active_tree.lock() {
            active.take();
        }
        tree.terminate();
        let _ = child.kill();
        let _ = child.wait();
        result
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

fn run_mcp_call(
    child: &mut Child,
    action: &str,
    args: &Value,
    tree: &ProcessTree,
) -> Result<Value, String> {
    let stdin = child
        .stdin
        .take()
        .ok_or("Could not open CUA driver stdin.")?;
    let stdout = child
        .stdout
        .take()
        .ok_or("Could not open CUA driver stdout.")?;
    let stderr = child.stderr.take();
    let mut writer = stdin;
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
    let stderr_reader = stderr.map(|stderr| {
        let tail = stderr_tail.clone();
        thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines().map_while(Result::ok) {
                if let Ok(mut last) = tail.lock() {
                    *last = line.chars().take(300).collect();
                }
            }
        })
    });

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
    write_line(&mut writer, &initialize)?;
    wait_for_response(&receiver, 1, Duration::from_secs(20), tree).map_err(|error| {
        let tail = stderr_tail
            .lock()
            .ok()
            .map(|value| value.clone())
            .unwrap_or_default();
        if tail.is_empty() {
            error
        } else {
            format!("{error} ({tail})")
        }
    })?;
    write_line(
        &mut writer,
        &json!({"jsonrpc": "2.0", "method": "notifications/initialized"}),
    )?;
    let call = json!({
        "jsonrpc": "2.0",
        "id": 2,
        "method": "tools/call",
        "params": { "name": action, "arguments": args }
    });
    write_line(&mut writer, &call)?;
    let response = wait_for_response(&receiver, 2, Duration::from_secs(90), tree)?;
    tree.terminate();
    drop(writer);
    let _ = reader.join();
    if let Some(thread) = stderr_reader {
        let _ = thread.join();
    }
    if let Some(error) = response.get("error") {
        let message = error
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("CUA driver returned an error.");
        return Err(message.to_string());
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
        return Err(message.to_string());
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
    tree: &ProcessTree,
) -> Result<Value, String> {
    let deadline = std::time::Instant::now() + timeout;
    loop {
        let remaining = deadline.saturating_duration_since(std::time::Instant::now());
        if remaining.is_zero() {
            tree.terminate();
            return Err("Timed out waiting for the CUA driver.".to_string());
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
                return Err("The CUA driver exited before responding.".to_string());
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
    }

    #[test]
    fn mcp_bridge_handshakes_with_legacy_surface_and_returns_content() {
        // A fake stdio MCP server written to a temp script; skipped only if
        // Node is not available in the test environment.
        let script_dir = std::env::temp_dir().join(format!(
            "droid-cua-fake-{}-{}",
            std::process::id(),
            crate::store::now_iso().replace(':', "-")
        ));
        std::fs::create_dir_all(&script_dir).expect("temp dir");
        let script = script_dir.join("fake-mcp.js");
        std::fs::write(
            &script,
            r#"
const readline = require("readline");
const rl = readline.createInterface({ input: process.stdin });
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
    if (request.params && request.params.name === "get_window_state") {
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
"#,
        )
        .expect("write fake server");
        let spawn = || {
            Command::new("node")
                .arg(&script)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
        };
        let Ok(mut child) = spawn() else {
            let _ = std::fs::remove_dir_all(&script_dir);
            return;
        };
        let tree = ProcessTree::create().expect("job");
        tree.assign(&child).expect("assign");
        let result = run_mcp_call(
            &mut child,
            "get_window_state",
            &json!({"pid": 1, "window_id": 2}),
            &tree,
        )
        .expect("mcp result");
        let blocks = content_blocks(&result);
        assert_eq!(blocks[0]["text"], "window state");
        assert_eq!(blocks[1]["type"], "image");
        assert_eq!(blocks[1]["mimeType"], "image/png");
        tree.terminate();
        let _ = child.kill();
        let _ = child.wait();

        let mut child = spawn().expect("second fake server");
        let tree = ProcessTree::create().expect("job");
        tree.assign(&child).expect("assign");
        let error = run_mcp_call(&mut child, "click", &json!({}), &tree)
            .expect_err("isError maps to error");
        assert!(error.contains("background_occluded"));
        tree.terminate();
        let _ = child.kill();
        let _ = child.wait();
        let _ = std::fs::remove_dir_all(&script_dir);
    }
}


