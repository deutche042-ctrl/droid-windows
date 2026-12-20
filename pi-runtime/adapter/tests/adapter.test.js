"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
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
    child.on("close", (code) => {
      resolve({ code, stderr, events: parseEvents(stdout), raw: stdout });
    });
  });
  child.stdin.write(`${JSON.stringify({ type: "prompt", message: prompt })}\n`);
  return { child, done };
}

function parseEvents(stdout) {
  return stdout
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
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
