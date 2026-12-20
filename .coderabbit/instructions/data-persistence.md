---
id: data-persistence
paths:
  - "src-tauri/**"
  - "src/**"
  - "pi-runtime/**"
---

Review storage, settings, credentials, and migration changes against
`WINDOWS_ARCHITECTURE.md` sections 6, 7, and 8.3 and `PORTING_DECISIONS.md`
(ADR-008).

- **Roots:** machine-local, non-roaming data belongs under
  `%LOCALAPPDATA%\Droid\` (conversations, sessions, attachments, models,
  caches, logs, audit, WebView2 data, agent workspace). Small non-secret user
  preferences belong in `%APPDATA%\Droid\settings.json`. Do not store app data
  in the installation directory or add implicit cloud sync/telemetry; Android
  disabled backup/transfer so Windows data stays local
  (`WINDOWS_ARCHITECTURE.md:255-261`).
- **No secrets in files:** provider keys belong only in Windows Credential
  Manager or DPAPI-protected files (`%LOCALAPPDATA%\Droid\secrets\`). Never in
  `settings.json`, conversation JSON, `later.json`, `provider.json`, per-run
  `models.json`, logs, audit, error strings, or argv. `provider.json` keeps a
  key reference/has-key flag. Provider snapshots keep immutable generations,
  atomic pointer replacement, and old-generation retention for in-flight
  readers (`WINDOWS_ARCHITECTURE.md:267-268,276-279,295-315`).
- **Preserved JSON formats:** keep the conversation JSON schema (conversations,
  messages, attachments, `PageInfo`, engine, flags), `later.json`,
  `provider.json`/`provider.current`, and `droid` reply JSON. On load,
  `running=true` conversations become an `"Interrupted"` message and are saved;
  unknown message kinds are skipped; unreadable files are preserved as `.bad`
  before replacement and never silently discarded
  (`WINDOWS_ARCHITECTURE.md:145,162-166,265-281`).
- **Atomic writes on Windows:** write temp file, flush, and replace using
  explicit Windows replace semantics (`ReplaceFileW` or `MoveFileEx` with
  replace), not an assumed POSIX `rename`. Keep conversation writes debounced
  (~1500 ms) with an immediate save on results, and make `later.json`, reply
  files, and provider pointer updates atomic. A half-written or truncated file
  must not be treated as valid state (`WINDOWS_ARCHITECTURE.md:267,269,281`).
- **Limits and cleanup:** shown files ≤25 MB each, attachments ≤100 MB,
  provider model-list response ≤4 MB, page size limits unchanged. Deleting a
  chat stops the run, forgets the engine session, and removes attachments,
  page/app files, stills, notifications, and scheduled wake-ups; delete-all
  loops this; "remove app data" requires explicit confirmation and refuses while
  chats run (`WINDOWS_ARCHITECTURE.md:288-289`).
- **No duplicate store:** state stays file-based (JSON plus content-free JSONL
  audit/log files), not a relational database. Memory remains the single
  canonical file set under `%LOCALAPPDATA%\Droid\agent\home\.claude\...`; Pi
  uses the generated `AGENTS.md` memory-index view and broker-owned memory tool
  on that same store; do not add a second Droid memory database or silently
  empty the learned section (`docs/architecture/memory_compatibility.md`).
- **Migration and import:** preserve the ability to read Android-exported
  conversation JSON without loss; no automatic migration from an Android device
  is defined. Any schema change or import path must be explicit, versioned,
  backup/`.bad`-safe, tested on synthetic fixtures, and must never silently
  overwrite or drop user data (`WINDOWS_ARCHITECTURE.md:291`).
- **ACLs:** apply restrictive per-user ACLs to provider/credential material and
  per-run agent directories; delete per-run directories at turn end. Flag any
  non-atomic write, path traversal, lost `.bad` recovery, format change without
  migration, or secret stored outside Credential Manager/DPAPI
  (`WINDOWS_ARCHITECTURE.md:287`).
