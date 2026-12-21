# Markdown attachments and local resources

Date: 2026-12-11. Status: scoped Linux workflow verified; full editor program remains active.

This increment advances everyday media handling and local file ownership in
[the full three-layer program](199-document-editor-program.md). Markdown remains
an ordinary file. Original Harness uploads, existing verified asset publication,
the original filesystem, Settings and Cordis module lifetime retain ownership.
No alternate runtime, storage service, model route or shutdown hook is introduced.

## Writing and recovery

In a saved Markdown file, paste a clipboard image, drop files, or choose
**Editor actions → Insert attachments**. The original provider commits the bytes;
`notes.importAsset` publishes immutable originals beneath
`Notes/assets/<sha256>/<filename>`. The editor inserts escaped portable relative
image/file links at the captured position, through ordinary undo and autosave.
An unnamed source buffer still requires its first destination.

Each import belongs to its original buffer. Text edits map its position while the
upload runs, even when another file is open. Multiple imports retain selection
order. Insertions use CodeMirror text lines and the existing exact-source layer,
preserving BOM and untouched mixed endings. A drop at position zero inserts after
the BOM, keeping the signature at byte zero. Undo removes a completed link without
reuploading or resurrecting its completed import.

Only original-provider receipts are serialized in the existing recovery store.
Failures after acknowledgment resume without retaining a browser File or requiring
another upload. Before acknowledgment the user must reselect the file. Deleted
positions retain their receipt and require an explicit **Insert at caret** action.
Cancellation prevents late insertion. Close/discard/Save As cannot silently abandon
or retarget a pending import. Module disposal drains admitted work through the
existing lifecycle; outside writes still use the original conflict checks.
This does not establish arbitrary process-kill or power-loss durability.

## Discovery and use

**Document attachments** is available in both native and source menus. Inventory
includes saved Markdown, loaded source drafts and existing native document/history/
Trash uses. It discovers inline/reference images, links, linked thumbnails and Wiki
media embeds, excluding code, HTML, frontmatter and remote URLs. PDF Wiki page
fragments identify their original PDF. Exact source passages support **Used in**
navigation across formats.

Managed assets retain `rove-asset:` addresses; other contained workspace resources
use `rove-file:` addresses in the UI. Markdown itself contains relative links.
The bounded `files.resource` route uses original filesystem chunk reads,
containment and version checks. The image-only `files.asset` contract is retained.
Attachment details provide images, local audio/video playback, exact downloads and
PDF preview through the original reader. Ctrl/Command-click on a non-text resource
opens its details; known text/code targets continue opening in the source editor.
Inline image failures expose retry and original-image controls. Managed repair
refreshes mounted source images without rewriting text or replacing undo history.
Integrity/repair controls apply only to managed immutable assets.

## Verification and retained failures

Domain workflows exercise mapped origin, exact bytes and lines, undo/redo, BOM,
deleted positions, cancellation, close/Save As guards, acknowledgment recovery,
reselection, stale pickers, size failure/retry, stopping, outside writes and the
real Host inventory and resource route. Parser checks cover source offsets,
reference images, linked thumbnails, Wiki fragments, Unicode and URI punctuation.

The Linux desktop journey uses a temporary profile/workspace, the actual provider,
file chooser and system clipboard, restoring the original clipboard afterward.
It verifies decoded clipboard pixels, imported/downloaded bytes, automatic saves,
delayed uploads across navigation/module restart, shared native/Markdown uses,
WAV/VP8 playback, PDF pixels, missing-image repair and app restart. File drops are
handler events; real file-manager OS drag/drop is not established by that fixture.

Failures retained in the logs:

- Initial parser checks found missed linked thumbnails and PDF fragments treated
  as filenames. Both were fixed.
- The first Host route run used an older built editor package and reported a
  missing method; it passes after the desktop package build.
- Desktop attempt 01 read a download before completion; the corrected fixture
  waits for publication and compares all original bytes.
- Screenshot review exposed bare newline control characters in CRLF input.
  Insertions now use `Text.of`, with a regression for actual editor line counts.
- Attempt 02 exposed the omitted native attachment menu entry. Both surfaces now
  share the action.
- Attempt 03 exposed insertion before the BOM moving the signature into the body
  and hiding the heading. Build 03 and a dedicated domain test include the fix.
- The first broader regression passed 16/17 journeys. Mixed-library navigation
  raised a CodeMirror transaction-state error; the stronger remount fixture
  reproduced it in one of three runs. Its stack traces asynchronous completion
  acceptance into a detached view's dispatcher. Build 04 admits a view callback
  only while that view is still current and the module accepts user edits. No
  vendor code is patched. Final stress/regression qualification is recorded below.

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/document-markdown-resources-tests-02.log` | 134/134 editor tests before the final newline/BOM changes |
| `.artifacts/document-markdown-resources-tests-final.log` | 136/136 editor tests before the final BOM safeguard |
| `.artifacts/document-markdown-resources-tests-04.log` | All 12 targeted workflows pass with the BOM safeguard |
| `.artifacts/document-markdown-resources-tests-final-03.log` | Final 137/137 editor domain tests pass after the view-ownership fix |
| `.artifacts/document-markdown-resources-host-test-02.log` | Original Host route test passes, including binary chunks and containment; image-only checks retained |
| `.artifacts/document-markdown-resources-build-03.log` | Source desktop build passes; existing upstream/bundle-size warnings remain |
| `.artifacts/document-markdown-resources-build-04.log` | Final source build includes detached-view callback ownership |
| `.artifacts/document-markdown-resources-desktop-04.log` | Scoped desktop journey passes on build 03, including actual media and cross-format navigation |
| `.artifacts/document-markdown-resources-desktop-05.log` | Both mixed-library and strengthened attachment journeys pass on build 03; the latter adds user-driven recovery after deleting an insertion point. This does not supersede the intermittent detached-view error |
| `.artifacts/document-markdown-resources-regressions-01.log`, `document-markdown-resources-state-reproduction-01.log` | Failing evidence: 16/17 regressions and 2/3 remount repetitions before the view-ownership fix |
| `.artifacts/document-markdown-resources-state-final.log` | All three strengthened mixed-library repetitions pass on build 04, with ten focused source/native remount cycles in each journey |
| `.artifacts/document-markdown-resources-regressions-final.log` | All 18 affected desktop journeys pass on final build 04 in 7.3 minutes: Markdown resources/files/links/properties, mixed library, native attachments/media/uploads/portability/writing and original editor/module workflows |
| `.artifacts/document-markdown-resources-types-final.log`, `document-markdown-resources-host-types-final.log`, `document-markdown-resources-test-types-final-02.log` | Renderer, Host and new domain test types pass |
| `.artifacts/document-markdown-resources-types-final-02.log`, `document-markdown-resources-scenario-types-final-02.log` | Final renderer and strengthened desktop scenario types pass |
| `.artifacts/document-markdown-resources-i18n-final.log` | 1,823 English/Chinese messages and 191 owned sources pass |
| `.artifacts/document-markdown-resources-harness-01.log`, `document-markdown-resources-shell-01.log`, `document-markdown-resources-api-01.log`, `document-markdown-resources-slots-01.log`, `document-markdown-resources-slot-tests-01.log` | Original integrity, API freshness, 73 Slot contracts and three Slot tests pass |

Dark/wide and Chinese/light/520-pixel screenshots in
`.artifacts/document-markdown-resources-desktop/` were regenerated and visually
inspected on final build 04. All test sessions completed normally before further
builds. This is source-build evidence, not a claim about the user's existing window.
No daily profiles, prepared/frozen releases or managed runtime were changed.
No model inference was performed.

## Remaining program work

Reference-style/Wiki inventory does not establish inline rendering parity.
Inline audio/video/PDF embeds, advanced image layout and remote media remain open.
Inline image label decoding still uses the earlier lightweight presentation path;
escaped image labels need parser-based accessible text as part of that parity work.
Loaded drafts do not cover other windows/apps or every recoverable Markdown draft;
an unseen generic file referenced only by an unsaved draft remains unobserved until
saved. No inventory result authorizes deletion. Markdown move/rename link rewriting,
linked-note migration, portable packages and history-aware cleanup remain open.

General crash durability, actual OS input/drag/drop, codecs/platforms, long media,
accessibility and library performance require additional evidence. Independent
source panes, rich history/interoperability, structured Agent APIs, independently
provided blocks, terminal snapshots/live content, synchronization, publication and
collaboration remain part of the unchanged full objective.
