# Document editor implementation and acceptance

Opened: 2026-12-10. Accepted: 2026-12-17 within the recorded Linux qualification scope.

The current user-facing capability inventory is maintained in
[the capability audit](200-document-editor-capability-audit.md); the requirements
and historical acceptance boundaries remain below.

Current acceptance: [Three-layer editor acceptance](396-editor-program-acceptance.md)
closes all forty original requirements and their declared proof contracts. The
final full editor suite passes all 1,453 cases; eleven affected desktop workflows,
the complete sustained-media corpus and eleven engineering/type checks pass.
Actual Orca/AT-SPI editor workflows retain their qualified source-bound evidence.
The built-in module keeps integrated preferences, external configuration and the
original Cordis/Harness ownership. Cross-platform, hosted-service, arbitrary
migration and hours-long performance claims remain outside this qualification.

The ledger below is historical. Its statements of remaining work describe each
checkpoint at that time; the current acceptance decision and limits are in 396.
None of its failed or interrupted runs has been rewritten as a pass.

## Historical implementation ledger

Latest quality increment: [Actual editor screen-reader workflows](394-editor-screen-reader.md)
verifies native/Markdown names, native keyboard selection/formatting, table reading,
private suggestion editing, autosave, external comparison and EN/ZH naming with
real Orca/AT-SPI. It fixes unnamed editable surfaces, lost comparison focus and a
retained-table crash on reopening. Both reader workflows and eight affected
Linux desktop workflows pass; all ten engineering gates pass. The remaining
concrete quality qualification from the forty-requirement audit is the bounded
sustained mixed-media corpus in [395](395-editor-sustained-media.md).

Previous correction: [Preserve writing during module view discovery](393-module-view-writing-focus.md)
fixes a controlled regression where a later module view selected itself over the
editor. The original layout API now preserves background selection; explicit Open
still selects the view. Eight distinct Linux workflows, affected types and ten
engineering checks pass, with identical product outputs across the test-only
library-count correction. The forty-requirement functional audit below remains
valid within its recorded build boundaries. Actual editor screen-reader use and
sustained mixed-media measurement remain required for full acceptance.

Latest program audit: [Current-build forty-requirement audit](392-editor-program-current-build-audit.md)
maps all original IDs to implementations and passing functional workflows: 55 distinct
Linux workflows across 38 files, with explicit build-174/175 boundaries. It fixes
cached Markdown opening returning before its original sharing lookup completes;
18 affected cases pass. The baseline full suite passes 1,449/1,450, and two later
full-suite runs were interrupted rather than accepted. Final affected types and
all ten engineering checks pass. Actual editor screen-reader use, sustained
mixed-media measurements and an intermittent startup view-selection observation
remain open. This supersedes older missing-functional-path statements without
accepting the complete program or broad Notion/Obsidian parity. Historical
checkpoint details below retain their own source and qualification boundaries.

Previous scoped increment: [Single Markdown imports](391-single-markdown-import.md)
lets one Markdown file, single-page ZIP or original Markdown package retain source
and selected media through the existing collection/bundle owners. Original Markdown
is the default; native conversion is explicit and remains available after supported
source-mode refusal. Thirty-five affected cases and eight distinct Linux workflows
pass within spec 391's build-172/173/174 boundaries; three affected workflows pass
again on final build 174. Final types and all ten engineering checks pass after
rerunning a renderer check against the completed build. Eight screenshots were
inspected. All forty requirements and complete program acceptance remain open.

Previous scoped increment: [Markdown discovery exclusions](390-markdown-discovery-exclusions.md)
adds exact file/folder exclusions through the original integrated preferences and
external Settings API. Library listing/search omit these paths; native documents,
direct opening, complete reference repair and attachment protection retain their
original scope. Forty-four affected cases, focused types, ten engineering checks
and three distinct Linux desktop workflows pass on unchanged build-171 product
inputs. Spec 390 records the test-only corrections and failed first new workflow.
Six final screenshots were inspected. Full forty-requirement acceptance remains open.

Previous scoped increment: [Quiet Markdown reading](389-markdown-reading-presentation.md)
removes the reading insertion caret/page outline, retains visible keyboard focus,
and places existing image actions beside the image without an empty control row.
Small images keep their pixel width while captions remain readable; remote image
status uses the existing locale dictionary. Forty affected cases, focused types,
ten engineering checks and ten distinct Linux workflows pass within spec 389's
explicit build-167/168/170 boundaries. Nine screenshots were inspected, including
final dark and Chinese/light reading, unavailable images and independent history
focus. Source, media, autosave, undo and recovery retain their original owners.
Broader writing/media quality and complete forty-requirement acceptance remain open.

Previous scoped increment: [Responsive native writing](388-native-writing-response.md)
removes a whole-document deep comparison from the original comment subscription,
using immutable document identity through BlockNote's public selector option.
Original persistence and recovery remain unchanged. All 54 affected cases,
seventeen Linux desktop workflows, focused types and ten engineering checks pass
on build 165. Three unchanged 5,000-passage journeys meet the existing 100 ms p95
target in both formats; native p95 is 72.2–87.0 ms, with the median decreasing
from 101.5 to 76.0 ms. The 2,000-passage journey also meets its 50 ms target.
Six actual screenshots were inspected. This closes the preceding measured native
response gap for this corpus; sustained/media-heavy performance, broader writing
quality and complete forty-requirement acceptance remain open.

Previous scoped increment: [Unobtrusive Markdown block identities](387-markdown-marker-presentation.md)
hides parent-checklist identities and removes identity-only visual gaps through
the original CodeMirror presentation lifecycle. Multiline prose and its paragraph
separator remain visible; keyboard source access, navigation, exact autosave and
undo remain intact. All 54 affected cases, six Linux desktop workflows, focused
types and ten engineering checks pass on build 163. Five marker-workflow screenshots
were inspected. Four additional long-writing journeys preserve content and restart,
but native 5,000-passage input misses the unchanged p95 target in two of three
runs. Spec 388 subsequently closes this measured performance gap; broader writing
quality and full acceptance remain open.

Previous scoped increment: [Mixed content across editor windows](386-mixed-content-window-drops.md)
fixes native dragging that included an untouched next sibling and qualifies mixed
text, images, nested checklists, code and internal links across independent windows.
Native, Markdown source and Live Markdown move/copy preserve references, local media
and exact transfer undo/redo. All 96 affected cases, five distinct Linux desktop
workflows, comprehensive types and ten engineering checks pass within spec 386's
build-160 and test-only correction boundaries. Eight final screenshots were
inspected. Broader mixed selections, presentation polish and full acceptance remain open.

Previous scoped increment: [Live Markdown window drops and unchanged placements](385-live-markdown-window-drops.md)
qualifies same-file visual Markdown move/copy and preserves exact saved content
when native/Markdown content is dropped at its current position. No fake file
write, journal, edit receipt or transfer undo is added; original guards remain.
All 88 affected cases, five distinct Linux desktop workflows, comprehensive types
and ten engineering checks pass within spec 385's build-159 and test-only correction
boundaries. Six final screenshots were inspected. Full program acceptance remains open.

Previous scoped increment: [Reorganize one document across windows](384-same-document-window-drops.md)
extends the original guarded transfer planner and journal to same-file native and
Markdown moves/copies between independent windows. Original identities, copied
self-links, repeated-heading backlinks, media, exact undo and interrupted recovery
have 72 passing affected cases and five distinct Linux desktop workflows within
spec 384's build-157/158 boundaries. Final comprehensive types and ten engineering
gates pass; six final screenshots were inspected. No complete layer or
forty-requirement acceptance is claimed.

Previous scoped increment: [Review and remove retained recipient writing](383-recipient-recovery-removal.md)
adds explicit single-record removal through original browser ownership, exact
snapshot checks and unchanged binary/reading stores. Legacy and unsupported
content remains visible and downloadable. All 53 affected cases, 21 browser
workflows, comprehensive types and ten engineering gates pass on build 155.
Nine desktop recovery workflows pass inside run 178; its interrupted outer
launcher and subsequent evidence restoration remain explicit in spec 383.
Ten actual screenshots were inspected. The full forty-requirement program
remains open.

Previous scoped increment: [Share ordinary Markdown throughout the workspace](382-recipient-source-locations.md)
removes the native-library creation restriction from explicit Markdown invitations
and aligns online/private attachment placement. Root and non-library nested source
files reuse the original sharing, recovery, permission and local-file owners.
All 82 affected cases, ten browser workflows, five desktop workflows, source
types and ten engineering checks pass within spec 382's build-154 boundary.
The full forty-requirement program remains open.

Previous scoped increment: [Review and clean local recipient files](381-recipient-local-file-cleanup.md)
adds explicit reviewed cleanup in the original browser asset store, with retained
writing/reading protection, stale-review checks and atomic deletion. Native media
undo no longer leaves invisible file properties on a paragraph, while unknown
module data and live undo retention remain intact. Spec 381 records the actual
verification boundary. Full recovery-original retention, broader interruption,
platforms and complete forty-requirement acceptance remain open.

Previous scoped increment: [Portable recipient recovery](380-recipient-recovery-packages.md)
adds recovery-package export, preview and original-store restoration with locally
available binaries. Different existing drafts/files are protected; quota failures
can retry, and restored writing remains private until reviewed publication through
a real invitation. Packages preserve the original origin and do not carry grants.
Legacy raw-record identity, private-file cleanup and complete forty-requirement
acceptance remain open. Spec 380 records the actual verification boundary.

Previous scoped increment: [Continue private writing offline](379-recipient-offline-editing.md)
adds cold native/Markdown editing from saved reading copies or original recovery,
original Store autosave, durable private media, exclusive admission and reviewed
reconnection through actual invitation permissions. Older writing wins, including
legacy native recovery. Original files remain available after deleting a reading
snapshot. Raw Markdown capture preserves BOM and newline bytes. Spec 379 records
the precise verification boundary; recovery-file import, private-file cleanup,
verified personal identity and complete forty-requirement acceptance remain open.

Previous scoped increment: [Offline reading copies with shared media](378-recipient-offline-media.md)
adds explicit dated recipient snapshots with original document data and authorized
image/PDF/audio/video/file bytes in browser-local IndexedDB. Original Store recovery
remains the writing owner. Existing preview/conversion/media components reopen
these copies without invitations, including after browser restart and revocation.
Atomic replacement, bounded preparation, responsive cancellation, failure/retry,
exact downloads and confirmed removal are part of this scope. The new control
uses an existing-toolbar disclosure rather than another permanent horizontal row.
Spec 378 records the verification boundary. Cold offline editing/import, broader
delivery and all-layer acceptance remain open.

Previous scoped increment: [HTTPS for document invitations](377-document-sharing-https.md)
adds optional TLS inside the original Harness WebServer and certificate-path /
hostname controls in original desktop sharing settings. Plain LAN editor startup
is refused; loopback HTTP retains its defaults. The original disposer now closes
unfinished TLS handshakes, fixing a reproduced shutdown stall. All 34 affected
cases, two final HTTPS browser journeys, seven original browser regressions,
four desktop workflows, comprehensive/source types and ten gates pass within
spec 377's explicit build/test boundaries. Build 141 matches 736 base inputs,
a separate overlapping 3,721-entry final inventory and 1,185 outputs identical
to build 140; one post-build browser-fixture correction is recorded. Eight final
screenshots were inspected; 42 prior receipts remain intact. Certificate trust
and network setup remain external; same-machine non-loopback tests do not qualify
independent physical devices. Offline attachments/editing, verified identity,
broader quality and full-layer acceptance remain open.

Previous scoped increment: [One browser owner for recipient recovery](376-recipient-recovery-ownership.md)
fixes reproduced private-draft loss when two tabs share an invitation's original
Store identity. Exclusive browser Web Locks precede editor construction; explicit
Close document drains original owners and refuses to discard undurable writing.
The final seven browser workflows, four desktop workflows, 21 affected cases,
comprehensive recipient types and ten gates pass. Final build 137 matches 734
base inputs, a separate overlapping 3,702-entry inventory and 1,185 outputs.
Seven final screenshots show one recovery warning and retained writing/controls;
41 prior receipts remain intact. Browser editing requires a secure context and
Web Locks. Actual ordinary HTTP LAN editing already failed in build 132; clear
failure feedback does not complete secure LAN deployment. Offline attachments,
cold offline editing/import, personal identity and full-layer acceptance remain
open.

Previous scoped increment: [Reopen recipient recovery offline](375-recipient-offline-reopening.md)
prepares a versioned public page cache through the browser's service worker.
Both original local-copy readers work after full browser shutdown/restart with
the real sharing listener stopped. Exact private documents and recovery records
remain downloadable; owner files stay unchanged. All 233 cached entries match
public build bytes. Failed updates keep the old shell and successful updates
wait for open pages. Fifteen domain/Host cases, recipient/worker types, ten gates,
two final desktop workflows and six distinct browser journeys pass within the
checkpoint's explicit build boundaries. Final build 132 matches 732 base inputs,
a separate overlapping 3,699-entry inventory and 1,185 outputs identical to build
131. Six final screenshots were inspected; forty preceding receipts remain intact.
Offline attachments/editing, broader quality and full-layer acceptance remain
open. Secure contexts, prior online preparation and retained browser data are
required; ordinary HTTP LAN addresses explain their offline limitation.

Previous scoped increment: [Continue shared writing after reopening](374-shared-document-reopening.md)
rejoins clean native/Markdown owner buffers through the original live session
at open/restore boundaries. Pending lookup/join holds ordinary saving; recovered
and late-entered private drafts retain original review and recovery controls.
An identical reviewed native merge now adopts the disk version without a
redundant write that could invalidate a peer. Final build 130 passes 124 affected
domain/Host cases, comprehensive types, ten gates and nine desktop workflows.
Exact saved files and ten final screenshots were inspected. Its 728 base inputs,
separate overlapping 3,691-entry inventory and 1,184 outputs match; 39 previous
receipts remain intact. Run 164's passing inner runner and terminated outer
launcher are recorded separately. At that checkpoint, offline cold recipient
loading/attachments, verified identities, broader quality and all full-layer
acceptance remained open.

Previous scoped increment: [Desktop document invitations](373-document-sharing-controls.md)
connects the recipient page to native/Markdown document actions and the original
Settings/WebServer/module lifecycle. Named role/expiry grants, reviewed attachment
access, one-time link copy, revoke/remove and explicit listener controls are usable
in the desktop app. The original owner editor joins when creating an invitation.
Three final Linux desktop workflows, ten gates and comprehensive sharing types
pass on build 127; 24 affected domain/Host cases retain their build-125 boundary.
Final build 127 matches 727 base inputs, a separate overlapping 3,691-entry
standalone/fixture inventory and 1,184 outputs; 38 earlier receipts remain intact.
Six final screenshots were inspected after fixing the attachment checkbox layout
that behavioral tests alone missed. Earlier failures remain in the receipt.
At that checkpoint, owner rejoin after restart/reopening, offline cold
loading/attachments, verified personal identity, wider networks/platforms and
full acceptance remained open.

Previous scoped increment: [Recipient local copies](372-recipient-local-copies.md)
adds invitation-free preview/download of the original browser recovery records.
Revoked and invitation-free reopening retains private native/Markdown writing;
document copies and exact recovery records can be downloaded after the loaded
page goes offline, without HTTP requests, publication or storage mutation.
Seven recovery cases, two complete recipient browser workflows, two original
desktop crash-recovery workflows, ten gates and recipient types pass on build 123.
All 722 base inputs, the separate overlapping 3,685-entry presentation/fixture
inventory and 1,182 outputs match; 37 preceding receipts remain intact. Final
browser run 19 strengthens all-request observation. Desktop run 158 exits normally;
run 157's passing inner tests but terminated outer launcher remain separately
recorded. At that checkpoint, offline cold page loading, attachment binaries,
owner invitation management and full program acceptance remained open.

Previous scoped increment: [Original editors for document recipients](371-document-recipient-editing.md)
composes the original native and Markdown editors, live saving, recovery stores
and authorized media into a single-document invitation page. Browser run 17
passes both formats with three independent contexts each: real typing, owner-file
autosave, read-only enforcement, undo/redo, full page reload and reviewed merging
of retained private drafts with peer changes. Exact five-file uploads, image/PDF
rendering, audio/video playback and revoked-draft downloads pass. All 138 affected
domain/HTTP cases, 32 original Host cases, ten gates, recipient types and five
original Linux desktop workflows pass on build 122. Its 719 base inputs, separate
overlapping 3,683-entry presentation/dependency/fixture inventory and 1,182 outputs
match. Thirty-six preceding receipts remain intact. Earlier browser runs through
16 did not reload the page and qualify only in-memory recovery; their limitations
and other failed attempts remain recorded. At that checkpoint, owner invitation
management, listener lifecycle, offline/unauthenticated reopening, personal identity
and full program acceptance remained open. At that checkpoint the default app
started no guest listener.

Previous scoped increment: [Document collaboration client transport](370-document-collaboration-client.md)
connects original live sessions and resource leases to the document-only carrier,
without new save/retry owners or workspace RPC. Real browser File uploads,
exact downloaded bytes and image decoding pass in two independent contexts;
revocation prevents new reads. All 45 domain/HTTP cases, 32 original Host cases,
ten gates and the strengthened existing local-media desktop workflow pass on
build 120 (712 build inputs, one separate browser fixture, 944 outputs). The
post-transition media checks resolve spec 369's narrow screenshot readiness gap.
Thirty-five earlier receipts remain intact. Initial fixture/type failures and
the corrected close/draining assertion are retained. At that checkpoint,
owner/recipient UI, persistent recipient drafts, full recipient media, personal
identity and wider acceptance remained open; the guest listener was unmounted.

Previous scoped increment: [Authorized collaboration resources](369-document-collaboration-resources.md)
adds owner-reviewed versioned attachment permissions, bounded guest reads and
verified streamed uploads through original storage and the unmounted carrier.
All 36 domain/HTTP cases, 32 original Host cases, ten gates and four existing
trusted-workspace desktop workflows pass on build 118 (709 inputs / 942 outputs).
The receipt preserves 34 previous records. Real media playback is asserted, but
final post-transition screenshots are not settled-playback acceptance. Owner and
recipient interfaces, private recovery, personal identities and independent guest
media/editing acceptance remain open. This does not complete A09 or any layer.

Previous scoped increment: [Document-scoped collaboration access](368-document-collaboration-access.md)
adds durable bounded invitations through original Credentials and module RPC,
role/revocation enforcement inside both original collaboration authorities, and
an unmounted document-only original-WebServer carrier. All 97 domain, 31 Host
and 10 HTTP cases pass. Six existing desktop workflows retain their build-115/116
boundaries; build 117 preserves those runtime outputs and captures 707 inputs and
940 outputs. Ten gates and final comprehensive types pass within the boundaries
recorded in spec 368. Six screenshots, exact recovered files and 33 preserved
prior records qualify this increment. There is no shipped guest listener,
invitation UI or recipient editor yet. At that checkpoint, authorized resources, personal identity
and complete recipient/recovery acceptance remained open; this does not complete
A09, any layer or the full program.

Previous scoped increment: [Recover a new note from retained history](367-retained-history-recovery.md)
adds native/Markdown version browsing, rich previews, exact source downloads and
guarded creation from Document Trash, even after the source disappears. Original
files/media remain; native copies receive new identities/self-links and Markdown
retains exact source outside required relocation spans. All 58 affected
domain/Host cases pass. Six distinct Linux desktop workflows and ten engineering
checks retain their stated build boundaries; both new workflows pass on final
build 114. All 700 inputs and 932 outputs match. Two recovered/reopened documents,
originals/media and six inspected screenshots qualify the scope; 32 prior records
remain unchanged. Earlier failures and the legacy artifact-directory boundary
remain explicit. Broader recovery, writing, delivery and full three-layer
acceptance remain open.

Previous scoped increment: [Retained history locations](366-retained-history-locations.md)
exposes validated native/Markdown histories independently of current note discovery.
The original review, confirmation, journal and recovery mechanisms manage old
copies; an independent default-off setting extends automatic history policy to
all saved locations. All 26 affected domain/Host/settings cases, four Linux desktop
workflows and ten engineering checks pass. Build 108 matches 691 inputs and 930
outputs. Exact moved files/media, reopened writing, protected versions and three
inspected new screenshots qualify the scope; 31 preceding records remain unchanged.
Spec 367 subsequently adds recovery as a new note. Other recovery originals,
broader platforms and complete three-layer acceptance remain open.

Previous scoped increment: [Local images during file import](365-import-web-images.md)
adds explicit image preparation to the original document/collection/package review,
sharing downloads and retaining successful files for retry before original
publication. Normal links, source metadata and selected files remain intact;
preview-only remote placeholders avoid broken image icons. All 46 affected
logic/Host cases, twelve direct-source browser conversions and eleven distinct
Linux desktop workflows have passing evidence. Five workflows and ten checks pass
on final build 107; six original regressions retain their build-106 boundary.
All 683 inputs and 930 outputs match. Five saved documents, eight exact PNGs and
six inspected screenshots qualify the scope; thirty prior records remain intact.
Fixture failures, the table-preview repair and run 144's successful inner desktop
but terminated outer cleanup remain documented. Authenticated/lazy sources,
historical discussion images, broader quality and full program acceptance remain
open.

Previous scoped increment: [Image cropping](364-image-cropping.md) adds shared
pointer/keyboard selection, ratios, reset and exact original-pixel crops through
native/Markdown primary/private image forms, including table images. Temporary
PNG candidates preserve originals until the existing replacement is applied;
metadata, one-step undo, autosave and private isolation remain owned by the
original mechanisms. Cancelled crops restore automatic height changes without
overwriting explicit later edits. All 37 affected logic cases, fourteen final-build
Linux desktop workflows and ten engineering checks pass. Build 104 retains all
680 inputs and 930 outputs. Four exact documents, eight decoded crops and six
inspected screenshots qualify the scope; 29 preceding records remain unchanged.
The earlier selector/type failures, interrupted runner and final metadata fixes
remain documented. Animation, rotation/filters, broader decoding/platform/input
acceptance and the complete three-layer program remain open.

Previous scoped increment: [Portable clipboard from private suggestions](363-private-document-clipboard.md)
shares original native copy/cut, retained resource serialization and complete
selection with private block suggestions. Failed or stale cuts retain the draft;
contextual feedback remains visible and dismissible. All 38 affected logic cases,
six final-build Linux desktop workflows and final fixture types pass; ten prior
engineering checks and the rich-suggestion regression retain their documented
build boundary. Build 101 matches all 674 inputs and 928 outputs. Independent
Chrome/Writer content, original source bytes, media, reopening and three inspected
screenshots qualify this scope. The earlier desktop failure, corrected fixture
predicate and final unbuilt-style discovery remain explicit. Wider interoperability,
platform and writing quality, and full three-layer acceptance remain open.

Previous scoped increment: [Local images from rich browser clipboard content](362-local-web-clipboard.md)
adds automatic HTTP(S) image intake to native and Markdown writing, including
private suggestions. Repeated URLs share one original Host download; ordinary
local attachments retain undo, autosave, recovery and offline reopening. It also
fixes native table images lost during internal copy/paste and Markdown columns
incorrectly sized from image URL length. All 61 affected logic cases, twelve
browser conversions, fourteen final-build Linux desktop workflows and ten
engineering checks pass on build 97. Four exact documents, eight verified local
images and eight inspected screenshots qualify this scope. Product source and
all 928 outputs match; the one post-build runner-only change and 27 unchanged
prior records are recorded. Authenticated/lazy images, general file-import
localization, interruption before durable image storage, broader quality and the
full three-layer goal remain open.

Previous scoped increment: [Native table image clipboard and file drops](361-native-table-image-intake.md)
adds direct image-only clipboard/file-manager intake into primary and private
native cells. One gesture retains one undoable insertion; durable per-image
receipts preserve ordering, retry and restart. It also fixes private receipt
synchronization erasing undo history. All 109 affected source cases, fifteen Linux
desktop workflows and ten engineering checks pass on the recorded build 94
boundary, with a final test-only assertion/type-check correction. Six inspected
screenshots, two exact saved documents, eight verified image files and two offline
HTML exports qualify the scope. Cropping, automatic remote-HTML localization,
non-image inline table attachments, broader platform/input/usability acceptance
and the full three-layer program remain open.

Earlier scoped increment: [Direct native table image resizing](360-native-table-image-resizing.md) adds
pointer preview/commit, Escape cancellation and keyboard sizing to primary and
private inline images. Explicit heights scale, automatic height stays automatic,
and each gesture uses original occurrence guards, undo and local persistence.
It also fixes comment-panel styles overriding private image controls. All 98
affected source cases, ten conversion workflows, fourteen distinct Linux desktop
workflows and ten engineering checks pass within the recorded build boundaries.
One table restart fixture failure is retained and corrected; the complete rerun
and final fixture types pass. Build 90 retains all 667 inputs and 926 outputs,
identical to build 89. Six inspected screenshots, two exact documents, two PNGs,
matching dark/light controls and two independent HTML exports qualify the scope.
Twenty-five earlier records remain unchanged. Native image clipboard/drop intake,
cropping, broader quality and all forty requirements remain open.

Previous scoped increment: [Native table image insertion](359-native-table-image-insertion.md) adds local
and explicit web images directly from primary/private cell menus, including empty,
header and merged cells. Preview, clear, cancellation, failure/retry and bounded
metadata reuse the original image form, upload, history and local saving owners.
One insertion retains the cell's text, links, marks and layout. All 92 affected
source cases, ten browser conversion workflows, fourteen final-build Linux desktop
workflows and ten engineering checks pass within the recorded build 83–86
boundaries; all compiled outputs are identical. Build 86 retains all 665 inputs
and 926 outputs. Eight inspected screenshots, two exact documents, four PNGs and
two independent offline HTML exports qualify the scope. Twenty-four prior records
remain unchanged. Native image clipboard/drop insertion, resize handles/crop,
broader quality and all forty requirements remain open.

Previous scoped increment: [Native table image details](358-native-table-image-details.md) now shares original
viewing, descriptions, captions, bounded width/height, reset and deferred local/URL
replacement between primary documents and private block suggestions. One captured
occurrence changes while adjacent text, links and other images remain intact.
Real upload failure exposed two private-editor lifetime bugs; the existing form
now survives node-view remounts and re-resolves an unchanged table by identity and
captured offset for retry. Original upload, lineage, history and autosave remain
in charge. All 85 source cases, ten browser conversion workflows, fourteen
final-build Linux desktop workflows and ten engineering checks pass on build 82.
All 664 inputs/926 outputs match; eight inspected screenshots, two exact documents,
six verified PNGs, matching primary/private styles and two independent offline
HTML exports qualify this scope. Twenty-three earlier immutable records remain
unchanged. Direct new-image insertion into native cells, resizing handles/cropping,
wider quality and all forty requirements remain open.

Previous scoped increment: [Existing remote Markdown images](357-existing-remote-images.md) now expose
shared image details without an implicit network request. Users can change
metadata, explicitly preview/download the authored URL and replace one occurrence
through original primary/private attachment receipts. Failure, actual interruption,
restart/retry, exact undo and offline acceptance are qualified. The same increment
fixes table images disappearing from converted reading copies: the original
schema, import, transclusion, resource, link and export owners retain inline images
and mixed cell content. All 149 source cases, ten browser conversion workflows,
sixteen final-build Linux desktop workflows and ten engineering checks pass.
Build 77 retains all 661 inputs/926 outputs; ten inspected screenshots, two exact
saved files, two verified PNGs and two independent offline HTML exports qualify
the scope. Twenty-two earlier immutable records remain unchanged. Automatic
paste/import localization, full native table-image authoring, advanced composition
and broader quality remain open. All forty requirements remain active.

Previous scoped increment: [Consistent native image details](356-native-private-image-details.md)
shares original-image viewing, descriptions, captions, names, width and deferred
local/URL replacement between primary native documents and private suggestions.
It preserves exact-block and private-lineage checks while draining admitted
uploads through original teardown. Candidate cancellation imports nothing;
actual oversized file selection shows shared EN/ZH errors. All 84 affected source
cases, ten final-build Linux desktop workflows and ten engineering checks pass.
Build 72 retains all 656 inputs/922 outputs. Six inspected screenshots, matching
primary/private dark/light styles, six exact documents, twelve verified PNGs and
two independent offline exports qualify the scope. Twenty-one earlier immutable
records remain unchanged. Advanced composition, automatic intake of existing
remote syntax and broader quality acceptance remain open. All forty requirements
remain active.

Previous scoped increment: [Explicit web image intake](355-local-web-images.md)
imports direct PNG/JPEG/WebP/GIF URLs through original HTTP/proxy and attachment
owners. Images become local files, with primary/private Markdown previews and
replacement, native image-file-panel intake and primary native replacement.
It also repairs managed-image receipt validation and installs the original
Harness proxy policy during desktop Host bootstrap. All 56 affected source cases,
ten final-build Linux desktop workflows and ten engineering checks pass. Build
66 retains all 654 inputs and 922 compiled outputs. Six inspected screenshots,
four exact final documents, seven verified PNGs and two independent offline HTML
exports are recorded; twenty prior immutable records remain unchanged. Native
private replacement is subsequently qualified in spec 356; automatic localization
of existing remote syntax, advanced composition and broader quality acceptance
remain open. All forty requirements
remain active.

Previous scoped increment: [Local Markdown image replacement](354-markdown-image-replacement.md)
adds file selection, temporary pixel preview, retained details and single-occurrence
replacement through the original attachment receipts. Primary/private imports
retain source/history, retry/cancellation, exact original images and guarded
recovery; competing replacements cannot become implicit insertions. All 86
affected logic cases, nine final-build Linux desktop workflows and ten engineering
checks pass. Build 57 retains all 640 inputs and 920 compiled outputs. Four
inspected screenshots, two exact final documents and four verified PNGs qualify
actual process interruption, no-repeat upload, undo and private acceptance. Remote
images, advanced composition, wider decoder/format/platform/input/accessibility
and sustained-use acceptance remain open. All forty requirements remain active.

Previous scoped increment: [Direct Markdown image authoring](353-markdown-image-authoring.md)
adds shared primary/private image details, alternative text, captions, dimensions,
reset, pointer resizing and keyboard resizing through the original media/source
owners. Individual reference occurrences, Wiki syntax, nested/table content,
exact-byte history, autosave and private recovery remain retained. All 76 affected
logic cases, eight distinct Linux desktop workflows and ten engineering checks
have scoped passing evidence. Four workflows pass on final build 55; final fixture
types and all 639 inputs/920 outputs match. Four inspected screenshots, two exact
final documents, two original PNGs and identical primary/private dialog styles
are recorded. The legacy fixed-directory screenshot overwrite is explicitly
disclosed in spec 353; prior immutable records remain intact. New-file replacement,
remote images, broader quality and all forty program requirements remain open.

Previous scoped increment: [One edit per attachment batch](352-attachment-batch-undo.md)
makes each Markdown file-selection, paste or drop one original history edit.
Primary files and private suggestions prepare ordered members in the existing
queue, retain failures for retry and expose prepared waiting and whole-batch
cancellation. Original native BlockNote batching remains unchanged. All 80
affected logic cases and six distinct Linux desktop workflows pass; the final
two control/recovery journeys include viewport assertions and real isolated
process interruption. Ten engineering checks pass with the recorded declaration
build boundary. All 632 final inputs and 918 compiled outputs match; six inspected
screenshots, four exact final documents and ten media files are retained. Broader
writing/input/platform/accessibility and complete acceptance remain open. All
forty requirements and the complete goal remain active.

Previous scoped increment: [Copy stable passage links](351-copy-passage-links.md)
adds explicit paragraph identity creation and named link copying through the
original Markdown actions and native block menus. Ordinary Markdown paragraphs
receive undoable persisted IDs; headings, existing markers and nested native IDs
are reused. Rich clipboard links paste across both formats and remain usable for
navigation and guided embeds. All 69 affected logic/client cases, seven distinct
Linux desktop workflows and ten engineering checks pass with recorded build
46/47 boundaries. The final menu placement has a repeated full journey plus
renderer/fixture type checks. All 631 final inputs and 918 compiled outputs match;
four inspected screenshots and exact final local bytes are retained. Broader
identity/dialect/interoperability and complete quality acceptance remain open.
All forty requirements and the complete goal remain active.

Previous scoped increment: [Guided document embeds](350-guided-document-embeds.md)
adds shared document/heading/block insertion, guided editing/removal and rich local
previews to primary Markdown and private suggestions. Original source, histories,
autosave, durable drafts and guarded navigation remain the owners. Browser modal
closure preserves the captured cursor; indented slash requests consume their exact
receipts. All 161 affected logic/Host cases, ten engineering checks and final
fixture types pass. Seven distinct Linux desktop workflows retain passing evidence
across builds 38/40, with the strengthened new journey and original content
insertion passing on final build 40. All 626 final inputs and 918 compiled outputs
match. Actual saved acceptance/body/undo, private restart, media pixels and source
bytes are checked independently; earlier failures and test corrections remain
retained. Arbitrary Markdown paragraph identities and broader quality acceptance
remain open. All forty requirements and the complete goal remain active.

Previous scoped increment: [Guided passage linking](349-guided-passage-linking.md)
shares mixed-library document and existing-passage selection across primary
Markdown and private suggestions. Users can choose headings, named Markdown
paragraphs and native nested blocks through original guarded reads and navigation
identities. Changed sources require explicit reselection; choosing never writes
the referenced document. All 80 affected logic/Host cases, five final-build Linux
desktop workflows and ten engineering checks pass. Build 34 retains all 622
captured inputs and 918 matching outputs. Actual duplicate-heading navigation,
native block selection, private isolation/restart/acceptance, autosave/undo and
three inspected EN/ZH dark/light screenshots are recorded. Arbitrary Markdown
anchor creation, guided embed authoring and broader quality acceptance remain
open. All forty requirements and the complete goal remain active.

Previous scoped increment: [Rich table link authoring](348-rich-table-link-authoring.md)
retains styled labels through insertion, retargeting, Wiki/Markdown conversion
and removal in primary files and private suggestions. Both contexts share text,
destination and format controls; the private form now preserves Wiki intent,
checks captured ownership and offers remove/cancel with focus restoration. All 75
affected logic/Host cases, four final-build Linux desktop workflows and ten
engineering checks pass. Build 33 retains 617 of 618 captured inputs, one documented
test-only restart correction and 918 matching outputs. Four inspected screenshots,
actual autosave/undo, private draft isolation, restart and independent review are
recorded. Unsupported Wiki alias syntax, private document-search parity and broader
interoperability/platform/accessibility acceptance remain open. All forty
requirements and the complete goal remain active.

Previous scoped increment: [Portable bundle link presentation](347-portable-bundle-link-presentation.md)
preserves visible ordinary Wiki names while importing explicit relative document
destinations through the original bundle and exact-source owners. Authored rich
aliases, fragments, table separators, media and canonical native identity mapping
remain retained. All 71 affected logic/Host cases, six final-build Linux desktop
workflows and ten engineering checks pass. Build 31 retains all 617 captured
inputs and 918 matching outputs. Four inspected screenshots and actual folder
relocation into a third workspace qualify ordinary relative links, same-name
isolation, media bytes, autosave/undo and restart. Canonical native/resource
portability and broader external-app/dialect/platform acceptance remain open.
All forty requirements and the complete goal remain active.

Previous scoped increment: [Table links across the library](346-table-links-across-library.md)
unifies GFM link indexing and exact destination rewrites through the original
backlink, move, collection and bundle owners. Table aliases no longer acquire a
delimiter backslash in their destination; newly added labels remain inside their
cell. Backlink entries display individual readable labels instead of repeated
raw cells. All 104 affected logic/Host cases, seven distinct final-build Linux
desktop workflows and ten engineering checks pass. Build 30 retains 615 of 616
captured inputs, one documented test-only restart correction and 918 matching
outputs. Four inspected screenshots, exact local/imported bytes and the prior
evidence chain remain recorded. Broader dialect, interoperability, platform and
sustained-use acceptance remain open. All forty requirements and the full goal
remain active.

Previous scoped increment: [Usable Markdown table links](345-usable-markdown-table-links.md)
connects rich, reference and Wiki links through the original primary/private
navigation and media owners. It removes anonymous media spacing and keeps pointer
activation and keyboard formatting stable. Real desktop failures also led to
fixes for native multiline input in CRLF files, Host inspection of private-only
attachments, and private undo retained through navigation. All 118 affected
logic/Host cases, thirteen distinct final-build Linux workflows and ten engineering
checks pass within the exact run boundaries in spec 345. Build 28 retains 610 of
611 captured inputs, one documented test-only retention assertion correction and
918 matching outputs. Four inspected screenshots, exact bytes, failure logs and
the preceding immutable evidence chain remain recorded. Private undo is
session-local; broader format, platform, accessibility and sustained-use acceptance
remain open. All forty requirements and the complete goal remain active.

Previous scoped increment: [Native file intake into Markdown tables](344-native-markdown-table-intake.md)
qualifies actual Nautilus/XTest mixed-file drops into primary and private visual
cells. The original queue now embeds imported PDFs and separates adjacent cell
links without changing authored whitespace or table rows. All 75 affected logic
cases, eight distinct final-build Linux desktop workflows and ten engineering
checks pass. Build 22 retains 608 of 609 captured inputs, one documented
test-only selection correction and 918 matching outputs. Six inspected
screenshots, exact imported bytes, donor removal, app restart, private isolation,
per-file history and whole-document suggestion undo retain scoped evidence.
The immutable native-table intake record preserves earlier failures and original
evidence. Single-step batch undo, media spacing, wider input/platform coverage
and complete three-layer acceptance remain open. All forty requirements remain
active; this checkpoint does not complete spec 343 or the full program.

In progress: [Continuous editor presentation](343-continuous-editor-presentation.md)
retains original Markdown fields, media, table inputs and technical workers during
appearance changes in primary, split and private editors. Its reading-restoration
stage now keeps offscreen caret-heading geometry stable, retains explicit targets
through the original CodeMirror measurement cycle and observes pane relocation
through the original source-scroll owner. Build 09 passes 31 affected logic cases,
two browser regressions that previously failed, seven desktop workflows and ten
gates. Both panes retain identical passage offsets through module/app restart.
Earlier failures and the immutable appearance record remain preserved; the new
reading progress record qualifies this scoped fix. Incremental locale updates now
retain the original CodeMirror owners and refresh search, completion, dialogs,
folding and special-character labels through explicit opt-in dependency patches.
The Markdown comment Composer also retains its original rich/private editors
while updating the BlockNote dictionary and placeholder extension. The scoped
localization record retains 85 logic cases, ten browser cases, twelve distinct
desktop workflows and ten passing gates on the unchanged build-13 executable,
with one explicitly recorded test-only correction. The subsequent implementation
retains actual application slash/Wiki completion sources and translates their
open labels in place. Private Markdown suggestions also reuse the original inline
PDF reader through independent mounts. Its scoped completion/PDF record has 63
passing logic cases, ten ESM/CommonJS browser cases, thirteen final-build Linux
desktop workflows and ten gates. Build 16 retains 602 unchanged inputs, 918
matching outputs and four inspected screenshots; earlier fixture failures remain
explicit. The full matrix, whole increment and three-layer goal remain incomplete.
All forty requirements remain active; spec 343 records the scoped evidence and
limits.

Its subsequent menu-layout stage corrects constrained private popup space,
overridden list styling, lost selected-option visibility after resizing and stale
tooltips after viewport reentry through the original CodeMirror owners. Sixteen
browser cases, ten final-build Linux desktop workflows and ten checks pass. Build
19 retains 603 of 604 unchanged inputs, one erased browser-test type clarification,
918 matching outputs and five inspected screenshots. The scoped record preserves
the reproduced failures; complete three-layer acceptance remains open.

The following discussion-chrome stage removes redundant empty-state controls
while retaining storage disclosure, saved-draft/error status and original native/
Markdown editors. A new split-media journey covers independent video, web-player
and PDF controls, source disposal and surviving panes. A narrow localized-menu
regression is fixed through the original tooltip measurement API. All ten
final-build Linux desktop workflows and ten engineering checks pass. Build 21
retains all 605 captured inputs, 918 matching outputs and five inspected
screenshots. Spec 343 and the scoped split/discussion record preserve the failed
runs and qualification boundary; the full presentation matrix and all forty
original requirements remain open.

Previous completed increment: [Nested Markdown writing surfaces](342-nested-markdown-presentation.md)
presents explicit list/quotation prefixes beside original web cards, tables,
formulas and diagrams, aligned with neighboring prose and media. Prefix ranges
remain part of the source buffer, with original caret access, card forms, table
input, undo, resources, private suggestions and local persistence. Incremental
syntax completion refreshes container presentation; callback identity includes
prefix byte length. Literal code owners remain unchanged. All 133 affected logic
cases in eleven files, thirteen final-build Linux desktop workflows and ten gates
pass. Four new-workflow screenshots are inspected. Lazy continuation layout,
literal-code/HTML presentation, broader dialect/export/input/accessibility/platform
quality and the full three-layer acceptance remain unfinished. All forty original
requirements remain active.

Previous increment: [Writing beside discussions](341-discussion-writing-layout.md)
replaces native and Markdown discussion overlays with shared pane-relative grid
layout. Wide panes show both surfaces side by side; narrow and split panes stack
them with independent scrolling and a sticky close action. Closing restores the
writing area and focus. The original editors, draft, media and history owners
remain in place. The native private formatting toolbar wraps within its panel,
and the original Markdown web field survives theme reconfiguration. Reading
anchors sample the visible leading edge to retain clipped top passages.
All 116 affected logic cases in eleven files, eleven distinct final-build Linux
desktop workflows and ten gates pass. Six final-build screenshots are inspected.
CodeMirror locale redraws still unload web players; narrower discussion chrome,
nested widget layout and complete three-layer acceptance remain open. All forty
requirements remain active.

Previous increment: [Direct web cards in private Markdown suggestions](340-private-markdown-web-cards.md)
reuses the original card widgets, form and player through independent private
mounts. Existing top-level and nested cards can be viewed and edited directly,
with original draft isolation, raw source and history. A populated description
field now has a stable localized label. Discussion changes map the caret through
body and metadata separately while retaining one source/history transaction;
acceptance, redo and restart no longer send an ordinary writing caret into JSON.
All 106 affected cases in seven files and eight distinct final-build Linux desktop
workflows pass. Build 05 retains 565 unchanged captured inputs and 918 matching
outputs; ten gates pass and four final-build screenshots are inspected. The
checkpoint preserves fixture failures and the screenshot-discovered caret defect.
All forty requirements and complete three-layer acceptance remain active.

Previous increment: [Markdown insertion inside lists and quotes](339-markdown-container-insertion.md)
keeps the original source/draft/history owners while extending standard snippets,
attachments, links, fragments and web cards to explicit nested container lines.
Authored markers, ordinals, checkbox values and unrelated bytes remain retained.
Closed blocks leave a usable continuation; multi-file imports follow only an
unmoved caret and defer to original visual-table editing. Recursive inert-card
recognition also preserves rich nested suggestion review. All 158 affected cases
in twelve files and nine distinct final-build Linux workflows pass. Build 06
retains 562 unchanged inputs and 918 matching outputs; eleven original gates pass,
and five strengthened-workflow screenshots are inspected. Exact acceptance,
whole-document undo, saving/restart and Chinese/light controls have scoped
coverage. The checkpoint retains failed tests, screenshot findings and fixes.
All forty requirements and complete three-layer acceptance remain active.

Previous increment: [Unified Markdown content insertion](338-markdown-content-insertion.md)
connects attachments, links, web cards and reusable fragments to the original
source menu and private suggestion owner. Captured requests survive cancellation
and failed imports; successful multi-file imports consume once, map through
outside edits and retain original recovery. Existing cross-format review, local
saving, exact bytes, peer panes and histories remain authoritative. Modal focus
restores only unchanged targets after DOM dismissal; ordinary cell link editing
keeps its original focus route. All 130 affected cases in ten files, seven distinct
build-06 Linux desktop workflows, types and original gates pass. Build 06 retains
557 unchanged inputs and 916 matching outputs; five final-build screenshots are
inspected. Spec 338 and its immutable record retain failures and exact scope.
All forty requirements and full three-layer acceptance remain active and incomplete.

Previous increment: [Markdown block insertion](337-markdown-block-insertion.md)
adds searchable standard blocks to the original source completion owner and
private suggestion editor. Exact source, local saving, original history and
existing Wiki-link completion remain the owners. Closed blocks retain an editable
following paragraph, and private source history accepts shifted shortcuts without
changing history ownership. All 98 affected logic/Host cases and seven distinct
build-03 Linux workflows pass within the retained failure/fixture boundaries.
Build 03 has 552 inputs, 551 unchanged inputs, one test-only strengthening and
916 matching outputs. Types, original gates and 3,100 locale entries pass; three
final-build screenshots are inspected. Spec 337 retains the complete boundaries.
All forty requirements and full three-layer acceptance remain active and incomplete.

Previous increment: [Native table composition](336-native-table-composition.md)
adds maintained merge/split/header controls, portable alignment, sanitized HTML
widths/spans and explicit Markdown losses. Original history now retains peer input
through horizontal, vertical and rectangular merge undo. Atomic canonical cell
boundaries support offline merge then join, merged-file reopening/rejoining and
independent histories; clean version-bound Host refresh fixes read-only rejoining.
Installed-patch verification also repairs and guards actual image resize controls.
All 168 affected logic/Host cases, eleven distinct build-07 Linux desktop workflows,
types and original gates pass within the retained failure/fixture boundaries.
Build 07 has 548 inputs, 547 unchanged inputs, one test-only pointer-gesture change
and 916 matching outputs. Eight final-build screenshots are inspected. Spec 336
and its immutable validation retain the exact boundaries; no production source
changed after building. All forty requirements and full three-layer acceptance
remain active and incomplete.

Previous increment: [Persistent Markdown table widths](335-markdown-table-widths.md)
adds pointer/keyboard resizing, contextual percentage/reset, ordinary delimiter
weights and native/Markdown/HTML width conversion through original owners.
All 81 affected logic/Host cases and eight distinct final-build Linux desktop
workflows pass. Exact source, autosave/manual preferences, undo, stale/cancelled
gestures, playing media, private suggestions and independent HTML geometry retain
evidence. Types, original gates and 3,085 locale entries pass. Build 05 retains
511 unchanged inputs out of 513, two test-only changes, 914 matching outputs and
six inspected screenshots. The final regression's interrupted outer launcher and
successful original inner runner remain distinct; no private processes remain.
Converted cell alignment, merged cells, wider interchange/input/platform quality
and complete three-layer acceptance remain open. All forty requirements stay active.

Previous increment: [Media inside Markdown tables](334-markdown-table-media.md)
adds local images, audio/video, PDF and file embeds inside visual Markdown cells,
with original attachment intake, exact source, local autosave, playback ownership
and independent suggestion undo. All 925 logic/Host cases in 124 editor test files
and seven distinct build-05 Linux desktop workflows pass. Actual PNG clipboard,
handler-level file drops, local bytes, media controls, private drafts, module/app
restart and narrow Chinese/light presentation retain explicit evidence. Types,
original gates and 3,083 locale entries pass. The checkpoint retains 504 unchanged
inputs out of 505, one documented desktop-fixture correction, 912 matching outputs,
five inspected screenshots and no live owned desktop processes. Persistent
Markdown column widths, merged cells, wider input/platform/interchange quality
and complete three-layer acceptance remain open. All forty requirements stay active.

Previous increment: [Cross-window content drops](333-cross-window-content-drops.md)
adds native/Markdown move/copy between independent editor windows on the same
registered workspace and Host, through original Remote, conversion review,
file guards, scoped repository, journal and undo. All 77 affected logic/Host
cases and five final-build Linux desktop workflows pass. They cover actual OS
dragging, media, both conversion directions, third-window drafts, source closure,
module Disable/Enable, exact undo and Chinese/light compact review. Types,
original gates and 3,083 locale entries pass. Build 12 retains 377 unchanged
inputs and 910 matching outputs; five inspected screenshots and exact failed-run
boundaries are recorded in spec 333. Cross-window same-file moves, unrelated
Hosts/workspaces, wider platform/provider fidelity and complete three-layer
acceptance remain open. All forty requirements stay active.

Previous increment: [Publish scoped reading links](332-document-reading-publication.md)
adds explicit native/Markdown publication from the existing website review,
stable-link updates, expiry, revocation and retained local server settings.
Original capture/upload/filesystem/queue/Settings owners and a Cordis-isolated
Harness WebServer keep reading copies separate from workspace APIs. All 20
affected final-source cases and two final-build Linux desktop/independent-browser
workflows pass, including actual restart, module Disable/Enable, exact media,
private-source exclusion and unfettered original editing. Types, original gates
and 3,080 locale entries pass. Build 07 retains 362 unchanged inputs and 904
matching outputs; the precise failure and screenshot boundaries are in spec 332.
Internet hosting, authenticated collaboration roles, complete publication-storage
recovery/retention and wider platform/network qualification remain open. All forty
requirements stay active.

Previous increment: [Writing inside Markdown tables](331-markdown-table-writing.md)
connects visual cells to the original formatting and link planners, exact source,
local saving and independent suggestion-draft undo. Mapped pipe/break selections,
contextual controls, keyboard formatting and cell line breaks improve everyday
writing while keeping ordinary Markdown. All 44 affected cases and five final-build
Linux workflows pass on build 04, including original tables/prose/links and
private suggestion isolation. Types, original gates and 3,032 locale entries pass;
348 unchanged inputs, 896 matching outputs and four inspected screenshots retain
the checkpoint. Richer cell media, Markdown widths, wider interoperability and
the remaining three-layer requirements remain open. All forty requirements stay active.

Previous increment: [Repair references after an outside folder move](330-external-folder-link-repair.md)
adds a reviewed whole-tree reference map through original inspection, in-place
writes, journals, history, editor guards and attachment locations. Nested
native/Markdown notes and resources stay connected; exact files and original
snapshots remain recoverable. All 72 affected cases and five final-build Linux
desktop workflows pass on build 01, including actual Host termination/resumption,
peer drafts, native media, keyboard application, original downloads and Chinese
narrow recovery. Types, original gates and 3,031 locale entries pass. The checkpoint
retains 343 unchanged inputs, 896 matching outputs, five inspected screenshots and
three successful terminal private launchers. Independently renamed contents,
cross-workspace references, wider quality and the remaining program stay open.
All forty requirements and the full three-layer objective remain active.

Previous increment: [Repair links after an outside Markdown move](329-external-move-link-repair.md)
adds reviewed native/Markdown backlinks, optional outgoing relative-target repair,
durable former-path hints and original journal/history/recovery. No files are
physically relocated. Original guards retain hidden and peer-module drafts;
pre-repair attachment snapshots retain their former-path references. All 66
affected final-source logic/Host cases and four final-build Linux desktop workflows
pass on build 03. Types, original gates and 3,027 EN/ZH entries pass. Six inspected
screenshots, 336 unchanged inputs and 896 matching outputs retain the checkpoint.
The outer launcher termination and subsequent successful inner test completion
are recorded separately. General batch outside-folder repair, cross-workspace
references, broader provider/position/input quality and the remaining program
remain open. All forty requirements and the three-layer objective remain active.

Previous increment: [Source-preserving Markdown suggestion editing](328-markdown-structured-suggestions.md)
reuses original live/source widgets, private drafts, attachment queue and exact
source undo for tables, lists, formatting, links and media. Posted suggestions
have rich before/after previews with source access. Original Host cleanup retains
private, recovered and published suggestion attachments. A captured-shortcut bug
is fixed so private table undo cannot reach the primary file. All 117 affected
logic/Host cases pass. Seven distinct Linux workflows retain passing evidence;
three pass on final build 04 and four original regressions on build 03. Types and
original gates pass; six final-build screenshots, 333 unchanged inputs, 896 matching
outputs and three terminal private launchers retain the evidence. Cross-format
proposals, broader reference/dialect fidelity, personal/document access, hosted
publication and wider quality remain open. All forty requirements and the full
three-layer objective remain active and incomplete.

Previous increment: [Accept suggestions during live editing](327-live-document-suggestions.md)
adds native text/structural acceptance through the original live authority,
canonical archives, guarded file save and explicit proposal undo/redo. Stale
versions cannot replace peer writing; typing during a reply and private attachment
receipts remain retained. All 129 affected logic/Host cases and five distinct
Linux desktop workflows pass on build 04, with exact run boundaries and the
corrected startup-navigation fixture. Final types and original gates pass;
six inspected screenshots, 325 final input hashes, 894 matching outputs and
four terminal private launchers retain the evidence. Only the final desktop
fixture differs from the build inputs; production source is unchanged.
At that checkpoint, Markdown/cross-format structural authoring, personal/document
access, hosted publication and broader quality remain open. Spec 328 subsequently
adds Markdown structural authoring; cross-format conversion remains unfinished. The full three-layer objective
and all forty requirements remain active and incomplete.

Previous increment: [Structured document suggestions](326-structured-document-suggestions.md)
adds private rich block proposals with lists, tables, media and preserved module
payloads, independent review and original guarded body/decision undo/redo. All 82
affected logic/Host cases pass. Five distinct Linux workflows retain passing
evidence with precise build boundaries; structural suggestions and image actions
pass again on final build 10. Visual qualification fixes popup overflow, opaque
selection and an image highlight escaping its layoutless wrapper. Six inspected
images, matching 319 inputs/890 outputs and nine terminal private launchers are
recorded. Markdown/cross-format structural authoring, live transaction-based
acceptance and personal/document access remain open. All forty requirements and
the complete three-layer objective remain active and incomplete.

Previous increment: [Recovering interrupted live documents](325-live-document-recovery.md)
qualifies unconfirmed native/Markdown drafts through real TCP interruption,
Client termination and Host restart, original comparison/merging and continued
collaboration. It fixes clean panes joining with stale saved versions through
the original observation owners. All 85 affected logic/Host cases and four
final-build Linux desktop workflows pass, with final types and original gates.
Four inspected screenshots, matching 312 inputs/886 outputs and terminal private
launchers retain the exact acceptance boundary. Personal/document access,
structural proposals and broader quality remain open; all forty requirements
and the complete three-layer objective remain active and incomplete.

Previous increment: [People and selections in live documents](324-live-document-presence.md)
adds participant names/rosters and mapped remote selections through the original
native/Markdown buffers, authenticated Host, maintained editor maps and Client
Store. All 78 affected logic/Host cases and four final-build Linux desktop workflows
pass; strengthened native/Markdown reruns qualify clipboard isolation, source/live
presentation, read-only following, name persistence after reload, leave cleanup and
Chinese/light narrow presentation. Final types, original gates, five inspected
screenshots and matching 308 inputs/886 outputs retain exact source/run boundaries.
Display names do not establish personal authentication. Document invitations,
roles/revocation, structural proposals and broader recovery/scale/input acceptance
remain open; all three layers and the full objective remain incomplete.

Previous increment: [Live document collaboration](323-live-document-collaboration.md)
adds explicit native rich-document and Markdown editing/following sessions through
the original authenticated Host, buffers, guarded saving and history. Native
collaboration now has independent two-desktop evidence for concurrent writing,
media, metadata, discussions, per-pane undo and read-only following. The final
build-16 three-workflow rerun and build-15 ten-workflow regression cover eleven
distinct Linux desktop workflows; seventy logic/Host cases pass on unchanged
logic source. Final types and original gates pass. Image selection and remounted
document-end insertion defects are fixed through the existing BlockNote patch.
Online presence, document-scoped sharing permissions, structural/cross-format
proposals and broader recovery/scale qualification remain open. The full
three-layer goal remains active and incomplete. Exact source/build boundaries
and evidence are recorded in that spec.

Previous increment: [Retained copies after restoration](322-restored-document-copies.md)
makes completed Markdown custody copies discoverable, downloadable and selectively
disposable through original guarded Trash operations. A separate opt-in policy
uses restoration completion dates and retains changed, missing or legacy copies.
All 65 affected logic/Host cases pass on the final Host source. Three final-build
Linux desktop workflows pass; two additional original workflows retain their
preceding-build boundary. The complete new journey qualifies exact downloads,
live-file preservation, ordinary editing, timer-driven restart, old Settings,
keyboard disclosure and Chinese/light narrow review. Final types, original gates,
two inspected screenshots, 281 matching inputs/858 outputs and terminal launchers
retain the precise acceptance boundary. Orphan/archive histories, other operation
originals, attachment/provider retention and the full three-layer objective remain
open.

Previous increment: [Automatic local document retention](321-automatic-document-retention.md)
adds optional history and document-Trash policies in editor preferences through
original Settings, repository, guarded cleanup and module-lifetime owners.
Defaults retain everything; changed/legacy copies and interrupted work remain
reviewable. All 58 final-source logic/Host cases and two actual-WebDAV regressions
pass. The complete new Linux desktop journey passes on final build 03; four
original regression workflows pass on preceding build 02 before the final
selection-budget fix. Final types, original gates, two inspected screenshots,
281 matching inputs/858 outputs and terminal launchers retain exact acceptance
boundaries. Orphan/former-location history, completed-restoration originals,
attachment/provider retention and the full three-layer objective remain open.

Previous increment: [Continue synchronization during conflicts](320-continuous-document-sync.md)
allows independent saved changes, additions and deletions to exchange while related
notes, changing media and linked keep-both decisions await review. Original
checkpoints, guards, leases, attachment recovery and module ownership remain in
place. All 19 affected domain/Host cases, 27 actual-WebDAV cases and five final-build
Linux desktop workflows pass, with final types and original gates. Four inspected
screenshots, matching 278 inputs/854 outputs and explicit interrupted-launcher
recovery retain the exact qualification boundary. Broader provider/network/scale
and retention quality, simultaneous collaboration, and the full three-layer
objective remain open.

Previous increment: [Mixed-library response](319-mixed-library-response.md)
adds ordered bounded discovery, request-local directory sharing, Markdown and
mixed-result mutation guards, and visible two-line search excerpts through the
original filesystem/index owners. Final-source Host measurements at 2,000/5,000
notes and final-build scale journeys qualify exact search, saves/undo, outside
changes and restart. All 52 affected final-source cases and nine distinct final-build
Linux workflows pass, with types and original gates. The checkpoint records four
inspected screenshots, matching 277 inputs/852 outputs, preserved failures and
the corrected compact-navigation fixtures. There is no whole-program or
perceived-latency parity claim; the complete three-layer objective remains open.

Previous increment: [Word import and rich intake review](318-word-document-import.md)
adds ordinary DOCX conversion through Mammoth and the original HTML importer,
exact embedded media, native bookmark/footnote links and the original rich
read-only preview. Original attachment publication and local autosave own imported
documents; replacement/cancellation release temporary preview resources before any
publication. All 33 affected logic/Host cases and six distinct final-build Linux
workflows pass across runs 04/05. Real Writer-generated DOCX, actual file bytes,
restart, internal navigation and independent reading-site links are qualified.
Final types, original gates, four inspected screenshots, three retained ZIPs,
276 matching inputs/850 outputs and five terminal launchers retain exact failed
and earlier-build boundaries. Broader Word fidelity and the entire three-layer
objective remain open.

Previous increment: [Reading websites](317-document-reading-websites.md) adds
linked reading copies with local navigation/search, media and passage targets
through original guarded export. All 52 affected logic/Host cases and nine build-07
Linux workflows pass; the strengthened website journey passes again on final
build 08 after the native snapshot/child identity correction. Independent Chrome
reads actual downloads after Rove closes and original sources are moved away,
over file URLs and prefixed static HTTP. Final types, original gates, four
inspected screenshots, two retained ZIPs, 271 matching inputs/848 outputs and eight
terminal launchers are recorded with exact failed-run/build boundaries. Hosted
publication, authenticated access, broader fidelity and the complete three-layer
objective remain open.

Previous increment: [Document Trash retention](316-document-trash-retention.md)
adds age/selection review, permanent disposal and explicit continuation after
process interruption through the original repository, files and module lifetime.
All 31 final-source cases and four final-build Linux workflows pass across runs
03/04; ten additional saving, permission, attachment and recovery workflows retain
their preceding-build boundary. Three inspected screenshots, matching 268 inputs/
846 outputs, original gates and the corrected navigation fixtures are recorded in
the checkpoint. An artifact-preservation omission and its historical limitations
are also recorded. Automatic retention and completed-restoration originals remain
open; all forty requirements and the complete three-layer goal stay in scope.

Previous increment: [Calendar properties in mixed-library search](315-calendar-property-search.md)
adds inclusive date ranges over saved native and Markdown properties through
original library search, shared definitions and Inspect discovery. All 37 affected
final-source cases and six final-build Linux workflows pass, with types and original
gates. Two inspected screenshots, matching 265 inputs/842 outputs and the interrupted
outer-launcher/finished inner-run recovery are recorded in the checkpoint. Actual
qualification fixes undefined optional search arguments at the original Client
JSON boundary. All forty requirements and the full three-layer goal remain open.

Previous increment: [Web cards in ordinary Markdown](314-markdown-web-cards.md)
adds source-preserving bookmark/embedded-media authoring, original web-provider
metadata retrieval, saved card presentation and portable static reading copies.
All 85 affected domain cases and nine distinct final-build Linux workflows pass,
with final types and original gates. Four inspected screenshots, matching 265
inputs/842 outputs and explicit interrupted-launcher recovery are recorded in
the checkpoint. Fixture failures and corrected reruns retain their exact evidence.
All forty requirements and the full three-layer objective remain active and incomplete.

Previous increment: [Suggested edits in ordinary Markdown](313-markdown-suggested-edits.md)
adds private source replacements and guarded acceptance/rejection through the
original discussion, recovery, saving and exact-source undo owners. All 100
affected final-source cases and eight final-build Linux workflows pass, with
renderer/Host/scenario types and original gates. Three inspected screenshots,
262 matching inputs/840 outputs and explicit interrupted-launcher recovery are
recorded in the checkpoint. All forty requirements and the full three-layer
objective remain active and incomplete.

Previous increment: [Discussions in ordinary Markdown files](312-markdown-discussions.md)
adds source-anchored rich comments, replies and resolution in ordinary `.md` files,
with original private recovery, autosave, conflict and exact undo owners. Posted
metadata stays out of reading copies and reusable content. All 87 final-source
logic/Host cases, final types and original gates pass. Thirteen distinct affected
Linux workflows have passing evidence across the build-04 regression and final
build-05 targeted reruns; four workflows pass on the final build. Four inspected
screenshots, matching 262 inputs/840 outputs and six terminal launchers with no
owned desktops are recorded in the checkpoint. All forty requirements and the
full three-layer objective remain active and incomplete.

Previous increment: [Suggested edits in native discussions](311-native-suggested-edits.md)
adds durable private replacements, posted before/after review, guarded acceptance
through original proposals and complete document/decision undo. Its strengthened Linux workflow passes,
including deletion and actual cross-paragraph selection. A thirteen-workflow
regression records twelve passes and a deferred composer-focus failure; final
build 03 fixes that race and empty-explanation spacing, and all five discussion
workflows pass again. All 63 final-source logic/Host cases, final types and original
gates pass. Three inspected screenshots, matching 258 inputs/838 outputs and five
terminal launchers with no owned desktops are recorded in the checkpoint.
The forty-requirement inventory remains unchanged, and the full
three-layer objective remains active and incomplete.

Previous increment: [Continuing document discussions](310-continuing-document-discussions.md)
adds explicit reply/new-passage continuation for changed or deleted targets,
private rich writing during file failures/conflicts, and visible publication
limits with undoable link-to-text conversion. The complete new Linux desktop
workflow and all eleven affected desktop regressions pass together on build 02.
All 58 affected logic/Host cases pass on unchanged source. Final types, original
gates, four inspected screenshots, matching 258 inputs/838 outputs and four
terminal launchers with no owned desktops are recorded in the checkpoint.
The original recovery, Store, file, editor-history and runtime owners remain in place. All forty
requirements and the full three-layer objective remain in scope and incomplete.

Previous increment: [Durable private comment drafts](309-durable-comment-drafts.md)
retains unposted rich comments, replies and edits through the original recovery,
Store and module lifetime. Independent panes, original captured passages and edit
versions survive navigation and restart; local storage failure retains the draft
and uses original close protection. All 54 final-source domain/Host cases pass.
Fourteen Linux desktop workflows pass on build 04; after the one-line malformed
record retention fix, all three discussion workflows pass again on final build 05.
Final types, original gates, four inspected screenshots, matching 258 inputs/838
outputs and five terminal private launchers are recorded in the checkpoint.
All forty requirements and the full three-layer objective remain open.

Previous increment: [Native document discussions](308-native-document-discussions.md)
adds text-anchored comments, rich replies, local saving, resolution and guarded
comment edits through the original BlockNote, buffer, file and recovery owners.
Independent desktop clients retain replies through actual write denial and reviewed
file merging. All 43 affected domain/Host cases and thirteen final-build Linux
workflows pass, with final types, original gates, four inspected screenshots,
matching 257 inputs/836 outputs and eight terminal launchers without owned desktops.
Failures and exact build boundaries remain recorded in the checkpoint.
Markdown comments, durable unsubmitted composers, suggested edits,
real-time distributed editing and authenticated access control remain open.
All forty requirements and the full three-layer goal remain active and incomplete.

Previous increment: [Creating notes from links](307-linked-note-creation.md)
adds native `[[` creation and exact-path Markdown create/open through original
local files, saving, source/draft guards and undo. Actual qualification reproduces
and fixes compact-frontmatter height-map corruption that misrouted pointer links.
All 57 affected final-source domain/Host cases and nine final-build Linux desktop
workflows pass, with final types, original gates and three inspected screenshots.
Matching 253 inputs/834 compiled outputs and seven terminal private launchers with
no owned live desktops are recorded. A build-helper naming error invalidated an
older spec-306 build-01 input manifest; the misdirected payload is quarantined,
the unavailable original is not reconstructed, and final build-06 evidence remains
intact. All forty requirements and the complete three-layer goal remain active
and incomplete, including broader writing/input quality, interoperability,
retention, migration scale, synchronization, publication and collaboration.

Previous increment: [Markdown collection import](306-markdown-collection-import.md)
adds folders, multiple notes and raw ZIPs with ordinary Markdown, relative Wiki
links retaining their display labels, local attachments and explicit import review.
Original upload, Host publication, recovery and editing owners remain in place.
Qualification fixes Wiki attachment routing and hover placement, validates expanded
source sizes, and corrects recovery fixtures to use private Host data homes.
All 78 affected final-source logic/Host cases and seven final-build Linux desktop
workflows pass, with final types, original gates and three inspected screenshots.
The final outer controller's interruption and independently completed native run
are explicitly recorded with durable pre-run hashes and restored historical
artifacts. Matching 253 inputs/834 outputs and no live private desktops are recorded.
All forty requirements and the complete three-layer goal remain active and
incomplete, including broader writing/input quality, real-world interoperability,
retention, migration scale, synchronization, publication and collaboration.

Previous increment: [Markdown property presentation](305-markdown-property-presentation.md)
compacts Live Markdown metadata through original pane-owned property controls,
starts newly opened files at the body and preserves source/search/copy/undo.
Qualification repairs an accessible-name defect and a pending-paste status masked
by prior save notices. All ten final-build Linux desktop workflows pass together;
59 affected logic cases retain their build-03 boundary before the status-only
change. Final types, original gates, three inspected screenshots, matching 251
inputs/832 outputs and seven terminal private launchers are recorded. An interrupted
regression wrapper's observation and restoration boundaries remain explicit.
All forty requirements and the complete three-layer objective remain active and
incomplete, including wider writing/input quality, interoperability, retention,
migration, synchronization, publication and collaboration.

Previous increment: [Reusable property definitions](304-reusable-property-definitions.md)
adds shared date, choice, list and scalar definitions to original editor settings,
native metadata and source-preserving Markdown controls. Real qualification fixes
implicit schema defaults and definition-map removal through original checked
Settings mutations. All 21 affected logic/Host cases and five distinct final-build
Linux desktop workflows pass across the new journey, original regressions and
corrected-label reruns. Final types, original gates, three inspected screenshots,
matching 250 inputs/832 outputs and five terminal private launchers are recorded.
The preceding increment's accidental build-record overwrite and resulting
historical evidence limits are explicitly recorded in both checkpoints. Current
build records have distinct names and overwrite guards. All forty requirements
and the complete three-layer goal remain active and incomplete, including wider
writing/input quality, metadata interoperability, retention, migration,
synchronization, publication and collaboration.

Previous increment: [Retained attachment portability](303-retained-attachment-portability.md)
connects restored former attachment paths to original synchronization snapshots,
guarded publication and preserved originals. Exports retain original document and
asset bytes; independent HTML and a second actual desktop display the restored
image while the originating device keeps the physical rename. All 26 affected
domain cases and 23 independent-WebDAV cases pass. Seven distinct Linux desktop
workflows have passing build-01 evidence across the new journey, five original
regressions and the corrected compact-navigation sync rerun; earlier failures
remain retained. Final types, original gates, four inspected screenshots,
matching 247 inputs/830 outputs and six terminal private launchers are recorded.
All forty requirements and the complete three-layer goal remain active and
incomplete, including broader writing/input quality, attachment concurrency and
retention, migration, synchronization, publication and collaboration.

Previous increment: [Shared attachment references](302-shared-attachment-references.md)
extends attachment rename review to all known configured workspace libraries,
including hidden Markdown roots, through the original scanners and move journal.
Changed scope/file discovery requires a fresh preview; same-page peer modules
retain unsaved drafts and refresh their original buffers after successful changes.
All 42 affected domain cases and nine final-build Linux desktop cases pass;
the six new domain cases pass again after a type-only test import fix. Final
types, original gates, four inspected screenshots and matching inputs/outputs
are recorded with explicit remaining concurrency, portability and full-program
boundaries. All forty requirements and the complete
three-layer objective remain active and incomplete.

Previous increment: [Attachment file renaming](301-attachment-file-renaming.md)
adds reviewed physical filenames through the original library-move journal,
native/Markdown reference repair, retained-resource reads and attachment inventory.
Qualification reproduced and fixed untitled-buffer preview retry and newly
captured history interpretation defects. All 32 affected domain cases and all
13 final-build Linux desktop cases pass, with final types, original gates, three
inspected screenshots and matching inputs/outputs recorded in spec 301.
Cross-window writing, exports/synchronization of restored old references
and broader attachment management remain open. All forty requirements and the
complete three-layer goal remain active.

Previous increment: [Markdown writing surface](300-markdown-writing-surface.md)
connects the original page-width setting to live/reading Markdown, with centered
wrapped prose and source-specific gutters, highlighting and persistent details.
Original configuration, file bytes, mode/pane ownership, saving, recovery and
undo remain in place. A baseline desktop failure confirms the previously ignored
width. All sixteen affected desktop cases have final build-02 passing evidence
across runs 01–03, including the corrected compact-navigation prerequisites in
the existing Markdown-move scenario. Its original failure remains retained.
The 37 domain cases keep their build-01 boundary before CSS and Inspect-guide-only
edits; final types and original gates pass. Three inspected screenshots, matching
247 inputs/830 compiled files and five terminal private launchers are recorded
in spec 300. Wider writing quality, interoperability, performance, retention,
sync, publication and collaboration remain open.
All forty requirements and the complete three-layer goal remain active.

Previous increment: [Adaptive writing space](299-adaptive-writing-space.md) reserves
writing width beside Terminal and across two editor panes, with original library
overlays, destination focus, native/Markdown creation and drag-to-library reveal.
Original document sessions, CodeMirror/BlockNote views, transfer validation,
writers, recovery and undo retain ownership. All eleven final build-04 desktop
workflows, final types and original gates pass after fixing native drag
cancellation and correcting fixture assumptions. The 49 affected domain cases
retain their build-03 boundary. Four inspected screenshots and matching 247
inputs/830 compiled files are recorded in spec 299. A source-wheel miss in the
broad build-03 run remains unexplained; both the isolated unchanged-assertion
probe and final original source-reading journey pass without establishing its cause.
All forty requirements and the full three-layer objective remain active.

Previous increment: [Writing response](298-writing-response.md) reuses immutable
source byte counts and unchanged recovery records through original CodeMirror,
Harness Store, file writers and pane owners. Three final build-03 Linux runs at
each size meet the unchanged 50/100 ms p95 budgets in both formats. At 5,000
passages, the Markdown median p95 moves from 80.4 to 48.1 ms, with approximately
3.5 MB more collected renderer heap. Qualification also reproduces and repairs
an actual Electron focus/selection defect through CodeMirror's original focus
lifecycle. The final broad desktop run passes eighteen cases; the remaining
link-authoring journey passes after correcting only its menu/settings locators.
All nineteen distinct workflows have final-product passing evidence across those
runs. All 72 affected final-source domain cases, final types and original gates
pass; the earlier 645-case full-domain run retains its pre-focus-fix boundary.
The checkpoint records three inspected screenshots, matching 247 inputs/830
compiled files, twenty-six terminal private launchers and retained failures.
All forty requirements and
the full three-layer goal remain open, including broader writing/input quality,
interoperability, media-heavy and sustained-use performance, retention, sync,
publication and collaboration.

Previous increment: [Markdown link authoring](297-markdown-link-authoring.md)
adds contextual creation/editing/removal, mixed-library choices, reference
occurrence isolation and original browser dispatch. Actual qualification repairs
emphasis-split Wiki aliases, empty-label insertion, implicit-link removal and
surrounding-source boundaries. All 132 affected domain cases pass. Twelve actual
Linux desktop workflows have passing evidence across builds 02–04: eleven
build-02 regressions, four build-03 source/link journeys and the strengthened
final build-04 journey after a CSS-only correction. Final types, original gates,
two inspected screenshots, matching 247 inputs/830 compiled files and six terminal
private launchers with no owned processes are recorded in spec 297. Earlier
failed runs/probes retain their explicit boundaries. All forty requirements and
the full three-layer goal remain open; broader writing/input quality,
interoperability, performance, retention, sync, publication and collaboration
remain.

Previous increment: [Markdown selection formatting](296-markdown-selection-formatting.md)
adds contextual source controls, parsed nested/partial emphasis, literal code and
structure-aware headings through original transactions, source bytes, saving and
pane owners. Actual qualification repairs search input events, Wiki/technical
boundaries and reference-link identities. All 46 affected final-source domain
cases pass. Eleven actual Linux desktop workflows have passing evidence across
builds 09–10: eight build-09 regressions, both build-10 file journeys and the
strengthened final build-10 formatting/reference journey. Earlier failed runs,
including the reference fixture in the otherwise passing file run, retain their
explicit boundaries. Final types, original gates, two inspected screenshots,
matching 245 inputs/830 compiled files and eight terminal private launchers with
no owned processes are recorded in spec 296. All forty requirements and the full
three-layer goal remain open; wider writing/input quality, interoperability,
performance, retention, synchronization, publication and collaboration remain.

Previous increment: [Multiline document search](295-document-multiline-search.md)
adds paragraph-aware native search, multiline fields and mapped rich replacements
through the existing search plugin, transactions, saving and undo. Qualification
repairs separator retention, Unicode offsets/zero-width progress, copied block
identities, multiline input and read-only keyboard focus. All 40 affected domain
cases and eight final build-09 Linux desktop journeys pass, including native
writing, media/clipboard, tables, reading and independent/mixed panes. Final
types, original gates, two inspected screenshots, matching 242 inputs/830 compiled
files and eight terminal private launchers are recorded in spec 295. Earlier
failures and the bounded Unicode stall retain their original evidence. All forty
requirements and the full three-layer goal remain open; broader quality,
interoperability, performance, retention, sync, publication and collaboration
are not completed by this increment.

Previous increment: [Markdown writing structure](294-markdown-writing-structure.md)
adds readable lists, sequential ordered checkboxes, highlighted fenced code with
copy/source controls and restrained prose spacing. Actual qualification repairs
mixed-ending clipboard output, technical parser-failure source masking, code blank
line styling and overlapping gutter text. All 62 affected final-input cases and
all nine final-build desktop workflows pass. Final types/original gates, three
inspected screenshots, measured Chinese/light gutters, matching 240 inputs/830
compiled files and five terminal private launchers with no owned processes are
recorded in spec 294. Earlier partial domain runs and thirteen passing/two failing
build-02 regressions retain their explicit boundaries. All forty requirements
and the full three-layer goal remain active; wider writing/input quality,
interoperability, performance, retention, synchronization, publication and
collaboration remain open.

Previous increment: [Markdown reference presentation](293-markdown-reference-presentation.md)
compacts link definitions in Live Markdown and hides them when reading, retaining
exact original source editing, search, media, save/undo and file ownership. Actual
qualification fixes a missing locale-bridge entry. The complete new journey and
all fifteen related desktop regressions pass on build 02; 592 domain cases, final
types and original gates retain the boundaries recorded in spec 293. Three final
screenshots, matching 238 inputs/830 compiled files and six terminal private
launchers with no owned processes are recorded. All forty requirements and the
full three-layer goal remain active; broader writing quality, interoperability,
performance, retention, synchronization, publication and collaboration remain open.

Previous increment: [individual Markdown list source transfers](292-markdown-list-source-transfers.md)
adds complete individual, adjacent and nested source items to the original
cross-file picker and canvas transfers. Parent children, media, list identities,
shared definitions, source bytes, link repair and exact undo keep their original
owners. Actual checks reproduce and repair shared-definition loss and maintained
parser defects in leading blocks, empty parents and complex list children.
All 587 final-domain cases and all eight final-input browser cases pass within the
boundaries recorded in spec 292. Build 01 passes the complete strengthened Linux
canvas journey and all fourteen related desktop regressions. Final types,
original gates, three inspected screenshots and matching 237 inputs/830 compiled
files are recorded with terminal private launchers and no owned processes.
All forty requirements remain intact. Cross-window dragging, cleaner Live Markdown
presentation, wider writing/input quality, interoperability, performance,
retention, complete synchronization, publication and collaboration remain open.
The full three-layer program stays active and incomplete.

Previous increment: [Markdown list transfer positions](291-markdown-list-transfer-positions.md)
adds ordered, unordered and nested list-item destinations to the original picker,
canvas drops, context and durable transfer undo. Exact-byte planning preserves
source removal boundaries, resources and references. Actual desktop and mounted
browser checks reproduce and fix nested-parent and zero-based numbering defects
in the maintained BlockNote parser/indexing plugin. All 577 build-02 domain cases
and twelve build-02 desktop regressions pass. Final build 03 passes all fourteen
affected cases: eight desktop journeys and six converter browser cases, including
strengthened 0/1/2 context, list placement, real media, exact undo, stale refusal,
manual drafts, restart and compact Chinese/light presentation. Types and original
gates retain the boundaries recorded in spec 291. Three final screenshots,
matching 235 inputs/826 compiled files and seven terminal private launchers with
no owned processes are recorded in the final validation. Cross-window dragging,
individual nested Markdown source-fragment transfer, wider writing quality,
interoperability, performance, retention, complete synchronization, publication
and collaboration remain open. The full three-layer program stays incomplete.

Previous increment: [same-file selection drops](290-same-file-selection-drops.md)
uses one original CodeMirror transaction to move or copy the exact selected text
between two Markdown views, with inline placement and retained manual drafts.
Exact-byte tests reproduce and fix a peer undo/redo defect that could change mixed
line endings. All 568 build-01 domain cases, all 39 affected final-source cases,
final renderer/scenario types and the original gates pass. The new actual Linux
mouse journey passes inline and multiline movement, copy, ordinary undo/redo,
read-only/Escape/stale refusal, live media, manual drafts, module/app restart and
Chinese/light narrow presentation. All nine final build-02 desktop regressions
pass, including the new journey again. Three inspected final screenshots, matching
232 inputs/822 compiled files and two terminal private launchers with no owned
processes are recorded in spec 290. Cross-window dragging, finer cross-file Markdown placement,
broader writing quality, interoperability, performance, retention, complete
synchronization, publication and collaboration remain open. The full three-layer
program remains active and incomplete.

Previous increment: [direct cross-format canvas drops](289-cross-format-canvas-drops.md)
connects native block handles and Markdown selections to visible native/Markdown
destinations through the original conversion, writers, attachment owners and
durable transfer history. Ordinary complete content transfers immediately;
format losses and partial selections expanded to whole blocks receive review at
the captured pointer position. Actual desktop qualification fixes placement,
empty-column identities, source history and inactive toolbar defects. All 42
final-source affected domain cases and all eight final build-08 desktop workflows
pass. The earlier 560 full-domain cases and twelve passing build-07 regression
cases retain their exact boundaries and recorded failure. Final renderer/scenario
types, original gates, three inspected screenshots, matching 232 inputs/822
compiled outputs and eleven terminal private launchers with no owned processes
are recorded in spec 289. Cross-window dragging, dragging between separate views
of the same Markdown file, within-list Markdown placement, wider writing quality,
interoperability, performance, retention, complete synchronization, publication
and collaboration remain open. The full three-layer program stays incomplete.

Previous increment: [source writing panes](288-source-editor-panes.md) adds two
Markdown/source files or independent views of one file through the original
controller, file writers, undo and resource owners. The strengthened build-04
desktop journey passes shared writes, interleaved undo, independent modes/reading
positions, manual drafts, outside changes and merges, PDF/reference presentation,
native navigation, reversed slots and module/application restart. Actual review
reproduces and fixes wrong-pane mode changes, source-tab destination selection
and clipped first-heading navigation. All 558 editor domain cases and fourteen
desktop regressions pass on build 04; all thirty affected final-source cases and
six build-06 desktop workflows pass after localized-error and pending-viewport
guards. The strengthened source journey also checks TypeScript bytes and PDF
worker release. Final types/original gates, four inspected screenshots, matching
231 inputs/822 compiled outputs and seven terminal private launchers with no
owned processes are recorded in spec 288. Wider writing
quality, direct cross-format/window dragging, interoperability, performance,
retention, complete synchronization, publication and collaboration remain open.
The full three-layer program remains active and incomplete.

Previous increment: [mixed writing panes](287-mixed-editor-panes.md) places an
ordinary Markdown/source file beside a native block document through the original
buffers, editing histories and local saving owners. Actual Linux qualification
fixes recently scrolled source positions lost on module navigation, hidden native
tab closure replacing source, hidden native module-edit authorization and mixed
reading-status ownership. Final build 04 passes all 552 domain cases and all six
affected desktop workflows, including the strengthened mixed journey twice across
the final runs. Final renderer/scenario types, original gates, three inspected
screenshots, matching 230 inputs/822 compiled outputs and seven terminal private
launchers with no owned processes are recorded in spec 287. The earlier eleven
desktop regressions retain their build-01 boundary. Multiple simultaneous source
panes, cross-format/window transfers, broader writing quality, performance,
retention, complete synchronization, publication and collaboration remain open.

Previous increment: [Markdown reading and navigation](286-markdown-reading-and-navigation.md)
adds per-file reading mode, heading outline and document statistics through the
original source, saving, recovery and undo owners. Actual desktop qualification
reproduces and fixes empty copy after menu focus and lost first-heading styling
after hidden YAML. The final new journey passes twice; all thirteen affected
workflows have final-build passing evidence across runs 11–12, including two
corrected rich-clipboard repetitions. The original failed run remains retained.
Final affected domain (32 cases), renderer/scenario types, three inspected
screenshots, 230 unchanged inputs, 822 compiled artifacts and twelve terminal
private launchers with no owned processes are recorded in spec 286. Earlier full
domain and original-gate results retain their precise boundaries. The capability
audit is consolidated around all forty original requirements. Mixed panes,
cross-format/window transfers, wider writing quality, performance, retention,
complete synchronization, publication and collaboration remain open.

Previous increment: [library content drops](285-library-content-drops.md) connects
native handles and Markdown selections to the existing library, with a preselected
destination and original conversion/placement/undo review. The complete new Linux
journey passes all four format pairs, move/copy, exact undo/redo, actual media,
reference repair, cancellation, stale sources/destinations, manual-save drafts,
app restart and Chinese/light/narrow review. All 51 affected domain cases pass.
All four final-build desktop cases pass, including the expanded source/Live
Markdown, same-editor dragging, module restart and narrow commit/undo journey.
Ten affected workflows have passing evidence across builds 03–04. Final types,
2,669 locales and original gates pass; three final screenshots, matching scoped
input/artifact hashes and seven terminal private launchers with no owned processes
are recorded in spec 285. Direct inline cross-format and cross-window dragging,
wider writing quality and all remaining three-layer requirements stay open.

Previous increment: [document history retention](284-document-history-retention.md)
adds explicit native/Markdown age/latest review and selected-version deletion,
with interrupted operations reachable after document movement or loss. Existing
filesystem, history, attachment, draft and undo owners remain intact. All 540
domain cases pass before final presentation adjustments; all six final-build
affected desktop workflows, five original Host/authoring cases and final type/locale/
original gates pass. Three final screenshots and matching source/build hashes are
recorded in spec 284; all private launchers are terminal with no owned processes. Background retention, document-Trash/recovery-original
retention, writing quality, interoperability, performance, complete synchronization,
publication and collaboration remain open. The full three-layer goal stays active.

Previous increment: [historical links after outside moves](283-historical-links-after-outside-moves.md)
repairs earlier Markdown image restoration after external folder moves and the
related return-to-original-path history deduplication defect. Original snapshots
stay immutable; derived link context follows existing history, resource, saving
and undo owners. All 529 build-01 domain cases, all 63 final affected cases, four
final original Host/authoring cases and final types/original gates pass. All 19
affected desktop cases have passing evidence across builds 01–02, including all
five final-build cases and the strengthened return/save journey. Three final
screenshots, matching input/artifact hashes and three terminal private launchers
with no owned processes are recorded in spec 283. Broader move/link handling,
writing quality, interoperability, performance, retention, synchronization,
publication and collaboration remain open. The complete three-layer goal stays
active and incomplete.

Previous increment: [external document locations](282-external-document-locations.md)
follows identifiable native and local Markdown renames through the original
filesystem and editor owners. The complete new build-04 desktop journey passes
retained native source drafts, two-pane writing/undo, source autosave/history,
manual drafts, relative images, module/application restart and renamed-file
conflict merging. It reproduces and repairs original Host serialization and
mounted viewport-state defects. The final full domain suite passes 523 cases;
five strengthened location cases also pass after a test-only fixture correction.
All 21 affected desktop workflows have passing evidence across builds 03–04.
A separate retained probe nevertheless reproduces broken historical image
references when restoring an older Markdown revision after an external folder
move. That checkpoint's correctness gap is addressed by spec 283 above; the
original failing probe remains retained. External link repair, wider move/provider
coverage and all remaining three-layer requirements stay open.

Previous increment: [writing pane headings](281-writing-pane-headings.md) removes
repeated split-pane title bars, retains per-pane pending state and puts close
controls beside the editable heading. The existing action menu closes scrolled
panes; focus returns to the surviving original editor. All twelve affected desktop
workflows have passing evidence on build 01 across runs 01–03, including the new
private journey, independent/shared panes,
source/recovery, reading, tabs, external changes, dragging, library and appearance.
Types, locales and original gates pass; three screenshots are inspected. Exact
source/build boundaries and terminal private launchers are recorded in spec 281.
All three layers remain active and incomplete.

Previous increment: [continuous transfer history](280-continuous-transfer-history.md)
connects native typing and transfer undo/redo through the original ProseMirror
owner and durable file journal. It preserves omitted source defaults, original
module data, edited-file refusal and restart recovery. The strengthened desktop
journey passes earlier/later typing, notice dismissal, successive transfers,
redo-branch invalidation and history-dialog redo. Visual review also exposes and
fixes a stale live-language placeholder through the public upstream extension.
All 518 earlier-boundary editor cases, four original-runner/authoring cases and
final types/original gates pass. All twelve affected journeys have passing
evidence across builds 07–08, including all seven final-build native regressions
across runs 09–10. Both final long-writing corpora pass saved-content/restart
checks; single-run native p95 is 32.5 ms at 2,000 passages and 89.7 ms at 5,000,
without claiming full performance acceptance. Three final screenshots, matching
232 product inputs/816 compiled artifacts and twelve terminal private launchers
with no owned processes are recorded in spec 280. Cross-format/window history
and dragging, broader writing quality,
interoperability, performance, retention, synchronization, publication and
collaboration remain open; the complete three-layer goal stays active.

Previous increment: [native block dragging](279-native-block-dragging.md) connects
the original block handle to existing cross-file transfers and same-note edits.
Actual desktop dragging reproduces and fixes accidental inclusion of a following
sibling; destination focus, copy modifiers, nested/column/empty targets, visible
save state and original undo now pass the strengthened journey. All 514 build-01
domain cases pass before three renderer-only adjustments; all nine final build-03
desktop journeys, final types and original gates pass. Spec 279 records inspected
screenshots, exact input/build boundaries and retained failures. Cross-format and
cross-window dragging, fuller undo/redo, broader input/performance and the rest
of the three-layer program remain incomplete.

Previous increment: [transfer context previews](278-transfer-context-preview.md)
shows actual inserted content between adjacent passages, with native nesting and
column context, correct list numbering and complete-destination/source access.
The original planner supplies exact final Markdown offsets after reference repair.
It fixes a reproduced read-only media-selection overlay and contextual ordinal
loss. All 510 build-01 editor cases and all 43 final affected cases pass. All three
final-build transfer journeys and two unaffected build-02 reuse journeys pass
within the recorded boundaries. Final types/original gates, 2,628 locale messages,
three inspected final screenshots, 230 matching inputs and three terminal private
launchers with no owned processes are recorded in spec 278. Direct cross-canvas
dragging, wider writing quality, interoperability, performance, retention,
synchronization, publication and collaboration remain open. The full three-layer
program remains active and incomplete.

Previous increment: [transfer insertion positions](277-document-transfer-positions.md)
adds searchable before/after passage placement in all native/Markdown pairs,
including existing native nesting and column contents. It retains the original
draft guards, version checks, attachment ownership, journal and exact undo, and
fixes reproduced focus and unclosed-formula boundary failures. All 506 editor
cases pass before the final formula-tree adjustment; all 39 final affected cases,
five build-04 desktop journeys and four final-build journeys pass within the
recorded boundaries. Final types/gates, 2,617 locale messages, three inspected
final screenshots, 228 matching product inputs and five terminal private launchers
with no live owned processes are recorded in spec 277. Direct cross-canvas drag,
focused long-preview navigation, wider writing quality, interoperability,
performance, retention, synchronization, publication and collaboration remain
open. The complete three-layer program remains active and incomplete.

Previous increment: [cross-format content transfers](276-cross-format-content-transfers.md)
now connects native/Markdown selection capture and maintained conversion to the
original transfer planner, attachment owners and recovery journal. One mixed
picker shows the actual destination and conversion limits. All 498 domain/Host
cases pass before the final renderer-only CRLF parsing fix; all four final
converter browser cases and nine final-build desktop cases pass. A strengthened
desktop journey also passes beginning/end placement, real local media, reference
repair, exact-file undo, restart, stale/manual-draft refusal and Chinese/light
520-pixel presentation. Final types, original gates, 2,607 locale messages,
three inspected screenshots and all 226 product-input hashes pass. Eight private
launchers are terminal with no live owned processes. Spec 276 retains failures
and exact source/build boundaries. Wider conversion/provider fidelity,
cross-canvas dragging and the complete three-layer program remain incomplete.

Previous increment: [rich Markdown clipboard](275-markdown-rich-clipboard.md)
uses the original parser, attachment owner, serializer and source transactions
for headings, formatting, lists, tables and local images. Targeted final-build
journeys pass independent browser/native copy, immediate managed-resource paste,
canonical links, exact untouched Markdown, complete undo, manual saving,
stale/lifetime refusal and module/application restart. It also repairs native
document-wide selection excluding trailing media. Affected regression
qualification passes all eleven final-build desktop journeys. All 480 domain
cases pass on the earlier recorded source boundary; final types/original gates,
three inspected screenshots, 222 matching product inputs and ten terminal private
launchers with no live owned processes are recorded in spec 275. The complete
three-layer program, including
broader writing quality, interoperability, performance, retention, publication,
synchronization and collaboration, remains active and incomplete.

Previous increment: [predictable creation and tab identity](274-document-creation-context.md)
repairs Markdown creation in mixed-library directories and the workspace root,
retains native-library destinations and distinguishes same-title native tabs.
The new desktop journey exposes and fixes keyboard focus loss during asynchronous
tab navigation. All 480 editor domain cases pass on build 01; build 02 only changes
the panel and stylesheet. All twelve final-build affected desktop journeys pass,
including root-note image bytes, saving/undo, keyboard focus and module/app restart.
Final types/original gates pass; three screenshots are inspected, all 221 product
inputs match and four private launchers have no live owned processes. Spec 274
retains failed evidence and exact boundaries. The complete three-layer program,
including broader writing quality, interoperability, performance, retention,
publication, synchronization and collaboration, remains active and incomplete.

Previous increment: [a quieter document library](273-document-library-writing-layout.md)
separates search and document range from secondary file actions, retains visible
collapsed filters and uses a dismissible library overlay in compact panes. The
new mixed-format desktop journey verifies actual saves/undo, keyboard menus,
focus, resize preferences and restart. Regression exposes and fixes source-reading
drift after wrapping changes through the original CodeMirror viewport owner;
both complete build-04 reading repetitions and all nine final related desktop
cases pass. All seventeen affected workflows have passing evidence across builds
03–04. Final domain (479 cases), types/original gates, five inspected screenshots,
221 matching product inputs and seven terminal private launchers with no live
owned processes are recorded in spec 273. Long tab names, wider layout/accessibility,
larger-document responsiveness and the full three-layer program remain open.

Previous increment: [responsive block editing](272-incremental-document-blocks.md)
retains unchanged immutable blocks through the existing editor/archive owners,
reuses saved merge-base JSON only for recovery verification and avoids unnecessary
pane reconstruction after unchanged save echoes. Original synchronous recovery,
actual storage checks, attachment ownership and undo remain. All 479 editor cases
and final types/original gates pass. Three final-build measurements per size put
native p95 at 33.2–34.8 ms for 2,000 passages and 86.1–118.2 ms for 5,000 passages;
the latter still misses the 100 ms target in two runs. All 26 affected final-build
desktop regressions pass, including actual-file saves and renderer/application
recovery. Four final screenshots are inspected, all 221 product input hashes
match and fourteen private launchers have no live owned processes. Dense library
controls and a clipped filter label remain. Larger-document responsiveness,
many-note/media-heavy corpora and the full program stay open.

Previous increment: [long-document writing](271-long-document-writing.md) measures
actual native/Markdown typing, autosave, undo and restart. Native recovery no
longer persists the active document twice or rewrites unchanged data on every
status emission; actual storage checks and immediate changed-draft writes remain.
All 474 editor domain cases pass. Repeated build-01 measurements improve the
2,000-passage p95 to 41.8–45.1 ms, while 5,000 passages remain at 122.7–135.2 ms
and miss the candidate 100 ms budget. Final build 02 repeats both corpora at
44.4/131.5 ms and passes all 15 affected desktop regressions. Types/original
gates pass; two final screenshots are inspected, 221 product input hashes match
and eleven private launchers have no live owned processes. Mixed-library/media-
heavy corpora, larger-document responsiveness and the full program remain incomplete.

Previous increment: [local-first document synchronization](270-document-synchronization.md)
adds responsive rich conflict comparison through the existing preview/history/media
owners, complete saved source and frozen per-device attachments. Reviewed choices
reject changed related assets; refresh, dismissal and module withdrawal retain
original lifetimes. All 472 editor cases and 21 independent-server cases pass;
six shared desktop regressions pass on build 10, and all three final build-11
sync/source/appearance journeys pass. The final journey checks actual image pixels,
exact downloads, stale refusal, refresh, Chinese/light/narrow presentation, focus
return and restart. Final types/original gates pass; four screenshots are inspected,
all 220 product hashes match and all ten private launchers are terminal with no
live owned processes. Earlier failures and precise source boundaries remain in
spec 270. Broader provider/comparison fidelity, interruption/concurrency, performance,
retention, publication, collaboration and writing quality remain open. A07 and
the full three-layer program are incomplete.

Latest accepted increment: [immediate local Markdown notes](269-immediate-markdown-notes.md)
adds direct native/Markdown menu entry and contextual plus creation, readable
exclusive names and selected/configured folders through the original filesystem.
It retains manual-save preference, drafts, undo and module lifetime. Reproduced
menu obstruction, creation-error ownership and completion lifetime failures are
fixed through the existing owners and a tracked CodeMirror dependency patch.
All 458 earlier-boundary editor domain tests, 38 final affected domain tests and
13 final completion browser cases pass within their recorded boundaries. Three
repeated new-note desktop journeys and four affected regressions pass on final
build 04. Types/original gates, inspected screenshots, retained failures and
source/process records are in spec 269. Writing quality, interoperability,
retention, publication, synchronization and collaboration remain incomplete.

Previous increment: [linked document bundles](268-linked-document-bundles.md)
adds reviewed recursive native/Markdown collections, original content and managed
resources, remapped internal links, separate destination folders and recoverable
import through original owners. All 447 build-02 editor domain tests pass; all
nine final bundle cases pass, including actual Host termination and reservation
checkpoint recovery. All five affected Linux desktop cases have passing evidence
across builds 03–04; all three final-build journeys pass, including the visible
resumed-import workflow. Final types/gates, four inspected screenshots, retained
failures and zero-live-owned-process evidence are recorded in spec 268. The full
program, including broader interoperability/quality, retention, cross-workspace
libraries, publication, synchronization and collaboration, remains incomplete.

Previous increment: [cross-format reusable content](267-cross-format-reusable-content.md)
unifies native/Markdown template and fragment discovery, destination previews,
visible fidelity details, supported metadata and managed local attachments.
The original parser/serializer now preserve canonical links in both directions;
source, asset and destination guards retain original saving and complete undo.
All 441 editor domain tests and all 11 affected Linux desktop cases have passing
evidence across build 03 and final build 04. The final four-direction journey,
types/gates, three inspected screenshots and zero-live-owned-process audit are
recorded in spec 267. The full program, including linked bundles, broader quality,
retention, publication, synchronization and collaboration, remains incomplete.

Previous increment: [direct editor appearance controls](266-editor-appearance-controls.md)
adds font presets, color controls, preview/theme reset and one settings drawer
across native documents, live Markdown and source. It preserves original Settings
revisions, external configuration, exact files and undo. A reproduced reading
regression is fixed by retaining the new anchor after ordinary scrolling, including
pane maximization. All 436 editor domain tests and all 17 build-05 affected desktop
cases pass; all three final build-06 appearance/native-reading/source-reading
cases pass. Final types/original gates, six inspected screenshots and exact
source/process boundaries are recorded in spec 266. The complete three-layer
program, including cross-format reuse, linked bundles, retention, broader quality,
publication, synchronization and collaboration, remains open.

Previous increment: [editor selection module access](265-editor-selection-module-access.md)
adds selected-only native/Markdown reads through the original service/Inspect and
an editor-owned review component usable in an independent module's view. The
public writing-tools companion exercises actual selection, acceptance/rejection,
exact saves, complete undo, stale refusal and restart. Shared dialog entry/return
focus failures are reproduced and fixed. All 436 editor domain tests pass; nine
affected desktop cases have passing evidence across builds 02–04. Original
authoring tests, applicable types/gates, inspected final screenshots and exact
source/process boundaries are recorded in spec 265. Everyday usability, remaining
library/retention, broader quality, publication, synchronization and collaboration
remain open.

Previous increment: [document library module access](264-document-library-module-access.md)
lets independent modules and original Inspect discover/read unopened native and
Markdown files; explicit Client opens retain the original navigation, drafts,
undo and autosave. It repairs Inspect schema registration and keeps the complete
authoring guide within the original pruning budget. All 431 editor tests pass;
all ten affected Linux desktop cases have passing evidence across build 03 and
the final three-case build-04 rerun. Original authoring tests, types/gates,
inspected screenshots and exact input/process boundaries are recorded in spec 264.
Expanded selection APIs, cross-workspace libraries, linked bundles, retention,
quality, publication, synchronization and collaboration remain open.

Previous increment: [attachment Trash retention](263-attachment-trash-retention.md)
adds age review, explicit selection/cancellation and permanent disposal through
the original cross-window holds, repository and filesystem policy. Referenced
content and restored files remain protected; interrupted deletion retains visible,
downloadable copies and requires a fresh review. All 426 editor tests, generated
Gateway integration, final types/original gates and ten affected build-03 Linux
desktop cases pass. Spec 263 records controlled Host termination followed by
desktop recovery, exact-byte checks, inspected screenshots, retained failures and
the source/process boundaries. History/document-Trash/recovery-original retention,
legacy/unavailable profiles and all remaining three-layer requirements stay open.

Previous increment: [crashed editor window recovery](262-crashed-editor-window-recovery.md)
reconciles terminated owners when the same recovery profile reopens, using browser
Web Locks and the original Remote/storage owners. It also fixes missing idle
notifications after source/native observations and related document operations.
All 420 editor tests, generated Gateway integration and final types/original gates
pass. All 17 affected Linux desktop cases have passing evidence on build 06 across
the single-window cleanup pass and the final 16-case regression. Spec 262 records
actual Client/Host termination, retained drafts/assets, native reconnect reloads,
inspected screenshots, failed attempts and exact source/process boundaries.
Permanent deletion, retention, legacy/unavailable-profile retirement and all
remaining three-layer work stay open.

Previous increment: [guarded attachment cleanup](261-guarded-attachment-cleanup.md)
adds coordinated editor holds, unused-file selection and recoverable attachment
Trash through original Remote/filesystem owners. All 411 editor tests and all
three final build-06 Linux desktop journeys pass, including undo-only references,
disconnect/reconnect, exact downloads, restoration, module and Host lifetime.
All 20 affected desktop cases have passing evidence across build 05 and final
build 06; spec 261 records the exact boundaries, failures, archived unintended
type-check output, inspected screenshots and process audit. Permanent deletion,
retention, crashed-owner retirement and all remaining three-layer work stay open.

Previous increment: [adaptive editor panes](260-adaptive-editor-panes.md)
adds complete wrapping titles, compact contextual controls, readable narrow
Markdown and responsive table actions through the existing editor owners. The
complete build-03 writing journey and all three real input-method journeys pass.
All twelve affected desktop cases have passing evidence across the build-02
native regressions and final build-03 source runs; final types/original gates and
inspected screenshots are recorded in spec 260 with preserved failures and exact
boundaries. Broader layout/input/accessibility/performance and all remaining
three-layer requirements stay open.

Previous increment: [native editor input](259-native-editor-input.md) fixes
composition handling in native/Markdown property renaming and the document
switcher. All three final real IBus/libpinyin journeys and all eight affected
desktop regressions pass on build 01, including actual candidate selection,
structured input, saved/reopened files and Chinese/light/narrow input. Types and
original gates pass. Spec 259 records native versus supplemental event boundaries,
inspected popup geometry/screenshots, preserved failures and the owned-process
audit. Other engines/platforms, narrow-pane usability, accessibility, performance
and the complete program remain open.

Previous increment: [durable attachment owners](258-durable-editor-attachment-owners.md)
persists acknowledged window references through original storage, retains them
after Host restart and hands off cleanly closed recovery while Remote remains
available. A full-suite failure exposed deferred extension withdrawal; the final
service revokes providers synchronously and drains disposal once. All 399 editor
tests, original Gateway integration and all 19 affected build-04 Linux desktop
journeys pass. Types/original gates, inspected screenshots and owned-process audit
are recorded in spec 258. Mutation fencing, crashed-owner retirement, retention/
cleanup and the entire three-layer program remain open.

Previous increment: [cross-window attachment review](257-cross-window-attachment-review.md)
adds original Remote Stream ownership and on-demand peer snapshots. The Host
retains known references on disconnect/timeout and rejects stale generation
receipts. Native renderer reload retains window identity. All 391 editor tests,
generated Gateway integration, the complete final two-Client/module-lifetime Linux
journey and all seven affected desktop regressions pass on build 10. Final types,
original gates and inspected dark/520px Chinese-light presentation have recorded
evidence in spec 257. Durable disconnected ownership, clean-close retirement,
retention/deletion and the complete three-layer program remain unfinished.

Previous increment: [editing attachment ownership](256-editing-attachment-ownership.md)
includes drafts from all editor instances on this page, inactive recovery, native
buffer/metadata/block-archive holds and detached CodeMirror undo/redo inspection.
The attachment panel labels editing-session references and merges duplicate
visible locations. Pending imports, corrupt recovery and unobserved files keep
the review incomplete. All 380 editor tests, all fourteen build-03 affected desktop
journeys and all five directly affected final build-04 desktop journeys pass.
Final types/original integration gates pass, screenshots are inspected and owned
desktop processes have exited. Spec 256 records the exact evidence and failures.
Coordinated cross-window ownership and
the remaining retention, library and delivery requirements stay open.

Previous increment: [attachment storage review and retention](255-attachment-retention.md)
repairs missing attachment inventory inputs from single-file moves, block transfers,
mixed moves, Trash, attachment repair and pending native source drafts. Registered
editor library scopes contribute to the observed inventory. Storage review adds
file/byte totals, no-recorded-use and recovery filters without exposing deletion.
All 372 editor tests pass. Ten final-build affected desktop journeys passed in
the original run; the remaining Markdown/PDF journey passes after correcting its
paint-readiness assertion, against unchanged build 03. Final types/integration
gates pass; spec 255 preserves the failed run and exact evidence boundaries.
Cross-window/undo accounting and recoverable cleanup/retention remain
required work, along with all remaining program layers.

Previous increment: [document folder relocation](254-document-folder-relocation.md)
extends the original move owner to complete regular trees, managed resources,
empty directories, exact binaries, permission bits and original Settings. All
364 editor tests pass before the final small guards/presentation adjustments;
all fourteen final folder/mixed-move domain cases pass. The build-01 Linux journey
passes actual files, settings, editing/undo, captured downloads and module/app
restart. The final build-05 20-journey desktop regression passes; its validation
manifest retains the earlier accessible-name failure and exact source boundaries.
Cross-workspace libraries, retention, expanded delivery and broader quality remain.

Previous increment: [mixed document moves](253-mixed-document-moves.md) adds
reviewed native/Markdown selection moves, simultaneous reference rewriting,
preserved history and originals, open-buffer relocation and restarted recovery.
All 357 editor tests and all 19 build-03 affected Linux desktop cases pass,
including moved views, exact files, late captured writes and actual module/app
restart. Final build 04 unifies single-file and batch recovery presentation;
all four directly affected desktop journeys pass. Final screenshots and
types/integration gates pass. The seven focused domain cases include an actually
killed Host. Folder-tree
relocation, cross-workspace libraries, retention, expanded delivery and broader
writing/input/performance qualification remain open.

Previous increment: [mixed document Trash and library selection](252-mixed-document-trash.md)
adds mixed native/Markdown removal, shared Trash, exact-source restoration,
relative-reference relocation and frozen history. Reviewed Markdown snapshots
remain separate from captured inodes, and later outside writes are downloadable.
All 350 editor tests pass on build-03 source; final types and original integration
gates pass. All 17 build-03 affected Linux desktop cases pass, including the
expanded captured-file download journey; final screenshots are inspected. Bulk/folder
moves, retention, broader quality and the full program remain incomplete.

Previous increment: [configurable document library folders](251-document-library-folders.md)
adds per-editor native discovery roots and a default creation/attachment location
through original Settings. Nested paths retain asset integrity, export/import,
history, Trash, pending uploads and saved views. Build 07 also admits explicitly
configured hidden/generated-parent Markdown roots to reviewed moves and durable
recovery after settings changes. All 343 editor tests and six final-build desktop
journeys pass across the serial run and corrected mixed-link fixture rerun;
19 other/overlapping build-06 cases pass. Original integration gates and final
types pass; actual files and dark/narrow Chinese screenshots are inspected.
Spec 251 records the exact source boundaries and every failed attempt. The full
program remains open.

Previous increment: [outgoing document clipboard](249-outgoing-document-clipboard.md)
packages local image bytes into external HTML while preserving internal block
formats and original resource/history ownership. The complete final build-06
Linux journey passes real Chrome/Writer copy, exact image bytes, internal paste,
guarded cuts, rectangular cells, undo/redo, newer-copy protection, repeated-file
capacity checks and recipient/module/app lifetime. All 334 editor tests and four
native tests pass. All twelve affected desktop cases have passing evidence across
the build-04 regression, build-05 cut repair and final build-06 journey; spec 249
records the exact source boundaries and failures. Final screenshots and type/
integration gates pass. The full three-layer program remains incomplete.

Previous increment: [cross-application clipboard](248-cross-application-clipboard.md)
retains mixed HTML images through the maintained parser and original attachment
owner. Actual Chrome/Writer/Calc copy, exact local image bytes, undo/redo, donor
exit, module/app restart and Chinese/light narrow presentation pass on Linux
build 05, including editable browser checkbox state. All 332 editor tests, native
clipboard intake tests and type/integration gates pass. All eleven affected
final-build desktop cases pass in one serial run. Outgoing media,
broader applications/platforms and the complete three-layer program remain open.

Previous increment: [source reading continuity](247-source-reading-continuity.md)
persists independent source/Markdown text anchors through the original draft
store, fixes phrase-reset restoration and final-close capture, and retains
navigation through browser anchoring during pane/content resizing. All 330 editor
tests, final types/integration gates and all seven build-09 Linux desktop cases
pass. All sixteen affected cases have passing evidence across the build-04 run
and final build-09 rerun; spec 247 records the failures and exact boundaries.
Final screenshots were inspected. Non-text restoration, broad quality and the
complete three-layer program remain open.

Previous increment: [multiline Markdown embeds](246-multiline-markdown-embeds.md)
extends wrapped local media/references, repairs widget cleanup and reuses bounded
parser contexts. Oversized frontmatter and source navigation are corrected through
the original owners, including a tracked CodeMirror measurement patch. All 327
editor tests, final types/integration gates and the expanded build-20 Linux journey
pass. All fifteen affected final-product desktop cases have passing evidence across
the serial run and two corrected-fixture reruns. Final screenshots were inspected;
spec 246 retains the failures and exact boundaries. Persisted source reading
positions, broader quality and the complete three-layer program remain open.

Previous increment: [inline PDF reading](245-inline-pdf-reading.md) adds native and
source-preserving Markdown page previews through the original Harness PDF service.
All 320 editor tests and all 14 build-05 Linux desktop cases pass. All four directly
affected final build-06 journeys also pass, including shared native preview/download
retry, actual page pixels, exact source, undo, original Worker termination and
module/app restart. Final dark and narrow Chinese/light screenshots are inspected;
types, locales and original integrity/API/Slot gates pass. Spec 245 records the
source boundaries, failed attempts and remaining limits. The full three-layer
program remains active and incomplete.

Previous increment: [portable Markdown exports](244-markdown-portable-export.md)
adds exact source/asset packages, independent HTML/PDF reading copies, shared
Markdown import and managed attachment hyperlinks through the original owners.
All 313 editor tests pass, and all six final build-09 Linux journeys pass,
including the strengthened export journey and all three repaired regression
fixtures. Actual read-only files, manual drafts, ordinary undo, cancellation,
source/attachment changes, restart, extracted Markdown, pointer-controlled
independent playback, PDF pixels and native reimport/reexport are covered.
Final dark, narrow Chinese/light, independent HTML/PDF and imported-media
screenshots are inspected. All 21 affected regressions have passing evidence
across the build-08 run and targeted build-09 reruns; spec 244 records the exact
boundaries and failed attempts. Types, locales and original integrity/API/Slot
gates pass. Linked-note collections and the full three-layer program remain open.

Previous increment: [editor actions, transforms and exporters](243-editor-extension-actions.md)
extends independent original Client modules to reviewed selection actions,
document transforms and downloadable exports on native documents and Markdown.
All 302 editor tests and the complete final build-11 Linux journey pass, including
the compact picker and inspected rich/Markdown/narrow screenshots. All 15 affected
final-build desktop cases pass across the private serial run and two clipboard
fixture reruns. Original Inspect also discovers extensions without invoking them.
Types, locales and original integrity/API/Slot gates pass. Spec 243 records the
exact source/build boundaries and every failed attempt. The complete
three-layer program remains active and incomplete.

Previous increment: [terminal output in documents](242-document-terminal-output.md)
extends the original capture module to native editable snapshots and connected
blocks. It retains original terminal reads, proposals, module providers and local
autosave. All 284 editor tests, four Host composition tests, the complete build-09
Linux journey and all 14 affected final-build desktop regressions pass. Exact-file
checks cover saved versus live output, unsaved pause in two panes, source loss,
cancelled/actual reconnect, unconfigured slash insertion, conversion undo and
independent HTML. Types, locales and original integrity/API/Slot gates pass;
final dark, paused, independent-export and 520px Chinese/light screenshots were
inspected. Spec 242 retains the pause and empty-binding regressions, the original
module-name pattern repair, all failed attempts and earlier unexplained pnpm
termination; the final standard pnpm entry also passes all 284 tests with exit 0.
Wider quality and the complete three-layer program remain open.

Previous increment: [cross-document block transfers](241-document-block-transfers.md)
adds native copy/move, mixed-content previews, repaired native/Markdown backlinks,
local recovery originals and complete undo after restart. All 277 editor tests
and the complete build-04 Linux desktop journey pass, including actual permission
failure/continuation, stale destination refusal, same-document panes and 520px
Chinese/light presentation. Sixteen focused transfer tests include actual killed-Host
recovery and retained manual source drafts. Renderer/Host/scenario types, locales
and original integrity/API/Slot checks pass. Final dark and narrow screenshots
were inspected. All 22 affected final-build desktop cases pass in one serial run.
Spec 241 retains the initial ordinary-file typing regression, its scoped repair and all failed
fixture attempts. Cross-format movement, direct cross-canvas dragging and the
complete three-layer program remain open.

Previous increment: [document saves and crash recovery](240-document-save-and-crash-recovery.md)
fixes pending file saves on native window close through the original Cordis/Client
lifecycle, connects editor recovery to the existing native browser-storage flush,
and respects unstored-content guards on window close and application quit. Nine
final build-05 Linux journeys pass, including version-named files, real permission
failures, renderer and whole-instance termination, manual Markdown drafts and
compact Chinese/narrow error presentation. All 261 editor tests and explicit
renderer/Host/scenario types pass. Screenshots were inspected; all 22 affected
desktop cases pass across the initial run and targeted reruns after correcting
obsolete fixture selectors. Spec 240 retains each failed attempt and its scope.
The complete program remains active and incomplete.

Previous increment: [document web cards](239-document-web-cards.md) adds native
bookmarks, original-provider metadata retrieval, explicit player loading and static
interchange. The first complete build-04 Linux journey and all 259 editor tests
pass. Fifteen affected build-04 desktop regressions pass. The complete final
build-06 Linux journey also passes contextual-paste geometry, keyboard focus,
concurrent-fetch, PDF, timeout and narrow-dialog checks. All four final-build
writing regressions pass; types and original integrity/API/Slot gates pass, and
dark, narrow Chinese/light, dialog, independent HTML and PDF screenshots were inspected.
Real third-party playback and desktop-origin/referrer qualification remain open;
fixture handshake evidence is not a live-service result. K07 and the complete
three-layer program remain incomplete.

Previous increment: [document columns](238-document-columns.md) adds native mixed-content
layouts, pointer/keyboard widths, column actions, original block dragging and full
undo through the existing document lifecycle. All 253 editor tests and the complete
build-06 Linux desktop-08 journey pass, including actual files, retained panes,
module/app restart, HTML reimport, independent HTML/PDF and a real 520px Chinese/light
window. Types and original gates pass; screenshots were inspected. All 14 affected
final-build desktop regressions pass. Final minimum/maximum keyboard-width geometry,
image/table containment and undo also pass. Wider layout/input/quality
qualification and the full three-layer program remain incomplete.

Previous increment: [native document history](237-native-document-history.md)
extends K09 with frozen rich previews, inline/structural differences, moved-and-edited
blocks and complete restoration undo. All 250 editor tests pass; the complete
build-06 rich-history Linux journey passes, including actual files, two editing
panes, nested captured references, module/app restart and actual 520px Chinese/light
presentation. Renderer/Host/scenario types pass and screenshots were inspected.
All three final-build history journeys pass. Eleven other/overlapping build-05
regressions pass; its Markdown duplicate-alert failure is fixed and passes in the
final run. Spec 237 records the exact evidence boundaries. Retention/storage policy,
broader quality and the full three-layer program remain incomplete.

Previous increment: [Markdown version history](236-markdown-version-history.md)
extends K09 with local exact-byte snapshots, highlighted comparisons, guarded
restore, ordinary undo, manual-draft checkpoints and history-preserving moves.
All 246 editor tests and the complete build-05 Linux history journey pass.
Renderer/Host/scenario types pass; dark and 520px Chinese/light screenshots were
inspected. All 18 affected serial build-04 desktop regressions pass; build 05 adds
only history-dialog pagination/overflow fixes. Retention/storage policy,
native rich comparison and broader quality remain; the full program is incomplete.

Previous increment: [Markdown reusable content](235-markdown-reusable-content.md)
extends K05 with ordinary-file templates/fragments, reference-safe insertion and
rich native/Markdown previews. The complete build-05 Linux reuse journey passes,
including exact files, autosave/manual preferences, stale previews, undo and
module/app restart. All 236 editor tests and 15 affected serial build-05 desktop
regressions pass. Dark and Chinese/light screenshots were inspected; types and
original integrity gates pass. Cross-format reuse, linked bundles and broader
quality remain. The full three-layer program remains active and incomplete.

Previous increment: [Markdown visual tables](234-markdown-visual-tables.md) extends
D07 to source-preserving ordinary Markdown cells, row/column operations, alignment,
keyboard navigation and native clipboard matrices. All 230 editor tests and the
complete build-08 Linux desktop journey pass, including exact saves/undo, manual
preferences, find/replace, composition events, nested tables and module/app
restart. All 15 affected serial build-08 desktop regressions also pass, including
native writing, both link interactions, built-in configuration, Markdown media,
files/conflicts, references, attachment repair, selection Agent and technical
content. Final dark and Chinese/light screenshots were inspected; types and
original integrity gates pass. Broader table parity and all program layers
remain incomplete.

Previous increment: [document link interactions](233-document-link-interactions.md)
fixes explicit Markdown completion ignoring immediate Enter, native first-entry
hover, late reopening after Escape and stale editor-state subscriptions after
mount. All 222 editor tests and nine build-09 Linux desktop journeys pass across
three repetitions, including actual files, undo, retained-editor remounts and the
complete mixed-link workflow. All 15 affected serial build-09 regressions also
pass, including block/table/image/search controls, reading, panes, Markdown media,
files/conflicts, references, selection Agent and technical content. Final dark and
Chinese/light screenshots were inspected; types and original integrity gates pass.
The full three-layer objective remains active and incomplete.

Previous increment: [Markdown formulas and diagrams](232-markdown-formulas-and-diagrams.md)
extends K08 with source-preserving inline/display math and Mermaid previews.
All 222 editor tests and the strengthened build-06 Linux desktop journey pass,
including pointer editing, exact undo/autosave, parser failure/retry, nested
containers, large-note input/navigation and Worker/module/app lifetime. Dark/wide
and 720px Chinese/light screenshots were inspected. Nine of ten affected serial
desktop regressions pass; the mixed-link journey misses a native hover preview
before opening Markdown, then passes unchanged in isolation. Two of three further
repetitions pass; the other inserts a newline instead of accepting a visible
Markdown completion candidate. Those failure records remain in spec 232; spec
233 subsequently identifies their causes and verifies the scoped repairs. No
program layer is complete.

Previous increment: [Markdown selection Agent](231-markdown-selection-agent.md)
extends A01 through the original conversation, provider and selection Tool.
All 216 editor tests and ten affected serial build-04 desktop journeys pass, including
exact file undo, manual-save preference, outside-write guards and module lifetime.
Dark/wide and 520px Chinese/light review screenshots were inspected after fixing
dialog sizing. Three approved-cloud repetitions pass on build 04 with 18 actual
model requests, reviewed acceptance/rejection, exact original-file restoration
and unchanged attachments. Native selection, structured proposals, module blocks,
Markdown file/link/embed workflows and editor composition regressions pass.
This is not completion of the three-layer objective.

Previous increment: [Markdown document references](230-markdown-document-references.md)
extends K04 with source-preserving live Markdown document/section/paragraph embeds.
All 208 editor tests and 13 related serial Linux desktop journeys pass on final
build 04, including rich/media rendering, local bytes, source loss/recovery,
unavailable-after-remount behavior, undo and module/app restart. Final dark and
520px Chinese/light screenshots were inspected. The full three-layer objective
remains active; richer authoring, multiline decorations, portability and wider
quality/delivery requirements remain open.

Previous scoped checkpoint: [document selection Agent](227-document-selection-agent.md)
adds native selection actions through the original conversation and Tools,
reviewed acceptance/rejection and full undo. The final build-07 selection and proposal/Inspect desktop journeys pass, and all
184 editor tests pass on final source. Ten affected serial desktop regressions
and three approved-cloud repetitions pass on build 06; build 07 fixes only the
near-limit document proposal payload. Cloud runs verify rewrite, translation and
explanation with actual file/asset preservation. Spec 227 records exact evidence
and prior failures.
The later Markdown selection increment is recorded above; broader quality and the
full three-layer objective remain incomplete.

Previous scoped checkpoint: [module-defined document blocks](228-document-module-blocks.md)
adds independent chart/control providers, slash insertion, ordinary local autosave,
guarded undo, read/review protection and readable fallback on provider stop.
All 191 editor tests pass on final build-08 source. Its module, portability and
source desktop journeys pass after the fallback-text correction. Fourteen
build-06 regressions and three build-07 module/selection/technical journeys pass,
including editor/app lifecycle and actual 520px Chinese/light presentation.
Spec 228 records the source/build boundaries, strengthened tests and failures.
This does not complete A04/A06 or the full three-layer objective.

Previous scoped checkpoint: [document references](229-document-references.md) adds
native document/section/block link authoring, live read-only embeds, rich saved
fallback, backlinks, explicit copy refresh/detach with undo and static rich export.
All 200 editor tests and nine serial build-05 desktop regressions pass. The final
build-06 reference journey also passes the nested-guide correction and actual
520px Chinese/light geometry. Spec 229 records the intermediate failures, source
boundaries and complete evidence. The subsequent Markdown increment is recorded
above; the full program remains open.

This is the full user-approved three-layer objective. Earlier source-editor
checks do not demonstrate completion of this program. Each item stays open until
implementation and matching user-facing evidence exist. Scope must not be reduced
to the features easiest to test. The built-in module retains original Cordis,
Harness runners, Settings, authorization, module lifecycle and cloud Agent route.
No project/task-management system is introduced.

## Native file-drop checkpoint

Spec [250](250-native-document-file-drop.md) fixes a document-level conversation
listener rejecting editor file drags, and upstream multi-file insertion reversing
OS order. The build-02 real Nautilus/XTest journey passes native/Markdown drops,
local bytes, native batch undo/redo, read-only/title refusal, deleted-source
independence and module/app restart. All 334 editor tests, twelve affected
final-build desktop regressions, types and original integration gates pass.
This adds scoped Linux Xwayland evidence for D06/D08/D10/D11, not native Wayland,
every platform or completion of any program layer.

## Architecture decisions

Use the maintained BlockNote block editor (ProseMirror/Tiptap) for structured
writing and its mature selection, formatting, nesting, drag handles, menus,
tables and media controls. CodeMirror remains a source/code editing surface.
Both belong to the existing editor module. New dependency licenses are recorded
in the project notices; no proprietary BlockNote add-ons are required.

Structured documents use a documented, versioned JSON file with stable document
and block IDs, stored in ordinary local library directories (`Notes` by default). The format preserves
blocks and extension data exactly. Markdown import/export and direct Markdown
editing must have explicit fidelity rules; no lossy serializer may silently
replace the canonical structured document. Assets are ordinary local files.
An exportable format is not by itself proof that cross-app workflows work.

The original Host filesystem owns guarded text writes. A module-owned document
service supplies durable documents, attachment transport, history and queries
through original Cordis and private RPC. This is domain storage, not a replacement
runtime, plugin registry or Settings database. Every save checks its read version;
external changes cannot be overwritten silently. Client recovery is supplemental.

## Layer 1: daily writing

| ID | Requirement | Proof required | State |
| --- | --- | --- | --- |
| D01 | Direct editing; readable headings, lists, quotes and links; source access | Real desktop edit/render/source round-trip | partial: structured editing and canonical JSON source round-trip pass; direct Markdown live/source presentation, local images, checkbox editing and exact file preservation pass markdown-files-desktop-03.log. Shared Markdown discovery/search/navigation has scoped evidence in spec 220; spec 224 adds decoded reference/Wiki images, direct audio/video import/playback and unchanged source files. Broader dialects, format parity and quality remain |
| D02 | Inline bold, italic, strike, highlight, code and links; keyboard and selection toolbar | Desktop interactions and document bytes | verified in Linux writing journeys, including highlight, links and restart; broader formatting corpus remains |
| D03 | Paragraph, headings, nested lists, quote, divider, callout, toggle and code blocks | Create/edit/save/reopen each type | basic vocabulary verified in writing journey 18; broader input/technical-content qualification remains |
| D04 | Searchable keyboard-accessible slash menu | Desktop keyboard insertion | partial: native heading/table/PDF insertion verified; Markdown standard block insertion is tracked in [337](337-markdown-block-insertion.md) |
| D05 | Block dragging, nesting, duplication, deletion and type conversion | Desktop actions, undo and restart | scoped Linux implementation: native reordering/nesting/duplication/conversion, cross-file native/Markdown move/copy, library and direct canvas drops, and exact-file history undo exist (specs 279, 285, 289). Spec 290 adds exact-text dragging between same-file Markdown panes with manual drafts and ordinary CodeMirror undo. Spec 291 adds ordered/unordered/nested Markdown list destinations, actual context numbering, local assets, references, guarded review and restart recovery. Spec 292 adds individual/adjacent/nested source-item selection and removal, shared definitions, preserved first-block types and actual cross-format move/copy/undo/restart. Spec 333 adds independent-window native/Markdown move/copy on the same workspace and Host, original conversion review and journal/undo, actual OS dragging, media, dirty third peers, source closure and module lifecycle. Spec 384 adds same-file native/Markdown window transfers through the original planner and journal, with scoped Linux evidence. Unrelated Hosts/workspaces and broader provider/input/performance quality remain |
| D06 | Cross-block selection and structured clipboard transfer | Browser/desktop copy/paste, loss checks | partial: internal transfer and external HTML fixtures pass; spec 248 adds real Chrome/Writer/Calc rich paste, mixed images, exact local asset bytes, undo/redo and donor/module/app restart with build-05 Linux evidence. Spec 249 adds scoped outgoing Chrome/Writer PNG/rich-content, exact internal formats, guarded cuts, rectangular cells, newer-copy protection, repeated-resource bounds and module/app lifetime on build 06. Spec 275 adds original-owner rich Markdown intake, immediate native resources/links, whole-selection media, complete undo and stale/lifetime refusal with final-build targeted Linux evidence. Wider media/application/layout fidelity and platform qualification remain |
| D07 | Visual tables: cells, rows, columns, widths, pasted data | Desktop table journey | native tables have Linux evidence for rows/columns, cells/Tab, HTML paste, widths, save and restart. Spec 234 adds ordinary Markdown cells, row/column insertion/deletion/movement, alignment, Tab growth, TSV/HTML paste and exact-source undo/save with a passing build-08 desktop journey. Spec 331 adds visual formatting, links and line breaks through original cell selections; spec 334 adds local cell images/audio/video/PDF/files, original inline attachment intake, maintained playback, exact undo and isolated suggestion drafts. Its 925 editor logic cases and seven Linux workflows retain the build/test boundaries in that checkpoint. Spec 335 adds persistent Markdown widths through ordinary delimiter weights. Spec 336 adds native merge/split and header controls plus table alignment conversion; horizontal, vertical and rectangular collaborative undo retain peer input through the original command/history, with exact canonical reopening, offline-to-live joining and scoped final-build desktop qualification. Arbitrary nested blocks and broader qualification remain |
| D08 | Paste/drop images; resize, caption, alt text, replace and original | Clipboard/drop, asset bytes and reopened note | native clipboard paste, handler-level File drop, pointer resize, details, replacement, original and restart verified. Spec 223 adds Markdown clipboard/drop/import, escaped relative links, mapped origin, receipt recovery and managed repair; spec 224 adds decoded inline/reference/Wiki presentation and bounded dimensions. Spec 246 adds multiline image/media presentation with scoped build-20 Linux evidence. Spec 248 adds real Chrome embedded-image and Writer temporary-file clipboard intake through original attachment ownership. Spec 250 adds actual Nautilus/XTest native and Markdown image/PDF/file drops, ordered native batches, batch undo, source removal and module/app restart on build 02. Spec 334 adds actual system PNG clipboard intake inside Markdown cells, inline escaped insertion, exact bytes and undo; its initial table-cell file drops use DOM handler dispatch. Spec 344 subsequently qualifies actual Nautilus/XTest mixed-file drops into primary/private cells. Specs 352–355 add single-step Markdown batches, direct image details/sizing, local replacement and explicit web-image import through original owners. Spec 356 shares native details and local/URL replacement with private suggestions, preserving cancellation, undo, restart and acceptance; its 84 source cases, ten final-build Linux workflows and ten checks pass with independently verified assets and offline exports. Spec 357 adds explicit details/localization for existing remote Markdown images, no implicit fetch, real interrupted-import recovery and independent offline ordinary/table image rendering; its 149 source cases, ten browser conversion workflows, sixteen desktop workflows and ten checks pass. Spec 358 adds existing native table-image details, local/URL replacement, dimensions/reset and original viewing in primary/private editors. Its 85 source cases, ten conversion workflows, fourteen final-build desktop workflows and ten checks pass, including actual retry after private node-view remounts, undo, restart, acceptance and independent offline exports. Spec 359 adds direct native cell insertion and spec 360 adds pointer/keyboard sizing. Spec 361 qualifies actual system clipboard and Nautilus image-batch intake in primary/private native cells, with one-gesture undo, original durable receipts, failed-import restart and offline exports. All 109 affected source cases, fifteen Linux desktop workflows and ten engineering checks pass within its recorded build/test-only boundary. Cropping, automatic remote-HTML localization, non-image inline cell attachments, advanced layout, broader format parity, native Wayland and other file managers/platforms remain unqualified |
| D09 | One-step new document; editable title and default local directory | Fresh profile journey without path prompts | verified on Linux desktop |
| D10 | Automatic actual-file saves and saving/saved/error/retry states | Disk reads after typing without Save | scoped Linux evidence: native and named-file autosave, manual preference and pending-write ownership; spec 240 adds actual-file verification immediately after window close/application quit, real permission failures, latest-draft retry and translated compact errors. Broader providers/platforms and interruption timing remain |
| D11 | Attachment ownership survives rename, move, restart and export | Portable copy opened separately | partial: native title edits, copies, moves, trash/restore and restart verified; native Markdown/HTML export packages, independent HTML consumption and asset reimport into a separate workspace pass document-portability-desktop-07.log. Spec 223 adds ordinary Markdown import ownership and restart; spec 225 adds reviewed Markdown move/rename with attachment/backlink maintenance, original downloads and interrupted recovery. Spec 244 adds exact-source Markdown/HTML packages with preserved relative assets, independent HTML/PDF consumers, extraction into a separate workspace and native reimport/reexport. Spec 253 adds reviewed mixed-document batch moves; spec 254 adds complete regular-tree relocation with managed assets, exact binaries, history references and Settings, all with scoped Linux evidence. Specs 268 and 306 add linked-note bundles and external Markdown collections through original publication and attachment owners. Retention cleanup and broader asset/consumer qualification remain |
| D12 | Durable recovery, external-write conflicts and failed saves | Crash/failure/concurrent-writer tests | partial: conflicts, module recovery, storage faults and interrupted file operations; spec 240 adds actual Linux renderer and whole-instance termination, hidden manual Markdown drafts, native failed-write recovery and close/quit refusal when both file and browser persistence fail. Browser acceptance is not an fsync guarantee; broader platforms, remote transports and interruption timing remain |
| D13 | File/title management, move/copy/trash/restore | Real filesystem and UI journey | scoped Linux evidence covers individual organization, folder creation, mixed Trash (spec 252), mixed selection moves (spec 253), and complete regular folder-tree relocation with empty folders, permissions, non-document files, Settings and unified recovery (spec 254). Spec 316 adds reviewed native/Markdown Trash disposal, age selection, outside-write warnings and explicit continuation after process interruption. Spec 321 adds opt-in scheduled cleanup of verifiable, unchanged completed Trash copies through the original owner, with exact final-source/desktop boundaries recorded there. Spec 322 adds separate completed Markdown restoration-copy review/downloads/disposal and an independent automatic policy, with changed/missing/legacy copies retained and exact scoped qualification. Spec 367 adds separate-note recovery from retained histories even after the original file disappears, preserving originals and ordinary continued writing. Cross-workspace organization, other operation originals, special-file/extended-attribute parity and broader platform qualification remain |
| D14 | Fast title switcher, recents, favorites, back/forward | Keyboard and restored navigation | scoped Linux evidence now includes mixed Markdown/structured navigation, shared tabs, same-title paths, selected source buffer restoration and saved favorites; broader accessibility and configurable discovery remain |
| D15 | Integrated preferences and outside configuration | Live Settings changes and stale-write refusal | scoped Linux verification: spec 266 adds preset/custom fonts, color controls, preview/discard, theme reset and a shared right-side drawer, correct native/live/source typography scope, guarded external changes/reload, keyboard focus, unchanged files/undo and module/app restart. Broader input/accessibility and independent-module workflows remain |
| D16 | Structured-document find/replace, options, navigation and undo | Rich content, marks, metadata, folded matches and restart | scoped Linux body-search evidence; spec 295 adds mapped matches across adjacent prose, multiline inputs and rich replacement/undo. Nontext blocks, separate cells and layout containers bound runs; titles/metadata remain separate |
| D17 | Multiple structured-document views, pinning and retained position | Independent views, navigation and restart | scoped local Linux evidence covers tabs/pins, separate notes and synchronized same-note panes, independent undo, mapped carets and shared-save/conflict recovery. Spec 287 adds mixed native/Markdown panes, retained reading positions, manual drafts, independent undo, closing either side, hidden native tab closure and restart. Spec 288 adds simultaneous source files and same-file peers, independent modes/undo/reading, one actual-file writer, manual drafts, outside refresh/merge, PDF/reference presentation, native/source transitions and restart. Wider D18, accessibility, performance and quality work remain |
| D18 | Reading mode, statistics and full reading-position restoration | User-visible controls and restart | partial: per-pane reading mode, live statistics and semantic text anchors across delayed images, font/library/pane changes and restart pass the scoped Linux journey in document-reading-desktop-06.log and the 20-journey document-reading-regressions-02.log; spec 246 adds scoped in-memory source positions, including long wrapped lines and reading away from the caret. Spec 247 adds durable source text anchors, immediate-close capture, module/app restart, external-edit mapping, phrase-reset restoration and resize navigation, with all 330 editor tests and all seven final build-09 desktop cases passing. All sixteen affected cases have passing evidence across build 04 and the final rerun; exact boundaries remain in spec 247. Spec 266 fixes reproduced ordinary-scroll/maximize loss and passes final build-06 native/source reading after the 17-case build-05 regression. Spec 286 adds per-file Markdown reading and statistics with real copy/search, read-only guards, exact local bytes, original undo, external changes, restart and narrow presentation. Spec 287 adds mixed-pane reading-position recovery and fixes recent source scrolling lost when module navigation hides the canvas before persistence. General non-text selection restoration and wider quality qualification remain |
| D19 | Optional side-by-side block columns and mixed-content composition | Pointer/keyboard layout editing and persistence | scoped Linux evidence in spec 238: native two/three/four-column creation, text/image/table layouts, pointer/keyboard widths, reorder/add/stack, original cross-column/page dragging, source and pane synchronization, autosave/undo, HTML/PDF export, HTML reimport and module/app restart. Actual 520px Chinese/light presentation stacks without changing saved data. Broader nested/media/input/accessibility/performance qualification remains |

## Layer 2: mature personal knowledge

| ID | Requirement | Proof required | State |
| --- | --- | --- | --- |
| K01 | Full-text search across notes with snippets and filters | Indexed fixture set and UI results | scoped Host/Linux evidence now covers combined structured/Markdown saved-content search, snippets, pagination and path/identity filters; tag/property filters now include Markdown frontmatter (spec 222); reusable-content filters cover both formats (spec 235); property calendar ranges cover both formats (spec 315), while modification dates remain native-only. Spec 319 measures 2,000/5,000-note mixed libraries, fixes mutation freshness and qualifies original filesystem search with actual desktop navigation, exact autosave/undo and restart. Broader scale/providers and sustained-use quality remain |
| K02 | Heading outline and section navigation | Desktop click/keyboard navigation | Native and ordinary Markdown have scoped Linux keyboard/pointer evidence; spec 286 adds duplicate-heading identities, exact source offsets, restored first-heading styling and restart/narrow presentation. Wider input/accessibility remains |
| K03 | Internal links, autocomplete, backlinks, hover preview and rename maintenance | Linked-note journey and persisted IDs | native stable-ID workflows have scoped Linux evidence. Spec 221 extends title/path completion, previews, authored Markdown links and saved-content backlinks across formats; final desktop qualification is recorded there. Spec 225 adds reviewed Markdown rename/move rewriting and recovery with scoped evidence; spec 282 adds scoped native/local-Markdown identity following. Spec 329 adds reviewed outside-Markdown link repair, optional outgoing rebasing and original interrupted recovery with 66 final-source cases and four final-build Linux workflows. Spec 330 extends repair to whole outside-moved folders with nested notes/resources and original recovery, qualified by 72 affected cases and five final-build Linux workflows. Independent internal renames, broader move/provider coverage, cross-workspace portability and quality remain |
| K04 | Block/section references and embedded documents/blocks | Source updates and stable reference tests | Native links/embeds, saved fallback, explicit refresh/detach, rich export and lifecycle have scoped evidence in spec 229. Spec 230 adds source-preserving Markdown document/section/paragraph embeds, relative media, source loss/remount behavior and module/app restart, with 208 domain tests and 13 related desktop journeys passing on build 04. Spec 246 adds multiline presentation and original-resource cleanup. Richer authoring, cross-workspace linked bundles and broader quality remain |
| K05 | Tags, properties, templates and reusable fragments | Save/reuse/query across restart | scoped native metadata, template and fragment workflow passes document-reuse-desktop-06.log and the 27-journey document-reuse-regressions-01.log, including restart, property queries, slash insertion, rich/opaque blocks, attachments, independent instances and stale-version guards; spec 222 adds Markdown frontmatter controls and common tag/property filtering; spec 235 adds ordinary Markdown templates/fragments, collision-safe reference labels and rich previews with a passing build-05 Linux journey. Spec 267 adds unified cross-format template/fragment reuse with explicit previews, managed media, metadata, complete undo and scoped Linux restart evidence. Broader quality and advanced metadata schemas remain |
| K06 | Local PDF preview and audio/video playback, generic file cards | Actual fixtures and runtime loading/playback | native local WAV/VP8 WebM, two-page PDF and text-file fixtures, playback/preview/download, details, replacement/undo, move/copy/restart and missing-file retry verified. Spec 223 extends actual media/PDF and resource inventory to Markdown through attachment details; spec 224 adds inline local audio/video and reference/Wiki images, playback lifetime checks and existing-reader PDF actions. Spec 244 also qualifies independent HTML pointer playback and imported native media/managed attachment hyperlinks on final build 09. Spec 245 adds native and Markdown inline PDF pages, source-preserving page fragments, original-reader access, native preview choice, shared retry and real Worker disposal with scoped final build-06 Linux evidence. Spec 246 adds multiline embed forms with scoped source/lifetime evidence. Spec 334 brings original image/audio/video/PDF/file owners into visual Markdown cells, including playback retention, source access, retry, disposal and shared attachment discovery; its exact qualification boundaries remain in that checkpoint. Wider codecs/platforms and complete attachment management remain |
| K07 | URL links, bookmark cards and supported embeds | Explicit fetch/embedding error and success paths | partial: native bookmarks, original-provider metadata retrieval, contextual clipboard conversion, local autosave/undo, search/source/history and static HTML/Markdown/PDF interchange have scoped final build-06 Linux evidence (spec 239). Explicit YouTube/Vimeo frame loading, cross-origin handshake, failure/retry/unload/timeout and lifecycle pass with fixtures. All 259 editor tests, 15 build-04 regressions and four final-build writing regressions pass. Spec 314 adds portable Markdown web cards, local authoring, explicit original-provider metadata retrieval and player lifecycle, with 85 domain cases and nine final-build Linux workflows within its stated scope. Real provider playback, desktop-origin/referrer eligibility and broader embed coverage remain open |
| K08 | Math and Mermaid rendering/editing | Rendered formula/diagram and source preservation | scoped structured display/inline formulas and Mermaid workflows pass document-technical-desktop-07.log and the 30-journey technical regression on build 07; interchange, restart, invalid source and same-note panes exercised. Spec 232 adds ordinary Markdown previews with exact source, pointer editing, parser recovery and lifecycle evidence on build 06. Broader syntax/input/performance/accessibility qualification remains |
| K09 | Version history, diff and restore | Historical content and current-write conflict checks | Native rich frozen comparison, structural/inline differences and complete restoration undo have scoped final build-06 Linux evidence in spec 237, including two editing panes, captured nested references and actual complete undo. The related regression failure and final correction are recorded there. Spec 236 adds exact Markdown history, highlighted source comparison, guarded restoration, manual drafts, full undo and moved-file history, with 246 editor tests, the complete build-05 Linux journey and 18 affected build-04 desktop regressions passing. Spec 236 records the final dialog-only changes; spec 284 adds explicit age/latest cleanup and interrupted continuation. Spec 321 adds optional bounded background cleanup for histories of currently discovered native/Markdown notes, with preserved latest versions, ordinary saves between batches and explicit interrupted recovery. Spec 366 adds discovery and separately enabled cleanup for all retained locations; spec 367 adds rich preview, exact source download and guarded recovery as a new native/Markdown note through original owners. Damaged archives, other recovery originals and broader quality remain |
| K10 | Markdown/HTML/PDF import/export and asset portability | Round-trip/content comparisons and PDF inspection | partial: Markdown/HTML conversion, attachment ZIPs, independent HTML reading and canonical package reimport pass the interchange journey; native PDF reading copies with Chinese, embedded local image pixels, table pagination, paper options and lifecycle checks pass document-pdf-desktop-06.log; spec 244 adds exact original Markdown packages (including BOM/mixed line endings), read-only/manual-draft export, standalone HTML playback, PDF content/image checks, shared import and attachment-link reexport with scoped final build-09 Linux evidence. Spec 268 adds original-format linked bundles. Spec 306 adds reviewed Markdown folder/multi-file/ZIP intake, ordinary files and attachments, relative Wiki destinations with retained visible labels and original resumable publication. Spec 317 adds linked reading websites with local navigation/search, actual passage links and rendered attachments, with scoped independent-browser qualification. Spec 336 carries native/Markdown/HTML table alignment and bounded pixel colgroups, preserves native/HTML spans, and discloses merged-cell/per-cell-alignment loss in Markdown. Spec 357 repairs table image loss through original Markdown/HTML intake, schema, transclusion and export, preserving linked images and mixed text with actual export-preview and independent offline pixel checks. Native conversion remains explicitly lossy; full native table-image authoring, complete external-app state, larger vaults and broader real-world format fidelity remain |
| K11 | External file changes, conflict resolution and merge | External editor/Agent changes, retain both variants | partial: structured-document observation and reviewed merging pass document-external-desktop-02.log; ordinary-file refresh, merge/undo, stale comparisons, copies and restart pass markdown-files-desktop-03.log. Spec 282 adds scoped native/local-Markdown identity following with retained drafts/history and desktop restart evidence. Spec 329 adds reviewed outside-Markdown link repair through original in-place writes, hints, source guards and recovery, with scoped final-build evidence. Spec 330 adds reviewed outside-folder repair with stale tree/resource guards, preserved originals and actual interrupted-process continuation. Independent internal renames, broader move/provider coverage, rich comparison and general structural position mapping remain pending |
| K12 | Source/direct-editor fidelity, unsupported-content preservation | Format corpus and round-trip tests | partial: canonical JSON source and native packages preserve rich/opaque data. Direct Markdown shares an exact source buffer and preserves BOM, mixed endings, frontmatter and unsupported syntax in the scoped Linux journey; wider dialects, clipboard/media and interoperability corpora remain |

## Layer 3: agentic composition and expanded delivery

| ID | Requirement | Proof required | State |
| --- | --- | --- | --- |
| A01 | Selection Agent actions with preview, accept/reject and undo | Approved cloud Agent desktop journey | Native six-action and approved-cloud evidence remains in spec 227. Markdown shares the original Agent/Tool and source review, acceptance/rejection, exact undo and saving preferences; all 216 editor tests, ten affected build-04 desktop journeys and three approved-cloud repetitions pass (spec 231). Spec 265 adds public native/Markdown selection reads and the original review component in an independent module view, with actual desktop and keyboard-focus evidence. Broader writing-quality and accessibility remain |
| A02 | Stable block-aware external read/edit/configuration APIs | Original Inspect discovery and competing edits | scoped implementation: contract v8 retains stable-ID proposals, rich review, guarded acceptance, full undo and competing-edit refusal (spec 226), plus extension discovery (spec 243). Spec 264 adds enabled-editor discovery, unopened native/Markdown search and exact saved reads through original Inspect, and explicit Client opening with retained drafts/undo. All 431 editor tests and all ten affected Linux cases have passing evidence across builds 03/04; schema/guide failures, final source boundaries and remaining limits are recorded there. Spec 265 adds selected-only original Inspect reads and independent companion review, saving/undo, stale refusal and restart. Cross-workspace libraries and broader quality remain |
| A03 | Module-defined charts/controls/dashboard blocks | Independent module registers and renders block | scoped native implementation: original Client providers register workspace-scoped blocks; independent chart/control insertion, editing, read/review refusal, pane synchronization, conditional undo, export and restart pass the Linux journey (spec 228). Wider provider/accessibility/performance qualification remains |
| A04 | Explicit static snapshot versus updating content, terminal linkage | Real terminal capture and live-provider update | scoped Linux implementation verified in spec 242: original-module snapshots, exact-source connected blocks, explicit retained captures, two-pane unsaved pause, reconnect, editable conversion/undo, shared observation, read/history protection and readable provider fallback. All 284 editor tests, four Host composition cases, the complete build-09 journey and 14 affected final-build regressions pass. Wider platform/input/performance and richer static exports remain |
| A05 | Extension persistence and readable fallback when provider stops | Save/restart/disable/re-enable with content intact | scoped native implementation: exact saved bytes survive provider disable/re-enable; readable summaries, original data, stale callback refusal, local render-failure retry and editor/app restart pass the independent-module journey (spec 228). Wider provider lifecycle and quality qualification remain |
| A06 | Extensible insert menu, selection actions, transforms and exporters | Independent module registration and disposal | scoped Linux implementation verified: provider-owned native slash entries remain in spec 228. Spec 243 adds original Client registration/disposal, native/Markdown selection actions, transforms and exporters, explicit review/download, guarded local saves and complete undo. All 302 editor tests, the complete build-11 journey and all 15 affected final-build desktop cases pass across the serial run and corrected-fixture reruns. Original Inspect discovery passes; final screenshots are inspected. Wider provider/input/accessibility/performance qualification remains |
| A07 | Cross-device synchronization with offline changes and conflict handling | Two independent clients/stores and reconnect | in progress under spec 270: scoped keep-both copies, original downloads/restores, offline/restart, drained previews, renewed finite manifest locks, server refusal of late writes, actual publishing/captured-asset Host termination and lost-acknowledgement retry; build 11 adds rich native/Markdown comparison, full source, version-bound media, stale refusal/refresh and dismissal focus. Spec 320 adds independent two-way exchange during conflicts, connected media/copy waiting, preserved baselines and accurate partial progress, with all 46 affected source cases and five final-build Linux workflows passing. Broader provider/network and comparison fidelity, interruption/concurrency, larger-library costs and retention remain |
| A08 | Portable sharing and publication | Separate consumer opens published/exported artifact | partial: extracted HTML with local attachments opens in an independent Chromium consumer without Rove services; spec 268 adds linked original-format bundles and cross-workspace recovery/navigation. Spec 317 adds linked reading websites with offline search/navigation, media and actual passage targets, independently qualified after closing Rove and moving original sources away. Its exact build/run boundaries are recorded there. Spec 332 adds explicit local/LAN reading links, stable snapshot updates, expiry and revocation through isolated original Harness WebServer scopes. Its 20 affected cases and two final-build Linux workflows qualify real restart, module Disable/Enable, resource denial and independent native/Markdown reading within the recorded boundaries. Internet hosting, authenticated access workflows, complete storage recovery/retention and broader external-consumer interoperability remain |
| A09 | Comments, suggested edits, simultaneous editing and access control | Two-client collaboration and denied-write checks | Native comments, replies, resolution and reviewed independent-client file merging have scoped Linux evidence in spec 308. Spec 309 adds durable private rich drafts, independent pane ownership and close protection. Spec 310 adds explicit continuation when targets change/disappear, private composing during write failure/conflict and visible link/size limits. Spec 311 adds native text suggestions through original captured-passage, proposal, saving and full-document undo owners. Specs 312–313 add source-anchored Markdown discussions and source replacements with private recovery and exact body/decision undo. Spec 323 adds concurrent native/Markdown editing, independent undo, durable local saves and explicit read-only following through the original workspace Host, with independent Linux desktop qualification. Spec 324 adds ephemeral participant rosters, persistent display names and mapped native/Markdown selections, with independent desktop evidence and preserved original undo/saving. Spec 325 qualifies interrupted live drafts through actual Client/Host termination and original comparison/merge. Spec 326 adds native full-block suggestions, private media, independent rich review and original whole-document acceptance/undo/redo, with exact final-build and preceding-build boundaries. Spec 327 adds native discussion acceptance while live, original authoritative version guards, source-preserving transactions, concurrent typing protection and explicit body/decision undo/redo, with 129 affected cases and five final-build desktop workflows within its stated limits. Spec 328 adds original live/source Markdown structural suggestions, visual table editing, private media/recovery, independent rich review and original undo, with 117 cases and seven Linux workflows within its exact build boundaries. Spec 336 repairs same-row and cross-row table-merge undo with retained peer text, exact canonical reopening and original independent histories. Offline-to-live joining, merged-file rejoining and subsequent read-only following pass in two independent Clients within its final-build boundary. Spec 368 adds durable Host invitations, enforced roles/revocation in both original authorities and an unmounted document-only original-WebServer carrier, with scoped domain/Host/HTTP and existing desktop qualification. Specs 369–376 subsequently connect authorized resources, original recipient editors and local recovery, desktop invitation/lifecycle controls, owner reopening and integrity-checked offline page preparation. Actual browser restarts with the listener stopped retain exact local drafts without changing owner files. Same-profile invitation tabs acquire exclusive recovery ownership before constructing editors; explicit close retains undurable drafts. Browser editing requires a secure context and Web Locks. Spec 377 adds optional certificate-file HTTPS through the original WebServer and desktop settings, actual encrypted editing/media/recovery, and cleanup of unfinished TLS handshakes. Recipient trust, reachable IPv4 DNS/address setup and independent physical-device qualification remain open. Offline attachment binaries/editing, verified personal identities, cross-format structural proposals and broader recovery/scale acceptance remain open; a named bearer grant is not a personal account, and self-selected following does not supply authorization. |

## Quality gates across all layers

- Coherent prose typography and media layout; dark/light, narrow panes, EN/ZH.
- Chinese IME, clipboard, undo, block selection and focus behavior are exercised.
- Keyboard and accessibility checks cover the actual document controls.
- A documented corpus covers long documents, many notes and media-heavy notes;
  benchmark startup, editing and memory instead of asserting performance.
- Real-model work uses only the already approved cloud settings in AGENTS.md.
- Existing terminal/module workflows, original upstream integrity, type, locale,
  API and Slot gates remain required. No frozen release or daily profile mutation.
- Completion requires a requirement-by-requirement final evidence audit. Until
  then the thread goal remains active, including across progress turns.

## Progress

- Baseline inspected: built-in source editor, no structured block UI, no disk
  autosave, no note/asset repository. The prior 198 checkpoint remains historical.
- Implementation started with the document model, original-provider storage,
  autosave and BlockNote integration. No layer is yet accepted.

## Verified foundation checkpoint

The default built-in view now opens a structured local document library. Creating
a note does not prompt for a path. Typing updates a real `Notes/*.rove.json` file
after a debounce, with the original filesystem version guard. Browser recovery
only supplements disk storage. Failed recovery writes are visible, and the
existing editor service retains undurable drafts across a module restart in the
same page. An unreadable original file leaves its pending draft accessible.
Conflicts support a separate copy that preserves the outside file.

Document preferences have their own font, size, line height and page width in
the same original Settings namespace. Source editing keeps its code preferences.
The independent preferences module can select either surface, and the Inspect
contract describes the extra configuration fields. Structured block mutation
and Agent preview APIs are still absent; the existing terminal insertion module
continues to address source buffers.

Original attachment upload/store services carry media to a native streaming
publication inside `Notes/assets`. Both new and deduplicated assets are checked
against their digest and size. Asset reads reject traversal and targets outside
the assets directory. Unknown block types display their text and stored JSON;
copying such a note retains its exact original block data. This fallback is not
a completed third-party block registration API.

The Linux desktop journey uses temporary profiles and workspaces. It creates
and types into a note, inserts a heading and table through the slash menu,
checks actual files without pressing Save, pastes a real system-clipboard image
and restores the previous clipboard, restarts, reloads media, introduces an
unknown block from disk, retains a conflicting draft across module disable /
enable, saves a separate copy, changes EN/ZH and dark/light, and verifies internal
and external document preferences plus stale-form refusal. Narrow settings can
be closed with an ordinary pointer click. Screenshots were visually reviewed.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-desktop-11.log` | Structured document desktop journey: 1/1 passed; no page or console errors |
| `.artifacts/document-desktop-08.log` | Source editor and terminal-composition regressions: 2 passed; its earlier document failure remains recorded and was corrected in the later journey |
| `.artifacts/document-tests-final.log` | Controller, repository, original Host and recovery tests: 11/11 passed |
| `.artifacts/document-slot-tests-final.log` | Slot scanner tests: 3/3 passed |
| `.artifacts/document-host-types-final.log` | Host TypeScript passed |
| `.artifacts/document-types-07.log`, `.artifacts/document-test-types-04.log` | Renderer and desktop-scenario TypeScript passed |
| `.artifacts/document-desktop-build-final.log` | Final source desktop build passed; upstream directive and bundle-size warnings remain |
| `.artifacts/document-i18n-04.log` | 1,311 EN/ZH messages passed |
| `.artifacts/document-harness-01.log`, `.artifacts/document-shell-01.log` | Original Harness and shell integrity passed |
| `.artifacts/document-api-02.log`, `.artifacts/document-slots-02.log` | API and 73 Client Slot contracts passed |

Integration testing caught and fixed real defects: a CommonJS build selecting
Node crypto in the browser, a dictionary containing functions being passed to
structuredClone, undefined table properties rejected by the original JSON RPC,
colliding upstream stylesheet names, an empty media placeholder URL throwing,
menus covering the settings close button, compounded heading font sizes and
stale translations inside custom block renderers. These checks do not establish
general Notion/Obsidian parity.

At that foundation checkpoint, full-text search, navigation, outline and history
inspection were still absent. The following checkpoint supersedes those limits;
it does not complete any layer of the program.

## Library and history checkpoint

The library now searches complete document text, including table text, with
snippets, quoted phrases, tag/folder/date filters and pagination. Host fixtures
exercise external edits, renames, deletions, malformed files and invalid dates.
The UI restores favorites, recents, navigation and the selected document across
restart. A keyboard title switcher and clickable heading outline are available.

History supports comparison of complete block data and guarded restoration.
Tests reject stale current and historical versions, retain the displaced version,
and preserve typing performed during a pending restoration. The desktop journey
also verifies refusal after an external writer changes the current file. The
comparison UI currently presents text and optional block JSON; this is not a
polished visual diff for formatted text, tables and media.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-library-tests-02.log` | Controller, repository, index, navigation, history concurrency and original Host tests: 16/16 passed |
| `.artifacts/document-library-desktop-02.log` | Document foundation, library/history, source editor and terminal composition: 4/4 Linux desktop journeys passed |
| `.artifacts/document-library-harness.log`, `.artifacts/document-library-shell.log` | Original Harness and shell integrity passed |
| `.artifacts/document-library-api.log`, `.artifacts/document-library-slots.log`, `.artifacts/document-library-slot-tests.log` | API freshness, 73 Slot contracts and 3/3 Slot tests passed |
| `.artifacts/document-library-benchmark.json` | 1,000 notes / 20 blocks each / about 10.46 MB JSON: 407 ms cold Host search, 88 ms warm median over 10 samples |

The benchmark covers Host search only. Renderer startup, sustained typing,
media-heavy documents, memory over long sessions, actual IME behavior and full
accessibility remain unqualified. Desktop evidence predates the final Host-only
summary-copy and calendar-validation adjustments; the 16-test run includes them.

At this checkpoint, folder/trash operations were still absent; the file-lifecycle
checkpoint below supersedes that limitation. Internal links, Markdown
interoperability, complete media handling, module-defined blocks, Agent document
editing, sync, publication, collaboration and packaged license/source delivery
remain required. No cloud model test, frozen release update or daily
desktop-profile modification was performed for this checkpoint.

See [the capability audit](200-document-editor-capability-audit.md) for the
user-facing feature list and remaining usability gaps. That audit is an inventory,
not a reduction of this program's scope or a claim of Notion/Obsidian parity.

## Local file lifecycle checkpoint

The library now lists empty and populated folders and creates documents in the
selected folder. Existing document actions include physical move/rename,
same-folder duplication, reversible Trash and restoration to the original or an
alternate path. Document ID, block data, attachments, favorites and history
survive these operations. Occupied names and stale observations are refused.

Native file operations use original filesystem identities, Host-path mapping,
and the existing Harness policy owner and writable-root definition. They do not
introduce another module runtime or permission system. Captured files remain
recoverable across interruption; fixtures cover both capture-before-publication
and publication-before-cleanup. A deliberate competing writer test verifies
that both the captured content and the new occupant survive. Read-only policy
permits Trash inspection and refuses native mutations.

Testing found and fixed a real fast-input bug: creating a document briefly left
the previous document editable. Creation/opening now suspend the displayed
editor while the active document changes. The controller still retains edits
arriving programmatically during a move or Trash operation. Desktop testing also
fixed the location selector's accessible name. Screenshots of the move dialog,
Trash collision handling and Chinese narrow-window dialog were reviewed.

Another reproducible defect allowed a shared search scan to publish entries it
had read before a completed move/Trash operation. Mutations now invalidate the
scan generation, and overlapping scans repeat before returning results. The
regression fails in `.artifacts/document-files-index-race-before.log` and passes
in the final 20-test suite.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-files-tests-04.log` | 20/20 controller, Host, repository, recovery and concurrent-index tests passed |
| `.artifacts/document-files-desktop-03.log` | 5/5 Linux desktop journeys: structured editor, file lifecycle, library/history, source editor and terminal composition |
| `.artifacts/document-files-desktop-final.log` | 2/2 file-lifecycle and library/history journeys passed after the final Host index fix |
| `.artifacts/document-files-build-final.log` | Final source desktop build passed; existing bundle-size and upstream directive warnings remain |
| `.artifacts/document-files-host-types-04.log`, `.artifacts/document-files-types-final.log`, `.artifacts/document-files-test-types-final.log` | Host, renderer and desktop-scenario TypeScript passed |
| `.artifacts/document-files-i18n-final.log` | 1,395 EN/ZH messages and owned copy checks passed |
| `.artifacts/document-files-harness.log`, `.artifacts/document-files-shell.log` | Original Harness and shell integrity passed |
| `.artifacts/document-files-api.log`, `.artifacts/document-files-slots.log`, `.artifacts/document-files-slot-tests.log` | API freshness, 73 Slot contracts and 3/3 Slot tests passed |

The implementation is specified in
[Local document files and recovery](201-document-files-and-recovery.md).
Same-filesystem native operations are the current delivery scope; cross-mount
copy/delete fallback, permanent Trash deletion, folder restructuring and storage
retention remain open. This checkpoint is not a power-loss, cross-platform or
full accessibility qualification. No model inference, frozen release preparation
or daily desktop-profile mutation was performed. All three layers of the full
editor program remain incomplete.

## Writing and structured search checkpoint

Checkpoint date: 2026-12-11.

Block controls now cover duplication, move up/down, deletion, callout tones,
inline code and native pointer reorder. Selected roots receive new structural
IDs on duplication; preserved extension fields survive deletion/undo and copies.
Image controls expose alternative text, caption, filename, width, original view
and replacement. Pointer resizing, local attachment bytes and restart are tested.
Tables pass row/column insertion/deletion, cell keyboard navigation, HTML table
paste, pointer width changes, autosave and restart.

Structured find/replace supports case, whole-word and regular-expression options,
next/previous results, folded-content reveal, single/all replacements, independent
undo steps and local persistence. It retains hyperlink marks and opaque metadata.
Searching alone does not change the stored revision. Zero-width navigation,
capture groups, literal dollars and invalid expressions have explicit coverage.
Search works on editable body text; title/metadata discovery and cross-text-block
matching are separate limits. Source-buffer search remains independent.

Integration evidence exposed three layout defects: dependency stylesheets with
unexpanded imports, a workspace frame that scrolled horizontally when browser
focus moved, and narrow docking measurements permanently hiding the document
library. The editor bundles its dependency CSS locally; the workspace frame clips
without scrolling; narrow overlay state is separate from wide-pane preferences.
Search suppresses the floating formatting toolbar so it cannot cover matches.

Unit and desktop tests also caught dropped hyperlink attributes and a leading
dollar sign during replacement. The query adapter retains shared non-inclusive
marks; a tracked one-condition pnpm patch repairs the upstream dollar parser.
The original Harness sources remain unchanged. Three older workspace test
expectations were corrected to use the actual disabled unconfigured composer
and current Running module label; terminal execution and recovery assertions
remain in place.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-writing-regressions-02.log` | 13/13 Linux source desktop journeys passed: document foundation, files, library/history, four writing journeys, two source/module-editor journeys and four terminal/workspace-layout journeys |
| `.artifacts/document-search-tests-02.log` | 25/25 editor tests passed, including link fidelity, capture groups, zero-width results and literal-dollar replacement |
| `.artifacts/document-search-host-tests.log` | 1/1 original Host editor integration passed |
| `.artifacts/document-writing-build-final.log` | Final source build passed; existing bundle-size and upstream directive warnings remain |
| `.artifacts/document-search-host-types.log`, `.artifacts/document-search-types-final.log`, `.artifacts/document-search-test-types-final.log` | Host, renderer and desktop-scenario TypeScript checks |
| `.artifacts/document-search-i18n-final.log` | 1,430 EN/ZH messages verified across 156 owned sources |
| `.artifacts/document-search-harness.log`, `.artifacts/document-search-shell.log` | 5,099 original Harness and 8 shell-integration files intact |
| `.artifacts/document-search-api.log`, `.artifacts/document-search-slots.log`, `.artifacts/document-search-slot-tests.log` | API freshness, 73 Slot contracts and 3/3 Slot tests passed |

Earlier failures remain recorded, including writing runs 18–23, search runs 02–04
and broad regression run 01. The final run supersedes those specific failures;
it does not erase them or prove untested workflows. Current screenshots were
reviewed for table layout, dark highlight contrast, image dialogs and Chinese
light/narrow search controls.

See [Document writing and search](202-document-writing-and-search.md). Chromium
composition is not OS input-method qualification; handler-level File drop is not
file-manager qualification. Long-document performance, broader accessibility,
crash durability, multi-document views, Markdown interoperability, remaining
media, linked notes, Agent actions, independent block providers, synchronization,
publication, collaboration and packaged license/source delivery remain open.
No real model was called and no daily profile or frozen runtime was modified.
All three layers and the full thread goal remain active and incomplete.

## Structured tabs and retained-state checkpoint

Checkpoint date: 2026-12-11. This is partial progress on D17 and D18, not
acceptance of independent editing panes or the complete editor program.

The document toolbar now includes structured-note tabs with pin/unpin, close and
keyboard navigation. Open identities, pins and selected tab restore after restart.
Each visited note retains its own BlockNote instance, archive and undo/redo while
switching, including a round trip through the separate source editor. Only the
active editor DOM is mounted. Text caret and scroll positions persist with file
version checks; changing a file externally invalidates the retained editor.

Switch and close operations still flush the active note first. Failed saves retain
that note and its pending recovery. Callback guards reject a different document
or editing generation. Clean duplication respects the 24-tab limit before writing
a file; recovery copies replace their pending tab without losing the original file.
Closing the last tab leaves an empty editor after restart without deleting notes.

Desktop testing found two actual lifecycle problems: editable-state remounts could
reset remembered scroll to zero, and the final startup mount could reset a restored
caret. Observers now ignore transitional DOM and restore selection on actual mounts.
A later test-selector failure reflected the extra accessible pinned-tab label; the
fixture now locates the title within that name. No substantive assertion was removed.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-views-desktop-final.log` | 2/2 final source desktop journeys: document foundation and structured tabs. Checks actual files, independent undo, caret/scroll, pins, keyboard navigation, restart, source-editor round trips, external changes, Chinese/light/narrow controls and closing the final tab |
| `.artifacts/document-views-regressions-02.log` | 13 original document/source/terminal/layout journeys passed; the new view journey failed on its pinned-tab locator and is superseded by the targeted final run above |
| `.artifacts/document-views-tests-final.log` | 30/30 editor tests, including view persistence, stale callbacks, failed saves, metadata validation and capacity/recovery boundaries |
| `.artifacts/document-views-build-final.log` | Final source desktop build passed; existing bundle and upstream directive warnings remain |
| `.artifacts/document-views-types-final.log`, `.artifacts/document-views-scenario-types-final.log`, `.artifacts/document-views-host-types.log` | Renderer, desktop-scenario and Host TypeScript checks passed |
| `.artifacts/document-views-i18n-final.log` | 1,437 EN/ZH messages verified across 156 owned sources |
| `.artifacts/document-views-harness.log`, `.artifacts/document-views-shell.log` | 5,099 original Harness and 8 shell-integration files intact |
| `.artifacts/document-views-api.log`, `.artifacts/document-views-slots.log`, `.artifacts/document-views-slot-tests.log` | API freshness, 73 Slot contracts and 3/3 Slot tests passed |

The final focused run follows a small capacity guard and translated-error change;
the earlier 13-journey regression predates only those final adjustments. Earlier
scroll/caret failures and both broad runs remain recorded. Final dark/wide and
Chinese/light/narrow screenshots were visually reviewed.

See [Document tabs and retained editing state](203-document-tabs-and-position.md).
Independent panes, multiple pending documents, same-document synchronization,
reading mode/statistics, broader selection/accessibility/performance qualification,
and all outstanding Layer 2/3 requirements remain open. No model inference, frozen
runtime preparation or daily desktop-profile mutation was performed. The full
objective remains active and incomplete.

## Independent document panes checkpoint

Checkpoint date: 2026-12-11. This supersedes the preceding checkpoint's single
active buffer and single pending draft limitations. D17 remains partial.

Two different documents can be edited in separate panes, with independent undo,
caret/scroll state, save queues and errors. Navigation retains a failed draft in
its own buffer instead of preventing another note from opening. Closing a pane
keeps its document and pending save; closing a dirty document still requires a
successful save or explicit recovery. Same-document simultaneous views remain
unsupported: selecting a note visible elsewhere focuses its existing pane.

Recovery stores all pending documents and checks their disk versions separately.
The module retains all undurable drafts through disable/re-enable. Recovery is
owned synchronously at construction, so disabling a module before its view opens
cannot erase pending drafts or saved pane assignments. Malformed recovery entries
are retained and reported without hiding valid records. An acknowledged background
save advances its document's saved-position version; external reload does not
validate an obsolete position. An inactive failed tab is focused before recovery
actions are offered, preventing a separate copy of the wrong document.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-panes-tests-final.log` | 36/36 editor tests passed, including independent writes, concurrent typing, multi-draft recovery, malformed recovery and stop-before-mount behavior |
| `.artifacts/document-panes-regressions-01.log` | 15/15 Linux desktop journeys passed: document foundation, files, library/history, writing/search, tabs/panes, source/module composition and terminal/layout |
| `.artifacts/document-panes-desktop-final.log` | 2/2 final targeted desktop journeys passed: document foundation and independent panes, including actual files, independent undo, two conflicting drafts, module restart, app restart and separate-copy recovery |
| `.artifacts/document-panes-build-final.log` | Final source build passed; existing upstream directive and bundle-size warnings remain |
| `.artifacts/document-panes-types-final.log`, `.artifacts/document-panes-scenario-types.log`, `.artifacts/document-panes-host-types.log` | Renderer, desktop-scenario and Host TypeScript checks passed |
| `.artifacts/document-panes-i18n.log` | 1,446 English/Chinese messages checked across 157 owned sources |
| `.artifacts/document-panes-harness.log`, `.artifacts/document-panes-shell.log` | 5,099 original Harness files and 8 shell-integration files intact |
| `.artifacts/document-panes-api.log`, `.artifacts/document-panes-slots.log`, `.artifacts/document-panes-slot-tests.log` | API freshness, 73 Slot contracts and 3/3 Slot tests passed |

The broad 15-journey run preceded the final close-button CSS and malformed /
never-mounted recovery safeguards. The final 36-test run and two targeted desktop
journeys include those changes. Earlier failures remain recorded: three navigation
assertions were updated to require preserved background drafts rather than blocked
navigation; a restart-caret regression was repaired through saved-position version
updates and ProseMirror focus restoration. The broader run includes that passing
caret regression.

The final dark/wide and Chinese/light/stacked screenshots were visually inspected;
pane-close controls no longer truncate. Narrow tab navigation is still cramped,
and passing these journeys does not establish finished visual usability.

See [Independent document panes and recovery](204-independent-document-panes.md).
Same-document synchronized views and async attachment completion after a canvas is
hidden remain open, alongside reading mode, statistics, mixed-content position
restoration, crash/accessibility/performance qualification and the remaining
Layer 2/3 requirements. No model inference, frozen runtime preparation or daily
desktop-profile changes were performed. The full objective remains incomplete.

## Editor lifetime and attachment checkpoint

Checkpoint date: 2026-12-11. Retained editing instances and their mutation
subscriptions now belong to DocumentSession rather than the mounted canvas.
Delayed attachment completion remains associated with the original document
after switching notes or opening the source editor. Upload status and unload
protection include background notes. Document close, copy, reload, move and
history replacement refuse to race an unfinished upload or import.

Desktop testing exposed the original module lifetime boundary: private Host RPC
may be revoked before Client disposal completes. An acknowledged upload now
retains its original-provider receipt in the placeholder block's extensible
properties and existing recovery. A new authorized module instance resumes the
import and clears the receipt. Conflicting disk versions remain protected. This
does not change Harness stop order or create another transport, authorization
layer or storage database. It does not recover bytes never acknowledged by the
upload provider.

Out-of-order uploads cannot overwrite a later choice for the same block. Failed
uploads do not suspend ordinary text saving. Invalid receipts retain their
original data, and failed imports expose an explicit retry. The image-details
dialog continues to require Apply for its previewed replacement.

The first broad regression also exposed asynchronous navigation handoffs. The
destination pane now disables its title and content while opening another note;
transient mount events cannot overwrite retained positions. The other pane stays
usable. Keyboard journeys wait for the selected document to become editable,
and the table-resize journey waits for the actual resize cursor before dragging.
All previous persistence, undo, history, file-ownership and width assertions remain.

See [Editor lifetime and attachment recovery](205-document-editor-lifetime-and-attachments.md).
Same-document synchronized panes, full media/file interoperability, reading mode,
linked notes, Agent/module composition, synchronization/collaboration and all
other outstanding program requirements remain open. No real model, frozen runtime
or daily desktop profile was used by this increment.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-lifetime-tests-04.log` | 41/41 editor tests passed, including upload ordering, staged receipt recovery, failed upload retry and ordinary document/file/history behavior |
| `.artifacts/document-lifetime-regressions-02.log` | 16/16 final Linux desktop journeys passed: document foundation, files, library/history, tabs/panes, delayed uploads, writing/search, source/module composition and terminal/layout |
| `.artifacts/document-lifetime-build-04.log` | Final source build passed; existing upstream directive and bundle-size warnings remain |
| `.artifacts/document-lifetime-types-04.log`, `.artifacts/document-lifetime-scenario-types-04.log`, `.artifacts/document-lifetime-host-types.log` | Renderer, desktop-scenario and Host TypeScript checks passed |
| `.artifacts/document-lifetime-i18n-final.log` | 1,450 English/Chinese messages verified across 158 owned sources |
| `.artifacts/document-lifetime-harness.log`, `.artifacts/document-lifetime-shell.log` | 5,099 original Harness and 8 shell-integration files intact |
| `.artifacts/document-lifetime-api.log`, `.artifacts/document-lifetime-slots.log`, `.artifacts/document-lifetime-slot-tests.log` | API freshness, 73 Slot contracts and 3/3 Slot tests passed |

The final broad run follows the navigation guard, attachment-order safeguards and
test-readiness changes. Earlier desktop attempts 01/02 and broad regression 01
remain recorded as failures; broad regression 01 passed twelve journeys but
exposed the four handoff/resize issues described above. Final attachment and
restored-table screenshots were visually inspected. Attachment bytes and document
contents were checked independently of rendered status labels. These scoped
results do not establish general crash durability, complete multimedia support,
Notion/Obsidian parity or completion of the full thread goal.

## Same-document panes checkpoint

Checkpoint date: 2026-12-11. Local D17 workflows are now qualified; D18 and the
full three-layer objective remain incomplete.

Open in other pane displays one note twice. Both views share its canonical
buffer, title, save queue, attachment ownership and recovery draft, while keeping
independent undo, mapped carets and scrolling. Closing the first pane preserves
the surviving view's identity. Both assignments and text positions restore on
restart. A conflicting draft saved as a separate copy replaces both matching
panes without overwriting the outside file. This is synchronous local editing
through public ProseMirror transactions, not cross-device collaboration.

Domain testing exposed mutation of a frozen restored pane-slot array; initialization
now copies it. Navigation temporarily prevents pane closure so an asynchronous
destination or recovery copy cannot be redirected into a different surviving
pane. The position guard now identifies the actual navigating pane, allowing
the other view of the same note to continue recording its position.

Two initial desktop attempts exposed remaining D18 work: late image layout and
library-width changes can move the viewport after restoring raw scroll offsets.
Those failures remain recorded. Exact scroll assertions now isolate an unchanged
layout without media; the media restart separately checks actual loaded images
and retained text carets. This is a deliberate evidence boundary, not a fix or
acceptance of semantic reading-position restoration. Narrow columns, toolbar
density, reading mode, statistics and mixed-content selection remain open.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-sync-tests-04.log` | 45/45 editor tests passed, including mapped undo/selection across distinct schemas, appended normalization, divergence refusal, shared buffers, stable pane slots and navigation during attempted pane closure |
| `.artifacts/document-sync-regressions-01.log` | 17/17 Linux source desktop journeys passed: document foundation/files/library/writing/search/views/uploads, same-note panes, source/module composition and terminal/layout |
| `.artifacts/document-sync-desktop-04.log` | Final targeted same-note journey passed with added bold-mark and table creation/cell-edit/undo/restart checks; also verifies headless upload completion, exact asset bytes, shared title and conflict-copy recovery |
| `.artifacts/document-sync-build-03.log` | Final source desktop build passed; existing upstream directive and bundle-size warnings remain |
| `.artifacts/document-sync-renderer-types-02.log`, `.artifacts/document-sync-editor-host-types-02.log`, `.artifacts/document-sync-scenario-types-03.log` | Renderer, editor Host and desktop-scenario TypeScript passed |
| `.artifacts/document-sync-i18n-02.log` | 1,452 EN/ZH messages checked across 159 owned source files |
| `.artifacts/document-sync-harness-01.log`, `.artifacts/document-sync-shell-01.log` | 5,099 original Harness and 8 shell-integration files intact |
| `.artifacts/document-sync-api-01.log`, `.artifacts/document-sync-slots-01.log`, `.artifacts/document-sync-slot-tests-01.log` | API freshness, 73 Slot contracts and 3/3 Slot tests passed |

The broad run includes the final product-source changes. The last targeted run
adds richer structural assertions without further product changes. Earlier
domain/desktop failures remain in the artifacts. An unscoped root TypeScript
invocation also failed because it included unrelated source trees without their
package compiler settings; it is not treated as a required-package type check.
The successful checks above use the explicit renderer, editor Host and scenario
configurations.

See [Same-document panes](206-same-document-panes.md). This increment runs with
temporary profiles and no model inference, daily-profile mutation or frozen
runtime preparation. It does not finish multimedia, linked notes, interoperability,
semantic Agent editing, independent module blocks, sharing, synchronization,
collaboration, crash qualification or the remaining input/accessibility/performance
requirements. All three layers remain incomplete.

## Local multimedia checkpoint

Checkpoint date: 2026-12-11. Local audio/video/file blocks retain BlockNote's
original schemas and serialization while presenting playback controls, captions,
attachment details, replacement, loading errors and retry. PDF slash insertion
uses the existing file panel; preview opens the original Harness resource reader
through scoped sidebarRight injection. Downloaded copies use the actual attachment
bytes. The editor introduces no native-window dependency or alternate runtime.

Shared local resource leases release unused media and keep playing audio loaded
offscreen. Players retain their geometry while the source is cleared and the
decoder unloaded. Original attachment RPC reads now carry checked file versions;
Client assembly refuses mismatched versions or lengths between chunks. MIME
fallback accommodates files whose operating system supplies no useful type.

The first desktop run found a real CSP omission blocking Blob playback. The owned
renderer now explicitly permits local media. The second run reached playback but
waited for an offscreen download link; it now scrolls to the card before using the
loaded resource. Additional long-document assertions in attempt 05 found an
offscreen player retaining its source in the previous build. Attempt 06 passes
after the geometry/unloading fix. Earlier renderer declaration errors are also
resolved with explicit public return types. Failed records remain available.

The final media journey checks real WAV/VP8 WebM playback time and video pixels,
two PDF page colors, PDF slash/file-picker insertion, exact download bytes,
captions, video visibility/width, staged replacement cancellation, applied
replacement and undo/redo. It verifies move/copy bytes, restart playback, missing
asset failure/restoration/retry and offscreen resource/geometry/playback behavior.
Dark and Chinese/light/narrow screenshots were visually reviewed; crowded narrow
tabs and toolbar density remain explicit usability work.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-media-tests-04.log` | 49/49 editor tests passed, including sharing/revocation, exact bytes, cancellation, cross-chunk changes, image pins, path validation and MIME fallback |
| `.artifacts/document-media-regressions-01.log` | 18/18 Linux desktop journeys passed: documents/files/library/writing/search/views/uploads/panes/media, source/module composition and terminal/layout |
| `.artifacts/document-media-desktop-06.log` | Final media journey passed after the geometry/decoder fix, including offscreen release, retained height, reload and continued playback until pause |
| `.artifacts/document-media-shared-panes-final.log` | Final same-note panes journey passed, including rich content, independent undo, shared recovery and delayed image uploads |
| `.artifacts/document-media-build-06.log` | Final source desktop build passed; existing upstream directive and bundle-size warnings remain |
| `.artifacts/document-media-renderer-types-06.log`, `.artifacts/document-media-host-types-02.log`, `.artifacts/document-media-scenario-types-07.log` | Renderer, editor Host and final desktop-scenario TypeScript passed |
| `.artifacts/document-media-i18n-03.log` | 1,475 EN/ZH messages verified across 163 owned sources |
| `.artifacts/document-media-harness-02.log`, `.artifacts/document-media-shell-02.log` | 5,099 original Harness and 8 shell-integration files intact |
| `.artifacts/document-media-api-02.log`, `.artifacts/document-media-slots-02.log`, `.artifacts/document-media-slot-tests-02.log` | API freshness, 73 Slot contracts and 3/3 Slot tests passed |

The broad desktop run precedes the final media geometry/unloading change. The
final media and same-note journeys use the subsequent build. Domain resource/Host
code is unchanged after the 49-test run. These records qualify fixture workflows,
not every codec, native file-manager drag/drop or large-media performance.

See [Local document media](207-document-media.md). OS open/reveal, attachment
management and safe cleanup, portable export, remote media and network embeds
remain incomplete. Full Blob assembly is not streaming playback. D18 position
restoration, linked notes, interoperability, semantic Agent edits, independently
provided blocks, sync/sharing/collaboration and the remaining quality requirements
stay in scope. The full three-layer goal remains active. No inference, daily-profile
mutation, frozen release update or managed runtime preparation occurred.

## Linked notes and reading checkpoint

Internal links now use stable workspace-local identities, with completion,
excerpt previews, other-pane navigation and saved-content backlinks. Title and
file-location changes retain references and authored aliases. Missing and
ambiguous identities are visible errors. The final link journey exercises actual
system clipboard copy/paste/undo and preview-button navigation. See
[Internal document links](208-document-links.md) for evidence and boundaries.

Reading mode and live statistics belong to the built-in document module. Reading
mode is independent per pane, survives restart and keeps its existing editor/undo
when editing resumes. Statistics count authored body text, table cells and
captions using native language-aware word/grapheme segmentation.

View metadata now includes stable block/text or media anchors. The scoped reader
journey demonstrates retained visible text through delayed real image decode,
font/library changes, collapsed sections, restart and same-document peer edits.
Contextual panels reserve side/bottom space; panes arrange themselves according
to remaining width. Temporarily hidden library controls retain their filters.

The first broad run records 17 passes and three failures. Explicit outline
navigation, inactive-pane closure and a recovered-draft notice appearing between
pointerdown and mouseup exposed real interaction defects. Build 10 incorporates
the fixes, and all four targeted library/pane/reader workflows pass in
`.artifacts/document-reading-targeted-02.log`. The 55-test editor suite, renderer,
Host and scenario types, locale, upstream integrity, API and Slot gates also pass
within their recorded scopes. The final broad regression passes all 20 desktop
journeys in `.artifacts/document-reading-regressions-02.log`. A subsequent
test-only addition verifies read-only internal/nested-block navigation and the
body search shortcut in `.artifacts/document-reading-desktop-06.log`, on the
same product source. Details and exact records are in
[Document reading](209-document-reading.md).

General non-text selection restoration, replacing the anchored passage itself,
complete keyboard/IME/accessibility and sustained-use performance remain open.
Interoperability, reference authoring/embeds, metadata/templates, attachment
management, technical content, semantic Agent editing, independently supplied
blocks, synchronization, sharing and collaboration remain part of the full goal.

## Document interchange checkpoint

The built-in module now imports Markdown, HTML, native documents and single-note
ZIPs, and exports Markdown/HTML packages containing ordinary local attachments
and an exact structured source file. Conversion details describe presentation,
metadata, custom-block and workspace-link limits. Native package reimport keeps
block data, tags and properties while assigning a new document identity and
remapping self-links. Original files are not overwritten.

The scoped Linux journey verifies independently rendered HTML, image bytes in a
separate workspace, missing/corrupt assets, HTML sanitization, data-URL images,
malformed native-block rejection and restart. The domain suite passes 59 tests.
The 21-journey broad desktop regression passes on build 06; the final import-only
validation guard and selected-file presentation are covered by the targeted
journey on build 08. Build, type,
locale, upstream integrity, API and Slot checks pass within their recorded scopes.
See [Document interchange](210-document-interchange.md) for exact evidence.

Direct Markdown source round trips, external watching/merge,
multi-note migration, publication and the other two layers' unfinished work
remain required. This checkpoint does not complete the three-layer program.

## PDF reading-copy checkpoint

Document export now offers native PDF output with paper, orientation, margins
and page numbering. Local image bytes are verified and embedded; audio/video/file
attachments become references and remote media becomes links. Unknown block data
remains in the source while its readable fallback appears in the PDF. The export
dialog explains these differences from the canonical document/package.

The isolated Chromium print window has no app preload or Host access. Cancellation,
module disposal, owner navigation and failures release its window and job entry.
After the initial regression, a held image-byte read exposed cancellation waiting
for preparation to finish. The final implementation returns immediately on abort
and discards late preparation results, without replacing the original lifecycle.

The 23-journey desktop regression passes on build 04. Both PDF journeys pass on
final build 05, including that cancellation reproducer, actual extracted Chinese
text, all table rows and final content, independently rendered local image pixels,
paper dimensions, numbering, unchanged source bytes, corrupted/undecodable images,
native cancellation/retry, module stop, navigation and renderer isolation. The
59 editor tests, final build/types, locale, original integrity, API and Slot gates
pass within the scopes recorded in [PDF reading copies](211-document-pdf.md).

This is scoped Linux source evidence. Remote image pixels remain blocked by the
original app policy; the PDF fixture records that denial and exports a link.
It does not establish remote embeds, direct Markdown/source fidelity, external
watching/merge, metadata/templates, attachment management, block references,
technical content, Agent editing, independent block providers, synchronization,
publication, collaboration or the full quality/platform/release requirements.
The three-layer program remains active and incomplete.

## External document changes checkpoint

Structured documents now observe outside writes through the original Host
filesystem. Clean documents refresh in existing views; pending local drafts retain
their common base and external version for reviewed three-way merging. Independent
text changes combine, while overlapping edits, incompatible type conversions and
ambiguous structures require choices. Apply checks the current local and disk
versions and validates the combined editor content before publication. Complete
merge undo restores the prior local metadata and body. Recovery retains the base
across restart and ignores invalid optional bases without discarding the draft.

The final Linux source journey verifies same-note panes, existing canvas/caret and
unchanged-layout position retention, local undo, invalid/missing/replaced-file
retention, library discovery on focus, independent and conflicting merges, stale
previews, conversion choices, complete merge undo and restart recovery. Final
English/dark and Chinese/light comparison screenshots were inspected.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-external-tests-02.log` | Earlier structural-layout failure: 65 passes, one failure |
| `.artifacts/document-external-tests-05.log` | Final 69 editor tests pass |
| `.artifacts/document-external-regressions-01.log` | 24/25 desktop journeys pass; new-file polling in the source-editor test fails immediately on ENOENT |
| `.artifacts/document-external-desktop-02.log` | Final source build: all four targeted journeys pass, including strengthened external-change checks, shared panes and the corrected complete source-editor journey |
| `.artifacts/document-external-build-02.log`, `document-external-types-04.log`, `document-external-host-types-02.log`, `document-external-scenario-types-03.log` | Final build and renderer/Host/scenario types pass |
| `.artifacts/document-external-i18n-03.log`, `document-external-harness-01.log`, `document-external-shell-01.log`, `document-external-api-01.log`, `document-external-slots-01.log`, `document-external-slot-tests-01.log` | 1,602 EN/ZH messages, original integrity, API, 73 Slot contracts and three Slot tests pass |

The broad run precedes the last conversion/schema and optional-base safeguards;
the final unit and four desktop journeys include them. The new-file polling fix
retries only a temporarily missing file and still asserts exact saved content.
Failure evidence is retained in [External document changes](212-document-external-changes.md).

This does not complete K11 or any layer. Direct Markdown/source editing, external
rename following, rich visual comparison and arbitrary structural selection/history
mapping remain open, alongside the rest of the daily-writing, knowledge-library,
Agent/module composition, synchronization, collaboration and quality program.

## Canonical source checkpoint

The current structured document can now be edited as canonical Rove JSON through
a contextual CodeMirror dialog. Apply validates the schema and immutable identity,
uses the original guarded autosave path, synchronizes same-note panes and retains
opaque block data, attachment references and metadata. Incomplete drafts survive
restart without rewriting the canonical file. Stale drafts cannot overwrite newer
content. Explicit reload clears source undo history; complete source undo restores
the prior body and metadata.

The final source build passes the targeted desktop journey and all 20 related
serial desktop regression journeys. The 75 editor tests, renderer/Host/final
scenario types, locale, upstream integrity, API and Slot checks pass within the
scopes recorded in [Canonical document source](213-document-source.md). Earlier
failed runs and the source-reload undo defect remain documented there.

JSON source access does not complete direct Markdown editing, automatic saving
of ordinary workspace files, stale raw-source merging or any program layer.
Native metadata controls, templates, attachment management, technical content,
Agent/block extension APIs, wider delivery and remaining quality requirements
stay open. The full goal remains active and incomplete. This checkpoint uses
temporary profiles and workspaces, without inference or changes to daily profiles,
frozen releases or the managed desktop runtime.

## Metadata and reusable-content checkpoint

Document properties now have native tag, text, number and checkbox controls, key
renaming and independent metadata undo/redo. Valid edits use the normal local
autosave and recovery queue. Undo preserves subsequent body edits, and stale
metadata cannot overwrite a newer baseline. Structured values remain readable
and intact, with advanced editing through canonical source.

Templates and selected-block fragments are ordinary local documents with an
optional reusable-content kind. Searchable pickers create independent documents
or insert fresh block identities with remapped inline references. Attachments and
opaque provider data remain intact. Reusable documents use the existing editor,
file lifecycle and history. File-version and destination revision/pane checks
refuse stale operations. Library discovery supports content type, tags, properties
and full-text queries including metadata.

The 79 editor tests and all 27 related serial Linux desktop journeys pass on
source build 02. Renderer, editor Host and scenario types, EN/ZH, original
integrity, API and Slot gates pass within the scopes recorded in
[Document metadata and reusable content](214-document-metadata-and-reuse.md).
The added slash-menu keyboard assertions are qualified separately on the same
product source; earlier fixture failures remain documented there.

This checkpoint does not complete a program layer. Live transclusion, richer
previews, reusable metadata schemas, direct Markdown, attachment management,
technical content, Agent editing, independently supplied block providers,
synchronization, publication, collaboration and the wider quality/platform
requirements remain open. The full three-layer goal remains active and incomplete.

## Direct Markdown and workspace-file persistence checkpoint

Ordinary `.md` files now use one canonical text buffer for source and live
presentation. Named workspace files autosave through the original guarded Host
write path; the editor's own settings and outside Settings writers can disable
this behavior. Local image loading and relative file links use original workspace
containment. No lossy Markdown-to-block conversion replaces a source file.

File observation refreshes clean buffers and retains competing versions for
comparison, non-overlapping merge, explicit local/disk choice or a separate copy.
Pending saves remain attached to their own files during navigation. Recovery and
module ownership remain with the original Client Store and lifecycle.

The targeted Linux journeys in `markdown-files-desktop-04.log` pass both new
workflows and both existing source-editor journeys on the final product source.
The final 87-test editor suite additionally covers a reproduced and
fixed newline-only outside-edit undo defect, grouped deletion with mixed endings,
and retry after an automatic write failure. The 29-journey regression passes on
build 03 before the final source-fidelity fixes; the final desktop checks add
multiline-formatting preservation and newline-only external updates with undo/redo.
The evidence boundaries and remaining scope are tracked in
[Direct Markdown and workspace-file autosave](215-markdown-files-and-autosave.md).

This does not complete a layer: Markdown visual tables, broader dialect/media
editing, unified library discovery, configurable roots, attachment management,
technical content, editor interface coherence, Agent/block APIs and the other
composition/delivery and quality requirements remain open.

## Navigation and contextual-controls checkpoint

Structured documents and ordinary workspace files now use compact tab navigation.
File paths and first-save destinations appear only in browsing/Save As controls;
metadata creation is opt-in, and ordinary save status occupies the footer.
Existing Settings, autosave, history, storage and module lifecycle remain intact.
An initial screenshot review found active tabs clipped after a resize despite
passing functional checks. The final tab-strip observer and full-tab geometry
assertions address that specific defect without scrolling the containing document.

All 29 related serial Linux desktop journeys pass on source build 02, including
first-save collision protection, Save As cancellation/focus, Ctrl/Cmd+O browsing,
metadata/reuse/navigation, Markdown persistence and terminal/layout regressions.
The 87 editor tests passed before the final presentation-only tab hook. Final
renderer, Host and scenario types, locale, original integrity, API and Slot gates
pass. Dark/wide and Chinese/light/narrow property and Markdown screenshots were
visually reviewed. Exact evidence boundaries are recorded in
[Editor navigation and contextual controls](216-editor-navigation-and-contextual-controls.md).

This does not complete a program layer or accept the whole interface. Unified
Markdown/document discovery, contextual command discovery, source-editor layout
stability during autosave, real input/clipboard and broader accessibility remain
open alongside attachment management, technical content, structured Agent and
module APIs, sharing, synchronization and collaboration. The full goal remains
active and incomplete; daily profiles and the managed runtime are unchanged.

## Technical-content checkpoint

Structured documents now support display and inline formulas and Mermaid diagrams
through ordinary insertion, source editing, undo and local saving. Technical
Markdown/HTML interchange preserves source; static HTML/PDF exports render local
fonts and diagrams. Invalid source remains recoverable. The known ordinary-file
autosave footer jump is also fixed and checked in both Markdown journeys.

All 30 related serial Linux desktop journeys pass on technical build 07, including
flowcharts, sequence/class/ER diagrams, invalid-source restart, independent HTML
reading and the existing document/module/terminal workflows. The package keeps
the original single-factory loader contract; shared formula CSS removes duplicate
font payload. The substantial bundle and fixture startup timings remain explicit
performance work, not a claimed general speed improvement. Exact evidence and
earlier failures are in [Document formulas and diagrams](217-document-technical-content.md).

This completes neither K08's broader quality scope nor any layer. Ordinary
Markdown/library unification, attachment management, rich block references,
structured Agent edits, independent block/action/exporter APIs, synchronization,
publication, collaboration and the full quality/platform program remain open.
Attachment-library implementation begins in [its increment](218-document-attachment-library.md);
the technical regression predates that later integration.

## Attachment browsing and missing-file recovery checkpoint

The built-in editor now has a contextual attachment library with search,
current/all scopes, missing-file filtering, source navigation, previews and
downloads. Discovery distinguishes saved documents, historical versions, Trash
and locally loaded dirty buffers. Missing originals can be restored from an
exact matching file through the original upload provider, writable-root policy
and verified no-replace publication; document/history bytes are unchanged.

The final source build passes 93 editor tests and all eight affected serial
Linux desktop journeys, including the new attachment flow and existing file,
media, upload, pane, technical-content and source-module behavior. Renderer/Host/
scenario types, EN/ZH, original integrity, API and Slot gates pass. Actual dark/wide
and 520-pixel Chinese/light attachment screenshots were inspected. Exact scope,
initial fixture/type failures and evidence are recorded in
[Document attachment library](218-document-attachment-library.md).

The subsequent resource-refresh increment passes 95 editor tests and both
targeted attachment journeys. Repair refreshes mounted image and media blocks in
both document panes without document edits, editor recreation, caret loss or undo
changes. Native open delivers exact bytes to a real Linux fixture opener; reveal
is checked at the Electron shell boundary, including missing-path refusal.
All eight affected editor regressions and both final remote-file journeys pass.
An earlier raw automation page-close journey times out; the final scenario uses
actual native-window closure and fails if forced fixture teardown is necessary.
That qualifies native closure without accepting raw page-close/crash recovery.

This does not complete attachment management or a program layer. Safe cleanup,
corruption replacement, physical resource renaming, ordinary Markdown assets,
cross-window draft accounting, inline image-error UI and real file-manager
selection qualification remain, alongside the rest of the full three-layer goal.
Launching arbitrary installed applications is not claimed as qualified by the
fixture. Detailed evidence and affected regressions remain in spec 218.

## Attachment integrity and preserved-file recovery checkpoint

Selected attachments can now be checked against their original digest. Repair
requires the exact original bytes and a current inspection; outside modifications
are refused. Captured files remain visible and downloadable after repair/restart.
Interrupted operations retain staged replacements and resume through the original
RPC and document-session drain. Normal new attachment publication also uses the
existing writable-root policy. Document and historical references are unchanged.

The 102-test editor suite passes on final product source, and the seven final
repair tests pass with added history/idempotence checks. A real killed Host after
capture leaves both displaced bytes and replacement recoverable. Desktop tests
exercise checking, stale/wrong-file refusal, preserved downloads, restart, continued
repair and repaired pixels. Final build, regression, types and UI evidence are
recorded in [Attachment integrity and recoverable repair](219-document-attachment-repair.md).

This completes neither attachment management nor a program layer. Reviewed
cleanup, physical resource renaming, Markdown resource unification, real OS and
remote-client qualification, general save/crash behavior and the rest of the
knowledge, Agent/module composition, sharing/sync/collaboration and quality
requirements remain active.

## Mixed Markdown and structured-library checkpoint

Ordinary Markdown now participates in the same library, saved-content search,
quick switcher, favorites/recents, back/forward and tab strip as structured notes.
Original CodeMirror buffers retain exact file bytes, autosave, conflicts, undo
and recovery. Source selection follows the retained controller across Save As,
plain text, view reopening and module/application restart; the library must not
force a stale historical path over that active buffer.

The current product source passes 107 editor tests and six targeted Linux desktop
journeys on build 04. The earlier broad run records 30/34 passes: two scenarios
needed correct modal/tab interaction, and two exposed the now-corrected source
selection regression. The final broad run passes all 34 Linux desktop journeys
on build 04, including the four previously failing workflows. Final type, locale,
original-integrity, API and Slot checks pass within the scopes recorded in
[Markdown in the document library](220-mixed-document-library.md).

Fixed discovery bounds/exclusions, metadata/date filtering limitations and
remaining Markdown links, resources, source split views and performance work are
explicit. The rest of the three-layer goal, including structured Agent operations,
independent extensions, sharing/sync/collaboration and quality, remains active.

## Markdown links and shared backlinks checkpoint

Markdown and structured documents now use the same title/path link suggestions,
local previews and saved-content backlink inventory. Authored relative links,
reference definitions, wiki aliases and Markdown heading/paragraph anchors retain
their original source. Completing a Markdown target emits a portable relative
link; native UUID links and their rename behavior retain the original contract.
Canonical file links are path-based. At this checkpoint, Markdown rename rewriting
was unfinished; spec 225 later adds reviewed in-app rewriting and recovery.
External rename following remains open. Shared navigation keeps drafts and undo and guards delayed
opens. Link errors are distinct from save failures in the built-in view.

The initial Host tests exposed BOM offset loss; the first desktop run exposed a
modified-click interaction with live Markdown's syntax expansion. Both have
regression coverage. The build-03 mixed-link journey and 12 related desktop
journeys pass; the 113-test editor suite also passes after the final presentation,
error-display and path-validation adjustments. Final build 05 passes all four
affected source/mixed-link desktop journeys, including live/source BOM presentation
and separate link-error controls; the 113-test suite passes again on that source.
Type, locale and integrity checks pass within the evidence boundaries maintained in
[Links across Markdown and structured documents](221-markdown-links-and-backlinks.md).
This is further knowledge-work progress, not acceptance of any entire layer.

## Markdown frontmatter increment

The source implementation now reads bounded core-schema YAML frontmatter, includes
tags/properties in the shared index and edits ordinary values through a contextual
property pane. It preserves the original source buffer, raw bytes, autosave, undo,
recovery and filesystem version guards. Complex YAML retains source access and
invalid metadata does not hide the file. This advances K01/K05/K12; full-layer
acceptance, Markdown media/reuse/history, Agent/module composition and all broader
program requirements remain open. Verification is recorded in
[Markdown frontmatter properties](222-markdown-frontmatter.md).

The final frontmatter source passes 125 editor tests, renderer/Host/domain/scenario
types and the strengthened Linux property journey on build 06. It verifies local
bytes, list/scalar/null controls, common filters, keyboard undo/redo, source access,
external updates, conflict drafts across restart, reviewed disk choice and narrow
Chinese/light layout. Seven related desktop journeys pass on build 04 before the
final keyboard and shorthand-null adjustments. Original integrity, locale, API
and Slot gates pass within the evidence boundaries in spec 222. No complete
program layer or broad crash/OS-input/performance requirement is accepted here.


## Markdown inline media checkpoint

[Spec 224](224-markdown-inline-media.md) adds parsed inline/reference/Wiki images,
local audio/video embeds, direct media import syntax and view-owned playback.
Source bytes, BOM/mixed endings, undo/autosave, distant definitions, offscreen
playback/pause, edited definitions, outside updates, module stop and app restart
have scoped Linux evidence. Chromium Chinese composition/commit/undo preserves
unrelated players; actual OS input-method qualification remains open.

The initial offscreen-player and later composition failures were reproduced and
fixed. Final build 05 passes all 144 editor domain tests and all five affected
desktop journeys in `.artifacts/document-markdown-embeds-final-01.log`. The broader
14-journey regression passes on build 04 before the final composition/direct-import
adjustments. Types, locale and original integrity/API/Slot checks pass within the
scopes recorded in spec 224. Later specs 245 and 246 add inline PDF pages and
multiline embeds. Media basename resolution, appearance/resource-refresh playback
continuity and broader quality
remain open alongside the unchanged full program.


## Structured module proposals checkpoint

[Structured document proposals](226-structured-document-proposals.md) adds
original read-only Inspect contract v4, loaded-document discovery/read, stable-ID
operations, bounded pending suggestions, rich before/after review, guarded
accept/reject and complete title/metadata/body undo. The existing save/history,
module lifetime and same-note pane synchronization own accepted changes.

All 172 editor domain tests and all nine affected serial Linux desktop journeys
pass on final build 02. The independent saved Client module exercises real local
files, image decoding, invalid block rejection, stale proposals/receipts,
restart/stop and actual 520-pixel Chinese/light review. The original Inspect tool
route is exercised by a deterministic fixture, not a cloud model. Types, locale,
original integrity, API/Slot checks and the original Host-route journey pass;
failed fixture attempts and the same-version review bug are recorded in spec 226.

This advances A02. A01 selection actions and approved-cloud acceptance, custom
block/action providers, live content and the complete three-layer quality and
delivery requirements remain open. No requirement is removed from the program.


## Native selection Agent checkpoint

[Document selection Agent](227-document-selection-agent.md) supersedes the earlier
missing-A01 boundary for native structured documents. It preserves the original
conversation/provider/Tools path and local document ownership. Build 07 passes
the strengthened selection and independent proposal desktop journeys; all 184
editor tests pass on final source. Ten related desktop regressions and three
real-cloud repetitions pass on build 06 with the approved original Responses
configuration. Build 07 fixes the near-limit proposal payload without changing
the model path. Native read-only explanations
and unchanged responses do not alter files; editable results remain proposals
until accepted. The entire program remains active. Exact validation scopes,
regression outcomes and remaining limitations belong to spec 227.
