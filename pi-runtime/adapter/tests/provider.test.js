"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");

const providerPath = path.resolve(__dirname, "..", "provider.js");

function runProvider(mode, config, apiKey) {
  return new Promise((resolve) => {
    const env = { ...process.env };
    delete env.DROID_PROVIDER_API_KEY;
    if (apiKey) {
      env.DROID_PROVIDER_API_KEY = apiKey;
    }
    const child = spawn(process.execPath, [providerPath, mode], { stdio: ["pipe", "pipe", "pipe"], env });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("close", (code) => {
      let parsed = null;
      try {
        parsed = JSON.parse(stdout.trim());
      } catch {
        parsed = null;
      }
      resolve({ code, stdout, stderr, parsed });
    });
    child.stdin.end(JSON.stringify(config));
  });
}

test("provider helper discovers models over credential-free localhost HTTP", async () => {
  const server = http.createServer((request, response) => {
    assert.equal(request.method, "GET");
    assert.equal(request.url, "/v1/models");
    assert.equal(request.headers.authorization, undefined);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ data: [{ id: "model-b" }, { id: "model-a", context_length: 8192 }] }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    const baseUrl = `http://127.0.0.1:${address.port}/v1`;
    const result = await runProvider("models", { baseUrl });
    assert.equal(result.code, 0);
    assert.equal(result.parsed.ok, true);
    assert.deepEqual(result.parsed.models.map((model) => model.id), ["model-a", "model-b"]);
  } finally {
    server.close();
  }
});

test("provider helper rejects HTTP with a key and requires HTTPS", async () => {
  const result = await runProvider("models", { baseUrl: "http://example.com/v1" }, "sk-secret-test-key");
  assert.equal(result.parsed.ok, false);
  assert.match(result.parsed.error, /HTTPS/i);
  assert.ok(!result.stdout.includes("sk-secret-test-key"));
});

test("provider helper reports network and malformed response failures", async () => {
  const server = http.createServer((request, response) => {
    if (request.url === "/bad-json/models") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end("this is not json");
      return;
    }
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: { message: "not found" } }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    const malformed = await runProvider("models", { baseUrl: `http://127.0.0.1:${address.port}/bad-json` });
    assert.equal(malformed.parsed.ok, false);

    const missing = await runProvider("models", { baseUrl: `http://127.0.0.1:${address.port}/v1` });
    assert.equal(missing.parsed.ok, false);
  } finally {
    server.close();
  }

  const offline = await runProvider("models", { baseUrl: "http://127.0.0.1:1/v1" });
  assert.equal(offline.parsed.ok, false);
});

test("provider helper aborts oversized streaming responses at the 4 MB cap", async () => {
  let sent = 0;
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    const chunk = Buffer.alloc(64 * 1024, 0x61);
    const timer = setInterval(() => {
      if (sent >= 6 * 1024 * 1024) {
        clearInterval(timer);
        response.end();
        return;
      }
      sent += chunk.byteLength;
      if (!response.write(chunk)) {
        response.once("drain", () => {});
      }
    }, 1);
    response.on("close", () => clearInterval(timer));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    const result = await runProvider("models", { baseUrl: `http://127.0.0.1:${address.port}/v1` });
    assert.equal(result.parsed.ok, false);
    assert.match(result.parsed.error, /4 MB/i);
  } finally {
    server.close();
  }
});

test("provider helper tests a selected model and rejects a missing model", async () => {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ data: [{ id: "selected-model" }, { id: "other-model" }] }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    const baseUrl = `http://127.0.0.1:${address.port}/v1`;
    const success = await runProvider("test", { baseUrl, model: "selected-model" });
    assert.equal(success.parsed.ok, true);
    assert.match(success.parsed.message, /selected-model/);

    const missing = await runProvider("test", { baseUrl, model: "missing-model" });
    assert.equal(missing.parsed.ok, false);
    assert.match(missing.parsed.error, /not found/i);
  } finally {
    server.close();
  }
});
