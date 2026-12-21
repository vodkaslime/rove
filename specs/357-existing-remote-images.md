# Existing remote Markdown images

Status: scoped implementation and Linux qualification complete. The complete
three-layer program and all forty requirements remain active and incomplete.

## User contract

Existing inline/reference HTTP(S) images use the same image controls as local
images, including nested prose and visual tables. Their readable placeholders
expose image details and source without silently starting network requests.
Descriptions, captions and dimensions remain editable while a remote destination
is retained. The shared URL input starts with the authored destination; explicit
download previews bytes before Apply replaces this occurrence with a local file.
Cancel retains the original source and imports nothing.
After a successful download, the URL disclosure closes so the preview, image
properties and Apply action remain accessible together. The authored dimensions
constrain the eventual image, not the width of its remote placeholder controls.

Primary Markdown and private structural suggestions use their original source,
history, autosave/draft and attachment queue. An interrupted or failed import
keeps the original remote occurrence, durable provider receipt and retry path.
Retry does not repeat the network download. Shared reference definitions and
other occurrences remain intact. Localized images remain editable and portable
after the remote origin becomes unavailable.

## Existing owners

Extend the original shared Markdown scanner with an explicitly requested media
presentation result. Its remote variant has no local path; file inventories,
retention, exports and attachment references keep the existing local-only API.
The original incremental fragment/definition cache carries this variant through
single-line, multiline and visual-table presentation. The existing media owner
never requests a local lease or assigns a remote URL to a browser image element.

Image editing retains the original parsed occurrence, exact source/history and
captured-target guards. The existing attachment receipt may hold an HTTP(S)
destination instead of a previous local path. Validation uses the original web
address rules; provider bytes, download limits, guarded import and draft recovery
keep their original owners. No new parser, storage, upload queue or runtime is
introduced.

## Table image conversion repair

The independent offline reader exposed a real conversion defect: ordinary image
blocks survived export, but images inside table cells became empty content. The
original Markdown and local attachment bytes were intact. Neither the warning
about lossy conversion nor retaining the original ZIP is an acceptable substitute
for the missing reading content.

The original BlockNote schema now carries a small inline image node in table
cells. Its Client and Host configurations agree. The maintained import pipeline
stages table images as inert inline nodes, retaining mixed text, captions,
descriptions, bounded dimensions and image links. Markdown transclusion restores
original workspace destinations and metadata; uncopied remote images remain
readable text. Native reference discovery, reviewed rewrites and original content
transfer include the image's authored link and attachment. Retention continues to
scan the same document tree.

Presentation uses the original resource context, revision subscription and
leases, releases offscreen bytes, and does not assign remote URLs to images.
The existing exporter stages resource URLs before serialization. Its inline
external hook and ProseMirror table hook share static image markup, because table
serialization bypasses the React external renderer. This fixes the exported HTML
and Markdown through the same maintained conversion pipeline. The node does not
introduce another file format, parser, upload owner or export path. Full native
inline-image authoring controls remain separate unfinished work.

## Acceptance

Verify metadata-only edits, extensionless/queried URLs, ordinary/reference/nested/
linked/multiline/table syntax, exact undo and isolated occurrence replacement.
Verify local inventories exclude remote references and incremental changes switch
between remote and local identities. Refuse stale definitions, unsupported schemes
and credential-bearing addresses.

Real isolated desktop journeys must cover primary and private owners, no implicit
browser/Host network requests, download preview/cancel, real import failure,
durable receipt restart/retry, unchanged shared definitions, one undo/redo, table
localization, EN/ZH dark/light controls, offline restart/private acceptance and
independent exported HTML reading with exact local pixels. Retain prior native,
Markdown, image-editing and multiline/table regressions.

## Retained qualification work

Initial source checks passed 112 of 114 cases. Two older assertions assumed all
remote images were absent from presentation; they now explicitly check the remote
variant while retaining local-only storage enumeration. All 114 cases pass after
that expectation update. An early renderer check used the previous runtime locale
declarations; the subsequent full build and ten engineering checks pass with the
new shared EN/ZH keys.

Desktop run 96 passes nine workflows and retains three failures. The table-media
fixture assumed its first Tab target was Edit image source, omitting the resize
slider and Image details added in earlier increments. Its updated journey checks
all three keyboard targets. Both new remote journeys attempted ordinary app
closure with a deliberately failed attachment import; the existing beforeunload
guard correctly kept those instances open, and the fixtures timed out. The
replacement fixtures use actual isolated process interruption, retaining the
product's close guard. Failure diagnostics, original fixture source and process
cleanup evidence remain separate from passing qualification.

The same first-run screenshots exposed an unnecessarily tall downloaded-image
form. The URL section now collapses after selecting the downloaded candidate;
desktop checks require Apply to be visible after downloading in both languages.

This increment does not automatically download every image on paste/import or
opening a note, add authenticated downloads, introduce remote Wiki/HTML image
syntax, or complete advanced media composition and broader platform/quality
acceptance.

Desktop runs 97 and 98 retain the intermediate fixture corrections and actual
reading-copy failure. Run 98 passes the corrected table-media regression while
both new remote workflows reach independent HTML and fail because the second
image is absent. All assertions before that boundary pass; those journeys are
not counted as completed acceptance.

The initial table-image browser conversion check retains eight passing workflows
and two failures. Parsing was fixed, but detached table serialization still used
the React node's empty static markup. Sharing its static ProseMirror hook repairs
that second boundary. The final source checks pass 149 cases, including native
schema replay, undo/reopen, attachment identity and authored-link rewriting.
Ten browser conversion workflows pass after the repair. Engineering batch 51
retains one test-only callback type mismatch; the explicit parser adapter fixes
it. Builds 76 and 77 have byte-identical compiled outputs, and batch 52 passes all
ten checks. Final-build desktop qualification is recorded below.

## Final scoped qualification

The immutable `.artifacts/existing-remote-image-progress.json` records build 77,
all 661 unchanged captured inputs and 926 matching compiled outputs. Build 76 has
identical compiled outputs; the only subsequent input change is the explicit
callback adapter in the browser conversion fixture. Source batch 06 passes all
149 affected cases. Browser conversion batch 04 passes ten workflows, desktop
run 99 passes all sixteen workflows, and engineering batch 52 passes ten checks.
No participating inputs changed during verification.

Both primary and private journeys verify metadata without a request, prefilling
the original URL, real decoded preview, cancellation before import, deliberate
filesystem import failure, durable receipts, actual SIGKILL, restart and retry
without another download, one undo/redo, unchanged shared definitions and table
localization. Each makes exactly three explicit provider requests and no browser
image requests, with no page errors. Offline restart and private acceptance are
verified before export.

Ten final screenshots were inspected, including both original remote presentations,
downloaded candidates, narrow Chinese controls, independent offline HTML readers
and the application's export preview. Two saved Markdown files match their recorded
bytes. Two retained PNGs match their content-addressed filenames, CRCs, 160 by 80
pixel dimensions and exact RGB content. Each independent HTML export contains both
the ordinary and table image and no remote image source; actual decoded pixels
match. Export previews also decode the table image. Twenty-two earlier immutable
records remain unchanged, and no owned test process remains live.

The broader final-source regressions retain native primary/private details, local
replacement, explicit URL intake, multiline/table media, exact Markdown/HTML/PDF
exports, independent-workspace native portability, embeds and standalone reading
websites. Earlier failures remain retained. The private suggestion editor still
has limited reading space; these images do not establish a complete writing-layout,
native inline-image authoring, accessibility, cross-platform or sustained-use
qualification. The full objective is not complete.
