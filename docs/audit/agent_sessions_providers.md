# Agent, Sessions, Providers, and Persistence Audit

Date: 2026-12-20

Audit area: sessions and history, Pi Agent integration, tool definitions and execution, providers and model settings, reasoning levels, API key storage, extensions/skills/MCP handling, and conversation persistence or migration.

Reference source: `<android-reference>` (read-only). Unless stated otherwise, paths and line numbers below are relative to that directory. No file in the reference repository was modified. This was a static audit: no build, test suite, app execution, or network check was run for this document. Findings that depend on behavior inside the external CLIs (`claude`, `codex`, `opencode`, `pi`) or Android itself are marked as not verified where the repository does not contain that behavior.

---

## Summary (for document writers and implementers)

- **Process model:** the app never calls an LLM directly. Every chat is a `Runner` that launches one `Proc` per run (and can keep a warm process). On Android the process is `su -c <enter.sh phone-agent ...>` for root, or a `Bridge`/proot command for no-root; `HostBackend.startCommand` builds the command (`app/src/main/java/com/adetkov/droid/Backend.kt:314-329`). `phone-agent` starts the hidden display, emits an `agent` JSON line with pid/display/port/token, then runs either Claude Code directly or `droid-engine` for Codex/OpenCode/Pi (`app/src/main/assets/setup/bin/phone-agent:86-175`).
- **Wire protocol:** the app and all engines speak a subset of Claude Code `stream-json` over stdin/stdout JSONL. Input user messages are `{"type":"user","message":{"role":"user","content":"..."}}` (`app/src/main/java/com/adetkov/droid/Stream.kt:214-217`). Output events parsed by the app are `agent`, `system` (`init`, `status`, `compact_boundary`), `assistant` (`text`, `tool_use`), `droid` (Droid's own agent→app commands), and `result` (`app/src/main/java/com/adetkov/droid/Stream.kt:39-77`). Codex, OpenCode and Pi are adapted to the same output by `app/src/main/assets/setup/bin/droid-engine`.
- **Pi is the default engine in the fork, but not the default in low-level constructors.** `Engine.of(null|unknown)` returns `Engine.PI` (`app/src/main/java/com/adetkov/droid/Engine.kt:45-46`), `SetupState.engine` defaults to `PI` (`app/src/main/java/com/adetkov/droid/Setup.kt:135`), and production `Runner` picks the engine through `SetupState.engineFor(prefs.engine.value)` (`app/src/main/java/com/adetkov/droid/DroidApp.kt:67`). `Store.create(...)` and `Runner`'s constructor default are still `Engine.CLAUDE` (`app/src/main/java/com/adetkov/droid/Store.kt:88`, `app/src/main/java/com/adetkov/droid/Runner.kt:108`), and legacy conversation records with no `engine` field load as `CLAUDE` (`Store.kt:187-188`).
- **Pi is embedded as a per-turn RPC child, not a library.** `droid-engine` launches `pi --mode rpc --provider droid-custom --model <model> [--thinking <level>] [--session-id <id>]` for each turn, with a fresh per-run agent directory containing `models.json` and a copy of `AGENTS.md`, a shared sessions directory, `PI_OFFLINE=1`, and the API key in the `DROID_PROVIDER_API_KEY` environment variable (`app/src/main/assets/setup/bin/droid-engine:931-1087`). It sends one `{"id":"1","type":"prompt","message":"..."}` line and translates Pi's `response`, `message_end`, `tool_execution_start`, and `agent_settled` events into the app's stream-json (`droid-engine:555-709`, `1018-1057`).
- **Pi installation:** `droid-install-engine pi` installs Node.js ≥ 22.19 (via `apk add nodejs npm`, with `nodejs-current npm` fallback), then installs `@earendil-works/pi-coding-agent` pinned to `PI_VERSION=1.10.0` with `npm install -g --prefix /root/.local --ignore-scripts`; only registry-not-found/refusal errors fall back to latest, and the actual version is recorded in `/root/.local/pi.version` (`app/src/main/assets/setup/bin/droid-install-engine:6-8,13-14,17-95`). First run with Pi chosen performs a light install with `DROID_SKIP_CLAUDE=1`, skipping Claude Code (`app/src/main/java/com/adetkov/droid/Setup.kt:321-345`; `app/src/main/assets/setup/install.sh:7-15,92-115`).
- **Provider data is file-based, versioned, and shared by Pi and Codex.** Setup writes an immutable generation under `/root/.droid/providers/<uuid>/provider.json` and optional `provider.key` (mode 600), then atomically points `/root/.droid/provider.current` at it (`Setup.kt:1457-1533`). The key is never in `provider.json`, app preferences, or arguments; Pi gets it via `DROID_PROVIDER_API_KEY`, Codex gets it via an env var named `DROID_PROVIDER_API_KEY` and `-c model_providers.droid_custom.env_key=...` (`droid-engine:229-255,505-510,970-978`). Legacy `/root/.droid/provider.json` + `provider.key` remain readable and are migrated/removed on save (`droid-engine:116-130`; `Setup.kt:1457-1533`).
- **Reasoning levels:** Codex offers `""`, `minimal`, `low`, `medium`, `high`, `xhigh`; Pi offers `""`, `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`; Claude/OpenCode offer only `""` (`app/src/main/java/com/adetkov/droid/Prefs.kt:13-29`). Pi's `off` is mapped to provider effort `"none"` in `thinkingLevelMap`; unsupported levels are hidden with `null` (`droid-engine:468-485`). `--thinking` is only passed when the selected model's configured levels include the chosen level (`droid-engine:541-552,565-573`).
- **Tools are mostly shell commands and a small `droid` control channel.** Claude is restricted by CLI flags to general tools (`Bash,Read,Write,Edit,Grep,Glob,WebSearch,WebFetch`) plus a `PreToolUse` hook for `/tmp/screen.png`; Pi/Codex/OpenCode use their own tool loops and the adapter only translates their tool events for display (`phone-agent:149-173`; `droid-engine:258-290,606-628`). The Linux provides `android`, `shot`, `tap`, `fill`, `droid`, and page JavaScript `droid.*` APIs; all are separate from model-provider tools (`system.md:1-28`; `droid:1-48`; `assets/page/droid.js:1-12,60-66`).
- **No Droid-managed extensions, skills, or MCP servers exist in the source.** Claude gets `--strict-mcp-config` and a tool list without `Skill`; the adapter translates Codex `mcp_tool_call` events if Codex emits them, and handles a Pi `prompt` response with disposition `"handled"` (for a Pi extension/input handler), but Droid writes/installs no MCP configuration, skills, or Pi extensions (`phone-agent:149-165`; `droid-engine:369-379,654-658`; repository-wide search results in §7). Whether Pi itself loads extensions/skills from default locations outside the per-run dir could not be verified from this repository.
- **Conversation persistence is one JSON file:** `filesDir/conversations.json` holds a JSON array of conversations, debounced 1500 ms after changes and written whole via temp-file + rename; results call `saveNow` to bypass the wait (`DroidApp.kt:63`; `Store.kt:69-131,193-203`). Message kinds, attachment fields, and engine field are defined in `Store.kt:24-62,133-190`. Old chats without `engine` load as Claude; unknown message kinds are dropped; unreadable entries are skipped and the file is copied to `.bad`; a conversation left `running:true` loads with a `STATUS "Interrupted"` message. Deletion removes the app-side record, agent session storage, attachments, page/app files, stills, notifications, and scheduled wake-ups (`Runner.kt:434-447`; `AgentService.kt:48-66`).
- **History is in-app plus a generated text mirror:** the home list sorts chats and the chat's `HistoryScreen` renders turns; after answers and at startup the app writes all chats as Markdown to `/root/.droid/chats.md` so the agent can search past conversations (`Runner.kt:394-409`; `DroidApp.kt:94`; `ChatScreen.kt:137-219`).

---

## 1. Engine/process architecture and transports

### 1.1 Backend/Proc contract

`Backend` is the single abstraction the runner uses (`app/src/main/java/com/adetkov/droid/Backend.kt:78-100`):

| Method | Contract in source |
|---|---|
| `start(sessionId, model, engine): Proc` | Starts a run, resuming `sessionId` if given, with the engine's model alias (`""` = engine default). `reasoning` is not a parameter; `HostBackend` reads it from app prefs at start time (`Backend.kt:79-80,154-157`). |
| `forget(sessionId, engine)` | Deletes that engine's own transcript. |
| `read(Doc)` / `write(Doc, text)` | Read/write a text file in Droid's Linux; `Doc.INSTRUCTIONS` is `root/.claude/CLAUDE.md` (`Backend.kt:38-46,84-85`). |
| `memory()` / `delete(note)` | Claude Code memory notes under `root/.claude/projects/-root/memory` (`Backend.kt:49-89`). |
| `fetch(path, to)` | Copies a file the agent showed from Droid's Linux to app local storage (at most 25 MB); false if missing/too big (`Backend.kt:90-91,224-236,284-285`). |
| `run(command, timeoutS)` | Runs `sh -c` in Droid's Linux, in `/root`, timeout default 120 s, output capped at 1,000,000 bytes; returns `(stdout+stderr, exit)` (`Backend.kt:92-93,238-256,278-279`). |
| `reply(pageId, json)` | Writes `/root/.droid/replies/<pageId>.json` for a waiting `droid show --wait`/notification command (`Backend.kt:94-95,262-264`). |
| `apps` | `/root/apps`, where chats' agent-made app folders live; `appDir(apps, conv)` = `$apps/<conv id without dashes, 12 chars>` (`Backend.kt:96-97,105-106,123-124`). |
| `chats(text)` | Writes `/root/.droid/chats.md` (`Backend.kt:98-103,258-260`). |

`Proc` (`Backend.kt:14-36`):

- `write(line)` writes one line to stdin; `closeStdin()`; `readLines(onLine)` blocks delivering stdout lines until EOF; `waitFor()` returns exit code; `kill(pid)` kills the run by phone-agent pid (not the local `su`/helper client); `alive` reports whether a warm process is still live; `lease(untilEpochSec)` extends the phone-agent lease; `error` is the last non-blank stderr line (truncated to 300 chars, used when a run exits without a result).
- `HostProc` implements this around a `Process`, with one ordered stdin writer thread and a stderr reader thread (`Backend.kt:349-381`). `lease` writes `{"type":"lease","until":<epochSec>}` to stdin (`Backend.kt:367`).

### 1.2 Reaching Droid's Linux and Android

`Host` has two implementations (`app/src/main/java/com/adetkov/droid/Host.kt:8-28`):

- `RootHost`: base `/data/local/droid`; `exec(cmd)` runs `ProcessBuilder("su", "-c", cmd)` (`Host.kt:18-22`).
- `ShellHost(adb)`: base `/data/local/tmp/droid`; `exec(cmd)` calls `helper.ensure().exec(cmd, mergeStderr)` through Droid's helper (`Host.kt:24-28`).

`enter.sh` provides the Linux entry (`app/src/main/assets/setup/enter.sh:1-70`):

- No-root path uses `/data/local/tmp/droid/rootfs` under `proot -0 --link2symlink --kill-on-exit`, bind-mounting `/dev`, `/proc`, `/sys`, Android shared storage at `/sdcard`, and the helper's `vd` folder; only `PROOT_TMP_DIR`, `HOME=/root`, `DROID_APK`, `DROID_BASE`, `DROID_HOST`, `DROID_BRIDGE`, `DROID_TOKEN`, `PATH`, language/term are passed in env (`enter.sh:6-21`).
- Root path uses `/data/local/droid/rootfs` with a private mount namespace (`busybox unshare -m --propagation private`), mounts `/proc`, `/sys`, rbind `/dev`, remounts `/dev` read-only unless `DROID_DEV=rw`, binds `/storage/emulated/0` to `$R/sdcard`, writes Android env to `$R/etc/android-env`, sets `oom_score_adj=200`, and `chroot`s (`enter.sh:23-70`).
- `HostBackend.start` also writes `etc/resolv.conf` using the network's DNS servers then the asset fallback, and writes `system.md` to `root/.droid/system.md` on every start (`Backend.kt:132-139,300-303`).

The no-root helper bridge protocol is documented at `app/src/main/java/com/adetkov/droid/Bridge.java:1-20` and implemented there and in `BridgeClient.kt:18-183`:

- Helper starts as shell user via `app_process`, listens on `127.0.0.1` random port, prints `port=N`, requires `DROID_TOKEN` at least 32 chars (`Bridge.java:45-62`).
- Mutual HMAC-SHA256 challenge using token; no token sent in clear (`Bridge.java:95-109`; `BridgeClient.kt:58-86`). Client sends random 32-byte A, server returns `HMAC(token, "droid-bridge-server"+A)` + random 32-byte B, client returns `HMAC(token, "droid-bridge-client"+B)`.
- Frames are `[1-byte type][4-byte big-endian length][payload]`; request types: `x` run `sh -c` with stderr merged, `X` stderr separate, `a` agent's `android` command that should die with caller; `p` ping, `q` quit (`Bridge.java:11-20,111-142`; `BridgeClient.kt:44-48,176-183`). Stream frames: client `i` stdin, `e` EOF, `k` SIGTERM; server `o` stdout, `r` stderr, `x` 4-byte exit (`Bridge.java:157-197,199-225`).
- `Bridge.run` injects `DROID_BRIDGE` and `DROID_TOKEN` into child env so `android` inside proot can call back (`Bridge.java:161-163`). `droid-bridge` Python client performs the same handshake and maps signals/broken pipes to killing the remote command (`app/src/main/assets/setup/bin/droid-bridge:1-97`).
- Note for Windows: this whole transport (`su`/`proot`/`Bridge`/Android shell) is Android-specific. The portable contract is the `Backend`/`Proc` interface plus `Host.exec`, and the CLI protocol in §3.

### 1.3 Scripts refreshed at each process start

On the first `HostBackend.start` in an app process (`scripts != h.base`), it kills any leftover `/usr/local/bin/phone-agent` from a prior app process, then installs current assets into `/usr/local/bin` by atomic rename: `droid`, `phone-agent`, `droid-engine`, `android`, `shot`, `tap`, `fill`, `droid-bridge`, `droid-install-engine`; also `enter.sh`, `vd-start.sh`, `vd-stop.sh` beside the Linux, and `android-guard` as `am`, `input`, `monkey`, `cmd` under `/usr/local/lib/droid/guard` (`Backend.kt:140-152,267-276,212-217`). This means script updates do not require Setup's Update; `settings.json` is not in that list and is installed by `install.sh` (`Backend.kt:267-268`; `install.sh:72-78`).

---

## 2. Engines, model choices, and session ids

### 2.1 Engine definitions

`app/src/main/java/com/adetkov/droid/Engine.kt:10-48`:

| Engine id | Label | Built-in model aliases | `sessionId` regex |
|---|---|---|---|
| `claude` | Claude Code | `""` (Default), `opus`, `sonnet`, `haiku` | `[0-9a-fA-F-]{36}` |
| `codex` | Codex | `""` (Default); `custom = true` | `[0-9a-fA-F-]{36}` |
| `opencode` | OpenCode | `""` (Default); `custom = true` | `ses_[A-Za-z0-9]{10,40}` |
| `pi` | Pi | `""` (Default); `custom = true` | `[A-Za-z0-9](?:[A-Za-z0-9._-]{6,78})[A-Za-z0-9]` (8–80 chars, start/end alnum) |

- `MODEL_NAME` = `[A-Za-z0-9._:/@+-]{1,80}`; `Engine.model(alias)` returns a typed model name for custom engines matching `MODEL_NAME`, otherwise the first built-in model; `validModel` accepts empty, known aliases, or (custom only) names matching `MODEL_NAME` (`Engine.kt:38-44`).
- `Engine.of(id)` returns the matching entry or `Engine.PI` for null/unknown, case-sensitive ids (`Engine.kt:45-46`; tested at `EngineTest.kt:49-57`).
- `Model` exposes `label` (string resource or alias) and `detail` (`Engine.kt:10-13`).

### 2.2 New-chat engine selection and readiness

`SetupState` (`Setup.kt:86-172`):

- `engine` defaults to `Engine.PI`; `engineDefaulted = true` when no explicit engine was saved (`Setup.kt:135-137`; `Prefs.kt:110-113`).
- `usable(e)`: Claude if `signedIn`; other engines if `others[e]?.installed && signedIn` (`Setup.kt:149-150`).
- `PREFERRED` fallback order is `PI, CODEX, OPENCODE, CLAUDE` (`Setup.kt:184-185`).
- `readyEngine = engine.takeIf(::usable) ?: PREFERRED.firstOrNull(::usable)` (`Setup.kt:151-153`).
- `engineFor(picked)`:
  - before a check has reached Linux (`!linuxChecked`): if `picked == PI && engineDefaulted && !usable(PI)`, fall back to the first other usable engine in `PREFERRED`; otherwise keep `picked`;
  - after check: `picked` if usable, else first usable in `PREFERRED`, else `picked` (`Setup.kt:159-168`; tested at `SetupTest.kt:99-122,438-452`).
- `Setup` displays/records `engine = app.prefs.engine.value` and `engineDefaulted = !app.prefs.engineChosen` (`Setup.kt:195-196,829,867-877`). `Setup.useEngine(e)` saves it explicitly (`Setup.kt:216`).
- First-run choices map: `Brain.PI -> Engine.PI`, `Brain.FREE -> Engine.OPENCODE`, `Brain.CHATGPT -> Engine.CODEX`, `Brain.CLAUDE -> Engine.CLAUDE`; `pick(b)` calls `setup.useEngine(b.engine)` (`SetupScreen.kt:254,310,414-420`).

### 2.3 Engine status checks

`Setup.checkEngines` (`Setup.kt:758-793`) probes `/root/.local/bin/<id>` executable:

- **Codex:** if a valid custom provider exists and its wire API is `responses`, `EngineStatus(installed=true, signedIn=true, provider=providerModel)`. Otherwise runs `codex login status`; only `"not logged in"` in output counts as signed out, other failures keep prior status (`Setup.kt:770-780`). First line of status output is shown as `line`.
- **Pi:** if valid custom provider exists, `EngineStatus(installed=true, signedIn=true, provider=providerModel)`; otherwise `EngineStatus(installed=true, signedIn=false, needsProvider=true)` (`Setup.kt:781-782`). Its detail string becomes "Installed, set up a custom provider in Setup" (`Setup.kt:58`).
- **OpenCode:** always signedIn true (free models need no key); `keys` is count parsed from `opencode auth list` `(\d+) credential` (`Setup.kt:783-787`).
- Provider validation is `isCustomProvider` (`Setup.kt:1336-1360`): matches `droid-engine`'s rules — valid `base_url`, optional `wire_api` in `{"chat","responses"}`, optional valid model, `models` must be array of objects with valid ids, and at least one model (top-level or first list entry). `providerAbsent` only clears app prefs when both `provider.current` and legacy `provider.json` are definitively absent (`Setup.kt:765-768,854-855`).
- `Setup.readProviderJson` resolves `provider.current` (regex `[A-Za-z0-9._-]{1,80}`) to `providers/<gen>/provider.json`, else falls back to legacy `provider.json` (`Setup.kt:745-756`).

### 2.4 Model settings

- `Prefs.models` flow maps each engine to its stored alias, default `""`, validated with `Engine.validModel` on load (`Prefs.kt:115-117`). Keys are `model` for Claude (legacy compatibility) and `model_<id>` for others (`Prefs.kt:211`). `setModel(e, v)` rejects invalid names and persists (`Prefs.kt:172-175`).
- UI shows model selector only for Claude (its multiple built-ins), or for custom engines `ModelItem`: built-in shortcuts, provider model list, and a "type another" dialog (`SettingsScreen.kt:211-236,415-447`). Changing model calls `prefs.setModel` and `runner.dropWarm()` (`SettingsScreen.kt:224-226`); choosing a model does not restart a running chat, only future runs.
- `model(alias)` for custom engines returns a `Model` with label alias if it matches `MODEL_NAME`, else default; default model detail resource is engine-specific (`Engine.kt:38`; tests `EngineTest.kt:130-140`).

### 2.5 Start command construction

`Backend.startCommand` (`Backend.kt:314-329`):

```
[DROID_DEV=rw ]DROID_APK='<apk>' <base>/enter.sh phone-agent[ --engine <id>][ --resume <sessionId>][ --model <model>][ --reasoning <level>]
```

- Claude omits `--engine` so older phone-agent in the rootfs still works (`Backend.kt:314-324`; `EngineTest.kt:18-21`).
- `--resume` is added only if `engine.sessionId.matches(sessionId)`; `--model` only if `engine.validModel(model) && model.isNotEmpty()`; `--reasoning` only if non-empty and in `reasoningLevels(engine)` (`Backend.kt:321-329`; tests `EngineTest.kt:32-47,64-70,77-107`).
- `DROID_DEV=rw` only when `protectDev` pref is off and host is root (`Backend.kt:154-156,324`).
- `HostBackend.start` passes this command to the host with stderr kept separate (`mergeStderr=false`) (`Backend.kt:157`).

`forgetCommand` (`Backend.kt:337-347`) returns `null` for any session id that does not match the engine regex, and otherwise:

- Claude: `rm -rf <base>/rootfs/root/.claude/projects/-root/<id>.jsonl <base>/rootfs/root/.claude/projects/-root/<id>`
- Codex: `<base>/enter.sh codex delete <id> >/dev/null 2>&1; find <base>/rootfs/root/.codex/sessions -name '*<id>*.jsonl*' -delete`
- OpenCode: `<base>/enter.sh opencode session delete <id>`
- Pi: `find <base>/rootfs/root/.droid/pi/sessions <base>/rootfs/root/.pi/agent/sessions -type f -name '*<id>*.jsonl' -delete 2>/dev/null`

Tests cover these exact strings (`EngineTest.kt:109-128`).

### 2.6 `phone-agent` behavior

Source: `app/src/main/assets/setup/bin/phone-agent:1-176`.

- Arguments: extracts `--engine` and `--reasoning` from anywhere in `"$@"`; keeps `--resume`/`--model` and any other args in order (and consumes a value after those flags so values that look like flags stay values) (`phone-agent:17-34`).
- Valid engine is `claude|codex|opencode|pi`; anything else emits `{"type":"result","subtype":"error","is_error":true,"result":"Unknown engine <id>."}` and exits 1 (`phone-agent:35,66-69`). `--reasoning` is kept only if `off|minimal|low|medium|high|xhigh|max`; otherwise dropped (`phone-agent:36-37`).
- Session existence check `has_session` per engine (`phone-agent:39-56`):
  - Claude: `/root/.claude/projects/-root/<id>.jsonl` exists.
  - Codex: `find /root/.codex/sessions -name "*<id>*.jsonl*"` non-empty.
  - OpenCode: DB `/root/.local/share/opencode/opencode.db` exists and `sqlite3 ... "SELECT count(*) FROM session WHERE id = '<id>'"` != 0.
  - Pi: `find /root/.droid/pi/sessions /root/.pi/agent/sessions -type f -name "*<id>*.jsonl"` non-empty.
  - If a `--resume` id is missing, the script shifts it off, sets `NEW_SESSION=true`, and continues with a new session (`phone-agent:55-56`). The `new_session` flag is sent in the `agent` line.
- Sets ImageMagick memory limits `MAGICK_MEMORY_LIMIT=256MiB`, `MAGICK_MAP_LIMIT=512MiB`, `MAGICK_AREA_LIMIT=64MP`, `MAGICK_THREAD_LIMIT=2`; derives hidden-display MAC from pid; creates 16 random bytes hex token; `BASE=${DROID_BASE:-/data/local/droid}` (`phone-agent:57-64`).
- `fail()` emits error result and exits (`phone-agent:66-69`). `cleanup` on EXIT: ignores signals, kills `$CLAUDE` if set, waits 1 s and kills tail/removes temp out, calls `android "sh $BASE/vd-stop.sh $MAC '$HELPER' '$AGENT_DISPLAY'"`, removes `/tmp/shot-$AGENT_DISPLAY.png`, `pkill -P $$` (`phone-agent:71-86`).
- Starts hidden display via `vd-start.sh` twice at most; parses `VD` values `displayId`, `pid`, `port`; prints `{"type":"agent","pid":$$,"display":...,"port":...,"token":"...","new_session":...}` as first stdout line (`phone-agent:86-117`).
- Sets `DROID_OUT`: if `/proc/$$/fd/1` is a pipe, `/proc/$$/fd/1`; else temp file `/tmp/droid-out-$$` tailed with `tail -f` (`phone-agent:107-117`). This is how `droid` events join engine output.
- Lease/first message: `FIRST_WAIT=180`, `LEASE=150`; `feed()` loops reading stdin with timeout; on expiry or timeout emits `{"type":"droid","op":"closed"}` and exits; lease lines matching `{"type":"lease","until":...}` are consumed and update deadline, never forwarded; each forwarded message extends deadline to at least now+150 (`phone-agent:119-144`). Stdin is duplicated to fd 3 (`exec 3<&0 </dev/null`) so setup commands do not consume it (`phone-agent:15-16`; docs `docs/how-it-works.md:93` describes same behavior).
- `cd /root`; writes engine brief for non-Claude engines:
  - Codex: `/root/.codex/AGENTS.md`; Pi: `/root/.droid/pi/AGENTS.md`; OpenCode: `/root/.config/opencode/AGENTS.md`.
  - Content: `grep -v /tmp/screen.png $SYSTEM` (system.md, omitting the Claude-only screen.png line), `\n\n# The owner's instructions\n\n`, then `/root/.claude/CLAUDE.md`; written to `AG.$$` then `mv -f` (`phone-agent:152-170`). This replaces the install-time symlink with a regular file (`install.sh:80-87`).
  - `--reasoning "$REASONING"` appended if non-empty, then `feed | python3 -I /usr/local/bin/droid-engine "$ENGINE" "$@" &` (`phone-agent:171-172`).
- Claude path: if `/root/.droid/system.md` non-empty, adds `--append-system-prompt-file /root/.droid/system.md`; runs `feed | claude -p "$@" --settings "$SCREEN_HOOK" --tools Bash,Read,Write,Edit,Grep,Glob,WebSearch,WebFetch --strict-mcp-config --input-format stream-json --output-format stream-json --verbose &` (`phone-agent:149-165`). `SCREEN_HOOK` is `{"hooks":{"PreToolUse":[{"matcher":"Read","hooks":[{"type":"command","command":"shot --hook"}]}]}}` (`phone-agent:158-160`). Comment explicitly says only general tools, so no skills in context and no Claude.ai connectors (`phone-agent:149-151`).
- Both paths `CLAUDE=$!; wait $CLAUDE`; `cleanup` runs on exit (`phone-agent:173-176`).

### 2.7 `Runner` lifecycle and session behavior

`Runner` (`app/src/main/java/com/adetkov/droid/Runner.kt`):

- Per-chat state (`Run`, `Runner.kt:155-188`): `proc`, `pid`, `port`, `token`, `session`, `stdinOpen`, `gotResult`, `stopped`, `deleted`, `queue`, `engine`, `idle`, `closer`, `exitTimer`, `watched`, `touched`, `closesAt`, `closeOnAnswer`, `handsOn`, `heldScreen`.
- Flows: `running` (working chats), `screens` (runs with or holding a screen, including exiting agents with no port), `results` `(id, text)`, `taps` `(id,x,y)` inferred from tool commands, `doing` (Dash `Work` status) (`Runner.kt:125-141`).
- `send(convId, text, files, data, wake, via)` (`Runner.kt:263-303`):
  - new chat if `convId == null`: `store.create(text.ifBlank { first file name.orEmpty() }, engine())`.
  - Drops a repeat of the last request if `repeats(...)` matches: same trimmed text, `data == null`, no files, less than `REPEAT_WITHIN=10_000` ms since last turn opener, no `STATUS` or `AGENT` after it (`Runner.kt:58-71,267-270`; tests `RunnerTest.kt:365-388`).
  - Clears `ownNote` for the chat (agent's own notification override).
  - If text is one of the engine's known slash commands and not wake/page/files, sends trimmed text literally without notes; otherwise builds `pageDone(id) + [wake text | agentText(text, files, data, via)]` (`Runner.kt:272-275`; `Stream.kt:34-37`).
  - Under lock: appends `USER` or `WAKE` message to store with `running=true`; if no run exists, creates `Run`, puts `RunInfo` in `screens` and `running`, starts `loop`; if stdin open, writes `TOOK_OVER + line` when user touched screen since last turn, resets touched/idle/gotResult; otherwise queues line (`Runner.kt:277-301`).
  - `agentText` behavior (`Stream.kt:189-211`): if `via` present, recursively builds normal text then appends `\n\n[<via>]`; else if `data != null`, appends `\n\n[Sent from your page: <data>]`; else for files one line each replacing `/storage/emulated/0/` with `/sdcard/`: `[Screenshot of my screen: path]`, `[Photo I just took: path]`, `[Attached: path]`; attaches lines after text with blank line.
- `retry(id)` (`Runner.kt:305-316`): returns null if chat running; finds last message with `opensTurn`; removes messages from that index onward; calls `send` with same text/files/data/wake flag; returns start index. `AgentService.retryTask` also deletes stills from that turn (`AgentService.kt:74-80`).
- `stop(id)` (`Runner.kt:318-348`): if no run, no-op; if answer already landed (`gotResult`), sets `closeOnAnswer` (unless idle), releases/lets exit, clears queue and adds `STATUS "Stopped"` only if queue was non-empty; otherwise marks `stopped=true`, closes stdin, clears queue, adds `STATUS "Stopped"` if not already stopped or if queue existed, then kills `pid` in background when known. Stop during startup kills once agent line reports pid (`Runner.kt:746-761`; test `RunnerTest.kt:85-96`).
- `prewarm(convId)` (`Runner.kt:210-248`): for a new chat (`convId == null`) starts with session `null`; for an existing chat it returns if the chat is missing or has no `sessionId` yet; picks engine/model; single global warm process `Warm(engine, session, model, proc, expiry)`; usable while alive and age < `WARM_USABLE=150_000`; dropped after `WARM_FOR=120_000`; `takeWarm` requires exact engine/session/model, removes and uses if usable else discards (`closeStdin` + read to end + wait); `starts` generation prevents use of a warm process that raced with a run start (`Runner.kt:195-248`; tests `RunnerTest.kt:113-161`). App calls prewarm while listening/typing (`MainActivity.kt:284,316,594`; `Assistant.kt:277,298`), drops on blank/stop/screen/error (`MainActivity.kt:293-294,315,454,595`; `SettingsScreen.kt:225,247`).
- `loop(id, run, first)` (`Runner.kt:664-716`): obtains engine/session from store, model from `model(e)` callback; takes warm or `backend.start(session, m, e)`; on start exception adds `STATUS` (`HELPER` prefix if `HelperException`) and clears queue; sets `run.proc`, `stdinOpen=!stopped`, writes initial batch + queued lines (first line gets `appNote(id)`), leases process; reads stdout lines into `handle`; after process exit clears run process fields, cancels timers/lease, clears waits, updates chat: if answer or stopped already recorded do nothing; if exit == 0 applies `Ev.Result(false, "")` (promotes last narration to answer); else adds `STATUS` (`STATUS_FAILED` or `FAILED + proc.error`); clears waitingOn. If queue empty, removes run from maps and marks `running=false`; if deleted while running forgets session.
- Warm prewarm starts with `backend.start(session, m, e)` only when chat already has session (`Runner.kt:210-221`).
- Holds/leases: `HOLD_FOR=10*60_000`, `LEASE_EVERY=60_000`, `LEASE_FOR=150_000`, `LEASE_SLACK=30_000`, `EXIT_WITHIN=30_000` (`Runner.kt:20-44`). After successful result, keeps process and screen for `holdFor` if `holdFor > 0 && !isError` and screen's port/token exist and `inUse(port, token)` true (`Runner.kt:780-804`); otherwise lets process exit. `hold` schedules closer and sends lease until `closesAt + LEASE_SLACK`, and tells the hidden screen `holdScreen(port, token, true/false)` via `tellHeld` (`Runner.kt:564-592`). `watching` pauses/resumes hold countdown; if handsOn and watch stops while working, sends `HANDS_OFF` (`Runner.kt:353-364`). `touched` while working sends `HANDS_ON` once (`Runner.kt:424-431`). `HANDS_ON`/`HANDS_OFF`/`TOOK_OVER` constants at `Runner.kt:52-56`.
- First-message/next-message annotations (`Runner.kt:366-392,411-422`): `appNote(id)` appends `[This chat's app is in <appDir>/]` plus `comingNote(id)` to first line of a process; `comingNote` lists `Later.pending` for the chat (`a notification` or `a wake-up`, `agentTime(at)`, text up to 160 chars, id first 8 chars). `pageDone(id)` prepends `[Since your last turn, on your page: ...]` for page actions done directly (up to 12 cached); `told(id)` prepends owner actions collected via `tell` (e.g., cancelled wake-ups).
- `handle` (`Runner.kt:746-831`) processes each `Ev`:
  - `Agent`: stores pid/port/token, updates `running` and `screens` info; if stopped and pid known, kills.
  - `Tap`: emits tap stream.
  - `Commands`: calls `keepCommands(engine, names)` (persists slash commands).
  - `Compacted`: no direct action (the `Conv.apply` adds NOTE).
  - `Droid`: if op `"closed"`, sets `stdinOpen=false` for that process (lease expired on phone); else `droid(id, ev)`.
  - `Step` / `Text`: marks chat working again via `wentOn` if an answer had landed; updates `doing`; `Text` sets `said=true`.
  - `Session`: updates `run.session` and wakes.
  - `Result`: computes `applied` if not error, text nonblank, and no `Act.Show` actions; applies immediately to store if `applied`; sets `gotResult=true`; evaluates `keep`/held; updates `app` from `inFront(port, token)` if success; if not held calls `letExit`; clears doing; emits `results`; calls `keepChats()`. Then copies any shown files/fetchShown and applies event/copies to store; if applied already avoids duplicate; on `answered` sets running=false unless woken; calls `store.saveNow()` on answered; manages running map when answered.
  - `Runner.droid` (`Runner.kt:472-500`) handles ops: `dash`, `show`, `look`, `look_done`, `later`, `later_cancel`, `say`, `notify`, `wait`/`gave_up`; unknown logged `"droid <op>: not known"`. `show` and `look` fetch page file into app storage under `shown(id)` and add `PAGE` message with `PageInfo`; `notify` tracks `ownNote`/`noteWaits` and adds a `STEP` line `chat_step_notified` for titled non-cancel non-progress non-at notes; `wait` updates waitingOn and note waits (`Runner.kt:472-540`).
- `dash(id, feel, words)` builds `{"feel":...,"words":...}`; accepts feeling name or JSON face; ignores if `moodOf` invalid; avoids duplicate consecutive DASH in a turn (`Runner.kt:453-458`).
- `answerPage` records reply in PAGE message data and calls `backend.reply(pageId, replyJson)` (`Runner.kt:461-467`).
- `closeScreens`, `watching`, `touched`, `tell`, `pageDid` as above.
- `Runner.delete(id)` (`Runner.kt:433-447`): gets conv session; marks active run deleted and calls `stop`; removes from store; calls `backend.forget(session, conv.engine)` if not active (or after exit if active); deletes attachments (delayed 10 s if active) and their parent folders.
- `Runner.retry`/`delete` tests: `RunnerTest.kt:98-111,707-749`.
- `Runner.keepChats` (`Runner.kt:394-409`): delay 5 s unless `now`; builds `"## " + title + " (" + yyyy-MM-dd HH:mm createdAt + ")\n\n" + transcriptText(c).substringAfter("\n\n", "")` for conversations sorted by `updatedAt` descending, joined by `"\n\n---\n\n"`; writes via `backend.chats(text)`. `transcriptText` includes only USER (with `[name]` lines for files) and AGENT (stripped Markdown) (`Attachments.kt:170-182`). `DroidApp.onCreate` calls `runner.keepChats(now = true)` (`DroidApp.kt:94`).

---

## 3. Stream-JSON protocol, events, and adapters

### 3.1 Input format

`Stream.userLine(text)` (`Stream.kt:213-217`) produces one line:

```json
{"type":"user","message":{"role":"user","content":"<text>"}}
```

`droid-engine.message_text` accepts either string `content` or a list of `{type:"text", text}` blocks joined with `\n`; non-user/invalid lines are ignored (`droid-engine:715-728`; test `test_droid_engine.py:762-768`). `phone-agent` lease lines are consumed before forwarding, so they never reach Claude/droid-engine (`phone-agent:130-143`).

### 3.2 App event parser

`parseLine(line)` (`app/src/main/java/com/adetkov/droid/Stream.kt:39-77`):

- Immediately returns empty for lines starting with `{"type":"user"` (skips tool results/screenshots) (`Stream.kt:40-41`).
- `type:"agent"`: `Ev.Agent(pid, port, token)` from `pid` (default -1), `port` (default -1), `token` (empty -> null); if `new_session` true also emits `Ev.Step(str(chat_step_new_session))` (`Stream.kt:45-49`).
- `type:"system"`:
  - `subtype:"init"`: emits `Ev.Session(session_id)` if nonempty and `Ev.Commands(slash_commands non-blank list)` from any `slash_commands` array (`Stream.kt:51-54`).
  - `subtype:"status"` and `status == "compacting"`: emits `Ev.Step(chat_step_compacting, Work.THINK)` (`Stream.kt:55`).
  - `subtype:"compact_boundary"`: emits `Ev.Compacted(auto = metadata.trigger == "auto", pre_tokens, post_tokens)` (`Stream.kt:56-58`).
- `type:"assistant"`: iterates `message.content` objects; `type:"text"` nonblank -> `Ev.Text`; `type:"tool_use"` -> `Ev.Step(stepText(c), workOf(c))` and optional `Ev.Tap` from command string (`Stream.kt:60-69`). `tapIn` looks in `input.command` for `input [-d N] [touchscreen] tap X Y` or shell command starting `tap X Y` (`Stream.kt:79-89`).
- `type:"droid"`: nonempty `op` -> `Ev.Droid(op, whole JSONObject)` (`Stream.kt:70`).
- `type:"result"`: session id if nonempty -> `Ev.Session`; then `Ev.Result(is_error (default false), result string)` (`Stream.kt:71-74`).
- Ignored/unknown lines return no events. Malformed JSON returns empty (`Stream.kt:42`).

`Stream.workOf` maps tool names/commands to `Work` enum `{THINK, LOOK, TAP, TYPE, SCROLL, OPEN, BACK, WAIT, READ, WEB, WRITE, RUN}` (`Stream.kt:91-131`). `stepText` chooses tool `input.description` first, otherwise readable strings based on file/image extension or tool name, otherwise `"<name> <command first 60 chars>"` (`Stream.kt:133-158`).

`Conv.apply(ev)` (`Stream.kt:160-187`):
- `Agent`, `Tap`, `Droid`, `Commands` leave conversation unchanged (runner handles them).
- `Session` sets `sessionId`.
- `Text` adds `Kind.NOTE`.
- `Step` adds `Kind.STEP`.
- `Compacted` adds `Kind.NOTE` with localized `compactedText`.
- `Result`: error adds `Kind.STATUS` with `ERROR + (result or STATUS_FAILED)`; success calls `finishTurn`:
  - finds last turn opener index; text = trimmed result; if existing AGENT in current turn has same trimmed text, no change;
  - else if last NOTE exists and (`text` empty or note text trimmed == text), changes that NOTE's kind to `AGENT`;
  - else if text nonempty adds `Kind.AGENT`;
  - else no change.
- `compactedText` formats `before`/`after` tokens as `k` rounded `(n+500)/1000` if ≥1000 and localized strings (`Stream.kt:24-28`).

`isCommand(text, known)` matches `/([A-Za-z][\w:-]*)(?:\s[\s\S]*)?` against trimmed text and checks group 1 in `known` (`Stream.kt:34-37`). `commandsFor` offers at most 5 slash commands (`ChatScreen.kt:583-602`).

### 3.3 `droid-engine` adapters

`droid-engine` is a Python script (shebang `#!/usr/bin/env python3`) with usage `droid-engine ENGINE [--resume SESSION_ID] [--model MODEL] [--reasoning LEVEL]`, `ENGINE` in `codex|opencode|pi`; `--replay ENGINE FILE` for tests (`droid-engine:1-16,1097-1147`). Its top-level loop (`Runner.run`) takes one stdin message at a time and calls `turn(msg, inbox.pending)`, so a message arriving mid-turn is queued as a separate next turn of the same engine session; closing stdin lets queued turns finish then exits (`droid-engine:731-760,1089-1094`).

Common translator:
- `Translator(session)`: holds session id, `announced`, `last_text`, `error`, `done`; `start()` emits init if session known; `end(code, stderr_tail)` picks stderr last line or default error, or "The agent ended without answering" if not done and no text; emits result `{type:"result", subtype:"error"|"success", is_error, result: error or last_text, session_id?}` (`droid-engine:292-323`).
- `emit(ev)` writes one JSON line + newline to stdout and flushes (`droid-engine:763-765`).
- `tool_use(name, description, **input)` emits `{"type":"assistant","message":{"content":[{"type":"tool_use","name":name,"input":{description,...,**input}}]}}`; `text_event` similarly (`droid-engine:283-290`).

**Codex** (`droid-engine:326-392`):
- Command: `codex exec [resume] --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox [-m model] [-c web_search="live"] [provider args] [-c model_reasoning_effort="<level>"] [session] -`; prompt goes to stdin (`Codex.prompt_on_stdin = True`) (`droid-engine:330-349`).
- Translator handles `thread.started` -> init session; `item.started`/`item.completed` for `agent_message` -> text, `command_execution` -> Bash tool step with description from `describe_command`, `file_change` -> Edit step, `mcp_tool_call` -> tool step named `item.tool` or `mcp`, `web_search` -> WebSearch; dedupes item ids (`droid-engine:356-387`).
- `turn.completed` sets done; `turn.failed` sets error from `error.message`; `error` saves soft error used only if turn didn't fail (`droid-engine:380-392`).
- `Runner.turn` for Codex calls `codex_provider(self.model)`; if invalid provider emits error result and returns; command uses selected model or provider model; env updated with provider env (`droid-engine:880-887`).

**OpenCode** (`droid-engine:395-460`):
- Command: `opencode run --format json --auto [--session id] [--model model]`, prompt on stdin (`droid-engine:399-408`).
- Env defaults: `OPENCODE_DISABLE_AUTOUPDATE=true`, `OPENCODE_CONFIG_CONTENT={"autoupdate": false, "snapshot": false, "share": "disabled"}` (`droid-engine:877-879`).
- Default model if none and no auth keys: runs `opencode models --verbose` and picks an active free model from provider `opencode` whose capabilities include `toolcall` and image input; if auth keys exist returns None (leaves choice to OpenCode) (`droid-engine:768-805`; tests `test_droid_engine.py:323-347`).
- Translator: `step_start`/`step_finish`, `text` -> text; `tool_use` with status completed/error -> step via `_step`; `step_finish` reason stop sets done; `error` accumulates messages; prefers specific error over "Unexpected server error" (`droid-engine:410-460`). Watchdog logs a model-call error after 60 s quiet and kills process group (`droid-engine:811-847,905-906`).

**Pi** is detailed in §4.

### 3.4 Session ids as data

- Claude/Codex regex accepts any 36-char hex/hyphen string; OpenCode `ses_` plus 10–40 alphanumerics; Pi 8–80 chars of `[A-Za-z0-9._-]` starting/ending alnum (`Engine.kt:21-35`).
- `droid-engine.new_session_id()` returns `uuid.uuid4().hex` (32 hex chars), accepted by both Pi and `Engine.PI.sessionId` (`droid-engine:463-465`; `test_droid_engine.py:506-509`).
- Session id is stored in `Conv.sessionId` on `Ev.Session` from init/result lines; agent line `new_session:true` adds a visible `Step` note that the session started over (`Stream.kt:45-49,51-53,71-74,161-164`).
- `Store` treats `sessionId` nullable; `Runner` starts a new session when null; `droid-engine` initializes a new Pi id when null (`Store.kt:44-58,168-189`; `Runner.kt:664-673`; `droid-engine:579-581,931-947`).

---

## 4. Pi Agent integration

### 4.1 Installation and update

`app/src/main/assets/setup/bin/droid-install-engine`:

- Header says Pi installs Node.js 22.19+ and npm with `apk` when needed, then `@earendil-works/pi-coding-agent` pinned to `PI_VERSION` (latest only if npm refuses that version), and records actual version (`droid-install-engine:6-8`).
- `PI_VERSION=1.10.0`; `PI_VERSION_FILE=/root/.local/pi.version`; `DEST=/root/.local/bin` (`droid-install-engine:12-14`).
- `node_ok` requires major >22 or major ==22 and minor >=19; `ensure_node` installs `apk add --no-cache nodejs npm`, falls back to `nodejs-current npm` if version too old, fails if still not ≥22.19 or npm missing (`droid-install-engine:17-49`).
- `install_pi`: if `/root/.local/bin/pi` exists, gets `PI_OFFLINE=1 pi --version` (first line, strips `pi `) and recorded version; skips if version equals pin or recorded is `pin:installed` (`droid-install-engine:51-62`). Otherwise `npm install -g --prefix /root/.local --ignore-scripts "$pkg@$PI_VERSION"`; on failure only `ETARGET|E404|notarget|No matching version|404 Not Found` falls back to unpinned `$pkg`, other errors fail (`droid-install-engine:64-80`). Verifies executable exists and `PI_OFFLINE=1 pi --version` succeeds, records `<pin>:<actual>` in `PI_VERSION_FILE`, prints `Installed pi <version>` (`droid-install-engine:81-95`).
- Codex/OpenCode installers are separate: GitHub latest release API, checksum from asset digest, musl assets (`codex-{aarch64,x86_64}-unknown-linux-musl.tar.gz`; OpenCode arm64 or x64 baseline musl), atomic `install -m 755`, skip if installed version matches (`droid-install-engine:97-129`).

`install.sh` calls `droid-install-engine` for every already-installed `codex`, `opencode`, `pi` after package upgrades (`install.sh:110-115`). `Setup.installEngine(e)` writes current `droid-install-engine` then runs `enter.sh droid-install-engine <e.id>` and checks (`Setup.kt:473-478`). Pi first-run flow: `SetupScreen` selects Pi -> `pick` saves engine -> auto `setup.install(installClaude = false)` -> `install.sh` with `DROID_SKIP_CLAUDE=1` if Claude not installed; then `LaunchedEffect` installs Pi if missing; page `PI_PROVIDER` shows provider form (`SetupScreen.kt:289-306,321-333,390-391,414-424`; `Setup.kt:321-345`).

### 4.2 Pi model configuration (`models.json`)

`droid-engine` constants (`droid-engine:54-63`): `PI_AGENT_DIR=/root/.droid/pi`, `PI_MODELS_JSON=/root/.droid/pi/models.json` (default path; each run uses its own run dir), `PI_PROVIDER_ID='droid-custom'`, `PI_THINKING=THINKING_LEVELS`, `PI_STALL_SECONDS=300`, `PI_EXIT_SECONDS=5`, `PI_KILL_SECONDS=2`, `PI_DUMMY_KEY='droid'`.

`pi_model_entry(model_id, context_window=None, max_tokens=None, reasoning=True, thinking_levels=None)` (`droid-engine:468-485`):

- `cw = context_window or 128000`; `mt = min(max_tokens or 16384, cw)` (maxTokens capped to context).
- `levels = [l for l in thinking_levels ... if l in THINKING_LEVELS]`; if empty uses all seven levels.
- Returns:
  ```json
  {
    "id": "<model-id>",
    "name": "<model-id>",
    "reasoning": true,
    "contextWindow": 128000,
    "maxTokens": 16384,
    "input": ["text", "image"],
    "thinkingLevelMap": {
      "off": "none", "minimal": "minimal", "low": "low", "medium": "medium",
      "high": "high", "xhigh": "xhigh", "max": "max"
    }
  }
  ```
  For levels not in the model's selected `levels`, the map value is `null` (hidden); `"off"` maps to `"none"` when included, otherwise `null` (`droid-engine:468-485`).

`pi_models_config(conf, selected=None)` (`droid-engine:488-510`):

```json
{"providers":{"droid-custom":{
  "baseUrl":"https://api.example.com/v1",
  "api":"openai-completions"  // or "openai-responses" when wire_api == "responses"
  "apiKey":"$DROID_PROVIDER_API_KEY"  // or literal "droid" when no key
  "models":[ /* pi_model_entry entries */ ]
}}}
```

- `model = (selected or '').strip() or conf['model']`.
- Legacy provider (`conf['legacy']`): one model entry for `model` with top-level limits or defaults, reasoning true, all levels; if no model, empty models (`droid-engine:495-500`).
- Non-legacy: entry per `conf['models']` preserving each model's limits/reasoning/thinking levels; if selected model not listed, inserts an entry at position 0 with provider-level limits and all levels (`droid-engine:501-504`).
- `write_pi_models(conf, selected=None, path=None)`: creates parent dir (0700), serializes config, leaves existing file untouched if identical, otherwise writes `<path>.<pid>.new` with mode 0600 then `os.replace`; cleans temp on error (`droid-engine:513-538`; tests `test_droid_engine.py:581-612`).

### 4.3 Per-turn agent directory and environment

`Runner.turn_pi(prompt)` (`droid-engine:931-1087`):

1. Reads provider with `read_provider()`; on `ValueError` sets provider None (`935-938`).
2. `model = self.model.strip() or (provider['model'] if provider else None)`. If provider is None or no model -> emits error result `"Set up a custom provider in Setup"` and returns without starting Pi (`939-942`).
3. Validates/resumes session: if existing session matches `[A-Za-z0-9](?:[A-Za-z0-9._-]{6,78})[A-Za-z0-9]`, uses it; else `new_session_id()` (`943-947`).
4. Creates `sessions_dir = /root/.droid/pi/sessions`, `run_dir = /root/.droid/pi/runs/<pid>-<uuid4().hex>` mode 0700 (`948-954`).
5. Writes `models.json` into `run_dir` via `write_pi_models(provider, model, path=...)`; copies `/root/.droid/pi/AGENTS.md` to `run_dir/AGENTS.md` (mode 0600, ignoring missing source) (`953-963`). On error removes run dir and emits `"Could not write Pi settings: ..."` (`964-967`).
6. Emits `system/init` with session id before launching Pi (`968-969`).
7. Command: `Pi.command(session, model, pi_thinking_for(provider, model, self.reasoning))` builds `['pi', '--mode', 'rpc', '--provider', 'droid-custom']`, then appends `'--model', model` (if model nonempty), `'--thinking', thinking` (if thinking in `PI_THINKING`), and `'--session-id', session` (if session given) (`droid-engine:565-573,970`; tests `test_droid_engine.py:484-495`). Note `pi_thinking_for` returns `''` if reasoning not in `PI_THINKING` or if `conf['models']` has matching entry whose `thinking_levels` doesn't include it (`droid-engine:541-552`).
8. Env: copy of `os.environ`; `PI_CODING_AGENT_DIR=run_dir`; `PI_CODING_AGENT_SESSION_DIR=/root/.droid/pi/sessions`; `PI_OFFLINE=1`; `DROID_PROVIDER_API_KEY=key` if key nonempty else removed (`droid-engine:971-978`).
9. Starts `pi` with stdin/stdout/stderr pipes, `start_new_session=True` (`droid-engine:979-985`). If start fails removes run dir and emits error result `"Could not start pi: ..."` (`982-985`).
10. Stderr reader keeps last 20 lines (`deque(maxlen=20)`) (`droid-engine:986-998`).
11. Stall watchdog checks every 1 s while not finished: if 300 s since last stdout line, sets `tr.error = 'Pi stopped answering'`, sends SIGTERM to process group, waits up to 2 s, then SIGKILL (`droid-engine:999-1017`; constants `60-62`).
12. Writes one prompt line to stdin: `{"id":"1","type":"prompt","message":"<prompt>"}` (UTF-8, JSON) and flushes (`droid-engine:1018-1022`).
13. Reads binary stdout line by LF (lone CR preserved), decodes UTF-8 replace, ignores blank/non-JSON lines; feeds dict events to `Pi` translator and emits resulting events; when `tr.done` closes stdin, starts a drain thread on stdout, breaks (`droid-engine:1031-1059`). If not done at EOF, closes stdin anyway (`1060-1065`).
14. Waits for process up to `PI_EXIT_SECONDS=5`; on timeout SIGTERM process group, wait up to 2 s, then SIGKILL (`1066-1074`). Joins drain up to 2 s; closes stdout only if drain not blocked; joins stderr reader up to 5 s; sets `self.session = tr.session or session`; removes run dir recursively; emits `tr.end(code, stderr_tail)` (`1075-1087`).

Tests verify args, env, prompt line, models.json path, AGENTS.md copy, run-dir cleanup, and exact child argv/env (`test_droid_engine.py:681-759`).

### 4.4 Pi RPC translator (`class Pi`)

Source `droid-engine:555-709`.

- `Pi.__init__(session)`: `Translator.__init__(session or new_session_id())` (`579-581`).
- `feed(ev)`:
  - Any event with `sessionId` string calls `_init(sid)` (emits `system/init` once) (`630-635`).
  - `type == "response"`: only handles the prompt response. If `command` key exists and != `"prompt"`, ignores; else if no `command` and `id` exists and `str(id) != "1"`, ignores (`636-643`).
    - failure (`success is False` or `error` truthy): extracts error message/string, sets `self.error` or `"The prompt failed"`, clears tentative, `done=True` (`644-651`).
    - success: if `data.disposition == "handled"`: clears tentative/aborted, `done=True` (extension or input handler consumed prompt; no `agent_settled` will come) (`652-658`). `"started"`/`"queued"` wait for `agent_settled` (`659`).
  - `type == "message_end"`: for `message.role == "assistant"` (`660-687`):
    - each content block: `type:"text"` nonblank -> sets `last_text`, emits assistant text event; `type:"toolCall"` with id -> if not seen, emits `_tool(name, _args(arguments))` (`663-674`). Note `toolCall` may be in `message.content` and deduped against `tool_execution_start` via `self.seen` ids.
    - `stopReason`: `"error"` sets `tentative_error = errorMessage or "The turn failed"` (does not end turn; Pi may retry); `"aborted"` sets `aborted=True` and `aborted_message`; any other clears tentative/aborted (`675-687`).
  - `type == "tool_execution_start"`: if `toolCallId` not seen, emits `_tool(toolName, _args(args))` (`688-690`).
  - `type == "agent_settled"`: sets `done=True`; if `aborted is True` or `self.aborted` -> error `tentative_error or aborted_message or "The turn was aborted"`; else if `tentative_error` -> error tentative; then clears tentative/aborted/message (`691-699`).
- `_args(value)`: if dict returns it; if non-empty string, tries `json.loads`, returns dict or `{}`; otherwise `{}` (`586-596`).
- `_tool(tool, args)` mapping (`606-628`):
  - `bash` -> `Bash` with `command=args.command`, description `args.description or describe_command(cmd)`
  - `read` -> `Read`; description `"Looking at the screen"` if path extension in `IMAGE_EXT=('.png','.jpg','.jpeg','.webp','.gif')`, else `"Reading <basename>"`
  - `write` -> `Write` description `"Writing <basename>"`
  - `edit` -> `Edit` description `"Editing <basename>"`
  - `grep` -> `Grep` description `"Searching files"` with optional pattern
  - `find` -> `Glob` description `"Searching files"` with pattern (from `pattern`/`glob`/`name`)
  - `ls` -> `LS` description `"Listing <basename>"` with path
  - anything else -> tool name or `"tool"`, description `"Using <tool>"` or `"Using a tool"`.
  - `_announce(cid)` dedupes by call id; missing id doesn't dedupe (`598-604`).
- `end(code, stderr_tail)` (`702-709`): if no error and not done -> error is last nonblank stderr line, else `"Pi exited with code <code>"` (if code nonzero) or `"Pi ended before the turn finished"`; if error none and done -> forces `code=0` (shutdown kill after settled isn't failure); delegates to `Translator.end`.
- Result event has `subtype` `"error"` or `"success"`, `is_error` boolean, `result` text (error or last_text), optional `session_id` (`Translator.end`, `313-323`).
- Recorded fixtures: `app/src/test/resources/engines/pi-new.jsonl` (lines 1-15: prompt response started, message updates, message_end text/toolCall, tool_execution_start/end, final message_end stop, agent_settled) and `pi-error.jsonl` (401 error -> result error) (`pi-new.jsonl:1-15`; `pi-error.jsonl:1-4`; adapter tests `EngineTest.kt:208-220`).

### 4.5 Pi instructions, sessions, and deletion

- Pi reads `AGENTS.md` from its agent dir; `phone-agent` writes `/root/.droid/pi/AGENTS.md` each run as `grep -v /tmp/screen.png system.md` + `# The owner's instructions` + owner's `/root/.claude/CLAUDE.md` (`phone-agent:153-170`); `droid-engine` copies it into each run dir (`droid-engine:956-961`). Thus Pi sees the filtered system brief and the owner's instructions, without the Claude `/tmp/screen.png` line.
- Sessions are shared at `/root/.droid/pi/sessions` via `PI_CODING_AGENT_SESSION_DIR` (`droid-engine:948,973`); phone-agent checks both `/root/.droid/pi/sessions` and fallback `/root/.pi/agent/sessions` for existing session files named `*<id>*.jsonl` (`phone-agent:50-52`); `forgetCommand` deletes `*<sessionId>*.jsonl` in both directories (`Backend.kt:345`; tests `EngineTest.kt:119-127`). The fallback `/root/.pi/agent/sessions` is recognized for older/default Pi layouts; current Droid writes sessions to the first dir.
- `droid-engine` removes the per-turn run dir after each turn (`droid-engine:1086`); only sessions persist in the shared dir.
- `PI_CODING_AGENT_DIR` points to run dir containing only `models.json` and `AGENTS.md`; Droid passes no `--no-extensions`/MCP/skills flags. Whether Pi discovers extensions/skills elsewhere is outside this repository and not verified here.

---

## 5. Providers, model settings, reasoning, and API keys

### 5.1 App preference storage (UI mirror)

`Prefs` uses `SharedPreferences("prefs", 0)` (`app/src/main/java/com/adetkov/droid/Prefs.kt:106-107`). Relevant keys and semantics:

| Key | Type | Meaning / source |
|---|---|---|
| `engine` | string | explicitly chosen engine id; absence means default Pi (`Prefs.kt:110-113,171`). |
| `model` | string | Claude model alias (legacy key) (`Prefs.kt:115-117,211`). |
| `model_<engineId>` | string | model alias for non-Claude engines (`Prefs.kt:115-117,211`). |
| `reasoning_<engineId>` | string | reasoning/thinking level for Codex/Pi; persisted only if valid (`Prefs.kt:118-122,177-181`). |
| `provider_set` | boolean | custom provider saved (`Prefs.kt:123-130,186-194`). |
| `provider_url` | string | base URL (`Prefs.kt:124-130`). |
| `provider_model` | string | default model (`Prefs.kt:124-130`). |
| `provider_wire_api` | string | `chat` or `responses`; invalid falls back `chat` (`Prefs.kt:128,186-194`). |
| `provider_models` | string JSON | array of `{id, context_window, max_tokens, reasoning, thinking_levels}` (`Prefs.kt:71-103,129,192`). |
| `commands_<engineId>` | string | engine slash commands joined by `\n` (`Prefs.kt:202-210`). |
| `theme`, `speak`, `home_page`, `protect_dev`, `home_chat`, `home_asked`, `not_now` | various | other app settings (`Prefs.kt:109,131-163,212-214`). |

`ProviderPrefs` (`Prefs.kt:54-61`) has `set`, `url`, `model`, `wireApi` (default `chat`), `models`. `ProviderModel` has `id`, `contextWindow` (0 = unknown/default), `maxTokens` (0 = unknown/default), `reasoning` (default true), `thinkingLevels` (default all 7) (`Prefs.kt:45-52`). JSON serialization uses snake_case keys (`Prefs.kt:71-81`); parser drops malformed entries, unknown levels, negative limits; missing `reasoning` defaults true; missing/empty valid levels become all `THINKING_LEVELS` (`Prefs.kt:84-103`; tests `SetupTest.kt:288-303`).

`Prefs.setProvider` filters blank ids and duplicates, normalizes wire, sets state and prefs (`Prefs.kt:186-194`). `clearProvider` removes all provider prefs and, for Codex and Pi, clears any model that `staleProviderModel` considers from the provider (`Prefs.kt:63-69,195-201`; tests `SetupTest.kt:225-237`).

### 5.2 Provider files in Droid's Linux (source of truth)

`droid-engine` constants (`droid-engine:35-52`):

- `CODEX_PROVIDER_ID = 'droid_custom'` (underscore)
- `PROVIDER_JSON = '/root/.droid/provider.json'`, `PROVIDER_KEY = '/root/.droid/provider.key'` (legacy)
- `PROVIDER_POINTER = '/root/.droid/provider.current'`
- `PROVIDERS_DIR = '/root/.droid/providers'`
- `CODEX_REASONING = ('minimal','low','medium','high','xhigh')`
- `WIRE_APIS = ('chat','responses')`
- `THINKING_LEVELS = ('off','minimal','low','medium','high','xhigh','max')`
- `MODEL_ID = ^[A-Za-z0-9._:/@+-]{1,80}$`
- defaults/limits `DEFAULT_CONTEXT_WINDOW=128000`, `DEFAULT_MAX_TOKENS=16384`, `MAX_CONTEXT_WINDOW=10_000_000`, `MAX_MAX_TOKENS=1_000_000`.

`_provider_paths()` (`droid-engine:116-130`): reads `provider.current`; if it matches `[A-Za-z0-9._-]{1,80}` and `providers/<gen>/provider.json` is a file, returns that JSON path and its sibling `provider.key`; otherwise returns legacy pair. This resolution happens per engine start/turn, so a running process uses the snapshot it read.

`read_provider()` (`droid-engine:133-211`) returns `None` if file missing; raises `ValueError` for invalid JSON/non-object, missing/invalid `base_url` (validated by `valid_provider_url`), unknown `wire_api`, invalid `model`/`models` ids, non-list `models`, non-object model entries. Normalized fields:

- `base_url` trimmed; must be `https` any host or `http` to localhost/private LAN (`valid_provider_url`/`local_host`, `droid-engine:90-113`).
- `wire_api` trimmed lower; empty -> `chat`; must be in `('chat','responses')`.
- `model` trimmed; null if absent; non-string invalid; must match `MODEL_ID`.
- `context_window`/`max_tokens` read from camelCase/snake_case top-level keys via `_int_field` positive int ≤ max; invalid ignored.
- `models`: each entry object with valid nonempty id; duplicate ids skipped; per-model `context_window`/`max_tokens` from model keys or top-level values or defaults; `reasoning` boolean default true; `thinking_levels` filtered to `THINKING_LEVELS`, deduped, empty/invalid -> all seven; output includes `{id, context_window, max_tokens, reasoning, thinking_levels}`.
- `legacy = not models`; if legacy and `model`, creates one model entry with top-level limits or defaults, reasoning true, all levels; if no `model` and models list nonempty, `model = models[0]['id']`.
- `key` read from `provider.key` only (trimmed), missing -> `''`. Never read from provider.json.
- Returns `{base_url, model, wire_api, key, models, context_window, max_tokens, legacy}`.

`SAVE_PROVIDER` helper in `Setup.kt:1457-1533` is executed as `enter.sh python3 -I -c '$SAVE_PROVIDER'` with `providerPayload(conf)` on stdin (`Setup.kt:426-429,1432-1448`). Behavior:

- Reads stdin JSON: `{base_url, model, wire_api, key, keep_key, models}`; `models` array `{id, context_window, max_tokens, reasoning, thinking_levels}`.
- Reads active snapshot/legacy to preserve old fields and key; builds `conf` from old excluding `key`, `models`; if `models` is a nonempty list, removes old top-level `context_window`/`contextWindow`/`max_tokens`/`maxTokens` and sets `models`; sets `base_url`, `model`, `wire_api` (default `chat`); pops `key`.
- Creates new generation dir `/root/.droid/providers/<uuid4.hex>` mode 0700; writes `provider.json` mode 0600 via `write_file` using `os.fchmod`; key from stdin, or old key if blank and `keep_key` true; writes `provider.key` as `key + '\n'` mode 0600 if nonempty.
- Atomically replaces `provider.current` using `.new` temp + `os.replace` (`Setup.kt:1519-1521`).
- Removes legacy `provider.json`/`provider.key`; removes all other `providers/*` except new generation and `old_gen` (the previously active generation is retained, older ones deleted) (`Setup.kt:1522-1532`).
- Note there is no explicit fsync in this Python `write_file` (it uses write/fchmod), unlike Store's `writeWhole`; atomic pointer replace is the consistency point.

`Setup.providerSettings(ProviderConfig)` (`Setup.kt:1383-1429`) validates/normalizes before save: URL valid, wire in `WIRE_APIS` default `chat`, model matches `Engine.MODEL_NAME` (not empty), limits positive within max or defaults, levels filtered to `THINKING_LEVELS` distinct or all, selected model becomes first in `models` with `contextWindow`/`maxTokens`/`reasoning`/`levels`; other models keep their own positive limits or default to selected limits and share `reasoning`/`levels`, invalid/blank/duplicate ids dropped. `keepKey` is set only when `c.keepKey && key is blank && sameOrigin(savedUrl, url)`; savedUrl must be nonblank and same scheme/host/port (`Setup.kt:1425-1428`; `ProviderModels.sameOrigin` `Setup.kt:1161-1170`). Tests `SetupTest.kt:305-390`.

`Setup.customProvider(c)` then sets `prefs.setModel(Engine.PI, conf.model)`, `prefs.setModel(Engine.CODEX, conf.model)`, `prefs.setProvider(conf.baseUrl, conf.model, conf.wireApi, conf.models)`, drops warm process, and re-checks (`Setup.kt:426-435`). `clearCustomProvider()` runs `rm -rf /root/.droid/provider.current /root/.droid/providers /root/.droid/provider.json /root/.droid/provider.key`, clears prefs, drops warm, checks (`Setup.kt:449-456`).

### 5.3 Model fetching

`Setup.fetchProviderModels(baseUrl, key, keepSavedKey)` validates URL then calls `ProviderModels.fetch(url, providerFetchKey(host, key, keepSavedKey))` (`Setup.kt:443-447`). `providerFetchKey` uses typed key if nonblank or if `keepSavedKey` false; otherwise runs shell `PROVIDER_KEY_SH` through `host.exec(enter.sh sh -c ...)` to cat active snapshot `provider.key` or legacy `provider.key` (`Setup.kt:1105-1133`; test `SetupTest.kt:254-286`).

`ProviderModels` (`Setup.kt:1139-1251`):
- `TIMEOUT_MS=15_000`, `MAX_REDIRECTS=5`, `MAX_BODY_BYTES=4*1024*1024`.
- `candidateUrls`: trim trailing slash; `$base/models`; if base does not end with `/v1`, also `$base/v1/models` (`1145-1151`).
- `fetch`: loops candidate URLs; success for any 2xx parses models and requires nonempty else error `setup_err_models_empty`; 404 on first falls through to next candidate, any other non-2xx throws `setup_err_models_http` (`1172-1194`).
- `get`: rejects URL via `providerUrlOk`; manual redirect loop with `instanceFollowRedirects=false`; each `Location` resolved and validated by `providerUrlOk`; max 5 redirects; if target not same origin (`sameOrigin` = scheme+host+port) drops `Authorization`; sends `Accept: application/json` and, while auth, `Authorization: Bearer <key>`; timeouts 15 s; reads body capped; `safeMessage` replaces key with `***` in exception messages (`1196-1250`; tests `SetupTest.kt:239-252`).
- `parseModelsResponse` (`Setup.kt:1266-1292`): accepts JSON array, or object with `data` or `models` array; for each object id from `id` or `name` trimmed nonempty; context window from `context_length`, `context_window`, `max_context_length`, `max_input_tokens` (or inside `top_provider`); max output from `max_output_tokens`, `max_tokens`, `max_completion_tokens` (or top_provider aliases in different order); positives only; distinct by id; malformed JSON -> empty (`SetupTest.kt:197-223`).

`ProviderFormFields` / `ProviderFormState` (`SetupScreen.kt:854-1049`) prefill from `ProviderPrefs`, never put key into saveable state; `config()` sends typed fields; fetched models are stored with limits; form lets user edit context window and max tokens for default model, wire API segmented `chat`/`responses`, reasoning switch, and per-level thinking chips (at least one level stays selected) (`SetupScreen.kt:855-1047`). Save button enabled only when URL and model nonblank (`SetupScreen.kt:422,1109-1112`). On saved provider, edit/clear UI (`SetupScreen.kt:1057-1115`). API key field is password-masked with show/hide eye (`SetupScreen.kt:823-849`); if saved key exists and not removed and key field blank, "Remove saved key" link appears (`SetupScreen.kt:937-941`).

### 5.4 Provider mapping for Codex

`codex_provider(selected=None)` (`droid-engine:229-255`):

- Reads provider; returns `(None, [], {})` if no provider or `wire_api != "responses"` (Chat Completions provider is Pi-only; Codex stays on native sign-in) (`237-239`; tests `test_droid_engine.py:227-239`).
- `model = (selected or '').strip() or conf['model']`.
- Args: `-c model_provider="droid_custom"`, `-c model_providers.droid_custom.name="Custom"`, `-c model_providers.droid_custom.base_url="<json-encoded URL>"`, `-c model_providers.droid_custom.wire_api="<responses>"`; if key nonempty adds `-c model_providers.droid_custom.env_key="DROID_PROVIDER_API_KEY"` and env `DROID_PROVIDER_API_KEY=key` (`241-250`).
- Context window: matching model's `context_window` if >0 else provider top-level `context_window`; if >0 adds `-c model_context_window=<int>` (`251-254`).
- `Codex.command` adds reasoning only if in `CODEX_REASONING`: `-c model_reasoning_effort="<level>"` (`331-347,343-344`; test `test_droid_engine.py:81-95`).
- Key is never in argv (`test_droid_engine.py:259-263`).

### 5.5 Reasoning / thinking levels

Constants (`Prefs.kt:12-37`):
- `REASONING_LEVELS = ["", "minimal", "low", "medium", "high", "xhigh"]` (Codex UI choices; `""` = engine default)
- `PI_REASONING_LEVELS = ["", "off", "minimal", "low", "medium", "high", "xhigh", "max"]` (Pi UI choices; `""` = default)
- `THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"]` (no empty; provider model levels)
- `reasoningLevels(e)`: Codex -> `REASONING_LEVELS`; Pi -> `PI_REASONING_LEVELS`; else `[""]` (`Prefs.kt:18-23`).
- `piLevelsFor(model)`: filters `PI_REASONING_LEVELS` to empty plus levels in `model.thinkingLevels` if that yields a nonempty set; unknown/null model -> all seven (`Prefs.kt:25-29`; tests `SetupTest.kt:420-436`).
- `Prefs.setReasoning(e, v)` accepts only levels in `reasoningLevels(e)` and persists under `reasoning_<id>`; `setReasoning(v)` is Codex legacy setter (`Prefs.kt:177-185`).

Passing levels:
- `Backend.reasoningFlag(engine, reasoning)` emits ` --reasoning <level>` only if nonempty and in `reasoningLevels(engine)`; Claude/OpenCode always empty (`Backend.kt:327-329`; tests `EngineTest.kt:77-107`).
- `phone-agent` validates `off|minimal|low|medium|high|xhigh|max` (so Codex `""` only; `off/max` would be accepted by phone-agent but never sent by app because not in `reasoningLevels(CODEX)`) and forwards `--reasoning` to `droid-engine` (`phone-agent:6-7,36-37,171`).
- `droid-engine` parses `--reasoning` and:
  - Codex: only if in `CODEX_REASONING` -> `-c model_reasoning_effort="<level>"` (`droid-engine:343-344`).
  - Pi: `pi_thinking_for(provider, model, reasoning)` returns level only if in `PI_THINKING` and, when provider has a matching model entry, if level in that entry's `thinking_levels`; otherwise `''`; then `--thinking <level>` appended only if nonempty (`droid-engine:541-552,565-573,970`; tests `test_droid_engine.py:497-504,643-659`).
- Pi's models.json maps UI levels to provider reasoning effort strings: `off` -> `"none"`; `minimal`..`max` unchanged when enabled; disabled levels `null` (`droid-engine:468-485`; tests `test_droid_engine.py:525-559`).
- Settings UI shows `How hard it thinks` for Codex and Pi; Pi levels filtered by selected provider model; labels via `reasoningLabel` (`SettingsScreen.kt:237-251,295-305`). Changing reasoning drops warm process (`SettingsScreen.kt:247`). `SettingsScreen` uses `ThinkingChoices` wrapping pills 4 per row (`SettingsScreen.kt:462-481`).

### 5.6 API key and credential storage

| Credential | Where stored | Written / read by |
|---|---|---|
| Custom provider API key | `/root/.droid/providers/<generation>/provider.key` mode 0600 (or legacy `/root/.droid/provider.key` for older installs); never in `provider.json`, app prefs, or argv | `Setup.kt:1457-1533` (`SAVE_PROVIDER`), `providerFetchKey` `Setup.kt:1105-1133`, `droid-engine:116-130,205-209` |
| Codex ChatGPT sign-in / API key | `codex login` state in Linux (exact file not in source; Codex-managed); API key entered via `codex login --with-api-key` on stdin (`Setup.kt:382-413`) | `Setup.signInCodex`, `Setup.codexApiKey`; status via `codex login status` (`Setup.kt:775-780`) |
| OpenCode provider keys | `/root/.local/share/opencode/auth.json` mode 0600, JSON object `{provider: {"type":"api","key": key}}` | `Setup.openCodeKey` (`Setup.kt:458-465`) and `SAVE_KEY` (`Setup.kt:1535-1553`); read via `opencode auth list` count (`Setup.kt:783-787`) and `droid-engine.opencode_has_keys` (`droid-engine:783-792`) |
| Claude login | Claude Code's own OAuth storage under Linux `/root/.claude` (exact files not in source); status via `claude auth status --json` parsing `loggedIn`, `email`, `subscriptionType` | `Setup.signIn` (`Setup.kt:351-376`), `authStatus` (`Setup.kt:1039-1044`), `check` (`Setup.kt:843-851`) |
| Pi / custom provider key in engine process | not persisted by Pi; passed as env `DROID_PROVIDER_API_KEY` for each Pi turn; models.json `apiKey` is `"$DROID_PROVIDER_API_KEY"` or literal `"droid"` when keyless | `droid-engine:505-510,970-978` |

Additional security details:
- Provider fetch with explicit key keeps key out of logs by `safeMessage` (`Setup.kt:1247-1250`); redirect auth dropped across origins (`Setup.kt:1217-1223`).
- `SettingsScreen` provider form key is kept only in memory, not `rememberSaveable` (`SetupScreen.kt:854-872`); generic `KeyEntry` key is `remember` not saveable (`SetupScreen.kt:1119-1137`).
- `SAVE_PROVIDER` sets directory modes 0700 and file modes 0600 via `write_file` (`Setup.kt:1457-1494,1509-1518`); `SAVE_KEY` uses mode 0600 and atomic replace (`Setup.kt:1535-1553`).
- `droid` command/event and engine keys: provider key is not written to `provider.json`; `provider.key` is read by `read_provider` at each turn; each Pi turn writes its own `models.json` with `apiKey` placeholder rather than embedding key (`droid-engine:505-510,953-978`).

### 5.7 Provider migration / legacy behavior

- Legacy single-file `/root/.droid/provider.json` + `provider.key` is accepted when `provider.current` is absent or points to missing generation (`droid-engine:116-130; 133-211`). Legacy file may omit `models`; `read_provider` synthesizes one model entry from top-level `model` and limits (`droid-engine:198-202`; tests `test_droid_engine.py:132-149`).
- `SAVE_PROVIDER` reads the current generation (or legacy via `current_paths`), writes a new generation, removes legacy files, and drops generations other than new and previous one (`Setup.kt:1466-1532`).
- `Setup.readProviderJson` reads current generation then legacy fallback for status checks (`Setup.kt:741-756`).
- `isCustomProvider` in Setup mirrors `read_provider` validation so UI readiness matches engine readiness (`Setup.kt:1331-1360`; tests `SetupTest.kt:392-418`).

---

## 6. Tools and execution

### 6.1 Claude tools and permissions

- `install.sh` writes `assets/setup/settings.json` to `/root/.claude/settings.json` (mode 644) on install; content:

```json
{
  "permissions": {
    "allow": ["Bash", "Read", "Write", "Edit", "Grep", "Glob", "WebSearch", "WebFetch"]
  },
  "cleanupPeriodDays": 3650
}
```

(`app/src/main/assets/setup/settings.json:1-6`; installed at `install.sh:77-78`).

- `phone-agent` Claude invocation additionally passes `--tools Bash,Read,Write,Edit,Grep,Glob,WebSearch,WebFetch` and `--strict-mcp-config`, plus the `PreToolUse` hook `shot --hook` for `Read` (`phone-agent:149-165`). It does not pass `--disable-slash-commands`; engine slash commands work as owner messages (docs `docs/how-it-works.md:89`). Comment: tools exclude `Skill`, so skills are not in Claude's context, and no Claude.ai connectors (`phone-agent:149-151`).
- `system.md` tells the agent the tools available on all engines: "The tools are Bash, Read, Write, Edit, Grep and Glob on every engine (Pi's bash, read, write, edit, grep and find map to them)" (`app/src/main/assets/setup/system.md:3`). It also documents shell commands `android`, `shot --text`, `shot`, `tap`, `fill`, `droid ...`, `apk add`, and `/root/.droid/chats.md` (`system.md:5-28`).

### 6.2 Shell command tools inside Droid's Linux

- **`android '<command>'`** (`app/src/main/assets/setup/bin/android:1-25`):
  - If `AGENT_DISPLAY` is numeric and safe, constructs shell prefix that checks `$DROID_BASE/rootfs/usr/local/lib/droid/guard/input` exists, exports `DROID_DISPLAY=$AGENT_DISPLAY` and prepends guard dir to `PATH`; if display missing/invalid, refuses rather than letting a tap reach owner's screen (`android:12-23`).
  - If `DROID_BRIDGE` set, execs `python3 -I /usr/local/bin/droid-bridge "$P$*"`; else `exec chroot /proc/1/root /system/bin/sh -c ". /data/local/droid/rootfs/etc/android-env; $P$*"` (`android:24-25`).
  - `android-guard` is installed as `am`, `input`, `monkey`, `cmd` (`install.sh:73-75`; refreshed by `Backend.kt:148-150,273-274`). It injects `--display $DROID_DISPLAY` for `am start`/`start-activity` unless `--display` given; `input` adds `-d $DROID_DISPLAY` unless `-d` or device class given; `monkey -p APP` resolves launcher activity and opens it with `am start -n` on hidden display; `cmd input`/`cmd activity start` route through its own `input`/`am` wrappers (`app/src/main/assets/setup/android-guard:25-68`). If `DROID_DISPLAY` unset/non-numeric, passes through to real command (`android-guard:23`).
- **`shot`** (`app/src/main/assets/setup/bin/shot:1-177`):
  - Uses helper directory `V=/data/local/tmp/droid/vd/$AGENT_DISPLAY`, path `D=${DROID_HOST-/proc/1/root}$V`, output `/tmp/shot-$AGENT_DISPLAY.png` (`shot:14-16`).
  - `ask KIND [REQUEST]` writes request to helper via rename, waits up to 10 s for `.done` (`shot:18-27`).
  - Default `shot` requests a screenshot, copies helper's `shot.png` to output, prints path and whether screen was still changing (`shot:33-38,74-77`).
  - `shot --hook` reads tool input JSON on stdin; if it references `/tmp/screen.png`, takes shot and either denies with reason (no display/shot failure) or allows with `updatedInput.file_path` set to `/tmp/shot-$AGENT_DISPLAY.png` and optional `additionalContext` when changing (`shot:41-53`).
  - `shot --text` asks helper for `ui.xml` (fallback `android "uiautomator dump --windows $V/ui.xml"`), parses XML in Python, filters display id, strips empty nodes, outputs lines `label  @x,y  [flags]` for text/desc/edit fields/checkable/scrollable with center coordinates and flags (`text`, `field`, `password`, `focused`, `on/off`, `selected`, `disabled`, `scrolls: more ...`) (`shot:79-140`).
  - `shot --tap`/`shot --fill` implement `tap`/`fill` (see below) (`shot:54-71,142-176`; scripts `tap`/`fill` exec `shot --tap`/`--fill`, `bin/tap:1-3`, `bin/fill:1-3`).
  - `tap X Y` -> `android "input tap $1 $2"`; `tap LABEL` looks up exact casefold label/desc/text among parsed lines, dedupes near-equal hits, errors if disabled/ambiguous/not found, else emits `TAP x y ...` and runs `android "input tap ..."` (`shot:68-72,142-176`).
  - `fill [FIELD] TEXT` sends `FIELD\nTEXT` to helper `fill` request, prints helper result, exits success only if output contains `now holds|filled the password|typed it` (`shot:54-67`).
- **`droid`** command (`app/src/main/assets/setup/bin/droid:1-571`; shebang `#!/usr/bin/python3 -I`):
  - Help/docstring documents subcommands: `dash`, `feelings`, `say`, `show`, `look`, `notify`, `wait`, `later` (`droid:1-48`).
  - Writes events to `$DROID_OUT` as one JSON line `{"type":"droid", ...}`; refuses if env absent ("works inside a Droid task only"); max line 4000 bytes (`droid:100-119`). `REPLIES=/root/.droid/replies` (`droid:61`).
  - `dash FEELING [WORDS]`: feeling name from `FEELINGS` excluding `WORK` mood-only entries, or JSON face with allowed keys `FACE`; emits `op:"dash", feel, words[:200]` (`droid:62-92,144-168`). `WORK` feelings are notification-picture only (`droid:89-90`).
  - `say TEXT`: emits `op:"say", text[:4000]` (`droid:545-549`).
  - `show FILE [--full|--float|--home] [--wait] [--id ID] [--timeout SECS]` (`droid:200-232`): file must exist/readable and size 1..2,000,000 bytes; default id `"app"` if path under `/root/apps/<app>/...`, else 8 hex uuid; custom id `[A-Za-z0-9_-]{1,64}`; removes old reply file; emits `op:"show", path(realpath), id, where, wait`; with `--wait` waits for `/root/.droid/replies/<id>.json` (prints JSON; `timeout` default 540 s, emits `op:"gave_up"` on timeout/signal) else prints `Shown (id).` (`droid:171-197,200-232`).
  - `look FILE`: file same constraints, requires numeric `AGENT_DISPLAY`; id `look-<8hex>`; emits `op:"look", path, id, display`; waits up to 30 s for helper app reply; runs `shot` and prints screenshot path and `problems` list or "Droid noticed nothing touching, overlapping or cut off."; emits `op:"look_done"` (`droid:235-270`).
  - `notify TITLE [TEXT] [options]`: builds spec; `--id` `[A-Za-z0-9_-]{1,62}`, `--button LABEL ACTION` up to 3 total including reply, `--tap ACTION`, `--reply HINT`, `--image` existing file, `--progress N/MAX|busy`, `--feel` valid feeling, `--at` time parsed by `time_ahead` into ms epoch, `--timeout`, `--ongoing`, `--private`, `--wait`, `--quiet`/`--urgent` (`level`), title/text max 2000 bytes UTF-8 via `cut`; actions validated (`page:` file exists and made absolute, `run:`/`open:` nonempty); `--wait` with `--at` rejected; default id 8 hex uuid; emits `op:"notify", **spec`; waits on `n-<id>` if `--wait` (`droid:277-378`).
  - `notify --cancel ID` emits `op:"notify", id, cancel:true` (`droid:289-296`).
  - `wait ID [--timeout SECS]` emits `op:"wait", id`; waits for reply file; default timeout 540 s (`droid:556-563`).
  - `later WHEN MESSAGE` parses natural language times (`17:30`, `9am`, `tomorrow 9am`, `fri 14:00`, `in 2h`, `45m`, `2026-11-21 09:00`, duration combos) relative to phone timezone (`phone_offset` from `android date +%z`), rejects past/invalid, emits `op:"later", at (ms), text` (`droid:386-531,564-565`). `later --cancel ID` validates `[0-9a-f-]{4,36}`, emits `op:"later_cancel", id` (`droid:517-523`).
  - `feelings` prints list (`droid:542-544`); `--help`/no args prints docstring (`droid:534-538`).
- **Agent-facing `droid` event handling in app:** `Runner.droid` handles `dash`, `show`, `look`, `look_done`, `later`, `later_cancel`, `say`, `notify`, `wait`, `gave_up`; `show` fetches HTML from Linux to local `shown(id)/page-<pid>.html`, adds/replaces PAGE message with `PageInfo` and emits `pages`; `look` fetches HTML to `shown(id)/<lid>.html`, emits `looks` for rendering on hidden display; `look_done` emits `Look(..., html=null)`; `later` emits `Wake(id, at, text)`; `say` emits says; `notify` updates `ownNote`/`noteWaits` and emits notes; `wait`/`gave_up` update `waitingOn` and note waits (`Runner.kt:472-537,528-540`). `DroidApp` has collectors for pages/wakes/unwakes/notes/says/looks (`DroidApp.kt:79-91`). `PageInfo` JSON format (`Pages.kt:14-39`): `{id, wait, where, title, reply?, note?, base?, path?, past?}`.

### 6.3 Pi/OpenCode/Codex tool visibility and mapping

- Droid does not define tools for non-Claude engines as model tools; it displays their tool events and relies on engine built-ins + shell commands. `droid-engine._tool` for Pi maps `bash`, `read`, `write`, `edit`, `grep`, `find`, `ls` and unknown tools (`droid-engine:606-628`); tested names/descriptions at `test_droid_engine.py:458-476`.
- OpenCode `_step` maps `bash`, `read`, `write|edit|patch|multiedit|apply_patch`, `webfetch`, `grep|glob|list`, unknown (`droid-engine:438-454`).
- Codex maps `command_execution` -> Bash, `file_change` -> Edit, `web_search` -> WebSearch, `mcp_tool_call` -> `item.tool or 'mcp'` (`droid-engine:369-379`).
- Pi's own `bash` executes shell commands in Droid's Linux (the chroot/proot boundary); `system.md` tells it to use `android`, `shot`, `tap`, `fill`, `droid`. No Droid-side allow/deny list is applied to Pi/OpenCode/Codex tool calls in the source (approval flags: Codex `--dangerously-bypass-approvals-and-sandbox`; OpenCode `--auto`; Pi launched in RPC mode without approval flags as far as source shows) (`droid-engine:331-347,399-406,565-573`). Note: actual Pi/OpenCode/Codex internal permission defaults were not verified here.

### 6.4 Page JavaScript bridge (`droid.*`)

- `app/src/main/assets/page/droid.js:1-12,60-66`: `window.droid` exposes `send(text, data)`, `run(command)`, `dash(feel, words)`, `screen()`, `open(url)`, `close()`. Calls are posted as JSON messages through `window.DroidNative` (`droid.js:16-42`); `run` resolves `{out, code}`; `send/run/screen/open` allowed only from owner taps/typing (comment; enforced in Kotlin via page liveness and timing in `PageView`/`Surfaces`).
- Kotlin side: `PageActions` interface includes `run(command)`, returns Pair<String,Int>; `ChatPageActions.run` calls `app.backend.run(command)`; `open`/`send`/`dash`/`screen`/`did` handled (`Surfaces.kt:111-137`; `PageView.kt:85-96`; `LookPage.kt:143` returns unavailable for look rendering). `PageView` hosts pages at private https origins and serves `droid.js`, `marked.min.js`, fonts; not detailed here (see `PageView.kt:340-360` and `droid.js`).
- Page `droid.run` is only an app-side shell execution helper; it does not start an agent turn.

### 6.5 Android hidden display and screen tools

- `phone-agent` creates a hidden display via `vd-start.sh` with MAC derived from pid and per-run token; `VdHelper` (Java in APK) owns the virtual display; `shot`/`fill`/`tap` talk to it through files under `/data/local/tmp/droid/vd/<display>` (`phone-agent:88-106`; `shot:1-16`; `docs/how-it-works.md:92`). This area is Android-specific; Windows port needs a different "screen tool" implementation if UI automation is ported, but should preserve the `AGENT_DISPLAY`/`shot`/`tap`/`fill` command surface described in `system.md:5-9`.
- `Runner` extracts tap coordinates from any tool_use command matching `input ... tap X Y` or `tap X Y` (`Stream.kt:79-89`; `RunnerTest.kt` not covering parser directly; `Stream` parsing in `StreamTest`).

---

## 7. Extensions, skills, and MCP handling

Repository-wide search across `app/src/main` and `app/src/test` for `mcp|skill|extension` found no configuration UI, installer, or provider file for MCP servers, skills, or extensions. Relevant hits and their exact meaning:

- **Claude Code:** `phone-agent:149-165` passes `--tools Bash,Read,Write,Edit,Grep,Glob,WebSearch,WebFetch` and `--strict-mcp-config`; comment says only general tools so no skills in context and no claude.ai connectors. The `Skill` tool is not in `--tools` and not in `settings.json` allow list. No MCP config is passed. `--strict-mcp-config` semantics beyond that are defined by Claude Code itself and were not verified here.
- **Codex:** `droid-engine:328,356-387` recognizes `item` type `mcp_tool_call` in Codex's `codex exec --json` output and translates it to a generic tool step (`item.tool or 'mcp'`, description `"Using <tool>"`). Droid passes no MCP server configuration to Codex; it only passes Codex flags/provider `-c` options for model, provider, web search, reasoning (`droid-engine:330-347,880-887`). Any MCP servers would come from user/Codex configuration outside Droid; not created or managed by Droid source.
- **OpenCode:** no MCP/skills/extension handling in `droid-engine`; invocation is `opencode run --format json --auto` plus session/model and env `OPENCODE_CONFIG_CONTENT` disabling autoupdate/snapshot/share (`droid-engine:399-408,875-880`). OpenCode internals not inspected.
- **Pi:** Droid passes no extensions, skills, or MCP options to `pi`; its command is only `--mode rpc --provider droid-custom --model ... [--thinking ...] [--session-id ...]` (`droid-engine:565-573`). It sets `PI_CODING_AGENT_DIR` to a fresh per-turn run directory containing only `models.json` and a copy of `AGENTS.md`, sets `PI_CODING_AGENT_SESSION_DIR` to shared sessions, and `PI_OFFLINE=1` (`droid-engine:948-978`). The translator handles a `response` with `data.disposition == "handled"` (comment: an extension or input handler consumed the prompt) as a completed turn with no `agent_settled` (`droid-engine:654-658`; test `test_droid_engine.py:437-457`); that is adapter support for Pi events, not Droid-managed extension installation. Whether Pi scans its installed package/default directories or the current working directory for extensions/skills despite the overridden agent dir is not verified from this repository.
- **`settings.json`** is only Claude's permission/settings file; its allow list contains tools, not skills/MCP (`settings.json:1-6`). The only hook configured is `SCREEN_HOOK` for `Read` -> `shot --hook` (`phone-agent:158-160`).

---

## 8. Conversation persistence, history, and migration

### 8.1 `conversations.json` location and write semantics

- File path: `filesDir/conversations.json` (`DroidApp.kt:63`).
- `Store(file, wait=1500)` loads synchronously in constructor (`Store.kt:69-84`); write loop coroutine on `Dispatchers.IO`:
  - `save()` sends to conflated `saveRequests` channel; loop waits up to `wait` ms unless an urgent signal arrives; calls `write()`; catches Exception and `OutOfMemoryError` and logs so loop continues (`Store.kt:72-82,111`).
  - `saveNow()` sends both `saveRequests` and `urgent`, cutting wait short; used when an answer lands and for wake-up messages (`Store.kt:113-114`; `Runner.kt:816`).
  - `write()` serializes only changed `Conv` objects using `IdentityHashMap<Conv,String>` cache, joins with commas, wraps `[...]`, calls `writeWhole(file, text)` (`Store.kt:116-131`).
  - `writeWhole` writes `<file>.tmp`, calls `FileOutputStream.fd.sync()`, then `tmp.renameTo(file)`; throws if rename fails (`Store.kt:193-198`).
  - `keepAside(file)` copies bad file to `<file>.bad` before a save drops unreadable content (`Store.kt:200-203`).
- `update(id, f)` maps conversation list and calls `save()`; `create` appends and saves; `delete` filters and saves; `rename` sets trimmed title and `named=true`; `setPinned` only changes `pinned` (does not update `updatedAt`) (`Store.kt:88-109`). `Conv.add` sets `updatedAt = now` (`Store.kt:60-62`).

### 8.2 JSON schema

Top-level conversation object (`Store.json`, `Store.kt:133-154`):

```json
{
  "id": "<uuid>",
  "title": "<string>",
  "sessionId": "<string|null>",
  "createdAt": 0,
  "updatedAt": 0,
  "running": false,
  "pinned": true,          // optional; omitted when false
  "named": true,           // optional; omitted when false
  "app": "com.example",    // optional package name
  "engine": "pi",          // engine id (added by fork; old records lack it)
  "messages": [
    {
      "k": "USER",         // Kind.name
      "t": "<text>",
      "ts": 0,
      "d": "<optional data string>",
      "f": [               // optional attachments
        {"n": "name", "p": "/path", "m": "mime", "s": true} // or "c": true; FILE has neither
      ]
    }
  ]
}
```

- `Kind` enum: `USER`, `AGENT`, `NOTE`, `STEP`, `STATUS`, `DASH`, `PAGE`, `WAKE`; `opensTurn = USER || WAKE` (`Store.kt:24-27`).
- `Source`: `FILE`, `SCREEN`, `CAMERA`; `Attachment` fields `name`, `path`, `mime`, `source`; `isImage` if MIME starts with `image/` (`Store.kt:31-36`).
- `Msg` fields `kind`, `text`, `ts`, `files`, `data` (`Store.kt:42`).
- `Conv` fields: `id`, `title`, `sessionId` (nullable), `messages`, `createdAt`, `updatedAt` (default createdAt), `running` (false), `pinned` (false), `named` (false), `app` (nullable), `engine` (default `Engine.CLAUDE`) (`Store.kt:44-59`).
- Load (`Store.kt:157-190`):
  - missing file -> empty list.
  - file not valid JSON array -> `keepAside(file)` and return empty.
  - each conversation parsed with `conv`; failures (`JSONException`) make that entry skipped; if any skipped, copy original file to `.bad`.
  - any conversation with `running == true` is marked `interrupted = true`, gets an added `Kind.STATUS` message `"Interrupted"`, and `running=false`; constructor calls `save()` if interrupted (`Store.kt:83,162-165`).
  - `sessionId` null if JSON null else string; messages with unknown `k` are silently skipped (forward-compat from newer Droid); `d` null/empty -> null; attachment source defaults FILE unless `s`/`c` true; `pinned`/`named` optional booleans; `app` empty string -> null; `engine`: nonblank string -> `Engine.of(it)`, missing/blank -> `Engine.CLAUDE` (`Store.kt:168-189`; test `StoreTest.kt:41-47` for old chat -> Claude).
- Titles: `makeTitle(prompt)` collapses whitespace, trims trailing `.,;:!?…-–— `, takes first 60 chars, trims trailing, uppercases first char, falls back to localized `settings_new_chat_title` if empty, appends `…` if original trimmed prompt > 60 (`Store.kt:205-212`). `Store.create` uses UUID random id and `createdAt=now`, `engine` passed by caller (`Store.kt:88-94`).

### 8.3 History UI and chat management actions

- `MainActivity` screens enum includes `CHAT`, `HISTORY`, `SETTINGS`, `ACCOUNT`, `KNOW`, `INSTRUCTIONS`, `VOICE_MATCH`, `SETUP`, `ABOUT`, `LICENSES` (`MainActivity.kt:175`); `convId` is a `rememberSaveable` selection (`MainActivity.kt:198-200`). `open(id)` resets draft/files/watch state and sets screen CHAT (`MainActivity.kt:344-348`). Back from chat to home etc (`MainActivity.kt:451-462`).
- `HistoryScreen(conv, running, onBack, onSetup)` renders conversation turns oldest-first via `buildItems` (from `Items.kt`), hides the in-progress turn while running, opens at newest (`firstVisibleItemIndex = Int.MAX_VALUE`), shows time labels at first turn and when gap ≥ 1 hour, per-turn Dash line, user/agent/page/wake/status messages, pull-to-now (`ChatScreen.kt:137-219`). User and answer bubbles long-press copy/select text; status rows render errors with Retry/Setup (`ChatScreen.kt:284-337,421-448`).
- Chat menu (`MainActivity.kt:414-430`): history, Not now (if needs you), rename, pin/unpin, Compact (only for this chat when `sessionId != null` and `"compact"` in persisted commands for its engine) which sends `/compact`, share transcript, delete (`deleteChat`).
- Delete chat (`AgentService.kt:48-66`): `runner.delete(id)` (stops run, removes store record, forgets engine session), removes chat answer notification, `Notify.forget`, background thread deletes stills (`Stills.delete`), shown copies (`Shown.delete`), and `/root/apps/<appDir>` via `backend.run("rm -rf ...", 30)`. `deleteAll` iterates conversations, calls `deleteChat(ctx, id)`, then deletes all stills/shown (`MainActivity.kt:483-487`).
- Home list (`Home.kt:48-52,82-95,128-155`): sections in order Needs you (`calls`), Coming up (scheduled `Later` items), Pinned tiles, Recent. `notNow` map keeps chats set aside with last message timestamp; new message past timestamp brings back (`Prefs.kt:145-163`; `Home.kt` docs comment).
- `Runner.keepChats` writes text mirror `/root/.droid/chats.md` (see §2.7). `system.md:10` tells agent earlier chats are there and in engine-native sessions.
- `Attachments` (`Attachments.kt:30-111,170-182`): stored under `ctx.getExternalFilesDir("uploads")` or `filesDir/uploads` as `<8-char uuid>/<safeName>`; max 100 MB; `safeName` preserves extension and sanitizes to `[A-Za-z0-9._-]`, max 80 chars; picked/shared files max 10; camera JPEG into slot; `transcriptText` omits non-USER/AGENT messages and lists file names for USER. `deleteChat` deletes attachments of deleted chat (`Runner.kt:441-446`).

### 8.4 Engine-native session storage and migration

| Engine | Native session data (as known in source) | Existence check in `phone-agent` | Delete command |
|---|---|---|---|
| Claude | `/root/.claude/projects/-root/<id>.jsonl` and dir | file exists | `rm -rf <base>/rootfs/root/.claude/projects/-root/<id>.jsonl <base>/rootfs/root/.claude/projects/-root/<id>` |
| Codex | `/root/.codex/sessions/**/rollout-*-<id>*.jsonl` (possibly `.zst`, segments); SQLite threads deleted by `codex delete` | `find /root/.codex/sessions -name "*<id>*.jsonl*"` | `enter.sh codex delete <id>` + `find ... -name '*<id>*.jsonl*' -delete` |
| OpenCode | `/root/.local/share/opencode/opencode.db` | DB exists and `sqlite3 ... SELECT count(*) FROM session WHERE id = '<id>'` != 0 | `enter.sh opencode session delete <id>` |
| Pi | `/root/.droid/pi/sessions/*<id>*.jsonl` (and fallback `/root/.pi/agent/sessions`) | `find` in both dirs | `find both dirs -type f -name '*<id>*.jsonl' -delete` |

Sources: `phone-agent:39-54`; `Backend.kt:331-347`; docs table `docs/how-it-works.md:167-175`. Exact file contents of Codex/OpenCode/Pi native sessions are not parsed or rewritten by Droid; Droid stores only its own message transcript and `sessionId` pointer. For Pi, `droid-engine` gives session id via `sessionId` fields in Pi events (`droid-engine:630-635`) and writes sessions via Pi itself.

Migration/upgrade rules observed:

1. **Old conversations without engine:** load as `Engine.CLAUDE`; new records always write `"engine"` field (`Store.kt:187-189`; `StoreTest.kt:41-66`).
2. **Interrupted runs on restart:** `running:true` loaded -> `STATUS "Interrupted"` and running false; next save persists (`Store.kt:162-165`).
3. **Switching root vs Wireless-debugging/proot access:** `Setup.setAccess` clears cached setup state and switches base; each Linux has separate rootfs, sign-in, and chat history; a chat from the other Linux has `sessionId` not present in current Linux, so `phone-agent.has_session` drops `--resume`, sets `new_session=true`, and the chat starts a new engine session while keeping its app transcript; UI shows an extra `Step` for new session (`Setup.kt:294-313`; `phone-agent:39-56`; `Stream.kt:45-49`). Docs line 39-40/94 explain this.
4. **Provider legacy files:** `/root/.droid/provider.json`/`provider.key` accepted if no valid snapshot; next save migrates and removes legacy files (`droid-engine:116-130`; `Setup.kt:1457-1533`).
5. **Instructions migration:** `HostBackend.migrate` runs once per host base when `migrated != h.base`: checks whether `phone-agent` contains `droid/system.md` (`grep -q droid/system.md .../usr/local/bin/phone-agent`); if so and `CLAUDE.md` equals the SHA-256 of the old default `9bd4eba46497828d598d774c4ad4c26eff8b0b130056fc9a34d77b4535dc3cc6`, overwrites `root/.claude/CLAUDE.md` with asset `setup/CLAUDE.md` (`Backend.kt:127-139,160-167,296-311`). `install.sh` only installs `CLAUDE.md` if absent so owner edits survive (`install.sh:77-87`). `system.md` is rewritten at every start with current language/root/proot placeholders (`Backend.kt:135-137,296-303`).
6. **AGENTS.md links:** `install.sh` links `.codex/AGENTS.md` and `.config/opencode/AGENTS.md` to `CLAUDE.md`; first non-Claude run in `phone-agent` replaces the target link with a generated file containing system.md + owner's CLAUDE.md; update re-creates links (`install.sh:80-87`; `phone-agent:167-170`). This means the owner's instructions flow into Codex/OpenCode/Pi; Claude also reads `CLAUDE.md` natively plus `system.md` via `--append-system-prompt-file`.
7. **App setup cache:** `Setup` persists setup results in separate `SharedPreferences("setup", 0)` (`access`, `installed`, `claudeInstalled`, `signedIn`, `email`, `plan`, `ready`, `<engine>.installed`, `<engine>.signedIn`, `<engine>.line`, `<engine>.keys`, `<engine>.provider`, `<engine>.needsProvider`, `fullCheckAt`, `displayWorks`, `removed`) (`Setup.kt:179-202,871-889`; `Prefs` separate `prefs`). This is portable state but not conversation data.

### 8.5 Engine slash commands persistence

- `Ev.Commands` from `system/init` `slash_commands` is handled by `Runner` -> `keepCommands(engine, names)` -> `Prefs.setCommands(e, names)` (`Runner.kt:764`; `DroidApp.kt:69`; `Prefs.kt:202-210`).
- Commands persist under `commands_<engineId>` newline-separated list; loaded at `Prefs` construction; `commandsFor` offers slash completions (everyday commands `compact`, `context`, `clear`, `model`, `effort`, `usage` prioritized when typing `/`) (`Prefs.kt:202-210`; `ChatScreen.kt:583-602`). `Runner.send` treats a matching command as literal line without app notes (`Runner.kt:272-275`; `Stream.kt:34-37`).
- Claude init line provides commands; droid-engine adapters emit `system/init` with only `session_id` (no `slash_commands`), so Pi/Codex/OpenCode command lists are not populated by the adapter source (`droid-engine:302-308,912-921`). This is a behavior to note for Windows parity: Pi's `/` command menu will generally be empty unless adapter extended.

---

## 9. Things not verified / risks / porting notes

### 9.1 Not verified from this repository

- Exact behavior/version of external `claude`, `codex`, `opencode`, and `pi` CLIs (including Pi's own extension/skill discovery, model reasoning support, MCP defaults, session file schema) is not part of this repo; only the flags, env, event translations, and storage paths shown above are sourced.
- No build or tests were executed in this audit; assertions from `app/src/test/...` are read as expected behavior, not as a fresh test run.
- Android hidden-display `VdHelper`/`vd-start.sh`/`vd-stop.sh` internals (screen capture, input injection, `shot --text`) are outside this audit's focus; `shot`/`android` invoke them, but exact behavior is in `VdHelper.java` and those scripts.
- `ProviderModels` / `Setup` code path relies on Android `HttpURLConnection`; Windows implementation should preserve URL/candidate/redirect/auth/body-cap semantics from `Setup.kt:1139-1251`.
- `SAVE_PROVIDER` uses `os.fchmod`/modes and Linux paths; Windows needs equivalents if emulating the Linux layout, or a platform-appropriate secure credential store with the same observable behavior (snapshot/pointer, key not in JSON/prefs/argv).

### 9.2 Concrete porting checklist (data and behavior to preserve)

1. **Engine command contract:** `phone-agent` flags (`--engine`, `--resume`, `--model`, `--reasoning`), `Engine` regexes, default `PI` for new chats, `CLAUDE` fallback for legacy records, and `Session`/`new_session` semantics (`Engine.kt:21-46`; `Backend.kt:314-329`; `phone-agent:17-56`).
2. **Stream-json line contract:** user input JSON exactly `{"type":"user","message":{"role":"user","content":"..."}}`; emit/parse `agent`, `system init/status/compact_boundary`, `assistant` text/tool_use, `droid`, `result`; preserve `Ev` mapping and `Conv.apply` rules (`Stream.kt:6-21,39-77,160-187,214-217`).
3. **Pi RPC adapter:** `pi --mode rpc --provider droid-custom --model ... [--thinking ...] [--session-id ...]`, prompt line `{"id":"1","type":"prompt","message":...}`, per-turn env and run dir, models.json shape and thinkingLevelMap (`off` -> `none`; disabled -> `null`), event handling/error rules, 300 s stall watchdog, temporary dir cleanup (`droid-engine:468-573,555-709,931-1087`).
4. **Provider snapshot format/lifecycle:** Android immutable `/root/.droid/providers/<gen>/provider.json` + optional `provider.key`, `provider.current` pointer, legacy fallback/migration, all validation and limits (`droid-engine:116-255`; `Setup.kt:1336-1429,1457-1533`). **Windows:** preserve immutable snapshots, atomic pointer replacement, validation, legacy fallback/migration semantics **without a plaintext `provider.key` file**; `provider.json` holds a key reference/has-key flag and the key itself is stored only in Windows Credential Manager or DPAPI-protected storage (`PORTING_DECISIONS.md` ADR-008). ACL-restricted directories supplement, never replace, Credential Manager/DPAPI protection (`WINDOWS_FEATURE_PARITY.md` PROV-05/PROV-08; `WINDOWS_ARCHITECTURE.md` §7).
5. **Key hygiene:** never put key in provider.json, preferences, logs, or process argv; pass via env only; redact errors; drop auth on cross-origin redirects (`Setup.kt:1196-1250,1457-1533`; `droid-engine:229-255,505-510,970-978`).
6. **Persistence format:** exact `conversations.json` fields, message keys `k/t/ts/d/f` and attachment keys `n/p/m/s/c`, debounce/saveNow semantics, atomic replace, `.bad` behavior, `Interrupted` on load, engine fallback (`Store.kt:24-62,69-212`).
7. **Tool surface:** shell commands and arguments for `android`, `shot`, `tap`, `fill`, `droid`; event encoding and limits; page `droid.*` API; system/owner instructions split (`system.md`, `CLAUDE.md`, `AGENTS.md` generation) (`system.md:1-28`; `bin/android`, `bin/shot`, `bin/droid`, `bin/tap`, `bin/fill`; `phone-agent:152-170`; `assets/page/droid.js:1-12,60-66`).
8. **No extensions/skills/MCP config in the Android reference:** do not invent Droid-managed MCP/skills for Android parity; preserve Claude `--strict-mcp-config` + tool list; preserve Codex/Pi adapter handling only (`phone-agent:149-165`; `droid-engine:369-379,654-658`). **Windows exception:** the only Droid-managed extension is the broker-owned CUA tool shim/extension that exposes gated tools to Pi and never registers `cua-driver mcp --socket` or exposes the driver path/pipe; project/user MCP/extension config remains disabled and agent-installable extensions are disallowed (`docs/architecture/desktop_control_manager.md` §7; `docs/architecture/permission_model.md` §5).
9. **History and text mirror:** home/history UI ordering, delete cleanup set, `keepChats` `/root/.droid/chats.md` format (`Home.kt:48-52,128-155`; `Runner.kt:394-409`; `AgentService.kt:48-66`; `Attachments.kt:170-182`).

---

## 10. Quick source map (citation index)

- Engine/model metadata: `app/src/main/java/com/adetkov/droid/Engine.kt:10-48`
- Preferences, provider prefs, levels: `app/src/main/java/com/adetkov/droid/Prefs.kt:12-215`
- Setup, provider save/fetch/validation, status: `app/src/main/java/com/adetkov/droid/Setup.kt:86-172,321-478,745-878,1076-1430,1457-1553`
- Provider form UI: `app/src/main/java/com/adetkov/droid/SetupScreen.kt:282-333,390-424,854-1115`
- Account/model/reasoning UI: `app/src/main/java/com/adetkov/droid/SettingsScreen.kt:169-305,415-481`
- Runner lifecycle: `app/src/main/java/com/adetkov/droid/Runner.kt:20-831`
- Stream protocol/parser: `app/src/main/java/com/adetkov/droid/Stream.kt:6-217`
- Backend commands/sessions/proc: `app/src/main/java/com/adetkov/droid/Backend.kt:14-381`
- Host/bridge: `app/src/main/java/com/adetkov/droid/Host.kt:8-28`; `Bridge.java:1-226`; `BridgeClient.kt:18-183`; `assets/setup/bin/droid-bridge:1-97`
- App wiring: `app/src/main/java/com/adetkov/droid/DroidApp.kt:58-95`
- Chat/history UI and actions: `app/src/main/java/com/adetkov/droid/MainActivity.kt:175-612`; `ChatScreen.kt:137-219,555-602`; `Home.kt:48-229`
- Agent service/delete/retry: `app/src/main/java/com/adetkov/droid/AgentService.kt:27-322`
- Store/schema/title: `app/src/main/java/com/adetkov/droid/Store.kt:24-212`
- Attachments: `app/src/main/java/com/adetkov/droid/Attachments.kt:30-182`
- Setup scripts/instructions: `app/src/main/assets/setup/bin/phone-agent:1-176`; `droid-engine:1-1147`; `droid-install-engine:1-135`; `install.sh:1-122`; `enter.sh:1-70`; `system.md:1-28`; `settings.json:1-6`; `CLAUDE.md:1`; `bin/droid:1-571`; `bin/android:1-25`; `bin/shot:1-177`; `bin/droid-bridge:1-97`; `android-guard:1-68`
- Page bridge: `app/src/main/assets/page/droid.js:1-110`; `Pages.kt:14-120`; `Surfaces.kt:97-168`; `PageView.kt:85-96,340-360`
- Tests read: `EngineTest.kt:11-226`; `StoreTest.kt:10-78`; `SetupTest.kt:21-493`; `RunnerTest.kt:19-776`; `test_droid_engine.py:1-842`; fixtures `pi-new.jsonl:1-15`, `pi-error.jsonl:1-4`.
