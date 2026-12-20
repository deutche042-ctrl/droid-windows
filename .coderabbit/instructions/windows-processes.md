---
id: windows-processes
paths:
  - "src-tauri/**"
  - "**/*.rs"
  - "**/*.ps1"
  - "**/*.bat"
  - "**/*.cmd"
  - "scripts/**"
  - "pi-runtime/**"
---

Review Windows process management in the Rust host, Node adapter, and build
scripts against `WINDOWS_ARCHITECTURE.md` sections 4.2–4.4, 5.2, 8, and 10 and
`docs/audit/windows_platform_ci.md:141,142`.

- **Ownership:** the Rust host owns process spawning (`AgentHost`, `Pi
  runtime`, `cua_broker`, native tools). Do not reintroduce `su`, WSL, `proot`,
  Android shell commands, `cmd /c start`, or shell-string command construction
  for app-owned processes. Prefer Tauri `bundle.resources` plus Rust
  `std::process::Command` over `bundle.externalBin` sidecars so the webview is
  never granted shell-execute permission
  (`WINDOWS_ARCHITECTURE.md:196-205,430-432`).
- **Job Objects and cleanup:** every spawned adapter, Pi, and CUA child belongs
  to a Job Object with kill-on-close. Terminate the process tree on stop, stall,
  lease expiry, and host exit. Windows has no POSIX process group/SIGTERM
  assumption: use job-object tree termination and, where supported, a polite
  close before hard termination. Flag any path that can orphan `node.exe`, Pi,
  or `cua-driver` processes, leak pipes/handles, or leave per-run directories
  behind (`WINDOWS_ARCHITECTURE.md:149,156-157,358`).
- **No console windows:** spawn `node.exe` and the driver with
  `CREATE_NO_WINDOW` (or the documented equivalent) so the GUI app never flashes
  console windows (`WINDOWS_ARCHITECTURE.md:344`).
- **Arguments and paths:** pass executable and arguments separately; never
  interpolate user, agent, or page-controlled text into a shell string. Quote
  and validate Windows paths, reject traversal, and keep agent paths inside the
  Droid workspace unless a rule explicitly allows otherwise
  (`WINDOWS_ARCHITECTURE.md:201,218,430-437`).
- **Pipes and protocol:** drain stdout continuously to avoid backpressure; parse
  Pi RPC JSONL on LF only (never split on U+2028/U+2029); write one prompt line;
  keep stdin ordered; after `agent_settled`, close stdin and **start the 5 s
  shutdown deadline while continuing to drain stdout concurrently**; if the
  deadline expires, terminate the tree, then complete result emission and
  run-directory cleanup; apply the 300 s no-output stall watchdog; emit a
  `result` and delete the run directory on every failure path; keep only the
  last non-blank stderr line (max 300 chars)
  (`WINDOWS_ARCHITECTURE.md:155,355-358`).
- **Bundled runtime only:** resolve Node, Pi, adapter, and driver from the Tauri
  resource directory. Never run `npm`, `npx`, `apk`, remote installers, `pi
  update`, or version/catalog network checks at runtime. Set `PI_OFFLINE=1` and
  `PI_SKIP_VERSION_CHECK=1`; isolate `PI_CODING_AGENT_DIR` per run; set
  `PI_CODING_AGENT_SESSION_DIR` to persistent app data; exclude the CUA driver
  directory and broker environment from `PATH`/env; inject the provider key only
  through the child environment when configured (`WINDOWS_ARCHITECTURE.md:327-351`).
- **No elevation:** children run with the standard-user token in the
  interactive session; do not add admin manifests, services, or elevated
  startup/task entries. Per-user startup or scheduled tasks must be
  non-elevated (`WINDOWS_ARCHITECTURE.md:431,552`).
- Verify failure-path tests exist for spawn errors, timeouts, stall kills, job
  termination, pipe closure, and leftover cleanup; flag changes without them.
