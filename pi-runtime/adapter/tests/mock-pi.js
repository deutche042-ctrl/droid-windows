"use strict";

// Deterministic mock of the Pi CLI RPC protocol for adapter tests.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const sessionId = "pi-mock-123456";
const fixtureDir = path.join(__dirname, "fixtures");

const agentDir = process.env.PI_CODING_AGENT_DIR || "";
if (agentDir) {
  try {
    fs.writeFileSync(path.join(agentDir, "pi.pid"), String(process.pid));
    if (process.env.MOCK_PI_SPAWN_CHILD === "1") {
      const descendant = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
        stdio: "ignore",
        windowsHide: true,
      });
      if (descendant.pid) {
        fs.writeFileSync(path.join(agentDir, "pi-child.pid"), String(descendant.pid));
      }
    }
  } catch {
    // Probe files are test-only; ignore write failures.
  }
}

function out(event) {
  process.stdout.write(`${JSON.stringify(event)}\n`);
}

function handlePrompt(command) {
  const message = String(command.message || "");
  if (message.includes("fixture-new")) {
    process.stdout.write(fs.readFileSync(path.join(fixtureDir, "pi-new.jsonl"), "utf8"));
    return;
  }
  if (message.includes("fixture-error")) {
    process.stdout.write(fs.readFileSync(path.join(fixtureDir, "pi-error.jsonl"), "utf8"));
    return;
  }
  if (message.includes("unicode")) {
    out({ type: "response", command: "prompt", success: true, data: { disposition: "started" } });
    out({ type: "message_start", message: { role: "assistant", content: [] } });
    const payload = `${JSON.stringify({
      type: "message_update",
      assistantMessageEvent: { type: "text_delta", delta: "A😀B\u2028line" },
    })}\n`;
    const bytes = Buffer.from(payload, "utf8");
    const emojiAt = bytes.indexOf(Buffer.from("😀", "utf8"));
    process.stdout.write(bytes.subarray(0, emojiAt + 2));
    setTimeout(() => {
      process.stdout.write(bytes.subarray(emojiAt + 2));
      out({
        type: "message_end",
        message: {
          role: "assistant",
          content: [{ type: "text", text: "A😀B\u2028line" }],
          stopReason: "stop",
          sessionId,
        },
      });
      out({ type: "agent_settled" });
    }, 20);
    return;
  }
  if (message.includes("stderrcap")) {
    out({ type: "response", command: "prompt", success: true, data: { disposition: "started" } });
    out({ type: "message_start", message: { role: "assistant", content: [] } });
    process.stderr.write(`early noise\n${"z".repeat(200)}`);
    setTimeout(() => {
      process.stderr.write(`${"z".repeat(200)}\n`);
      setTimeout(() => process.exit(4), 20);
    }, 20);
    return;
  }
  if (message.includes("stderrpartial")) {
    out({ type: "response", command: "prompt", success: true, data: { disposition: "started" } });
    out({ type: "message_start", message: { role: "assistant", content: [] } });
    process.stderr.write("partial diagnostic");
    setTimeout(() => process.exit(5), 20);
    return;
  }
  out({ type: "response", command: "prompt", success: true, data: { disposition: "started" } });
  if (message.includes("fail")) {
    out({ type: "message_start", message: { role: "assistant", content: [] } });
    out({
      type: "message_end",
      message: {
        role: "assistant",
        content: [{ type: "text", text: "Trying." }],
        stopReason: "error",
        errorMessage: "Provider returned 401: Invalid API key",
        sessionId,
      },
    });
    out({ type: "agent_settled" });
    return;
  }
  if (message.includes("slow")) {
    out({ type: "message_start", message: { role: "assistant", content: [] } });
    out({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "Partial" } });
    return;
  }
  if (message.includes("crash")) {
    out({ type: "message_start", message: { role: "assistant", content: [] } });
    out({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "Before crash" } });
    process.exit(3);
  }
  if (message.includes("malformed")) {
    process.stdout.write("this is not json\n");
  }
  out({ type: "message_start", message: { role: "assistant", content: [] } });
  out({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "Hello " } });
  out({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "from Pi." } });
  if (message.includes("tool")) {
    const isPowerShell = message.includes("powershell");
    const toolName = isPowerShell ? "powershell" : "read";
    const toolArgs = isPowerShell ? { command: "Get-Process" } : { path: "notes.txt" };
    out({
      type: "message_end",
      message: {
        role: "assistant",
        content: [{ type: "toolCall", id: "call_1", name: toolName, arguments: toolArgs }],
        stopReason: "toolUse",
        sessionId,
      },
    });
    out({ type: "tool_execution_start", toolCallId: "call_1", toolName, args: toolArgs });
    out({ type: "tool_execution_end", toolCallId: "call_1", toolName, isError: false });
  }
  out({
    type: "message_end",
    message: {
      role: "assistant",
      content: [{ type: "text", text: "Hello from Pi." }],
      stopReason: "stop",
      sessionId,
    },
  });
  out({ type: "agent_settled" });
}

let buffer = "";
process.stdin.on("data", (chunk) => {
  buffer += chunk.toString("utf8");
  let newline = buffer.indexOf("\n");
  while (newline !== -1) {
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    newline = buffer.indexOf("\n");
    if (!line) {
      continue;
    }
    let command;
    try {
      command = JSON.parse(line);
    } catch {
      continue;
    }
    if (command.type === "prompt") {
      handlePrompt(command);
    }
  }
});
process.stdin.on("end", () => {
  process.exit(0);
});
