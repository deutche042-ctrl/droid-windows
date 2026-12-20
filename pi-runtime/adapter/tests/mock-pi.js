"use strict";

// Deterministic mock of the Pi CLI RPC protocol for adapter tests.
const sessionId = "pi-mock-123456";

function out(event) {
  process.stdout.write(`${JSON.stringify(event)}\n`);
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
    if (command.type !== "prompt") {
      continue;
    }
    const message = String(command.message || "");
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
      continue;
    }
    if (message.includes("slow")) {
      out({ type: "message_start", message: { role: "assistant", content: [] } });
      out({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "Partial" } });
      continue;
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
      out({
        type: "message_end",
        message: {
          role: "assistant",
          content: [{ type: "toolCall", id: "call_1", name: "read", arguments: { path: "notes.txt" } }],
          stopReason: "toolUse",
          sessionId,
        },
      });
      out({ type: "tool_execution_start", toolCallId: "call_1", toolName: "read", args: { path: "notes.txt" } });
      out({ type: "tool_execution_end", toolCallId: "call_1", toolName: "read", isError: false });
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
});
process.stdin.on("end", () => {
  process.exit(0);
});
