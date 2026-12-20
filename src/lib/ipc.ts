import { invoke } from "@tauri-apps/api/core";

/**
 * Typed bridge to the Rust host.
 *
 * Command names and payload shapes match the Tauri commands declared in the
 * Windows host crate (see WINDOWS_ARCHITECTURE.md §5.2-5.3, §11):
 * - `app_info` -> AppInfo
 * - `health_check` -> HealthStatus
 * - `log_frontend_event` (level, event, message) -> Result<(), String>
 */

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  phase: string;
}

export interface HealthStatus {
  status: "ok" | "degraded";
  application: string;
  logDirectory: string;
  logWritable: boolean;
}

export type FrontendLogLevel = "debug" | "info" | "warn" | "error";

export function getAppInfo(): Promise<AppInfo> {
  return invoke<AppInfo>("app_info");
}

export function checkHealth(): Promise<HealthStatus> {
  return invoke<HealthStatus>("health_check");
}

export function logFrontendEvent(level: FrontendLogLevel, event: string, message: string): Promise<void> {
  return invoke<void>("log_frontend_event", { level, event, message });
}

const GENERIC_ERROR_MESSAGE = "The Droid host returned an unexpected error.";
const MAX_ERROR_LENGTH = 160;

/**
 * Redaction rules applied before any IPC error text reaches the UI or a log.
 * Mirrors the host-side redaction posture (WINDOWS_ARCHITECTURE.md §11):
 * credentials, tokens and key assignments never survive formatting.
 */
const SECRET_REPLACEMENTS: ReadonlyArray<{ readonly pattern: RegExp; readonly replacement: string }> = [
  { pattern: /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, replacement: "$1 [redacted]" },
  { pattern: /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{4,}\b/g, replacement: "[redacted]" },
  {
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|AKIA[0-9A-Z]{12,})\b/g,
    replacement: "[redacted]",
  },
  { pattern: /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, replacement: "[redacted]" },
  {
    // Quoted values (including JSON) keep their quotes; the key may be a
    // compound identifier such as DROID_PROVIDER_API_KEY or client_secret.
    pattern:
      /([A-Za-z0-9_-]*(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|authorization))(["']?\s*[:=]\s*)(["'])[^"']*\3/gi,
    replacement: "$1$2$3[redacted]$3",
  },
  {
    pattern:
      /([A-Za-z0-9_-]*(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|authorization))(["']?\s*[:=]\s*)((?:Bearer|Basic)\s+)?[^\s,;"']+/gi,
    replacement: "$1$2$3[redacted]",
  },
  { pattern: /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+(?::[^\s/@]*)?@/gi, replacement: "$1[redacted]@" },
];

function stripControlCharacters(value: string): string {
  let result = "";
  for (const char of value) {
    const codePoint = char.codePointAt(0) ?? 0;
    result += codePoint < 0x20 || codePoint === 0x7f ? " " : char;
  }
  return result;
}

function sanitizeErrorMessage(raw: string): string {
  let text = stripControlCharacters(raw);
  for (const { pattern, replacement } of SECRET_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }
  text = text.replace(/\s+/g, " ").trim();
  if (text.length > MAX_ERROR_LENGTH) {
    text = `${text.slice(0, MAX_ERROR_LENGTH - 1).trimEnd()}\u2026`;
  }
  return text;
}

/**
 * Convert an unknown IPC rejection into a short, safe, single-line message.
 *
 * Only strings and Error messages are considered. Arbitrary objects are never
 * serialized or "dumped"; they map to a generic message. Secret-like values,
 * control characters and over-long text are removed so raw host errors cannot
 * leak credentials or internal detail into the DOM.
 */
export function formatIpcError(error: unknown): string {
  let raw: string | null = null;
  if (typeof error === "string") {
    raw = error;
  } else if (error instanceof Error) {
    raw = error.message;
  }

  if (raw === null) {
    return GENERIC_ERROR_MESSAGE;
  }

  const safe = sanitizeErrorMessage(raw);
  if (safe.length === 0 || /^\[redacted\]$/i.test(safe)) {
    return GENERIC_ERROR_MESSAGE;
  }
  return safe;
}
