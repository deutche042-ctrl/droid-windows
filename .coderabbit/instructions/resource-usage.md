---
id: resource-usage
paths:
  - "src-tauri/**"
  - "src/**"
  - "pi-runtime/**"
  - "scripts/**"
  - ".github/workflows/**"
---

Review resource usage, lifecycle, and background behavior against
`WINDOWS_ARCHITECTURE.md` sections 4, 6.3, 8, 11, and 15 and
`docs/audit/windows_platform_ci.md:187-197`.

- **Bounded background work:** start the CUA daemon only when a run needs it
  and stop it on exit; keep per-user, non-elevated tray/startup behavior; do not
  add a Windows service, global daemon, or elevated autostart task
  (`WINDOWS_ARCHITECTURE.md:148,164-166,552`).
- **Timers and warm processes:** preserve the Android-parity lifecycle timers
  for the warm adapter (warm usable 150 s, hold 10 min, lease every 60 s, lease
  for 150 s, exit within 30 s) and release idle voice models (~3 min); use
  cancellable timers and explicit cleanup so stopped/deleted chats do not keep
  timers, processes, or handles alive (`WINDOWS_ARCHITECTURE.md:153,157,273`).
- **Backpressure and caps:** drain child stdout continuously without unbounded
  buffering; cap stored stderr (last non-blank line, max 300 chars), provider
  model-list responses (4 MB), shown files (25 MB each), attachments (100 MB),
  and page payloads. Enforce HTTP timeouts and manual redirect allowlists; do
  not add analytics, crash uploads, CUA telemetry, or indefinite network retry
  loops (`WINDOWS_ARCHITECTURE.md:155,219,289,338,545`).
- **Avoid polling and busy loops:** prefer event-driven IPC and I/O. Throttle
  Live Workspace capture/frame requests; never stream frames or upload them to
  models/telemetry. Any periodic poll must have an interval, backoff, and a
  clear stop condition (`WINDOWS_ARCHITECTURE.md:415`).
- **Logs and audit growth:** use size- and age-bounded rotating logs and a
  content-free CUA audit log; provide user-facing clear/export and clear audit
  on "remove app data"; never log screenshots, typed text, page content,
  conversation bodies, or secrets (`WINDOWS_ARCHITECTURE.md:203,452-455`).
- **Cleanup:** delete per-run agent directories at turn end; remove shown files,
  stills, app folders, notifications, and scheduled wake-ups with chat deletion;
  flush pending store writes, deny pending approvals, stop the CUA daemon, and
  terminate child trees on exit (`WINDOWS_ARCHITECTURE.md:158-164,288`).
- **CI cost and honesty:** keep jobs on pinned `windows-2025`, with existing
  `timeout-minutes`, least-privilege permissions, and gated app jobs; do not add
  paid larger runners, self-hosted runners on user PCs, or heavy jobs without
  explicit need. Standard Windows runners are free for this public repo; larger
  runners and cloud VMs are paid and must be justified (`ci.yml:3-16,54-146`;
  `docs/audit/windows_platform_ci.md:196,262-264`).
- **No fabricated performance claims:** installed size and runtime memory/CPU
  of bundled Node + Pi + `cua-driver` and page webviews have not been measured
  (`WINDOWS_ARCHITECTURE.md:611`). Ask for a benchmark or measurement when a
  change claims a resource improvement; flag unbounded buffers, leaks,
  repeated expensive work per render, or missing cancellation.
