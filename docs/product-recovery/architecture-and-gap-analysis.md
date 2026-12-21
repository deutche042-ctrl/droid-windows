# Product Recovery — Architecture and Gap Analysis

Date: 2026-12-21  
Recovery branch: `product-recovery/windows-polish` (stacked on `phase-3/pi-runtime`, PR #4; PR #4 is open/unmerged and targets `main`)  
References inspected: Android Droid (`C:\Users\Mahmoud\Desktop\phoneagent`, read-only), `elie222/rakazo` (`main`, Apache-2.0), and `deutche042-ctrl/droid-windows` (`phase-3/pi-runtime` at `d829705d90888015c7ae7a3778262058c3a5bbb0`).

## 1. Architecture decision

**Decision: Option A — keep Tauri 2 + Rust + React/TypeScript and port the Android Droid experience and required capabilities, selectively reusing proven Rakazo patterns without importing Rakazo's Electron/API/Docker architecture or its source tree wholesale.**

**Architecture approval boundary (explicit product-owner instruction):** Droid for Windows remains the primary product and repository; Droid Android remains the primary product identity/UI/mascot/behavior reference; Rakazo is an engineering reference only. Option C (migration/rebase onto Rakazo's architecture) is **not authorized** and was not executed. Preserving the existing Tauri/Rust/React, Pi runtime, DPAPI/origin-bound provider storage, atomic storage and Job Object foundation has priority; any architectural replacement must be presented with evidence for explicit user approval first. No Docker, server infrastructure or unnecessary runtime dependency is introduced.

| Criterion | A. Keep Tauri/Rust + port Droid experience | B. Selectively reuse Rakazo patterns/components | C. Rebase on Rakazo desktop |
|---|---|---|---|
| Features gained now | Full control of Droid mascot, Android design, existing Pi runtime, DPAPI, origin binding, atomic storage, Job Object ownership | Proven UX patterns for model capability fields, composer drop/paste, avatar motion/gaze, approval cards | Broad existing product surface, but built around remote API/billing/bots/cloud computers |
| Rewrite required | Port UI/animation + broker tools/attachments/settings (this recovery) | Must still adapt patterns to Tauri IPC and Droid types | Would replace Rust host, storage, Pi runtime, security model, installer, and tests |
| Runtime weight | Low: WebView2 + Tauri + bundled Node/Pi; no Docker/server; fits i5-3470, 12 GB RAM, HDD | Low if patterns only | High: Electron + Node/API/Postgres/Docker local stack |
| Windows compatibility | Already validated on GitHub `windows-2025`; NSIS installed-layout check exists | Patterns are platform-neutral; native desktop paths need Tauri adaptation | Rakazo local computer requires Docker; unacceptable for lightweight requirement |
| Security | Preserves DPAPI, credential-origin binding, Job Objects, startup handshake, atomic storage; extend with permission broker | Reuse conceptual approval/lease patterns; no new runtime | Regresses/rewrites all proven Phase 3 security work |
| Licensing | GPL-3.0 project; original Android assets retained under project license/attribution | Apache-2.0 only if code copied; preserve NOTICE; we reuse patterns and write Droid code | Large Apache-2.0 import plus many transitive dependencies |
| Maintenance | Medium: own small focused UI/tool layer on existing foundation | Low incremental cost | Very high: fork divergence and heavy stack |
| Compatibility with hardware | Best: no Electron/Docker/Postgres, 30 fps Canvas mascot with visibility pause | Same | Poor |

**Rakazo reuse decision:** reuse **implementation patterns** only — per-model capability fields (context, max tokens, vision flag, thinking level), composer drag/paste attachment handling, approval/lease concepts, and motion visibility hooks. No Rakazo source code was copied in this recovery; if code is later copied, add Apache-2.0 `NOTICE`/attribution and verify transitive licenses. Do not introduce Docker, Electron, a local server stack, or cloud accounts.

## 2. Stage 1 comparison and gap matrix

| Area | Android Droid (reference) | Current Windows (before recovery) | Product gap / root cause |
|---|---|---|---|
| Branding/icon | Exact adaptive icon in `res/drawable/ic_launcher_foreground.xml` (peeking Dash on periwinkle gradient), `ic_logo.xml`, `ic_splash.xml` | Generic 32/128/ICO placeholder files in `src-tauri/icons/`; static CSS `.brand-mark` / `.dash-mark` | Wrong brand identity; replace executable/installer/window/sidebar/About/favicon assets from exact Android vector geometry |
| Mascot | Animated spring rig + feelings (`Dash.kt:118-223`, `DashRig` 277-573, drawing 839-1106) | `DashMark.tsx` static pill with CSS eyes; comment admits animation deferred | No personality/life: no blink, breathing, look, antenna follow-through, hop, thinking/working/call states |
| UI architecture/design | Dark quiet neutrals + periwinkle call color (`Theme.kt:44-98`), big Dash speech/activity rows (`Kit.kt:205-275`), user right-aligned bubbles with asymmetric corners, assistant answers as open Markdown, step timelines (`ChatScreen.kt:263-337,459-478`) | Generic sidebar + topbar + boxed chat bubbles + role labels + static starter cards (`src/components/ChatView.tsx`, `MessageItem.tsx`, `global.css`) | Static/generic visual hierarchy, wrong spacing/surfaces, no mascot-led empty/activity states |
| Composer | Lavender pill, attachment tray with real thumbnails, type/send/stop controls (`ChatScreen.kt:486-553`), Android attachment import/metadata (`Attachments.kt`) | Basic textarea + chips; no drag/drop, no paste, no previews (`Composer.tsx`) | Attachments are metadata only; drag/drop produces errors because no handlers; no multimedia UX |
| Attachment transport | Files copied to app storage, attached to user message, passed to engine | `pi_runtime.rs:943-955` builds only `"Attached files: names"`; `store.rs` metadata; no bytes/data URL reach Pi | **Root cause:** actual file bytes/image content never reach Pi. `prompt` line has no `images`; Pi supports `images: [{type:"image",data,mimeType}]` (Pi `docs/rpc-commands.md`) |
| Image/vision | Images displayed; Pi receives image content | No image blocks; `provider.rs:351` always declares `"input": ["text","image"]` for every model | False vision capability claim and no image delivery; add real base64/image capability metadata and validation |
| Tools/execution | Pi/droid-engine has tools + broker/permission concepts; Android tools active | `provider.rs:393-398` sets `"defaultTools": []`; no broker; Pi can only print commands as text | **Root cause of commands-as-text:** model is offered no executable tools. Fix with Droid-owned Pi extension tools + host permission broker, not enabling raw built-ins |
| Thinking config | Per-model thinking levels, reasoning switch, API wire type and fetched model limits (`SetupScreen.kt:855-1048`) | Single global `thinking_levels` + selected level; UI exposes all 7 levels regardless of model; selected model overrides global list; no vision flag | Capability mismatch; user cannot express per-model thinking map; unsupported levels appear available |
| Providers | Custom OpenAI-compatible provider form with fetch/discovered models/wire type/limits; one active provider UI in Android | One active provider generation; good DPAPI/origin transaction foundation; one crude modal, no profile list | Need multi-profile metadata UX while preserving transactional generations and DPAPI origin binding |
| Settings | Full screens: theme, provider/model, reasoning, memory, voice, etc. (`SettingsScreen.kt`, `SetupScreen.kt`) | Only Provider setup modal; no settings pages | Missing detailed working settings and permission controls |
| CUA | Android desktop/screen automation through host bridge | No production CUA runtime; only Phase 0 docs; installed `cua-driver 0.73.3` verified on user machine via `where`/`--version`/`mcp --help`/`list-tools` | No desktop-control broker, no Take Control, no screenshots/actions exposed to Pi |
| Pi runtime foundation | — | Strong: Tauri/Rust, DPAPI, origin binding, provider generations, MoveFileExW atomic storage, Job Object ownership, startup handshake, streaming/cancel, NSIS installed check | Preserve; build product capabilities on top |

## 3. Root-cause detail with file references

- **Static mascot:** `src/components/DashMark.tsx:1-16` renders only a CSS pill/eyes; Android `Dash.kt:118-223` defines 26 feelings and `Dash.kt:277-573` the spring rig; `Dash.kt:880-1047` draws the character.
- **Attachments are fake:** `src/lib/chat/types.ts` `ChatAttachment` has id/name/size/kind only; `src/components/Composer.tsx` `handleFiles` drops `File` objects after metadata; `src-tauri/src/pi_runtime.rs:943-955` adds filenames to prompt text only; no `base64`/`images` field reaches Pi RPC.
- **Pi cannot act:** `src-tauri/src/provider.rs:393-398` sets `defaultTools: []`; adapter has no extension loading; Android `Runner.kt`/`droid-engine` expose real tools. Pi custom tools can be loaded with `--extension` and call a host broker (`docs/extensions.md:2211-2312`, `docs/cli.md:123-130,190-207`).
- **Thinking model mismatch:** `provider.rs:313-334` uses global `config.thinking_levels` for selected model; `ProviderSetup.tsx` renders all `THINKING_LEVELS`; `ProviderModel` has no `image` field; `provider.rs:351` hardcodes image input. Pi `models.json` supports `thinkingLevelMap`, `input`, `contextWindow`, `maxTokens` per model (`docs/models-configuration.md`).
- **Limited provider/settings surface:** `ProviderSetup.tsx` is a single form; no Settings pages; no persisted app settings for permission mode/workspace roots/theme defaults.
- **Drag/drop error:** `Composer.tsx` has file input only; no `onDragOver`/`onDrop` on chat/composer; dropping a file on WebView navigates/default-handles instead of attaching.

## 4. Required UI and animation assets

- Exact Droid launcher icon: derive Windows PNG/ICO from Android `ic_launcher_background.xml` + `ic_launcher_foreground.xml` (periwinkle field, peeking Dash, antenna/eyes); apply to `src-tauri/icons/{32x32.png,128x128.png,icon.ico}`, Tauri window icon, installer, About, sidebar, favicon (`public/droid-mark.svg`).
- In-app Dash logo: SVG path matching `ic_logo.xml` for compact brand use; animated Dash Canvas for empty/chat/activity/approval states.
- Mascot animation: TypeScript port of Dash spring/life-state subset (IDLE, THINKING, WORKING, FOCUSED, HAPPY/CONTENT, CONFUSED/OOPS, NEEDS_YOU, STOPPED; plus working/typing/reading states), with blink, breath, glance/scan, antenna spring/follow-through, hop/nod/squish/poke, glow/call rings. Canvas 2D, device-pixel-ratio aware, IntersectionObserver + `document.hidden` pause, 30 fps slow loop/idle rest, reduced-motion respect, no WebGL/3D dependency.
- Visual tokens: retain Android palette tokens in `global.css` (already matching Theme.kt dark palette) and refine surfaces/elevation/radii/typography/spacing to Android screenshot direction.

## 5. Functional defect register (recovery targets)

1. Wrong/generic icon and static branding.
2. Static non-animated mascot, no state-driven activity.
3. Generic shell/sidebar/chat/message/composer presentation.
4. Metadata-only attachments; no bytes to Pi; no images/vision; no persistence/cleanup.
5. Drag-and-drop/paste unsupported and can error/navigate WebView.
6. Pi has no tools; model prints commands; no permission broker/approval.
7. CUA not integrated; no desktop control, lease, or Take Control.
8. Thinking configuration not per-model; unsupported levels presented; no image capability metadata.
9. Single crude provider form; no multi-profile management; no detailed settings pages.
10. Pi stall/command-only diagnostics need explicit terminal/activity events and tests.

## 6. Implementation sequence (four sequential stages)

1. **Stage 1 (this document):** grounded audit, architecture decision.
2. **Stage 2:** branding/icons, animated Dash, full visual redesign, composer drag/drop/paste/previews, visual QA scaffolding.
3. **Stage 3:** attachments end-to-end + real image blocks; Pi broker extension + Rust permission broker (Full Access/Ask + approvals), real file/search/command/app/CUA tools; per-model thinking/vision config; multi-provider/settings UX; stall diagnostics; tests.
4. **Stage 4:** real workflow/E2E/visual/performance validation, NSIS installed readiness, final CI on exact HEAD, new stacked PR, honest report.

## 7. Hardware, runtime, packaging constraints

- Target machine: Intel i5-3470, 12 GB RAM, Quadro K620 2 GB, HDD, Windows 10 IoT Enterprise LTSC 21H2.
- Keep Tauri/WebView2 + bundled Node 26.15.1 + Pi 1.10.0; no Electron, Docker, server, database, always-running daemon beyond turn process.
- Mascot animation must pause when hidden/offscreen, use low-frequency idle updates, and avoid heavy GPU effects.
- Preserve existing Phase 3 security/durability: DPAPI CurrentUser, origin binding, transactional provider generations, MoveFileExW atomic writes, Job Objects, startup handshake, cancellation/cleanup, installed NSIS verification.
- All builds/tests on GitHub-hosted `windows-2025`; no local toolchains/Docker installed on user PC.

## 8. Current limitations before implementation

- PR #4 is still open/unmerged; this branch is stacked on `phase-3/pi-runtime` and its PR must target `phase-3/pi-runtime` until PR #4 merges.
- No real paid-provider acceptance tests in CI; use deterministic local mock endpoints and actual Pi CLI.
- CUA driver 0.73.3 is installed on the user machine and was only inspected via CLI/help; automated CUA behavioral verification needs a hosted-runner-capable driver or explicit live-session test, and no driver binary is committed to avoid unlicensed/bloated artifacts.
- Full Android voice/notifications/pages/memory parity is outside this recovery; this recovery targets the Droid visual identity, real chat/tools/attachments/images, CUA broker, providers/thinking, settings, and packaged Windows beta readiness.
