---
id: error-handling
paths:
  - "src/**"
  - "src-tauri/**"
  - "pi-runtime/**"
---

Review error handling and failure reporting against
`WINDOWS_ARCHITECTURE.md` sections 4, 8.4, 9.3–9.4, 11, and 14.2 and
`docs/audit/cua_integration.md`.

- **No silent failures:** every run failure path emits a final `result`, cleans
  up the per-run directory, and terminates child processes. Capture the last
  non-blank stderr line (max 300 chars) for diagnostics. Startup marks
  left-over `running=true` chats as `"Interrupted"`; lease expiry reports
  `{"type":"droid","op":"closed"}` and exits; a WebView2 renderer crash
  re-syncs from stored Rust state (`WINDOWS_ARCHITECTURE.md:145,157-159,358`).
- **Truthful outcomes:** report UAC cancellation, broker denial, CUA refusals
  (`background_unavailable`, `background_occluded`, `background_uipi_blocked`,
  `foreground_unavailable`), unverified action effects, and stopped/interrupted
  runs exactly as such—never as success. Emergency stop and Take Control do not
  undo already-executed actions. Do not fake UAC dialogs or auto-retry a
  refusal, foreground escalation, or UAC cancellation through another channel
  (`WINDOWS_ARCHITECTURE.md:409,413-415,542,556`).
- **Redaction:** never log, return to the UI, or include in crash/error output
  API keys, tokens, cookies, authorization headers, request bodies containing
  keys, screenshots, typed text, page contents, conversation transcripts,
  voiceprints, or raw environment blocks. Redact provider/model-list error
  strings. CUA audit entries are content-free; logs are structured and rotated
  (`WINDOWS_ARCHITECTURE.md:203,311-315,452-454`).
- **Safe boundaries:** Rust commands validate all IPC inputs and return typed,
  user-safe errors rather than internal stack traces, secrets, or host paths to
  the webview or agent pages. Page-origin/CSP/bridge failures stay isolated from
  the main UI. Escape/avoid shell interpolation; handle spawn failures, bad
  paths, denied permissions, missing bundled resources, and version mismatch
  with clear messages (`WINDOWS_ARCHITECTURE.md:195,211-220,535-545`).
- **Robustness:** no empty catches or silently swallowed errors; no
  `unwrap()`/`expect()`/`panic!` on recoverable external input in Rust; handle
  rejected promises in the frontend and surface error states accessibly
  (`role="alert"`). Timeouts, size caps, and SHA-256 mismatches fail closed and
  never leave partial/atomic-swapped data behind
  (`WINDOWS_ARCHITECTURE.md:219,273,289,495`).
- **Cancellation and races:** preserve stop-before-pid handling, ordered queue
  clearing, ordered stdin writes, and deterministic watchdog/tree termination.
  Do not leak processes, handles, or run directories if a turn fails midway
  (`WINDOWS_ARCHITECTURE.md:156-157,355-358`).
- Require tests for representative error paths: recorded Pi error stream
  (`pi-error.jsonl`), missing runtime/resource, malformed config, corrupted
  conversation `.bad` recovery, denied approval, refused CUA action, stall
  watchdog, and redaction of error strings (`WINDOWS_ARCHITECTURE.md:359`;
  `docs/audit/windows_platform_ci.md:64`).
