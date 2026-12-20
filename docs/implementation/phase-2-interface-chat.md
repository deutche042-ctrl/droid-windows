# Phase 2 — Droid Interface and Core Chat (Implementation Record)

Date: 2026-12-20
Status: Implementation record for the Phase 2 interface/chat work on branch `phase-2/droid-interface-chat`. This record describes what exists in the repository and what GitHub Actions observed; Phase 0 documents remain the design baseline.

Terminology note: this phase is the Phase 2 "Droid visual interface and core chat" stage of the current implementation sequence. The older `IMPLEMENTATION_PLAN.md` numbering calls the UI work "Phase 3 — Droid UI"; the scope here is the desktop shell, conversation sidebar, core chat rendering/composer and the typed service boundary, not the full settings/memory/voice/page parity inventory.

## 1. Scope implemented

### 1.1 Droid desktop shell

- Tauri/React entry mounts `App` inside the existing `ErrorBoundary` (`src/main.tsx`, `src/components/ErrorBoundary.tsx`).
- `App` connects to the Phase 1 host IPC (`app_info`, `health_check`, `log_frontend_event`) and keeps the existing connecting/error/retry lifecycle; the host status is shown in the sidebar footer and the main host error card (`src/App.tsx`).
- Desktop layout follows the Droid design system: persistent sidebar with drawer scrim below the 900 px compact breakpoint, 60 px top bar (`Where` row), measure-bounded chat column and composer (`src/components/Sidebar.tsx`, `src/styles/global.css`, `src/hooks/useIsCompact.ts`).
- Sidebar includes Droid mark/wordmark, New chat, conversation search, pinned/recent sections, selected state, host status and responsive close/scrim/Escape behavior.
- Existing dark/light tokens remain in `src/styles/global.css`; `src/lib/theme.ts` remains the runtime system-theme resolver and native title-bar theme mirror.
- Icons are dependency-free inline Material-style SVGs (`src/components/Icons.tsx`) and the Dash mark uses the transcript Droid colours/eyes (`src/components/DashMark.tsx`).
- Keyboard/accessibility: skip link, semantic landmarks/headings, visible focus rings, `aria-label` on icon buttons, `aria-current` on selected conversation, `role="status"`/`role="alert"` states, reduced-motion and forced-colors rules.

### 1.2 Core chat interface

- Conversation list and selection: loading, ready, empty/search-empty and list-error/retry states; selected conversation state and New chat flow (`src/components/Sidebar.tsx`, `src/hooks/useChatController.ts`).
- Conversation loading/error/retry states with stale-response guarding for rapid conversation switching (`src/hooks/useChatController.ts`, `src/components/ChatView.tsx`).
- Message rendering: user and assistant message components, grouping for consecutive assistant messages, empty conversation state, copy-message action, streaming placeholder, stopped state and error/retry presentation (`src/components/MessageItem.tsx`).
- Markdown renderer (`src/lib/chat/markdown.ts`, `src/components/Markdown.tsx`): headings, paragraphs, lists, blockquotes, horizontal rules, simple tables, inline code/bold/italic/strike/safe links, fenced code blocks with copy button. Raw HTML is rendered as text and unsafe link schemes are not rendered as links.
- Composer (`src/components/Composer.tsx`): multiline auto-resizing input, Enter sends, Shift+Enter inserts a newline, Ctrl+K focuses, disabled/busy states, send/stop controls, attachment metadata chips with file picker and remove action, placeholder and accessible labels.
- Other interactions: copy code, copy message, scroll-to-latest button when scrolled away, starter prompts/empty onboarding, runtime-unavailable and preview-fixture notices (`src/components/ChatView.tsx`).
- Long-message handling, `overflow-wrap: anywhere`, horizontal scrolling for code/tables, reduced-motion rules (`src/styles/global.css`).

### 1.3 Explicit runtime boundary

- `src/lib/chat/types.ts` defines `Conversation`, `ConversationSummary`, `ChatMessage`, `ChatAttachment`, `ChatMessage` roles/statuses, `SendMessageInput`, `ChatStreamHandlers` and the `ChatService` interface.
- `src/lib/chat/chatService.ts` selects the production service: `createUnavailableChatService()` returns an empty conversation list and rejects send/create with a truthful runtime-unavailable error. It never fabricates assistant responses. `createDefaultChatService()` only chooses the deterministic fixture service in development when `VITE_DROID_PREVIEW=fixtures`.
- `src/lib/chat/fixtureService.ts` is deterministic fixture data used by tests and an explicitly labelled development preview; the UI renders a visible "Fixture preview — deterministic sample data, not a live agent response" banner when active. It is not the production path.
- The UI's optimistic user message and assistant streaming updates are wired through `ChatStreamHandlers`; the Phase 3 Pi adapter can implement `ChatService` without rewriting the components.
- No fake production AI reply, provider call, persistence, Pi runtime, voice, CUA, or settings implementation is claimed.

### 1.4 Tests

- `src/App.test.tsx` — host connecting/error/retry, real shell ready state, conversation list/loading/error/retry, conversation selection, rapid switching stale-response handling, new conversation, sidebar desktop/compact/Escape behavior, compact drawer focus containment/restoration, Enter vs Shift+Enter and repeated-send prevention, message/code copy and clipboard failure feedback, streaming follow/preserve scroll behavior, streaming stop/cancel, send error/retry bound per failed message, conversation-scoped failure isolation, loading-conversation submission guard, concurrent initial-send guard, title synchronization, stop-before-acceptance draft preservation, cancellation target/cleanup/rejection tracking, attachments add/remove/submit, composer draft/attachment preservation on conversation creation failure, active-run cancellation across conversation switching, starter prompts and preview labelling.
- `src/components/Markdown.test.tsx` — Markdown blocks/inline rendering, code-block copy and clipboard failure feedback, unsafe links/raw HTML safety, long messages/list nesting, unmatched-delimiter stress behavior.
- `src/lib/chat/markdown.test.ts` — parser and format helper coverage, including longer code fences containing shorter inner fences.
- `src/lib/chat/chatService.test.ts` — production unavailable-service behavior, default selection, preview streaming/failure/cancellation behavior.
- `src/styles/global.css.test.ts` — responsive empty-state shrink/scroll, message-action contrast opacity, and forced-colors composer focus outline regressions.
- Existing Phase 1 tests remain: `src/lib/ipc.test.ts` and `src/components/ErrorBoundary.test.tsx`.

### 1.5 CodeRabbit review corrections

Commit `5478eb61a78b70863a9dfae51dc784fae2af21c9` addresses all 16 inline CodeRabbit findings on PR #3 plus the review-body cancellation architecture note: compact drawer focus management, streaming scroll following, per-message retry identity, linear-time Markdown inline tokenization, clipboard error feedback, conversation-scoped failures, loading-conversation and concurrent-submission guards, title synchronization, stop-before-acceptance draft safety, turn-scoped cancellation cleanup and cancellation tracking, fixture stream cancellation, code-fence delimiter lengths, responsive empty-state scrolling, copy contrast, and forced-colors composer focus. No finding was rejected; live-provider turn-identity reconciliation beyond the Phase 2 boundary remains explicitly a Phase 3 concern.

## 2. File map

| Path | Purpose |
|---|---|
| `src/App.tsx` | Desktop shell composition, host connection lifecycle, responsive sidebar state. |
| `src/components/Sidebar.tsx` | Conversation sidebar, search, pinned/recent rows, host status, compact drawer close. |
| `src/components/ChatView.tsx` | Chat screen states, message list, runtime notices, error banner, composer placement. |
| `src/components/MessageItem.tsx` | User/assistant message rendering, attachments, copy, streaming/stopped/error states. |
| `src/components/Composer.tsx` | Multiline input, Enter/Shift+Enter, attachments UI, send/stop. |
| `src/components/Markdown.tsx` | Safe Markdown React renderer and code-block copy. |
| `src/components/Icons.tsx`, `DashMark.tsx` | Inline icons and Droid Dash mark. |
| `src/lib/chat/types.ts` | Shared typed chat/domain contracts and `ChatService` boundary. |
| `src/lib/chat/chatService.ts` | Production unavailable service and default selection. |
| `src/lib/chat/fixtureService.ts` | Deterministic preview/test fixture service (non-production). |
| `src/lib/chat/markdown.ts` | Block Markdown parser. |
| `src/lib/chat/format.ts` | Preview/title/sort helpers. |
| `src/lib/chat/clipboard.ts` | Safe clipboard helper. |
| `src/hooks/useChatController.ts` | Conversation/message/send/cancel state controller. |
| `src/hooks/useIsCompact.ts` | < 900 px responsive breakpoint hook. |
| `src/styles/global.css` | Existing design tokens plus Phase 2 layout/chat/responsive styles. |

## 3. Verification evidence

Verification for this branch is executed on GitHub-hosted `windows-2025` runners via the existing `.github/workflows/ci.yml`:
- `Repository checks (Phase 0 baseline)`
- `Detect Windows app sources`
- `Frontend lint, typecheck and unit tests` (`npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`)
- `Rust fmt, clippy and tests`
- `Security and dependency checks`
- `Dependency review (pull requests)`
- `Build Windows x64 NSIS installer` remains skipped because the bundled Pi runtime prerequisites do not exist yet.

Commit `5478eb61a78b70863a9dfae51dc784fae2af21c9` (including the CodeRabbit review corrections and regression tests) passed GitHub Actions run [50625086486](https://github.com/deutche042-ctrl/droid-windows/actions/runs/50625086486) with `Repository checks (Phase 0 baseline)`, `Detect Windows app sources`, `Frontend lint, typecheck and unit tests`, `Rust fmt, clippy and tests`, `Security and dependency checks`, and `Dependency review (pull requests)` all `success`; `Build Windows x64 NSIS installer` was `skipped` (bundled Pi runtime prerequisites absent). This implementation record is committed after that run; the pull request description records the final documentation commit's own GitHub Actions run. Local builds/tests were not run; all validation is on GitHub-hosted infrastructure.

## 4. Known limitations and deferred work

- **No live runtime:** the Pi Agent runtime and real AI replies belong to Phase 3; the production `ChatService` currently reports runtime unavailable.
- **No persistence:** conversations are loaded from the injected service only; `%LOCALAPPDATA%\Droid` storage is a later phase.
- **No full Android parity:** Settings/Account/Know/History/Settings screens, Dash spring animation, interactive pages, live workspace/CUA, voice, notifications and full settings remain later phases/feature-parity work. The feature parity status section in `WINDOWS_FEATURE_PARITY.md` records only the partial features implemented here.
- **Installer and interactive GUI:** the NSIS installer job is skipped until bundled runtime prerequisites exist; no real GUI/WebDriver/CUA test or manual Windows 11 acceptance is claimed.
- **No CodeRabbit approval claimed:** CodeRabbit review of this PR may be manual/gated and must be reported separately.
