# Portable Markdown exports

Date: 2026-12-12. Status: scoped Linux implementation and acceptance complete.
The complete three-layer editor program remains active and incomplete.

## User workflow

Ordinary Markdown uses the same contextual **Export document** entry as native
documents. Markdown packages preserve the captured source, including frontmatter,
BOM and individual line endings, at its original relative location under `files/`.
Local attachments keep their relative locations so authored resource links work
after extraction. HTML packages add an independent reading copy; PDF uses the
original desktop print owner and layout options. Neither operation saves a manual
draft or modifies the original file, its undo history or its attachments.

HTML/PDF previews show a captured reading representation, conversion details and
explicit missing/reference limitations. Embedded content is captured through the
existing Markdown/native reference reader. Missing assets prevent a package;
render limits must never silently truncate a successful reading copy. Linked-note
collections, cross-device synchronization and collaboration remain in the full
program and are not implied by a single-document export.

The original Cordis module, editor buffer, filesystem, resource leases, PDF bridge
and authorization remain authoritative. Source changes, late external writes,
changed embedded sources, cancellation and module stop invalidate pending exports.
An export must complete through an explicit download and open outside Rove.

## Representation and import

- The ZIP manifest identifies the original Markdown at `files/<workspace path>`.
  Attachments retain their relative workspace positions. It is a single-document
  package, not a linked-library migration. Raw HTML/frontmatter resource references
  are explicitly excluded; reading expansion limits refuse rather than truncate.
- HTML has an independent, script-free reading copy with visible audio/video
  controls, original attachment hyperlinks, formulas and static diagrams. Its
  title follows the authored Markdown instead of adding a duplicate heading.
- PDF uses the existing desktop print owner. Its preview converts audio/video to
  text references and explains that their bytes are not embedded. Source/package
  exports remain available when users need the original attachments.
- Import is available from both editor surfaces. ZIP import converts its declared
  Markdown rather than choosing between the source and generated HTML page.
  The existing Markdown parser handles reference/Wiki images, audio/video,
  technical content and raw HTML as code. Parsed frontmatter becomes native tags
  and properties. Conversion warnings remain visible; native conversion does not
  claim exact Markdown syntax preservation.
- Embedded notes absent from the package remain readable authored references;
  they are not misclassified as missing images. Their captured passages are in
  the HTML reading copy. Linked-note migration remains a program requirement.
- Imported attachment hyperlinks use managed local attachment URLs. Original
  attachment storage, inventory, history and export retain their bytes; pointer,
  keyboard and hover actions use the original attachment preview service.
- A failed or cancelled preparation releases frozen preview resources. Closing
  the panel or stopping the editor invalidates pending work and releases leases.
  Source edits, external writes and changed embedded/attachment reads prevent a
  download. Export never forces a manual draft to disk or consumes its undo.

## Acceptance

- Exact source bytes, actual local attachments, reference/Wiki images, audio/video,
  PDF/file links, text formatting, tables, formulas and diagrams.
- An extracted Markdown package opens in a separate workspace with working local
  assets; HTML opens without a Rove preload and PDF is independently inspected.
- Native export remains available; Markdown exporters supplied by modules remain
  discoverable beside built-in formats.
- Manual draft export does not save the source; subsequent ordinary undo works.
- Changed source/embedded documents, missing or changed assets, cancellation,
  module/application restart, read-only source and original resource policy.
- Compact EN/ZH dark/light and narrow presentation, real pointer/keyboard journeys,
  screenshots, console errors and final-file assertions.
- Domain tests, renderer/Host/scenario types, locales, original integrity/API/Slot
  gates and affected desktop regressions.

All verification uses temporary profiles and workspaces. This increment requires
no model inference and does not change daily settings or prepared releases.

## Verification

The first focused run failed 8/10 tests because the fixture did not await the
original filesystem's asynchronous path resolver and omitted the read bound.
The corrected fixture opens the actual file before export; focused run 02 passes
10/10 tests, and run 04 passes 11/11 including failed-preview cleanup and retry.
The integrated run 03 passes all 312 tests before the later import/link changes
and additional cleanup test. Run 05 subsequently passes all 313 editor tests on
the build-08 product source. Build 09 changes only standalone-video width in the
export stylesheet; no later behavioral implementation changes are made.

Desktop attempts are retained in `.artifacts/markdown-export-desktop-01.log`
through `-07.log`. They caught fixture assumptions about multiline browser input,
multiple status elements and virtualized source content, plus actual missing
Markdown import entry, incomplete reference-image/media import and temporary
serializer media loads blocked by the original CSP. Screenshot inspection also
caught duplicate headings and missing standalone playback controls. These issues
were repaired without relaxing the CSP, source guards or attachment checks.

Build 08 contains the inert media serialization and PDF reading-preview
adjustments. Its complete journey passes in
`.artifacts/markdown-export-desktop-08.log`, with exact source and five original
assets, independent HTML, PDF content/image pixels, extracted Markdown and native
reimport/reexport. All 313 editor tests pass in
`.artifacts/markdown-export-domain-05.log`. These results do not establish general
Notion/Obsidian usability or acceptance of the full program.

The serial build-08 regression run has finished: 18 of 21 cases pass in
`.artifacts/markdown-export-regressions-01.log`. The two clipboard fixtures fail
while backing up an empty private clipboard, before their clipboard assertions;
they construct a `ClipboardItem` without a MIME type. The Markdown-reference
journey expects retained content after deleting a source immediately after
switching back to its containing note, but receives the never-loaded-source
message. The fixture now waits for the returned note's preview to display its
content before deleting its source. Empty clipboard entries are omitted from the
backup, matching the existing writing fixtures. Actual copy/paste, source-loss,
last-displayed-content and remount assertions remain intact. All three journeys
pass in the final build-09 run. Initial contexts and screenshots are retained in
`.artifacts/markdown-export-regression-failures-01/`.

Desktop attempt 09 clicks the native video's seek-bar row rather than its play
button. The corrected pointer journey captures the visible controls and clicks
the play row; audio/video time must advance without calling `play()` on the
independent HTML consumer. Attempt 10 passes playback and read-only exports, then
invalidates a new preview by changing source permissions just before opening it.
The original filesystem version includes this external change. The fixture now
keeps the source read-only until the intentional outside-write refusal step.
Both failed logs and timestamped artifacts remain, along with copied error
contexts under `markdown-export-playback-failure-09` and
`markdown-export-permissions-failure-10`. No guards or assertions are weakened.

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/markdown-export-build-09.log` | Final desktop build passes. Exported videos without an authored width now use a usable, responsive width; authored widths remain intact |
| `.artifacts/markdown-export-domain-05.log` | All 313 editor tests pass on the final behavioral source, before the export-only CSS rule |
| `.artifacts/markdown-export-final-01.log` | All six final build-09 Linux journeys pass: complete Markdown export, native links, media, portability, Markdown references and resources. This resolves all three earlier regression failures and covers both export surfaces affected by the final CSS |
| `.artifacts/markdown-export-desktop/evidence.json` | Exact source and five original assets, independent HTML, PDF, extracted Markdown and native reimport/reexport; 22,720 green PDF pixels; application page/console error arrays are empty |
| `.artifacts/markdown-export-desktop/` | Final dark export preview, independent HTML, PDF, actual 520 px Chinese/light window and imported-media screenshots were inspected. Both independent audio/video controls are exercised by pointer; imported native players load and advance |
| `.artifacts/markdown-export-desktop-build-08/` | Earlier successful files and screenshots preserved separately; final presentation evidence does not rely on those older images |
| `.artifacts/markdown-export-scenario-types-10.log` | Final export scenario and all three repaired regression fixtures type-check |
| `.artifacts/markdown-export-renderer-types-04.log`, `.artifacts/markdown-export-host-types-01.log` | Renderer and Host types pass on unchanged behavioral source |
| `.artifacts/markdown-export-verify-i18n-02.log` | All 2,270 English/Chinese messages and owned UI copy checks pass; later changes add no product copy |
| `.artifacts/markdown-export-verify-harness-01.log`, `markdown-export-verify-shell-01.log`, `markdown-export-verify-api-01.log`, `markdown-export-verify-slots-01.log`, `markdown-export-test-slots-01.log` | Original Harness/shell integrity, API freshness, 73 Slot contracts and Slot tests pass; no subsequent changes affect these owners |

Together, the 18 passing build-08 regression cases and targeted build-09 reruns
provide passing evidence for all 21 affected regression cases. They are not a
claim that all 21 were rerun on build 09. The final six-case run also includes the
strengthened export journey. Verification uses private Linux desktop sessions,
temporary profiles and workspaces, actual downloaded files and real media
playback. No model inference, daily-profile changes or frozen-release changes
are involved.

This accepts the scoped single-document workflow. Linked-note collections,
broader external-app/codec/platform qualification, synchronization, collaboration
and the remaining three-layer requirements stay open. The full program remains
active and incomplete.
