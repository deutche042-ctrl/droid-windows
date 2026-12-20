# Permissions, Approval, Settings, and Security Boundaries Audit

Date: 2026-12-20
Scope: permissions and approval logic, "Full Access" vs "Ask" modes, global/per-conversation/per-task overrides, sensitive-action detection, confirmation UI, settings screens and persisted preferences, Android permissions and security boundaries, and emergency-stop/control mechanisms in the Droid Android app, as the source of truth for the Windows port.

Reference source: `<android-reference>` (read-only). Unless stated otherwise, every path and line number below is relative to that directory. This was a **static audit**: I read Kotlin, XML, shell, Python helper, manifest, and resource files; I did not build, install, run, or test the Android app, and I did not modify the reference repository. Claims about behavior inside external CLIs (`claude`, `codex`, `opencode`, `pi`) or inside Android itself are marked as **not verified** where the repository does not contain that behavior. No check named by the ask exists in this repository; no check is reported as passed.

Evidence note: the working-tree reference HEAD reported by the earlier audit was `345d42c` (`docs/audit/starting_state.md:10`). I read the current checkout; line numbers are from that checkout.

---

## Summary (for document writers and implementers)

- **The Android app has no "Full Access / Ask" permission-mode system, no per-conversation or per-task approval settings, and no sensitive-action classifier.** The engines are launched to run autonomously: Codex gets `--dangerously-bypass-approvals-and-sandbox` (`app/src/main/assets/setup/bin/droid-engine:335-336`), OpenCode gets `--auto` with the source comment "no permission prompts (nobody to answer)" (`droid-engine:401`), Pi is launched in RPC mode without any Droid-side approval hook and receives no approval policy from Droid (`droid-engine:565-573, 953-981`), and Claude gets `--tools Bash,Read,Write,Edit,Grep,Glob,WebSearch,WebFetch` plus a `settings.json` allow-list for all of them (`app/src/main/assets/setup/bin/phone-agent:163-165`; `app/src/main/assets/setup/settings.json:1-6`). The only "approval" behavior is prompt-level in `system.md`/`CLAUDE.md` ("If it's unclear who or what I mean, ask me first") and the agent voluntarily using `droid dash needs_you`, `droid show --wait`, or `droid notify --wait`. Neither is enforced by the app.
- **The closest Android analogue to "Full Access" is the global privilege channel `Access.ROOT` vs `Access.ADB`** (root through `su`/chroot, or the shell user through Wireless debugging/proot), selected globally in Setup and persisted in `setup` SharedPreferences (`Setup.kt:83-84, 86-104, 188-201, 298-313`; `SetupScreen.kt:574-580`). It is a privilege source, not an approval policy; there is no "Ask" channel, and the agent has no per-action gate between the two.
- **All settings are global** (`Prefs.kt:105-215`). A conversation stores only its title/session/messages/flags/engine (`Store.kt:44-59`), and a run stores process/state only (`Runner.kt:155-188`); neither has a permission or approval field. The only per-conversation behavior is a fixed engine (`Store.kt:57-58`; `Runner.kt:669`) and "Not now" (`Prefs.kt:149-163`), neither of which is a permission override. Model/reasoning changes apply to every chat from its next message (`app/src/main/res/values/strings_settings.xml:102-106`).
- **Sensitive-action detection does not exist.** The app contains no tool-call filter, no command denylist, no destructive-command classifier, and no `PreToolUse` hook except a screenshot hook on `Read` (`phone-agent:158-160`). What does exist is a set of platform/UI boundaries: hidden-display redirection for `am`/`input`/`monkey`/`cmd` (`app/src/main/assets/setup/android-guard:1-68`), WebView origin/CSP/tap gates (`PageView.kt:164-182, 235-250, 309-341, 398-404`), lock-screen authentication on notification actions (`Notify.kt:30-35, 187, 192`), lock-screen gating in the assistant (`Assistant.kt:176-204, 248-268`), and refusing `open:` links that would resolve to Droid itself (`PageView.kt:666-708`). These are isolation/consent boundaries for presentation and identity; none classifies an agent command as safe or unsafe.
- **The confirmation UI is only for owner-initiated destructive/local actions**: deleting a chat, deleting all chats, removing Droid's Linux, discarding/forgetting an instruction or memory note, deleting a voiceprint, and the voice-download prompt. All go through one `ConfirmDialog` action-sheet component (`Components.kt:146-164`). Agent-triggered commands are not confirmed: a notification button `run:COMMAND` runs on the owner's tap with no second prompt (`Notify.kt:244-253`), and a page `droid.run(command)` runs on the owner's tap within a 15-second grace window with no second prompt (`PageView.kt:168-176, 299, 323-340`; `Surfaces.kt:111-137`).
- **Android permissions span the usual runtime set plus privileged self-grants that have no Windows equivalent.** Runtime prompts exist for notifications (`MainActivity.kt:299-300, 358-363`), microphone/camera (`Voice.kt:266-288`; `Attachments.kt:125-150`; `Assistant.kt:210-217, 286-290, 316`), and local-network discovery on API 37+ (`SetupScreen.kt:224-251`; `AdbHelper.kt:40-42`). By contrast, overlay, exact-alarm, and `WRITE_SECURE_SETTINGS` are granted by Droid itself as root or the shell user via `appops set` / `pm grant` (`Surfaces.kt:170-177`; `Later.kt:148-164`; `AdbHelper.kt:47-52, 320-329`), and Setup changes global Android settings (`settings put global adb_enabled 1`, `adb_allowed_connection_time 0`, `settings put secure assist_screenshot_enabled`, `cmd role add-role-holder`, `cmd deviceidle whitelist`) (`AdbHelper.kt:320-329`; `Setup.kt:630-652`; `install.sh:117-119`). These are the areas that must **not** be translated into silent Windows elevation.
- **Emergency stop is per run, not global.** The chat top bar Stop button (`MainActivity.kt:515-517`; `Kit.kt:188-198`), the assistant panel Stop button (`Assistant.kt:395`), and the notification Stop/Close actions (`AgentService.kt:208-213, 229-268`) all call `Runner.stop` (`Runner.kt:318-348`), which marks the run `Stopped` and kills the `phone-agent` pid (`Runner.kt:342, 347`; `Backend.kt:377-380`). If the app is killed/frozen, a 150-second lease lets the run end by itself (`Runner.kt:35-36, 591-608`; `phone-agent:119-144`). There is no "Stop all chats" button and no OS-level kill switch; Setup refuses to remove the Linux or switch access while chats are running (`Setup.kt:298-301, 661-666`).
- **Mapping to the Windows model / UAC (bottom line):** Android parity is "always full access at the OS privilege Droid was given", with no approval mode and no sensitive-action detector. The Windows Full Access vs Ask modes, overrides, detection, and confirmation must be built as new Windows-layer logic, not ported from Android. Full Access must mean "no Droid-level prompt", **never** "bypass UAC or OS security". Every Android self-grant (`su`, `pm grant`, `appops set`, global `settings put`, `cmd role`, `deviceidle whitelist`, `adb_enabled=1`) must map to a user-visible Windows consent path: standard UAC only, initiated by an explicit user action, cancellation respected, no elevated helper/credential workaround, and no routing around UAC through the CUA/computer-use layer. This aligns with the Phase 0 workflow's stated Windows requirements ("Droid-controlled adapter/broker so agent actions cannot bypass permissions or approval", "mandatory foreground approval procedure even in Full Access mode") in `.ccode/workflow-drafts/phase0-droid-windows.dwf.ts:335, 405, 419`; note that file is a machine-owned workflow draft, not a committed product specification. No committed Windows-model document existed in the workspace at the time of this audit.

---

## 1. Method and what was verified

- Read all permission-relevant Kotlin and asset files: `Prefs.kt`, `SettingsScreen.kt`, `Setup.kt`, `SetupScreen.kt`, `Components.kt`, `DocScreen.kt`, `VoiceMatchScreen.kt`, `MainActivity.kt`, `Runner.kt`, `Store.kt`, `AgentService.kt`, `Notify.kt`, `Surfaces.kt`, `PageView.kt`, `Pages.kt`, `Items.kt`, `Assistant.kt`, `VoiceMatch.kt`, `Host.kt`, `Backend.kt`, `AdbHelper.kt`, `Bridge.java`, `AdbKey.kt`, `Adb.kt`, `Later.kt`, `HelperJob.kt`, `Kit.kt`, `Attachments.kt`, `Voice.kt`, `DroidApp.kt`, `Acts.kt`, `Turn.kt`, `Language.kt`; the manifest and XML resources; and the assets `phone-agent`, `droid-engine` (relevant sections), `droid`, `android`, `android-guard`, `enter.sh`, `install.sh`, `settings.json`, `system.md`, `CLAUDE.md`, `vd-start.sh`.
- Read `strings.xml`, `strings_chat.xml`, `strings_settings.xml`, `strings_setup.xml` (English).
- Ran read-only searches in the reference repo with `grep -rn` / `git grep` / `rtk grep` for `approv|permission|sensitive|dangerous|bypass|consent|full access|ask mode|confirm|trust|override`, for `ConfirmDialog`, for `getSharedPreferences`, and for permission-grant commands. No source file other than the Android runtime-permission usages and the self-grants listed below matched those concepts.
- Did not run: Android build, unit tests, instrumentation tests, app launch, root/ADB flows, UAC tests, or any network check. All behavior is "as written in source".
- A source line stating what a comment says is cited as a comment, not as verified runtime behavior. Where external CLI behavior matters (e.g., what Claude Code or Pi do with permissions in their own code), it is explicitly marked **not verified**.

---

## 2. Engine execution and "approval" logic

### 2.1 What the app launches

Every chat turn runs `phone-agent` inside Droid's Linux (root chroot or shell-user proot), which starts one of four engines (`phone-agent:1-14, 152-175`). The app does not implement a permission prompt bridge, a tool-call hook, or an allow/deny gate around these processes.

| Engine | Launch path and flags | Approval state in source |
|---|---|---|
| Claude Code | `claude -p "$@" --settings "$SCREEN_HOOK" --tools Bash,Read,Write,Edit,Grep,Glob,WebSearch,WebFetch --strict-mcp-config --input-format stream-json --output-format stream-json --verbose` (`phone-agent:160-165`). `SCREEN_HOOK` is a `PreToolUse` hook whose only action is `shot --hook` for `Read` (`phone-agent:158-160`). | No `--permission-mode`, `--dangerously-skip-permissions`, or approval flag in the source. The installed `/root/.claude/settings.json` contains `"permissions": {"allow": ["Bash", "Read", "Write", "Edit", "Grep", "Glob", "WebSearch", "WebFetch"]}` (`app/src/main/assets/setup/settings.json:1-6`; installed at `install.sh:77-78`). Droid passes an inline `--settings` JSON at launch (`phone-agent:163`); how the CLI merges the file allow-list with the inline settings is **not verified** here. |
| Codex | `codex exec [resume] --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox ... -` (`droid-engine:330-347`). Source comment: "The chroot is the sandbox (and codex's own can't start there): no approval prompts, no inner sandbox." (`droid-engine:335`). | Explicit approval bypass; no inner sandbox. Prompt on stdin (`droid-engine:349`). |
| OpenCode | `opencode run --format json --auto` plus optional `--session`/`--model` (`droid-engine:399-406`). Source comment: "`--auto`: no permission prompts (nobody to answer)" (`droid-engine:401`). | Explicit auto-approve. |
| Pi | `pi --mode rpc --provider droid-custom [--model ...] [--thinking ...] [--session-id ...]` (`droid-engine:564-573`); launched per turn with `PI_CODING_AGENT_DIR` set to a fresh run dir, `PI_OFFLINE=1`, and the provider key in `DROID_PROVIDER_API_KEY` (`droid-engine:968-981`). The run dir gets only `models.json` (provider URL/API/key env placeholder/model list, `droid-engine:505-538`) and a copy of `AGENTS.md` (`droid-engine:951-963`). | No approval flag and no Droid-side permission file/allowlist is written or checked. Pi's own default permission behavior under RPC is **not verified** from this repository. |

Implications:
- For Codex and OpenCode, approval is explicitly disabled by Droid's launch flags.
- For Claude, the app passes only the tool list and an allow-list file that allows all of those tools; no per-call prompt/approval path is implemented in the app. `system.md` repeats the tools list: "The tools are Bash, Read, Write, Edit, Grep and Glob on every engine" (`app/src/main/assets/setup/system.md:3`).
- For Pi, Droid does not configure approvals either way; that gap must be checked in the Pi runtime before claiming parity. The earlier provider audit also records "No Droid-side allow/deny list is applied to Pi/OpenCode/Codex tool calls in the source" (`docs/audit/agent_sessions_providers.md:586`).
- `Run.kt`/`Runner` has no permission field; a run is just process, pid/port/token, session, queue, and lifecycle flags (`Runner.kt:155-188`).
- `droid-engine` and `phone-agent` send tool events to the app for display only; `Stream.kt` / `droid-engine` transform them into one-line steps. There is no interception point where the app could approve or deny a tool call; the earlier AI audit reaches the same finding (`docs/audit/agent_sessions_providers.md:586`).

### 2.2 Prompt-level "ask me first" instructions (not enforcement)

- `CLAUDE.md` says: "Before you send anything to anyone, check on screen that the recipient and the content are right, and send it once. If it's unclear who or what I mean, ask me first." (`app/src/main/assets/setup/CLAUDE.md:1`). This is the default owner-instruction file; it is editable by the owner through "What I know about you" (`SetupScreen`/`Backend` docs and `Backend.kt:43-47`). It is text sent to the engine, not an app-enforced rule.
- `system.md` tells the agent: "A tap does its thing at once when you already know what it is (`droid.open` ... `droid.run` a command); only what needs your judgment comes back to you." (`system.md:14`). `needs_you` is described as "it's their turn (a choice, a confirmation, a code)" (`app/src/main/assets/setup/bin/droid:76`) and "makes it their turn" (`system.md:22`).
- `system.md` also tells the agent to use the hidden display ("use apps there so the owner can keep using the phone") and that the owner's display 0 is used "only when the task needs it" (`system.md:6-8`). This is also prompt text, not a hard block.
- The owner's first-run/Settings warning says the same risk explicitly: "Droid gives the agent a root shell on this phone, with web access. Anything it reads (web pages, messages, files) could try to steer it, so give it tasks you'd trust it with." (`strings_setup.xml:334-337`).

---

## 3. "Full Access" vs "Ask" modes and overrides

### 3.1 No Full Access / Ask mode exists

- There is no enum, preference key, conversation field, run field, or settings row for an approval/permission mode. `Prefs.kt:105-215` contains theme, engine, models, reasoning, custom provider fields, speak, home page, `protect_dev`, home chat/asked, `not_now`, and commands; no permission-mode key. `SettingsScreen.kt:74-156` lists only Account, Know, Talk out loud, Your day from me, Send your screen, Voice match, Theme, Language, Share, Setup, About, Delete all chats.
- Repository-wide searches for `full access`, `ask mode`, `approval mode`, `permission mode`, and `sensitive` in the source found no feature, only the engine flags and the prompt text above (and license text, which is irrelevant).
- The app's model is uniformly "the agent may do what its OS user can do". Setup says, verbatim:
  - With root: "Droid gives the agent a root shell on this phone, with web access" (`app/src/main/res/values/strings_setup.xml:335`).
  - Without root: "Droid gives the agent a shell on this phone with adb's rights (your apps and settings, not their private data), with web access" (`strings_setup.xml:337`).
- The only consent moments are setup-time/platform prompts (root manager `su` prompt, Wireless-debugging pairing code, Android runtime permission dialogs, and the app's own warning text). After setup, no per-action approval exists. `SetupState.connected` is simply root or helper (`Setup.kt:169-171`); there is no "ask" state.

### 3.2 The closest analogue: global `Access.ROOT` vs `Access.ADB`

- `enum class Access { ROOT, ADB }` (`Setup.kt:83-84`). `SetupState` holds `root`, `su`, `access`, `paired`, `helper`, `secureSettings` (`Setup.kt:86-104`).
- `savedAccess` reads `setup` SharedPreferences key `"access"`; default before any check is `Access.ROOT` (`Setup.kt:190, 193`). `check()` probes root with `exec(RootHost, "id", timeoutS = 90)` and detects an `su` binary (`Setup.kt:804-812`). If the owner never switched, first check selects ROOT when root works, else ADB (`Setup.kt:811`).
- The owner can switch only in Setup via `AccessSwitch` (`SetupScreen.kt:572-580`; `Setup.setAccess` `Setup.kt:294-313`). Switching is refused while any chat is running ("Stop the running chats first") and closes held screens/drops the warm process; each channel has its own Linux/sign-in/chat history, and chats resume in a new session if their session is missing (`Setup.kt:298-313`; `phone-agent:39-56`).
- `Access.ADB` is not "Ask mode": it gives the agent the shell user's (adb's) rights through a helper bridge, with no per-action prompt (`Host.kt:17-28`; `AdbHelper.kt:314-329`; `Bridge.java:1-20`). The agent can run arbitrary `android` shell commands in that channel (`app/src/main/assets/setup/bin/android:1-25`; `Bridge.java:158-197`).
- `Protect Android's /dev` is a global toggle that only affects the root channel: `Prefs.protectDev` defaults `true` (`Prefs.kt:135-136`), setter `Prefs.kt:214`, UI in Setup maintenance (`SetupScreen.kt:197-210`), and only passed as `DROID_DEV=rw` when `h === RootHost && protectDev == false` (`Backend.kt:154-155, 319-325`). The shell/proot path does not use it; `enter.sh` applies the read-only `/dev` bind-remount only in the root branch (`enter.sh:47-55`).
- There is no global "approval level" persisted anywhere else.

### 3.3 Global vs per-conversation vs per-task overrides

| Scope | What exists | Evidence |
|---|---|---|
| Global | Theme, language, engine for new chats, model/reasoning per engine, custom provider, `speak`, `homePage`, `protectDev`, notifications, voice, Setup access channel | `Prefs.kt:105-215`; `Setup.kt:187-202`; `Language.kt:45-89` |
| Per-conversation | Stored `Conv` fields: `id`, `title`, `sessionId`, messages, timestamps, `running`, `pinned`, `named`, `app`, **`engine`**. Nothing permission-related. `engine` is fixed for the chat's lifetime ("The agent this chat runs on, for good: its session only exists in that engine") and used at process start. | `Store.kt:44-59, 133-154, 168-190`; `Runner.kt:667-670` |
| Per-conversation UI | Rename, pin, compact, share, delete, "Not now"; no permission UI | `MainActivity.kt:414-430`; `Home.kt`/`Items.kt` "Not now" (`Prefs.kt:145-163`) |
| Per-task / per-run | `Run` holds proc/pid/port/token/session/stdin/stop/idle timers/queue/engine; no approval mode or allow-list. Message/send simply writes to stdin or queues | `Runner.kt:155-188, 263-303` |
| Per-task UI | Stop button, retry after failure/stop, Watch "Do it myself" handoff. Watch/touch protocol tells the agent the owner is using its screen; it is cooperation, not a permission control | `MainActivity.kt:508-574`; `Runner.kt:52-56, 353-364, 424-431` |
| Per-page | Page identifiers `PAGE_ID` and origins are per chat/page; page live state is per-message. This is a capability gate for page actions, not a permission override for the agent. | `Pages.kt:41-58, 78-88`; `PageView.kt:164-166` |

Model/reasoning/provider settings are explicitly global across existing chats: the UI text says "Every chat uses it from its next message" (`strings_settings.xml:102-106`); `Runner.loop` reads `model(e)` from `prefs` at each process start and reads reasoning in `HostBackend.start` (`Runner.kt:669-670`; `Backend.kt:154-157`). The provider/API-key record is a global Linux file (`Setup.kt:415-435`; summarized in the earlier audit, `docs/audit/agent_sessions_providers.md:18`).

**Conclusion for the port:** global-only settings and no permission overrides are the Android baseline. Any Windows Full Access/Ask mode, per-conversation/per-task override, or sensitive-action detector will be a new feature, not parity with Android code. The only Android features that can reasonably be reused as patterns are the global root-vs-adb access selector, the global `/dev` protection switch, and the per-page/per-notification capability gates.

---

## 4. Sensitive-action detection and existing safety boundaries

### 4.1 No sensitive-action detection

- No Droid-layer code inspects shell commands, tool names, or inputs to classify actions as sensitive. The only `PreToolUse` hook is the screenshot hook for `Read` (`phone-agent:158-160`). `droid-engine` converts engine tool events into display steps (`droid-engine:330-387, 395-470, 555-628`) and has no approval callback. `Stream.kt` parses events for display only.
- `android-guard` does **not** detect sensitive actions; it only rewrites display flags for four Android commands so an agent's taps/apps land on the agent's hidden display (`android-guard:1-6, 28-68`). It passes every command through to the real binary afterward (`android-guard:11-21, 68`). If `DROID_DISPLAY` is empty/non-numeric, it calls the real binary directly (`android-guard:23`).
- `droid` helper command performs narrow input validation only: page size/readability (`droid:213-217, 238-242`), ID regex (`droid:144-145`), notification option parsing (`droid:289-379`), and `action()` requires non-empty `run:`/`open:` values and an existing file for `page:` (`droid:274-286`). It allows arbitrary `run:` commands with no content check.
- `HostBackend.run` runs any command through `sh -c` in `/root`, with 120 s default timeout and 1,000,000-byte output cap (`Backend.kt:92-93, 238-256, 278-279`). No content filter.

### 4.2 Real boundaries that exist (and should be preserved/adapted, not mistaken for approval)

1. **Hidden display isolation for Android input:** `android-guard` is installed as `am`, `input`, `monkey`, `cmd` under `/usr/local/lib/droid/guard` (`install.sh:73-75`; `Backend.kt:270-276`), and `android` exports `DROID_DISPLAY` and puts that folder first on `PATH` for commands in the task (`app/src/main/assets/setup/bin/android:12-25`). The guard prepends `--display $DROID_DISPLAY` to `am start`, `-d $DROID_DISPLAY` to `input`, and maps `monkey -p APP` to `am start` (`android-guard:28-66`). An explicit `--display 0` or `-d 0` reaches the owner's screen on purpose (`android-guard:3-5, 30-40`; `system.md:8`). The guard is disabled if `DROID_DISPLAY` is unset/non-numeric (`android-guard:23`); the `android` wrapper only sets it when `AGENT_DISPLAY` is numeric (`android:14-23`). This is a display-safety mechanism, not a permission check; it does not stop the agent from using `--display 0` deliberately or from running `cmd`/raw Android commands that don't go through the guarded names.
2. **WebView/page capability gate:** every page runs at a synthetic `https://<hash>.droid.page` origin (`PageView.kt:164-166, 253-256`). The message listener accepts only the main frame at that exact origin (`PageView.kt:247-250`). `droid.send/run/screen/open` require the owner's tap within `TAP_GRACE = 15_000 ms`; `send/run/screen` also require `pageLive` (page is unanswered and live) (`PageView.kt:168-169, 299, 309-341`). `droid.open` from a page is not blocked by `live` once tapped (`PageView.kt:323-334`); other operations are rejected once the page was answered. Camera/mic requests from a page are granted only for the page's own origin, while it may act, and within the tap grace (`PageView.kt:398-404`). CSP allows scripts only from the page's origin, inline, or blob, and disables objects (`PageView.kt:171-176, 409-410`). Non-`.droid.page` hosts are fetched by the WebView normally (scripts blocked by CSP); `.droid.page` requests must match the page origin and GET (`PageView.kt:344-359`). File reads are limited to the chat's shown copies, explicitly named Linux paths, or relative files inside the page's app folder with no dotfiles/traversal (`PageView.kt:361-372`; `Backend.kt:108-117`). Navigating the main frame to another URL opens only via a tapped `browsable()` URL; `intent:` URLs are stripped of component and selector and forced to `CATEGORY_BROWSABLE` (`PageView.kt:374-378, 682-694`).
3. **Links cannot open Droid itself:** `openLink` rejects any intent resolving to Droid's own package and strips grant flags (`PageView.kt:666-680, 696-708`). `droid.open` and notification `open:` use this same function (`Surfaces.kt:128`; `Notify.kt:305-307`).
4. **Notification actions require an owner tap and lock-screen authentication:** notification buttons other than `dismiss:` use `setAuthenticationRequired(true)` on Android 12+; the reply field also requires authentication (`Notify.kt:26-35, 183-193`). PendingIntents are immutable except the reply action (`Notify.kt:210-219`). Each posting acts at most once unless marked `ongoing` (`Notify.kt:231-234, 261-262, 278-284`). A notification's `run:COMMAND` runs on that tap (`Notify.kt:244-253`). `droid notify --wait`/`droid show --wait` connect an owner answer back to the waiting agent command; the payload is `{"button","text"}` or page data (`Notify.kt:255-259, 278-284`; `droid:171-197, 373-374`).
5. **Assistant lock-screen gate:** on the lock screen, page `send/open/screen` wait for unlock; page `run` is refused with "The phone is locked. Unlock it, then try again" (`Assistant.kt:191-204`). Voice requests on the lock screen require either the keyguard to be dismissed or a Voice Match verdict `MATCH` (`Assistant.kt:248-268`); typing on the lock screen always requires unlock (`Assistant.kt:308-314`). Camera/mic permission prompts on the lock screen are deferred until unlock (`Assistant.kt:286-290, 316`).
6. **Voice Match warning and rate limit:** the source states that Voice Match checks how a voice sounds, not that the owner is speaking; a recording or clone can pass, and "whoever it lets through can have Droid do anything it can do on this phone" (`VoiceMatch.kt:14-19`; `strings_settings.xml:186-189`). After `MAX_MISSES` consecutive misses it pauses until the next unlock (`VoiceMatch.kt:14-19, 40, 59-71`; `strings_settings.xml:179-189`). The voiceprint is stored on the phone in app-private storage (`VoiceMatch.kt:23-25`; `VoiceMatchScreen.kt:138-141`); it is not used to gate actions inside the unlocked app except to skip the lock-screen keyguard.
7. **Root-mode private mount namespace and `/dev` protection:** root entry uses a private mount namespace and refuses to mount if the namespace is shared (`enter.sh:23-44`); mounts `/proc`, `/sys`, `/dev`, and `/sdcard` only inside it (`enter.sh:45-56`); remounts `/dev` read-only-by-bind by default (`enter.sh:47-55`). If the owner turns `protect_dev` off, `DROID_DEV=rw` is passed and the `/dev` remount is skipped (`Backend.kt:154-155, 319-325`; `enter.sh:51-54`). The warning says "one wrong command can break Android until a restart" (`strings_setup.xml:339-343`).
8. **ADB bridge authentication and anti-spoofing:** helper requires a ≥32-character token (`Bridge.java:45-62`), listens on loopback only (`Bridge.java:56`), and authenticates both sides with HMAC-SHA256 over nonces (`Bridge.java:7-10, 88-109`). The helper launch verifies that the command ran as the shell user via a nonce in Droid's external files directory or a `HelperProof` broadcast protected by `WRITE_SECURE_SETTINGS`, so a fake local port cannot steal the token (`AdbHelper.kt:285-309, 384-410`; manifest `AndroidManifest.xml:165-169`). Pairing uses TLS and SPAKE2 with the six-digit code (`Adb.kt:23-69`). Child processes of the bridge get `DROID_BRIDGE` and `DROID_TOKEN` in their environment (`Bridge.java:160-164`; `enter.sh:16-20`), so any process the agent runs in the Linux can connect to the bridge; that is the intended source of the agent's shell-user rights in ADB mode.
9. **Data backup disabled:** `android:allowBackup="false"` and `dataExtractionRules` exclude root/file/database/sharedpref/external from cloud backup and device transfer (`AndroidManifest.xml:49-52`; `app/src/main/res/xml/data_extraction_rules.xml:1-18`).
10. **Cleartext policy is app-wide but documented as provider-only:** `android:usesCleartextTraffic="true"` (`AndroidManifest.xml:46-56`). The manifest comment says plain http is only for custom-provider local endpoints and `providerUrlOk` enforces that (`AndroidManifest.xml:46-48`; `Setup.kt:1073-1097`; `droid-engine:91-113, 156`). This is a network boundary, not a permission/approval boundary; note for the Windows port's network policy.
11. **FileProvider limited to shown copies and attachment uploads, non-exported with URI grants** (`AndroidManifest.xml:173-182`; `file_paths.xml:1-6`; `Acts.kt:213-232`).

None of these inspect the semantic risk of an action. A shell command, `am` command, notification `run:`, or page `droid.run` is allowed if the process/OS permissions and UI taps permit it.

---

## 5. Confirmation UI inventory

### 5.1 Shared component

`ConfirmDialog` is an action sheet with a title, optional body, a primary (or red `danger`) confirm button, and a dismiss row (`Components.kt:146-164`). The "danger" style uses the danger color and dark/white contrasting text (`Components.kt:158`; `Components.kt` theme tokens). It is used only for owner-initiated local/destructive actions below.

### 5.2 All uses in source

| Action | Trigger | Confirmation text / behavior | Source |
|---|---|---|---|
| Delete one chat | Chat menu → Delete row (danger) | `ConfirmDialog(chat_delete_title, chat_delete_body, chat_delete, danger=true)`; then `deleteChat` stops run, deletes conversation, transcript, attachments, app folder, stills, notifications, and scheduled wake-ups | `MainActivity.kt:409-412, 428`; `AgentService.kt:48-66`; strings `strings_chat.xml:9-13` ("This can't be undone.") |
| Delete all chats | Settings footer link | `ConfirmDialog(plural settings_delete_all_title, settings_delete_all_text, settings_delete_all_confirm, danger=true)`; on confirm loops `deleteChat` over all conversations and clears all stills/shown copies | `SettingsScreen.kt:88-93, 150-152`; `MainActivity.kt:483-487`; strings `strings_settings.xml:13-23` |
| Remove Droid's Linux | Setup maintenance footer (only if Linux exists and connected) | `ConfirmDialog(setup_remove_title, setup_remove_message[_root], setup_remove_confirm, danger=true)`; `Setup.remove` refuses if chats are running or screens won't close, then deletes base rootfs (`rm -rf /data/local/droid /data/local/tmp/droid` with root; `rm -rf` contents with helper) | `SetupScreen.kt:82, 88-92, 215-216`; `Setup.kt:657-683`; strings `strings_setup.xml:252-258` |
| Discard unsaved instructions/note edits | Back/close while editor is dirty | `ConfirmDialog(settings_doc_discard_title, null, "Discard", danger=true, dismiss="Keep editing")` | `DocScreen.kt:60-72`; `strings_settings.xml:224-228` |
| Forget a learned memory note | Delete icon in note editor | `ConfirmDialog(settings_doc_forget_title, settings_doc_forget_text, settings_doc_forget_confirm, danger=true)`; deletes note file and its line in `MEMORY.md` | `DocScreen.kt:73-82`; `Backend.kt:197-205`; `strings_settings.xml:229-232` |
| Delete voiceprint | Voice match settings | `ConfirmDialog(settings_vm_delete_title, settings_vm_delete_text, settings_vm_delete_confirm, danger=true)`; calls `match.forget()` | `VoiceMatchScreen.kt:138-141`; `strings_settings.xml:174-178` |
| Voice model download prompt | Tap mic when speech not installed | `ConfirmDialog` offering "Download it" → Setup, with "Type instead" secondary | `MainActivity.kt:447-449`; `strings_chat.xml:31-33` |

Additional confirmation-like UI that is not `ConfirmDialog`:
- Setup has a separate warning box for root vs ADB and the `/dev` switch, with no modal confirmation on toggling `/dev` (`SetupScreen.kt:190-212`; strings `strings_setup.xml:334-343`). This warning is rendered in `SetupScreen` maintenance; the first-run wizard's `CONNECT` page uses "Allow me when asked" / "A few switches, once" instead (`SetupScreen.kt:337-347`); a search found no use of `setup_warning_*` in the first-run code.
- Setup's "Set" (assistant) and "Screenshots" switches apply privileged OS changes immediately after the user taps the action/toggle (`Setup.kt:624-652`; `SetupScreen.kt:126-127, 164-166`).
- `ActionSheet` in chat menu lists destructive rows ("Delete" danger) and then opens `ConfirmDialog` (`MainActivity.kt:414-430`). Delete rows are behind the sheet rather than a one-tap delete.
- The chat `Share` and `Copy` actions are not destructive and have no confirmation (`MainActivity.kt:427`; `ChatScreen`/`Kit.kt`).
- The owner can cancel scheduled wake-ups/notifications from the "Coming up" sheet; there is a snackbar with no confirm (`MainActivity.kt:431-445`; `ComingUp.kt`).

### 5.3 Agent-driven "confirmations" are not app confirmations

The agent can ask the owner something by:
- calling `droid show FILE.html --wait` and waiting for a page answer (`droid:8-11, 200-232`; `Runner.kt:460-467, 512-526`);
- calling `droid notify ... --wait` and waiting for a button/reply/dismiss (`droid:16-38, 289-379`);
- setting Dash's feeling to `needs_you` (`droid:4-5, 76`; `Runner.kt:449-458`; `Items.kt:71-78`).

`needs_you` only sets the visual mood and "Your turn" state (`Items.kt:164-233`; `TurnScreen.kt:162-165, 367-381`). It does not pause or block commands. Pages and notifications are rendered/actionable by the owner; no approval engine is involved. A page can call `droid.run` and a notification can expose `run:` directly; both execute on tap without a secondary confirm (see §4.2 and §7).

---

## 6. Settings screens and persisted preferences

### 6.1 Settings UI surfaces

- **Settings** (`MainActivity.kt:480-488`; `SettingsScreen.kt:74-156`), top to bottom:
  - Update banner if newer version available (`SettingsScreen.kt:97-109`; `openLink` on tap).
  - Account row: signed-in plan/engine/model summary, opens Account (`SettingsScreen.kt:110-122`).
  - "What I know about you" → Know (`123`).
  - "Talk out loud" toggle → `speak` (`124`; `Prefs.kt:132, 212`).
  - "Your day from me" toggle → `home_page` (`125`; `Prefs.kt:134, 213`).
  - "Send your screen" toggle, only if Droid is the assistant (`126-127`; `Setup.setScreenshots`; `Setup.kt:640-652`).
  - Voice match row with status (`128-132`; `VoiceMatchScreen`).
  - Theme segmented (System/Light/Dark) (`133-136`; `Prefs.kt:109, 164-170`).
  - Language (`137-139`; `Language.kt:75-89`).
  - Share Droid (`140-142`).
  - Setup and updates (`143-144`).
  - About + version (`145-149`); Delete all chats (`150-152`).
- **Account** (`SettingsScreen.kt:168-257`): account headline; "AI for new chats" four cards (Pi, Codex, OpenCode, Claude), clickable to select if usable else opens Setup (`191-210`); model selector (segmented for multi-model engines, or `ModelItem` dropdown with "Other…" text dialog for custom engines) (`211-236`; `415-447`); reasoning/thinking level chips for Codex/Pi (`237-251`; `464-481`); "Other ways to sign in" → Setup (`253-254`).
- **Setup** maintenance screen (`SetupScreen.kt:74-222`): root/ADB access step, Linux install/update, Claude sign-in, voice download, assistant role, `protectDev` toggle, other agents (Codex/OpenCode/Pi), remove Linux, diagnostics copy. First-run wizard (`SetupScreen.kt:266-478`) covers Hello → Connect → AI pick → sign-in/Pi provider → Ready.
- **Voice Match screen** (`VoiceMatchScreen.kt`): download model, set up/again, try, enable/disable lock-screen voice match, delete voiceprint; warning text about spoofing.
- **Know/Instructions screen**: `KnowScreen`/`DocScreen` for owner instructions (`CLAUDE.md`) and learned notes in `Backend.kt:38-89`; save/delete with confirms.
- **About/Licenses** (`SettingsScreen.kt:335-376`).
- There is no Android "Permissions" screen, no per-conversation settings screen, and no approval-mode UI.

### 6.2 Persisted preferences: `prefs` SharedPreferences (`Prefs.kt:106-215`)

All preferences are in Android app-private `SharedPreferences("prefs", 0)` unless noted. Images/notes/chats are separate files. Values are written with `sp.edit { ... }` (apply-style async commit, except where the code uses `apply` directly).

| Key | Meaning | Default | Read / setter | UI |
|---|---|---|---|---|
| `theme` | `ThemeMode` name (`SYSTEM`, `LIGHT`, `DARK`) | `SYSTEM` | `Prefs.kt:109, 164-170` | Settings segmented |
| `engine` | Engine id for new chats; `engineChosen` = key exists | `Engine.of(null)` = `PI` | `Prefs.kt:110-113, 171` | Account cards; Setup picks |
| `model` (Claude), `model_<engine id>` (others) | Model alias/name per engine | `""` | `Prefs.kt:114-117, 172-176, 211` | Account model picker |
| `reasoning_<engine id>` | Codex/Pi thinking level; valid only for engine's list | `""` | `Prefs.kt:118-122, 177-185` | Account thinking chips |
| `provider_set`, `provider_url`, `provider_model`, `provider_wire_api`, `provider_models` | UI record of custom OpenAI-compatible provider (URL, default model, `chat`/`responses`, JSON model array with context/max tokens/reasoning/thinking levels) | `false`, `""`, `""`, `chat`, `[]` | `Prefs.kt:123-130, 186-201`; `providerModelsJson/parse` `71-103` | Setup custom provider form |
| `speak` | "Talk out loud" (read answers aloud when spoken to) | `false` | `Prefs.kt:131-132, 212` | Settings toggle |
| `home_page` | "Your day from me" daily home chat | `false` | `Prefs.kt:133-134, 213` | Settings toggle |
| `protect_dev` | "Protect Android's /dev" (root channel only) | `true` | `Prefs.kt:135-136, 214`; `Backend.kt:154-155`; `enter.sh:51-55` | Setup warning box toggle |
| `home_chat`, `home_asked` | Conversation id used for daily home page; last asked time | `null`, `0` | `Prefs.kt:137-143` | Internal/HomeDay |
| `not_now` | StringSet `convId:lastMessageTs`, capped 200, sorted descending | empty | `Prefs.kt:145-163` | Home/chat menu "Not now" |
| `commands_<engine id>` | Engine's slash commands list, newline separated | empty | `Prefs.kt:202-210` | "/" command completion |
| `locale` | Language tag saved on Android 11/12 only (same `prefs` file) | none | `Language.kt:47-50, 75-89` | Settings language |

Note: `Prefs.kt` does not store API keys in SharedPreferences. Custom provider URL/model metadata is stored in `prefs`, while the key and the active provider snapshot live in Droid's Linux files written by `Setup.customProvider` (`Setup.kt:415-435`; `droid-engine` provider code; earlier audit `docs/audit/agent_sessions_providers.md:18`). OpenCode keys and Claude/Codex sign-ins live in the Linux as well (`Setup.kt:352-465`).

Other SharedPreferences files:
- `setup` (`Setup.kt:188`): keys `access`, `ready`, `installed`, `claudeInstalled`, `signedIn`, `email`, `plan`, `removed`, `displayWorks`, `fullCheckAt`, and per-engine `installed`, `signedIn`, `line`, `keys`, `provider`, `needsProvider` (`Setup.kt:190-201, 304-309, 343, 678, 864, 871-889`). These are cached setup state, not permissions; `setup` controls whether onboarding is needed (`Setup.needed`, `Setup.kt:218`).
- `adb` (`AdbHelper.kt:36`): `server` (paired adbd fingerprint), `port`, `token`, `untrusted` Wi-Fi connection marker, `manual` port (`AdbHelper.kt:57-61, 82-88, 105-109, 229, 354-361`).
- `voice_match` (`VoiceMatch.kt:25`): `enabled`, `misses` (`VoiceMatch.kt:31-50`). Voiceprint vector is a plain app-private file `filesDir/voiceprint.txt` (`VoiceMatch.kt:23-25`).
- `updates` (`Updates.kt:43`): update-check bookkeeping.
- Files: `filesDir/conversations.json` (`DroidApp.kt:63`; write/load format `Store.kt:69-212`), `filesDir/later.json` (`Later.kt:23`), `filesDir/notes/<conv>/` for notification images/pages (`Notify.kt:79, 111-116, 150-157`), `filesDir/shown/<conv>/` copies of shown files (`Acts.kt:121-129`), `filesDir/stills/<conv>/<turn>.jpg` screen stills (`ScreenWindow.kt:80`), `filesDir/models`, `filesDir/speaker/`, `filesDir/adb/` key material (`AdbKey.kt:31-35`), external files `uploads/` for attachments (`Attachments.kt:32-39`).
- No preference encryption is used; all are app-private Android storage and backups are disabled (`AndroidManifest.xml:49-52`; `data_extraction_rules.xml`). The port should use Windows-appropriate protected storage for credentials/keys; no Android plaintext preference format is a security contract to preserve.

---

## 7. Android permissions and privileged grants

### 7.1 Manifest permissions (`AndroidManifest.xml:5-31`)

| Permission | Declared line | Purpose in source/comment | How consent is obtained |
|---|---|---|---|
| `INTERNET` | 5 | Network/provider/agent downloads | Install-time |
| `ACCESS_NETWORK_STATE` | 6 | DNS/network checks | Install-time |
| `CHANGE_WIFI_MULTICAST_STATE` | 8 | mDNS discovery for Wireless debugging on Android 11/12 | Install-time (normal); multicast lock may still throw if missing (`Discovery.kt:274, 331`) |
| `ACCESS_LOCAL_NETWORK` | 11 | Android 17+ local-network discovery | Runtime on API 37+ via `rememberWithPermissions` (`SetupScreen.kt:224-251`); checked in `AdbHelper.canDiscover` (`AdbHelper.kt:40-42`) and `Discovery` (`AdbHelper.kt:121`) |
| `RECEIVE_BOOT_COMPLETED` | 13 | Restart helper after reboot (`HelperJob`/`BootReceiver`) | Install-time |
| `RECORD_AUDIO` | 14 | Voice input, voice match, assistant | Runtime `rememberWithMic`/`rememberWith` (`Voice.kt:266-288`) |
| `MODIFY_AUDIO_SETTINGS` | 16 | Bluetooth mic/audio routing | Install-time |
| `SYSTEM_ALERT_WINDOW` | 19 | Floating pages over other apps (`FloatPage`) | Special app access; **Droid self-grants via `appops set ... allow` as root/shell** (`Surfaces.kt:170-177`); if it can't, falls back to notification (`Surfaces.kt:155-168`) |
| `SCHEDULE_EXACT_ALARM` | 21 | Agent wake-ups (`droid later`) | Special app access; **Droid self-grants via `appops set ... allow`** (`Later.kt:148-164`) |
| `CAMERA` | 24 | Camera for assistant pages/photo attachment; camera app invocation | Runtime (`Attachments.kt:129`; `Assistant.kt:217, 287-290, 316`); `uses-feature` optional (`25`) |
| `POST_NOTIFICATIONS` | 26 | Notifications, pairing code, running chats | Runtime on Android 13+ (`MainActivity.kt:299-300, 358-363`; Setup `SetupScreen.kt:224-251`); if denied for good, app opens notification settings (`SetupScreen.kt:233-240`) |
| `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_SPECIAL_USE` | 27-28 | `AgentService`, `PairingService` keep runs/pairing alive | Install-time; `specialUse` property subtype declared at `AndroidManifest.xml:120-136` |
| `WRITE_SECURE_SETTINGS` | 31 | Toggle Wireless debugging after restart, assistant screenshots | **Granted by Droid as the shell user via `pm grant`** in the ADB helper launch (`AdbHelper.kt:47-52, 323`), checked/retried (`Setup.kt:823-825`); uses `tools:ignore="ProtectedPermissions"` in manifest |

Additional platform accesses not declared as manifest permissions:
- Photo picker (`PickMultipleVisualMedia`) and document picker (`OpenMultipleDocuments`) are used for attachments without storage permissions (`Attachments.kt:125-126`); camera captures use `TakePicture` with a FileProvider URI (`Attachments.kt:129-150`; `file_paths.xml`).
- `helper.proof` writes to `getExternalFilesDir(null)` as part of ADB proof (`AdbHelper.kt:294-305`).

### 7.2 Privileged changes Droid makes as root or shell user

These are the important ones for the Windows mapping. Each runs through `Host.exec`: root `su -c` (`Host.kt:17-22`) or the shell-user bridge (`Host.kt:24-28`; `Bridge.java:158-197`).

| Change | Where | Condition |
|---|---|---|
| `su` root shell for Droid Linux and `android` commands | `Host.kt:17-22`; `Setup.kt:806`; `enter.sh:23-70` | Root manager must grant Droid's `su` request (Magisk/KernelSU/APatch; Setup says "Allow Droid when asked", `strings_setup.xml:259-263`); `su` presence alone doesn't mean Droid was allowed (`Setup.kt:807-810`) |
| `pm grant <pkg> WRITE_SECURE_SETTINGS` | `AdbHelper.kt:51-52, 320-329`; retried `Setup.kt:823-825` | Runs as shell user through Wireless debugging; grants Droid the ability to toggle Wireless debugging globally |
| `settings put global adb_enabled 1` (if off) and `settings put global adb_allowed_connection_time 0` | `AdbHelper.kt:324-325` | Runs as shell user on helper launch; keeps adbd alive / prevents 7-day key timeout (`AdbHelper.kt:311-318`) |
| Start `Bridge` via `app_process` as shell user with `DROID_TOKEN`, kill if not up in 30 s; `chmod 700 /data/local/tmp/droid` | `AdbHelper.kt:326-329`; `Bridge.java:45-62` | On every helper start/update (`AdbHelper.kt:73-79, 286-309`) |
| `appops set <pkg> SYSTEM_ALERT_WINDOW allow` | `Surfaces.kt:170-177` | When a page asks for float/full from background and `Settings.canDrawOverlays` is false; falls back to notification if it fails |
| `appops set <pkg> SCHEDULE_EXACT_ALARM allow` | `Later.kt:148-164` | When a wake-up needs exact alarms on API 31+ and Droid lacks the appop |
| `cmd role add-role-holder android.app.role.ASSISTANT <pkg>` (and `remove-role-holder` first if stale) + `settings put secure assist_screenshot_enabled/assist_structure_enabled` | `Setup.kt:624-652` | User taps "Set" for Assistant or toggles "Send your screen" (`SetupScreen.kt:126-127, 164-166`). Source comment: "Android has no prompt for this role" (`Setup.kt:624-625`) |
| `cmd deviceidle whitelist +<pkg>`; `appops set <pkg> SYSTEM_EXEMPT_FROM_DISMISSIBLE_NOTIFICATIONS allow` | `install.sh:117-119` | During Linux install (`Setup.install`, `Setup.kt:321-345`); keeps long tasks alive |
| `am start ...` to bring Droid back to front after Settings/browser | `Setup.kt:249-256` | Runs via root/helper; source notes app may not start activities from background without it |
| `pkill -TERM -f '/usr/local/bin/phone-agen[t]'` at process first start | `Backend.kt:143-147` | Cleans up leftover runs from a previous app process |
| `rm -rf` Linux base and session data | `Setup.kt:661-683`; `Backend.kt:169-205, 337-347`; `AgentService.kt:59-65` | Remove (after confirm/no runs), delete chat/session, forget note |

**Important:** the app is already doing on Android exactly what a Windows port must not do silently: granting itself special app access/secure settings and changing global OS switches through the elevated/ADB channel. That is acceptable in the Android model only because the user had to grant root/ADB pairing at setup and Android treats the shell user as a debugging principal. On Windows, there is no equivalent principal that Droid may impersonate; each such action needs explicit OS/User Account Control consent or must be dropped/redesigned.

---

## 8. Other security boundaries and manifest exposure

### 8.1 Privilege model (root vs ADB)

- `Host` abstraction: `RootHost` executes `ProcessBuilder("su", "-c", cmd)` and bases Linux at `/data/local/droid`; `ShellHost` calls the helper and bases at `/data/local/tmp/droid` (`Host.kt:8-28`; `AdbHelper.kt:25-26`).
- `DroidApp.host` picks `ShellHost` when `setup.state.access == Access.ADB`, otherwise `RootHost` (`DroidApp.kt:31-33`).
- `enter.sh` shell-user branch runs `proot -0 --link2symlink --kill-on-exit` as the shell user, with a clean environment, bind mounts `/dev`, `/proc`, `/sys`, Android shared storage `/sdcard`, and the helper's `vd` folder; `PROOT_TMP_DIR` etc. (`enter.sh:6-21`). It is not a security sandbox against Android: the shell user can run `android` commands through the bridge (`Bridge.java:158-197`; `system.md:5`).
- Root branch creates a private mount namespace, binds Android `/dev`, `/sys`, `/sdcard`, sets `oom_score_adj=200` so a runaway agent does not become unkillable, and executes `chroot $R` (`enter.sh:23-70`). It still has full root inside Android via `/proc/1/root` and the `android` command (`enter.sh:69`; `app/src/main/assets/setup/bin/android:24-25`).
- The app's own user-facing warning states the difference: root shell vs adb shell rights ("your apps and settings, not their private data") and web access (`strings_setup.xml:335, 337`); `system.md` gets the same `{as}` substitution (`Backend.kt:300-303`).

### 8.2 Exported components (`AndroidManifest.xml`)

| Component | Exported | Protection / notes |
|---|---|---|
| `MainActivity` | true | Launcher + `ACTION_SEND`/`ACTION_SEND_MULTIPLE` (`AndroidManifest.xml:59-76`). `parse(intent)` accepts `EXTRA_CONV`, `EXTRA_WATCH`, `EXTRA_HANDOFF` and shared text/files (`MainActivity.kt:161-172`). Any app that can send an intent could request opening a conversation/handoff UI; it cannot supply permission settings. |
| `AssistActivity` | true | `ACTION_ASSIST` (`AndroidManifest.xml:79-92`); launches with `setShowWhenLocked(true)` (`Assistant.kt:132-139`). Its lock-screen actions are gated by `unlocked()`/Voice Match (`Assistant.kt:176-204, 248-268`). No signature permission is declared on the activity itself. |
| `AssistService`, `AssistSessionService` | true | Protected by `android.permission.BIND_VOICE_INTERACTION` (`AndroidManifest.xml:102-116`). |
| `HelperJob` | true | Protected by `android.permission.BIND_JOB_SERVICE` (`AndroidManifest.xml:137-140`). |
| `HelperProof` | true | Protected by `android.permission.WRITE_SECURE_SETTINGS` (`AndroidManifest.xml:165-169`); used as shell-user proof (`AdbHelper.kt:384-410`). |
| `PageActivity`, `DevOptionsActivity`, `NoteActivity`, `AgentService`, `PairingService`, `BootReceiver`, `LaterReceiver`, `FileProvider` | false | `AndroidManifest.xml:94-100, 120-136, 141-163, 170-182`; `PairingService`/`AgentService` use `foregroundServiceType="specialUse"` (120-136). `FileProvider` is non-exported with `grantUriPermissions=true` and paths limited to `shown/` and `uploads/` (`AndroidManifest.xml:173-182`; `file_paths.xml`). |

### 8.3 WebView and page embedding

- `PageView.kt` has the complete origin/CSP/bridge/tap logic described in §4.2; it disables file/content access (`settings.allowFileAccess = false`, `allowContentAccess = false`, `PageView.kt:240-241`). JavaScipt is enabled (`237`), DOM storage enabled (`238`), media playback need not require a gesture (`239`).
- `openLink` prevents links/pages/notifications from launching Droid's own components and strips URI grant flags (`PageView.kt:666-680, 696-708`). Browser-intent URLs from page navigation are forced to BROWSABLE and no component/selector (`PageView.kt:682-694`).
- `ChatPageActions.run` calls `backend.run` directly (`Surfaces.kt:124`); `open` calls `openLink` (`128`); `screen` calls the host callback (`127`); `dash` only if live (`126`); `fetch` copies a Linux file into the shown-copies folder, named by SHA-1 of the path (`131-135`). `PageWebView.onMessage` enforces origin + main frame (`PageView.kt:247-250`) and tap grace/live state (`309-341`).
- A page's camera/mic grant is limited to the page's own origin, live state, and tap grace (`PageView.kt:398-404`), but the app itself must hold Android `CAMERA`/`RECORD_AUDIO`.

### 8.4 Notifications and `droid` helper actions

- `droid notify` spec fields and options (`app/src/main/assets/setup/bin/droid:16-38, 289-379`): title/text, up to 3 buttons (reply counts as one), `run:COMMAND`, `open:URL`, `page:FILE`, `chat:`, `screen:`, `dismiss:`, reply field, image, progress, ongoing, quiet/urgent, private, feel, `--at`, `--wait`, `--cancel`.
- `Notify.prepare` copies image/page files while the run is up (`Notify.kt:68-95`); pages may be scheduled for later (`94`; `Later`), and later notifications are posted with `Notify.post` (`Later.kt:167-179`).
- `Notify.act` runs a button's `run:` command via `app.backend.run` (default 120 s timeout) on a background coroutine and tells the agent if it failed; no confirmation (`Notify.kt:222-253`). A non-ongoing notification acts once (`Notify.kt:231-234`); ongoing notifications stay as reusable controls (`232-233`).
- `Notify.post` sets authentication requirement for non-dismiss buttons and the reply field (`Notify.kt:183-193`). If notifications are disabled, it tells the agent on the next message (`Notify.kt:138-140`).
- `droid notify --id chat` lets the agent replace/silence the app's own answer notification (`droid:18-20, 37`; `AgentService.kt:291-292`).
- `droid later` schedules a future message/notification; scheduled items are listed in the chat with cancel under Dash's words (`droid:39-45`; `ComingUp.kt`; `MainActivity.kt:431-445`).

### 8.5 Assistant and lock screen

- `Assistant.kt`: panel can show over lock screen (`setShowWhenLocked(true)`, `setTurnScreenOn(true)`, `Assistant.kt:132-139`); on `onResume`, if it was stopped and the chat is shown while locked, it finishes (`168-171`). `unlocked()` requests keyguard dismissal (`177-186`).
- Lock-screen voice requests: if not locked, send; if locked, Voice Match must be available and match; otherwise request unlock (`249-268`). Voice Match misses pause it until next unlock (`VoiceMatch.kt:14-19, 40, 59-71`).
- `PanelPageActions` makes page `send/open/screen` wait for unlock and refuses `run` while locked (`Assistant.kt:191-204`); `openCamera` waits for unlock and asks CAMERA (`316`); mic/camera permission dialogs are deferred until unlocked (`286-290`).
- There is no Android "approve each tool call" UI in the assistant or chat.

### 8.6 Cleartext and backup

- `android:usesCleartextTraffic="true"` (`AndroidManifest.xml:56`); provider URL validation (`Setup.kt:1073-1097`) and `droid-engine` (`91-113`) restrict plain http to localhost/private LAN; the manifest comment says all other connections are https (`AndroidManifest.xml:46-48`). Worth preserving as a policy in the Windows port's HTTP client, not by globally allowing plain http.
- Backups/device transfer excluded (`AndroidManifest.xml:51-52`; `data_extraction_rules.xml:1-18`). For Windows, pair with explicit user-controlled export/import rather than implicit cloud sync.

---

## 9. Emergency stop and control mechanisms

### 9.1 Per-run stop (the only user-facing stop)

- Chat top bar: while `running`, a `StopButton` replaces the overflow menu (`MainActivity.kt:514-518`). `StopButton` shows "Stop"/"Stopping…" and disables itself after first tap (`Kit.kt:188-198`; strings `strings_chat.xml:217-219`). Tapping sets `stopping` for that run's start time and calls `app.runner.stop(conv.id)` (`MainActivity.kt:515-517`).
- Assistant panel: `StopButton { convId?.let(app.runner::stop) }` while working (`Assistant.kt:395`).
- Notifications: ongoing "Running chats" notification has Stop → `ACTION_STOP` PendingIntent (`AgentService.kt:92, 208-213, 229-248`); held-screen notification has Close → same stop (`AgentService.kt:250-269`). `ACTION_STOP` checks `EXTRA_RUN == runKey(id)` before stopping so a stale notification cannot stop a newer run (`AgentService.kt:128-134, 215`).
- `Runner.stop` semantics (`Runner.kt:318-348`):
  - If the run already has a result (`gotResult`): mark `closeOnAnswer`; release/closing screen; clear queued messages and add `STATUS_STOPPED`; remove from running/doing (`328-337`). "A run that answered has nothing to stop: its screen is closed instead" (`319-321`).
  - Otherwise: add `STATUS_STOPPED` unless already stopped with empty queue (`342`); set `stopped=true`, `stdinOpen=false`, clear queue (`343`); capture `proc`/`pid`; call `proc.kill(pid)` outside the lock (`344-347`).
  - If Stop was pressed before the process reported its pid (`Ev.Agent`), the `stopped` flag causes a kill when the pid arrives (`Runner.kt:753-761`).
- `HostProc.kill(pid)` runs `kill $pid` through the host (root `su -c` or helper) and logs its exit code (`Backend.kt:377-380`). This is a SIGTERM to `phone-agent` (`Proc.kill` doc, `Backend.kt:24-25`).
- `phone-agent` traps INT/TERM → exit 130, and its `cleanup` trap ignores repeated INT/TERM, kills the engine child, kills tail, calls `vd-stop.sh`, removes the screenshot temp, and `pkill -P $$` to clean up helpers (`phone-agent:71-86`). SIGTERM therefore takes down the hidden display and child processes (`phone-agent:14, 71-86`).

### 9.2 Lease-based automatic termination if the app is frozen/killed

- The app leases each run: `Proc.lease(untilEpochSec)` writes `{"type":"lease","until":<epoch>}` to stdin (`Backend.kt:28-33, 367`). `Runner` renews every `LEASE_EVERY = 60_000 ms` with `LEASE_FOR = 150_000 ms` while the run is wanted (`Runner.kt:34-38, 591-608`). A held screen uses `closesAt + LEASE_SLACK` (`37-38, 591-592`).
- `phone-agent` sets `FIRST_WAIT=180`, `LEASE=150`; it reads lease lines without passing them to the engine (`phone-agent:119-144`). When no newer lease arrives, it emits `{"type":"droid","op":"closed"}` and exits; the app marks stdin closed when it receives `closed` (`Runner.kt:766-770`). Its comment: "When the lease runs out with no newer one, Claude's stdin closes: it finishes what it's doing and exits, and cleanup takes the display down" (`phone-agent:122-124`). Thus a killed/frozen app does not stop the in-flight work instantly; the run ends at most about one lease later after it finishes its current work (or is killed if the app later reconnects/restarts).
- `process death` is not a guaranteed immediate stop: `Proc.kill` comment says killing the local `su` client/helper command would not stop `phone-agent` (`Backend.kt:24`), and `phone-agent` notes the run continues if stdin never reaches EOF (`phone-agent:119-124`). On the next app process start, `HostBackend.start` sends `pkill -TERM -f '/usr/local/bin/phone-agen[t]'` to end leftovers (`Backend.kt:143-147`).
- `phone-agent` also exits with a `closed` message if the app closes stdin or after `FIRST_WAIT` without a first message (`phone-agent:127-144`); a warm process unused for `WARM_USABLE=150_000 ms` is discarded (`Runner.kt:20-26, 232-248`).
- After a normal answer, the process may stay alive holding its hidden screen for up to `HOLD_FOR = 10 min` if an app is on the screen (`Runner.kt:28-38, 780-804`; strings `settings_notify_holding_timed` `strings_settings.xml:256-259`). Close/Stop or timeout ends it (`Runner.kt:564-576, 627-634`); `letExit` closes stdin and kills if it hasn't exited within `EXIT_WITHIN = 30 s` (`Runner.kt:40-44, 622-634`).

### 9.3 Other control actions

- Retry after stop/failure: "Try again" in turn UI (`TurnScreen.kt:164-165, 278`; `AgentService.kt:74-80`; `Runner.retry` `Runner.kt:305-316`). A stopped turn offers retry quietly (`TurnScreen.kt:278`).
- Delete chat: `Runner.delete` calls `stop(id)`, removes the conversation, and forgets the session if not active (`Runner.kt:433-447`); `deleteChat` also clears notifications/stills/shown/app folder (`AgentService.kt:52-66`). Delete all loops this for each conversation (`MainActivity.kt:483-487`).
- Delete-all does not stop chats globally first; `deleteChat` per chat calls `runner.delete` → `stop`, and `Runner.delete` launches cleanup; because `MainActivity` loops synchronously over `convs.value`, each chat's run is stopped as it is deleted (`MainActivity.kt:483-487`; `Runner.kt:434-447`).
- Setup `remove()` refuses while chats are running; it calls `closeScreens()`, waits up to 10 s for screens to empty, and throws if still closing (`Setup.kt:661-683`). `setAccess` refuses while any chat is running (`Setup.kt:298-301`).
- Lock-screen assistant: closing the panel cancels voice/speaker and drops warm process (`Assistant.kt:227-228`); back closes (`340`).
- Voice barge/cancel: voice cancel drops warm process and restores draft (`MainActivity.kt:454, 602`), not a task control.

### 9.4 What does not exist

- No global "Stop all runs"/"Emergency stop"/panic button in Settings, home, or notifications. A user must stop each chat individually (or kill/close the app and wait for leases, or reboot). Setup's "Remove" and access switching refuse until chats are stopped, not a stop action.
- No OS-level kill switch, watchdog, or safe-mode that disables tools for all runs.
- No app-level function to cancel a single tool call inside an engine; Stop terminates the whole `phone-agent` process.
- No undo of actions already taken by the agent (no reversal of commands, messages, or file changes). "Undo" only exists for the "Not now" snackbar (`MainActivity.kt:329-330, 586`).

---

## 10. Mapping to the Windows model and UAC rules

### 10.1 What the "agreed Windows model" wording means here

This audit was written before the architecture contracts existed; the current committed permission model is **`docs/architecture/permission_model.md`** (refined by `PORTING_DECISIONS.md` ADR-006 and `docs/architecture/desktop_control_manager.md`). The mapping below records the audit-time derivation of that model and clearly separates Android evidence from new Windows behavior. `.ccode` is machine-owned and must not be committed.

### 10.2 Android → Windows mapping table

| Windows concept | Android evidence / reality | What the Windows port must do (derived, not existing Android code) |
|---|---|---|
| **Full Access mode** | Not represented as a mode. Droid always operates with the `Access.ROOT` or `Access.ADB` privilege channel; agent commands are approved by default (Codex bypass flag, OpenCode `--auto`, Claude allow-list covering all tools, Pi no Droid-side gate) | Define Full Access as autonomous ordinary authorized work (workspace folders, allowed apps, normal commands, permitted-window observation/screenshots, memory); it must **not** be unlimited silent access, must not grant OS admin rights, bypass UAC, bypass foreground approval, widen CUA manifest/policy, or bypass OS security; explicit safety boundaries remain for sensitive/destructive/external actions. Show persistent active mode and effective scope (`docs/architecture/permission_model.md` §1–§3) |
| **Ask mode** | Does not exist in Android | New Windows layer: agent also performs ordinary authorized tasks autonomously; broker requires explicit approval before important/sensitive/destructive/externally consequential actions (delete important data, external sends, payments, important system settings, admin operations, credential access, etc.); prompt identifies action, target app/file/destination, reason, consequences/risks, expiry; allow once/deny/cancel task; default-deny on no answer/timeout; never execute after denial; no repeated prompt for ordinary actions in an authorized task (`docs/architecture/permission_model.md` §1–§4) |
| **Global overrides** | Global settings exist: `Access.ROOT/ADB`, `protectDev`, engine/model/reasoning/provider, `speak`, `homePage` (`Prefs.kt`; `SetupState`) | Persist global mode, workspace folder grants, and allowed-application baseline in Windows user settings; global Full Access suppresses routine prompts only for ordinary authorized actions and cannot suppress UAC/foreground approval or widen scope |
| **Per-conversation overrides** | No permission setting on `Conv`; only `engine`, title, pin, session, messages (`Store.kt:44-59`) | New field(s) on Windows conversation model; default to global; display effective mode/scope in chat; do not infer from Android `Conv` |
| **Per-task overrides** | No field on `Run` (`Runner.kt:155-188`); Stop/retry only | New per-run/task scope with explicit expiry; expires when task ends; never widened through engine launch flags; no agent self-grant |
| **Add Workspace Folder** | Android uses fixed Linux/app roots and app-private folders; no user-selectable workspace grant model in these settings | New user action opens native folder picker and authorizes a canonical read/write or read-only root; normal operations inside are not repeatedly confirmed; unrelated personal folders are denied; grant is global/conversation/task scoped and revocable (`docs/architecture/permission_model.md` §2.1) |
| **Allowed Applications** | Android app launching is shell-driven inside the Linux environment; no configurable desktop application authorization model | New user-configurable list (picker/running window; not a tiny fixed hardcoded allowlist) authorizes background observe/interact and launch/Terminate permissions per app and scope; drives CUA manifest `resources.apps`; unauthorized apps denied; sensitive actions inside an app still follow mode rules (`docs/architecture/permission_model.md` §2.2) |
| **Sensitive-action detection** | None; no tool/command inspection; engines bypass prompts | New classifier/policy in the broker for important/sensitive/destructive/external actions (deleting important data, over-writing outside task scope, external sensitive sends, payments, important system settings, admin operations, credential/secret access, installs/system-wide changes, unknown/high-risk). Ordinary authorized observation/screenshot/background click/workspace edit/normal command is not an approval prompt. Fail closed on unknown/out-of-scope in Ask; same policy path for PowerShell/files/processes/CUA; not reliant on agent self-reporting (`docs/architecture/permission_model.md` §3–§5) |
| **Confirmation UI** | `ConfirmDialog` action sheet for local destructive actions (`Components.kt:146-164`); notification lock-screen auth; page tap grace; no action confirmation | Reuse the sheet style for low-risk destructive settings (delete chat/all, remove data, delete note/voiceprint). Add a separate action-approval UI that always states action, target app/file/destination, reason, and expected consequences/risks, with allow-once/deny/cancel-task and clear focus/shortcut behavior. Keep system UAC dialogs distinct and never mimic them in-app (`docs/architecture/permission_model.md` §1.3, §4) |
| **Settings screens / prefs** | Settings + Account + Setup + Voice Match + Know/Instructions + About/Licenses; global prefs described in §6; no backup; Linux provider files; no mode screen | Port the existing settings surfaces for parity; add a Permission & Approval settings surface (global mode, exceptions, audit/stop controls). Store secrets in Windows Credential Manager/DPAPI per architecture writer; never copy the plaintext SharedPreferences/prefs files as a credential store |
| **Android runtime permissions** | Manifest/runtimes listed in §7.1 (notifications, mic, camera, local network, etc.) | Map only purpose-equivalent Windows capabilities (WebView2 media permission handlers with origin/gesture checks like `PageView.kt:398-404`; OS microphone/camera privacy prompts; notifications; local-network discovery if needed) with explicit user consent |
| **Root/ADB privileged grants** | `su`, `pm grant WRITE_SECURE_SETTINGS`, `appops set` overlay/exact alarms, `settings put global adb_enabled/adb_allowed_connection_time`, `cmd role`, `deviceidle whitelist` (§7.2) | **Do not port as silent self-elevation.** Each requires standard UAC, only after an explicit user action and in-app explanation; most have no Windows equivalent and should be omitted or replaced by least-privilege user-mode APIs |
| **Emergency stop** | Per-run Stop button/notification/assistant; `Runner.stop` kills pid; lease ends orphaned runs; no global stop | Keep per-run stop; add a global emergency stop owned by the single `Droid Desktop Controller`: stop scheduling, reject new approvals/tool calls, cancel queued actions, attempt in-flight cancellation, revoke driver, release control lease safely, preserve physical mouse/keyboard, prevent silent resumption. Optional user-enabled non-elevated keyboard emergency shortcut. Be truthful: already-executed actions cannot necessarily be reversed. Stop must not require elevation (`docs/architecture/desktop_control_manager.md` §8) |
| **Take Control / handoff** | Watch "Do it myself" and page `screen:`/notification `screen:` hand the hidden display to the owner; `HANDS_ON/OFF/TOOK_OVER` notices tell the agent; not permission-gated beyond tap/unlock | Port as explicit global Take Control state: controller sets `USER_IN_CONTROL`, blocks all agent CUA calls, cancels queued/in-flight work, releases lease, preserves physical input; releasing requires explicit user action and fresh observation, never silently resumes queued actions; user must never lose ability to regain control due to Droid failure (`docs/architecture/desktop_control_manager.md` §8) |
| **Display safety guard** | `android-guard` redirects taps/apps to hidden display unless `--display 0`; no equivalent for desktop foreground | For Windows, background-first CUA with clear foreground indicator; explicit foreground approval even in Full Access, as required by workflow draft line 419. Never commandeer physical mouse/keyboard silently |

### 10.3 Where Windows UAC must never be silently bypassed (explicit rules for implementation docs)

1. **Full Access is not elevation.** Never implement Full Access by running the app, a helper service, a broker, or the agent with administrator privileges, or by storing an admin token/credential for silent reuse. The Tauri/Rust host should run with the standard user token; only a narrowly scoped elevated operation, explicitly initiated by the user, may trigger UAC.
2. **Do not translate any Android self-grant into silent Windows elevation.** Concretely, do not port these as automatic admin writes/services:
   - `pm grant ... WRITE_SECURE_SETTINGS` / global `settings put` (`AdbHelper.kt:51-52, 320-329`);
   - `appops set ... allow` for overlay/exact alarms (`Surfaces.kt:170-177`; `Later.kt:148-164`);
   - `cmd role add-role-holder` and `settings put secure` (`Setup.kt:624-652`);
   - `cmd deviceidle whitelist` (`install.sh:117-119`);
   - root `su -c` shell equivalent (`Host.kt:17-22`).
   On Windows, any action that genuinely needs admin (e.g., writing `HKLM`, installing a service/driver, changing a machine-wide policy, firewall rule) must be presented as an explicit user action, and the OS UAC consent prompt must appear through the normal Windows mechanism. If the user cancels UAC, the action fails; the app must report that and must not retry through an elevated service, scheduled task, `runas` stored credential, token manipulation, UAC-disabled machine, token elevation (`UAC` bypass), or by asking the user to disable UAC.
3. **No privilege broker workaround.** The CUA broker/adapter is a policy boundary, not an elevation oracle. It must not expose a "run as admin" hidden channel, must not pre-elevate a persistent process, and must not use `SYSTEM`-level helpers or privileged services. **If a CUA operation or target requires administrator privileges, the CUA broker/adapter must refuse the operation and report the refusal; it must never request or trigger UAC through CUA, elevate `cua-driver`, or route the operation through a privileged helper.** A genuinely administrative task is a separate, explicitly user-initiated UAC action outside CUA; no silent fallback.
4. **No elevation via CUA/foreground control.** Simulating clicks on a UAC prompt is not allowed (UAC secure desktop cannot legitimately be automated). Foreground approval required by the CUA model (`phase0-droid-windows.dwf.ts:419`) is Droid's own UI consent, distinct from and never a substitute for Windows UAC. Both are required where OS elevation is involved.
5. **Ask mode default-deny and cancellation.** When Ask mode is active, sensitive actions pause before execution; if the user denies or the prompt times out, no action runs. When Full Access is active, OS consent boundaries (UAC, camera/mic/notification OS privacy settings, WebView2 permission prompts, firewall) still apply and cannot be disabled by the mode switch.
6. **Audit and transparency.** Record mode changes, approvals/denials, UAC-triggering attempts, and elevation outcomes in the Windows app's local audit log, with synthetic examples in docs. Never claim an elevated action succeeded if the OS prompt was cancelled.
7. **Least privilege for the bundled runtime.** Bundle Node/Pi/CUA runtime without requiring administrator installation for the app itself; per-user install to `%LOCALAPPDATA%` avoids needing elevation just to install or run. The Phase 0 workflow's architecture requirements already state "users install no developer tools" and "credential storage via Windows Credential Manager or DPAPI" (`.ccode/workflow-drafts/phase0-droid-windows.dwf.ts:405`); combine that with per-user, non-elevated runtime.

### 10.4 Concrete parity gaps writers should state explicitly

- Android has **no** Full Access/Ask toggle, **no** per-conversation override, **no** per-task override, **no** approval queue/UI, **no** sensitive-action detector. Do not describe these as "existing Android features"; mark them as new Windows requirements in `WINDOWS_FEATURE_PARITY.md` / `PORTING_DECISIONS.md`.
- Android's only behavior comparable to "Full Access" is that all four engines are launched to run autonomously and Android privilege is granted once at setup (`Access.ROOT`/`Access.ADB`). The closest Android policy text is advisory (`CLAUDE.md:1`; `system.md:14, 20, 22`).
- Android's `ConfirmDialog` is a good visual/content pattern for destructive local settings but is not an action-approval dialog; a Windows approval prompt needs action details, risk classification, and allow-once/always semantics that Android does not have.
- Android's page/notification/assistant gates are capability and identity gates (tap grace, lock-screen auth, origin, tap-to-act). They are useful security patterns for WebView2 and notification-like surfaces but do not replace a permission model.
- Android's per-run Stop is reusable conceptually but not sufficient for Windows: add a global emergency stop and explicit Take Control/cancellation semantics; state clearly that already executed actions (external sends, file changes, UAC-elevated operations) are not undone.

---

## 11. Gaps, assumptions, and not-verified items

- **No committed Windows model spec**: as of this audit the workspace has only `README.md` and audit notes; the only in-workspace framing of the Windows permission/approval model is the machine-owned workflow draft `.ccode/workflow-drafts/phase0-droid-windows.dwf.ts` (not to be committed). The table in §10.2 interprets the assignment's vocabulary; the document writers should reconcile it with the actual user-approved Windows model if one is provided elsewhere.
- **External CLI permission defaults not verified**: whether Claude Code in `-p` mode actually executes the allow-listed tools without an additional permission-mode flag, how its `--settings` inline JSON merges with `/root/.claude/settings.json`, and what Pi does by default under `--mode rpc` are outside the Android repository. The source shows what Droid passes, not what the binaries decide. Earlier audit also marks Pi/OpenCode/Codex internal permission defaults unverified (`docs/audit/agent_sessions_providers.md:586`).
- **No runtime verification**: no Android build/test, no root/ADB run, no `su` prompt, no `appops`/`pm grant`/`settings put` behavior, no UAC or Windows behavior tested. All claims are static source readings.
- **Manifest/data-extraction comments vs implementation**: `usesCleartextTraffic="true"` is app-wide; the comment says local provider endpoints only and `providerUrlOk`/`droid-engine` enforce that for the provider paths I read. Other HTTP clients not audited here (e.g., updates, speech model downloads) were not exhaustively inspected for cleartext usage; they use https URLs in `Setup.kt:38-39` and `Updates.kt`, but I did not verify every network call in the app.
- **Accessibility/UX of confirmations**: I did not inspect Compose semantics/test tags comprehensively for approval-like dialogs; `ConfirmDialog` has a `"confirm"`/`"dismiss"` test tag (`Components.kt:158-160`), but focus trap/back behavior was not tested. No UI test was run.
- **`android-guard` edge cases**: guard only activates when `DROID_DISPLAY` is numeric (`android-guard:23`; `android:14-23`), and `android` wrapper sets it only when `AGENT_DISPLAY` is numeric. In a task `phone-agent` exports `AGENT_DISPLAY` (`phone-agent:93-106`), so normal runs are protected, but the fallback path runs without guard. This should be examined if the Windows port keeps any display-isolation analogue; it is not a permission guarantee.
- **`Access.ROOT` default before first check** (`Setup.kt:193`) means `setup.state.value.access` is ROOT until a check determines otherwise; `DroidApp.host` could therefore select `RootHost` briefly at startup before check completes (`DroidApp.kt:31-33`). I did not trace startup ordering/timing to see whether any command can execute in that window; flagging as a risk for anyone reading the privilege channel code, not a confirmed exploit.
- **No global stop/emergency control** exists in Android; do not claim parity for one. Lease timing means a killed app does not stop the current phone-agent immediately; the agent finishes current work until stdin closes on lease expiry.
- **Voice Match and assistant security** rely on Android keyguard; Windows has no direct equivalent. The source itself warns voice match is not liveness/identity proof (`VoiceMatch.kt:14-19`; `strings_settings.xml:186-189`); the Windows port should not present a voice-only unlock as equivalent to UAC or Windows Hello.
- **Straight-line source search is not a proof of absence** of every hidden permission behavior; however the manifest, engine flags, `Prefs.kt`, `Store.kt`, `Runner.kt`, `SettingsScreen.kt`, and assets were read in full or in all relevant sections, and targeted searches found no mode/detector code.
