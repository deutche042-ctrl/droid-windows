"use strict";

// Droid for Windows Pi adapter.
// Starts in a passive handshake state without spawning Pi. The first valid
// host prompt line starts the Pi CLI; the host sends it only after assigning
// the adapter to its Windows Job Object, so Pi inherits Job membership.
// Translates Pi JSONL events to Droid adapter events and enforces the watchdog.
// CommonJS so it runs directly with the bundled node.exe without a package type.

const { spawn } = require("node:child_process");
const fs = require("node:fs");

const DEFAULT_STALL_MS = 300_000;
const EXIT_GRACE_MS = 5_000;
const MAX_STDERR_CHARS = 300;

function resolveStallMs() {
  const raw = process.env.DROID_PI_STALL_MS;
  if (typeof raw === "string" && /^\d+$/.test(raw)) {
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 50 && value <= 3_600_000) {
      return value;
    }
  }
  return DEFAULT_STALL_MS;
}

function truncateChars(text, max) {
  const chars = Array.from(text);
  if (chars.length <= max) {
    return text;
  }
  return chars.slice(0, max).join("");
}

function parseArgs(argv) {
  const out = { piCli: "", model: "", thinking: "", sessionId: "", brokerExtension: "" };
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
    } else if (key === "--broker-extension") {
      out.brokerExtension = value || "";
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
  const stallMs = resolveStallMs();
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
  if (options.brokerExtension) {
    piArgs.push(
      "--no-extensions",
      "--no-mcp",
      "--no-skills",
      "--no-prompt-templates",
      "--no-themes",
      "--no-builtin-tools",
      "--extension",
      options.brokerExtension,
    );
  }

  let child = null;
  let promptSent = false;
  let done = false;
  let error = null;
  let cancelled = false;
  let currentSegment = "";
  let committedText = "";
  let streamedText = "";
  let lastError = null;
  let aborted = false;
  let abortedMessage = null;
  let tentativeError = null;
  let sessionId = options.sessionId || "";
  const seenTools = new Set();
  let stdoutBuffer = "";
  let stderrBuffer = "";
  let lastStderrLine = "";
  let stallTimer = null;
  let exitTimer = null;
  let exited = false;
  let adapterExited = false;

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
    if (child !== null && !child.killed && !exited) {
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

  function exitAdapter() {
    if (adapterExited) {
      return;
    }
    adapterExited = true;
    try {
      process.stdin.destroy();
    } catch {
      // stdin may already be closed.
    }
    process.stdout.write("", () => {
      process.exit(0);
    });
  }

  function resetStallTimer() {
    if (stallTimer) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
    if (done || child === null) {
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
    }, stallMs);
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
    stdoutBuffer += chunk;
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

  function recordStderrLine(raw) {
    const trimmed = raw.trim();
    if (trimmed.length > 0) {
      lastStderrLine = truncateChars(trimmed, MAX_STDERR_CHARS);
    }
  }

  function processStderr(chunk) {
    stderrBuffer += chunk;
    let newline = stderrBuffer.indexOf("\n");
    while (newline !== -1) {
      let line = stderrBuffer.slice(0, newline);
      stderrBuffer = stderrBuffer.slice(newline + 1);
      if (line.endsWith("\r")) {
        line = line.slice(0, -1);
      }
      recordStderrLine(line);
      newline = stderrBuffer.indexOf("\n");
    }
    if (stderrBuffer.length > MAX_STDERR_CHARS && !stderrBuffer.includes("\n")) {
      stderrBuffer = stderrBuffer.slice(0, MAX_STDERR_CHARS);
    }
  }

  function flushStderrPartial() {
    if (stderrBuffer.length > 0) {
      let line = stderrBuffer;
      if (line.endsWith("\r")) {
        line = line.slice(0, -1);
      }
      recordStderrLine(line);
      stderrBuffer = "";
    }
  }

  function attachChild(piChild) {
    piChild.stdout.setEncoding("utf8");
    piChild.stderr.setEncoding("utf8");
    piChild.stdout.on("data", processStdout);
    piChild.stderr.on("data", processStderr);
    piChild.stdin.on("error", (err) => {
      if (done) {
        return;
      }
      const message = `Could not send the prompt to Pi: ${err && err.message ? err.message : "unknown error"}`;
      finalize(false, message, false);
      try {
        piChild.kill();
      } catch {
        // Already exited.
      }
    });
    piChild.on("error", (err) => {
      error = `Could not start Pi: ${err && err.message ? err.message : "unknown error"}`;
      finalize(false, error, false);
      exitAdapter();
    });
    piChild.on("exit", (code) => {
      exited = true;
      if (exitTimer) {
        clearTimeout(exitTimer);
        exitTimer = null;
      }
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
      flushStderrPartial();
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
          const message = lastStderrLine.length > 0
            ? lastStderrLine
            : codeValue !== 0
              ? `Pi exited with code ${codeValue}`
              : "Pi ended before the turn finished";
          finalize(false, message, false);
        }
      }
      exitAdapter();
    });
  }

  function startPi() {
    if (child !== null) {
      return child;
    }
    exited = false;
    const spawned = spawn(process.execPath, piArgs, {
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    child = spawned;
    attachChild(spawned);
    resetStallTimer();
    return spawned;
  }

  function startPrompt(message, images) {
    if (promptSent || done) {
      return;
    }
    promptSent = true;
    let piChild;
    try {
      piChild = startPi();
    } catch (err) {
      finalize(false, `Could not start Pi: ${err && err.message ? err.message : "unknown error"}`, false);
      exitAdapter();
      return;
    }
    if (process.env.DROID_PI_TEST_STDIN_FAIL === "1") {
      piChild.stdin.emit("error", new Error("simulated EPIPE"));
      return;
    }
    try {
      const prompt = { id: "1", type: "prompt", message };
      if (Array.isArray(images) && images.length > 0) {
        prompt.images = images;
      }
      piChild.stdin.write(`${JSON.stringify(prompt)}\n`);
    } catch (err) {
      finalize(false, `Could not send the prompt to Pi: ${err && err.message ? err.message : "unknown error"}`, false);
      try {
        piChild.kill();
      } catch {
        // Already exited.
      }
    }
  }

  process.stdin.setEncoding("utf8");
  process.stdin.on("error", () => {
    if (!done) {
      cancelled = true;
      if (child !== null) {
        try {
          child.kill();
        } catch {
          // Already exited.
        }
        finalize(false, "The prompt channel closed before the turn finished.", true);
      } else {
        finalize(false, "The prompt channel closed before the turn finished.", true);
        exitAdapter();
      }
    }
  });

  let stdinBuffer = "";
  process.stdin.on("data", (chunk) => {
    stdinBuffer += chunk;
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
        if (child === null && !done) {
          finalize(false, "Invalid startup command received from host.", false);
          exitAdapter();
        }
        return;
      }
      if (command && command.type === "cancel") {
        if (!done) {
          cancelled = true;
          if (child !== null) {
            try {
              child.kill();
            } catch {
              // Already exited.
            }
            finalize(false, null, true);
          } else {
            finalize(false, null, true);
            exitAdapter();
          }
        }
      } else if (command && command.type === "prompt") {
        if (!promptSent) {
          const message = typeof command.message === "string" ? command.message : "";
          const images = Array.isArray(command.images) ? command.images : [];
          startPrompt(message, images);
        }
      } else if (child === null && !done) {
        finalize(false, "Invalid startup command received from host.", false);
        exitAdapter();
        return;
      }
    }
  });
  process.stdin.on("end", () => {
    if (!done) {
      cancelled = true;
      if (child !== null) {
        try {
          child.kill();
        } catch {
          // Already exited.
        }
        finalize(false, "The prompt channel closed before the turn finished.", true);
      } else {
        finalize(false, "The prompt channel closed before the turn finished.", true);
        exitAdapter();
      }
    }
  });

  emit({ type: "ready" });
}

main();
