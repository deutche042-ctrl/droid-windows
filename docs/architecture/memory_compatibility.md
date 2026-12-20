# Memory Compatibility with Pi Agent

Status: Phase 0 architecture baseline (design only; not implemented or tested).

The Android Memory page ("What I know about you") is an existing product feature, not a new Windows concept. This document defines how the same single memory system is preserved when Pi Agent is the default Windows engine, without creating a second unrelated memory store. It refines `PORTING_DECISIONS.md` ADR-007 and `docs/audit/memory_pages_voice_notifications.md` §1.

## 1. What Android actually does

The Android source shows one memory system made of engine-owned files, viewed and edited by the app:

| Role | Android path (evidence) | Written by |
|---|---|---|
| Owner instructions | `/root/.claude/CLAUDE.md` | Owner via Memory page; seeded default asset; never duplicated in app storage (`docs/audit/memory_pages_voice_notifications.md:292-347`) |
| Learned memory index | `/root/.claude/projects/-root/memory/MEMORY.md` | Claude Code memory behavior; owner can edit/delete through the page (`docs/audit/memory_pages_voice_notifications.md:35-52,179-198,292-317`) |
| Learned memory notes | `/root/.claude/projects/-root/memory/*.md` | One note per file; Claude Code writes/keeps them; app reads/edits/deletes through the page (`docs/audit/memory_pages_voice_notifications.md:292-317,375-403`) |

Droid's app process stores no memory content and adds no notes store. The memory page is a viewer/editor over those files. At every run start, the Android host writes `system.md` and builds owner instructions for each engine: Claude reads `CLAUDE.md` directly; Codex/OpenCode/Pi receive a generated `AGENTS.md` containing the system brief plus the owner's instructions (`docs/audit/memory_pages_voice_notifications.md:319-344`).

**Claude-specific behavior identified.** The automatic creation and maintenance of `MEMORY.md` and learned notes is attributed by the source to Claude Code itself; the Android reference has no Droid-side memory extraction, prompting, or summarization for other engines, and does not prove that Pi reads or writes the Claude memory directory (`docs/audit/memory_pages_voice_notifications.md:314-318`). This must be treated as a gap to bridge, not as behavior Pi gets automatically.

## 2. Canonical Windows paths (single store)

All engines and the Memory page use one canonical file set under the Droid agent home (`WINDOWS_ARCHITECTURE.md` §6.2):

| Role | Windows path (relative to the Droid data root) |
|---|---|
| Owner instructions | `%LOCALAPPDATA%\Droid\agent\home\.claude\CLAUDE.md` |
| Shared memory directory | `%LOCALAPPDATA%\Droid\agent\home\.claude\projects\-root\memory\` |
| Memory index | `...\memory\MEMORY.md` |
| Learned notes | `...\memory\*.md` (top-level, excluding `MEMORY.md`) |

The `-root` project-directory name mirrors the Android logical layout; it is a stable Windows path, not a claim about Pi's own config layout. Exact per-engine path resolution and any Windows junction/link behavior remain a Phase 4 verification gate (`WINDOWS_ARCHITECTURE.md` §6.2, §16). The file contents and organization (frontmatter + `MEMORY.md` index + one note per file) are preserved wherever possible. All files stay LF-only.

## 3. How Pi reads shared instructions and memory

- **Owner instructions (shared):** the per-run `AGENTS.md` is generated from the Windows system brief plus the current owner `CLAUDE.md` content, exactly as Android does for non-Claude engines. An owner edit saved in the Memory page is therefore read by Pi at the next run start. Pi reads `AGENTS.md` from its per-run agent dir.
- **Learned memory index (shared):** the Windows adapter/host generates the memory section in per-run `AGENTS.md` from the **same indexed-and-unindexed note list used by the Memory page**: `MEMORY.md` entries in index order followed by unlisted top-level `.md` notes (excluding `MEMORY.md`) sorted by name; if `MEMORY.md` is absent but top-level notes exist, those notes are included. It states that no learned notes exist only when that shared list is empty. This prevents an empty `What I've learned` section caused solely by Pi not knowing where memory lives. The section is a view generated from the canonical store, not a second store.
- **Learned notes (shared, via broker-owned tools):** Droid exposes memory operations to Pi through the same broker-owned tool interface used for other Droid tools (a Droid-owned extension/MCP tool backed by the Rust host's `read`/`write`/`memory`/`delete` operations on the canonical memory directory). Pi can read an index entry/note, and can create or update learned notes through that interface. The exact Pi 1.10.0 extension-tool registration mechanism is a Phase 4 verification item; if only MCP-style tools are available, Droid registers the memory operations as broker-owned tools with no arbitrary filesystem path arguments.
- **No silent empty state:** if the canonical directory is empty, the Android empty-state copy is shown honestly. Otherwise Pi receives the index and can read notes; the Memory page displays the same canonical notes. A notes section must never appear empty merely because the engine changed from Claude to Pi.

## 4. How Pi updates learned information safely

Pi must not write directly to arbitrary paths or create a separate notes database. A Pi memory update goes through the broker-owned memory interface:

1. Validate the operation and target filename/title; only top-level `.md` files inside the canonical memory directory are allowed, and `MEMORY.md` is index-only.
2. Use the same frontmatter convention as existing Android notes (validated against the existing store; exact fields confirmed in Phase 4). LF-only frontmatter delimiters (`---\n`) are preserved.
3. Write the note with a temporary file + flush/replace (Windows replace semantics), never a partial file; preserve old generations or a `.bad` copy on parse failure.
4. Add/update the index entry in `MEMORY.md` atomically. Do not silently delete other entries. If an index line is missing, add it; if a note file is missing, do not invent content.
5. Memory operations are selected/classified by the permission broker; ordinary reads/writes inside the authorized memory task are allowed without per-action prompts, while deleting/forgetting important notes still follows the Memory page confirmation semantics. The agent cannot use the memory interface to modify Droid control/resource/secret files.
6. Deletion/forget follows the Android semantics: remove the note file and every `MEMORY.md` line containing `(<filename>)`, only after owner confirmation on the page (or an explicit equivalent). The page and the broker use the same Rust host operation.

## 5. Migration and compatibility behavior

- **Single-store rule:** import/export or migration must target the canonical paths above; no additional memory directory, index database, vector store, sync job, or notes cache is created (`WINDOWS_FEATURE_PARITY.md` §1).
- **Android data import:** if Android memory/instruction files are provided (for example an owner instruction file and memory directory exported from Android), Phase 4/7 migration must copy them into the canonical layout, preserving file names, frontmatter, index order, and note contents; normalize only line endings to LF as required by the parser, and verify every file after import. No data is silently dropped or overwritten; conflicts are reported and the original is retained in a backup location. Automatic import from an Android device is not part of the initial release unless requested.
- **Existing Windows files:** if a file already exists, migration does not overwrite it without a user-visible conflict report and backup.
- **Future engines:** each engine integration must use the same canonical files through engine-supported home/config resolution or an adapter; no engine gets its own duplicate memory.
- **No parity claim before testing:** Phase 4 must prove Pi reads the generated instructions/memory and that a memory write through the adapter appears in the Memory page and survives restart; Phase 7 must prove page edits/deletes round-trip into Pi's next run. Until these tests run, documentation must describe this as a design target.

## 6. Shared versus session-specific data

| Data | Scope | Notes |
|---|---|---|
| Owner `CLAUDE.md` instructions | Shared across all conversations and engines | Edited via Memory page; read at every run start |
| `MEMORY.md` index and learned notes | Shared across all conversations | Single canonical store; displayed on Memory page |
| Per-run `AGENTS.md` | Session/run-specific generated copy | System brief + owner instructions + generated memory-index view; deleted at turn end |
| Per-run agent dir (`models.json`, `settings.json`, extension files) | Session/run-specific | Deleted at turn end; never a memory store |
| Pi session transcripts (`PI_CODING_AGENT_SESSION_DIR`) | Per conversation/session | Separate from the Memory page; "forget" semantics remain session-specific |
| Chat messages / page state | Per conversation | Never written into the memory store |

## 7. Acceptance criteria (Phase 4/7)

1. The Memory page reads/edits/deletes exactly the canonical files; no second memory store/index/cache exists.
2. Pi's per-run `AGENTS.md` contains the current owner instructions and the memory index view; no engine-specific path silently empties the section.
3. A note created through the Pi broker memory interface appears in the Memory page with the same frontmatter/index semantics; a page edit appears in Pi's next run.
4. Delete/forget removes the note and its index line; empty directory returns the Android empty state without error.
5. LF-only writing and frontmatter parsing survive Windows paths/line endings; atomic writes and `.bad` recovery are tested.
6. Migration from synthetic Android-format fixtures preserves files/index and reports conflicts without silent overwrite.
7. No claim of full memory parity is made until these tests run and are recorded.
