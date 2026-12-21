# Canonical document source editing

Date: 2026-12-11. Status: targeted Linux source workflow and the 20-journey
related regression verified. The full [editor program](199-document-editor-program.md)
remains active and incomplete.

## User workflow

**Edit document source** opens the current structured document's original Rove
JSON in a CodeMirror editor. This is an advanced contextual action; ordinary
writing still opens in the block editor and autosaves as before. The dialog shows
the actual document path and reuses source-editor appearance preferences,
highlighting, folding, keyboard undo and localized find/replace controls.

Source text is a draft until **Apply source** or Ctrl/Command-S. Incomplete JSON
is retained through the original Client Store and module owner, rather than
being published as a broken canonical document. The dialog and document tab
identify pending source work; closing the dialog retains the draft and exposes
**Resume source editing**. Download preserves the exact draft text, including an
unfinished document. Unavailable local recovery storage is reported explicitly.

Apply validates JSON, document identity, block identities and the mounted editor
schema, then updates the current document through its existing buffer and guarded
autosave queue. Both same-note panes update. No second filesystem writer or
replacement runtime is introduced. Applying unchanged content only clears the
source draft and does not rewrite the file. The Host owns the updated timestamp;
document ID and creation time cannot be changed through this action.

The source includes all canonical data: title, tags, properties, block IDs,
rich-text marks, table structure, attachment references, opaque extension blocks
and unknown top-level fields. JSON whitespace is not canonical document data.
Applying source does not convert through Markdown or HTML. **Undo source changes**
restores the complete preceding local document, including metadata, while no later
edit has superseded it. Body replacements also enter the normal editor history.

If the canonical content changes while source is being edited, its old draft
cannot overwrite the newer content. The user can download the draft or explicitly
discard it and reload current source. Reload resets source undo history so an old
draft cannot be resurrected under the new baseline. A disk write after Apply is
still guarded by the original filesystem version check and normal conflict UI.

## Ownership and recovery

Source drafts are keyed by stable document ID inside the existing all-draft
recovery record. They retain their original document snapshot independently of
the latest canonical file. Restart reads current files while keeping the source
base and raw text; an unfinished source draft alone never rewrites the document.
Source state is owned before any editor view mounts, so disabling an unopened
module cannot discard it. Original `EditorService` fallback retains undurable
source drafts through a module restart in the same page.

Pending source work must be applied or explicitly discarded before closing,
moving, deleting or replacing its owning document through Save a separate copy.
Normal navigation and editing other documents remain available. Malformed optional
source recovery is kept with a visible error instead of hiding valid drafts.
Recovery admission respects the existing 24-document limit and canonical note
paths. The existing 16 MiB document limit also bounds editable source text.

The default block editor, domain history, attachment services, original Settings,
Cordis lifecycle and native shutdown callback keep their existing ownership.

## Evidence

`tests/document-source-desktop.spec.ts` uses temporary profiles/workspaces and a
real source desktop build. It verifies:

- Applying title, body marks, tags and nested properties while retaining exact
  table data, image references, original image bytes and unknown provider blocks.
- Synchronized same-note panes and full-document source undo, including metadata.
- An unfinished draft surviving actual app restart without a document-file write,
  and its download containing the exact raw source bytes.
- External changes invalidating the old source, explicit reload, and undo not
  recovering the discarded stale text.
- Invalid table schemas and changed document identities being refused without
  altering the original file.
- Search with actual keyboard input and the result visible in the viewport;
  English/dark and Chinese/light source/search controls and compact-window layout.
- No page/console errors or model requests in the passing journey.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-source-tests-03.log` | 75 editor tests pass, including canonical preservation, concurrent edits, complete undo, recovery ownership and malformed/undurable source records |
| `.artifacts/document-source-desktop-01.log` | Reproduces source reload entering undo history and allowing discarded stale content to return |
| `.artifacts/document-source-desktop-02.log` | Reload fix passes; search fixture does not commit the query before testing it; screenshot also exposes unstyled search controls |
| `.artifacts/document-source-desktop-03.log`, `-04.log` | Fixtures incorrectly assume virtualized content is visible and use fill without the search panel's keyup/change commit; viewport assertion retains evidence of the issue |
| `.artifacts/document-source-desktop-05.log` | Complete source journey passes on build 04, including keyboard-committed search and visible match assertion |
| `.artifacts/document-source-regressions-01.log` | 20/20 serial Linux desktop journeys pass, covering canonical source, document foundation/files/library/history/writing/search/views/uploads/shared panes/external changes, the built-in source editor, module composition and terminal/layout behavior |
| `.artifacts/document-source-build-04.log` | Source desktop build passes; existing upstream directive and bundle-size warnings remain |
| `.artifacts/document-source-types-02.log`, `document-source-host-types-01.log`, `document-source-scenario-types-03.log` | Renderer, Host and final desktop-scenario type checks pass |
| `.artifacts/document-source-i18n-03.log` | All 1,625 EN/ZH messages pass |
| `.artifacts/document-source-harness-01.log`, `document-source-shell-01.log`, `document-source-api-01.log`, `document-source-slots-01.log`, `document-source-slot-tests-01.log` | Original integrity, API, 73 Slot contracts and all three Slot scanner tests pass |

Source reload now removes the old history field before installing a fresh one and
marks the replacement as excluded from history. CodeMirror fields/buttons and
search labels now share one scoped stylesheet between the workspace-file editor
and document-source dialog. The search journey uses real keystrokes because
CodeMirror commits panel input on keyup/change; an input-only test fill followed
immediately by Enter tried to navigate the previous empty query. Final screenshots
were visually inspected. Earlier failing evidence remains recorded.

## Remaining requirements

This is canonical structured JSON source access. It does not implement direct
Markdown files, Markdown live preview/editing, automatic source-draft application,
or source-aware merging of a stale raw draft. The existing workspace-file editor
continues to be separate, with its manual-save behavior. Those requirements stay
open rather than being counted as completed by this source view.

The subsequent [metadata and reuse increment](214-document-metadata-and-reuse.md)
adds native metadata controls, templates and reusable fragments. The editor still
needs attachment management, technical content, Agent edits, third-party block
extension points and the other
daily-writing, knowledge, sharing/synchronization and collaboration requirements.
Long-document source parsing/memory, broader accessibility, real OS input methods,
cross-platform behavior and force-termination recovery remain quality work.
