"use strict";

// Actual pinned Pi CLI + portable Node + local credential-free OpenAI-compatible
// mock endpoint end-to-end integration test. Run by CI after staging the
// bundled runtime (DROID_E2E_RUNTIME_ROOT=resources/pi-runtime).

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const adapterPath = path.resolve(__dirname, "..", "adapter.js");
const brokerExtensionPath = path.resolve(__dirname, "..", "droid-broker.ts");
const runtimeRoot = process.env.DROID_E2E_RUNTIME_ROOT
  ? path.resolve(process.env.DROID_E2E_RUNTIME_ROOT)
  : "";

function mockServer(mode, onRequest) {
  let timer = null;
  const server = http.createServer((request, response) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      if (onRequest) {
        onRequest(request, body);
      }
      if (request.method === "GET" && request.url.endsWith("/models")) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ object: "list", data: [{ id: "mock-model", object: "model" }] }));
        return;
      }
      if (request.method !== "POST" || !request.url.endsWith("/chat/completions")) {
        response.writeHead(404, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: { message: "not found" } }));
        return;
      }
      let parsed = {};
      try {
        parsed = JSON.parse(body || "{}");
      } catch {
        parsed = {};
      }
      if (parsed.stream === false) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({
          id: "chatcmpl-mock",
          object: "chat.completion",
          created: 1700000000,
          model: "mock-model",
          choices: [{ index: 0, message: { role: "assistant", content: "Hello from mock." }, finish_reason: "stop" }],
        }));
        return;
      }
      response.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      const chunk = (delta, finish) => `data: ${JSON.stringify({
        id: "chatcmpl-mock",
        object: "chat.completion.chunk",
        created: 1700000000,
        model: "mock-model",
        choices: [{ index: 0, delta, finish_reason: finish }],
      })}\n\n`;
      response.write(chunk({ role: "assistant", content: "Hello " }, null));
      if (mode === "hang") {
        timer = setInterval(() => {
          try {
            response.write(": keep-alive\n\n");
          } catch {
            // Connection closed.
          }
        }, 500);
        response.on("close", () => {
          if (timer) {
            clearInterval(timer);
            timer = null;
          }
        });
        return;
      }
      response.write(chunk({ content: "from mock." }, null));
      response.write(chunk({}, "stop"));
      response.end("data: [DONE]\n\n");
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function prepareRuntimeDir(port) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "droid-pi-e2e-"));
  const agentDir = path.join(root, "agent");
  const sessionDir = path.join(root, "sessions");
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(agentDir, { recursive: true });
  fs.mkdirSync(sessionDir, { recursive: true });
  fs.mkdirSync(workspace, { recursive: true });
  fs.writeFileSync(
    path.join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "droid-custom": {
          baseUrl: `http://127.0.0.1:${port}/v1`,
          api: "openai-completions",
          apiKey: "droid",
          models: [{
            id: "mock-model",
            name: "Mock Model",
            reasoning: false,
            contextWindow: 8192,
            maxTokens: 1024,
            input: ["text"],
            thinkingLevelMap: {
              off: "none",
              minimal: null,
              low: null,
              medium: null,
              high: null,
              xhigh: null,
              max: null,
            },
          }],
        },
      },
    }),
  );
  fs.writeFileSync(
    path.join(agentDir, "settings.json"),
    JSON.stringify({
      defaultTools: [
        "droid_read_file",
        "droid_write_file",
        "droid_edit_file",
        "droid_list_dir",
        "droid_search_files",
        "droid_run_command",
        "droid_launch_app",
        "droid_desktop_control",
      ],
    }),
  );
  fs.writeFileSync(path.join(agentDir, "AGENTS.md"), "You are a test assistant.");
  return { root, agentDir, sessionDir, workspace };
}

function runActualAdapter(port, dirs, prompt, options = {}) {
  const nodeExe = process.execPath;
  const cliPath = path.join(
    runtimeRoot,
    "node_modules",
    "@earendil-works",
    "pi-coding-agent",
    "dist",
    "bundle",
    "cli.js",
  );
  const env = { ...process.env };
  delete env.DROID_PROVIDER_API_KEY;
  Object.assign(env, {
    PI_CODING_AGENT_DIR: dirs.agentDir,
    PI_CODING_AGENT_SESSION_DIR: dirs.sessionDir,
    PI_OFFLINE: "1",
    PI_SKIP_VERSION_CHECK: "1",
    PI_SELF_UPDATE_COMMAND: "droid-update-disabled",
  });
  const child = spawn(
    nodeExe,
    [
      adapterPath,
      "--pi-cli", cliPath,
      "--model", "mock-model",
      "--thinking", "off",
      "--session-id", "droid-e2e-session",
      "--broker-extension", brokerExtensionPath,
    ],
    { cwd: dirs.workspace, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
  );
  let stdout = "";
  let stderr = "";
  const events = [];
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
    let newline = stdout.indexOf("\n");
    while (newline !== -1) {
      const line = stdout.slice(0, newline).trim();
      stdout = stdout.slice(newline + 1);
      newline = stdout.indexOf("\n");
      if (line.length > 0) {
        const event = JSON.parse(line);
        events.push(event);
        if (typeof options.onEvent === "function") {
          options.onEvent(event, child);
        }
      }
    }
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const done = new Promise((resolve) => {
    child.on("close", (code) => resolve({ code, events, stderr }));
  });
  child.stdin.write(`${JSON.stringify({ type: "prompt", message: prompt })}\n`);
  return { done };
}

test("actual Pi CLI streams a turn through the adapter to the local mock provider", { timeout: 60000 }, async (t) => {
  if (!runtimeRoot) {
    t.skip("DROID_E2E_RUNTIME_ROOT is not set");
    return;
  }
  const requests = [];
  const { server, port } = await mockServer("stream", (request, body) => {
    requests.push({ method: request.method, url: request.url, authorization: request.headers.authorization, body });
  });
  const dirs = prepareRuntimeDir(port);
  try {
    const result = await runActualAdapter(port, dirs, "hello actual pi").done;
    const doneEvent = result.events[result.events.length - 1];
    assert.equal(doneEvent.type, "done");
    assert.equal(doneEvent.ok, true, `agent stderr: ${result.stderr}`);
    assert.ok(result.events.some((event) => event.type === "assistant_text" && event.text.includes("Hello from mock.")));
    assert.ok(requests.some((item) => item.method === "POST" && item.url === "/v1/chat/completions"));
    for (const item of requests) {
      assert.ok(
        item.authorization === undefined || item.authorization === "Bearer droid",
        `unexpected authorization header: ${item.authorization}`,
      );
    }
    const chatRequest = requests.find((item) => item.method === "POST" && item.url === "/v1/chat/completions");
    const body = chatRequest ? JSON.parse(chatRequest.body || "{}") : {};
    const toolNames = (body.tools || []).map((tool) => tool.function && tool.function.name).filter(Boolean);
    assert.ok(toolNames.includes("droid_read_file"), `missing broker tools: ${JSON.stringify(toolNames)}`);
    assert.ok(toolNames.includes("droid_run_command"), `missing command tool: ${JSON.stringify(toolNames)}`);
    assert.ok(!toolNames.includes("bash"), "built-in bash must stay disabled");
    assert.ok(!toolNames.includes("read"), "built-in read must stay disabled");
    assert.equal(process.env.DROID_PROVIDER_API_KEY, undefined);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dirs.root, { recursive: true, force: true });
  }
});

test("actual Pi CLI turn cancels through the adapter and reports cancelled", { timeout: 60000 }, async (t) => {
  if (!runtimeRoot) {
    t.skip("DROID_E2E_RUNTIME_ROOT is not set");
    return;
  }
  let cancelSent = false;
  const { server, port } = await mockServer("hang");
  const dirs = prepareRuntimeDir(port);
  try {
    const result = await runActualAdapter(port, dirs, "hang please", {
      onEvent: (event, child) => {
        if (!cancelSent && event.type === "assistant_text" && event.text.includes("Hello")) {
          cancelSent = true;
          child.stdin.write(`${JSON.stringify({ type: "cancel" })}\n`);
        }
      },
    }).done;
    assert.ok(cancelSent, "expected an assistant_text event before cancel");
    const doneEvent = result.events[result.events.length - 1];
    assert.equal(doneEvent.type, "done");
    assert.equal(doneEvent.cancelled, true, `agent stderr: ${result.stderr}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dirs.root, { recursive: true, force: true });
  }
});
