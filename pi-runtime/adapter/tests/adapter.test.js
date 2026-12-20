"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const adapterPath = path.resolve(__dirname, "..", "adapter.js");
const mockPiPath = path.resolve(__dirname, "mock-pi.js");

function runAdapter(args, prompt, options = {}) {
  const child = spawn(
    process.execPath,
    [adapterPath, "--pi-cli", mockPiPath, "--model", "test-model", "--thinking", "off", "--session-id", "pi-test-session"],
    { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, ...(options.env || {}) } },
  );
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk.toString("utf8");
    if (typeof options.onStdout === "function") {
      options.onStdout(stdout, child);
    }
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
  });
  const done = new Promise((resolve) => {
    const watchdog = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // Process may already have exited.
      }
    }, 30000);
    child.on("close", (code) => {
      clearTimeout(watchdog);
      resolve({ code, stderr, events: parseEvents(stdout), raw: stdout });
    });
  });
  const promptLine = `${JSON.stringify({ type: "prompt", message: prompt })}\n`;
  if (typeof options.promptDelayMs === "number" && options.promptDelayMs > 0) {
    const timer = setTimeout(() => {
      try {
        child.stdin.write(promptLine);
      } catch {
        // The adapter may have already exited.
      }
    }, options.promptDelayMs);
    child.once("close", () => clearTimeout(timer));
  } else {
    child.stdin.write(promptLine);
  }
  return { child, done };
}

function parseEvents(stdout) {
  return stdout
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
}

function launchAdapter(extraEnv = {}) {
  const child = spawn(
    process.execPath,
    [adapterPath, "--pi-cli", mockPiPath, "--model", "test-model", "--thinking", "off", "--session-id", "pi-test-session"],
    { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, ...extraEnv } },
  );
  const events = [];
  let stdoutBuffer = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdoutBuffer += chunk;
    let newline = stdoutBuffer.indexOf("\n");
    while (newline !== -1) {
      const line = stdoutBuffer.slice(0, newline).trim();
      stdoutBuffer = stdoutBuffer.slice(newline + 1);
      newline = stdoutBuffer.indexOf("\n");
      if (line.length > 0) {
        events.push(JSON.parse(line));
      }
    }
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const waitForEvent = (predicate, timeoutMs = 10000) =>
    new Promise((resolve, reject) => {
      const deadline = Date.now() + timeoutMs;
      const tick = () => {
        const found = events.find(predicate);
        if (found) {
          resolve(found);
          return;
        }
        if (Date.now() >= deadline) {
          reject(new Error(`Timed out waiting for adapter event; events=${JSON.stringify(events)} stderr=${stderr}`));
          return;
        }
        setTimeout(tick, 10);
      };
      tick();
    });
  const done = new Promise((resolve) => {
    const watchdog = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // Already exited.
      }
    }, 30000);
    child.on("close", (code) => {
      clearTimeout(watchdog);
      resolve({ code, events, stderr });
    });
  });
  return { child, events, waitForEvent, done };
}

test("adapter translates Pi text deltas, tool activity, session id and completion", async () => {
  const { done } = runAdapter([], "hello tool");
  const result = await done;
  assert.equal(result.code, 0);
  const types = result.events.map((event) => event.type);
  assert.ok(types.includes("session"));
  assert.ok(result.events.some((event) => event.type === "assistant_text" && event.text.includes("Hello from Pi.")));
  assert.ok(result.events.some((event) => event.type === "tool_start" && event.name === "Read"));
  const final = result.events[result.events.length - 1];
  assert.equal(final.type, "done");
  assert.equal(final.ok, true);
  assert.equal(final.sessionId, "pi-mock-123456");
});

test("adapter translates provider errors and does not claim success", async () => {
  const { done } = runAdapter([], "please fail");
  const result = await done;
  assert.ok(result.events.some((event) => event.type === "error" && event.message.includes("401")));
  const final = result.events[result.events.length - 1];
  assert.equal(final.type, "done");
  assert.equal(final.ok, false);
});

test("adapter reports Pi process crashes as errors and ignores malformed lines", async () => {
  const crashed = await runAdapter([], "please crash").done;
  assert.ok(crashed.events.some((event) => event.type === "error"));
  const crashFinal = crashed.events[crashed.events.length - 1];
  assert.equal(crashFinal.type, "done");
  assert.equal(crashFinal.ok, false);

  const malformed = await runAdapter([], "malformed stream").done;
  const malformedFinal = malformed.events[malformed.events.length - 1];
  assert.equal(malformedFinal.type, "done");
  assert.equal(malformedFinal.ok, true);
  assert.ok(malformed.events.some((event) => event.type === "assistant_text" && event.text.includes("Hello from Pi.")));
});

test("adapter cancels an in-flight Pi turn and reports cancelled", async () => {
  let cancelSent = false;
  const { done } = runAdapter([], "slow response", {
    onStdout: (text, child) => {
      if (!cancelSent && text.includes('"assistant_text"') && text.includes('"Partial"')) {
        cancelSent = true;
        child.stdin.write(`${JSON.stringify({ type: "cancel" })}\n`);
      }
    },
  });
  const result = await done;
  assert.ok(cancelSent);
  assert.ok(result.events.some((event) => event.type === "assistant_text" && event.text === "Partial"));
  const final = result.events[result.events.length - 1];
  assert.equal(final.type, "done");
  assert.equal(final.cancelled, true);
});

test("adapter replays recorded Pi success and error fixtures", async () => {
  const success = await runAdapter([], "fixture-new").done;
  assert.equal(success.events[success.events.length - 1].ok, true);
  assert.equal(success.events[success.events.length - 1].sessionId, "pi-4f2c1a9b7d3e");
  assert.ok(success.events.some((event) => event.type === "tool_start" && event.name === "Bash"));
  assert.ok(success.events.some((event) => event.type === "assistant_text" && event.text.includes("PINEAPPLE-7319")));

  const failure = await runAdapter([], "fixture-error").done;
  const final = failure.events[failure.events.length - 1];
  assert.equal(final.type, "done");
  assert.equal(final.ok, false);
  assert.match(final.error, /401/);
});

test("adapter decodes split UTF-8 and keeps LF-only line framing", async () => {
  const result = await runAdapter([], "unicode split").done;
  const texts = result.events.filter((event) => event.type === "assistant_text").map((event) => event.text);
  assert.ok(texts.some((text) => text === "A😀B\u2028line"));
  assert.ok(!texts.some((text) => text.includes("\uFFFD")));
  assert.equal(result.events[result.events.length - 1].ok, true);
});

test("adapter keeps only the last bounded stderr logical line", async () => {
  const result = await runAdapter([], "stderrcap").done;
  const final = result.events[result.events.length - 1];
  assert.equal(final.ok, false);
  assert.equal(final.error, "z".repeat(300));
  assert.ok(!result.raw.includes("early noise"));

  const partial = await runAdapter([], "stderrpartial").done;
  const partialFinal = partial.events[partial.events.length - 1];
  assert.equal(partialFinal.ok, false);
  assert.equal(partialFinal.error, "partial diagnostic");
});

test("adapter maps Pi powershell tool calls for future broker integration", async () => {
  const result = await runAdapter([], "tool powershell").done;
  assert.ok(result.events.some((event) => event.type === "tool_start" && event.name === "PowerShell"));
  const final = result.events[result.events.length - 1];
  assert.equal(final.ok, true);
});

test("adapter stall watchdog aborts a silent turn and reports failure", async () => {
  const result = await runAdapter([], "slow response", { env: { DROID_PI_STALL_MS: "150" } }).done;
  const final = result.events[result.events.length - 1];
  assert.equal(final.type, "done");
  assert.equal(final.ok, false);
  assert.match(final.error, /stopped answering/i);
});

test("adapter routes a Pi stdin error through finalize and emits done", { timeout: 15000 }, async () => {
  const result = await runAdapter([], "hello", {
    env: { DROID_PI_TEST_STDIN_FAIL: "1" },
  }).done;
  const final = result.events[result.events.length - 1];
  assert.equal(final.type, "done");
  assert.equal(final.ok, false);
  assert.match(final.error, /Could not send the prompt to Pi: simulated EPIPE/i);
});

test("adapter waits for the host prompt handshake before spawning Pi", { timeout: 20000 }, async () => {
  const agentDir = fs.mkdtempSync(path.join(os.tmpdir(), "droid-adapter-handshake-"));
  const { child, waitForEvent, done } = launchAdapter({ PI_CODING_AGENT_DIR: agentDir });
  try {
    await waitForEvent((event) => event.type === "ready");
    assert.equal(fs.existsSync(path.join(agentDir, "pi.pid")), false);
    child.stdin.write(`${JSON.stringify({ type: "prompt", message: "hello tool" })}\n`);
    await waitForEvent((event) => event.type === "done");
    assert.equal(fs.existsSync(path.join(agentDir, "pi.pid")), true);
    const result = await done;
    assert.equal(result.code, 0);
    assert.equal(result.events[result.events.length - 1].ok, true);
  } finally {
    try {
      child.kill();
    } catch {
      // Already exited.
    }
    fs.rmSync(agentDir, { recursive: true, force: true });
  }
});

test("adapter rejects malformed initial host input with a terminal result", { timeout: 15000 }, async () => {
  const { child, waitForEvent, done } = launchAdapter();
  try {
    await waitForEvent((event) => event.type === "ready");
    child.stdin.write("this is not json\n");
    const finalEvent = await waitForEvent((event) => event.type === "done");
    assert.equal(finalEvent.type, "done");
    assert.equal(finalEvent.ok, false);
    assert.match(finalEvent.error, /Invalid startup command/i);
    const result = await done;
    assert.ok(result.events.some((event) => event.type === "error"));
  } finally {
    try {
      child.kill();
    } catch {
      // Already exited.
    }
  }
});

test("adapter cancels before startup without spawning Pi", { timeout: 15000 }, async () => {
  const agentDir = fs.mkdtempSync(path.join(os.tmpdir(), "droid-adapter-prestart-cancel-"));
  const { child, waitForEvent, done } = launchAdapter({ PI_CODING_AGENT_DIR: agentDir });
  try {
    await waitForEvent((event) => event.type === "ready");
    child.stdin.write(`${JSON.stringify({ type: "cancel" })}\n`);
    const finalEvent = await waitForEvent((event) => event.type === "done");
    assert.equal(finalEvent.type, "done");
    assert.equal(finalEvent.cancelled, true);
    assert.equal(fs.existsSync(path.join(agentDir, "pi.pid")), false);
    await done;
  } finally {
    try {
      child.kill();
    } catch {
      // Already exited.
    }
    fs.rmSync(agentDir, { recursive: true, force: true });
  }
});
