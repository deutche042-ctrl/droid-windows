# Droid Audit — Memory Page, Interactive HTML Pages, Voice, and Notifications

Date: 2026-12-20
Reference (read-only source of truth): `<android-reference>`
Workspace: `<workspace>`

All reference paths below are relative to the Android reference repo root
`<android-reference>/` unless marked otherwise. Line numbers are from the
current checkout as read during this audit (branch `main`, `HEAD` `345d42c` per
`docs/audit/starting_state.md`; the reference working tree was verified clean and was not
modified).

Method and checks:

- Static reading only: Kotlin/Java sources, `AndroidManifest.xml`, XML resources, JS/CSS assets,
  shell/Python/C files under `app/src/main/`, plus the reference's own `docs/how-it-works.md`
  and unit tests under `app/src/test/`. Commands used were read-only (`git -C … status`,
  `git -C … ls-files`, `rtk grep`, `rtk wc`, file reads). No build, unit test, emulator run, or
  app execution was performed; Phase 0 forbids creating code, installing toolchains, or running
  package managers. **No check named by the ask exists and none was run; nothing is reported as
  passing.** Every behavioral statement is "as written in source", not verified at runtime.
- "Android-only" means the reference calls Android framework/API surfaces that do not exist on
  Windows; "Windows analogue" is a suggested mapping to a Windows-native facility, not code that
  exists in the reference.
- The ask calls this page "What it knows about me". The actual English UI strings in this
  checkout are **"What I know about you"** (`settings_know_title`, `settings_know_screen_title`)
  and **"Your instructions, and what I've learned"** (`settings_know_detail`)
  (`app/src/main/res/values/strings_settings.xml:37-39, 214-221`). The port should keep the
  reference strings unless a product decision says otherwise; the ask's wording is not in source.

---

## Summary

- **Memory page ("What I know about you").** One screen, `KnowScreen`, reached from Settings →
  "What I know about you" (`SettingsScreen.kt:123`, `MainActivity.kt:490`). It is **not a separate
  memory database**: it is a viewer/editor over two things already inside Droid's Linux:
  (1) the owner's instructions file `/root/.claude/CLAUDE.md` (`Doc.INSTRUCTIONS`,
  `Backend.kt:44-46`) and (2) Claude Code's own memory directory
  `/root/.claude/projects/-root/memory/` (`MEMORY_DIR`, `Backend.kt:49-53`) with its index
  `MEMORY.md` and one `.md` note per memory. The app only reads, edits, and deletes those files
  through the `Host` shell abstraction (`Backend.kt:78-100, 175-205`); it never writes memory
  itself (`DocScreen.kt:115-119`; `docs/how-it-works.md:154`).
- **Memory update flow.** Notes are written by Claude Code during tasks (English line 155 of
  `phone-agent`: "Claude reads CLAUDE.md by itself, and keeps its own memory"). The owner edits
  the instructions or a note in `DocScreen` (frontmatter hidden from the editor and reattached
  on save) via an atomic temp-file write (`Backend.kt:207-217`); deleting a note removes the
  file and its index line (`Backend.kt:197-205`). The instructions reach every engine each run:
  Claude gets `--append-system-prompt-file /root/.droid/system.md` plus its own reading of
  `CLAUDE.md`; Codex/OpenCode/Pi get `AGENTS.md` containing `system.md` + `CLAUDE.md`
  (`assets/setup/bin/phone-agent:153-170`; `assets/setup/install.sh:77-87`). **Preserve this
  exact model on Windows; do not add a second memory store.**
- **Interactive pages.** Agent answers may contain HTML/CSS/JS; `Pages.kt` splits Markdown and
  HTML (`hasHtml`, `segments`), and the UI renders HTML in a WebView (`PageWebView`) at a
  synthetic per-page HTTPS origin `https://<sha1-derived-host>.droid.page` served by the app
  through `shouldInterceptRequest` (`PageView.kt:165-166, 178-183, 344-359`). The agent's
  `droid show FILE [--full|--float|--wait|--id]` command emits a `{"type":"droid","op":"show"}`
  line that `Runner` turns into a `Kind.PAGE` message (`assets/setup/bin/droid:200-232`;
  `Runner.kt:512-526`); `droid.js` provides `droid.send/run/dash/screen/open/close` over a
  `WebMessageListener` gated to the page's own origin/main frame and a 15-second tap/typing grace
  (`PageView.kt:247-250, 309-342`; `assets/page/droid.js:60-66`). Pages update by being shown
  again under the same id, by an executable `refresh` file in the chat's app folder
  (`Surfaces.kt:30-51`), or by the agent answering a `droid.send` with a new version; a stable
  `PageWebView` reloads in place keeping scroll and form edits (`PageView.kt:263-278`;
  `droid.js:76-102`). Surfaces: chat's "now" app, history still image, full-screen
  `PageActivity`, floating overlay `FloatPage`, assistant panel, hidden-display `LookPage` for
  `droid look`, and notification-button pages (`TurnScreen.kt:522-580`; `PageActivity.kt`;
  `FloatPage.kt`; `Assistant.kt:428-452`; `LookPage.kt`; `Notify.kt:150-157`).
- **Voice.** Fully on-device speech via sherpa-onnx (`Speech.kt`): Silero VAD v6.2 + one
  language-selected ASR model (Parakeet Unified EN 0.6B / Parakeet TDT v3 / SenseVoice Small /
  Qwen3-ASR 0.6B) + Pipecat Smart Turn v3.2 (native `libturn.so`, `turn.c`) for end-of-turn,
  plus Pocket TTS (English only) or the platform's `TextToSpeech` fallback. `Voice` records
  16 kHz mono float PCM with `AudioRecord` (`VOICE_RECOGNITION`; Bluetooth headset mic when
  connected), shows live partial transcripts, and stops on a VAD/Smart-Turn/transcript-rule
  silence policy of 0.9 / 1.2 / 2.5 s (`Voice.kt:35-42, 99-112, 119-215, 218-239, 329-386`).
  `Speaker` reads answers aloud sentence by sentence with `AudioTrack` + audio focus, or
  falls back to Android `TextToSpeech` (`Speaker.kt:20-23, 38-154`). `droid say` speaks now
  (`Runner.kt:483`, `DroidApp.kt:90, 101-102`). Voice match (TitaNet small, cosine ≥ 0.50,
  pauses after 3 misses) only gates spoken requests on the Android lock screen
  (`VoiceMatch.kt:14-20, 140-153`; `Assistant.kt:249-269`). Android's assistant role is a
  `VoiceInteractionService` (`AssistService.kt`; `AndroidManifest.xml:102-119`).
- **Notifications.** Two producers: the app's own run notifications in `AgentService` (foreground
  service, channels `running` and `done`, ongoing progress/held-screen notifications, result
  notification, agent takeover with `--id chat`) and agent-shaped notifications via
  `droid notify` (`Runner.kt:484-495` → `Notify.prepare/post`, channels `agent`,
  `agent-quiet`, `agent-urgent`). Notifications support up to 3 buttons (reply counts as one),
  actions `run:`/`open:`/`page:`/`chat:`/`screen:`/`dismiss:`/message text, reply via
  `RemoteInput`, picture, progress, ongoing, quiet/urgent, private, Dash portrait, `--at` later
  posting, `--wait` replies written to `/root/.droid/replies/n-<id>.json`, and once-only acts
  (`Notify.kt:37-48, 72-95, 132-195, 210-284`; `assets/setup/bin/droid:289-378`).
  `droid later` / `droid notify --at` are persisted in `files/later.json` and scheduled with
  `AlarmManager` exact alarms (`Later.kt:16-21, 54-65, 129-164`), restored at app start
  (`DroidApp.kt:92`, `Later.kt:113-117`), and surfaced to the owner in `ComingUp` UI
  (`ComingUp.kt:72-113`).
- **Android-only dependencies are concentrated** in: Compose/Android Activities & windows
  (overlay `TYPE_APPLICATION_OVERLAY`, `Presentation`, `WindowManager`), `WebView` +
  `androidx.webkit` message listener + request interception + `PixelCopy`, `AudioRecord`/
  `AudioTrack`/`AudioManager`/`TextToSpeech`/`KeyguardManager`/`VoiceInteractionService`,
  `NotificationManager`/`PendingIntent`/`RemoteInput`, `AlarmManager`/`BroadcastReceiver`,
  `appops` self-grants for overlay and exact alarms, and the NDK-built `libturn.so` that
  `dlopen`s `libonnxruntime.so`. Windows analogues are listed per area and in §5.

---

## 1. Memory page ("What I know about you") — UI, storage, update flow

### 1.1 Entry point and navigation

- Settings row: `NavItem(R.drawable.ic_memory, settings_know_title, settings_know_detail, onKnow, "settings_know")` (`app/src/main/java/com/adetkov/droid/SettingsScreen.kt:123`).
- `MainActivity` maps it to internal `Screen.KNOW`; the `Screen` enum includes `KNOW` and
  `INSTRUCTIONS` (`MainActivity.kt:175`). `SettingsScreen(... onKnow = { screen = Screen.KNOW } ...)`
  (`MainActivity.kt:480-481`); `Screen.KNOW -> KnowScreen(app.backend, onBack = { screen = Screen.SETTINGS }, onInstructions = { go(Screen.INSTRUCTIONS) })` (`MainActivity.kt:490`).
- Hardware Back mapping: `ACCOUNT, KNOW, ABOUT, VOICE_MATCH -> SETTINGS`
  (`MainActivity.kt:455-461`). Inside `DocScreen`, its own `BackHandler { close() }` runs first
  (`DocScreen.kt:68-69`; Compose registers it later while the editor is composed).
- Instructions editor route: `Screen.INSTRUCTIONS -> DocScreen(app.backend, Doc.INSTRUCTIONS, stringResource(R.string.chat_instructions_title), stringResource(R.string.chat_instructions_sub), "instructions", onClose = { screen = returnTo })` (`MainActivity.kt:492-494`);
  `go(Screen.INSTRUCTIONS)` saves the current screen as `returnTo` (`MainActivity.kt:201`), so
  closing the instructions editor returns to `KNOW`. The only caller of `go(Screen.INSTRUCTIONS)`
  found is `KnowScreen`'s instructions card (`MainActivity.kt:490`; `DocScreen.kt:144-145`).
- Note: the icon `ic_memory` is also reused for the chat menu's **Compact** item
  (`MainActivity.kt:424-426`); chat compaction (`Ev.Compacted`, `/compact`) is chat-context
  management, not the memory page. `Store` persists chats separately in
  `filesDir/conversations.json` (`Store.kt:64-68`, `DroidApp.kt:63`).

### 1.2 Screen layout and strings (`KnowScreen`, `DocScreen`)

`KnowScreen` (`DocScreen.kt:115-166`) is a single Compose screen, tag `know`:

- Top bar: `SubScreen(settings_know_screen_title, onBack, backTag = "know_close")`
  (`DocScreen.kt:140`; `SubScreen` in `SettingsScreen.kt:58-68`).
- Section "What you told me" (`settings_know_told_label`, `strings_settings.xml:216`): a card
  (`testTag("instructions")`) showing the instructions body (frontmatter stripped, trimmed,
  blank → `settings_know_told_empty`) with up to 6 lines and ellipsis, plus
  `settings_know_told_hint` ("I read this before every task. Tap to change it.")
  (`DocScreen.kt:142-151`; strings `strings_settings.xml:216-218`, `chat_instructions_sub`
  `strings_chat.xml:39-41`). Tapping calls `onInstructions`.
- Section "What I've learned" (`settings_know_learned_label`, `strings_settings.xml:219`):
  - error → message (`settings_know_read_failed`, `strings_settings.xml:221`);
  - loading (`null`) → `Busy` spinner;
  - empty → `settings_know_learned_empty` ("Nothing yet. I keep notes myself as I work, and they
    show up here.");
  - otherwise `itemsIndexed(notes, key = { _, n -> n.doc.path })`: rows `KitRow(n.title, testTag("note"), sub = n.about.ifEmpty { null }, lead = IconTile(ic_notes), line = i > 0, onClick = { open = n }, trailing = Chevron())`
    (`DocScreen.kt:152-163`).
- State and loading: `open: Note?`, `version: Int` (reload counter), `told: String?`,
  `notes: List<Note>?`, `error: String?` (`DocScreen.kt:123-127`).
  `LaunchedEffect(version)` loads on `Dispatchers.IO`:
  `told = frontmatter(backend.read(Doc.INSTRUCTIONS)).second.trim()` and
  `notes = backend.memory()`; any exception becomes `error` (`DocScreen.kt:128-135`). Because
  the screen uses `remember` (not `rememberSaveable`), re-entering `KNOW` re-runs the effect and
  re-reads both files (composition is disposed by `AnimatedContent` when the screen changes;
  `MainActivity.kt:464-478`).
- Opening a note: `open?.let { n -> ... DocScreen(backend, n.doc, n.title, null, "note", done, onDelete = done) }`
  where `done = { open = null; version++ }` (`DocScreen.kt:136-139`), so saving, deleting, or
  closing a note re-reads the list.

`DocScreen` (`DocScreen.kt:47-113`) is the shared editor for the instructions and for one note:

- Load: `frontmatter(backend.read(doc))` split into `head` (raw frontmatter) and `body`;
  `saved = body; text = body` (`DocScreen.kt:62-67`). While loading `saved == null` → spinner;
  `error != null` → error text.
- `dirty = saved != null && text != saved` (`DocScreen.kt:62`). Closing with unsaved changes shows
  `settings_doc_discard_title` confirm (`DocScreen.kt:68-72`).
- Actions row: Delete icon (only when `onDelete != null && saved != null`, testTag `note_delete`)
  and Save pill (enabled only when dirty, testTag `note_save`; for instructions tag `instructions_save`)
  (`DocScreen.kt:81-95`). Save writes `head + t` on `Dispatchers.IO`, sets `saved = t`, haptic,
  calls `onClose()`; failures toast `settings_doc_save_failed` (`DocScreen.kt:83-95`).
- Delete confirmation: `settings_doc_forget_title`, `settings_doc_forget_text` with the note
  title, `settings_doc_forget_confirm`; on confirm runs `backend.delete(doc)` off main thread,
  haptic, `onDelete()`, or toasts the error (`DocScreen.kt:73-79`; strings
  `strings_settings.xml:229-237`). The instructions editor is opened with `onDelete = null`, so
  no delete button appears (`MainActivity.kt:492-494`).
- Body: optional `about` line, then a `BasicTextField` inside a rounded surface, testTag
  `<tag>_text` (`DocScreen.kt:97-110`). `imePadding()` and `navigationBarsPadding()` are
  Android keyboard/inset handling (`DocScreen.kt:97, 101`).
- Frontmatter is intentionally hidden from the editor and preserved byte-for-byte in `head`
  (`DocScreen.kt:47-50, 89`; `Backend.kt:71-76`). For notes this hides Claude Code's metadata
  (name/description) while showing the body to the owner.

### 1.3 Source of truth and storage locations

| Thing | Location in Droid's Linux | App-side access | Evidence |
|---|---|---|---|
| Owner's instructions | `/root/.claude/CLAUDE.md` | `Doc.INSTRUCTIONS = Doc("root/.claude/CLAUDE.md")` | `Backend.kt:38-46` |
| Claude Code memory notes | `/root/.claude/projects/-root/memory/*.md` | `MEMORY_DIR = "root/.claude/projects/-root/memory"` | `Backend.kt:49-53` |
| Memory index | `/root/.claude/projects/-root/memory/MEMORY.md` | read by `HostBackend.memory()`, rewritten by `delete()` | `Backend.kt:187-205` |
| Default instructions seed (apps assets) | `app/src/main/assets/setup/CLAUDE.md` → copied on install | `install.sh:79`; legacy-default migration `Backend.kt:164-167` | `assets/setup/CLAUDE.md:1`, `Backend.kt:44-46` |
| Claude settings (tool allows) | `/root/.claude/settings.json` | written by `install.sh` from asset | `assets/setup/settings.json:1-6`; `assets/setup/install.sh:78` |
| App's Linux root | `/data/local/droid/rootfs` (root) or `/data/local/tmp/droid/rootfs` (no root) | `Host.rootfs = "$base/rootfs"` | `Host.kt:8-28`; `assets/setup/install.sh:18-23` |
| `system.md` (app's own brief) | `/root/.droid/system.md`, written at every run start | `HostBackend.start` → `put(...)` | `Backend.kt:135-137`; `assets/setup/bin/phone-agent:157, 161-162, 169` |
| Replies / event pipe / pages copies (adjacent) | `/root/.droid/replies/`, `DROID_OUT`, `files/shown/<chat>/` | see §2 | `assets/setup/bin/phone-agent:107-117`; `assets/setup/bin/droid:61, 171-197`; `Acts.kt:121-129` |

`Doc` is `data class Doc(val path: String, val title: String? = null)` with
`label = title ?: str(R.string.settings_doc_the_instructions)` (`Backend.kt:38-47`;
`strings_settings.xml:239` "the instructions").

**The app process stores none of the memory content itself.** It is read from and written to the
Linux rootfs on each use through `Backend`/`HostBackend`. There is no Room/SQLite/JSON cache for
notes. The only persistence in the app for this page is the Linux files themselves.

### 1.4 Note index parsing (`notes`, `frontmatter`)

`Note(val doc: Doc, val title: String, val about: String)` (`Backend.kt:55-56`).
`internal fun notes(index: String, files: List<String>): List<Note>` (`Backend.kt:58-69`):

1. Names: `files.map { it.trim() }.filter { it.endsWith(".md") && it != "MEMORY.md" && '/' !in it }.toSet()`
   — only top-level `.md` files other than `MEMORY.md` count (`Backend.kt:60`). Subdirectories and
   non-`.md` files are ignored; `ls -1` output is line-split.
2. Index entries: regex
   `^\s*[-*]\s*\[([^\]]+)]\(([^)\s/]+\.md)\)\s*(?:[—–-]+\s*)?(.*)$` (multiline) finds
   Markdown list items `- [Title](file.md) — about` (also `*`, en/em dash or hyphen separators,
   separator optional). Results are kept only if group 2 (filename) is in `names`; duplicates by
   filename are removed with `distinctBy`; each becomes `Note(Doc("$MEMORY_DIR/<file>", title), title, about.trim())`
   in index order (`Backend.kt:61-63`).
3. Unlisted files: `names - listed filenames`, sorted, become
   `Note(Doc("$MEMORY_DIR/$it", title), title, "")` where
   `title = file.removeSuffix(".md").replace('-', ' ').replaceFirstChar(uppercase)` — appended
   after the listed notes (`Backend.kt:64-68`).
4. Missing memory directory: `HostBackend.memory()` runs `cd … || exit 0`, so output is empty,
   parsing yields no notes and no error (`Backend.kt:187-195`).

`internal fun frontmatter(text: String): Pair<String, String>` (`Backend.kt:71-76`):
only recognizes LF-style frontmatter: if `text` starts with `"---\n"`, finds the next `"\n---\n"`;
returns `text.substring(0, end + 5)` (the closing delimiter included) as `head`, and the rest with
leading `\n` trimmed as body; otherwise `"" to text`. A malformed/unterminated frontmatter is
treated as body. (For the Windows port, the canonical memory files under
`%LOCALAPPDATA%\Droid\agent\home\.claude\...` must stay LF; if any Windows tooling rewrites them
with CRLF, this parser would treat the whole file as body — see §7 and
`docs/architecture/memory_compatibility.md`.)

### 1.5 Reading (`Backend.read`, `HostBackend.memory`)

`Backend` interface (`Backend.kt:78-100`) relevant methods:

```kotlin
fun read(doc: Doc): String = ""
fun write(doc: Doc, text: String) {}
fun memory(): List<Note> = emptyList()
fun delete(note: Doc) {}
```

`HostBackend` (the real implementation, `Backend.kt:123-265`):

- `read(doc)`: `f = "${h.rootfs}/${doc.path}"`; runs
  `[ ! -e $f ] || cat $f` (no stderr merge), reads UTF-8 stdout, waits; non-zero exit throws
  `IOException(str(R.string.settings_doc_read_failed, doc.label))` (`Backend.kt:175-183`). A
  missing file reads as `""`.
- `memory()`: runs
  `cd ${h.rootfs}/$MEMORY_DIR 2>/dev/null || exit 0; cat MEMORY.md 2>/dev/null; echo; echo $FILES; ls -1`
  with `$FILES = "--droid-memory-files--"` (`Backend.kt:187-195, 282`). Output is split at the
  **last** occurrence of the marker: `out.substringBeforeLast(FILES)` is the index,
  `out.substringAfterLast(FILES, "").lines()` is the file list; parsed with `notes()`.
  Non-zero exit throws `IOException(str(R.string.settings_know_read_failed))`. The `echo` before
  the marker guarantees a newline boundary between `MEMORY.md` and the file list.

### 1.6 Writing (`Backend.write`, `HostBackend.put`)

`write(doc, text) = put(host(), doc.path, text)` (`Backend.kt:185`). `put` (`Backend.kt:207-217`):

- Resolves `f = if (path.startsWith("/")) path else "${h.rootfs}/$path"`.
- Runs a shell command that only acts if the Linux is installed
  (`[ -d ${h.rootfs}/root ] && mkdir -p ${dir} && cat > $f.$$ && chmod $mode $f.$$ && mv $f.$$ $f`),
  default mode `644`; text is UTF-8 on stdin; non-zero exit throws `IOException("Could not write $path")`.
- **Atomic replace by rename** with a per-process temp name (`$$`), so a concurrently starting
  agent never reads a half-written file (`Backend.kt:207-209`). The comment notes it only writes
  into an installed Linux so it can't create a directory that would break the next install.
- The same `put` is used for `system.md`, `resolv.conf`, scripts, `chats.md`, and reply files.

From `DocScreen`, the content written is `head + t` where `head` is the raw frontmatter (ending
in `---\n`) and `t` is the editor text (`DocScreen.kt:89`). No validation, size limit, or
normalization beyond the editor's raw text and `frontmatter` trimming on load.

### 1.7 Deleting a note (`Backend.delete`)

`HostBackend.delete(note)` (`Backend.kt:197-205`):

```kotlin
val f = "${h.rootfs}/${note.path}"
val index = "${f.substringBeforeLast('/')}/MEMORY.md"
val line = shellQuote("(${note.path.substringAfterLast('/')})")
val p = h.exec("rm -f ${shellQuote(f)} && if [ -f $index ]; then grep -vF $line $index > $index.$$; mv $index.$$ $index; fi")
...
if (p.waitFor() != 0) throw IOException(str(R.string.settings_doc_delete_failed, note.label))
```

- Deletes the note file with `rm -f`.
- Rewrites `MEMORY.md` excluding any line that contains the literal `(<filename>)` (fixed-string
  match `grep -vF`), via a temp file and rename. It removes every line matching that parenthesized
  filename substring, not just a parsed list entry.
- If `MEMORY.md` does not exist, only the note file is removed. This keeps the index from
  pointing at a missing file (`Backend.kt:88-89` comment).
- `DocScreen` only offers Delete for notes (`onDelete != null` in `DocScreen.kt:82`; `KnowScreen`
  passes `onDelete = done` only for notes, `DocScreen.kt:138`).

### 1.8 How memory is created and kept current (the update flow)

1. **Memory writing is the engine's job, not Droid's.**
   - `Backend.kt:49-52`: "Claude Code's own memory for Droid's tasks (they all run in `/root`):
     one note per file and an index, `MEMORY.md`, all written and kept by Claude Code itself.
     Droid only shows them to the owner, to read, change or delete."
   - `DocScreen.kt:115-119`: "what he's learned (Claude's memory, as Claude Code keeps it, see
     `[MEMORY_DIR]`: its notes by title, each opening to read, change or forget). Droid adds
     nothing to how the notes are made."
   - `docs/how-it-works.md:154`: `rootfs/root/.claude/projects/-root/memory/` = "Claude Code's
     own memory: `MEMORY.md` (its index) and one note per file; shown in the app's Memory page".
   - `assets/setup/bin/phone-agent:153-156`: "every engine gets the app's instructions for this
     phone (system.md …) and the owner's instructions (CLAUDE.md). Claude reads CLAUDE.md by
     itself, and keeps its own memory; Codex and OpenCode read their AGENTS.md, which
     install.sh links to CLAUDE.md … and Pi reads AGENTS.md from its agent dir".
   - `assets/setup/install.sh:13-15`: re-running install keeps "the rootfs, the sign-in, chats and
     the agent's instructions".
   - `assets/setup/settings.json:1-6` only configures tool permissions
     (`Bash, Read, Write, Edit, Grep, Glob, WebSearch, WebFetch`) and `cleanupPeriodDays: 3650`;
     it does not configure memory paths. No other Droid code writes to `MEMORY_DIR`; the only
     Droid writes to it are the owner's Save (via `DocScreen`/`put`) and Delete
     (`Backend.kt:185, 197-205`).
   - The memory feature is a Claude Code behavior; the reference includes no Droid-side memory
     extraction, prompting, or summarization. Tasks running on other engines (`Codex`, `OpenCode`,
     `Pi`) are still shown the same memory page, but the reference only attributes writes of
     `/root/.claude/projects/-root/memory/` to Claude Code (`Backend.kt:49-53`; `phone-agent:154-156`).
     Whether other engines' Claude-compatible paths write there is not asserted by source.
2. **Owner instructions propagation at every run start** (`HostBackend.start`,
   `Backend.kt:132-158`):
   - Writes `root/.droid/system.md` from asset `setup/system.md` with `{language}`, `{where}`,
     `{as}` substituted (`Backend.kt:135-137, 296-303`). `assets/setup/system.md:1-29` is the
     app's brief to every agent (tools, hidden display, pages, `droid` commands, `droid later`,
     `droid say`, `droid notify`).
   - Writes `etc/resolv.conf` and runs `migrate` once per Linux base (`Backend.kt:138-139, 164-167`):
     if `phone-agent` passes `system.md` on and the existing `CLAUDE.md` is still the old default
     (SHA-256 `9bd4eba4…`, `Backend.kt:309-311`), replaces it with asset `setup/CLAUDE.md`;
     owner-edited instructions are left alone.
   - Installs scripts and `enter.sh`/`vd-*.sh` from assets once per process (`Backend.kt:140-152`,
     `267-276`).
   - `phone-agent` then: for Claude, appends `system.md` with `--append-system-prompt-file` and
     lets Claude read `/root/.claude/CLAUDE.md`; for Codex/OpenCode/Pi, writes
     `AGENTS.md` = `system.md` (minus the `/tmp/screen.png` line) + `\n\n# The owner's instructions\n\n`
     + `/root/.claude/CLAUDE.md` on each run (`assets/setup/bin/phone-agent:161-172`).
     `install.sh` creates symlinks `/root/.codex/AGENTS.md` and
     `/root/.config/opencode/AGENTS.md` → `../.claude/CLAUDE.md`; comments note the app
     replaces `CLAUDE.md` by rename so links follow it and `phone-agent` overwrites the link with
     a combined file per run (`assets/setup/install.sh:79-87`).
   - `assets/setup/CLAUDE.md:1` is the default one-line instruction: check recipient/content on
     screen before sending, send once, ask if unclear.
3. **What the owner sees as the first card** is the instructions body without frontmatter, trimmed
   (`DocScreen.kt:131, 146-147`). Save from `DocScreen` writes back to
   `/root/.claude/CLAUDE.md`; the next run start re-copies `system.md` and `phone-agent` reads the
   updated `CLAUDE.md` (`Backend.kt:137`; `phone-agent:162, 169`). Nothing is cached in the app.
4. **Chat compaction is separate**: `/compact` / `compact_boundary` events produce chat lines
   (`Stream.kt:20-28`; `MainActivity.kt:424-426`; strings `strings_chat.xml:410-415`) and do not
   touch the memory page.

### 1.9 Strings (English source of truth)

`app/src/main/res/values/strings_settings.xml`:

| id | line | value |
|---|---|---|
| `settings_know_title` | 38 | `What I know about you` |
| `settings_know_detail` | 39 | `Your instructions, and what I've learned` |
| `settings_know_screen_title` | 215 | `What I know about you` |
| `settings_know_told_label` | 216 | `What you told me` |
| `settings_know_told_empty` | 217 | `Nothing yet. Tell me about yourself, the people and apps you use, and how you like things done.` |
| `settings_know_told_hint` | 218 | `I read this before every task. Tap to change it.` |
| `settings_know_learned_label` | 219 | `What I've learned` |
| `settings_know_learned_empty` | 220 | `Nothing yet. I keep notes myself as I work, and they show up here.` |
| `settings_know_read_failed` | 221 | `Could not read what I know` |
| `settings_doc_save` / `settings_doc_delete` | 224-225 | `Save` / `Delete` |
| `settings_doc_discard_title` / `_confirm` / `_keep_editing` | 226-228 | `Discard changes?` / `Discard` / `Keep editing` |
| `settings_doc_forget_title` / `_text` / `_confirm` | 229-232 | `Forget this note?` / `I won't remember “%1$s” any more.` / `Forget it` |
| `settings_doc_read_failed` / `_delete_failed` / `_save_failed` / `_delete_failed_plain` | 234-237 | `Could not read %1$s` / `Could not delete %1$s` / `Could not save` / `Could not delete` |
| `settings_doc_the_instructions` | 239 | `the instructions` |

`strings_chat.xml:39-41`: `chat_instructions_title` = `What you told me`, `chat_instructions_sub`
= `I read this before every task. Tell me about yourself, the people and apps you use, and how
you like things done.` Translated copies exist under `res/values-*`; the audit cites English
only.

### 1.10 Requirements for the Windows port (preserve, do not duplicate)

- **Keep the existing memory feature as the single memory system.** Preserve the owner instructions (`CLAUDE.md`) and the memory directory (`MEMORY.md` index + one `.md` note per memory) with the same read/edit/delete semantics, under the native Windows agent home: `%LOCALAPPDATA%\Droid\agent\home\.claude\CLAUDE.md` and `%LOCALAPPDATA%\Droid\agent\home\.claude\projects\-root\memory\` (`docs/architecture/memory_compatibility.md`). Do **not** create a separate Windows-side notes store, database, index, cache, sync job, or vector store that diverges from the files the engine sees. The memory page is a view over those files.
- **Claude-specific gap:** the automatic learned-note writing is attributed to Claude Code; Pi does not automatically read/write the Claude memory directory. Pi must receive the current owner instructions in its per-run `AGENTS.md` plus a generated view of the canonical memory index, and must read/update learned notes through a Droid broker-owned memory tool backed by the Rust host's `read`/`write`/`memory`/`delete` operations on the same store. Exact Pi extension/tool registration and path resolution are Phase 4 verification gates; no Pi memory parity is claimed until the tests in `docs/architecture/memory_compatibility.md` §7 pass (`docs/audit/memory_pages_voice_notifications.md:314-318`).
- The screen must: read instructions + notes on entry; strip frontmatter for display/edit and reattach on save; list index entries in index order followed by unlisted `.md` files sorted; allow editing the instructions and each note; allow deleting a note (with confirmation) and removing its line from `MEMORY.md`; reload after any save/delete/close; show the empty, loading, and error states above. If the canonical store is empty, show the exact Android empty-state copy honestly; the learned section must not appear empty merely because Pi is the default engine.
- Index rewrite semantics and the `grep -vF "(<filename>)"` removal are the reference behavior; implement them as Rust host file operations with the same effect: file delete + index line removal, top-level `.md` only, ignoring `MEMORY.md`, empty directory → empty list with no error. Writes are atomic (temp + replace), LF-only, and preserve a `.bad` copy on parse failure.
- The owner's instructions must remain the file every engine receives at run start (`system.md` + `CLAUDE.md` / combined `AGENTS.md` in the isolated per-run agent dir); edits made in the memory page reach Pi on the next run. The single memory file set is shared across conversations; per-run `AGENTS.md`/agent dir (system brief + owner instructions + memory-index view, models/settings/extension files) is session-specific and deleted at turn end (`docs/architecture/memory_compatibility.md` §6).
- **Migration/compatibility:** Android memory/instruction files imported as a user action map into the canonical Windows layout preserving file names, frontmatter, index order, and contents; normalize only line endings to LF, verify every file, report conflicts, and back up originals rather than silently overwriting. No automatic device migration is defined; see `docs/architecture/memory_compatibility.md` §5.
- Android-only dependencies here: Compose UI (`DocScreen`, `KnowScreen`, `SubScreen`, `KitRow`, `BasicTextField`), `Dispatchers.IO`, `LocalContext`, `Toast`, `rememberHaptic`, IME/nav-bar insets. Storage access goes through the Python/Linux host commands on Android; on Windows the Rust host exposes the same `read`/`write`/`memory`/`delete` operations directly on the canonical files. No Android file APIs or Linux bridge are used on Windows.
- Watch out for: `frontmatter` only accepts `---\n` (LF) delimiting; Windows host paths use native resolution and canonicalization; PowerShell/file operations must not convert LF to CRLF; `ls -1`/`grep -vF` are replaced by host file enumeration/filtering with identical observable behavior.

---

## 2. Interactive HTML/CSS/JS pages — hosting, rendering, updating

### 2.1 Data model and Markdown/HTML split

- `Kind.PAGE` is a message kind (`Store.kt:20-24`); a page is stored as a `Msg` whose `text` is
  the page HTML and whose `data` is `PageInfo` JSON (`Store.kt:38-42`; `Pages.kt:14-22`).
- `PageInfo(id, wait=false, where="chat", title="", reply=null, note="", base="", path="", past=false)`
  with `json()`/`parse()` (`Pages.kt:23-39`):
  - `id` names the page and the reply file; `wait` = agent command waiting on it; `where` =
    `chat` | `full` | `float` | `home` | `notify`; `title` from `<title>`; `reply` = owner's answer
    (null until answered; empty string when it went to chat as a message); `note` = notification id
    for a page opened from a notification button (`page:`); `base` = app folder (see below);
    `path` = source file re-read on refresh; `past` = earlier showing kept for history with its
    HTML dropped (`Pages.kt:14-22`).
  - `PAGE_ID = Regex("[A-Za-z0-9_-]{1,64}")` (`Pages.kt:134-135`); ids are used as filenames in
    Linux replies, so restricted.
- `Conv.page(pageId)` returns latest non-past `PAGE` msg; `pageIndex(pageId)` is `indexOfLast`
  matching id and `!past` (`Pages.kt:41-45`).
- `hasHtml(text)`: true if a `<tag …>` appears outside fenced code (```/~~~) and outside inline
  code backticks (`Pages.kt:137-150`). Used everywhere to choose "answer as page" vs Markdown.
- `segments(text)`: splits an answer into ordered `(isHtml, text)` parts (`Pages.kt:152-233`).
  Block HTML starts on a line beginning with `<!--` or a non-inline tag; inline tags (a, b, i,
  span, …) stay Markdown; void elements and comments are their own HTML; raw elements
  (`script`, `style`, `textarea`, `pre`, `template`, `title`) stay whole; inside a non-raw HTML
  block, a part after a blank line is Markdown again unless it starts with a tag; indented
  markup stays markup (not CommonMark code); nesting depth closes a block at its matching close
  tag (`Pages.kt:152-233`). Tests: `PagesTest.kt:28-75`.
- `htmlToText(text)`: strips comments, hidden elements (`script/style/template/head/title`),
  converts block-end tags to newlines, strips tags, decodes common entities (`&amp; &lt; &gt;
  &quot; &apos; &nbsp; &mdash; &ndash; &hellip; &middot;` and numeric refs), trims lines and
  collapses 3+ newlines to 2 (`Pages.kt:235-259`). Used for copy, reading aloud, notifications,
  search (`Pages.kt:240-243`). Test `PagesTest.kt:77-84`.
- `pageTitle(html)`: text inside `<title>` (case-insensitive, dot-all) passed through
  `htmlToText`, spaces collapsed, trimmed (`Pages.kt:261, 265-268`).
- `segmentsJson(text)` produces a JSON array of `[isHtml, text]` for JS (`Pages.kt:282-285`).
- `namedPaths(html)`: all absolute paths named in `src|href|data|poster` attributes, `url(/…)`
  CSS, and Markdown `![](/…)` links (`Pages.kt:262-263, 287-293`). Only these Linux files a page
  may load.
- Origins: `chatOrigin(conv, info)` = `app:<conv>` for the chat's app/answers (one origin for
  the whole chat so `localStorage` carries across versions), or `page:<conv>:<id>` for pages shown
  elsewhere (`Pages.kt:270-276`). `appName(conv)` prefers the owner's rename, else the current
  app's `<title>`, else chat title (`Pages.kt:278-280`).
- `currentApp(messages)`: newest answer with HTML or non-past `PAGE` with `where` `chat`/`home`
  (`Pages.kt:60-64`). `appBefore(start)`: the app from before the current turn, if the turn works
  on it (dropped by a later answer in words or a failure; kept by the "Here it is." words that
  end the app's own turn) (`Pages.kt:66-76`). `pageLive(index, working, noteWaited)`: the single
  test of whether a page may still act — the chat's current app is live as long as it is that;
  other pages live while in the latest turn, or while the agent's command waits/awaits on them,
  and never after answered (`Pages.kt:78-88`). `awaits(...)`: a `--wait` page or notification
  page waits while the chat is working and no later `STATUS` ended the run, or the notification
  wait is active (`Pages.kt:48-58`). Tests: `PagesTest.kt:200-234, 301-313`.
- In-transcript page updates: `withPage(info, html, now)` (`Pages.kt:96-103`) adds a new `PAGE`
  if none; else replaces in place when it is in the latest turn, or in a later turn marks the
  old showing `past = true`, empties its HTML, clears `wait`, and appends the new page (keeps
  message indices stable for still-image mapping). `withPageText(pageId, html)` updates HTML in
  place and rereads title (used by `refresh`) (`Pages.kt:106-111`). `answered(pageId, reply)`
  records reply (`Pages.kt:114-118`). `waitingOn(pageId?, on)` toggles `wait` for unanswered
  non-past pages (`Pages.kt:120-127`). `pageReply(text, data)` builds `{"text":…, "data":…}` with
  `data` parsed as JSON if possible (`Pages.kt:129-132`). Tests: `PagesTest.kt:126-148, 236-268`.

### 2.2 Agent-facing `droid` command and event path

`app/src/main/assets/setup/bin/droid` is a Python 3 script inside Droid's Linux; its module
docstring is the CLI help (`bin/droid:1-48, 534-538`). It writes JSON lines to `os.environ["DROID_OUT"]` via
`emit()` (`bin/droid:100-119`); `phone-agent` sets `DROID_OUT=/proc/$$/fd/1` when stdout is a
pipe so events share the run's stdout (or `tail -f` of `/tmp/droid-out-$$` otherwise)
(`assets/setup/bin/phone-agent:107-117`). `emit` refuses lines > 4000 bytes and dies if the app
is not reading (`bin/droid:100-119`). `Stream.parseLine` maps `type:"droid"` to
`Ev.Droid(op, o)` (`Stream.kt:15-16, 39-77`); `Runner.handle` routes `Ev.Droid` to `droid(id, ev)`
(except `op == "closed"`, which marks stdin closed) (`Runner.kt:766-770`).

Show/wait/look details:

- `droid show FILE [--full|--float|--home] [--wait] [--id ID] [--timeout SECS]`
  (`bin/droid:200-232`; docstring `bin/droid:8-11` mentions `--full | --float | --wait`, help
  also accepts `--home`, `bin/droid:203`). Validation: `os.path.realpath`, file must exist/readable
  and `0 < size <= 2_000_000` bytes (`bin/droid:213-217`); only one of `--full/--float/--home`
  (`bin/droid:203-206`); default `where = "chat"`; default timeout 540 s
  (`bin/droid:202`). Default id: `"app"` if path matches `/root/apps/[^/]+/` (the chat's app
  folder), else 8 hex chars of a UUID; explicit `--id` must match `[A-Za-z0-9_-]{1,64}`
  (`bin/droid:144, 217-222`). It deletes any old reply `$REPLIES/<id>.json`
  (`REPLIES = /root/.droid/replies`, `bin/droid:61, 223-227`), emits
  `{op:"show", path, id, where, wait}`, and if `--wait` calls `wait(pid, timeout)` else prints
  `Shown (<pid>).` (`bin/droid:228-232`).
- `wait(rid, timeout)`: handles SIGTERM/SIGHUP/SIGINT by emitting `{op:"gave_up", id:rid}` and
  exiting; polls `$REPLIES/<rid>.json` every 0.25 s; on timeout emits `gave_up` and exits 2;
  when found reads JSON (falls back to `{"text": …}`), removes the file, prints JSON to stdout
  (`bin/droid:171-197`). If `"error"` in reply, dies with that message (`bin/droid:195-196`).
- `droid wait ID [--timeout SECS]`: emits `{op:"wait", id}` (app shows it waits again) then
  `wait(id, timeout)`; `droid wait n-<notifyId>` waits on a notification (`bin/droid:38-39, 556-563`).
- `droid look FILE`: validates path/size, requires `AGENT_DISPLAY` numeric, id
  `look-<8 hex>`, emits `{op:"look", path, id, display}`, polls `$REPLIES/<id>.json` up to 30 s,
  prints reply errors or runs `shot` and prints last line + optional `problems` list; always
  emits `{op:"look_done", id}` (`bin/droid:235-270`).
- In the app:
  - `Runner.droid`: `"show" -> showPage(id, o)`, `"look" -> lookPage(id, o)`, `"look_done" ->
    looks.tryEmit(Look(..., html = null))`, `"later"`, `"later_cancel"`, `"say"`, `"notify"`,
    `"wait"|"gave_up" -> waiting(...)`, `"dash"`; unknown ops log a warning
    (`Runner.kt:473-500`).
  - `showPage(id, o)`: validates id with `PAGE_ID` (fallback random 8 chars), writes fetched HTML
    to `files/shown/<chat>/page-<pid>.html` via `backend.fetch`, reads it back, deletes temp; on
    failure, if waiting writes an error reply to `pid` and returns (`Runner.kt:508-526`).
    `base = appBase(backend.apps, path)` when the page is inside `/root/apps/...`
    (`Backend.kt:105-117`: directly under or deeper; rejects empty/`.`/`..` parts; returns the
    containing folder). `PageInfo.path` is stored only when `base != null` (pages outside app
    folders cannot be `refresh`-ed) (`Runner.kt:521-524`). Saves via `putPage` → `store.update`
    → `Conv.withPage`, then emits `pages.tryEmit(id to pid)` (`Runner.kt:525, 540`).
  - `lookPage`: validates id, fetches HTML, emits `Look(id, lid, display, html, base)`
    (`Runner.kt:528-537`).
  - `answerPage(id, pageId, text, data)`: sets `reply = text` on the matching non-past `PAGE`
    in the store, then writes `pageReply(text, data).toString()` to `backend.reply(pageId, …)`
    (`Runner.kt:461-467`).
  - `waiting(id, reply, on)`: for `n-<id>` updates `noteWaits` set; always updates the store via
    `waitingOn(reply, on)` (`Runner.kt:503-506`).
- Event fan-out: `DroidApp.onCreate` collects `runner.pages` → `presentPage`, `wakes` →
  `Later.schedule`, `unwakes` → `Later.cancelFor`, `notes` → `Notify.prepare`, `says` →
  `main.post { say(text) }`, `looks` → `LookPage.handle`; each in its own error guard
  (`DroidApp.kt:79-93`).

### 2.3 Hosting: `PageWebView` origin, interception, bridge, security gates

`PageWebView(ctx, origin)` (`PageView.kt:184-415`):

- Origin: `pageOrigin(name) = "p" + first 10 bytes of SHA-1(name) as hex (20 chars) + ".droid.page"`
  (`PageView.kt:164-166`). Example test: `p[0-9a-f]{20}.droid.page`, stable per name
  (`PagesTest.kt:99-104`). Documents load at `https://$origin/` (`PageView.kt:253-256`).
- WebView settings (`PageView.kt:235-251`): `javaScriptEnabled = true`, `domStorageEnabled = true`,
  `mediaPlaybackRequiresUserGesture = false`, `allowFileAccess = false`,
  `allowContentAccess = false`, no scrollbars, `OVER_SCROLL_NEVER`; `webViewClient = Client()`,
  `webChromeClient = Chrome()`.
- Request interception (`Client.shouldInterceptRequest`, `PageView.kt:344-359`):
  - only hosts ending in `.droid.page`; if host ≠ this view's `origin` or method ≠ GET → 404;
  - `/` or empty path → the configured document (`text/html`, UTF-8), served with CSP header;
  - `/_droid/marked.js` → asset `page/marked.min.js` (`text/javascript`);
  - `/_droid/font.ttf` → file `/product/fonts/GoogleSansFlex-Regular.ttf` if readable (Android
    product font), else 404;
  - `/_droid/icons.woff2` → asset `page/icons.woff2` (`font/woff2`);
  - anything else → `file(path)`:
    - a file under `actions.shown` (canonical path check `local.path.startsWith(a.shown.canonicalPath + "/")`,
      i.e. `files/shown/<chat>/` copies) if it is a file (`PageView.kt:362-365`);
    - a path named in the HTML's `named` set → `actions.fetch(path)` → `backend.fetch` copies it
      out of Linux (`PageView.kt:366`; `Surfaces.kt:131-135`);
    - otherwise a relative file of the page's app folder: `rel = path.trimStart('/')`, reject
      empty or any component starting with `.` (dotfiles), fetch `"$base/$rel"` (`PageView.kt:367-371`);
    - MIME by extension via Android `MimeTypeMap`, with fallbacks for `js/mjs`, `css`, `json`,
      `svg`; default `application/octet-stream` (`PageView.kt:407-414`).
  - Every intercepted response gets header `Content-Security-Policy: script-src 'self'
    'unsafe-inline' 'unsafe-eval' blob:; object-src 'none'` (`PAGE_CSP`, `PageView.kt:171-176, 409-410`).
    So scripts from the web cannot run; images/styles/fetch/frames may still load from anywhere
    (`PageView.kt:171-175`).
  - `backend.fetch(path, to)` (`Backend.kt:219-236`) runs
    `${h.base}/enter.sh /bin/sh -c '[ -f "$1" ] && timeout 30 head -c <MAX_SHOWN+1> "$1"' sh <quoted linuxPath(path)>`,
    copies at most `MAX_SHOWN = 25_000_000` bytes, `linuxPath` resolves `~/` and relative to
    `/root/` (`Backend.kt:284-292`), and deletes the target on failure/oversize.
- JS bridge (`PageView.kt:247-250, 309-342`):
  - Registered only if `WebViewFeature.isFeatureSupported(WEB_MESSAGE_LISTENER)`:
    `WebViewCompat.addWebMessageListener(this, "DroidNative", setOf("https://*.droid.page"))`
    and the handler accepts only `mainFrame && from.host == origin` (`PageView.kt:247-250`).
    If unsupported, `droid.js` rejects with `Not in Droid` (`assets/page/droid.js:16-17, 37-42`).
  - Message JSON: `{op, id, …}`. Ops: `height` (CSS px × density → `pageHeight`, `onHeight`),
    `footer` (bool), `dash`, `close`, and `send|run|screen|open`. Replies posted back to the
    page as `{id, result|error}` (`PageView.kt:309-342`).
  - `send`, `run`, `screen` require `a != null`, a tap/typing within `TAP_GRACE = 15_000 ms`
    (`byTap()` checks `SystemClock.uptimeMillis() - tapped < 15 s`; touch ACTION_UP and IME
    `commitText/sendKeyEvent/performEditorAction` update `tapped`, `PageView.kt:168-169, 280-299`),
    and for `send/run/screen` `a.live == true`; otherwise error `"droid.$op works from the owner's tap"`
    or `"This page was answered already"`. `open` requires tap but not `live`
    (`PageView.kt:323-340`).
  - `send` calls `a.send(text, data)`, marks the page `sent` (done/dims controls) if `!a.live`
    after sending, replies; `screen` calls `a.screen()`; `open` calls `a.open(url)` and records
    `a.did(label, "opened …")`; `run` executes on a daemon thread named `page-run`, records
    `a.did(label, "ran … (exit n)")` and replies `{out, code}` (`PageView.kt:327-339`).
  - Camera/microphone: `Chrome.onPermissionRequest` grants only `RESOURCE_VIDEO_CAPTURE` /
    `RESOURCE_AUDIO_CAPTURE`, only if `request.origin.host == origin`, `actions?.live == true`,
    and within tap grace; otherwise denies (`PageView.kt:398-405`). Droid holds CAMERA and
    RECORD_AUDIO in the manifest (`AndroidManifest.xml:14, 24`).
- Navigation (`PageView.kt:374-378, 666-711`): requests to the page's own origin are left to
  interception; a main-frame navigation to another host is opened externally only if within tap
  grace, sanitized through `browsable()`: for `intent:` URIs, parse, add `CATEGORY_BROWSABLE`,
  clear `component` and `selector`, reconstitute (`PageView.kt:682-694`). The returned `true`
  blocks navigation in the WebView. `openLink(ctx, url)` (`PageView.kt:666-680`) handles
  `intent:` via `Intent.parseUri(URI_INTENT_SCHEME)` or `Intent.ACTION_VIEW` + `toUri`, strips
  URI grant flags, refuses to open Droid itself (`opensDroid` resolves the activity and checks
  component/package/selector and resolved package, `PageView.kt:696-708`), and starts the
  activity with `FLAG_ACTIVITY_NEW_TASK`.
- Renderer death: `onRenderProcessGone` logs, sets `dead = true`, removes the view from its
  parent, invokes `onGone`, returns `true` (`PageView.kt:389-395`); Compose `FillPage`/`InlinePage`
  respond by bumping `gen` to build a fresh view (`PageView.kt:534, 603-609`).
- View cache: `PageCache(keep = 8)` is an access-ordered `LinkedHashMap<String, PageWebView>` keyed
  by `"$key:$dark"`; evicts eldest, removes from parent and destroys; remembers heights
  (`PageView.kt:417-437`). `LocalPageCache` composition local (`PageView.kt:439-440`); the chat
  creates `PageCache(keep = 2)` (its app + waiting page) and provides it to `TurnScreen`
  (`MainActivity.kt:230-234, 532-534`). `InlinePage`/`FillPage` fall back to a private cache
  when no local cache (`PageView.kt:515-517, 577-579`).

### 2.4 Document assembly (preamble, theme, CSS/JS, marked)

- `PageAssets` reads `page/droid.css` and `page/droid.js` from APK assets once and caches them
  (`PageView.kt:117-123`).
- `themeVars(dark)` produces `:root{--bg:…; --surface:…; --raised:…; --sheet:…; --hairline:…;
  --text:…; --muted:…; --faint:…; --ink:…; --on-ink:…; --code-bg:…; --code-header:…;
  --danger:…; --success:…; --call:…; --on-call:…; --pick:…; --pick-text:…; --ring:…}` from
  `palette(dark)` (`PageView.kt:125-134`).
- `preamble(ctx, dark, mode)` (`PageView.kt:136-140`):
  1. `<meta name="viewport" content="width=device-width, initial-scale=1">`
  2. inline script: `document.documentElement.classList.add('dark'|'light', '<mode>')` where mode
     css class is `inline`, `screen`, `full`, or `float` (`PageMode`, `PageView.kt:111-115`);
  3. `<style>themeVars + PageAssets.css</style>`
  4. `<script>PageAssets.js</script>`.
- `answerDocument(ctx, text, dark, mode)` (`PageView.kt:145-148`):
  `<!doctype html><html><head><meta charset="utf-8">${preamble}<script src="/_droid/marked.js"></script></head><body><main id="droid"></main><script>droid._render(${scriptSafe(segmentsJson(text))})</script></body></html>`.
- `pageDocument(ctx, html, dark, mode)` (`PageView.kt:150-162`): inserts the preamble at the
  start of `<head>` if present, otherwise right after `<html …>` with a `<head><meta charset="utf-8">…</head>`,
  otherwise wraps as `<head>…</head><body>$html</body>`; ensures `<!doctype html>` prefix
  (`HEAD_TAG`, `HTML_TAG` regexes case-insensitive).
- `scriptSafe(json)` escapes `<` → `\u003c` and U+2028/U+2029 so JSON can't close a `<script>`
  (`PageView.kt:142-143`; test `PagesTest.kt:118-124`).
- `marked.min.js` is vendored (assets `page/marked.min.js`) and invoked with `{gfm: true, breaks: true}`
  by `droid.js` `_render` (`assets/page/droid.js:181-183`; `docs/how-it-works.md:90` names marked
  15.0.12, MIT).
- `droid.css` (`assets/page/droid.css:1-232`) documents the page kit: CSS variables and the
  default look (header 1-9); `@font-face "Droid Sans"` from `/_droid/font.ttf` (10); light/dark
  color-scheme and mode-specific body padding/background (`html.full`, `html.screen`, `html.float`,
  `html.inline` lines 12-28); typography and components (`.card`, `.tiles`, `.hero`, `.item`,
  `.avatar`, `.value`, `.chips`, `.more`, `.progress`, `.switch`, `.bubbles`, `.photo`, `.thumb`,
  `.big`, `.muted`, `button.primary/quiet/danger`, `label.option`, `footer`, etc.); icons via
  `@font-face "Droid Icons"` from `/_droid/icons.woff2` with `<i class="icon">name</i>` ligatures
  and `.fill` (183-200); pinned footer on screen mode with fade overlay (133-144); done/dim state
  `html.droid-done` disables controls and dims them (147-150); busy spinner / done check
  pseudo-elements (219-224); rise animation (226-232). Everything is overridable by page CSS
  (`droid.css:1-3`).
- Fonts/icons assets: `assets/page/icons.woff2`, `assets/page/icons-LICENSE.txt`,
  `assets/page/marked.min.js`, `assets/page/droid.js`, `assets/page/droid.css`
  (`git ls-files` listing; `docs/how-it-works.md:90, 318-319` credits).

### 2.5 `droid.js` — page-facing API and runtime behavior (`assets/page/droid.js`)

Header comment lists the API and the tap rule (`droid.js:1-12`). Implementation:

- Message channel wrappers: `waiting` map of promise resolvers keyed by incrementing id;
  `native = window.DroidNative`; `post` sends `JSON.stringify`; `native.onmessage` resolves or
  rejects by `{id, result|error}` (`droid.js:14-24`). If no native bridge, every call rejects
  `Not in Droid` (`droid.js:37-42`).
- Button feedback: `words(el)` computes a label from button text excluding `.icon`; `press`
  remembers last pressed `button, .button` on `pointerdown`/`click` (capture); `call(op,args)`
  marks the pressed button `.droid-busy`, attaches `label` for `run`/`open`, adds `.droid-done`
  when non-send results finish (unless `r.code` non-zero), removes busy; for `open`, waits for
  visibility or 1.5 s before fading done (`droid.js:25-57`).
- Public `window.droid`: `send(text, data)` (`data` JSON-stringified unless undefined), `run(command)`,
  `dash(feel, words)`, `screen()`, `open(url)`, `close()`, `dark` getter (`droid.js:60-67`).
- `_settle()` removes `.droid-busy` from all buttons when the turn ends without a new version
  (`droid.js:74`; called by `PageWebView.working` setter when working → false,
  `PageView.kt:210-215`).
- `_keep()`/`_restore(k)` (`droid.js:69-102`): field list = `input, textarea, select, [contenteditable]`
  excluding `hidden,file,password,button,submit,reset` (`droid.js:201-204`); `orig` WeakMap
  records original value on first `focusin`/`pointerdown` (`droid.js:208-211`); `_keep` collects
  only fields whose value differs from `orig`, with `[key, value, before]` plus `scrollTop`;
  key is `#id`, `TAG[name]` (with `=value` for checkbox/radio), else `TAG:index`
  (`droid.js:76-83, 203-207`); `_restore` maps by same key and restores only if the new version
  untouched that same field (`valueOf(el) === before`, so the agent's edit wins), re-applies
  scroll on two animation frames and after 300 ms (`droid.js:85-102`).
- `_lint()` (`droid.js:104-149`): returns up to 12 plain-language layout problems: elements past
  right/left edge (excluding scrolling ancestors and fixed), icon names that overflow (not a
  Material Symbols name), text cut off (overflow hidden/clip without ellipsis/line-clamp),
  text under 12px, controls under 34px tall (excluding plain links, checkboxes/radios), controls
  overlapping or touching (<4px gap, excluding containment/contenteditable), text blocks
  overlapping (>4px both axes), small text list. Used by `droid look` (`LookPage.kt:107-111`).
- `_state()` (`droid.js:151-174`): summarized current user input for the agent when the owner
  sends a message while the page is on screen: `"text" in a draft` for contenteditable, checked
  checkbox/radio labels, typed values / selected option text for inputs/selects (excluding
  hidden/button/submit/reset/file/password), max 1500 chars per value, total 3000. Called from
  `MainActivity.send` via `evaluateJavascript` with a 1.5 s fallback (`MainActivity.kt:252-267`).
- `_render(segs)` (`droid.js:176-198`): sets `#droid.innerHTML` by mapping each `[html, t]` to
  raw HTML or `marked.parse(t, {gfm:true, breaks:true})`; runs `tidy()` and `rise()`; waits for
  document readyState if loading; then recreates each `<script>` in order (copying attributes,
  awaiting load for `src`, inline text otherwise, replacing original with new element so it
  executes); dispatches `DOMContentLoaded` (bubbles) and `load` if already complete.
- Runtime observers (`droid.js:213-273`): `report()` computes
  `ceil(documentElement.getBoundingClientRect().height)`, posts `{op:"height", h}` on change,
  then `footer()`; `ResizeObserver` on `<html>` and `load` listener call `report`.
  `footer()` looks for a trailing `<footer>` under `<body>` or `#droid` that contains a
  button/.button/link/input/select/textarea/label, posts `{op:"footer", on}` when changed, and
  on `html.screen` sets `body.style.paddingBottom` to footer height + 16 px (`droid.js:220-232`).
  `tidy()` wraps consecutive sibling `button`/`.button` elements (outside flex/grid parents) in a
  `div.row.droid-buttons` (`droid.js:233-254`). `rise()` adds `.droid-rise` with index custom
  property to up to 6 top-level blocks, removing after 1 s (`droid.js:255-265`). `MutationObserver`
  on body reruns `tidy()` and `footer()` once per animation frame (`droid.js:268-273`).

### 2.6 Rendering surfaces and update mechanics

**Surfaces:**

- **Chat "now" (current turn) screen** — `TurnScreen.AppPage` (`TurnScreen.kt:516-544`):
  for the chat's current app (`made` = `currentApp` from this turn, or `before` = prior app the turn
  works on), renders `FillPage("app:${conv.id}:$dark", chatOrigin(conv.id, …), { pageDocument(...PageMode.SCREEN) }
  or { answerDocument(...PageMode.SCREEN) }, namedPaths, actions, testTag("app_page"|"answer_page"),
  live = pageLive(...), screenOf = conv.id, base = info.base, version, shared = views, still,
  working)`; the `version` string is `"${m.kind}:$at:${m.text.hashCode()}:$refreshed:$dark"`, so a
  new version or theme switch reloads in place (`TurnScreen.kt:527-543`). The screen's
  `PageCache` is `MainActivity`'s `chatPages` (`keep = 2`) passed via `LocalPageCache`
  (`MainActivity.kt:230-234, 532-534`). Pages with footer/height report resize the container
  (`InlinePage` vs `FillPage`: `FillPage` fills remaining space and scrolls itself).
- **Pages waiting on the owner** — `TurnScreen.WaitingPage` (`TurnScreen.kt:569-580`) renders
  `FillPage` SCREEN with `PageMode.SCREEN`, origin `page:$conv:$id`, testTag `waiting_page`;
  `onScreen` note becomes `OnScreen.WAITING` so the owner's message answers the page rather than
  starting an unrelated turn (`TurnScreen.kt:185-192`; `Surfaces.kt:97-104`; `MainActivity.kt:269`).
- **History** — `ChatScreen`: a `Kind.PAGE` appears via `PageMessage` (`ChatScreen.kt:339-353`):
  if `where` is `chat`/`home`, `PageStill` shows the saved still image (a `Stills.file(conv, "p$index")`
  JPEG at 720 px wide max, `PageView.kt:624-652`, `ScreenWindow.kt:79-97`); otherwise a
  `PageLine` chip. An HTML answer in history uses `PageStill` too (`ChatScreen.kt:324-337`).
  Reply bubble (if reply non-empty) is shown under it (`ChatScreen.kt:351`). Tapping opens
  `PageActivity` full screen (`pageIntent`/`answerIntent`, `Surfaces.kt:139-147`).
- **Full screen** — `PageActivity` (`PageActivity.kt:52-128`): a separate `ComponentActivity`
  (manifest `:94-100`, not exported, own task, excluded from recents, adjustResize). Shows back
  button, title, `Your turn` label when a command awaits it (`PageActivity.kt:113-118`), a
  `FillPage` with `PageMode.FULL` (origin `page:$conv:$pageId` or `chatOrigin(conv)` for an
  answer), and `PageComposer` (a message box) below (`PageActivity.kt:120-127, 140-156`). Sending
  from the composer calls `pageSend` then opens the chat and closes the page (`PageActivity.kt:126`).
  `CloseWhenAnswered` closes the activity when the page's reply appears elsewhere (`PageActivity.kt:130-138`).
  `onNewIntent` can replace the shown page (`PageActivity.kt:72-86`). The activity cancels any
  notification for the page (`Notify.cancel(this, conv, pageNote(page))`, `PageActivity.kt:83`).
- **Floating overlay** — `FloatPage` (`FloatPage.kt:52-184`): a `WindowManager` overlay window
  `TYPE_APPLICATION_OVERLAY` with `FLAG_NOT_TOUCH_MODAL | FLAG_WATCH_OUTSIDE_TOUCH | FLAG_NOT_FOCUSABLE`,
  translucent, bottom gravity, `SOFT_INPUT_ADJUST_RESIZE`, title `chat_float_window_title`
  ("Droid page") (`FloatPage.kt:62-73`). `ComposeView` in a `FrameLayout`; not focusable until
  touched (outside touch returns to `FLAG_NOT_FOCUSABLE`; on focus, IME restart/show) (`FloatPage.kt:97-136`);
  Back closes (`FloatPage.kt:102-104`). Shows `InlinePage(..., mode = PageMode.FLOAT, maxHeight = 62% screen height)`
  with `pageDocument`, inside a sheet with `DashMini` peeking above and title `Droid · <title>`
  (`FloatPage.kt:147-184`). One at a time; showing the same conv/page while up is a no-op
  (follows chat updates); a new one calls `hide()` first (`FloatPage.kt:57-84`). On illegal
  `addView` (e.g. overlay permission revoked) logs and returns (`FloatPage.kt:76-81`);
  `presentPage` falls back to a notification (`Surfaces.kt:164`). `canOverlay` grants
  `SYSTEM_ALERT_WINDOW` via `appops set <pkg> SYSTEM_ALERT_WINDOW allow` and re-checks
  `Settings.canDrawOverlays` (`Surfaces.kt:170-177`; manifest `:19`).
- **Assistant panel** — `AssistActivity` shows a waiting page as `InlinePage(... mode = PageMode.FLOAT, maxHeight = 420.dp)`
  and an HTML answer similarly (`Assistant.kt:428-452`), with `PanelPageActions` wrapping
  actions so on the lock screen send/open/screen wait for unlock and `run` is refused with
  `"The phone is locked. Unlock it, then try again."` (`Assistant.kt:191-204, 327-331`).
- **Hidden-display look (`droid look`)** — `LookPage` (`LookPage.kt:22-159`): draws the page on
  the agent's hidden display so the agent can screenshot it. Uses an Android `Presentation` on
  the display when `Display.FLAG_PRESENTATION` is set, else a `TYPE_APPLICATION_OVERLAY` window
  via `createDisplayContext(...).createWindowContext(...)` (`LookPage.kt:50-57, 82-98, 121-122`).
  A frame with placeholder "Dash and his words" top strip (TOP_DP = 28+60+104), optional "Tap to
  talk" bar at bottom (TALK_DP = 78, hidden if page has a footer), and a `PageWebView` with
  `lookActions` (fetch only; send/run/dash/screen/open/close are no-ops) (`LookPage.kt:59-81, 140-158`).
  On load, after 700 ms: if no footer, show the talk bar and shrink page; after 500 ms more:
  evaluate `JSON.stringify(window.droid && droid._lint ? droid._lint() : [])`, parse with
  `lintProblems`, reply to `/root/.droid/replies/<lookId>.json` with `{"ok":true,"problems":[...]}`
  (`LookPage.kt:99-117, 124-129`). Auto-hides after 60 s (`LookPage.kt:118`). Chooses
  `pageDocument` if HTML looks like a document (`<!doctype|html|head|body` in first 4000 chars)
  or `base != null`, else `answerDocument` (`LookPage.kt:115-117`). `look_done` event hides it
  (`Runner.kt:480`; `LookPage.kt:34-44, 131-138`).
- **Notification page buttons** — `Notify.post` turns `page:PATH` into a `PAGE` message via
  `runner.putPage(conv, PageInfo(pid, where="full", title=pageTitle(html), note=id), html)` at
  posting time (and deletes the copied HTML file) (`Notify.kt:148-157`); `NoteActivity` opens
  `pageIntent(this, conv, pid)` (`Notify.kt:300-314`); the page's own `droid.send` answers the
  notification (`Surfaces.kt:86-87`; `Notify.answer` → reply file `n-<id>`).

**How a page is updated / "goes live":**

1. **Re-show under the same id** — `droid show FILE --id ID` (or default `app` for
   `/root/apps/<app>/...`): `Runner.showPage` → `putPage` → `Conv.withPage` replaces/appends the
   `PAGE` as described (`Runner.kt:512-526`, `Pages.kt:96-103`). Compose sees the new `m.text`,
   `version` changes, and the existing `PageWebView` (same key) reloads in place via
   `reload()` (`PageView.kt:563-578`, `TurnScreen.kt:529`).
   - `PageWebView.reload(document, paths, folder, ver)`: no-op if `ver == version`; if not loaded
     or dead, `show(...)`; else sets version, asks JS `droid._keep()` (JSON string), captures a
     bitmap of current WebView via `draw(Canvas)` as cover, calls `show()` to load new doc; on
     `onPageFinished` restores with `droid._restore(kept)` and fades cover after 120 ms
     (`PageView.kt:263-278, 380-387`; `FillPage` cover `Image` alpha animation
     `PageView.kt:597-615`). While the new version loads, old picture overlays it.
   - The same `PageCache` key (`app:<conv>:<dark>` in `TurnScreen`) keeps one `PageWebView` across
     turns for the chat's app (`TurnScreen.kt:534, 540`).
2. **App-folder `refresh` executable** — `AppRefresh.run(app, conv, m)` (`Surfaces.kt:24-51`):
   only if `PageInfo.base` and `path` are non-empty (i.e. the page was shown from a folder under
   `/root/apps`); throttled to at most once per `AFTER = 10 min` per chat (`max(m.ts, last[conv])`);
   runs `cd <base> && [ -f refresh ] || exit 3; ./refresh; c=$?; [ $c = 126 ] && exec sh ./refresh; exit $c`
   with 40 s timeout via `backend.run`; exit 3 = no refresh script (silent), other non-zero logs;
   then fetches `info.path` again via `backend.fetch` into a temp file, and if HTML differs from
   `m.text`, calls `store.update(conv) { it.withPageText(info.id, html) }` (`Surfaces.kt:30-51`;
   `Pages.kt:105-111`). Triggered by `TurnScreen` when the chat's app is a `PAGE` and the chat
   isn't running: `LaunchedEffect(conv.id, appMsg?.data, running)` → `refreshed++` on success,
   which changes `version` and reloads in place (`TurnScreen.kt:195-205, 527-529`). The system
   brief tells the agent about this: "If it should stay current, give its folder an executable
   `refresh`: when the owner opens the app again later, Droid runs it there (no turn of yours) and
   reloads the app" (`assets/setup/system.md:16`).
3. **Owner interaction round-trip** — page calls `droid.send(text, data)` / `droid.run(command)` /
   `droid.open(url)` / `droid.screen()` / `droid.dash(...)` / `droid.close()`; the native side
   calls `PageActions` (`ChatPageActions`, `Surfaces.kt:106-137`):
   - `send` → `pageSend` (`Surfaces.kt:73-91`): if page not live → `startTask` as a normal
     message with `data` (default `"{}"`); if live and `awaited` → either `Notify.answer` (when
     `PageInfo.note` non-empty, adding `button:"page"`) or `runner.answerPage(conv, page.id,
     text, data)` (writes reply file, sets `reply`); if no waiting command answered →
     `startTask` (message to agent) with `data`; finally marks page `answered(page.id, if handled
     as command ... else "")`, except live chat app sends continue live (`Surfaces.kt:78-91`).
     Also cancels the page's notification (`pageNote(pageId)`).
   - `run` → `app.backend.run(command)` (in Linux, no agent turn; output returned) (`Surfaces.kt:124`;
     `PageView.kt:335-339`).
   - `dash` → `app.runner.dash(conv, feel, words)` if live; `screen` → `onScreen()` main thread;
     `open` → `openLink`; `close` → `onClose`; `did` → `runner.pageDid` so the agent hears with
     its next message what the tap did at once (`Surfaces.kt:126-130`; `Runner.kt:379-392`).
   - `ChatPageActions.fetch(path)`: copies from Linux to `Shown.dir(ctx, conv)/linux-<hash6>-<name>`
     via `backend.fetch` (`Surfaces.kt:131-135`).
4. **Chat's app live across turns** — `TurnScreen` picks `currentApp()`; an app from a previous
   turn (`appBefore`) stays on screen (with tapped button "going" overlay while the agent works:
   `Going`, `TurnScreen.kt:311-324`) unless a later answer in words or failure drops it; the
   agent gets `OnScreen` note with the user's next message (`TurnScreen.kt:185-193, 284-298`).
   A short words answer can leave the app accessible via a "Back to it" chip (`TurnScreen.kt:176-183,
   221-225, 264-265`).
5. **Still capture and reply updates** — after `onLoaded` or owner `onLifted`, 900 ms debounce
   calls `PageWebView.keepStill(file)` if the page is fully visible, scrolled to top, attached,
   and window visible (`FillPage` DisposableEffect `TurnScreen.kt`/`PageView.kt:580-596`;
   `PageView.kt:619-650`). `PixelCopy.request(window, rect, bmp, {…})` saves 720 px-wide JPEG via
   `Stills.save` on a daemon thread; failure logs, never crashes (`PageView.kt:624-650`;
   `ScreenWindow.kt:79-90`). `answered` updates the store → `CloseWhenAnswered` closes
   full-screen/floating surfaces and the UI dims.
6. **"Done" state** — after a send or when `live` becomes false, `PageWebView.markDone()` toggles
   `html.droid-done` via `evaluateJavascript` (`PageView.kt:301-307`); CSS disables pointer events
   for controls and dims them (`droid.css:147-150`). When a page becomes live again (e.g. shown
   again), `sent` is reset and classes re-marked (`PageView.kt:203-209`).
7. **Theme switch** reloads the view because cache key includes dark/light (`PageView.kt:518`;
   `TurnScreen.kt:529`).

### 2.7 Android-only dependencies and Windows analogues (pages)

| Reference dependency (file:lines) | Android-only surface | Windows analogue (suggested) |
|---|---|---|
| `PageWebView` extends `android.webkit.WebView` (`PageView.kt:184-251`) | Android WebView (Chromium) with `loadUrl("https://<origin>/")` | WebView2 (`CoreWebView2`) in the desktop window; navigate to a synthetic HTTPS URL filtered by `AddWebResourceRequestedFilter` + `WebResourceRequested` to serve document/assets/files with headers, or `SetVirtualHostNameToFolderMapping` only for static folders (request interception needed for dynamic doc/lookup/CSP) |
| `shouldInterceptRequest` + `WebResourceResponse` (`PageView.kt:344-359, 409-411`) | Android WebView request interception API | `CoreWebView2.WebResourceRequested` (response object: `StatusCode`, `Headers` incl. CSP, stream) |
| `WebViewCompat.addWebMessageListener(..., "DroidNative", setOf("https://*.droid.page"))` (`PageView.kt:247-250`) | `androidx.webkit` `WebViewFeature.WEB_MESSAGE_LISTENER`; isolates main-frame/origin | `CoreWebView2.WebMessageReceived` + `postWebMessageAsJson` (check `Source` URI host == origin and top-level frame; consider `AddScriptToExecuteOnDocumentCreated` to define `window.DroidNative` shim over `chrome.webview.postMessage`) — origin/main-frame checks must be reproduced |
| `WebViewFeature` capability gating (`PageView.kt:247, 314`) | Some WebViews lack message listener → calls error `Not in Droid` | WebView2 has the needed API; keep graceful failure path |
| `evaluateJavascript` (`PageView.kt:215, 306, 386, 268`; `LookPage.kt:107`) | Android async JS eval | `CoreWebView2.ExecuteScriptAsync` |
| `WebView.onPermissionRequest` (`PageView.kt:398-405`) | camera/mic grants inside WebView | `CoreWebView2.PermissionRequested` (Camera/Microphone), check `Uri` host, liveness + tap grace |
| `WebViewClient.onRenderProcessGone` (`PageView.kt:389-395`) | renderer crash API | `CoreWebView2.ProcessFailed` (recreate WebView on crash) |
| `dispatchTouchEvent`/`InputConnectionWrapper` tap detection (`PageView.kt:280-299`) | MotionEvent / editor commits | Update `lastInputAt` only from owner input evidence the untrusted page cannot forge: pointer/keyboard events observed by the host WinUI/WPF parent control or host-level WebView2 accelerator/input hooks — **never** page-generated JavaScript events or `WebMessageReceived` pings (agent-authored page code could emit those without an owner tap). Preserve the 15 s tap-grace, exact-origin, and liveness checks for page actions |
| `PixelCopy.request` still capture (`PageView.kt:619-650`) | copies window pixels | `CoreWebView2.CapturePreviewAsync` (bitmap) saved as JPEG; or render via `PrintToPdf`/WIC |
| Product font `/product/fonts/GoogleSansFlex-Regular.ttf` (`PageView.kt:408`) | Android system product font | Do not bundle the device-specific Google Sans Flex font. Use Segoe UI/system fallback or another permitted, redistributable font for the app and pages, and serve the selected font to pages at `/_droid/font.ttf` with its license/attribution (`DROID_DESIGN_SYSTEM.md` §3; `LICENSING_REPORT.md` Google Sans Flex exclusion) |
| `Intent`/`Uri`/`PackageManager` link opening (`PageView.kt:666-711`) | Android intents (`intent:` URIs, tel:, geo:, mailto:) and "not Droid itself" | Windows URL handlers: `mailto:`/`tel:` via `ShellExecute`, `https:` via default browser; `intent:` has no Windows meaning (drop or map to app-provided schemes); block self-launch of Droid's own internal deep links |
| `PageActivity` (`PageActivity.kt:52-165`, manifest `:94-100`) | separate Activity with own task | separate top-level window (page title bar, Back, fill, `droid` message composer) |
| `FloatPage` `WindowManager` `TYPE_APPLICATION_OVERLAY` (`FloatPage.kt:52-145`) | overlay permission + `SYSTEM_ALERT_WINDOW` `appops` self-grant (`Surfaces.kt:171-177`) | borderless always-on-top (or normal) small window holding a WebView2; no global overlay permission on Windows; if port needs "float over other apps", a topmost window is the analogue (behavior vs focus/primary screen must be designed) |
| `Presentation` on hidden display (`LookPage.kt:47-122`) | `DisplayManager`, `VirtualDevice` hidden display from `VdHelper`/`vd-start.sh` | no hidden Android display on Windows; options: render the page offscreen (WebView2 in a hidden/minimized window or headless Chromium) at phone-like 370 CSS px width area, capture to image, run `_lint`; or draw on a second monitor if present. The reference's geometry constants (`TOP_DP=192`, `BOTTOM_DP=28`, `TALK_DP=78`) and `_lint` should be kept |
| `Stills` / `ScreenWindow` (`ScreenWindow.kt:79-97`) | app `filesDir/stills/<chat>/<turn>.jpg` | same app data directory layout under `%LOCALAPPDATA%\Droid\...` (choose once); JPEG files named `p<index>.jpg` or `<turnKey>` as reference |
| `AppRefresh` exit code 126 fallback to `sh` (`Surfaces.kt:43`) | Linux shell in Droid's Linux | same command/behavior through the native Windows Rust runner (PowerShell); no Linux bridge; ensure `backend.run`/`fetch` behave identically |
| `Manifest INTERNET` / `usesCleartextTraffic` | not page-specific | WebView2 can load remote images/styles/fetch over HTTPS; CSP header restricts scripts |

### 2.8 Reference tests touching pages

- `app/src/test/java/com/adetkov/droid/PagesTest.kt` (314 lines) covers: home/chat app selection
  (`:14-19`), app naming (`:21-26`), HTML detection (`:28-35`), Markdown/HTML segmentation
  (`:37-75`), `htmlToText`/`pageTitle` (`:77-84`), named paths (`:86-89`), `PageInfo` JSON
  round-trip (`:91-97`), per-page origins (`:99-104`), notification ids (`:106-116`), safe JSON
  in script (`:118-124`), reply JSON (`:126-132`), wait/page state (`:137-148`), Runner
  notification/page waits (`:167-198`, using an in-memory fake `Proc`), liveness rules
  (`:200-234`), notification-page waits (`:225-234`), re-showing pages in later turns (`:236-268`),
  chat-origin stability (`:270-276`), `LookPage.lintProblems` (`:278-285`), app folder/path and
  refresh update (`:287-299`), app persistence across turns (`:301-313`).
- These tests are pure JVM (`Store`, `Conv`, `Runner` with fakes), not Android UI tests; none
  were executed in this audit.

---

## 3. Voice — STT, Smart Turn, TTS, audio pipeline, voice match, assistant

### 3.1 Components, models, setup/downloads

- **Speech engine**: `Speech(dir)` holds sherpa-onnx objects (`Speech.kt:66-73`); `dir` is
  `filesDir/models` (`DroidApp.kt:70`). Speech-to-text enum `SpeechToText` (`Speech.kt:28-56`):
  | enum | archive (sherpa-onnx release) | MB | Android languages |
  |---|---|---|---|
  | `PARAKEET_EN` | `sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-non-streaming` | 500 | `en` and default fallback |
  | `PARAKEET_V3` | `sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8` | 490 | `es fr de pt it ru uk pl nl` |
  | `SENSE_VOICE` | `sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17` | 160 | `zh ja ko` |
  | `QWEN3` | `sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25` | 880 | `hi in id` |
  Selected by `Language.current()` (`SpeechToText.of/wanted`, `Speech.kt:50-55`);
  per-model files (`files`) at `Speech.kt:44-48`.
- **VAD**: `silero_vad_v6.2.onnx` (2 MB) from Silero GitHub at tag v6.2, SHA-256 pinned
  (`Speech.kt:248-257`); legacy `silero_vad.onnx` (v4) still accepted (`Speech.kt:82, 117-125,
  258-259`). `VAD_WINDOW = 512` samples = 32 ms at 16 kHz (`Speech.kt:247`); `Detector` prepends
  the previous 64 samples for v5+ (`Speech.kt:256-257, 271-286`).
- **Smart Turn**: `smart-turn-v3.2-cpu.onnx` (9 MB), Pipecat, pinned to a Hugging Face revision,
  SHA-256 pinned (`Speech.kt:243-246`). Loaded via `Turn` JNI (`Turn.kt:19-36`) which loads
  `libonnxruntime` and `libturn` (`Turn.kt:27-35`);
  `src/main/cpp/turn.c` resolves onnxruntime at runtime with `dlopen("libonnxruntime.so")` +
  `dlsym("OrtGetApiBase")`, creates a session with thread/sequential settings, runs
  input `input_features` `[1,80,frames]` → output `logits` (`turn.c:25-85`);
  `Android.mk` builds module `turn` from `turn.c` with `-ldl` (`cpp/Android.mk:1-8`).
  Feature extraction: Whisper log-mel (80 × 800, 8 s window, 400-sample FFT, hop 160, Hann,
  Slaney mel, normalized `(max(x, top-8)+4)/4`) computed in Kotlin (`Turn.kt:87-171`); test
  compares to `transformers` WhisperFeatureExtractor fixture within 2e-3 (`TurnTest.kt:11-38`).
- **TTS**: Pocket TTS `sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2` (100 MB download,
  `POCKET_MB = 100`) with voice `voice.wav` renamed from `test_wavs/bria.wav`; files listed in
  `Speech.kt:264-267`; loaded as `OfflineTts` with `OfflineTtsPocketModelConfig` (`Speech.kt:215-226`).
  Speech says English only, so only English-language phones download it (`Speech.kt:83-84, 96`;
  `Setup.kt:594-598`); other languages use the phone's own `TextToSpeech` (`Speaker.kt:20-23, 50`).
- **Voice match model**: `nemo_en_titanet_small.onnx` (38 MB) via sherpa-onnx
  `SpeakerEmbeddingExtractor`, SHA-256 pinned (`VoiceMatch.kt:127-132, 140-143`; URL
  `$SHERPA/speaker-recongition-models/...` with the release tag's spelling `recongition`,
  `Setup.kt:607-622`).
- **Setup**: `Setup.downloadVoice()` (`Setup.kt:524-525`) → `fetchVoice()` downloads into
  `models.new` (VAD, STT, Turn, and Pocket TTS if English — 4 parts or 3) with progress parts,
  releases speech, swaps directory by rename, deletes temp on failure (`Setup.kt:590-605`);
  `Speech.downloadMb()` = `VAD_MB + STT.mb + TURN_MB + (100 if English)` = 611 MB English / 511 MB
  default other (`Speech.kt:238-242, 93-97`). `updateSpeechToText()` fetches missing Turn, VAD,
  Pocket (if English), then if `missingMb() > 0` redownloads STT to `parakeet.new`, releases and
  swaps (`Setup.kt:527-550`). `FetchSpeechToText` writes `parakeet/model.txt` marker with the
  archive name and deletes `test_wavs` (`Setup.kt:552-558`). First-run finish can trigger
  assistant role and voice download (`Setup.kt:510-522`; `SetupScreen.kt:311-315`). `Setup.check`
  reports `voice = app.speech.installed`, `voiceMissing` (`Setup.kt:822-828`); `SetupScreen` step 4
  offers Update/Redownload/Download (`SetupScreen.kt:154-161`) and step 5 sets Assistant
  (`SetupScreen.kt:164-165`). `VoiceMatch` download is in `VoiceMatchScreen` via
  `app.setup.downloadVoiceMatch()` (`VoiceMatchScreen.kt:155-165`; `Setup.kt:607-622`).
- **Shipping dependency**: `app/build.gradle.kts:75-96, 106` downloads sherpa-onnx 2.0.2 AAR
  (SHA-256 checked) from GitHub releases; `commons-compress` unpacks tar.bz2 (`:107`). The AAR is
  Android-only (JNI `.so` libraries in `jniLibs` of the AAR); there is no desktop build in the
  reference.
- **Model lifetime**: `Speech` keeps `asrLock`, `turnLock`, `ttsLock`; models load on first use
  and are released after 3 minutes unused (`IDLE_MS = 3*60_000`, `Speech.kt:104-113, 261-262`)
  via scheduled executor; `release(wait)` frees all (called by Setup swaps and `VoiceMatch`/
  `Speaker` lifecycle). `warmUp()` loads recognizer + turn; `warmUpVoice()` loads synthesizer
  (`Speech.kt:127-138`).

### 3.2 Speech-to-text pipeline (`Voice`)

`Voice` (`Voice.kt:35-43`): `listening` (state), `level` (0..1 smoothed loudness, for the
animation), `start(mic, onPartial, onFinal, onNothing, onError, onPause)` (`Voice.kt:60-68`),
`finish()` stops and sends what was heard so far (`Voice.kt:70-71`), `cancel()` drops utterance
with no callback (`Voice.kt:73-78`). `rememberVoice()` creates a `Voice` + `Speaker` per screen,
cancels voice on `ON_STOP` (Android silences mic in background) and on dispose cancels voice +
shuts speaker (`Voice.kt:242-264`). `rememberWithMic` requests `RECORD_AUDIO` then runs the action
(`Voice.kt:266-288`).

`Session.run()` (`Voice.kt:119-215`):

1. Loads VAD first (so a bad model fails before opening mic) → error `settings_voice_not_ready`
   (`Voice.kt:120-122`); opens `source ?: AudioMic.open(audio)` → error `settings_voice_mic_busy`;
   `asr.execute { speech.warmUp() }` starts loading recognizer/turn while recording; records
   `english = speech.english` (`Voice.kt:123-125`).
2. 16 kHz mono `FloatArray` frames of `Speech.VAD_WINDOW = 512` samples (32 ms); reads until
   `cancelled || finishing` or short read (`Voice.kt:127-140`). For each frame: append to
   `Samples`; RMS → `level` smoothing (`level += (loud - level)*.5`, main thread); VAD
   `vad.speech(frame) > SPEECH_PROB (0.5)` counts speech frames and tracks `firstSpeech` /
   `lastSpeech` (`Voice.kt:141-148, 219`).
3. End conditions:
   - give up if fewer than `MIN_SPEECH_FRAMES = 8` (~0.25 s) after `NO_SPEECH_TIMEOUT` (7 s)
     (`Voice.kt:153, 221, 231`);
   - `enough` silence after last speech = `ending` judgment or `END_SILENCE = 1.2 s`
     (`Voice.kt:154-155, 228`);
   - `MAX_LENGTH = 120 s` cap (`Voice.kt:156, 232`);
   - `PAUSE = 250 ms` triggers `onPause` once and a Smart Turn judgment on that pause and a fresh
     transcript (`Voice.kt:151-152, 164-170, 230`);
   - if user taps stop (`finish()`), loop exits and final path runs.
4. Live transcription: at each pause or periodically (~1 s; periodic stutter guard
   `audio.size - lastPartial >= max(MIC_RATE, took*2*MIC_RATE/1000)`), if heard, under 30 s
   (`PARTIALS_UP_TO = MIC_RATE*30`) and no decode in flight and latest speech not yet queued:
   clip = `audio.slice(firstSpeech - LEAD, lastSpeech + SETTLE)` where `LEAD = 0.3 s`,
   `SETTLE = 0.5 s`; runs `speech.transcribe(clip)` on the single `asr` executor, updates `took`,
   stores `partial = spoke to text` and calls `onPartial` if non-empty (`Voice.kt:157-186,
   233-236`). Only the latest audio is transcribed; one pass at a time.
5. Smart Turn: at pause, on `speech.turner` executor, `speech.finished(heardSoFar)` with
   `audio.slice(firstSpeech - LEAD, audio.size)`; result checked when done and if a transcript
   covers the same `spoke` (or no partials needed/not English); `ending = spoke to judge(p, text, asked)`
   (`Voice.kt:165-170, 187-193`).
6. `judge(p, text, asked)` (`Voice.kt:98-112`): `p == null` (no Smart Turn) → `END_SILENCE`.
   `sounds = p > 0.5`; `reads = text?.let(readsFinished)`; `sure = p > 0.95 && text != null &&
   readsFinished(text, stop = false)`. Returns:
   - `trailsOff(text)` → `LONG_SILENCE` (2.5 s);
   - `sounds && (reads == true || sure)` → `DONE_SILENCE` (0.9 s);
   - `!sounds && reads != true` → `LONG_SILENCE` (2.5 s);
   - else → `END_SILENCE` (1.2 s).
   Logs `pause: sounds finished …, reads finished …: ends after … ms`. `MIC_RATE = 16000`
   (`Speech.kt:26`). Constants at `Voice.kt:219-238`: `SPEECH_PROB .5`, `SURE .95`,
   `MIN_SPEECH_FRAMES 8`, `DONE_SILENCE 0.9 s`, `END_SILENCE 1.2 s`, `LONG_SILENCE 2.5 s`,
   `PAUSE .25 s`, `NO_SPEECH_TIMEOUT 7 s`, `MAX_LENGTH 120 s`, `PARTIALS_UP_TO 30 s`,
   `LEAD .3 s`, `TAIL .3 s`, `SETTLE .5 s`, `PADDING = LEAD + TAIL` (used to compute speech
   duration excluding padding).
7. Text rules (`Turn.kt`): `readsFinished(text, stop=true)` — false if ends with `...`/`…`; if
   `stop`, must end with `.?!`; last word (regex `[\w'%$]+`) not in `TRAILING` (~100 words:
   conjunctions, articles, possessives, prepositions, auxiliaries, fillers, etc. `Turn.kt:52-59`);
   `?` always passes (`Turn.kt:43-50`). `trailsOff(text)` — true if ends `...`/`…`/`:`, false for
   `?`; true if last word in `UNFINISHED` (fillers + conjunctions + articles + possessives +
   some prepositions, narrower set `Turn.kt:82-85`; `:61-72`). `fillerOnly(text)` — all words in
   `um, uh, er, erm, ah, eh, hmm, hm, mm, uhm` (`Turn.kt:74-80`). Non-English (`english ==
   false`): `reads`/`sure` not used, so Smart Turn decides alone between 1.2 s and 2.5 s
   (`Voice.kt:98-112, 192`); tests `TurnTest.kt:40-78`.
8. Final path (`Voice.kt:202-214`): if fewer than `MIN_SPEECH_FRAMES` speech frames → `onNothing`;
   `clip = audio.slice(firstSpeech - LEAD, lastSpeech + TAIL)`; on `asr` executor: if a partial
   covers `lastSpeech`, use it as final, else transcribe
   `audio.slice(firstSpeech - LEAD, lastSpeech + SETTLE)`; failure → `onError(settings_voice_cant_transcribe)`;
   empty or English `fillerOnly` → `onNothing`; else `onFinal(text, clip)` (`clip` includes
   `LEAD+TAIL` padding used by voice match's `enoughSpeech`).
9. Errors in loop → `onError(settings_voice_failed)`; finally closes mic and releases VAD
   (`Voice.kt:195-201`). `close {}` runs on main only if this session is still current, sets
   `session = null`, `end()` sets `listening = false; level = 0f` (`Voice.kt:80, 114-117`).

**Audio capture** (`AudioMic`, `Voice.kt:329-386`):

- `AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 16000, CHANNEL_IN_MONO,
  ENCODING_PCM_FLOAT, bufferSize)` where buffer = `max(minBufferSize, 16000*4)`; checks
  `STATE_INITIALIZED`, `startRecording()`, `RECORDSTATE_RECORDING`; failures release and return
  null (`Voice.kt:365-383`).
- Bluetooth: on API ≥ 31 (`minSdk` is 31), picks the first
  `audio.availableCommunicationDevices` of type `TYPE_BLUETOOTH_SCO` or `TYPE_BLE_HEADSET` and
  calls `audio.setCommunicationDevice(it)`; then selects the matching input device by type+address
  (`rec.setPreferredDevice`) and logs routing changes (`Voice.kt:346-350, 357-380`). `close()`
  stops/releases and calls `clearCommunicationDevice()` if a headset was requested
  (`Voice.kt:340-343, 388-389`). Manifest permissions `RECORD_AUDIO`,
  `MODIFY_AUDIO_SETTINGS` (`AndroidManifest.xml:14-16`).
- `WavMic(path)` (debug testing): reads a 16 kHz WAV via `WaveReader.readWave`, replays at
  real-time pace (`Voice.kt:391-405`); `debug` builds use `testWav` from an intent extra
  (`Assistant.kt:137, 155`).

**Where voice is started**:

- Main chat composer: `MainActivity.listen()` (`MainActivity.kt:279-296`): stops speaker, clears
  keyboard focus, keeps prior draft as prefix (`typed = draft.trim()`, `withTyped`), `prewarm`
  the agent while talking, `voice.start(null, onPartial = { draft = withTyped(it) }, onFinal = {
  text, _ -> send(withTyped(text), via = "I said this aloud" [+ ", and your answer is read aloud
  to me" if `speakReplies`]) ... }, onNothing/onError reset draft to typed, dropWarm, toast)`.
  `talk()` gates on `app.speech.installed` (else `needVoice` dialog offering download → Setup,
  `MainActivity.kt:297-298, 447-449`) and microphone permission (`withMic`). `Composer` calls
  `onVoice = { talk() }`, `onFinishListening = voice::finish`, `onCancelListening` cancels and
  restores draft, `typeOnly = !setup.voice` (`MainActivity.kt:591-606`). Back while listening
  cancels and restores draft (`MainActivity.kt:454`). Typing while listening cancels voice
  (`MainActivity.kt:592-604`). `voice.listening` and `voice.level` drive Dash's `Feel.LISTENING`
  and level (`MainActivity.kt:523-524, 539`; `TurnScreen.kt:354-405`).
- Assistant panel: `talk()` auto-called on invocation; if voice not installed → starts typing
  with notice `chat_set_up_voice`; requests mic (after unlock if locked) then `listen()`
  (`Assistant.kt:270-307, 333`). On the lock screen, `deliver(text, audio)` (`Assistant.kt:249-269`)
  checks `VoiceMatch.verify(audio)`; `MATCH` sends, misses ask unlock, `TOO_SHORT` asks unlock,
  `UNAVAILABLE` asks unlock. `via` text is built from typed/spoken, lock screen/over-assistant
  and read-aloud setting (`Assistant.kt:242-245`).
- Voice match enrollment/try uses the same `Voice` and `rememberVoice()` in `VoiceMatchScreen`
  (`VoiceMatchScreen.kt:70, 90-99, 118-136, 171, 182`).

### 3.3 Text-to-speech (`Speaker`)

- `Speaker(ctx, speech)` presents as main-thread-only (`Speaker.kt:20-35`). `speak(key, markdown)`:
  stops any current speech, converts `stripMarkdown(markdown, spoken = true)`, blanks → return;
  sets `speakingKey = key`; if `pocket()` (`Language.english() && speech.speaks`) runs a
  `Job(key, text)` on a single `tts` worker; else `speakWithPhone(key, text)` (`Speaker.kt:37-84`).
- Pocket path (`Job.run`, `Speaker.kt:103-154`): requests transient audio focus with duck
  (`USAGE_ASSISTANT`, `CONTENT_TYPE_SPEECH`, `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK`, `:31-34, 113`);
  for each string from `sentences(text)`: `speech.synthesize(sentence) { samples, rate -> … }`
  streams `FloatArray` PCM to an `AudioTrack` (`ENCODING_PCM_FLOAT`, rate from TTS, mono,
  `MODE_STREAM`, buffer ≈ 30 s, `startThresholdInFrames = rate/5` on API 31+) opened on first
  audio; `write(..., WRITE_BLOCKING)`; returns `!cancelled` to continue (`Speaker.kt:112-127, 145-153`).
  Waits for playback head position ≤ computed duration + 1 s; finally releases track, abandons
  focus, clears `speakingKey` if still this job (`Speaker.kt:128-143`). `cancel()` sets
  `cancelled`, pauses/flushes track (`Speaker.kt:107-110`); `stop()` cancels job and stops phone
  TTS (`Speaker.kt:94-99`). `shutdown()` stops and shuts executors/TTS (`Speaker.kt:101`).
- Phone path (`speakWithPhone`, `Speaker.kt:52-84`): lazily creates `TextToSpeech(ctx)` with
  success callback posting to main, `setAudioAttributes(attrs)`, `UtteranceProgressListener`
  `onDone`/`onError` → `done(id)` (clears `speakingKey`, abandons focus if matching key); splits
  text on newlines, `take(TextToSpeech.getMaxSpeechInputLength())`; sets language if changed;
  requests audio focus; queues parts with `QUEUE_FLUSH` first, `QUEUE_ADD` rest; last part id is
  `key`, earlier ones `"$key#$i"` (`Speaker.kt:60-84`). `prepare()` warms Pocket TTS or creates
  phone TTS (`Speaker.kt:91-92`). `toggle(key, markdown)` speaks or stops (`Speaker.kt:88-89`).
- `sentences(text)` (`Speaker.kt:157-170`): splits at `.!?…` followed by whitespace and capital/
  digit/quote or on newlines; appends a stop if missing (`.!?…:;,` considered); if the first
  sentence is >80 chars, cuts at first `", "` after index 20 into two; merges short (<40 chars)
  following sentences into the previous once there is more than one (`Speaker.kt:161-170`).
- `stripMarkdown(text, spoken = true)` (`Markdown.kt:180-217`): if HTML answer use `htmlToText`
  first; drops code blocks (`Block.Code -> null` when spoken), joins list markers without
  indentation, tables comma-separated, link URLs replaced by the localized `chat_spoken_link`
  ("link"), paragraphs single newlines when spoken (`Markdown.kt:184-217`).
- **When Droid speaks**:
  - `droid say TEXT` → `Runner.droid` `"say"` → `runner.says` flow → `DroidApp` `main.post { say(text) }`
    → `Speaker(this, speech).speak("say", text)` (`Runner.kt:483`; `DroidApp.kt:90, 97-102`;
    `assets/setup/bin/droid:545-549`; `system.md:27`).
  - Reads answers aloud only when Settings "Talk out loud" (`speakReplies`, default false,
    `Prefs.kt:132, 212`; `SettingsScreen.kt:124`; strings `strings_settings.xml:41-42`) and the
    owner speaks (not typed): in `MainActivity.listen` `if (aloud) speakAfter += id`, and
    `runner.results.collect` speaks `spokenAnswer(store.get(id), text)` when the chat's id is in
    `speakAfter` (`MainActivity.kt:229, 287-291, 301-303`). In the assistant, an answer is read
    aloud when the panel showed it, request was not typed, and `speakReplies` is on
    (`Assistant.kt:335-338`). `spokenAnswer(conv, answer)` returns Dash's last `mood.words` if
    non-blank when the answer has HTML (a page is to look at), else the answer text
    (`Items.kt:235-237`).
  - Tapping Dash's words reads them (`onSpeak = { speaker.toggle("dash:…", it) }`,
    `MainActivity.kt:542`; `TurnScreen.kt:404-405`).
  - `send()` stops the speaker (`MainActivity.kt:249`), `listen()` stops it (`:280`).
- `DroidApp.onTrimMemory` schedules `voiceMatch.release()` after 5 minutes when UI hidden
  (`DroidApp.kt:104-119`); `Speech` idle release handles STT/TTS memory separately.

### 3.4 Voice match (`VoiceMatch`, `VoiceMatchScreen`)

- `VoiceMatch(ctx)` (`VoiceMatch.kt:14-154`): model file `filesDir/speaker/nemo_en_titanet_small.onnx`
  (kept apart from `Speech.dir`, which voice redownload replaces); voiceprint file
  `filesDir/voiceprint.txt`; prefs `SharedPreferences("voice_match")`; `enabled` (default false),
  `print` (loaded from file), `misses` (int, persisted) state flows (`VoiceMatch.kt:21-40`).
- `installed` = model file exists; `available` = `enabled && print != null && installed &&
  misses < MAX_MISSES (3)` (`VoiceMatch.kt:38-40, 146`).
- `verify(samples)` (`VoiceMatch.kt:55-71`): requires available + voiceprint; `enoughSpeech`
  = `samples.size - Voice.PADDING >= MIN_SPEECH (1.5 s)`; embeds via
  `SpeakerEmbeddingExtractor` (normalized to unit vector), cosine similarity
  `Voiceprint.similarity`; `ok = s >= THRESHOLD (0.5)`; updates `misses` (match → 0, miss → +1);
  returns `MATCH / NO_MATCH / TOO_SHORT / UNAVAILABLE`; logs score.
- `score(samples)` for Try-it: no misses counted (`VoiceMatch.kt:73-78`).
- Enrollment: `voiceprint(clips)` requires ≥ 2 clips, embeds each, average via
  `Voiceprint.average` (normalize each, sum, normalize), returns voiceprint and minimum
  leave-one-out similarity (`VoiceMatch.kt:80-88, 156-188`). `keep(p)` writes
  `Voiceprint.encode(MODEL, p)` = model name line + comma-separated floats + newline, sets print,
  resets misses, and turns `enabled` on only if it is the first voiceprint (`VoiceMatch.kt:90-97,
  179-187`). `forget()` deletes file, clears print, disables, resets misses (`VoiceMatch.kt:102-108`).
- Reset on unlock: `resetIfUnlocked()` checks `KeyguardManager.isKeyguardLocked` (not just
  "activity resumed"); called from `AssistActivity.onResume`/`unlocked` callbacks and from a
  `DroidApp` `ACTION_USER_PRESENT` receiver (`VoiceMatch.kt:44-50`; `Assistant.kt:164-186`;
  `DroidApp.kt:71-76`).
- `VoiceMatchScreen` (`VoiceMatchScreen.kt:50-251`): intro; if `!setup.voice` → row to Setup;
  if model not installed → download row (`settings_vm_model_detail` 38 MB, button
  `vm_download` → `app.setup.downloadVoiceMatch()`); else modes IDLE/ENROLL/TRY
  (`VoiceMatchScreen.kt:58, 74, 151-201`). Enrollment reads six fixed sentences
  (`SENTENCES` `:50-56`; strings `strings_settings.xml:205-212`) through the same `Voice`;
  rejects clip with speech `< 7/5 s` (`MIN_ENROLL_SPEECH`, `:56, 118-122`); after six,
  `voiceprint` is computed on `Dispatchers.Default`, kept, result note reports success or
  odd-recording warning if leave-one-out similarity < threshold (`:101-117`; strings
  `strings_settings.xml:196-203`). Try mode records one utterance and scores it (`:125-136,
  174-184`). Idle with existing print: switch `Voice on the lock screen` (`match::setEnabled`),
  Try, Enroll again, Delete (`vm_forget` with confirm → `match.forget()`) (`:138-141, 185-200`;
  strings `strings_settings.xml:140-204`). `LaunchedEffect(setup.voiceMatch) { match.warmUp() }`
  (`:85`). Shows paused note when `misses >= 3` (`:203-206`).
- **Purpose and Android-only nature**: skipping the Android lock screen's fingerprint/PIN for a
  spoken request (strings `settings_voice_match_*`, `strings_settings.xml:49-53`). The settings
  screen itself is portable (just a UI over a model + voiceprint), but the actual gate is consumed
  only by `AssistActivity.deliver` when `locked` (`Assistant.kt:249-269`). There is no Windows
  lock-screen equivalent in this design; on Windows the model/voiceprint could remain a
  settings-only "try it" feature or be repurposed to a hotkey app lock, but that is a product
  decision not present in the reference (see §7).

### 3.5 Android assistant integration

- Manifest: `AssistService` (`VoiceInteractionService`, BIND_VOICE_INTERACTION, meta-data
  `@xml/assist_service`, intent-filter `android.service.voice.VoiceInteractionService`;
  `AndroidManifest.xml:102-112`), `AssistSessionService` (`VoiceInteractionSessionService`,
  `:113-116`), `AssistRecognizer` (`android.speech.RecognitionService`, not exported, declines
  with `ERROR_RECOGNIZER_BUSY`, `:117-119`, `AssistService.kt:118-128`), `AssistActivity`
  (`ACTION_ASSIST`, exported, `singleTask`, own task affinity "", `excludeFromRecents`,
  theme `@style/Assist`, `:79-92`). `res/xml/assist_service.xml`:
  `sessionService`, `recognitionService`, `supportsAssist=true`, `usesAssistData=true`,
  `usesAssistScreenshots=true`, deliberately no `usesAssistStructureScreenContent`
  (`assist_service.xml:8-15`).
- `AssistService.kt` (`:20-128`): `AssistSession` (no window) opens `AssistActivity` via
  `startAssistantActivity`; when invoked over another app with `SHOW_WITH_SCREENSHOT` and Droid
  not resumed and not over home, requests the screenshot Android sends (`onHandleScreenshot`),
  stores it as an attachment via `saveScreenshot`, publishes on `DroidApp.assistShot`, hides
  (`AssistService.kt:44-115`; `DroidApp.kt:38-41`). `overHome`/`appOver` parse
  `KEY_FOREGROUND_ACTIVITIES` parcelables (API 33+ typed getter) (`:67-92`).
- `AssistActivity` (`Assistant.kt:99-189`): `setShowWhenLocked(true)`, `setTurnScreenOn(true)`;
  `onNewIntent` resets request state and bumps `invocation`; `onResume` sets
  `DroidApp.resumed`, resets voice match; `onPause` clears resumed; `onStop` marks stopped; if
  returns after lock with a shown chat, finishes. `unlocked(then, cancelled)` uses
  `KeyguardManager.requestDismissKeyguard` if locked (`Assistant.kt:132-189`).
- `Panel` (`Assistant.kt:207-466`): sends request through `ownerSend(app, convId, text, files,
  via)` with optional screenshot/photo; on lock screen confirms voice match; opens waiting page
  and HTML answers in `InlinePage`; keyboard/TalkBar/ListenBar modes; typed request waits for
  unlock; typed answer not read aloud; on lock screen microphone/camera permissions are requested
  after unlock (`:286-290, 316`). `Close`/Back cancels voice, stops speaker, drops warm process
  (`:227, 340`).
- Setup grants the role without a prompt: `Setup.makeAssistant()` → `setAssistant()` runs
  `cmd role add-role-holder android.app.role.ASSISTANT <pkg>` (with a remove first if role held
  but service inactive), then sets `assist_screenshot_enabled` and `assist_structure_enabled`
  to 1 via `settings put secure`, polls `VoiceInteractionService.isActiveService`
  (`Setup.kt:624-655`; keys at `:40-42`). Only offered when `s.connected` (`SetupScreen.kt:164-165`);
  `SetupState.assistant = roleHeld() && serviceActive()` (`Setup.kt:822-828`).
- **Windows analogue**: no VoiceInteractionService/assistant role; a global hotkey + always-on-top
  assistant panel window with the same panel state machine; screenshot of the app under it is
  not available without Windows-specific capture APIs — out of scope/undecided; typed/spoken request
  flow and `via` notes can be preserved.

### 3.6 Android-only voice dependencies → Windows analogues

| Reference (file:lines) | Android-only dependency | Windows analogue (suggested) |
|---|---|---|
| `AudioRecord` `VOICE_RECOGNITION`, `ENCODING_PCM_FLOAT`, 16 kHz mono (`Voice.kt:329-386`) | Android audio capture | WASAPI capture (WASM/COM via `IAudioClient`) or `waveIn`; choose a speech-friendly capture device; deliver 16 kHz mono float frames of 512 samples (resample from device rate). Keep `Mic` interface (`Voice.kt:322-327`) so `WavMic` and tests still work |
| `AudioManager.availableCommunicationDevices` / `setCommunicationDevice` / `clearCommunicationDevice` (`Voice.kt:346-384, 388-389`) | Bluetooth SCO/BLE headset mic routing | Windows HFP/Bluetooth audio endpoints appear as normal capture devices; select default communications capture device or enumerate via MMDevice API (scope not verified here) |
| `AudioTrack` streaming PCM float + `AudioAttributes` (`Speaker.kt:145-153`) | Android audio output | WASAPI render (shared/exclusive) at TTS sample rate, mono float → device mix format; buffer similarly |
| `AudioFocusRequest` ducking (`Speaker.kt:31-34, 80, 113, 140`) | Android audio focus | Windows has no exact ducking API; optionally WASAPI session volume/duck or "pause when other audio active" behavior (design decision) |
| `android.speech.tts.TextToSpeech` fallback (`Speaker.kt:52-84`) | Android TTS engine (used when not English or Pocket not set up) | Windows SAPI (`System.Speech.Synthesis.SpeechSynthesizer`) or WinRT `Windows.Media.SpeechSynthesis`; map voice/language; utterance boundaries for `speakingKey` |
| sherpa-onnx Android AAR (`app/build.gradle.kts:75-96, 106`) | `libsherpa-onnx-jni.so` from AAR | build/obtain sherpa-onnx native Windows libraries (same version 2.0.2) exposing VAD/OfflineRecognizer/OfflineTts/SpeakerEmbeddingExtractor; no reference code for this |
| `Turn` JNI (`Turn.kt:19-36`; `cpp/turn.c`; `Android.mk`) | `libturn.so`, `dlopen("libonnxruntime.so")` (POSIX `dlfcn.h`) | port `turn.c` to Windows (`LoadLibraryW`/`GetProcAddress`, JNI or P/Invoke), linked against onnxruntime Windows DLL or built with onnxruntime; keep exact tensor names/shapes `input_features` [1,80,frames] → `logits` and feature extraction in Kotlin |
| `SpeechToText` language selection (`Speech.kt:33-56`) | uses `Language.current()` from Android per-app locale | map the port's language setting to the same model table; same model archives are platform-neutral ONNX/tarballs |
| `RECORD_AUDIO` runtime permission (`Voice.kt:266-288`; manifest `:14`) | Android runtime permission | Windows microphone privacy setting; prompt/failure path |
| `KeyguardManager` / foreground-activity flags / `VoiceInteractionService` (`Assistant.kt:164-189`; `AssistService.kt`) | Android lock screen, role, assistant session | no direct equivalent; global hotkey + panel window; lock-screen voice bypass has no Windows equivalent |
| `setShowWhenLocked`, `setTurnScreenOn`, `ACTION_ASSIST`, `BIND_VOICE_INTERACTION` (`Assistant.kt:135-136`; manifest `:102-119`) | lock-screen/assistant APIs | drop or map to Windows app activation |
| `rememberHaptic`, `Toast`, Compose insets (`DocScreen.kt`, `MainActivity.kt`, `Assistant.kt`) | Android UI conventions | Windows UI feedback (status/inline message, window insets) |

### 3.7 Voice tests in the reference

- `SpeechToTextTest.kt:7-16` — language → model mapping.
- `VoiceTest.kt:8-35` — `Samples.slice` silence padding, `Detector` v5 context prepend (64) vs
  v4 none, voice-match `enoughSpeech` excludes padding.
- `TurnTest.kt:11-79` — log-mel features match Whisper fixture; `readsFinished`, `trailsOff`,
  `fillerOnly`.
- `VoiceprintTest.kt:9-36` — normalize, average directions not lengths, cosine similarity,
  encode/decode model name guard.
- None of these were executed in this audit.

---

## 4. Notifications and scheduled wake-ups

### 4.1 Inventory — channels and IDs

| Producer | Channels (id → title string, importance) | Ids | Evidence |
|---|---|---|---|
| Agent-shaped notifications (`droid notify`) | `agent` → `settings_channel_from_droid` ("From Droid"), `IMPORTANCE_DEFAULT`; `agent-quiet` → `settings_channel_from_droid_quiet`, `IMPORTANCE_LOW`; `agent-urgent` → `settings_channel_from_droid_urgent`, `IMPORTANCE_HIGH`; deletes legacy `"pages"` channel on first use | `nid(conv,id)` = `0x40000000 or ("$conv/$id".hashCode() and 0x3fffffff)`; special `id == CHAT ("chat")` → `(conv.hashCode() and 0x3fffffff) + 1` | `Notify.kt:49-66, 119-129`; runtime-reported ids in `PagesTest.kt:106-116`; strings `strings_settings.xml:241-260` |
| Run notifications (`AgentService`) | `running` → `settings_channel_running` ("Running chats"), `IMPORTANCE_LOW`; `done` → `settings_channel_done` ("Finished chats"), `IMPORTANCE_DEFAULT` | ongoing `nid(id)`; done/answer `nid(id) + 1` (`nid(id) = id.hashCode() and 0x3fffffff`) | `AgentService.kt:68, 97-98, 137-138, 164, 184` |
| Pairing (out of main scope, Android-only) | `CHANNEL` → `setup_pair_channel_name` ("Pairing"), `IMPORTANCE_HIGH` | `ID + 1` etc. | `PairingService.kt:69, 200, 214` |
| Page fallback notification | same `agent`/`agent-quiet`/`agent-urgent` channels via `Notify.post` | `id = "page-<pageId>"` (via `pageNote`), with `nid` | `Surfaces.kt:53-54, 155-168` |
| Later-posted notifications | same as agent-shaped | `--id` from spec | `Notify.kt:93-94`; `Later.kt:173` |

Extras: `droid.conv` (chat id) and `droid.progress` (boolean) are attached to agent notifications
for cleanup (`Notify.kt:61, 97, 161, 105-117`). `notificationAction(icon, title, pi, authRequired,
remoteInput)` sets `setAuthenticationRequired(authRequired)` on API ≥ 31 (minSdk 31)
(`Notify.kt:26-35`).

Manifest permissions: `POST_NOTIFICATIONS` (`AndroidManifest.xml:26`), `FOREGROUND_SERVICE`,
`FOREGROUND_SERVICE_SPECIAL_USE` (`:27-28`), `SYSTEM_ALERT_WINDOW` (`:19`),
`SCHEDULE_EXACT_ALARM` (`:21`), `RECEIVE_BOOT_COMPLETED` (`:13`). Runtime request for
`POST_NOTIFICATIONS` on API ≥ 33 at first app start (`MainActivity.kt:299-300, 358-363`).

### 4.2 Agent command `droid notify` (`assets/setup/bin/droid:16-38, 289-378`)

- `droid notify --cancel ID` emits `{op:"notify", id, cancel:true}`; id must match
  `[A-Za-z0-9_-]{1,62}` (`NOTE_ID`, `bin/droid:145, 289-296`).
- `droid notify TITLE [TEXT] [options]`: parsed options (`bin/droid:302-359`):
  `--id ID`; `--button LABEL ACTION` (up to 3 total including reply; >3 dies); `--tap ACTION`;
  `--reply HINT`; `--image FILE` (must exist; `realpath`); `--progress N/MAX | busy` (must match
  or die); `--feel FEELING` (must be in `FEELINGS` list, `:62-88`); `--at WHEN` (parsed via
  `time_ahead` → epoch ms, `:337-341, 494-504`); `--timeout SECS` (default 540, `:300, 342-343`);
  `--ongoing`, `--private`, `--wait`; `--quiet`/`--urgent` → `level`; unknown `--` dies.
  First non-option word = `title`; remaining joined = `text`, cut to 2000 bytes UTF-8 by `cut()`
  (`:354-356, 381-383`). `--wait` and `--at` are mutually exclusive (`:361-362`). Default id
  8 hex chars; validated `NOTE_ID` (`:363-365`). If `wait`, removes old reply
  `$REPLIES/n-<id>.json` (`:366-371`), emits spec, then `wait("n-<id>", timeout)`; if `at`
  prints "It will show …"; else `Notified (<id>).` (`:372-378`).
- `action(what)` validation (`bin/droid:274-286`): `ACTIONS = ("run:", "open:", "page:", "chat:",
  "screen:", "dismiss:")`; for `page:` the path is made absolute and must be an existing file
  (`page:/abs/path`); `run:`/`open:` require non-empty rest; other strings pass (including
  arbitrary message text). `--button` and `--tap` use it.
- The CLI docstring (`bin/droid:16-38`) documents every option and action semantics, including
  `--wait` output: `{"button", "text"}` for button/tap/reply/`"dismissed"`, or page answers for a
  `page:` button.

### 4.3 Ingest and preparation (`Runner.droid`, `Notify.prepare`)

- `Runner.droid` `"notify"` (`Runner.kt:484-495`): `id = o.optString("id")`; if `id == "chat"`
  add chat to `ownNote` (agent took over/silenced the answer notification); if `wait` add
  `"$chat/$id"` to `noteWaits`, else if `cancel` remove it; if non-empty `title`, not cancel, not
  a progress update, and not `at` → append a chat `STEP` `chat_step_notified` with title (80
  chars); emit `notes.tryEmit(id to o)`. `Runner.droid` receives `o` including `cancel` and
  `at` flags as emitted.
- `DroidApp` listener calls `Notify.prepare(this, conv, spec)` on the IO dispatcher
  (`DroidApp.kt:89`).
- `Notify.prepare` (`Notify.kt:72-95`):
  - validates id with `PAGE_ID` (≤ 64 chars) else returns;
  - `cancel` → `cancel(ctx, conv, id)` and `Later.dropNote(ctx, conv, id)`; return;
  - if spec has `at` and no `feel`, sets `feel = "idle"` (Dash at rest for later notifications);
  - creates `files/notes/<conv>/`; copies `image` path from Linux via `backend.fetch` to
    `files/notes/<conv>/<id>-<hash(path)>` and stores `imageFile` on the spec (`hash` = first 4
    bytes of SHA-1 as 8 hex chars, `Notify.kt:286`);
  - rewrites each button's `do` and `tap` through `page(what)`: for `page:PATH`, `pid =
    "n-<id>-<hash(path)>"`, fetches PATH to `files/notes/<conv>/<pid>.html`; returns
    `"page:$pid"` on success else `"chat:"` (`Notify.kt:85-92`);
  - if `at > now + 1000`, `Later.schedule(ctx, Wake(conv, at, o.optString("title"), note = o.toString()))`:
    the whole spec JSON is carried as the `note` string in `later.json`; otherwise `post(ctx, conv, o)`
    (`Notify.kt:93-94`). Note the copied `page` HTML and image remain in `files/notes/<conv>/`
    until posting or chat deletion (`Notify.post:150-157`; `Notify.forget:112-117`).

### 4.4 Posting (`Notify.post`, `Notify.kt:131-195`)

- Reads chat from store; if absent returns (chat deleted). Gets `NotificationManager`; creates
  channels once per process (`channels`, `:119-129`). If `!nm.areNotificationsEnabled()`, tells
  the agent with its next message: `Your notification “<title>” wasn't shown: Droid's
  notifications are off in Android's settings.` (`:138-140`).
- Channel picked by `level`: `quiet` → `CH_QUIET`, `urgent` → `CH_URGENT`, else `CH` (`:141`).
  `feel` from spec or last mood; default `IDLE` (`:142`). `title` from spec or `appName(conv)`.
  `ongoing` boolean; `posted = System.currentTimeMillis()` (`:143-147`).
- `page(what)` in `post`: for `page:<pid>`, reads (then deletes) `files/notes/<conv>/<pid>.html`;
  if present inserts a `PAGE` message in the chat: `app.runner.putPage(conv, PageInfo(pid,
  where = "full", title = pageTitle(html), note = id), html)`; returns `page:<pid>` if inserted
  or already in store, else `chat:` (`:148-157`). Thus a notification's page becomes a real chat
  page with `note = notification id`, and what the page sends answers the waiting notification
  command (`Surfaces.kt:86`; `Notify.answer` uses `n-$id`).
- Builder (`:159-194`):
  - `addExtras`: `CONV=conv`, `PROGRESS=true` if spec has progress;
  - small icon `ic_notify`; large icon `dashPortrait(feel, 64dp px, density, lightShade(ctx))`;
  - content title, `setOnlyAlertOnce(true)`, `setShowWhen(true)`, `setOngoing(ongoing)`,
    `setAutoCancel(!ongoing)`, content intent = tap action (default `chat:`), delete intent =
    swipe-away action (`SWIPED = "dismissed"`, index `-2`);
  - content text collapses whitespace; subtext `appName(conv)` only if title differs;
  - image from `imageFile` downsampled to ≤ ~1080 px (`picture(path)`, `:197-204`) →
    `BigPictureStyle` (with summary text if any); else text → `BigTextStyle`;
  - progress object: `busy` → indeterminate; else `setProgress(max.coerceAtLeast(1), n, false)`;
  - `private` → `VISIBILITY_PRIVATE` and public version with only icon + title `"Droid"`;
  - buttons array: each `{label, do}`; skips empty labels; maps `do` through `page()`; action
    icon `ic_send`; `authRequired = (what != "dismiss:")` (nothing acts from lock screen except
    dismiss, via `notificationAction`, `:30-35`);
  - reply: if spec has `reply` key, creates `RemoteInput.Builder(REPLY).setLabel(hint or
    settings_notify_reply).build()` and an action titled `settings_notify_reply` ("Reply") with
    action index 9, `mutable = true`, `authRequired = true` (`:189-193`);
  - `nm.notify(nid(conv, id), b.build())`.
- Limits from CLI: max 3 buttons + reply (`bin/droid:359-360`); spec size line ≤ 4000 bytes
  (`emit`, `bin/droid:105-107`); `title` first word; text cut 2000 bytes.

### 4.5 Actions and replies (`Notify.pending`, `Notify.act`, `NoteActivity`, `Notify.sent`, `Notify.answer`)

- `pending(ctx, conv, id, i, label, what, ongoing, posted, mutable)` (`Notify.kt:206-219`):
  builds data URI `droid://note/<conv>/<id>/<i>`, extra `EXTRA_CONV`, `EXTRA_NOTE`,
  `EXTRA_DO = what`, `EXTRA_LABEL`, `EXTRA_ONGOING`, `EXTRA_POSTED = posted`. Screen-opening
  actions go to `NoteActivity` (`open:`, `page:`, `chat:`, `screen:`); others to
  `AgentService` with action `ACTION = "note"`. Flags: `FLAG_UPDATE_CURRENT` + `FLAG_MUTABLE` for
  reply, else `FLAG_IMMUTABLE`; activity uses `getActivity` with `FLAG_ACTIVITY_NEW_TASK`, services
  `getService`.
- `NoteActivity` (`Notify.kt:296-314`, manifest `:156-163` no window/theme NoDisplay, noHistory,
  own task): on create reads extras; for `open:` calls `openLink`; `page:` starts
  `pageIntent(this, conv, pid)`; `screen:` opens chat with `handoff = true`; else opens chat
  `handoff = false`; then `Notify.act(this, intent)` and `finish()`. A page button's `page:` is
  opened full screen and the page's own `droid.send` answers the notification
  (`Notify.post` page insertion; `Surfaces.pageSend`).
- `AgentService.onStartCommand` handles an intent with action `ACTION_STOP` by calling
  `runner.stop(id)` only if `EXTRA_RUN == runKey(id)` (the posting still matches the current
  run; `AgentService.kt:128-134, 215`), and handles action `Notify.ACTION` by calling
  `Notify.act(this, intent)` (`AgentService.kt:128-134`).
- `Notify.act` (`Notify.kt:221-259`):
  - requires `conv` and `id`; returns if chat deleted;
  - `ongoing` from extras; if not ongoing, once-per-posting check `acted.add("$conv/$id@$posted")`
    — duplicate deliveries ignored (`:231-234`);
  - `typed = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(REPLY)?.toString()`;
  - if `typed != null` → `sent(ctx, conv, id, typed, ongoing)`;
  - if `!ongoing || what == "dismiss:"` → `cancel(ctx, conv, id)` (`:238-243`);
  - `run:COMMAND` runs `app.backend.run(command)` on IO scope; on non-zero logs and tells the
    chat with next message that the button's command failed (`:244-253`);
  - `page:` action returns (the page answers; nothing sent here) (`:254`);
  - builds reply JSON `{"button": if typed "reply" else label, "text": typed ?: what}`; message
    = `typed` if present else `what` unless `what` starts with any of `ACTIONS`
    (`run: open: page: chat: screen: dismiss:`); if `answer(ctx, conv, id, reply)` returns false
    and message non-blank → `startTask(ctx, conv, message, via = "I replied in your notification"
    or "I tapped a button in your notification")` (`:255-258`).
- `sent` (`Notify.kt:264-276`): finds active notification; `before` = existing remote-input
  history if ongoing; builds recovered builder with `setRemoteInputHistory([typed] + before)` and
  `setOnlyAlertOnce(true)`; if not ongoing clears actions, sets ongoing false,
  `setTimeoutAfter(2500)`, `setDeleteIntent(null)` (so its disappearance isn't reported as
  dismissed and a later wait doesn't see it); re-notifies.
- `Notify.answer(ctx, conv, id, reply)` (`:278-284`): if `"$conv/$id"` is in `runner.noteWaits`
  and `runner.working(conv)`, remove it, write `backend.reply("n-$id", reply.toString())` on IO
  scope, return true; else false. So a notification answers a waiting command once; without a
  wait, a message button/reply becomes a chat message.
- `endProgress(ctx, conv)` (`:101-109`): when a run ends, cancels notifications of that chat
  that have `PROGRESS` extra. `forget(ctx, conv)` (`:111-117`): cancels all active notifications
  with `CONV == conv`, drops later entries (`Later.dropChat`), deletes `files/notes/<conv>`.
  `cancel(ctx, conv, id)` = `nm.cancel(nid(conv,id))` (`:99`).
- `Notify` also has `act` arriving for a page-related note: `Runner.handle` `waiting` marks
  `noteWaits` for `n-` ids (`Runner.kt:502-506`).

### 4.6 App's own run notifications and foreground service (`AgentService`)

- `startTask(ctx, convId, text, files, data, wake, via)` (`AgentService.kt:27-33`): clears the
  chat's "done" notification (`clearDone` = cancel `nid(convId)+1`, `:45-46`), calls
  `runner.send(...)` then `serve(ctx, id)` which starts `AgentService` as a foreground service
  with `EXTRA_CONV`; if background start forbidden (`IllegalStateException` on API 31+), logs and
  the task runs as long as Android allows (`:35-43`).
- `AgentService` (`:100-322`) has one `scope` on `Dispatchers.Main`, `tracked` set of chats
  working, `posted` map of chat → last notification "looks" signature (text/actions/extras) to
  avoid redundant notify redraws (`:109-120, 315-321`).
- `onStartCommand` (`:123-144`): handles `ACTION_STOP` (stops only if `EXTRA_RUN == runKey(id)`,
  i.e. the posting still matches the current run, `:131, 215`) and `Notify.ACTION`; stops itself
  if no loop; creates `running` (LOW) and `done` (DEFAULT) channels; adds `id` to `tracked`;
  picks `fgId`; `startForegroundCompat(nid(fgId), ongoing(fgId))` (on API ≥ 34 passes
  `FOREGROUND_SERVICE_TYPE_SPECIAL_USE`, `:191-195`); starts `watch()` loop; returns
  `START_NOT_STICKY`. Manifest declares `AgentService` with
  `foregroundServiceType="specialUse"` and `PROPERTY_SPECIAL_USE_FGS_SUBTYPE` "Runs a
  phone-agent task in Droid's Linux environment and streams its progress"
  (`AndroidManifest.xml:120-127`).
- `watch()` (`:153-188`): `combine(runner.running, runner.screens, store.convs, runner.doing)`
  collects (no polling; throttled by `delay(1000)` at end):
  - `busy = running.value.keys` (working); `runs = screens.value.keys` (working, holding, exiting);
    `shown = screens with port != null + busy` (those that should have ongoing notifications);
  - for each `tracked - busy` (finished): remove from tracked, `Notify.endProgress`, if chat not
    visible (`!app.isVisible(id)`) post `doneNotification(id)` at `nid(id) + 1`; `isVisible`
    = `resumed && openChat == id` (`DroidApp.kt:35-42`);
  - cancel ongoing notifications for `posted.keys - shown`;
  - if `runs.isEmpty()`: clear `posted`, `stopForeground(STOP_FOREGROUND_REMOVE)`, `stopSelf`,
    return;
  - if `fgId !in shown`, pick next `fgId = busy.first ?: shown.first ?: runs.first` and
    `startForegroundCompat`;
  - for each shown id: add to `tracked` if busy; build `ongoing(id)`; only `nm.notify(nid(id), n)`
    if `looks(n)` signature changed (`:180-185`);
  - `delay(1000)`.
- Notification shapes:
  - `ongoing(id)` chooses `runningNotification` if id in `running`, `heldNotification` if screens
    has a non-null port, else `finishingNotification` (`:217-221`).
  - `runningNotification` (`:229-248`): channel `running`; large icon Dash portrait with feel
    from `chatFeel(true, doing, null, waiting = page != null)`; subText `settings_notify_your_turn`
    ("Your turn") if a `waitingPage` exists; title `appName`; text = waiting page title or
    `settings_notify_waiting` ("Droid is waiting for your answer") or `latestStatus` or
    `settings_notify_working` ("Working…"); ongoing, onlyAlertOnce, `UsesChronometer`,
    `When = run.started`; content intent opens chat (`EXTRA_CONV`, no watch); action `Stop`
    (`ic_stop`, `settings_notify_stop`) with `stop(id)` PendingIntent to `AgentService` with
    `ACTION_STOP` + `EXTRA_RUN=runKey`; flags `FLAG_NO_CLEAR | FLAG_ONGOING_EVENT`.
  - `heldNotification` (`:250-269`): for a run answered but holding its hidden screen for reply
    (`screens[id].closesAt != null`); feel = mood or `NEEDS_YOU`/`IDLE`; `turnLabel`; title
    `appName`; text `settings_notify_holding_timed` ("Keeping my screen open for your reply, or
    for you to do it yourself") or `settings_notify_holding`; countdown chronometer
    (`setChronometerCountDown(true)`, `When = closesAt`) if `closesAt != null` else no showWhen;
    content intent opens chat; action `Close` (`ic_close`, `settings_notify_close`) → `stop(id)`
    (which for an answered run closes the screen rather than marking Stopped, see `Runner.stop`
    and `AgentService` module comment / `Runner.kt:323-348`); flags ongoing/no-clear.
  - `finishingNotification` (`:271-289`): shown only while no other run is up and a run's agent
    is exiting after its answer; text `settings_notify_finishing` ("Finishing up…"); no actions;
    channel `running`; content intent chat.
  - `doneAnswer` (`doneNotification`, `:291-311`): returns null if chat in `runner.ownNote` (agent
    used `droid notify --id chat`) or chat missing; last agent/status/note message; status text
    mapped via `plainStatus` or raw; channel `done`; Dash feel from `chatFeel(false, null,
    outcome, mood)`; subText `appName` if Dash words non-blank; title = Dash's words or
    `appName`; text = `plain(text)`; `BigTextStyle` `stripMarkdown(text)`; autoCancel; content
    intent opens chat (`open(id, false)`).
  - `open(id, watch)` (`:197-203`): `PendingIntent.getActivity` with request code `nid(id)*4 +
    (watch?1:0)`, intent to `MainActivity` with `EXTRA_CONV`, `EXTRA_WATCH`, flags `NEW_TASK |
    SINGLE_TOP | CLEAR_TOP`, immutable.
  - `dash(feel)` extension sets large icon `dashPortrait(64dp…)` and `EXTRA_LOOK` (`:224-227`).
- `clearRunNotifications(ctx)` (`:82-86`): on process start cancels active notifications in
  channel `running` (leftovers from a previous process; Android only removes its own foreground
  notification). Called in `DroidApp.onCreate` (`DroidApp.kt:77`).
- `clearAnswerNote(ctx, id)` (`:70-72`) cancels `nid(id)+1`; called when the chat is opened and
  resumed (`MainActivity.kt:237-242`).
- `retryTask` (`:74-80`): `runner.retry`, clears done note, deletes stills from the retried
  turn, restarts service.
- `deleteChat` (`:48-66`): `runner.delete`, `clearDone`, `Notify.forget`, deletes stills and
  shown copies, removes the chat's app folder in Linux (`appDir(apps, convId)`); used by chat
  delete and delete-all (`MainActivity.kt:409-412, 483-485`).

### 4.7 Scheduled wake-ups and later notifications (`Later`, `LaterReceiver`, `ComingUp`)

- Data: `files/later.json` JSON array of objects `{id: uuid, conv, at: epoch ms, text,
  note?: <spec JSON string>}`; loaded with `keepAside` on parse error; `save` publishes `pending`
  (sorted by `at`) and writes whole file via `writeWhole` (temp + fsync + rename)
  (`Later.kt:16-51`; `Store.kt:193-203`). `pending: MutableStateFlow<List<Pending>>` with
  `Pending(id, conv, at, text, note: Boolean)`; display text is note title/text if note, else
  `text` (`Later.kt:25-37`).
- `schedule(ctx, w: Wake)` (`:53-65`): calls `allowExact(ctx)`; synchronized: if `w.note` drop
  existing note with same spec id (`dropNote`); creates entry and `arm(ctx, o)`; only if alarm
  accepted saves; else tells the chat's agent via `runner.tell`: "Android refused the alarm for
  what you set for …" (`:60-63`). `arm` (`:134-144`): gets `AlarmManager`, PendingIntent to
  `LaterReceiver` via broadcast with data `droid://later/<id>` + extra `id`; clamps `at` to now
  + 1000 ms; `setExactAndAllowWhileIdle(RTC_WAKEUP, at, pi)` if `canScheduleExactAlarms()`
  (minSdk 31; API <31 always true), else `setAndAllowWhileIdle(...)`; catches
  `RuntimeException` → false.
- `allowExact(ctx)` (`:146-164`): once (or until granted) tries
  `appops set <pkg> SCHEDULE_EXACT_ALARM allow` through `DroidApp.host.exec` (root/shell),
  then checks `canScheduleExactAlarms()`; `hasExact` cached; called off main thread (comments).
- `restore(ctx)` (`:112-117`): on every app process start (`DroidApp.kt:92`, on IO coroutine;
  also after phone restart via `BootReceiver`? `DroidApp` onCreate runs on any process start
  including boot receiver) loads `later.json`, publishes, and re-arms every entry; an alarm
  whose time passed while off fires at once (`:18-20`). `take(ctx, id)` removes entry and
  returns `Wake`; `cancel(ctx, id)` cancels alarm and returns prior `Pending`;
  `cancelFor(ctx, conv, id)` matches id prefix (`droid later --cancel` allows 4-36 chars of
  uuid, `bin/droid:517-521`). `dropNote`/`dropChat` for notification take-away/chat deletion.
- `LaterReceiver.onReceive` (`:167-179`): `take` by extra id; if chat missing returns (entry
  removed); if `note != null` → `Notify.post(ctx, conv, JSONObject(note))`; else
  `startTask(ctx, conv, text, wake = true)` (chat gets a `Kind.WAKE` message and a turn starts as
  the agent's own; `Runner.send` prefixes `[You woke yourself up, as you asked with droid later:
  …]`) and `store.saveNow()` so the message is on disk at once. The agent's first message of a
  run includes `comingNote(id)`: "[Set for later in this chat: a wake-up/notification <agentTime>,
  “<text 160>” (id <first 8>)]" (`Runner.kt:370-377, 368`, appended in `loop` at `:687`).
- `droid later WHEN MESSAGE` (`bin/droid:517-531`): parses WHEN with `time_ahead` (duration e.g.
  `in 2h`, date formats, `today/tonight/tomorrow`, weekday, bare hour "next time clock shows it",
  using phone time zone via `android date +%z` and `android date -d` for DST-aware wall times,
  `bin/droid:386-514`), emits `{op:"later", at: ms, text}`; `droid later --cancel ID` emits
  `{op:"later_cancel", id}`. `Runner.droid` emits to `wakes`/`unwakes` (`Runner.kt:481-482`);
  `DroidApp` calls `Later.schedule`/`Later.cancelFor` (`DroidApp.kt:87-88`).
  `droid notify --at` uses the same `time_ahead` parser (`bin/droid:337-341`).
- Owner-facing UI (`ComingUp.kt`): `whenText(at, is24)` ("today 5:30 PM", "tomorrow 9:00",
  "Mon 9:00", "Dec 20, 10:00") and `comingText(p, is24)` ("I'll check back …" / "A reminder …")
  (`ComingUp.kt:40-56`); `agentTime(at)` = `EEE yyyy-MM-dd HH:mm` US locale for agent text
  (`:69-70`); `ComingUpLine` under Dash's words showing the chat's next item and "N more"
  (testTag `coming_up`, clickable) (`:72-86`); `ComingUpSheet` lists all (time, text/kind, chat
  name on home, Cancel chip testTag `coming_cancel`; opens chat when `onOpen` given)
  (`:88-113`); `HeldLine` for held screen countdown ("Closes in N min", Close) (`:115-136`).
  `MainActivity` collects `Later.pending` (`MainActivity.kt:195-196`), passes `comingUp` to
  `HomeScreen` (`:528`) and the chat's filtered list to `TurnScreen` (`:546`);
  `ComingUpSheet` cancel calls `Later.cancel` on a thread and tells the chat's agent via
  `runner.tell`: `The owner cancelled the notification you set for …` / `the wake-up you set for …`
  (`MainActivity.kt:431-444`). `Runner.stop` / held-screen countdown ties into `HeldLine`
  (`TurnScreen.kt:217-220`; `ComingUp.kt:115-136`).

### 4.8 Notification fallbacks for pages

- `Surfaces.presentPage(ctx, conv, pageId)` (`Surfaces.kt:149-168`): looks up `PageInfo`; for
  `where == "full"` if `app.resumed || canOverlay(ctx)` starts `pageIntent` on main, else posts
  notification `id = pageNote(pageId) = "page-<pageId>"` (title = page title or chat title,
  text `chat_tap_to_open_it` "Tap to open it", `tap = "page:<pageId>"`; if page waits, sets
  `feel = needs_you`, `level = urgent`). For `where == "float"` if `canOverlay` says yes
  `FloatPage.show` on main, else same notification. Otherwise (chat/home): if `info.wait &&
  !app.resumed` posts notification `chat:` with text `chat_waiting_for_answer` ("Droid is
  waiting for your answer") and urgent/needs_you if waiting; no notification if Droid is visible.
- `pageNote(pageId)` = `"page-$pageId"` (`Surfaces.kt:53-54`); `PageActivity` cancels it on open
  (`PageActivity.kt:83`); `pageSend` cancels it when the page sends (`Surfaces.kt:82`); opening
  from the notification goes through `NoteActivity` → `pageIntent` → `PageActivity`.
- `Runner.droid` `"show"` → `run(note)` flow: `Runner.showPage` emits `pages`; `DroidApp`
  listener invokes `presentPage` on IO dispatcher (`DroidApp.kt:86`).

### 4.9 Android-only notification dependencies → Windows analogues

| Reference (file:lines) | Android-only dependency | Windows analogue (suggested) |
|---|---|---|
| `NotificationManager`, `NotificationChannel` (`Notify.kt:119-129`; `AgentService.kt:137-138`) | Android notification channels | Windows toast notifications (`AppNotification`/`AppNotificationManager`, WinRT `ToastNotificationManager`); no channels — approximate by app/channel names or groups; quiet/urgent can map to `ToastScenario`/settings (Windows Focus Assist/priority not fully controllable) |
| `Notification.Builder` styles, `BigTextStyle`, `BigPictureStyle`, `setProgress`, `setChronometerCountDown` (`Notify.kt:159-194`; `AgentService.kt:229-311`) | Android notification UI features | `AppNotificationBuilder` / toast XML (`adaptiveText`, `adaptiveProgress`, images, `scenario="reminder"`, `duration`); chronometer countdown has no direct toast equivalent — use text refreshed periodically or in-app/held screen UI |
| `PendingIntent` (`Notify.kt:206-219`; `AgentService.kt:197-213`) | Android PendingIntent | Toast activation (`ToastNotification.Activated` or COM `INotificationActivationCallback` / `AppInstance`); store action payload in args/tag; route to same handlers as `Notify.act` / `AgentService` stop |
| `RemoteInput` reply (`Notify.kt:189-193, 237`) | Android notification reply field | Windows toasts have no text input; use a toast button that opens a small quick-reply window, or system notification/in-app prompt; keep reply semantics (message to chat or answer to waiting command) |
| `NotificationManager.areNotificationsEnabled` (`Notify.kt:139`) | runtime notification enabled state | Windows notification setting check (`AppNotificationManager.UserSetting` / `UserNotificationListener`? verify); tell agent when disabled |
| `setVisibility(PRIVATE)` + public version (`Notify.kt:180-181`) | lock screen privacy | Windows toast on lock screen has limited privacy control; approximate or accept showing |
| `setAuthenticationRequired` (`Notify.kt:26-35, 187, 192`) | Android 12+ lock-screen auth gating | no Windows equivalent; toast actions are on unlocked desktop; keep the "nothing acts from the lock screen but dismiss" rule not applicable |
| `AgentService` foreground service (`AgentService.kt:100-195`; manifest `:120-127`) | Android foreground service lifecycle + `startForeground` notification requirement | keep the app process/tray app alive (e.g. tray icon + background run coordinator) while runs are active; no OS requirement for a permanent notification; reproduce `ongoing` per-run tray/notification state, Stop/Close actions |
| `AlarmManager` exact alarms + `BroadcastReceiver` (`Later.kt:87-89, 134-164, 167-179`) | Android exact alarms & broadcast wake-up | Windows Task Scheduler (supports wake + run only when user logged on) or in-process timer while app running; for reliability across restarts create a scheduled task for a `LaterReceiver`-equivalent; manage persistence in `later.json` identically; exactness semantics of `setExactAndAllowWhileIdle` vs `setAndAllowWhileIdle` need mapping (Task Scheduler "wake the computer", "run whether user logged on" if available) |
| `appops set … SYSTEM_ALERT_WINDOW`, `SCHEDULE_EXACT_ALARM` (`Surfaces.kt:170-177`; `Later.kt:146-164`) | Android appops self-grant via root/shell | Windows doesn't need overlay permission; scheduled task creation may need privileges — report failure to agent as reference does for refused alarm |
| `MainActivity` notification taps (`EXTRA_CONV`, `EXTRA_WATCH`, `EXTRA_HANDOFF`) | Android activity intent extras | handle toast activation args → open chat/window; preserve semantics |
| `clearRunNotifications` channel `running` scan (`AgentService.kt:82-86`) | Android `activeNotifications` | track own posted notifications in app state or Windows notification history API; clear on startup |
| `POST_NOTIFICATIONS` runtime request (`MainActivity.kt:358-363`) | Android 13+ permission | Windows notification setting / first-run prompt; no runtime permission dialog on Win32 unless packaged (verify) |

### 4.10 Reference tests touching notifications

- `PagesTest.kt:106-116` — `Notify.nid` uniqueness/collision rules.
- `PagesTest.kt:167-198` — `Runner` tracks `noteWaits` from `notify/wait/gave_up/cancel` events
  (fake `Proc`/`Runner`; notification id `n-q`), updates on progress under same id, removes on
  cancel, clears when run ends.
- `PagesTest.kt:225-234` — a notification's page may act while the command waits on the
  notification.
- `ComingUpTest.kt` exists in the reference (`app/src/test/java/com/adetkov/droid/ComingUpTest.kt`,
  listed in `git ls-files`); not read in this audit beyond existence, so its assertions are not
  cited. Same for `StoreTest.kt` (not read for this audit's scope).
- None were executed here.

---

## 5. Cross-cutting architecture and storage map

### 5.1 Agent-event path (shared by pages, notify, say, later)

```
agent CLI `droid` (Python, in Droid's Linux)
  └─ emit() writes one JSON line {"type":"droid","op":…} to $DROID_OUT
      (phone-agent exports DROID_OUT=/proc/$$/fd/1 when stdout is a pipe, else tail -f file)
  └─ app reads stdout lines in Runner.loop → parseLine() → Ev.Droid(op, o)
  └─ Runner.droid(id, ev) updates Store and emits SharedFlow requests:
       pages, wakes, unwakes, notes, says, looks   (also updates ownNote/noteWaits)
  └─ DroidApp collects each flow on Dispatchers.IO and calls:
       presentPage / Later.schedule / Later.cancelFor / Notify.prepare / say / LookPage.handle
  └─ Replies back to a waiting agent command are files in
       /root/.droid/replies/<id>.json  (or n-<notifyId>.json)
       written atomically by Backend.reply → HostBackend.put (root/.droid/replies/<id>.json)
```

Evidence: `assets/setup/bin/phone-agent:107-117`; `assets/setup/bin/droid:61, 100-119, 171-197`;
`Stream.kt:15-16, 39-77`; `Runner.kt:139-153, 461-540, 766-770`; `DroidApp.kt:79-93`;
`Backend.kt:94-95, 262-264, 274-276`; `assets/setup/bin/droid:171-197, 229-230, 250-264, 366-374`.

### 5.2 App-side directories and files (Android `Context.filesDir`; pick an analogue root on Windows)

| Path under `filesDir` | Written by | Contains | Evidence |
|---|---|---|---|
| `conversations.json` | `Store` (debounced 1.5 s, atomic) | all chats, messages incl. `PAGE` HTML and `PageInfo` data | `DroidApp.kt:63`; `Store.kt:64-68, 69-131, 193-203` |
| `shown/<chat>/` | `Runner.showPage`/`fetchShown`/`ChatPageActions.fetch`/`LookPage.lookActions` | copies of files shown in answers, page HTML fetches (`page-<id>.html` temp, `linux-<hash6>-<name>`, `look-<name>` look files) | `Acts.kt:121-129`; `Runner.kt:515, 722`; `Surfaces.kt:46, 133`; `LookPage.kt:149` |
| `stills/<chat>/<key>.jpg` | `Stills.save` (from `PageWebView.keepStill`, `SaveStills`) | page previews (`p<index>`) and screen frames | `ScreenWindow.kt:75-97`; `PageView.kt:624-650`; `TurnScreen.kt:434-454, 525, 578` |
| `notes/<conv>/` | `Notify.prepare` (images, page html) | copied images `<id>-<hash>`, pages `n-<id>-<hash>.html` until posted | `Notify.kt:79-92, 112-117` |
| `later.json` | `Later` | pending wake-ups and `--at` notification specs | `Later.kt:23, 40-51` |
| `models/` (`speech.dir`) | `Setup.fetchVoice`/`updateSpeechToText` | Silero VAD, `parakeet/` (STT files + `model.txt` marker), `smart-turn-v3.2-cpu.onnx`, `pocket/` (TTS model + `voice.wav`) | `DroidApp.kt:70`; `Speech.kt:66-86, 233-268`; `Setup.kt:524-605` |
| `models.new/` (`speech.dir + ".new"`) | Setup download staging | temp voice download | `Setup.kt:590-604` |
| `speaker/nemo_en_titanet_small.onnx` | `Setup.downloadVoiceMatch` | voice-match model | `VoiceMatch.kt:22, 141`; `Setup.kt:607-622` |
| `voiceprint.txt` | `VoiceMatch.keep` | model name line + comma-separated embedding | `VoiceMatch.kt:24, 90-97, 179-187` |

`DroidApp` `prefs` (`SharedPreferences`) hold app settings (`speakReplies` key `"speak"`,
`homePage` key `"home_page"`, etc., `Prefs.kt:132-134, 212-213`), `voice_match` prefs
(`enabled`, `misses`, `VoiceMatch.kt:25, 42, 50`), setup prefs (`Setup.kt:188`). `DroidApp`
declares `allowBackup="false"` and data-extraction rules (`AndroidManifest.xml:49-56`);
backup rules not inspected.

### 5.3 What is Android-specific vs platform-neutral

Platform-neutral logic (pure Kotlin/JVM, unit-tested, directly portable):
`Pages.kt` (PageInfo, hasHtml, segments, htmlToText, pageTitle, namedPaths, chatOrigin,
withPage…); `Turn.kt` feature extraction + text rules; `VoiceMatch.Voiceprint` arithmetic;
`Speech` model table/constants; `Later` time parsing (`bin/droid`, Python) and JSON format;
`Notify` spec parsing (`bin/droid`); `Store` JSON model; `droid.js`, `droid.css`, `marked.min.js`.

Android-bound: Compose screens/insets/BackHandler; `HostBackend` shell host (`su`/bridge);
`PageWebView`/`WebViewFeature`/`PixelCopy`; `FloatPage`/`PageActivity`/`LookPage`/`AssistActivity`;
`AudioMic`/`AudioTrack`/`TextToSpeech`/`KeyguardManager`; `Notification*`/`PendingIntent`/
`RemoteInput`; `AlarmManager`/`BroadcastReceiver`; `appops` self-grants; sherpa-onnx Android AAR
and NDK `libturn.so`.

---

## 6. Checks, commands, and what was not verified

Read-only commands run during this audit (working directory or explicit paths; no writes to the
Android reference):

- `git -C "<android-reference>" ls-files` (file inventory),
  `git -C "<android-reference>" status --porcelain=v1 --untracked-files=all`
  (no output → reference working tree clean before/after reading),
  `git -C "<workspace>" status --short` (`?? docs/`).
- `rtk grep -n/-rn …` on reference sources and resources for symbol locations; `rtk wc -l` on
  `assets/page/droid.js` (274), `droid.css` (232), `bin/droid` (571), `docs/how-it-works.md`
  (319), several test files; `rtk ls`/file reads for listing and line-numbered citations.
- File reads (full or cited ranges) of all files cited above.

Not run / not verified:

- No Gradle build, unit tests (`./gradlew testDebugUnitTest`), lint, or instrumented tests.
  The reference's own unit tests listed in §2.8/§3.7/§4.10 were read as evidence of intended
  behavior but were not executed.
- No runtime verification of page rendering, WebView behavior, JS bridge, voice pipeline,
  audio routing, notifications, or alarms; no Android device or emulator was used.
- Android framework behaviors are asserted only as the source code calls them; e.g. exact
  semantics of `WebViewFeature` support, `RemoteInput` result delivery, `AlarmManager`
  exactness/limit behavior, `Presentation` on the hidden display, and sherpa-onnx Java API
  behavior are taken from the reference's code/comments and `docs/how-it-works.md`, not
  re-tested here.
- `ComingUpTest.kt` and `StoreTest.kt` were not read in detail (existence only). `PairingService`
  notification internals were only glanced at through grep results (`PairingService.kt:69, 200,
  214`) and are outside this area's main scope.
- The Windows-side runtime architecture is defined by ADR-003: a native Windows Rust host with
  no WSL/container/Linux rootfs and no Linux bridge. The Rust host provides the canonical
  `%LOCALAPPDATA%\Droid\agent\home\.claude\...` memory paths and its `read`/`write`/`memory`/`delete`
  operations; the exact Pi path/tool resolution remains a Phase 4/7 verification gate
  (`docs/architecture/memory_compatibility.md`).
- Licensing/redistribution of Android product font `/product/fonts/GoogleSansFlex-Regular.ttf`
  and the icons/material symbols assets for a Windows build was not checked.

## 7. Gaps, risks, and open questions for the Windows port

1. **Title mismatch**: ask says "What it knows about me"; source strings are "What I know about
   you" (`strings_settings.xml:38, 215`). Document writers should use the source strings or
   explicitly flag the product rename.
2. **Memory writes are Claude Code's in the Android reference**: if the Windows engine
   versions differ (or if a user runs only Pi/future engines), the "What I've learned" list
   could be empty or stale unless the Windows adapter supplies the bridge; the Android
   reference only relies on Claude Code writing `/root/.claude/projects/-root/memory/`. In the
   Android reference there is no Droid-side fallback or migration; preserve the paths and do
   not invent a second memory writer there. On Windows, the only sanctioned writer besides
   Claude Code (if supported) is the Droid/Pi broker memory tool operating on the same
   canonical store (`docs/architecture/memory_compatibility.md`), with generated `AGENTS.md`
   memory-index view so the section is not silently empty.
3. **`frontmatter` is LF-only** (`Backend.kt:71-76`); keep in-memory strings and files LF. The
   Android `put`/`delete` shell commands use POSIX `sh`, `$$`, `grep -vF`, `ls -1`, `cat`, `mv`;
   the Windows Rust host implements the same observable semantics directly through file
   operations (no Linux bridge, no POSIX shell dependency) (`docs/architecture/memory_compatibility.md`).
4. **`PageWebView` bridge security model** must be recreated carefully on WebView2: per-origin
   isolation (`https://<20-hex>.droid.page`), main-frame + exact-host message acceptance, CSP
   `script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; object-src 'none'` on all served
   responses, 15 s tap/typing grace, `pageLive` liveness, once-only sends, files limited to shown
   copies/named paths/app folder without dotfiles, camera/mic gated to live page + tap,
   external link handling blocking self-intent abuse. The reference has a detailed rationale in
   `docs/how-it-works.md:90` ("a page can load only the files its own HTML names, so it can't
   read the rest (the Claude sign-in, say)") — a naive WebView2 host-object bridge would widen
   this attack surface.
5. **`_droid/font.ttf`** currently reads an Android product font path not present on Windows;
   either bundle a redistributable font asset or serve a substitute; must not break page layout
   expectations (`droid.css:10, 16-19`).
6. **`droid look`** relies on the agent's hidden display + `Presentation`; on Windows the page
   preview/screenshot/`_lint` must have a substitute, otherwise `droid look` and the
   `system.md` instruction "Look at it with `droid look` before you answer" cannot work.
7. **Voice models / native libraries**: sherpa-onnx AAR is Android-only; `turn.c` uses
   `dlopen`/`dlsym` and `Android.mk`; a Windows native path (sherpa-onnx Windows build +
   onnxruntime Windows + port of `turn.c`) is required to preserve the exact STT/VAD/Smart Turn
   behavior. Model files and SHA-256 pins are in source and can be reused unchanged.
8. **Audio hardware behavior**: Bluetooth headset mic switching, communication-device
   selection, `AudioTrack` buffering/start threshold, and audio-focus ducking have no exact
   Windows equivalents; the timing constants (`PAUSE`, `LEAD/TAIL/SETTLE`, silence thresholds)
   are in samples at 16 kHz and should be preserved; test on Windows audio devices is needed.
9. **Voice match**: its only real consumer is the Android lock-screen assistant
   (`Assistant.kt:249-269`). On Windows it can remain as Settings/TRY, but its security value
   (skip fingerprint) has no Windows meaning unless the port adds a corresponding lock/hotkey
   gate — a product decision not in the reference.
10. **Notifications & alarms**: Windows toast capabilities differ (no RemoteInput reply, limited
    group/channel, no chronometer countdown, no ongoing notification requirement); `AlarmManager`
    exact alarms must be mapped to Task Scheduler/timers; a scheduled `--at` notification carries
    its whole spec JSON and copied images/pages in `files/notes`/`files/later.json` and must
    still work after app restart; crashed/restarted process cleanup
    (`clearRunNotifications`, `Later.restore`, `Store` interrupted marking, `Notify`)
    should be mirrored.
11. **Page `refresh` update and still images** depend on Linux `backend.fetch`/`run` and app
    file layout; the `TurnScreen` keying (`app:<conv>:<dark>`) and `PageCache(keep=2)` behavior
    should be copied so the app stays live across turns without losing state or accumulating
    WebViews.
12. **Unverified in this audit**: the actual live behavior of pages/voice/notifications on an
    Android device; whether other engines than Claude Code ever write
    `/root/.claude/projects/-root/memory/` (not asserted by source); Windows WebView2 exact API
    equivalents and Windows notification/audio APIs (suggestions only).
