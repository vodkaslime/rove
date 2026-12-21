# Memo cards: product research and redesign direction

Research date: 2026-12-18. This document records the research and accepted design.
All three phases are implemented; see [implementation and validation](401-memo-cards-implementation.md).
The automatic-saving direction in this historical research is superseded by
[explicit memo submission](405-memo-explicit-submission.md). Current forms do not
autosave or persist drafts.

## Finding

Rove's first Memos implementation establishes local persistence, recovery,
reminders and module-owned Agent tools. Its visible experience remains a plain
text form above a divided list. Those engineering checks do not establish a
finished memo product.

The user's intended object is a small, recognizable memo card. A single view
should provide a complete loop: capture something, recognize it later, edit it,
organize it lightly, receive its reminder, and recover or export it. A single
view does not require a single column of unformatted text.

## Evidence and scope

The comparison uses upstream repository documentation, official screenshots and
selected source files. It does not claim hands-on testing of installed upstream
apps or every advertised feature. Default-branch documentation can describe
features ahead of a stable release. In particular, NotallyX currently labels its
desktop and cross-platform work as beta/work in progress in its README.

Downloaded reference material and reviewed images are retained locally under
`.artifacts/memo-design-research/`. The upstream links below are the shareable
sources. These products are relevant comparators, not a measured popularity or
usability ranking.

| Product | Observed presentation | Documented capabilities | Most relevant lesson |
| --- | --- | --- | --- |
| [NotallyX](https://github.com/Crustack/NotallyX) | Compact cards containing rich text, image thumbnails, reminder chips and labels; colored cards remain recognizable in dark mode. List and grid are available. | Rich text, images/files/audio, colors, pins, labels, archive, undo/redo, note links, reminders, backup and imports. | A small surface can hold a complete personal memo rather than only a text field. |
| [Quillpad](https://github.com/quillpad/quillpad) | A Keep-like arrangement of differently sized cards; text, images and simple lists coexist. Card color, tags, pins and reminder marks communicate purpose. | Markdown, attachments and voice recordings, pins, tags, archive, reminders, search, file-system sync and ZIP backup. Nextcloud sync is explicitly experimental. | Content and lightweight organization make the overview useful without opening every note. |
| [Memos](https://github.com/usememos/memos) | Official screenshot shows a compact composer and bounded timeline cards. Current list source also supports a responsive multi-column grid and a narrow single-column fallback. | Markdown/block editing, tags, attachments, memo links, web clipping, API and MCP. | Fast capture, consistent reading/editing and reusable connections matter as much as the card border. |
| [Jotty](https://github.com/fccview/jotty) | Desktop overview previews formatted note content inside cards. The inspected editing screenshot shows its Markdown mode; the README also documents a TipTap rich editor. | Rich text/Markdown, file-based data, sharing, encryption, REST API and shortcuts. Current scope also includes advanced task management. | Useful reference for substantial card previews and data portability; its overall navigation and task scope exceed Rove's brief. |

Specific evidence:

- [NotallyX overview screenshot](https://raw.githubusercontent.com/Crustack/NotallyX/main/fastlane/metadata/android/en-US/images/phoneScreenshots/02_ManageAndOrganize.png)
  and [dark screenshot](https://raw.githubusercontent.com/Crustack/NotallyX/main/fastlane/metadata/android/en-US/images/phoneScreenshots/08_DarkMode.png).
- [NotallyX edit actions](https://github.com/Crustack/NotallyX/blob/main/documentation/features/edit-actions.md),
  [reminders](https://github.com/Crustack/NotallyX/blob/main/documentation/features/reminders.md)
  and [backups](https://github.com/Crustack/NotallyX/blob/main/documentation/sync-backups/backups.md).
  Its desktop reminder documentation requires the app to be running, provides an
  in-app fallback and catches missed reminders on reopening. Android background
  alarm support should not be attributed to its desktop version.
- [Quillpad overview screenshot](https://raw.githubusercontent.com/quillpad/quillpad/master/fastlane/metadata/android/en-US/images/phoneScreenshots/1.png)
  and [README feature list](https://github.com/quillpad/quillpad#features).
- [Memos timeline screenshot](https://raw.githubusercontent.com/usememos/.github/refs/heads/main/assets/previews/timeline-dark.png),
  [editor contract](https://github.com/usememos/memos/blob/main/web/src/components/MemoEditor/README.md),
  [list layout](https://github.com/usememos/memos/blob/main/web/src/components/PagedMemoList/PagedMemoList.tsx)
  and [draft persistence hook](https://github.com/usememos/memos/blob/main/web/src/components/MemoEditor/edit/hooks/useAutoSave.ts).
  The editor contract uses the same Markdown editor binding in reading and editing
  modes. Its `useAutoSave` hook preserves drafts; its name alone does not establish
  automatic submission of every draft as a saved server memo.
- [Memos MCP implementation](https://github.com/usememos/memos/blob/main/server/mcp/README.md)
  exposes memo and attachment operations through its existing API. AI access is
  already present in a relevant competitor.
- [Jotty overview](https://raw.githubusercontent.com/fccview/jotty/main/public/app-screenshots/notes-view-dark.png)
  and [documented features](https://github.com/fccview/jotty#features). Its README
  explicitly limits offline PWA support to cached pages and does not claim
  offline create/update/delete.

## Current Rove gaps

| Area | Current implementation | Product requirement |
| --- | --- | --- |
| Recognizable objects | Full-width text rows separated by rules; no card appearance or color. | Bounded cards, distinct content previews, optional restrained color and stable placement. |
| Writing | Native textarea; newly captured content requires Enter/Add, while existing edits autosave. | Consistent automatic saving for new and existing notes; Enter creates a line. Compact rich editing with undo/redo. |
| Reading | The entire text body is an edit button. Markdown, URLs and media have no dedicated rendering. | Selectable text, usable links, rich previews and a clear edit interaction. |
| Content | Plain text and scheduling fields only. | Basic formatting, small checklists, screenshots/images, links and file references. |
| Organization | Date grouping, substring search and recently deleted. | Pin, optional label/color, archive, and search/filter within the same surface. |
| Reminders | Native date/time inputs and a checkbox expand into a form; one reminder instant. | Quick choices, readable chips, snooze and optional recurrence with explicit timezone behavior. |
| Portability | Durable internal JSON and draft recovery; no memo-facing import/export. | User-controlled export/backup and recovery including attachments. |
| Work context | Agent CRUD and application search exist. | Capture selected terminal/editor content with its source; return to that source and reuse a memo from another module. |

The authoritative implementation is in `packages/memo/src/client/view.tsx`,
`memo.css`, `src/schema.ts`, `src/tools.ts` and `src/service.ts`. Existing recovery,
concurrency guards and tool lifecycle should survive the redesign.

## Proposed single-view experience

The home surface is a memo board. A compact capture affordance and search sit
above the cards; the board is the one main view. Optional filters operate on that
same board. There is no additional calendar page, project tree or task board.

### Cards and visual hierarchy

- Use a responsive card arrangement: one readable column in a narrow Rove pane,
  two or more when the actual module width permits. Keep card order and keyboard
  traversal consistent. Do not choose columns from the whole window width.
- Distinguish each card with a quiet surface, a fine border, restrained corners
  and deliberate padding. Default to Rove's theme; optional low-saturation tints
  provide recognition without reducing text contrast. A memo does not need paper
  texture, a folded corner, rotation or a glowing outline.
- Put content first: an optional title, readable body, image preview where
  present, then compact labels or a reminder chip. Avoid an empty metadata row on
  every card. Short notes should remain short cards; large entries get a clear
  expansion affordance rather than an inner scrollbar by default.
- Expose pin and overflow actions on hover or keyboard focus. Keep touch actions
  reachable. Do not turn the whole card into a button: links, selection, media
  and checkboxes need their own interaction semantics.
- Keep pinned notes first. Start with a stable creation order for the remainder;
  autosave or Agent updates must not move the card under the user's cursor.
  Manual ordering can follow after this stable baseline.

### Capture and editing

- The collapsed composer invites writing immediately. Opening it reveals the
  editing surface; titles, labels and dates remain optional.
- Typing meaningful content creates a memo through an idempotent save path.
  Continue saving automatically. Enter inserts a line; an explicit finish action
  or Cmd/Ctrl+Enter collapses editing. Esc closes without silently discarding
  meaningful writing. Define and test empty-note behavior.
- Open a card's editor in the same board context, preserving scroll position,
  filters and return focus. The exact in-place expansion or overlay treatment
  needs a visual prototype; it must not add another navigation destination.
- Support a compact set of rich text primitives: emphasis, links, lists,
  checkboxes and code snippets. Offer Markdown input conventions without making
  source syntax or line numbers the default presentation.
- Reuse suitable parts of Rove's existing editor and attachment infrastructure
  after checking their contracts. Avoid an independent editor/runtime stack for
  this module. Reading and editing should produce consistent content rendering.
- Pasting or dropping a screenshot should create an immediately visible preview
  with durable local storage. Failed uploads and unsaved attachments must remain
  recoverable; a successful text save must not conceal a failed attachment save.

### Light organization and reminders

- Pin, color, label and archive are attributes of a memo. Archive is reversible
  and distinct from deletion. The same board can reveal archived or deleted
  entries through a compact filter/menu; no permanent sidebar is necessary.
- Show optional labels as clickable chips. Use the existing Rove search and
  extend memo filtering rather than creating a second application search system.
- A reminder chip opens concise choices such as later today, tomorrow, next
  week or a custom date/time. Display the chosen instant in understandable terms.
  Add snooze and recurrence without a separate scheduling interface.
- Preserve existing missed-reminder recovery and be explicit about the app's
  running-state requirement. Desktop wake/background alarms are a separate
  capability, not implied by the card redesign.
- Export and backup must include content, metadata and referenced local assets.
  Restoring must not silently overwrite newer notes. Keep recovery history and
  the distinction between archive and trash understandable.

### Agent and module composition

Every introduced field or action must be available through the existing memo
service and Agent tools, with the same revisions and lifecycle as UI mutations.
Examples include pinning, changing a reminder, adding a label and archiving a
memo. Avoid a polished UI whose capabilities the Agent cannot use.

Rove's stronger opportunity is capture and reuse within work already underway:
save selected terminal output, keep an editor excerpt with a source reference,
ask the Agent to summarize it into a memo, and reopen its source later. Source
references need stable identity and a useful fallback when the originating view
or terminal no longer exists. Ordinary capture and retrieval must not require a
model call.

MCP connectivity alone is not a unique advantage: Memos already documents it.
Rove's distinguishing proposition is a personal memo available to the same Agent
and cooperating modules inside the live terminal workspace.

## Recommended implementation order

1. Establish the recognizable memo experience together: card board, compact
   capture, rich reading/editing, new-note autosave, pin/color/archive and image
   paste. Preserve all existing data and recovery behavior.
2. Complete personal recall: labels and filters, reminder presets/snooze/repeat,
   attachment-aware export/import, and clear undo/recovery interactions.
3. Complete Rove-specific composition: source-aware terminal/editor capture,
   source navigation, and Agent parity for all supported card operations.

Acceptance must include actual visual and interaction review at narrow and wide
pane widths, both themes and both languages, empty and populated boards, long
notes and image notes, keyboard and IME use, save failures, concurrent Agent
changes, restart and module disablement. Passing type checks or CRUD tests alone
is not sufficient evidence of product quality.
