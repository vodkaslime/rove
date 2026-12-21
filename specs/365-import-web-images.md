# Locally owned images during file import

Status: scoped implementation and Linux desktop qualification complete. The
complete three-layer program remains active and incomplete.

## User contract

The original Import document panel identifies HTTP(S) images in single native,
Markdown and HTML documents, Markdown file/folder/ZIP collections and linked
document packages. A contextual Download remote images action explicitly prepares
local copies before import. Selecting or reviewing files makes no network request.
No document or attachment is published until the original Import action.
Unprepared remote block images use readable preview-only placeholders instead
of broken browser image icons. Downloaded images use the original local resource
lease interface, including inline table images.

Repeated URLs share one download. Failed preparations retain successful temporary
files for retry; cancellation reaches the original Host request and late results
cannot replace a dismissed or changed selection. Users can instead retain the
original online links and continue importing. Successful preparation uses the
original attachment importer or resumable bundle publication, with no new Host,
transport, persistent queue or document format.

Only actual body images change. Alternative text, captions, image dimensions,
table content, ordinary hyperlinks and unrelated module data remain intact.
Markdown collections retain source text, metadata, comments, code and line endings
outside the replaced occurrences. Image references become local inline image
destinations without rewriting shared reference definitions used by hyperlinks.
Collections include downloaded files under a collision-free relative folder;
native documents use original managed attachment paths after publication.

Downloads inherit original anonymous HTTP/proxy policy, decoder/type limits,
per-image size bounds and cancellation. An import retains the original 64 MiB
transfer bound and supports at most 256 distinct remote image URLs per preparation.
The selected source files remain unchanged. Authentication-dependent images,
lazy HTML sources, raw HTML inside Markdown, historical discussion images and
remote audio/video retain their separate boundaries.

## Acceptance

Exercise actual native, HTML, Markdown and collection import through the desktop:
no implicit request, repeated-image deduplication, partial failure/retry, cancel,
late result refusal, unchanged original files, narrow EN/ZH presentation, local
publication, exact image bytes, preserved links/metadata, offline restart and
subsequent editing/autosave. Existing ordinary/Word/collection/package imports and
web-image download workflows must retain their behavior. Inspect final screenshots
and saved files independently. Record exact builds and all failed runs.

## Implementation and qualification

The original transfer panel owns preparation, progress, cancellation and the
dialog-local retry cache. `import-web-images.ts` discovers actual image occurrences
and uses `DocumentSession.fetchWebImage`; it introduces no transport or persistent
storage owner. Single-document candidates use staged original `rove-file:` URLs
resolved exclusively by `ImportResources`. The original importer replaces them
with managed attachments only when the user imports. Collection images use
collision-free relative paths and original checked bundle encoding/publication.

Markdown collection edits reuse the original occurrence editor, CodeMirror source
preservation and shared-reference rules. The ordinary Markdown-to-native importer
now also preserves remote-image descriptions, captions and dimensions. Preview
placeholders only change the read-only representation; selected files, native
module payloads and imported content remain intact.

- Build 105 succeeds. All 43 initial logic/Host cases pass. Run 141 cannot load
  the fixture's root-level `fflate` import; gate 71 passes nine checks and reports
  that fixture dependency plus an optional Electron handle. The fixture uses the
  existing editor-package dependency and established live handle; its type check
  then passes.
- Run 142 passes the collection workflow. Three single-document cases expose an
  unrecognized temporary resource scheme in table-image preview, alongside a
  selector counting ProseMirror separator images. Candidates now use the original
  local resource scheme; the fixture identifies content images. Build 106 captures
  these corrections. All 46 affected logic/Host cases and twelve direct-source
  browser conversion workflows pass. Conversion sources remain unchanged afterward.
- Run 143 passes seven original regressions (Word, ordinary packages, Markdown
  collections and four web-image contexts) and the new collection workflow. The
  other three new workflows stop at a fixture assuming compact JSON formatting;
  the saved ordinary links are intact. The fixture now checks parsed link fields
  and requires the actual post-restart typed text in the local file.
- Run 144 completes all four new workflows and its private desktop records exit
  0. The outer runner exits 143 during cleanup before writing its normal result.
  No owned processes remain; all 345 predecessor evidence files are restored and
  verified. `.artifacts/import-web-images-run-144-cleanup.json` records this
  distinction rather than treating the wrapper termination as a clean run.
- Screenshot inspection identifies broken-image icons before explicit download.
  Build 107 adds readable preview-only placeholders. Run 145 passes all five
  final-build workflows: native, HTML, Markdown and collection image intake plus
  Word import. The other six original regressions retain their build-106 boundary;
  eleven distinct workflows have passing evidence. Gate 73 passes all ten
  renderer/fixture, locale, patch, Harness/API, slot and shell checks.
- The new journeys verify no implicit requests or writes, repeated URL sharing,
  retained successful downloads after partial failure, cancellation/close with
  actual socket termination, unchanged source files, visible EN/ZH controls,
  local publication, exact original image bytes, offline restart and continued
  typing saved automatically. Ordinary links and shared reference definitions
  remain online while the selected image occurrences become local.
- Independent inspection verifies five saved documents, eight exact PNG files
  across thirteen occurrences, original source bytes, retained metadata/code,
  anonymous request headers and exact post-restart saved edits. Six final-build
  screenshots are inspected. All 683 captured inputs and 930 outputs match build
  107. `.artifacts/import-web-images-progress.json` retains evidence hashes and
  thirty unchanged preceding records, including the previous crop artifacts.

This completes explicit body-image localization in supported file imports.
Prepared downloads remain temporary until import, while admitted bundle
publication retains its original resumable journal. Authentication-dependent or
lazy sources, raw HTML inside Markdown, historical discussion images, remote
audio/video, other desktop platforms and full three-layer acceptance remain open.
