// Droid-owned Pi extension: exposes only broker-owned tools to the model.
// Every tool call is sent to the Rust host loopback broker, which enforces
// canonical workspace roots, Full Access/Ask approval and process cleanup.
// This extension never receives provider keys or CUA driver paths/pipes.

const brokerUrl = String(process.env.DROID_BROKER_URL || "").replace(/\/+$/, "");
const brokerToken = String(process.env.DROID_BROKER_TOKEN || "");

async function callBroker(tool, args) {
  if (!brokerUrl || !brokerToken) {
    throw new Error("The Droid permission broker is unavailable for this turn.");
  }
  let response;
  try {
    response = await fetch(`${brokerUrl}/tool`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-droid-token": brokerToken,
      },
      body: JSON.stringify({ tool, args: args || {} }),
      // Approval may wait up to 120s and a desktop-control call up to 90s,
      // so the client deadline covers both plus margin.
      signal: AbortSignal.timeout(240000),
    });
  } catch (error) {
    throw new Error(`Droid broker request failed: ${error && error.message ? error.message : "network error"}`, { cause: error });
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Droid broker returned an invalid response.");
  }
  if (!payload || payload.ok !== true) {
    throw new Error(payload && typeof payload.error === "string" ? payload.error : "Droid tool failed.");
  }
  const content = Array.isArray(payload.content) ? payload.content : [];
  if (content.length === 0) {
    content.push({ type: "text", text: "Tool completed." });
  }
  return { content, details: { tool } };
}

function schema(properties, required) {
  return {
    type: "object",
    properties,
    required: required || [],
    additionalProperties: false,
  };
}

export default function droidBroker(pi) {
  const guidelines = [
    "Use droid_read_file, droid_write_file, droid_edit_file, droid_list_dir and droid_search_files to inspect or change files in the authorized workspace; do not only print commands or code as text.",
    "Use droid_run_command for PowerShell commands in the workspace when file tools are insufficient, and inspect the real exit code/stdout before claiming success.",
    "Use droid_desktop_control only for actual desktop interaction; observe state first and verify changes.",
    "If a protected action needs approval, wait for the user's decision; if denied, explain and choose another approach.",
  ];

  pi.registerTool({
    name: "droid_read_file",
    label: "Read file",
    description: "Read an authorized workspace file as text, or an image file as an image block.",
    promptSnippet: "Read a file inside the authorized workspace",
    promptGuidelines: guidelines,
    parameters: schema({ path: { type: "string", description: "Workspace-relative or authorized absolute path" } }, ["path"]),
    executionMode: "sequential",
    async execute(_toolCallId, params) {
      return callBroker("droid_read_file", { path: params.path });
    },
  });

  pi.registerTool({
    name: "droid_write_file",
    label: "Write file",
    description: "Create or overwrite an authorized workspace file with the supplied text.",
    promptSnippet: "Create or overwrite a file in the authorized workspace",
    promptGuidelines: guidelines,
    parameters: schema({
      path: { type: "string", description: "Workspace-relative or authorized absolute path" },
      content: { type: "string", description: "Full UTF-8 file content" },
    }, ["path", "content"]),
    executionMode: "sequential",
    async execute(_toolCallId, params) {
      return callBroker("droid_write_file", { path: params.path, content: params.content });
    },
  });

  pi.registerTool({
    name: "droid_edit_file",
    label: "Edit file",
    description: "Replace one exact snippet in an authorized workspace text file.",
    promptSnippet: "Edit an authorized workspace file by exact text replacement",
    promptGuidelines: guidelines,
    parameters: schema({
      path: { type: "string" },
      old_text: { type: "string" },
      new_text: { type: "string" },
    }, ["path", "old_text", "new_text"]),
    executionMode: "sequential",
    async execute(_toolCallId, params) {
      return callBroker("droid_edit_file", {
        path: params.path,
        old_text: params.old_text,
        new_text: params.new_text,
      });
    },
  });

  pi.registerTool({
    name: "droid_list_dir",
    label: "List directory",
    description: "List files and folders in an authorized workspace directory.",
    promptSnippet: "List an authorized workspace directory",
    promptGuidelines: guidelines,
    parameters: schema({ path: { type: "string", description: "Directory path; defaults to workspace root" } }),
    executionMode: "sequential",
    async execute(_toolCallId, params) {
      return callBroker("droid_list_dir", { path: params.path || "." });
    },
  });

  pi.registerTool({
    name: "droid_search_files",
    label: "Search files",
    description: "Search text files in the authorized workspace for a case-insensitive substring, with an optional filename glob.",
    promptSnippet: "Search authorized workspace files for text",
    promptGuidelines: guidelines,
    parameters: schema({
      pattern: { type: "string" },
      glob: { type: "string", description: "Optional filename glob such as *.ts" },
      path: { type: "string", description: "Optional starting directory" },
    }, ["pattern"]),
    executionMode: "sequential",
    async execute(_toolCallId, params) {
      return callBroker("droid_search_files", {
        pattern: params.pattern,
        glob: params.glob || "",
        path: params.path || ".",
      });
    },
  });

  pi.registerTool({
    name: "droid_run_command",
    label: "Run PowerShell",
    description: "Run a PowerShell command in the authorized workspace. Protected commands require user approval; output is capped and the process tree is terminated on timeout.",
    promptSnippet: "Run a PowerShell command in the authorized workspace",
    promptGuidelines: guidelines,
    parameters: schema({
      command: { type: "string", description: "PowerShell command" },
      timeout_seconds: { type: "number", description: "Optional timeout 1-120 seconds" },
    }, ["command"]),
    executionMode: "sequential",
    async execute(_toolCallId, params) {
      return callBroker("droid_run_command", {
        command: params.command,
        timeout_seconds: params.timeout_seconds || 60,
      });
    },
  });

  pi.registerTool({
    name: "droid_launch_app",
    label: "Launch application",
    description: "Launch a Windows application by executable path or app name.",
    promptSnippet: "Launch a Windows application",
    promptGuidelines: guidelines,
    parameters: schema({ app: { type: "string", description: "Executable path or application name" } }, ["app"]),
    executionMode: "sequential",
    async execute(_toolCallId, params) {
      return callBroker("droid_launch_app", { app: params.app });
    },
  });

  pi.registerTool({
    name: "droid_desktop_control",
    label: "Desktop control",
    description: "Use host-owned CUA desktop control: inspect/list windows and apps, capture window state, and perform allowlisted GUI actions. Take Control suspends this tool.",
    promptSnippet: "Inspect or control the Windows desktop through the Droid CUA broker",
    promptGuidelines: guidelines,
    parameters: schema({
      action: {
        type: "string",
        description: "One allowlisted CUA driver action: list_windows, list_apps, get_window_state, verify_state, zoom, click, double_click, right_click, scroll, type_text, press_key, hotkey, set_value, move_cursor, get_screen_size, get_cursor_position, check_permissions, health_report, get_guide, start_session, end_session. Batch/script, focus-change, display capture, clipboard and kill actions are not available.",
      },
      args: { type: "object", description: "Action arguments object", additionalProperties: true },
    }, ["action"]),
    executionMode: "sequential",
    async execute(_toolCallId, params) {
      return callBroker("droid_desktop_control", {
        action: params.action,
        args: params.args && typeof params.args === "object" ? params.args : {},
      });
    },
  });
}
