"use strict";

// Droid for Windows Pi adapter.
// Spawns the bundled Pi CLI in RPC mode for one turn, translates Pi JSONL
// events to Droid adapter events on stdout, and enforces the turn watchdog.
// CommonJS so it runs directly with the bundled node.exe without a package type.

const { spawn } = require("node:child_process");
const fs = require("node:fs");

const STALL_MS = 300_000;
const EXIT_GRACE_MS = 5_000;
const MAX_STDERR_LINES = 20;

function parseArgs(argv) {
  const out = { piCli: "", model: "", thinking: "", sessionId: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === "--pi-cli") {
      out.piCli = value || "";
      i += 1;
    } else if (key === "--model") {
      out.model = value || "";
      i += 1;
    } else if (key === "--thinking") {
      out.thinking = value || "";
      i += 1;
    } else if (key === "--session-id") {
      out.sessionId = value || "";
      i += 1;
    }
  }
  return out;
}

function emit(event) {
  process.stdout.write(`${JSON.stringify(event)}\n`);
}

function sanitizeError(value) {
  if (typeof value !== "string") {
    return "The Pi runtime reported an error.";
  }
  let text = value.replace(/\s+/g, " ").trim();
  text = text.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [redacted]");
  text = text.replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{4,}\b/g, "[redacted]");
  text = text.replace(/([A-Za-z0-9_-]*(?:api[_-]?key|token|secret|password))(["']?\s*[:=]\s*)[^\s,;"']+/gi, "$1$2[redacted]");
  if (text.length > 500) {
    text = `${text.slice(0, 499).trimEnd()}…`;
  }
  return text.length > 0 ? text : "The Pi runtime reported an error.";
}

function argsObject(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function basename(pathValue) {
  if (!pathValue || typeof pathValue !== "string") {
    return "file";
  }
  const parts = pathValue.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || "file";
}

function describeTool(toolName, rawArgs) {
  const args = argsObject(rawArgs);
  const pathValue = args.path || args.file_path || "";
  if (toolName === "bash") {
    const command = args.command || "";
    return { name: "Bash", description: args.description || (command ? `Running ${String(command).slice(0, 80)}` : "Running a command"), args: { command } };
  }
  if (toolName === "powershell") {
    const command = args.command || "";
    return { name: "PowerShell", description: args.description || (command ? `Running ${String(command).slice(0, 80)}` : "Running a command"), args: { command } };
  }
  if (toolName === "read") {
    const image = /\.(png|jpe?g|webp|gif)$/i.test(String(pathValue));
    return { name: "Read", description: image ? "Looking at the image" : `Reading ${basename(pathValue)}`, args: { file_path: pathValue } };
  }
  if (toolName === "write") {
    return { name: "Write", description: `Writing ${basename(pathValue)}`, args: { file_path: pathValue } };
  }
  if (toolName === "edit") {
    return { name: "Edit", description: `Editing ${basename(pathValue)}`, args: { file_path: pathValue } };
  }
  if (toolName === "grep") {
    return { name: "Grep", description: "Searching files", args: args.pattern ? { pattern: args.pattern } : {} };
  }
  if (toolName === "find") {
    const pattern = args.pattern || args.glob || args.name;
    return { name: "Glob", description: "Searching files", args: pattern ? { pattern } : {} };
  }
  if (toolName === "ls") {
    return { name: "LS", description: `Listing ${basename(pathValue)}`, args: { path: pathValue } };
  }
  return { name: toolName || "tool", description: toolName ? `Using ${toolName}` : "Using a tool", args };
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options.piCli || !fs.existsSync(options.piCli)) {
    emit({ type: "error", message: "The Pi runtime CLI is missing or not staged." });
    emit({ type: "done", ok: false, error: "The Pi runtime CLI is missing or not staged." });
    process.exitCode = 1;
    return;
  }

  const piArgs = [options.piCli, "--mode", "rpc", "--provider", "droid-custom"];
  if (options.model) {
    piArgs.push("--model", options.model);
  }
  if (options.thinking) {
    piArgs.push("--thinking", options.thinking);
  }
  if (options.sessionId) {
    piArgs.push("--session-id", options.sessionId);
  }

  const child = spawn(process.execPath, piArgs, {
    env: process.env,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });

  let promptSent = false;
  let done = false;
  let error = null;
  let cancelled = false;
  let currentSegment = "";
  let committedText = "";
  let streamedText = "";
  let lastError = null;
  let aborted = false;
  void 0;
  let abortedMessage = null;
  let tentativeError = null;
  let sessionId = options.sessionId || "";
  const seenTools = new Set();
  const stderrLines = [];
  let stdoutBuffer = "";
  let stallTimer = null;
  let exitTimer = null;
  let exited = false;

  function finalize(ok, errorMessage, wasCancelled) {
    if (done) {
      return;
    }
    done = true;
    if (stallTimer) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
    const safeError = errorMessage ? sanitizeError(errorMessage) : null;
    if (!ok && safeError) {
      emit({ type: "error", message: safeError });
    }
    emit({
      type: "done",
      ok: Boolean(ok),
      cancelled: Boolean(wasCancelled),
      sessionId: sessionId || undefined,
      error: safeError || undefined,
    });
    if (!child.killed && !exited) {
      try {
        child.stdin.end();
      } catch {
        // stdin may already be closed.
      }
      exitTimer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // Process already exited.
        }
      }, EXIT_GRACE_MS);
      if (typeof exitTimer.unref === "function") {
        exitTimer.unref();
      }
    }
  }

  function resetStallTimer() {
    if (stallTimer) {
      clearTimeout(stallTimer);
    }
    if (done) {
      return;
    }
    stallTimer = setTimeout(() => {
      lastError = "Pi stopped answering";
      finalize(false, lastError, false);
      try {
        child.kill();
      } catch {
        // Already exited.
      }
    }, STALL_MS);
    if (typeof stallTimer.unref === "function") {
      stallTimer.unref();
    }
  }

  function announceSession(value) {
    if (typeof value === "string" && value.trim().length > 0 && value !== sessionId) {
      sessionId = value.trim();
      emit({ type: "session", sessionId });
    }
  }

  function announceTool(id, toolName, rawArgs) {
    if (typeof id === "string" && id.length > 0) {
      if (seenTools.has(id)) {
        return;
      }
      seenTools.add(id);
    }
    const described = describeTool(toolName || "", rawArgs);
    emit({
      type: "tool_start",
      id: id || null,
      name: described.name,
      description: described.description,
      args: described.args,
    });
  }

  function feed(ev) {
    if (!ev || typeof ev !== "object") {
      return;
    }
    announceSession(ev.sessionId);
    const type = ev.type;

    if (type === "response") {
      const command = ev.command;
      const id = ev.id;
      if (command !== undefined && command !== "prompt") {
        return;
      }
      if (command === undefined && id !== undefined && String(id) !== "1") {
        return;
      }
      const failure = ev.success === false || ev.error;
      if (failure) {
        const err = ev.error;
        let message = "The prompt failed";
        if (typeof err === "string") {
          message = err;
        } else if (err && typeof err === "object") {
          message = err.message || err.error || message;
        }
        error = sanitizeError(message);
        finalize(false, error, false);
        return;
      }
      const data = ev.data;
      if (data && typeof data === "object" && data.disposition === "handled") {
        finalize(true, null, false);
      }
      return;
    }

    if (type === "message_start") {
      if (ev.message && ev.message.role === "assistant") {
        currentSegment = "";
      }
      return;
    }

    if (type === "message_update") {
      const update = ev.assistantMessageEvent;
      if (update && update.type === "text_delta" && typeof update.delta === "string" && update.delta.length > 0) {
        currentSegment += update.delta;
        streamedText = committedText + currentSegment;
        emit({ type: "assistant_text", text: streamedText });
      }
      return;
    }

    if (type === "message_end") {
      const msg = ev.message;
      if (!msg || msg.role !== "assistant") {
        return;
      }
      announceSession(msg.sessionId);
      const content = Array.isArray(msg.content) ? msg.content : [];
      let finalText = "";
      for (const block of content) {
        if (!block || typeof block !== "object") {
          continue;
        }
        if (block.type === "text" && typeof block.text === "string") {
          finalText += block.text;
        } else if (block.type === "toolCall") {
          announceTool(block.id, block.name || "", block.arguments);
        }
      }
      if (finalText.trim().length > 0) {
        committedText = committedText.length > 0 ? `${committedText}\n\n${finalText}` : finalText;
        currentSegment = "";
        streamedText = committedText;
        emit({ type: "assistant_text", text: streamedText });
      }
      const stop = msg.stopReason;
      if (stop === "error") {
        tentativeError = msg.errorMessage || "The turn failed";
      } else if (stop === "aborted") {
        aborted = true;
        abortedMessage = msg.errorMessage || null;
      } else {
        tentativeError = null;
        aborted = false;
        abortedMessage = null;
      }
      return;
    }

    if (type === "tool_execution_start") {
      announceTool(ev.toolCallId, ev.toolName || "", ev.args);
      return;
    }

    if (type === "tool_execution_end") {
      emit({ type: "tool_end", id: ev.toolCallId || null, error: Boolean(ev.isError) });
      return;
    }

    if (type === "agent_settled") {
      if (ev.aborted === true || aborted) {
        error = tentativeError || abortedMessage || "The turn was aborted";
        finalize(false, error, false);
      } else if (tentativeError) {
        error = tentativeError;
        finalize(false, error, false);
      } else {
        finalize(true, null, false);
      }
      return;
    }

    if (type === "auto_retry_start") {
      emit({ type: "tool_start", id: null, name: "Retry", description: "Retrying the provider request", args: {} });
      return;
    }
  }

  function processStdout(chunk) {
    resetStallTimer();
    stdoutBuffer += chunk.toString("utf8");
    let newline = stdoutBuffer.indexOf("\n");
    while (newline !== -1) {
      let line = stdoutBuffer.slice(0, newline);
      stdoutBuffer = stdoutBuffer.slice(newline + 1);
      if (line.endsWith("\r")) {
        line = line.slice(0, -1);
      }
      newline = stdoutBuffer.indexOf("\n");
      if (line.trim().length === 0) {
        continue;
      }
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        continue;
      }
      feed(event);
    }
  }

  child.stdout.on("data", processStdout);
  child.stderr.on("data", (chunk) => {
    const lines = chunk.toString("utf8").split(/\r?\n/);
    for (const line of lines) {
      if (line.trim().length > 0) {
        stderrLines.push(line.trim());
        if (stderrLines.length > MAX_STDERR_LINES) {
          stderrLines.shift();
        }
      }
    }
  });

  function exitAdapter() {
    try {
      process.stdin.destroy();
    } catch {
      // stdin may already be closed.
    }
    process.stdout.write("", () => {
      process.exit(0);
    });
  }

  child.on("error", (err) => {
    error = `Could not start Pi: ${err && err.message ? err.message : "unknown error"}`;
    finalize(false, error, false);
    exitAdapter();
  });

  child.on("exit", (code, signal) => {
    exited = true;
    if (exitTimer) {
      clearTimeout(exitTimer);
      exitTimer = null;
    }
    if (stallTimer) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
    if (!done) {
      const codeValue = typeof code === "number" ? code : -1;
      if (aborted) {
        finalize(false, abortedMessage || tentativeError || "The turn was aborted", false);
      } else if (cancelled) {
        finalize(false, null, true);
      } else if (!promptSent) {
        finalize(false, "Pi ended before the prompt was sent", false);
      } else if (lastError) {
        finalize(false, lastError, false);
      } else {
        const tail = stderrLines.filter((line) => line.trim().length > 0);
        const message = tail.length > 0 ? tail[tail.length - 1] : codeValue !== 0 ? `Pi exited with code ${codeValue}` : "Pi ended before the turn finished";
        finalize(false, message, false);
      }
    }
    exitAdapter();
  });

  let stdinBuffer = "";
  process.stdin.on("data", (chunk) => {
    stdinBuffer += chunk.toString("utf8");
    let newline = stdinBuffer.indexOf("\n");
    while (newline !== -1) {
      const line = stdinBuffer.slice(0, newline).trim();
      stdinBuffer = stdinBuffer.slice(newline + 1);
      newline = stdinBuffer.indexOf("\n");
      if (line.length === 0) {
        continue;
      }
      let command;
      try {
        command = JSON.parse(line);
      } catch {
        continue;
      }
      if (command && command.type === "cancel") {
        if (!done) {
          cancelled = true;
          try {
            child.kill();
          } catch {
            // Already exited.
          }
          finalize(false, null, true);
        }
      } else if (command && command.type === "prompt" && !promptSent) {
        promptSent = true;
        const message = typeof command.message === "string" ? command.message : "";
        try {
          child.stdin.write(`${JSON.stringify({ id: "1", type: "prompt", message })}\n`);
        } catch (err) {
          finalize(false, `Could not send the prompt to Pi: ${err && err.message ? err.message : "unknown error"}`, false);
        }
      }
    }
  });
  process.stdin.on("end", () => {
    if (!done) {
      cancelled = true;
      try {
        child.kill();
      } catch {
        // Already exited.
      }
      finalize(false, "The prompt channel closed before the turn finished.", true);
    }
  });

  resetStallTimer();
}

main();
