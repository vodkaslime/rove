# Document interchange and portable attachments

Date: 2026-12-11. Status: implemented and verified for the scoped Linux workflows below.
The full three-layer document-editor program remains active.

## User workflow

The existing document actions menu offers **Import document** and **Export
document**. Import accepts a Markdown, HTML or `.rove.json` document with its
selected attachments, a ZIP containing one document and its attachments, or a
Rove document package. A text excerpt, attachment count, conversion information
and missing-resource list precede publication. Import always creates a new local
document in the chosen Notes folder. Existing notes are never replaced.
The editor validates that native block data can be loaded before publication;
malformed known blocks are rejected in the preview without changing the source.

Export offers Markdown and HTML representations in a ZIP. Each package contains
`document.md` or `document.html`, `document.rove.json`, `manifest.json`,
`conversion.txt` and ordinary `assets/<digest>/<filename>` files. The converted
document uses relative attachment references. Extract the package before opening
it in another application. HTML includes a title, responsive typography, media
sizing and print styling. It needs no Rove preload or runtime to render.

Both flows currently limit total transfer content to 64 MiB; a source document
is limited to 16 MiB. Imports support one document at a time. Directory entries in ZIP files are accepted; archive paths,
entry counts and declared expansion sizes are checked before decompression, and
no archive entries are extracted to arbitrary filesystem locations.

## Fidelity and boundaries

The versioned structured JSON remains canonical. BlockNote's public
`blocksToMarkdownLossy`, `blocksToHTMLLossy`, `tryParseMarkdownToBlocks` and
`tryParseHTMLToBlocks` provide conversion. Conversion never silently overwrites
the original note. The UI identifies reduced formatting, non-list nesting,
custom blocks, metadata, workspace-local links and remotely hosted media.

Unknown block types become readable text in the converted representation; the
original structured file retains their complete data. Package reimport uses that
structured file and its validated asset manifest, rather than parsing the lossy
representation. It preserves block IDs, properties and tags while allocating a
new document identity. Self-links are remapped to the new identity. Other note
links continue to target their existing workspace identities; this is not a
multi-note link migration system. History, undo and workspace navigation are
not imported. A modified converted file inside a Rove ZIP is not substituted for
its canonical JSON; import that converted file separately to use external edits.

Ordinary Markdown/HTML imports create new structured block data. HTML uses
DOMPurify before parsing; scripts, embedded frames and interactive form controls
are excluded. Remote media remains linked and is not fetched into the package.
Local assets must be supplied: exact relative paths are preferred, with a unique
filename match available for multi-file selections. Ambiguous or missing files
prevent import. Data-URL media is imported through the ordinary attachment flow.

## Ownership and lifecycle

`DocumentSession` imports attachment bytes through the original upload service
and the existing Host attachment repository. It publishes the note only after
all assets succeed. Failure leaves the source import file available and does not
publish a partial note. Imported but unreferenced assets may remain after an
interrupted import; history-aware attachment cleanup is still pending.

Module stopping waits for its owned import work; a stopping session does not
start another asset import or document publication. Export leases original local
attachment resources and releases each lease after collecting bytes. Snapshot
metadata prevents starting an export from a stale preview, and unfinished
attachment receipts block export. Snapshot revisions are rechecked before the
download starts. Export and native package import both verify attachment digests;
modified assets produce an error rather than a broken package. Archive filenames
normalize characters and device names that cannot be extracted on Windows.
New archive/sanitization dependencies are recorded in
`THIRD_PARTY_NOTICES.md`.

Export reads original resource Blobs directly through their leases; it does not
use a CSP-blocked fetch of an object URL. Temporary data-URL placeholders keep
upstream serializers from loading relative or remote images while converting.
Only the final representation substitutes portable destinations. Data-URL
imports are decoded directly before using the original upload service. The
application's content security policy remains unchanged.

## Evidence and discovered failures

| Record | Scope |
| --- | --- |
| `.artifacts/document-portability-tests-03.log` | 59 editor tests pass, including package data preservation, unsafe/oversized archives, attachment failure before note publication, module stop during import and direct Blob leases |
| `.artifacts/document-portability-desktop-06.log` | Markdown/HTML export, independent HTML rendering, separate-workspace reimport, custom data and self-links, corrupt-package rejection, missing attachments, HTML exclusion rules, data-URL images and restart pass |
| `.artifacts/document-portability-regressions-01.log` | 21/21 desktop journeys pass on build 06 across document, media, pane, import/export, source, module and terminal/layout workflows |
| `.artifacts/document-portability-desktop-07.log`, `.artifacts/document-portability-desktop-09.log` | Final targeted journeys pass, including malformed native table rejection before publication, visible selected filenames and the full export/import/restart workflow |
| `.artifacts/document-portability-build-08.log` | Final source desktop build passes; original directive and bundle-size warnings remain |
| `.artifacts/document-portability-types-08.log`, `.artifacts/document-portability-scenario-types-06.log`, `.artifacts/document-portability-host-types-02.log` | Renderer, scenario and Host TypeScript pass |
| `.artifacts/document-portability-i18n-05.log` | 1,548 EN/ZH messages and 169 owned sources verified |
| `.artifacts/document-portability-harness-01.log`, `.artifacts/document-portability-shell-01.log` | Original Harness and shell integrity pass |
| `.artifacts/document-portability-api-01.log`, `.artifacts/document-portability-slots-01.log`, `.artifacts/document-portability-slot-tests-01.log` | API freshness, 73 Slot contracts and 3 Slot scanner tests pass |

Desktop attempt 01 found an export-format select with an ambiguous accessible
name; the control now has an explicit label. Attempt 02 exposed the CSP-blocked
object-URL fetch. Attempt 03 passed independent HTML content/image assertions but
timed out capturing a hidden native window; the test consumer now displays its
window. Its recorded application console also exposed relative image requests
during serialization. Inert placeholders resolve those requests. Attempt 04
passes; attempts 05 and 06 add corrupt packages, embedded images and attachment
digest verification. The dark export dialog, independent HTML consumer and
Chinese/light/narrow dialog screenshots were visually inspected. Attempt 08
adds an import-preview screenshot. That review exposed a native input saying
no file was selected despite a loaded preview; the picker now displays selected
filenames explicitly, including after its native input resets for reselection.
Attempt 09 verifies that presentation and regenerates the reviewed screenshots.

The twenty-one-journey regression precedes the final import-only block validation
and selected-file presentation. Attempt 09 exercises both and the normal transfer
workflow on build 08. These records qualify specific Linux source workflows, not
complete cross-application or packaged-release parity. No model inference,
daily-profile change, frozen release mutation or managed-runtime preparation
is involved.

## Remaining program requirements

This increment does not complete PDF export, direct Markdown source round trips,
external file watching/merge, multi-document imports, cross-workspace linked-note
migration, large streaming archive delivery or synchronization. Import previews
are text excerpts rather than an editable rich-content comparison. Additional
Notion/Obsidian/Word export corpora and full codec/platform qualification remain
required. The broader editor program and its quality requirements stay open.
