"use strict";

// Droid for Windows provider helper. Runs under the bundled Node runtime so
// provider HTTP/TLS uses Node's built-in https stack. API keys are passed only
// in DROID_PROVIDER_API_KEY and never written to stdout/stderr.

const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

function output(value) {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

function sanitizeError(value, apiKey) {
  let text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "Provider request failed.";
  if (apiKey && apiKey.length > 0) {
    text = text.split(apiKey).join("[redacted]");
  }
  text = text.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [redacted]");
  text = text.replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{4,}\b/g, "[redacted]");
  text = text.replace(/([A-Za-z0-9_-]*(?:api[_-]?key|token|secret|password))(["']?\s*[:=]\s*)[^\s,;"']+/gi, "$1$2[redacted]");
  if (text.length > 300) {
    text = `${text.slice(0, 299).trimEnd()}…`;
  }
  return text.length > 0 ? text : "Provider request failed.";
}

function validateBaseUrl(raw, hasKey) {
  let url;
  try {
    url = new URL(String(raw || "").trim());
  } catch {
    throw new Error("Provider base URL is not a valid URL.");
  }
  if (url.username || url.password) {
    throw new Error("Provider base URL must not contain embedded credentials.");
  }
  const host = url.hostname.toLowerCase();
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  if (url.protocol === "https:") {
    return url;
  }
  if (url.protocol === "http:" && local && !hasKey) {
    return url;
  }
  if (url.protocol === "http:" && hasKey) {
    throw new Error("Plain HTTP is not allowed when an API key is supplied; use HTTPS.");
  }
  throw new Error("Provider base URL must use HTTPS (plain HTTP is allowed only for credential-free localhost).");
}

function joinUrl(base, path) {
  const baseText = base.replace(/\/+$/, "");
  return `${baseText}${path}`;
}

async function readLimited(response) {
  if (!response.body || typeof response.body.getReader !== "function") {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_RESPONSE_BYTES) {
      throw new Error("Provider response exceeded the 4 MB limit.");
    }
    return new TextDecoder("utf-8").decode(buffer);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        try {
          await reader.cancel();
        } catch {
          // The stream may already be closed.
        }
        throw new Error("Provider response exceeded the 4 MB limit.");
      }
      chunks.push(value);
    }
  } catch (err) {
    try {
      await reader.cancel();
    } catch {
      // The stream may already be closed.
    }
    throw err;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Already released.
    }
  }
  const buffer = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(buffer);
}

async function fetchProvider(urlText, init, apiKey) {
  const hasKey = Boolean(apiKey);
  let current = validateBaseUrl(urlText, hasKey);
  let currentInit = { ...init };
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    const response = await fetch(current.toString(), {
      ...currentInit,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirect === MAX_REDIRECTS) {
        throw new Error("Provider redirect limit exceeded.");
      }
      const next = new URL(location, current);
      const nextValidated = validateBaseUrl(next.toString(), hasKey);
      if (nextValidated.origin !== current.origin) {
        throw new Error("Provider redirected to a different origin; refusing to send credentials or follow the redirect.");
      }
      current = nextValidated;
      currentInit = { ...currentInit };
      continue;
    }
    return response;
  }
  throw new Error("Provider redirect limit exceeded.");
}

function parseModels(json) {
  const raw = Array.isArray(json) ? json : json && Array.isArray(json.data) ? json.data : json && Array.isArray(json.models) ? json.models : null;
  if (!raw) {
    throw new Error("Provider model list response was not in a recognized format.");
  }
  const models = [];
  for (const item of raw) {
    if (typeof item === "string" && item.trim().length > 0) {
      models.push({ id: item.trim(), name: item.trim() });
      continue;
    }
    if (!item || typeof item !== "object") {
      continue;
    }
    const id = typeof item.id === "string" ? item.id : typeof item.name === "string" ? item.name : "";
    if (id.trim().length === 0) {
      continue;
    }
    const model = { id: id.trim(), name: typeof item.name === "string" && item.name.trim().length > 0 ? item.name.trim() : id.trim() };
    const context = item.context_window || item.context_length || item.contextWindow;
    if (typeof context === "number" && Number.isFinite(context) && context > 0) {
      model.contextWindow = Math.floor(context);
    }
    const maxTokens = item.max_output_tokens || item.max_tokens || item.maxTokens;
    if (typeof maxTokens === "number" && Number.isFinite(maxTokens) && maxTokens > 0) {
      model.maxTokens = Math.floor(maxTokens);
    }
    models.push(model);
  }
  models.sort((left, right) => left.id.localeCompare(right.id));
  return models;
}

async function run() {
  const mode = process.argv[2] || "";
  const apiKey = process.env.DROID_PROVIDER_API_KEY || "";
  process.stdin.setEncoding("utf8");
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
  }
  let config;
  try {
    config = JSON.parse(input || "{}");
  } catch {
    output({ ok: false, error: "Provider configuration was not valid JSON." });
    return;
  }

  try {
    const baseUrl = String(config.baseUrl || "");
    const hasKey = apiKey.length > 0;
    validateBaseUrl(baseUrl, hasKey);
    const headers = { Accept: "application/json" };
    if (hasKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const endpoint = joinUrl(baseUrl, "/models");
    const response = await fetchProvider(endpoint, { method: "GET", headers }, apiKey);
    const body = await readLimited(response);
    if (!response.ok) {
      let detail = "";
      try {
        const parsed = JSON.parse(body);
        detail = parsed && parsed.error && typeof parsed.error === "object" ? parsed.error.message || "" : typeof parsed.error === "string" ? parsed.error : "";
      } catch {
        detail = "";
      }
      throw new Error(`Provider returned HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
    }
    let json;
    try {
      json = JSON.parse(body);
    } catch {
      throw new Error("Provider model list was not valid JSON.");
    }
    const models = parseModels(json);
    if (mode === "test") {
      const model = typeof config.model === "string" ? config.model.trim() : "";
      if (model.length > 0 && models.length > 0 && !models.some((item) => item.id === model)) {
        throw new Error(`Model "${model}" was not found in the provider model list.`);
      }
      output({ ok: true, models, message: model.length > 0 ? `Connection succeeded and model "${model}" is listed.` : "Connection succeeded." });
      return;
    }
    output({ ok: true, models });
  } catch (err) {
    output({ ok: false, error: sanitizeError(err && err.message ? err.message : String(err), apiKey) });
  }
}

run().catch((err) => {
  output({ ok: false, error: sanitizeError(err && err.message ? err.message : String(err), process.env.DROID_PROVIDER_API_KEY || "") });
  process.exitCode = 1;
});
