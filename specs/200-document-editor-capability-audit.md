# Document editor capability audit

Updated: 2026-12-17. Status: all forty planned contracts accepted within the
explicit Linux qualification boundaries in [396](396-editor-program-acceptance.md).

This is the current capability inventory. The complete requirement and historical
evidence ledger remains in [the three-layer program](199-document-editor-program.md).
For a concise feature list with priorities and remaining gaps, see
[the editor capability checklist](../docs/editor-capabilities.md).
The checkpoint specifications linked below retain their failed runs, accepted
source/build boundaries and remaining work. A passing scoped workflow does not
establish overall Notion or Obsidian parity, or identify the build in a user's
already-open window.

[Actual screen-reader qualification](394-editor-screen-reader.md) now covers the
native/Markdown writing chain with real Orca/AT-SPI and fixes editable naming,
comparison focus and retained-table reopening. Its Linux/audio-null limits remain
explicit. [Sustained mixed-media writing](395-editor-sustained-media.md) now passes
its declared latency, memory, file, disposal and restart checks. The final source
passes all 1,453 editor logic cases, eleven affected desktop workflows and eleven
engineering/type checks. Older checkpoint summaries below retain their historical
remaining-work statements; 396 records the current decision and each original
proof contract without expanding it into blanket Notion/Obsidian equivalence.

Notion's [writing guide](https://www.notion.com/help/writing-and-editing-basics)
and [media guide](https://www.notion.com/help/images-files-and-media) are references
for direct manipulation and mixed content. Obsidian's
[storage model](https://help.obsidian.md/Files+and+folders/How+Obsidian+stores+data)
is the reference for local folders and ordinary Markdown. These complementary
benchmarks do not introduce a project or task-management system.

## What exists now

The built-in module has structured BlockNote editing and source-preserving
CodeMirror Markdown, local file autosave, images/audio/video/PDF, document discovery,
search, links, reusable content, history, linked reading websites, native/Markdown discussions, Agent review and independently supplied
module blocks/actions. These capabilities must not be described as wholly absent.
They also must not be described as a finished writing product.

[The current-build audit](392-editor-program-current-build-audit.md) retains all
forty requirement IDs and finds a passing functional workflow for each, across
55 distinct Linux workflows. Twenty scenario files pass on build 175; the other
passing files retain their build-174 boundary. Cached Markdown opening now waits
for its original sharing lookup, with 18 passing affected cases. Final affected
types and ten engineering checks pass. The full-suite baseline is 1,449/1,450;
two final-suite retries were interrupted and are not reported as passes.

[Preserving writing during module discovery](393-module-view-writing-focus.md)
now fixes a controlled delayed-registration case: a new module tab no longer
selects itself over current writing. Focus, exact caret, local files and explicit
Open/return pass, alongside seven original workspace/module workflows. The two
builds have identical compiled bytes after correcting an obsolete library count.
Final affected types and all ten engineering checks pass. This is a verified
cause of view theft; the original one-off startup failure did not retain event
ordering and is not retroactively assigned that cause with certainty.

The immediate acceptance gaps are actual editor screen-reader workflows,
sustained mixed-media responsiveness/memory/resource cleanup, and diagnosis of
one intermittent startup view-selection failure. Later repetitions of that
navigation pass but do not establish its cause. Nineteen actual screenshots were
inspected, including failures and the final measured 520-pixel Chinese dialog.
Older row/checkpoint qualifications below remain scoped evidence, not proof that
these implemented capabilities are wholly absent. Full Notion/Obsidian parity is
not claimed.

[Single Markdown imports](391-single-markdown-import.md) makes source-preserving
single-file/ZIP/package intake the default and exposes native conversion explicitly.
Original collection boundaries, source bytes, media, guarded publication and recovery
remain intact. Thirty-five affected cases, eight distinct Linux workflows, final
types and ten engineering checks pass within the linked build boundaries; three
workflows requalify the final copy corrections. Eight screenshots were inspected.
Broader migration corpora, writing quality and complete acceptance remain open.

[Markdown discovery exclusions](390-markdown-discovery-exclusions.md) adds exact
workspace-relative paths to the original integrated and external editor preferences.
Markdown listing/search omit those files and descendants; direct access, links,
reference repair and attachment protection retain the complete original catalog.
Native discovery is unchanged. Forty-four affected cases, focused types, ten gates
and three distinct Linux workflows pass on build 171's unchanged product; test-only
corrections and the failed first new workflow remain explicit in spec 390. Six actual
screenshots were inspected. Broader scale, usability and all-layer acceptance remain open.

[Quiet Markdown reading](389-markdown-reading-presentation.md) removes misleading
insertion cursors and the page-sized outline while retaining a stationary keyboard
focus rail, text selection/copy and contextual image access. Loaded images no
longer reserve an empty action row. Small-image captions remain readable, and
remote-image status follows the existing locale mapping. Forty affected cases,
focused types, ten engineering checks and ten distinct Linux workflows pass
within the checkpoint's explicit build-167/168/170 boundaries. Nine actual
screenshots were inspected. Original history comparisons retain their independent
keyboard outline; exact source/media, undo, autosave, drafts and restart pass.
Broader mixed-content layout, accessibility and full-layer acceptance remain open.

The preceding [Responsive native writing](388-native-writing-response.md) removes repeated
whole-document comparison from the original native comment subscription. Its
public immutable-identity selector keeps persistence, recovery and comments on
their original owners. All 54 affected cases, seventeen Linux desktop workflows,
focused types and ten engineering checks pass on build 165. Three unchanged
5,000-passage journeys meet the existing 100 ms p95 target in both formats; native
p95 is 72.2–87.0 ms, with a median of 76.0 ms versus the preceding 101.5 ms. Both
formats also meet 50 ms at 2,000 passages. Six actual screenshots were inspected.
This closes the preceding measured native response gap for this corpus without
establishing sustained/media-heavy, physical-input or cross-platform acceptance.

The preceding [Unobtrusive Markdown block identities](387-markdown-marker-presentation.md) hides
parent-checklist identities and removes the excess visual gap from isolated
identity lines. Identities attached to multiline prose retain that prose and its
following paragraph separator. Keyboard source editing, link navigation, exact
autosave/undo and original source copy remain intact. All 54 affected cases, six
Linux desktop workflows, focused types and ten engineering checks pass on build
163. Five actual marker-workflow screenshots were inspected, including reading,
Chinese/light/narrow layout and restart. Broader formatting, media density and
reading-focus presentation remain open; this does not establish full parity.
Four additional long-writing journeys pass actual saves, undo and restart. Native
5,000-passage p95 is 92.2–107.2 ms and misses the unchanged 100 ms target in two of
three runs; Markdown p95 is 61.5–78.7 ms. Spec 388 subsequently closes this measured
gap; the original failed measurements remain retained.

The preceding [Mixed content across editor windows](386-mixed-content-window-drops.md) fixes
native dragging that included an untouched next sibling and qualifies mixed
paragraph/image/nested-checklist/code selections in native, Markdown source and
Live Markdown windows. Copied identities and child links, local media, actual
placement, review cancellation and exact transfer undo/redo are checked. All 96
affected cases, five distinct Linux desktop workflows, comprehensive types and
ten engineering checks pass within spec 386's build-160 and test-only correction
boundaries. Eight final screenshots were inspected. Arbitrary mixed widget/table
selections, broader media presentation and full acceptance remain open. Spec 387
supersedes its parent-anchor leakage and identity-induced spacing limitations.

The preceding [Live Markdown window drops and unchanged placements](385-live-markdown-window-drops.md)
qualifies same-file visual Markdown move/copy and makes unchanged placements
preserve saved bytes, timestamps, histories and previous undo/redo. Native and
Markdown content retain the original source, peer, version and recovery owners.
All 88 affected cases, five distinct Linux desktop workflows, comprehensive types
and ten engineering checks pass within spec 385's build-159 and test-only correction
boundaries. Six final screenshots were inspected. Broader mixed-selection quality
and complete program acceptance remain open.

The preceding [Reorganize one document across windows](384-same-document-window-drops.md)
extends existing native/Markdown transfers to the same file across independent
windows. Existing source ownership, file/version guards, recovery and exact undo
remain authoritative. All 72 affected cases, five distinct Linux desktop
workflows, final comprehensive types and ten gates pass within spec 384's explicit
build-157/158 and failed-fixture boundaries. Six final screenshots were inspected.
Repeated-heading links, copied identities, retained media and exact undo are
qualified within that scope; the full editor program remains open.

The preceding [Review and remove retained recipient writing](383-recipient-recovery-removal.md)
adds explicit removal of a reviewed original recovery record, including legacy
or damaged records, through existing browser ownership and exact-content checks.
Sibling records, reading snapshots, binaries and owner files remain untouched.
Previously hidden clean legacy and unknown content stays visible/downloadable.
All 53 affected cases, 21 browser workflows, comprehensive types and ten gates
pass on build 155. Nine original desktop recovery workflows also pass inside
run 178, whose interrupted outer launcher is recorded separately. Ten actual
screenshots were inspected; 48 prior receipts remain unchanged. See spec 383
for the evidence-restoration and runtime-cleanup boundary. Full-layer acceptance
remains open.

The preceding [Share ordinary Markdown throughout the workspace](382-recipient-source-locations.md)
allows explicitly opened root-level and non-library source files to use existing
invitations and aligns online/private managed attachment locations. Original
grants and filesystem checks remain authoritative; native placement keeps its
configured roots. All 82 affected cases, ten browser workflows, five desktop
workflows and ten engineering checks pass within its explicit build-154 and
test-only type-correction boundary. Twelve actual screenshots were inspected.
Full-layer acceptance remains open.

The preceding [Review and clean local recipient files](381-recipient-local-file-cleanup.md)
adds an explicit local-storage inventory and reviewed unused-file removal through
the original recovery collectors, attachment storage and browser ownership.
Writing, true bases, source/discussion drafts and reading attachments protect their
files. Changed reviews, pending/unknown data and active editors refuse removal;
failed transactions retain the entire selected batch. It also fixes native undo
retaining invisible media fields after a file block returns to a paragraph.
Unknown provider data and in-session undo references remain protected. See spec
381 for the verified boundary; full retention and all-layer acceptance stay open.

The preceding [Portable recipient recovery](380-recipient-recovery-packages.md) adds reviewed
export/import of an exact original recovery record and available local binaries.
It reuses original Store keys, attachment storage and exclusive invitation
ownership. Different existing writing or bytes are never replaced, imports grant
no access, and publishing still requires a real invitation and version review.
The package is limited to 64 MiB and the original sharing origin. Legacy raw JSON
without identity still cannot be imported automatically; uncached/pending files,
private-file cleanup and broader delivery/quality acceptance remained open at
that checkpoint.

The preceding [Continue private writing offline](379-recipient-offline-editing.md) reuses the
original native/Markdown editors and Store recovery after a cold browser restart.
Saved reading copies seed private writing only when retained writing is absent;
legacy, unapplied source/comment drafts and damaged records stay protected.
Private files commit before insertion, and cached original files remain available
when a reading snapshot is removed. Reopening the actual invitation requires the
original comparison and role checks before new media and writing are published.
Exact source, denied persistence, attachment retry, ownership, read-only access
and slow publication have scoped browser evidence. Native recipient Ctrl+S now
retries original persistence, and attachment failures are visible. This does not
complete A09. At that checkpoint, recovery-file import, private-file cleanup,
verified personal identities and wider delivery/quality acceptance remained open.

The preceding [Offline reading copies with shared media](378-recipient-offline-media.md) adds
explicit dated reading snapshots of the current native/Markdown document and
all authorized shared files, using browser binary storage without changing
original writing recovery. The original previews display images, PDF and supported
audio/video offline. Updating, retrying, cancelling, downloading exact files and
confirmed removal are available. Snapshots grant no further owner access and
remain readable after revocation; external/unshared files are excluded. See the
checkpoint for verification. At that checkpoint, cold offline editing/import and the complete
three-layer program remained unfinished.

The preceding [HTTPS for document invitations](377-document-sharing-https.md) adds optional
certificate-file TLS inside the original Harness WebServer, configured through
the existing desktop sharing dialog and Settings. LAN editing requires it;
loopback HTTP defaults remain. The original disposer now also closes unfinished
TLS handshakes, resolving an actual shutdown stall. All 34 affected cases, two
final HTTPS browser journeys, seven original browser regressions, four desktop
workflows, comprehensive/source types and ten gates pass within the checkpoint's
recorded boundaries. Build 141 matches 736 base inputs, a separate overlapping
3,721-entry final inventory and 1,185 outputs identical to build 140; a post-build
browser-fixture-only correction is explicit. Eight final screenshots were
inspected; 42 preceding receipts remain intact. Recipients must trust the issuer
and resolve/reach the configured IPv4 hostname. Tests use this machine's actual
non-loopback interface and a clearly recorded test certificate pin, alongside
strict independent CA/hostname checks; they do not qualify another physical
device or automated certificate setup. At that checkpoint, offline attachment/editing,
verified identity, broader quality and complete acceptance remained unfinished.

The preceding [One browser owner for recipient recovery](376-recipient-recovery-ownership.md)
fixes actual private-draft overwrite by another tab using the same invitation.
An exclusive browser Web Lock is acquired before original editor/Store creation;
Close document flushes original owners and refuses to leave an undurable draft.
Other grants and profiles remain independent. Seven final browser workflows,
four desktop workflows, 21 affected cases, comprehensive types and ten gates pass
on build 137. Its 734 base inputs, separate overlapping 3,702-entry inventory and
1,185 outputs match; 41 prior receipts remain unchanged. Seven final screenshots
were inspected after removing repeated recovery warnings. Browser editing requires
a secure context and Web Locks. An actual build-132 insecure-HTTP reproduction
failed on `crypto.randomUUID`; earlier loopback tests did not establish ordinary
HTTP LAN support. Clear unsupported-origin feedback and recovery downloads do
not complete HTTPS/LAN deployment. Offline attachments/editing/import, verified
identity, broader quality and the full program remain unfinished.

The preceding [Reopen recipient recovery offline](375-recipient-offline-reopening.md) adds
versioned, integrity-checked caching of the public invitation page. A prior
successful visit lets supported secure-context browsers close and reopen offline
to preview/download original local copies. Exact downloads and unchanged owner
files pass in both formats after actual browser restart with the sharing listener
stopped; all 233 cached bodies match public package files. Failed updates preserve
the old page, and successful updates wait for open pages. Fifteen domain/Host
cases, recipient/worker types, ten gates, two desktop workflows and six distinct
browser journeys pass within spec 375's retained boundaries. Final build 132 has
732 base inputs, a separate overlapping 3,699-entry inventory and 1,185 outputs
identical to build 131. Six final screenshots were inspected; forty earlier
receipts remain intact. HTTP LAN origins report their offline limitation.
Offline attachments/editing/import, identity, delivery and broader acceptance
remain unfinished; the full program remains active.

The preceding [Continue shared writing after reopening](374-shared-document-reopening.md)
rejoins clean owner buffers when native/Markdown documents open or restore with
active invitations. Existing operation holds span lookup and joining; recovered
or newly entered private content stays under original review/recovery controls.
An unchanged reviewed native merge adopts the saved record without invalidating
other participants through an unnecessary write. Build 130 passes 124 affected
domain/Host cases, comprehensive types, ten gates and nine desktop workflows,
including both formats after three reopening stages and four actual Client/Host
crash journeys. Exact files and ten screenshots were inspected; 39 earlier
receipts remain intact. Run 164's inner success and terminated outer launcher
remain distinct. At that checkpoint, offline cold loading/attachments, verified
identities and broader acceptance remained unfinished. This does not complete
A09 or any layer.

The preceding [Desktop document invitations](373-document-sharing-controls.md) connects the
single-document recipient page to the built-in desktop module. Native/Markdown
menus support named role/expiry grants, selected attachment access, one-time copy,
updates, revoke/remove and explicit loopback/LAN listener controls. Original
Settings retains the port; module lifetime closes and restores the listener.
Three complete desktop workflows, ten gates and comprehensive sharing types pass
on build 127. Twenty-four affected domain/Host cases retain their build-125
boundary. Six final screenshots were inspected after fixing a real attachment
layout defect that run 160's passing behavior checks did not catch. Final geometry
checks enforce visible labels in normal and narrow layouts; 38 preceding receipts
remain unchanged. At that checkpoint, owner rejoin after restart/reopening,
offline cold loading and attachments, verified personal identity and wider
network/platform acceptance remained open. This is scoped A09 progress, not
full-layer acceptance.

The preceding [Recipient local copies](372-recipient-local-copies.md) adds invitation-free
preview/download from the original recipient recovery stores. Revoked and
invitation-free page reopening now exposes retained native/Markdown writing;
ordinary copies preserve original content, and exact recovery records keep
unrecognized or unapplied data. Final browser run 19 verifies offline downloads
from the loaded page with no HTTP(S) requests, unchanged storage/owner files and
two inspected Chinese/light narrow screenshots. Seven recovery cases, both full
recipient workflows, both original desktop crash-recovery workflows, ten gates
and recipient types pass on build 123; 37 earlier receipts remain intact.
Desktop run 157's interrupted outer launcher is retained separately from the
normally completed run 158. At that checkpoint, offline cold page loading,
attachment caching, owner invitation management, personal identity and full
acceptance remained open.

The preceding [original editors for document recipients](371-document-recipient-editing.md)
adds a single-document page using the original native/Markdown editors, original
live saving and persistent recovery stores. The final two browser workflows each
use three independent contexts and verify real typing, owner-file autosave,
read-only enforcement, undo/redo and reviewed draft recovery after a full reload
with a reachable owner. They also verify five exact uploaded files, decoded images,
PDF rendering, audio/video playback and private downloads after revocation.
All 138 affected domain/HTTP cases, 32 original Host cases, ten gates, recipient
types and five original Linux desktop workflows pass on build 122. Four final
screenshots were inspected and 36 preceding receipts remain intact. Runs through
16 changed only the URL fragment; they qualify in-memory recovery only. The
corrected run 17 is the persistent reload evidence. At that checkpoint, owner
invitation management and the product listener lifecycle remained unfinished;
offline/revoked/invitation-free reopening, complete media interruption coverage,
personal identities and wider acceptance remained open.

The preceding [document collaboration client transport](370-document-collaboration-client.md)
adds a bounded document-only adapter for the original live sessions and media
leases. Independent Chrome contexts verify actual File upload, exact local and
downloaded bytes, decoded image pixels and revocation, with no bearer persistence,
cookies or referrers. All 45 domain/HTTP cases, 32 Host regressions and ten gates
pass on build 120 (712 build inputs, one separate browser fixture, 944 outputs).
The strengthened local-media desktop workflow also passes: actual playback and
video pixels are checked again after pane, locale/theme and size transitions.
Two inspected screenshots show settled frames, closing the narrow readiness gap
recorded in spec 369. Thirty-five prior receipts remain intact. At that checkpoint,
the adapter was not a recipient page; invitation management, persistent recipient
draft recovery, complete media UI and personal identity remained open.

[Authorized collaboration resources](369-document-collaboration-resources.md) adds
explicit owner-reviewed versioned attachment grants, original bounded downloads
and verified streamed uploads for document-scoped guests. Authored paths do not
grant access. All 36 domain/HTTP cases, 32 Host cases, ten gates and four existing
trusted-workspace desktop workflows pass on build 118 (709 inputs / 942 outputs).
Thirty-four prior receipts remain intact. Media playback has explicit assertions;
final screenshots after later pane/theme transitions lack settled-playback checks.
No recipient interface or listener is shipped; independent guest rendering,
private recovery and personal identities remain open.

[Document-scoped collaboration access](368-document-collaboration-access.md) adds
durable invitation management in the original Host, guarded roles/revocation
inside both original collaboration authorities and an unmounted document-only
carrier through the original WebServer. Its 97 domain, 31 Host and 10 real HTTP
cases pass, along with six existing desktop workflows in their recorded
build-115/116 boundaries. Final build 117 captures 707 matching inputs and 940
outputs; existing runtime outputs match build 116. Ten engineering checks and
final comprehensive types retain their stated boundaries. Six screenshots,
exact recovered files and 33 unchanged prior records qualify the scope. Initial
fixture failures remain disclosed. **This is not yet a usable sharing flow:**
the shipped module starts no guest listener and exposes no invitation UI.
At that checkpoint, authorized attachments, recipient editing/private recovery,
personal identity and independent guest acceptance remained unfinished. Spec 369
subsequently adds resource authorization and transfer.

[Recover a new note from retained history](367-retained-history-recovery.md) adds
native/Markdown browsing, rich previews, exact source downloads and separate
local-note creation from Document Trash. Original histories and media remain;
new native identities, remapped self-links and source-preserving Markdown
relocation reuse original creation/history owners. All 58 affected domain/Host
cases pass. Six distinct Linux workflows and ten checks retain their stated
build boundaries; both new workflows pass on final build 114. All 700 inputs and
932 outputs match. Exact recovered/reopened content, unchanged originals/media,
six inspected screenshots and 32 unchanged prior records qualify the scope.
Earlier failures and legacy screenshot-directory reuse are disclosed in the
checkpoint. Damaged/unknown archives, other recovery originals and broader
writing/platform/delivery acceptance remain open.

[Retained history locations](366-retained-history-locations.md) makes validated
native/Markdown histories discoverable after moves, deletion or removal from the
current library. Existing preview, confirmation, cleanup journals and recovery
remain authoritative. An independent default-off setting extends the automatic
history policy to all saved locations while retaining recent versions. All 26
affected domain/Host/settings cases, four Linux desktop workflows and ten checks
pass. Build 108 matches 691 inputs and 930 outputs. Exact moved files/media,
reopened writing, protected versions and three inspected new screenshots qualify
the scope; 31 previous records remain unchanged. Spec 367 subsequently adds
recovery as a new note. Other recovery originals and broader quality remain open.

[Local images during file import](365-import-web-images.md) adds explicit
preparation in the original single-document, Markdown collection and linked-package
review. Repeated URLs share original Host downloads; partial failures retain
successful temporary files for retry, and publication still requires Import.
Ordinary links, metadata and source files remain intact. Remote preview images
have readable placeholders until downloaded. All 46 affected logic/Host cases,
twelve browser conversions and eleven distinct Linux desktop workflows have
passing evidence. Five workflows and ten checks pass on final build 107; six
original regressions retain their build-106 boundary. All 683 inputs and 930 outputs
match. Five saved documents, eight exact PNGs and six inspected screenshots qualify
the scope; thirty prior records remain unchanged. Earlier failures and run 144's
outer cleanup termination remain explicit. Authenticated/lazy sources, historical
discussion images, raw Markdown HTML, remote audio/video, broader quality and full
program acceptance remain open.

[Image cropping](364-image-cropping.md) adds shared pointer/keyboard selection,
ratios, reset and exact original-pixel crops through native/Markdown
primary/private image forms, including table images. Temporary PNG candidates
preserve originals until the existing replacement is applied; original metadata,
undo, autosave and private isolation remain intact. Cancelled crops restore
automatically cleared height without overwriting explicit later edits. All 37
affected logic cases, fourteen final-build Linux desktop workflows and ten
engineering checks pass. Build 104 retains all 680 inputs and 930 outputs. Four
exact documents, eight decoded crops and six inspected screenshots qualify the
scope; 29 preceding records remain unchanged. Earlier selector/type failures and
the interrupted runner remain documented. Static cropping is implemented;
animation, rotation/filters, broader decoding/platform/input acceptance and the
complete three-layer program remain open.

[Portable clipboard from private suggestions](363-private-document-clipboard.md)
now shares original native copy/cut and complete selection with private block
suggestions, including retained local media. Failed/stale cuts preserve the draft;
feedback stays visible and dismissible without publishing the source document.
All 38 affected logic cases and six final-build Linux desktop workflows pass on
build 101, with all 674 inputs and 928 outputs matching. Independent Chrome/Writer
content, exact source/media, reopening and three inspected screenshots qualify
this scope. The prior failure, corrected fixture timing and final styling/build
boundary remain documented. Other platforms, broader interoperability and full
program acceptance remain open.

[Local images from rich browser clipboard content](362-local-web-clipboard.md)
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

[Native table image clipboard and file drops](361-native-table-image-intake.md)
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

[Direct native table image resizing](360-native-table-image-resizing.md) adds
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

[Native table image insertion](359-native-table-image-insertion.md) adds local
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

[Native table image details](358-native-table-image-details.md) now shares original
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
unchanged. Spec 359 subsequently adds direct insertion into native cells. Resizing
handles/cropping, wider quality and all forty requirements remain open.

[Existing remote Markdown images](357-existing-remote-images.md) now expose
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

[Consistent native image details](356-native-private-image-details.md) shares
original-image viewing, description/caption/name/width controls and deferred local
or URL replacement between primary native files and private suggestions. Preview
cancellation imports nothing; Apply remains one undoable change through original
upload, draft and autosave owners. It fixes graceful upload teardown and the
private composer's temporary upload lock while retaining late permission/lineage
checks. All 84 affected source cases, ten final-build Linux desktop workflows and
ten engineering checks pass. Build 72 retains all 656 inputs/922 outputs; six
inspected screenshots, matching dark/light form styles, six exact documents,
twelve verified PNGs and two independent offline exports qualify the scope.
Actual sparse-file selection verifies both localized size errors. Advanced
composition, automatic intake of existing remote syntax and wider quality remain.

[Explicit web image intake](355-local-web-images.md) imports direct PNG/JPEG/WebP/
GIF URLs into ordinary local attachments through original HTTP/proxy and upload
owners. Primary/private Markdown supports preview and replacement; native image
file panels support URL intake, and primary native images support URL replacement.
The increment fixes managed-image receipt rejection and missing desktop proxy
bootstrap. All 56 affected source cases, ten final-build Linux desktop workflows
and ten engineering checks pass. Build 66 retains all 654 inputs/922 outputs;
six inspected screenshots, four exact local documents, seven verified PNGs and two
independent offline HTML exports qualify the scope. Native private replacement
is subsequently qualified in spec 356. Automatic intake of existing remote
syntax, authenticated images, wider codecs,
advanced composition and broader quality acceptance remain open.

[Local Markdown image replacement](354-markdown-image-replacement.md) adds file
selection, candidate preview, cancellation before upload and replacement through
the existing attachment queue. It retains image descriptions, captions and
dimensions, changes only one occurrence and preserves original files. Primary
and private writing share retry/recovery and exact source/history ownership.
All 86 affected logic cases, nine final-build Linux desktop workflows and ten
engineering checks pass. Build 57 retains all 640 inputs/920 outputs; four
inspected screenshots, two exact final documents and four PNGs are verified.
Real isolated interruption/restart, no repeated upload, undo and private acceptance
have scoped evidence. Spec 355 subsequently adds explicit URL intake;
crop/composition, broader decoding and
platform/input/accessibility/interoperability acceptance remain open.

[Direct Markdown image authoring](353-markdown-image-authoring.md) adds local
image details, alternative text, captions, width/height, reset and direct
pointer/keyboard sizing in primary files and private suggestions. Changes affect
only the selected occurrence, retain original source/history/autosave and preserve
shared reference definitions. Nested and visual table images share these controls.
Its 76 logic cases, eight distinct Linux desktop workflows and ten engineering
checks have scoped passing evidence; four workflows pass on final build 55.
The final fixture types, all 639 inputs/920 outputs, four inspected screenshots,
two final documents and two original PNGs are verified. The checkpoint discloses
its legacy screenshot overwrite and retains the prior immutable records. Local
file replacement is subsequently qualified in spec 354 and explicit URL intake
in spec 355; complete
native-height conversion and broader quality acceptance remain open.

[One edit per attachment batch](352-attachment-batch-undo.md) makes each Markdown
attachment gesture one undoable insertion, in both primary files and private
suggestions. Files prepare in the original queue; ready members wait for failed
peers, retry uses durable receipts, and Cancel batch removes the pending gesture
without touching source/history. Existing native block batching stays intact.
All 80 affected logic cases, six distinct Linux desktop workflows and ten
engineering checks pass within the recorded build 49/50 and declaration-build
boundaries. The final two journeys verify visible EN/ZH controls, isolated crash
recovery and no repeated upload. All 632 final inputs/918 outputs, six inspected
screenshots, four exact final documents and ten media files are recorded. This
does not add cross-session undo persistence, delete imported unused resources on
cancel, or close broader input/platform/accessibility and sustained-use gaps.

[Copy stable passage links](351-copy-passage-links.md) adds an explicit command for the current
paragraph, reusing headings/markers and native block IDs or creating a
persisted, undoable Markdown paragraph marker. It is near Add comment in the
source menu and first in the native block menu. Named rich clipboard links paste
across both formats, navigate to the captured passage, survive restart and work
with the existing embed chooser. Its 69 logic/client cases, seven distinct Linux
desktop workflows, ten engineering checks and final type checks retain build
46/47 boundaries. Four final screenshots and all 631 inputs/918 outputs are
verified. Ordinary prose anchor creation is now supported; arbitrary block/dialect
identities, private unpublished passage copying, cross-workspace links and broader
quality acceptance remain open.

[Guided document embeds](350-guided-document-embeds.md) adds a shared slash/action
form for embedding documents, existing Markdown passages and native blocks in
primary files and private suggestions. Both support guided editing/removal,
original undo and live rich/local-media previews. Original autosave and private
recovery remain intact; choosing never rewrites a referenced source. Its 161
logic/Host cases, ten engineering checks, final fixture types and seven distinct
Linux desktop workflows retain explicit build 38/40 boundaries. The strengthened
new journey passes on final build 40 and independently checks saved acceptance,
body/undo, restart and original source/media bytes. Three inspected screenshots
include the private remount's loading state; actual private rich/media readiness
is verified by interactions. The subsequent copy-passage checkpoint adds ordinary
prose anchor creation; broader platform/input/accessibility/scale acceptance remains open.

[Guided passage linking](349-guided-passage-linking.md) adds the same mixed-library
document and passage chooser to primary Markdown and private suggestions. It uses
existing heading/paragraph anchors and native block IDs, preserves rich labels
and relative/canonical link semantics, and requires explicit reselection when a
source changes. Eighty affected logic/Host cases, five real Linux desktop
workflows, ten engineering checks and three inspected screenshots pass on build
34 with all 622 inputs and 918 outputs unchanged. Actual duplicate-heading and
native-block navigation, private isolation/restart/acceptance and local undo/save
are qualified. The subsequent embed checkpoint adds guided transclusion. Ordinary
Markdown paragraph anchors are added by the subsequent copy-passage checkpoint;
broader quality acceptance remains open.

[Rich table link authoring](348-rich-table-link-authoring.md) adds shared link
text/destination/format controls, source-preserving rich Wiki/Markdown conversion
and table-aware alias escaping. Primary files and private drafts support
create/edit/remove with their original undo, focus and storage owners. Its scoped
qualification comprises 75 logic/Host cases, four real Linux desktop workflows,
ten engineering checks and four inspected EN/ZH dark/light screenshots. Exact
local autosave/restart, private draft recovery and independent posted review pass;
Wiki code/HTML aliases and broader acceptance remain open. Private document search
is added by the subsequent guided-link checkpoint. The earlier checkpoint records
all preceding failures and its test-only restart
helper correction without claiming complete editor parity.

[Portable bundle link presentation](347-portable-bundle-link-presentation.md)
preserves ordinary Wiki display names while importing explicit relative document
destinations. The qualified Markdown collection remains navigable after its
actual folder is moved into a third workspace alongside an unrelated same-name
note. Exact source/media, local autosave/undo and restart pass with 71 affected
logic/Host cases, six final-build Linux desktop workflows, ten checks and four
inspected screenshots. Build 31 retains all 617 captured inputs and 918 matching
outputs. Canonical native/resource references retain their original mapping and
do not gain an arbitrary outside-folder-move guarantee. Complete interoperability
and broader platform/dialect quality remain open.

[Table links across the library](346-table-links-across-library.md) connects table
Wiki aliases, reference links and linked images to the original saved backlink,
reviewed move, collection and bundle owners with shared GFM parsing. Newly added
Wiki labels keep their table escape. Backlink entries show readable individual
labels and retain exact navigation ranges. All 104 affected logic/Host cases,
seven distinct final-build Linux desktop workflows and ten checks pass. Actual
cross-workspace import, exact source/media, local autosave/undo and restart retain
scoped evidence. Build 30 has 615 of 616 unchanged inputs, one documented test-only
restart correction, 918 matching outputs and four inspected screenshots. Earlier
failures, including `/tmp` inode exhaustion, remain recorded. This does not switch
all anchor/transclusion/conversion parsers or establish complete format parity.

[Usable Markdown table links](345-usable-markdown-table-links.md) qualifies
primary/private rich, reference and Wiki navigation through the original link and
media owners. It also fixes CRLF multiline paste, inspection of private-only local
attachments, private undo after navigation and table toolbar focus transitions.
The scoped final-build Linux record contains 118 passing logic/Host cases, thirteen
distinct passing desktop workflows, ten engineering checks and four inspected
screenshots. Build 28 retains 610 of 611 captured inputs, one explicitly documented
test-only correction and 918 matching outputs. Earlier failures remain recorded.
Private history is retained within the controller session, while draft content
survives app restart. Full backlink-consumer GFM parity, format/export fidelity,
accessibility, broader platforms and sustained-use acceptance remain open.

[Continuous editor presentation](343-continuous-editor-presentation.md) is in
progress. Original Markdown fields and per-view media/technical owners now survive
appearance reconfiguration, with scoped primary, split and private editing
checks. The subsequent reading stage fixes viewport-dependent heading heights
and distinguishes pane relocation from ordinary scrolling through the existing
owners. Build 09 passes 31 affected logic cases, two previously failing browser
regressions, seven desktop workflows and ten gates; source panes retain identical
passage offsets before and after module/app restart. Earlier failed evidence is
retained. Subsequent explicit opt-in patches retain original CodeMirror owners
through real phrase changes and update search, completion, dialogs, folding and
special-character labels. Markdown's comment Composer now keeps its original
private/rich editors while localizing BlockNote controls and placeholders. The
scoped localization record has 85 passing logic cases, ten browser cases, twelve
distinct Linux desktop workflows and ten gates, including actual local video and
deterministic supported-player retention. Its build-13/test-only correction and
earlier failures remain explicit. The subsequent implementation retains actual
application slash/Wiki choices through presentation changes, translating open
labels without replacing the query or selected option. Private Markdown also
reuses the original inline PDF reader with independent mounts and draft ownership.
Their scoped record now has 63 passing logic cases, ten ESM/CommonJS browser
cases, thirteen final-build Linux desktop workflows and ten gates. Private PDF
pages, uncommitted controls, exact source, draft restart, acceptance and undo/redo
retain independent original owners. Build 16 and four inspected screenshots have
exact source/evidence boundaries in spec 343. The complete language/media/control
matrix remains open. These are scoped implementation stages, not full increment
qualification or Notion/Obsidian parity.

The subsequent menu-layout stage makes private block choices usable beyond a
short input box and corrects original popup sizing, selected-option scrolling and
viewport reentry. Final wide primary/private surfaces show eleven full options;
repeated narrow transitions retain a reachable selection. Sixteen browser cases,
ten final-build Linux desktop workflows and ten checks pass, with exact build-19
and test-only typing boundaries in spec 343. Broader discussion chrome and the
complete presentation/input/platform matrix remain open.

The following discussion-chrome stage keeps both formats' storage explanation
in a keyboard disclosure, omits empty filters and redundant onboarding while
composing, and retains visible draft/error status. Original draft/editor owners
remain unchanged. A new split-media journey checks independent local video,
web frames and PDF controls through presentation changes, pane removal and exact
local saving. Desktop run 35 also exposed a narrow private-menu position left
stale after language changes; the original tooltip API now remeasures that layout.
All ten final-build Linux workflows and ten engineering checks pass on build 21,
with 605 unchanged inputs, 918 matching outputs and five inspected screenshots.
The scoped record in spec 343 preserves the failures and exact qualification.
Broader providers, contextual controls, platforms and complete acceptance remain
open; this does not establish full Notion/Obsidian parity.

[Nested Markdown writing surfaces](342-nested-markdown-presentation.md) aligns
explicit list/quote prose and media with original web cards, tables, formulas and
diagrams. First-line markers no longer remain on detached lines above those
previews. Actual card and technical-source controls, nested visual-table edits,
ordinary continuation typing, exact original bytes/undo, private drafts,
acceptance, autosave/restart and narrow EN/ZH presentation have scoped Linux
evidence. All 133 affected logic cases, thirteen final-build desktop workflows
and ten gates pass; four new screenshots are inspected. Lazy continuation layout,
literal code/HTML presentation and deeper/wider dialect, conversion/export and
platform quality remain open. This is source-live presentation qualification;
it does not establish every independent converted/review surface's layout parity.

[Writing beside discussions](341-discussion-writing-layout.md) replaces both
formats' overlays with shared responsive layout based on each individual pane.
Writing and discussions scroll independently, close remains reachable, and the
original writing focus and area return on closure. Actual pointer interaction,
editor/player identity through resizing, closure, split-pane activation and theme
changes, exact private isolation and restart recovery have scoped Linux coverage.
The private native formatting toolbar now wraps within the panel, and Markdown
web presentation retains its field through appearance reconfiguration. All 116
affected cases, eleven final-build desktop workflows and ten gates pass; six
screenshots are inspected. At that checkpoint, CodeMirror language changes still
redrew web widgets; the incremental localization stage in spec 343 subsequently
addresses that lifecycle. Narrow discussion chrome
still spends substantial space on hints. Nested widget layout, broader media and
export fidelity and complete input/accessibility/platform acceptance remain open.

[Direct web cards in private Markdown suggestions](340-private-markdown-web-cards.md)
adds original bookmark/embed widgets and direct editing to private live source,
including nested cards, independent primary panes, original player lifecycle,
source access and durable drafts. The original description field receives a
stable localized label. Discussion operations now map body and metadata changes
separately for cursor placement while saving and undoing them as one source edit.
This fixes JSON exposure after ordinary acceptance/redo/restart. All 106 affected
logic cases, eight distinct build-05 Linux desktop workflows and ten gates pass;
four screenshots are inspected. Exact accepted source, private isolation, actual
restart, original media/table regressions and EN/ZH presentation have scoped
coverage. Nested-widget layout, broader independent
export fidelity and complete input/accessibility/platform acceptance remain open.

[Markdown insertion inside lists and quotes](339-markdown-container-insertion.md)
extends the original [standard snippets](337-markdown-block-insertion.md) and
[content pickers](338-markdown-content-insertion.md) to explicit nested container
lines in ordinary panes and private suggestions. Original markers, ordinals,
checkbox values, source bytes and histories remain retained; multiline content
continues inside its parent. Web cards also retain nested authoring and rich
suggestion review. The increment fixes queued-media caret following, keeps the
original visual-table selection owner and presents empty checkbox placeholders
without exposing their source outside editing. All 158 affected logic/Host cases,
nine distinct build-06 Linux desktop workflows and eleven original gates pass.
Exact acceptance, local saving/restart, undo/redo and EN/ZH presentation have
scoped coverage. Lazy continuation requests,
complete menu discoverability, nested-widget layout polish and broader input/
accessibility/platform acceptance remain open.

[Native table composition](336-native-table-composition.md) now retains peer
input through horizontal, vertical and rectangular merge undo. Canonical cell
boundaries also support offline merge then collaboration and merged-file rejoining;
clean acknowledged-version refresh preserves later read-only following. All 168
affected logic/Host cases and eleven distinct final-build Linux desktop workflows
pass within the specification's retained failure and test-only gesture boundaries.
This is scoped table qualification, not complete editor acceptance.

Native documents are ordinary local `.rove.json` files with stable block IDs.
Markdown remains an ordinary `.md` file; presentation does not serialize it.
Native documents save automatically; named source files save automatically by
default and respect the user's manual-save preference. Unnamed source buffers
still require a destination. Browser recovery supplements actual local files.
Native interactive blocks and layouts cannot all round-trip through Markdown;
conversion must preserve the original and explain losses.

## Product-facing completion checklist

The priorities below group existing requirements; they add no new requirement
IDs. "Implemented" means a usable path exists, not that all platforms, formats
or everyday workflows have finished acceptance. P0 is the daily writing baseline,
P1 completes a dependable personal library, and P2 covers extensibility and
delivery after that baseline. None is a declaration of full product parity.

| Priority | Capability | Current boundary | Completion users should be able to observe |
| --- | --- | --- | --- |
| P0 | A comfortable writing surface | Navigation, tabs and contextual controls exist. [299](299-adaptive-writing-space.md) adds pane-aware library docking/overlays, destination focus, immediate writing after creation and compact drag navigation; all eleven final-build Linux desktop workflows pass. This does not complete writing or accessibility quality. | Creating and returning to a note leaves enough writing space; navigation, selection controls and settings remain discoverable without competing with the body. D01, D14, D15, D17, D18. |
| P0 | Block-based writing | Native paragraphs, headings, lists, callouts, toggles, code, tables and columns exist; source editing has different affordances. | Insert with `/`, select, nest, convert, move and undo mixed blocks predictably with pointer or keyboard. D02–D05, D07, D19. |
| P0 | Markdown that feels like writing | Live/source/reading modes, formatting and links exist; native and Markdown capabilities are not interchangeable. | Readable formatting, stable selections and navigation, and explicit conversion losses while preserving the original file. D01, D02, D18, K08, K12. |
| P0 | Create, write and leave without manual saving | Native and newly created Markdown notes already have local destinations and autosave; unnamed source buffers need a destination. | The latest words reach an actual local file, failure is understandable and recoverable, and reopen/close/crash behavior preserves current work. D09, D10, D12. |
| P0 | Mixed-content intake | Images, audio/video, PDF, generic attachments and external rich paste exist with scoped Linux evidence. | Paste or drop real mixed content, rearrange it, reopen it and share it with its files intact. Broader codecs, providers and external-app fidelity remain. D06, D08, D11, K06, K07. |
| P0 | Responsive, accessible input | Repeated scoped long-document measurements now pass; actual Linux IME and keyboard workflows have partial evidence. | Stable typing, focus, undo and navigation across input methods and supported platforms, including media-heavy documents and long sessions. D01–D08, D16–D19 and cross-cutting quality. |
| P1 | Find, organize and connect notes | Mixed search, folders, tabs, favorites, outline, links/backlinks and embeds exist. [329](329-external-move-link-repair.md) adds explicit reviewed repair after an outside Markdown move, including native/source backlinks, optional outgoing rebasing, durable hints and original recovery. [330](330-external-folder-link-repair.md) extends it to a reviewed whole folder with nested notes/resources, exact source, peer guards and preserved originals. | Find and reference a note quickly as the library grows; moves and outside edits preserve links and positions consistently. D13, D14, D16–D18, K01–K04, K11. |
| P1 | Reusable metadata and content | Properties, frontmatter, templates and fragments exist. [304](304-reusable-property-definitions.md) adds named type definitions, calendar/choice controls and native text lists through original per-editor settings, with source/undo/restart evidence. | Complete metadata interoperability and definition portability while retaining ordinary values, clear naming scope and predictable cross-format reuse. K05. |
| P1 | Sustainable local storage | History, Trash, asset inventory and reviewed cleanup exist. [321](321-automatic-document-retention.md) adds optional scheduled history and document-Trash cleanup through the original guarded operations, with bounded passes, age/latest protection and retained changed/legacy copies. [322](322-restored-document-copies.md) adds completed Markdown restoration-copy review/downloads/disposal and an independent automatic policy, with missing/changed/legacy copies preserved. [366](366-retained-history-locations.md) adds manual review and a separate opt-in policy for all original saved history locations. Qualification boundaries remain explicit in those checkpoints. | Understand and control retained versions, deleted notes and resources over months, without deleting files still needed by drafts or recovery. Archived copies outside the owned history directories, other operation originals and attachment/provider retention remain open. D11–D13, K06, K09. |
| P1 | Migration and portable ownership | Markdown/HTML/PDF exports, original-format bundles and reviewed Markdown collection intake exist. [318](318-word-document-import.md) adds reviewed DOCX intake, rich previews, exact embedded media and native bookmark/footnote links with scoped real Writer evidence. | Broaden real Notion/Obsidian/Word migration, vault scale and format fidelity with stated losses, working references and usable attachments in independent consumers. D06, K10, K12. |
| P2 | Composable documents and Agent assistance | External preferences, semantic access, reviewed Agent edits, module blocks/actions and connected terminal content exist. | Independent modules compose predictably; edits stay reviewable and undoable, and saved content stays readable after a provider is disabled. D15, A01–A06. |
| P2 | Sync, publication and collaboration | WebDAV synchronization, standalone exports, native/Markdown discussions and text suggestions have scoped implementations ([308](308-native-document-discussions.md)–[313](313-markdown-suggested-edits.md)). Linked reading websites have scoped independent-browser evidence ([317](317-document-reading-websites.md)). [323](323-live-document-collaboration.md) adds scoped native rich-document and Markdown live editing/following between independent clients through the original Host, including local saving and independent undo. [324](324-live-document-presence.md) adds participant rosters, display names and mapped native/Markdown selections with scoped desktop evidence. [325](325-live-document-recovery.md) qualifies unconfirmed drafts through actual Client/Host termination, original reconnect/comparison/merge and continued two-client editing, and fixes joining before a clean pane observes a peer save. [326](326-structured-document-suggestions.md) adds native rich block suggestions with private media, independent review and original body/decision undo/redo. Its five distinct passing desktop workflows retain exact build boundaries; two pass on final build 10. [327](327-live-document-suggestions.md) enables native discussion acceptance during live editing through the original authority and transaction stream, with guarded body/decision undo/redo and preserved concurrent typing. Its 129 cases and five final-build Linux workflows have scoped passing evidence. [328](328-markdown-structured-suggestions.md) adds Markdown live/source structural suggestion editing, private media/recovery, rich independent review and original body/decision undo. Its 117 cases and seven distinct desktop workflows retain exact build boundaries; three workflows pass on final build 04. Specs 368–377 add document-only role/expiry invitations, authorized resources, original recipient editors and recovery, desktop access controls and optional HTTPS. Verified personal identities, hosted publication, cross-format suggestions and broader reference/dialect/recovery fidelity remain unfinished or absent. | Reliable cross-device resumption, usable publishing/access flows and explicit collaboration semantics, qualified independently from local synchronized panes. A07–A09. |

## Daily-use gaps to prioritize

The benchmark is a writing experience that users can rely on, not the number of
available commands. Notion is the reference for direct block manipulation and
mixed-content authoring; Obsidian is the reference for local ownership, Markdown
and connected notes. Their complete feature sets are not interchangeable.

1. **Writing and reading polish.** Finish consistent typography, list/code
   presentation, selection, cursor movement and keyboard behavior across native
   documents and Markdown. Specs 293/294 have scoped final-build Linux evidence
   for compact reference definitions, readable lists, fenced code controls and
   highlighting, and restrained spacing. [305](305-markdown-property-presentation.md)
   adds compact Markdown properties through the original pane-owned controls,
   body-first initial placement and source/search/clipboard preservation, with
   scoped Linux evidence. Native properties remain inline and Markdown controls
   remain in the original drawer. Broader native/Markdown consistency
   and writing quality remain.
2. **Predictable block operations.** Make inserting, selecting, nesting, converting,
   moving and undoing mixed blocks easy to discover and consistent. Existing
   native and source transfer workflows now include scoped independent-window
   dragging in [333](333-cross-window-content-drops.md): native/Markdown move/copy,
   conversion review, media, peer drafts and original undo on the same workspace
   and Host. Spec 384 adds same-file moves/copies through that original transfer
   owner with scoped native/Markdown evidence. Spec 385 qualifies Live Markdown
   and avoids fake writes/history when saved content stays at its current position.
   Unrelated Hosts/workspaces, other
   platforms and complete complex-content fidelity remain open.
3. **Frictionless local ownership.** Preserve the existing create-and-autosave
   path, expose understandable pending/error states, and qualify interruption and
   recovery more broadly. [321](321-automatic-document-retention.md) now adds optional automatic history
   and document-Trash cleanup for currently discovered notes and verifiable copies.
   [322](322-restored-document-copies.md) adds manual management and a separate
   opt-in policy for completed Markdown restoration copies, including exact downloads
   and preserved live files. [366](366-retained-history-locations.md) now covers the original saved history
   locations outside current discovery. [367](367-retained-history-recovery.md) adds preview, exact download and recovery as a new local note from those retained versions, with unchanged originals/media and ordinary continued writing. Archived copies outside those directories,
   other operation originals and attachment/provider retention remain open. Autosave is
   already implemented; this is a
   reliability and sustained-use gap, not a missing Save button replacement.
4. **Media that stays usable.** Broaden real file-manager/clipboard intake,
   codec/provider support and attachment management. Verify that mixed text,
   images, audio/video and PDFs remain editable and portable through common
   workflows, not merely visible in a preview. [334](334-markdown-table-media.md)
   now qualifies local media inside visual Markdown cells, system image clipboard,
   original source/undo/playback ownership and private suggestion isolation.
   [344](344-native-markdown-table-intake.md) now qualifies genuine Nautilus/XTest
   image/PDF/text drops into primary and private cells, including exact bytes,
   source/history, donor removal and actual restart. Imported PDFs use the
   original reader and adjacent labels stay separated. Eight final-build Linux
   workflows, 75 affected cases and ten gates pass within the recorded test-only
   selection correction. [352](352-attachment-batch-undo.md) subsequently makes a
   Markdown multi-file gesture one undoable insertion, with durable preparation,
   retry and cancellation in both primary and private writing.
   [353](353-markdown-image-authoring.md) adds direct local Markdown image details,
   captions, dimensions and reversible pointer/keyboard sizing in both owners.
   [354](354-markdown-image-replacement.md) adds local image replacement through
   the original queue, including preview/cancel, original-image retention,
   failure/restart/retry, source undo and private acceptance.
   [355](355-local-web-images.md) adds explicit URL intake, local/offline images,
   primary/private Markdown replacement and primary native replacement through
   original HTTP/proxy and attachment owners, with actual files and independent
   offline exports verified. [356](356-native-private-image-details.md) shares
   native details, original viewing and local/URL replacement with private drafts,
   including deferred upload, one-step history, restart and reviewed acceptance.
   Matched dark/light controls and actual EN/ZH size errors have scoped desktop
   evidence. [357](357-existing-remote-images.md) adds explicit metadata editing and localization of existing remote Markdown images, with interrupted-import recovery, offline acceptance and repaired table-image conversion through original owners. [358](358-native-table-image-details.md) adds editing of existing native cell images with shared primary/private controls, retained exact table targets, failure/retry after upload locks, one-step undo and independent offline exports. [359](359-native-table-image-insertion.md) adds direct local/URL image insertion from original cell menus with preview/cancel/retry and one-step undo. [360](360-native-table-image-resizing.md) adds primary/private pointer and keyboard resizing, transient preview, Escape cancellation, independent history and matched controls. [361](361-native-table-image-intake.md) adds actual system image clipboard and Nautilus batch intake in primary/private native cells, single-gesture undo, durable failure/restart recovery and independent offline exports. [364](364-image-cropping.md) adds shared static PNG crops with original-pixel selection, retained metadata, original/peer preservation, exact undo, restart and private acceptance; its 37 logic cases, fourteen final-build Linux workflows and ten checks pass. [365](365-import-web-images.md) adds explicit body-image localization during file/collection import, shared downloads, retry/cancel, preserved ordinary links and exact local/offline saving. Authenticated/lazy downloads, historical discussion images during import, raw HTML inside Markdown,
   excessive stacked-media spacing, private reading space, wider input, codec,
   platform and sustained-use coverage remain.
5. **Interoperability and migration.** Qualify real Notion, Obsidian and Word
   clipboard/import/export workflows and wider whole-library migration. [318](318-word-document-import.md) now qualifies ordinary DOCX from real Writer through rich review, exact media, local autosave/restart and independent reading links; broader Microsoft Word corpora and page/revision fidelity remain. [306](306-markdown-collection-import.md) adds folders, multiple Markdown notes and raw multi-note ZIPs through original resumable publication, with relative Wiki links, media and explicit review of exclusions/unresolved references. Native
   `.rove.json` blocks and layouts are not losslessly interchangeable with `.md`;
   conversion must make this boundary clear and preserve the original.
6. **Comfort at everyday scale.** Broaden the repeated long-document evidence in
   [298](298-writing-response.md), media-heavy memory behavior, larger-library discovery, keyboard accessibility
   and input-method/platform coverage. Scoped Linux success is not evidence of
   equivalent macOS, Windows or native Wayland behavior.
7. **Connected personal notes.** Improve link/reference authoring, outside-move
   link repair, metadata consistency, portable reusable schemas and mixed-library search.
   [329](329-external-move-link-repair.md) now qualifies a single reviewed outside
   Markdown move with optional outgoing rebasing, local media, original recovery
   and retained peer drafts. [330](330-external-folder-link-repair.md) extends this
   to a reviewed whole folder, with nested notes/resources and original recovery.
   Independent internal renames and cross-workspace links remain. These should remain lightweight document capabilities.
8. **Composable and shareable documents.** Keep module configuration, custom
   blocks, selected-content actions and readable fallbacks coherent. Finish sync
   robustness and publication separately; native discussions and private draft
   recovery, Markdown discussions and native/Markdown text suggestions exist.
   [326](326-structured-document-suggestions.md) adds native full-block suggestions;
   [327](327-live-document-suggestions.md) adds their acceptance during live editing,
   together with native text suggestions and guarded undo/redo. [328](328-markdown-structured-suggestions.md)
   adds source-preserving Markdown structural proposals, private images, visual table
   editing, rich independent review and original exact source undo. Cross-format
   proposals, verified personal identities and broader reference/recovery fidelity
   remain open. Specs 368–377 now supply document-only invited access, original
   recipient recovery and optional HTTPS through existing owners. [323](323-live-document-collaboration.md) qualifies native rich-document and Markdown slices of live editing through the original workspace Host. [324](324-live-document-presence.md) adds mapped selections, participant rosters and locally retained display names; these labels do not authenticate a person. These later capabilities do not
   substitute for daily writing quality.

These priorities group the forty requirements below; they do not remove or mark
any requirement complete. Graphs, canvases and databases may be separate modules,
and are not prerequisites for a usable built-in editor.

## Layer 1: daily writing

| ID | Required capability | Current implementation and remaining gap |
| --- | --- | --- |
| D01 | Direct writing, readable structure and source access | Native rich writing and direct Markdown live/source editing exist. [300](300-markdown-writing-surface.md) connects the shared page-width preference to centered, wrapping live/reading Markdown and scopes source gutters/highlighting/details to source mode; all sixteen affected desktop cases have scoped final build-02 passing evidence, including the corrected original file-move journey. Markdown reading has scoped final-build Linux evidence in [286](286-markdown-reading-and-navigation.md). [293](293-markdown-reference-presentation.md) implements compact editable reference definitions in Live Markdown and hides them when reading; its complete new Linux journey and fifteen related regressions pass on build 02, including live locale changes. [294](294-markdown-writing-structure.md) adds rendered lists, sequential numbering, highlighted fenced code/copy/source controls and restrained spacing, with nine final-build Linux desktop workflows. [305](305-markdown-property-presentation.md) compacts frontmatter through original property controls, preserves source/search/copy, and starts newly opened notes at the body. Its scoped Linux workflow covers inactive panes, restart, invalid/empty headers and Chinese/light presentation. [342](342-nested-markdown-presentation.md) unifies explicit container presentation for prose, media, cards, tables and technical blocks through original source owners, with scoped primary/private desktop evidence. Broader format parity and writing quality remain. |
| D02 | Inline formatting and links | Native bold, italic, strike, highlight, code, links and keyboard/selection controls have scoped Linux evidence. [296](296-markdown-selection-formatting.md) adds contextual Markdown controls, parsed nested/partial emphasis, literal backtick handling and structure-aware headings through original source, saving and undo. Reference identities, Wiki/media/technical syntax and original source undo remain intact. All 46 affected final-source domain cases pass; eleven desktop workflows have scoped passing evidence across builds 09–10, including the strengthened final reference/navigation journey. Failed runs retain their explicit boundaries in the linked specification. [297](297-markdown-link-authoring.md) adds contextual link creation/editing/removal, caret insertion and mixed-library choices, with 132 affected domain cases and a complete final-build Linux journey. Rich labels, shared references, exact saving/undo and captured pane ownership remain intact; URL-shaped labels unlink without immediately becoming implicit links. [348](348-rich-table-link-authoring.md) preserves rich table link formats and adds private removal/type controls; [349](349-guided-passage-linking.md) shares mixed-library document and passage selection across primary/private forms, with changed-source refusal and actual navigation, restart and acceptance evidence. Arbitrary dialects, wider formatting, clipboard and accessibility coverage remain. |
| D03 | Useful block vocabulary | Paragraphs, headings, nested lists, quotes, dividers, callouts, toggles and code blocks exist. [342](342-nested-markdown-presentation.md) qualifies list/quote placement for original Markdown cards, tables, formulas, diagrams and media, with exact source and private acceptance retained. Lazy continuations, literal-code/HTML presentation and wider nesting/dialect quality remain. |
| D04 | Searchable keyboard insertion | Native slash insertion includes standard and independently supplied blocks. [337](337-markdown-block-insertion.md) adds fifteen portable Markdown snippets; [338](338-markdown-content-insertion.md) adds original attachment/link/web/fragment pickers, captured-target cancellation, durable replacement and cross-format review in primary/private editors. [339](339-markdown-container-insertion.md) extends these to explicit list/quote lines, preserving ordinals, checkbox values, continuation typing, original bytes, histories and rich nested review. It fixes queued-media caret following while retaining original visual-cell editing. All 158 affected cases and nine distinct final-build Linux workflows pass within its retained failure and screenshot boundaries. Lazy continuation requests, complete discoverability, broader nested layout/dialect fidelity and keyboard/input/accessibility coverage remain; explicit-container presentation is qualified separately in [342](342-nested-markdown-presentation.md). |
| D05 | Block manipulation and transfer | Native reorder/nesting/duplication/conversion and native/Markdown reviewed move/copy exist. [279](279-native-block-dragging.md) adds native canvas dragging; [285](285-library-content-drops.md) adds native/Markdown drops onto library destinations. [289](289-cross-format-canvas-drops.md) adds actual pointer drops between native/Markdown canvases and different Markdown files, including nested/empty native destinations, assets, exact-file undo and review for losses or partial selections expanded to whole blocks. [290](290-same-file-selection-drops.md) adds exact-text move/copy between two views of the same Markdown file, with inline placement, manual drafts and original single-file saving/undo. [291](291-markdown-list-transfer-positions.md) adds ordered/unordered/nested Markdown list-item destinations through the original picker, canvas drop, context and undo. [292](292-markdown-list-source-transfers.md) adds complete individual/adjacent/nested Markdown source items, shared-definition preservation, maintained-parser structure fixes and actual desktop move/copy/exact undo through both destination formats. [299](299-adaptive-writing-space.md) adds compact-library reveal during original native/Markdown drags and cancellation through the same drag owner, with final-build Linux media, transfer and undo evidence. [333](333-cross-window-content-drops.md) adds native/Markdown dragging between independent windows connected to the same workspace and Host through original Remote, scoped repositories, conversion review, peer guards, journal and undo. Its 77 affected logic/Host cases and five final-build Linux desktop workflows pass, including actual OS gestures, exact media/files, both conversion directions, dirty third peers, source closure, module Disable/Enable and Chinese/light compact review. [384](384-same-document-window-drops.md) adds same-file moves/copies through the original planner, peer guards, recovery and exact undo, with 72 affected cases and five scoped Linux workflows. [385](385-live-markdown-window-drops.md) qualifies Live Markdown and preserves saved bytes, timestamps and prior undo/redo for unchanged placements, with 88 affected cases and five scoped Linux workflows. Unrelated Hosts/workspaces, native Wayland/other platforms and broader provider fidelity remain. |
| D06 | Selection and clipboard | Cross-block selection, real external browser/Writer/Calc intake, native outgoing copy and rich Markdown intake exist ([248](248-cross-application-clipboard.md), [249](249-outgoing-document-clipboard.md), [275](275-markdown-rich-clipboard.md)). [294](294-markdown-writing-structure.md) preserves BOM and mixed line endings through explicit source copy/cut and original undo. [362](362-local-web-clipboard.md) adds locally owned browser clipboard images in primary/private native and Markdown writing and fixes native inline-image type metadata during internal copy. Actual Chrome intake, private stale-result refusal, undo/redo, offline restart and existing Writer/Calc interoperability have final-build evidence. [363](363-private-document-clipboard.md) extends original outgoing copy/cut and complete selection to private native suggestions, with scoped Chrome/Writer, pending/failed/stale operations, source isolation and final-build evidence. Wider real Notion/Obsidian/Word and platform interoperability remains. |
| D07 | Visual tables | Native and Markdown cell/row/column editing, keyboard navigation and tabular paste exist. Native widths are supported. [331](331-markdown-table-writing.md) adds visual-cell formatting commands, the original link editor, rendered line breaks with Shift+Enter, mapped selections and independent suggestion-draft undo. Its 44 affected cases and five final-build Linux workflows pass within the checkpoint scope. [334](334-markdown-table-media.md) adds local image/audio/video/PDF/file presentation and original attachment intake inside cells, retained playback during neighboring edits, source access and private suggestion isolation. All 925 editor cases and seven distinct Linux desktop workflows pass within its exact build/test/input boundaries. [335](335-markdown-table-widths.md) adds persistent Markdown widths through pointer/keyboard resizing, a percentage input and reset. The original source, saving, undo, playing media and private-suggestion owners retain their behavior; native Markdown import/export and independent HTML copies carry relative widths. All 81 affected cases and eight distinct final-build Linux workflows pass within the recorded interruption and test-only boundaries. [336](336-native-table-composition.md) adds original native merge/split and header controls, portable alignment and explicit Markdown losses. Horizontal, vertical and rectangular collaborative undo retain peer text, widths and canonical reopening. Its 168 affected cases and eleven distinct final-build Linux workflows pass within the recorded boundaries, including offline/live joining and subsequent read-only following. [344](344-native-markdown-table-intake.md) qualifies actual mixed-file intake in primary/private cells through the original queue, with imported inline PDFs, readable link separators, exact source, per-file undo and restart. Cells retain inline Markdown while focused; arbitrary nested cell blocks and wider spreadsheet fidelity remain. Delimiter weights are not a cross-editor width standard. See also [234](234-markdown-visual-tables.md). |
| D08 | Image intake and editing | Native paste/drop/resize/details/replacement/original access and Markdown media intake exist. [250](250-native-document-file-drop.md) has actual Linux file-manager drops. [334](334-markdown-table-media.md) adds actual system PNG clipboard intake into Markdown cells, inline insertion and exact-byte undo; its initial cell file-drop evidence uses DOM dispatch. [344](344-native-markdown-table-intake.md) subsequently qualifies genuine Nautilus/XTest mixed-file drops into primary and private cells, with exact imported bytes, inline PDF, source/history, donor removal, app restart and private acceptance. All 75 affected cases and eight final-build Linux workflows pass within its recorded fixture correction. [352](352-attachment-batch-undo.md) adds single-step batch undo with durable preparation/retry/cancellation. [353](353-markdown-image-authoring.md) adds primary/private local Markdown image descriptions, captions, dimensions, reset and pointer/keyboard sizing with scoped source/history/restart evidence. [354](354-markdown-image-replacement.md) adds local file replacement through the original queue with preview/cancel, retained descriptions and dimensions, original-file preservation, failure/restart/retry and exact source history. [355](355-local-web-images.md) adds explicit PNG/JPEG/WebP/GIF URL import, primary/private Markdown replacement and primary native replacement with local files, offline restart and independent exports verified. [356](356-native-private-image-details.md) adds shared native primary/private details, original viewing and deferred local/URL replacement, with exact-block/lineage guards, graceful upload drain, undo/restart/acceptance and actual localized size errors. Its 84 source cases, ten final-build desktop workflows and ten checks pass; final assets, offline exports and matching dialog styles are independently verified. [357](357-existing-remote-images.md) adds existing remote-image details and explicit localization without implicit requests, retaining original receipts/history and qualified interrupted retry/offline acceptance. It also repairs table images in reading exports. All 149 source cases, ten conversion workflows, sixteen final-build desktop workflows and ten checks pass. [358](358-native-table-image-details.md) adds existing native table-image details, local/URL replacement, width/height/reset and original viewing in both primary and private writing. All 85 source cases, ten conversion workflows, fourteen final-build desktop workflows and ten checks pass; exact files, original assets, shared styles and independent offline exports are verified. [359](359-native-table-image-insertion.md) adds direct native cell-image insertion; [360](360-native-table-image-resizing.md) adds pointer/keyboard sizing. [361](361-native-table-image-intake.md) qualifies actual clipboard images and file-manager batches, primary/private one-step undo, independent durable receipts, failed-import restart and offline export. Its 109 affected source cases, fifteen Linux desktop workflows and ten engineering checks pass within the stated final-build/test-only boundary. [362](362-local-web-clipboard.md) qualifies automatic direct HTTP(S) image localization during rich browser paste in all four writing surfaces, repeated-source deduplication, failed download/retry, exact local media, one-step undo, offline restart and private acceptance. It also fixes copied native cell images and unstyled converted table widths. [364](364-image-cropping.md) adds direct static PNG cropping for ordinary and table images in all four writing surfaces, with pointer/keyboard selection, fixed ratios, precise coordinates, cancellation, one-step undo, restart and original/peer preservation. All 37 affected cases, fourteen final-build Linux workflows and ten engineering checks pass; eight decoded crops, four exact saved files and six screenshots qualify this scope. [365](365-import-web-images.md) adds explicit body-image localization during single-document, Markdown collection and linked-package intake, with original preview/download/publication ownership, retry/cancel, intact source files and ordinary links, and qualified offline reopen/edit/save. Its 46 affected cases, twelve browser conversions and eleven distinct desktop workflows retain the stated build boundaries. Animation, rotation/filters, historical discussion images during import, raw HTML inside Markdown, non-image inline cell attachments, authenticated/lazy downloads, wider decoder behavior, advanced composition, native Wayland and other platforms remain. |
| D09 | Immediate local creation | Native and Markdown notes can be created directly without path prompts; selected folders and root creation have evidence in [269](269-immediate-markdown-notes.md) and [274](274-document-creation-context.md). [299](299-adaptive-writing-space.md) adds compact-library dismissal and actual destination autofocus, with final-build native/Markdown creation and local-save evidence. Wider usability remains. |
| D10 | Actual-file autosave | Native and named source files save locally with visible status, permission errors and retry. [240](240-document-save-and-crash-recovery.md) covers scoped close/quit writes. [325](325-live-document-recovery.md) qualifies actual saved files after native/Markdown collaborative Client/Host restart and reviewed merging. Wider storage providers and interruption conditions remain. |
| D11 | Durable attachments | Renames, reviewed moves, history, exports and linked bundles retain local resources. [268](268-linked-document-bundles.md) adds original-format linked collections. [306](306-markdown-collection-import.md) adds external Markdown collections and connects Wiki file links to the original preview/inventory owners. Broader external consumers and resource fidelity remain. |
| D12 | Recovery and external conflicts | Drafts, failed writes, reviewed merges, scoped Linux process termination and close refusal when both storage paths fail exist. Browser recovery is not a power-loss/fsync guarantee. See [240](240-document-save-and-crash-recovery.md) and [262](262-crashed-editor-window-recovery.md). [325](325-live-document-recovery.md) adds scoped native/Markdown TCP interruption, actual Client/Host termination, saved-connection recovery, comparison and merging with independent peer changes. Exact source, rich content and local media survive; wider interruption and platform coverage remain. |
| D13 | File lifecycle | Individual and mixed-document moves/Trash/restore, folder-tree relocation and interrupted recovery exist ([252](252-mixed-document-trash.md), [253](253-mixed-document-moves.md), [254](254-document-folder-relocation.md)). [316](316-document-trash-retention.md) adds selected permanent Trash deletion, age review, original file/policy guards and explicit continuation after interruption. [321](321-automatic-document-retention.md) adds optional scheduled history/Trash retention. [322](322-restored-document-copies.md) adds completed Markdown restoration-copy review, exact downloads and guarded manual/automatic cleanup without unlinking restored destinations. All 65 affected logic/Host cases pass; three final-build Linux workflows and two preceding-build original workflows retain the explicit acceptance boundaries in that checkpoint. [367](367-retained-history-recovery.md) adds recovery as a new native/Markdown note from retained history after source deletion. Cross-workspace organization, other operation originals and special-file/platform fidelity remain. |
| D14 | Fast document navigation | Mixed-library search/switching, recents/favorites, back/forward, same-title paths and shared tabs exist. [273](273-document-library-writing-layout.md) simplifies the library. [299](299-adaptive-writing-space.md) reserves writing width with pane-aware docking/overlays, retains docked visibility choices and fixes destination/resize focus through original navigation, with final-build Linux evidence. Broader accessibility, discovery configuration and larger libraries remain. |
| D15 | Integrated and external preferences | Fonts, size, line height, page width, colors, preview/discard and guarded outside changes exist in [266](266-editor-appearance-controls.md). [300](300-markdown-writing-surface.md) preserves source preferences while live/reading Markdown consumes document width, and clarifies the existing external configuration guide; all sixteen affected desktop cases have scoped final build-02 passing evidence, including the corrected original file-move journey. Wider independent-module and accessibility workflows remain. [390](390-markdown-discovery-exclusions.md) adds Markdown discovery exclusions to integrated/external preferences through original Settings revision guards, with localized validation and preserved open source undo/restart. |
| D16 | Find and replace | Native body and source search/replace have scoped evidence, including options and undo. [295](295-document-multiline-search.md) adds cross-paragraph native matches, multiline fields, retained rich captures, independent copied block IDs and read-only keyboard access, with 40 affected domain cases and eight final-build Linux desktop workflows. It also repairs Unicode offsets and zero-width counting/progress. Nontext blocks, separate table cells and layout containers bound text runs. Titles/metadata remain outside body search. [296](296-markdown-selection-formatting.md) repairs source search/replacement input events and checks immediate pasted Chinese queries. Broader performance, input and accessibility qualification remain. |
| D17 | Multiple retained views | Native tabs/pinning, independent notes and same-note synchronized panes retain editing owners. [287](287-mixed-editor-panes.md) adds mixed Markdown/native panes. [288](288-source-editor-panes.md) adds two source files or same-file peers with scoped Linux interleaved undo, one actual-file writer, independent modes/positions, manual drafts, conflict merging, PDF/reference presentation, native navigation and restart. [299](299-adaptive-writing-space.md) reserves useful writing width for the current pane count and fixes library focus targeting, with all eleven final-build affected desktop workflows passing. Broader position/input, accessibility and performance qualification remain. |
| D18 | Reading, statistics and retained position | Native reading and semantic text positions exist. Source anchors survive restart and outside edits ([247](247-source-reading-continuity.md)). [286](286-markdown-reading-and-navigation.md) adds per-file Markdown reading, outline and statistics; [287](287-mixed-editor-panes.md) fixes recent scrolling lost when module navigation hides the source view before persistence. General non-text selection and wider layout/input qualification remain. [341](341-discussion-writing-layout.md) samples the visible leading edge when retaining source reading anchors, keeping a clipped top passage through the qualified module/application restart workflow. |
| D19 | Mixed-content composition | Native two-to-four columns, resize/reorder/stack, local persistence and scoped HTML/PDF interchange exist in [238](238-document-columns.md). Wider nested media, input, accessibility and performance remain. |

## Layer 2: personal knowledge and local ownership

| ID | Required capability | Current implementation and remaining gap |
| --- | --- | --- |
| K01 | Full-text library search | Saved native/Markdown body search, snippets, pagination and common tag/property/reuse filters exist. [315](315-calendar-property-search.md) adds inclusive calendar-property ranges across both formats, shared-definition suggestions and original Inspect discovery. All 37 affected final-source cases and six final-build Linux workflows pass; types, original gates, two inspected screenshots and the interrupted-launcher recovery remain explicit in that checkpoint. Actual qualification also fixes optional search arguments at the original Client JSON boundary. File modification-date filters remain native-only because the original filesystem interface does not expose Markdown modification timestamps. [319](319-mixed-library-response.md) adds bounded discovery, request-local directory sharing, whole-result mutation freshness and readable two-line excerpts. Three final-source Host runs per size and final-build 2,000/5,000-note desktop journeys measure exact search, real saves/undo, outside changes and restart. All 52 affected cases and nine distinct final-build workflows pass within the checkpoint’s recorded failure and fixture-correction boundaries. The 5,000-note Host warm median improves from 541 to 388 ms with stable retained heap; desktop polling measurements establish no corresponding perceived-latency or startup gain. Cross-library discovery, configurable Markdown exclusions, sustained use and broader library/provider scale remain. [390](390-markdown-discovery-exclusions.md) adds bounded exact file/folder exclusions to Markdown discovery and external search. Concurrent full/filtered catalogs remain separate; complete link/attachment maintenance and native discovery keep their existing scope. Broader sustained library performance remains open. |
| K02 | Outline navigation | Native outline exists; Markdown uses the original heading identities and exact source offsets, with scoped desktop keyboard/pointer, duplicate-heading, restart and narrow-layout evidence in [286](286-markdown-reading-and-navigation.md). Wider input and accessibility remain. |
| K03 | Links, completion and backlinks | Both formats have linking, preview and saved-content backlinks. [346](346-table-links-across-library.md) adds consistent GFM table references through indexing, reviewed moves and linked imports, with readable individual backlink labels, exact source/media and scoped cross-workspace/restart qualification. [307](307-linked-note-creation.md) adds native `[[` creation and exact-path Markdown create/open through original local files, draft guards, autosave and undo. It also fixes compact metadata consuming a body-line boundary and misrouting pointer links. All 57 affected logic/Host cases and nine final-build Linux desktop workflows pass within the checkpoint boundaries. [297](297-markdown-link-authoring.md) adds direct Markdown authoring, original HTTP(S) browser dispatch and emphasis-split Wiki aliases. Its strengthened final-build desktop journey and original link/file regressions retain the precise build boundaries recorded there. Reviewed moves repair links. [282](282-external-document-locations.md) follows identifiable outside file moves; [329](329-external-move-link-repair.md) adds reviewed outside-Markdown link repair, optional outgoing rebasing, durable hints and original history/recovery. All 66 affected final-source cases and four final-build Linux workflows pass within that checkpoint, including exact files/media, peer drafts and narrow Chinese/light review. [330](330-external-folder-link-repair.md) adds reviewed whole-folder repair with nested native/Markdown notes, relative/canonical media, exact source, peer guards and original recovery. All 72 affected cases and five final-build Linux workflows pass within its checkpoint. Independent internal renames and cross-workspace linking remain. |
| K04 | Block/section references and embeds | Native references with saved fallbacks and Markdown document/section/paragraph embeds exist ([229](229-document-references.md), [230](230-markdown-document-references.md)). [349](349-guided-passage-linking.md) adds guided primary/private links to existing Markdown heading/paragraph anchors and native blocks, preserving source identities and requiring reselection after source changes. [350](350-guided-document-embeds.md) adds shared guided creation/editing/removal and private rich previews, with original source, media, autosave/history and captured owner checks. Actual source loss/recovery, private restart/acceptance and exact final files have scoped evidence. [351](351-copy-passage-links.md) adds explicit current-paragraph ID creation/copying, existing native block copying and rich cross-format paste through original saving/history/navigation, with scoped exact-file and restart evidence. Arbitrary block/dialect identities and wider cross-workspace/consumer fidelity remain. |
| K05 | Properties and reusable content | Native metadata and Markdown frontmatter controls, templates/fragments and reviewed cross-format reuse exist ([222](222-markdown-frontmatter.md), [267](267-cross-format-reusable-content.md)). [304](304-reusable-property-definitions.md) adds shared per-editor definitions for text, number, checkbox, calendar date, text list and choice, with built-in preferences and original external configuration. Native/Markdown values retain their original saving, undo and exact-source owners; changed definitions never coerce existing values. All 21 affected logic/Host cases and five distinct final-build Linux desktop workflows pass within the checkpoint boundaries. Definition portability across editors/devices, wider metadata compatibility and input/accessibility quality remain. |
| K06 | Media, PDF and attachments | Local audio/video playback, generic attachments, inline PDF and original-reader access exist ([245](245-inline-pdf-reading.md)). Inventory, repair, cross-window draft ownership and reviewed cleanup have later evidence through [263](263-attachment-trash-retention.md). [301](301-attachment-file-renaming.md) adds physical attachment renaming, exact native/Markdown reference updates, retained original reads, historical interpretation and inventory relocation through the original file-move owner. Its qualification boundaries remain in that checkpoint. [302](302-shared-attachment-references.md) extends rename review to known configured workspace libraries, including hidden Markdown roots, and protects same-page peer drafts through original buffer guards. Changed discovery requires a fresh preview; captured roots support interrupted recovery. [303](303-retained-attachment-portability.md) connects restored former references to original synchronization snapshots and qualifies native/Markdown/bundle exports, independent HTML image rendering and a second desktop. The origin keeps the physical rename and exact document bytes; recipients get ordinary referenced files. [334](334-markdown-table-media.md) adds original local media/PDF/file rendering inside visual Markdown cells, shared GFM resource discovery, preserved playback while editing neighbors and original disposal/retry/source controls. Its 925 editor cases and seven Linux desktop workflows retain exact input/build boundaries. Cross-window concurrent renaming, broader portability/codec/platform coverage and complete retention remain. |
| K07 | Web bookmarks and embeds | [365](365-import-web-images.md) adds explicit local body-image preparation during supported file/collection imports, with original downloads, retry/cancel, source/link preservation and actual offline saving/reopening. Native bookmarks, metadata retrieval and supported-frame lifecycle exist in [239](239-document-web-cards.md). [314](314-markdown-web-cards.md) adds portable HTML cards inside ordinary Markdown, guarded local authoring, explicit original-provider metadata retrieval and original player lifecycle. All 85 affected domain cases and nine distinct final-build Linux workflows pass, with types, original gates, four inspected screenshots and preserved failed-run/launcher boundaries. [339](339-markdown-container-insertion.md) adds recursive inert-card recognition, nested list/quote insertion and editing, and original rich suggestion review with scoped final-build evidence. [340](340-private-markdown-web-cards.md) adds direct private live card viewing/editing with independent portal ownership, original source/history and player cleanup, and durable reviewed acceptance. Broader independent nested-card export fidelity remains. Real-service playback, desktop-origin eligibility, broader embed forms and providers remain. |
| K08 | Math, diagrams and code | Native/Markdown formulas and Mermaid have scoped rendering/editing/lifetime evidence. [294](294-markdown-writing-structure.md) adds ordinary fenced-code highlighting, copying and source access while retaining technical parser-failure fallback. Broader syntax, native/Markdown consistency, input, accessibility and performance remain. |
| K09 | History, comparison and restoration | Native rich and Markdown exact-source history, guarded restore and undo exist. [283](283-historical-links-after-outside-moves.md) repairs old image links after outside moves; [284](284-document-history-retention.md) adds explicit selected-version cleanup and continuation. [321](321-automatic-document-retention.md) adds optional age/latest policies, bounded background passes, preserved latest versions and explicit interrupted recovery for currently discovered notes. All 58 affected final-source cases and two actual-WebDAV regressions pass; the complete new Linux journey passes on final build 03, while four original desktop regressions retain their preceding-build boundary. [366](366-retained-history-locations.md) extends review and separately enabled automatic retention to saved history locations outside current discovery. [367](367-retained-history-recovery.md) adds native/Markdown preview, exact-source download and guarded recovery as a separate local note from Document Trash, with original history/media preservation and actual writing/undo/restart evidence. Damaged/unknown archives, other recovery originals and sustained-use qualification remain. |
| K10 | Import/export and migration | [365](365-import-web-images.md) adds explicit local body-image preparation during supported file/collection imports, with original downloads, retry/cancel, source/link preservation and actual offline saving/reopening. Markdown/HTML conversion, PDF reading copies, attachment packages and linked original-format bundles exist ([244](244-markdown-portable-export.md), [268](268-linked-document-bundles.md)). [347](347-portable-bundle-link-presentation.md) retains ordinary Wiki display names and explicit relative targets during bundle intake, with scoped third-workspace folder relocation, same-name isolation, exact media and continued writing/restart evidence. [303](303-retained-attachment-portability.md) adds scoped export qualification for restored former attachment references and standalone image rendering without Rove services. [306](306-markdown-collection-import.md) adds reviewed folder/multi-file/ZIP collections, ordinary Markdown and attachments, relative Wiki destinations with retained display labels, missing/ambiguous-link review and original interrupted-import recovery. [317](317-document-reading-websites.md) adds linked reading websites with local navigation/search, stable passage targets and only rendered attachments, qualified after Rove and source files become unavailable. [318](318-word-document-import.md) adds ordinary DOCX intake through Mammoth and the original importer, exact embedded media, generated native bookmark/footnote targets and rich read-only intake review without pre-import writes or remote media fetching. All 33 affected cases and six final-build Linux desktop workflows pass, including actual Writer generation, local autosave/restart and independent reading-site navigation. Native conversion has explicit losses. [335](335-markdown-table-widths.md) qualifies native/Markdown width conversion and fixes callout text merging with a following exported table. Independently rendered HTML retains width proportions. [336](336-native-table-composition.md) carries uniform column alignment through native/Markdown conversion and retains native spans, per-cell alignment and bounded pixel colgroups through ordinary HTML. GFM losses are disclosed and original native packages retained; native composition and independent HTML rendering have scoped final-build qualification. [357](357-existing-remote-images.md) repairs images lost from table cells during conversion. Original Markdown/HTML import, native schema, transclusion, resources, authored links and static table export preserve mixed content; actual previews and independent offline HTML decode both ordinary and cell images. Complete native inline-image authoring, external-app state, broader Microsoft Word corpora, printed-page/revision fidelity, wider real-world vaults/scale and broader round-trip fidelity remain. [391](391-single-markdown-import.md) adds single-file/ZIP/original-package Markdown intake through existing collection publication, defaulting to retained source and selected local files with explicit native conversion. Eight distinct Linux workflows retain precise build boundaries; three pass on final build 174. |
| K11 | Outside changes and merge | Existing file observation, reviewed three-way merge, source draft retention and identifiable location following exist. [329](329-external-move-link-repair.md) adds explicit outside-Markdown link repair with original guarded in-place writes, durable hints, peer-draft refusal, attachment retention and interrupted recovery. Its 66 cases and four final-build Linux workflows retain exact failure/launcher boundaries. [330](330-external-folder-link-repair.md) adds reviewed whole-folder repair with current-tree/resource checks, exact-byte interrupted continuation, actual process termination/restart, native historical media and peer-draft protection. Its 72 affected cases and five final-build Linux workflows pass. Independent internal renames, structural position mapping and wider provider/concurrency behavior remain. |
| K12 | Source fidelity and unsupported content | Canonical native files retain opaque module data. Direct Markdown retains exact source, BOM, mixed endings and unsupported syntax through scoped workflows. Wider dialects, media and external-app corpora remain. [391](391-single-markdown-import.md) preserves single-import BOM, mixed newlines, frontmatter, unknown syntax and local media through original Markdown ownership; conversion is explicit. Existing collection Wiki relocation and exclusions remain disclosed. |

## Layer 3: Agent, module composition and delivery

| ID | Required capability | Current implementation and remaining gap |
| --- | --- | --- |
| A01 | Reviewed Agent editing | Native and Markdown selections use original Harness Agent/Tools, preview, acceptance/rejection and undo. Approved-cloud evidence is recorded in [227](227-document-selection-agent.md) and [231](231-markdown-selection-agent.md). Wider writing quality and accessibility remain. |
| A02 | Semantic external access | Original Inspect discovery/search/saved reads and trusted Client selection/proposal APIs exist ([264](264-document-library-module-access.md), [265](265-editor-selection-module-access.md)). Live targets remain distinct from saved reads. Cross-workspace libraries and wider quality remain. [390](390-markdown-discovery-exclusions.md) exposes Markdown discovery exclusions through the existing configuration contract and filters external library search without restricting direct file or reference access. |
| A03 | Independently supplied blocks | Modules can register native charts/controls through the original Client owner; slash insertion, local persistence and lifecycle have evidence in [228](228-document-module-blocks.md). Wider providers, accessibility and performance remain. |
| A04 | Static and connected terminal content | Saved snapshots and explicitly connected output blocks use original terminal services ([242](242-document-terminal-output.md)). Wider platform/input/performance and styled exports remain. |
| A05 | Module withdrawal and readable fallback | Saved module data and fallback text survive disable/re-enable/restart; stale updates are refused. Wider provider lifecycle and quality remain. |
| A06 | Selection actions, transforms and exporters | Independent registrations use original disposal, captured targets, review/download, saving and undo ([243](243-editor-extension-actions.md)). Wider provider/input/accessibility/performance quality remains. |
| A07 | Cross-device synchronization | Implementation exists in [270](270-document-synchronization.md), including offline changes, conflicts, keep-both copies, exact original assets and guarded comparison. [303](303-retained-attachment-portability.md) adds original retained-resource snapshots for restored former filenames, guarded publication and preserved originals, with independent-store and actual second-desktop evidence. [320](320-continuous-document-sync.md) allows independent two-way changes during conflicts, retains connected media/copy decisions and original checkpoint baselines, and presents partial progress and related waiting files. Its actual-server and Linux desktop evidence retains the scoped qualification boundary. Wider providers/networks, interruption/concurrency, library scale and retention remain. This is not yet a completed sync product. |
| A08 | Sharing and publication | Standalone HTML/asset exports and original-format linked bundles exist. [317](317-document-reading-websites.md) adds linked reading websites, local navigation/search, local media and heading/block targets. The strengthened native/Markdown website journey passes on final build 08 in independent Chrome over file and prefixed HTTP URLs; nine affected workflows pass on preceding build 07, with exact boundaries in the checkpoint. [332](332-document-reading-publication.md) adds explicit local/LAN reading publication, stable-link snapshot updates, expiry, revocation, retained ports and management through the original Host/Settings/filesystem owners and an isolated Harness WebServer. All 20 affected cases and two final-build Linux workflows pass within its checkpoint, including actual restart, module Disable/Enable, private-source exclusion, exact media and denied workspace/API/resource access. Internet hosting, authenticated personal access workflows, complete publication-storage recovery/retention and wider independent-consumer/platform/network fidelity remain unfinished or unqualified. |
| A09 | Collaboration | Native/Markdown anchored discussions, rich replies, resolution, durable private drafts, changed-target continuation and reviewed text suggestions exist ([308](308-native-document-discussions.md)–[313](313-markdown-suggested-edits.md)). [323](323-live-document-collaboration.md) adds concurrent native/Markdown editing, independent undo, media/metadata/discussions and explicit read-only following through the original authenticated workspace Host. [324](324-live-document-presence.md) adds persistent display names, ephemeral participant rosters and mapped selections through original editor decorations. All 78 affected logic/Host cases and four final-build Linux desktop workflows pass within that checkpoint; strengthened journeys cover clipboard isolation, Markdown source/live switching, reload, Chinese/light presentation and leave cleanup. [325](325-live-document-recovery.md) adds scoped disconnected/lost-acknowledgment recovery and fixes stale clean-pane joins through original observation. All 85 affected logic/Host cases and four final-build Linux workflows pass, including actual Client/Host termination, exact files, media, reviewed merging and continued collaboration. [326](326-structured-document-suggestions.md) adds native full-block suggestions for nested lists, tables, images, opaque module payloads and deletion, including durable private media, independent rich review and whole-document body/decision undo/redo. All 82 affected logic/Host cases and five distinct Linux workflows retain scoped passing evidence; two workflows pass again on final build 10 after selection geometry fixes. [327](327-live-document-suggestions.md) enables native text/structural discussion acceptance without leaving live editing. The original authority checks the complete captured version, saves body/decision once and sends mapped transactions plus acknowledged canonical source; concurrent input, private attachments and independent typing undo remain retained. Original explicit whole-document undo/redo is available only for unchanged acknowledged results. All 129 affected logic/Host cases and five final-build Linux workflows pass within the checkpoint’s exact test/source boundaries. [328](328-markdown-structured-suggestions.md) adds Markdown structural suggestion authoring through the original live/source widgets and private draft, including visual table editing/undo, lists/code/formatting/links, private media/restart and rich independent before/after review. Original attachment inventory and actual Host cleanup retain private, recovered and published suggested media. All 117 affected cases pass; seven distinct Linux workflows retain exact build boundaries, with the new structural journey, original text suggestions and source attachment regression passing on final build 04. [336](336-native-table-composition.md) repairs same-row and cross-row merge/peer-input undo through original history, with exact canonical reopening, offline-to-live joining, merged-file rejoining and read-only following qualified in two actual Clients. Its 168 logic/Host cases and eleven distinct Linux workflows retain the exact final-build and test-only fixture boundaries. [340](340-private-markdown-web-cards.md) adds direct private web-card editing and fixes discussion caret mapping so acceptance, redo and restart retain compact metadata presentation. All 106 affected cases and eight final-build Linux workflows pass within the checkpoint, including original discussions and source suggestions. [341](341-discussion-writing-layout.md) replaces overlapping panels with responsive side-by-side/stacked writing and discussions, retaining original editors, private drafts and media through layout changes. All 116 affected cases and eleven final-build Linux workflows pass within its exact source/test checkpoint. Narrow chrome density remains open; spec 343 subsequently adds incremental source-player localization. Cross-format proposals, broader contextual-reference/dialect fidelity, authenticated personal identities and broader interruption/scale/accessibility qualification remain open. Specs [368](368-document-collaboration-access.md)–[370](370-document-collaboration-client.md) add enforced invitations, versioned authorized resources and a restricted client transport. [371](371-document-recipient-editing.md) composes the original native/Markdown editors and media into a single-document recipient page. Its two final independent-browser workflows qualify owner-file autosave, read-only enforcement, actual full-page reload with reviewed persistent recovery, exact five-file uploads, PDF/audio/video and private downloads after revocation. All 138 domain/HTTP cases, 32 Host cases, ten gates, recipient types and five original desktop workflows pass within the frozen build-122 boundary. Earlier fragment-only browser runs do not qualify reload recovery. [372](372-recipient-local-copies.md) adds invitation-free local previews and exact document/recovery downloads after revoked or invitation-free reopening, using only the original browser stores. Its seven cases, both complete browser workflows, both original desktop recovery workflows and ten gates pass on build 123, with the interrupted earlier launcher recorded separately. At that checkpoint, offline downloads were qualified after the page loaded. Specs [373](373-document-sharing-controls.md)–[376](376-recipient-recovery-ownership.md) subsequently add desktop invitation/listener controls, owner rejoining after reopening, versioned offline page preparation and exclusive same-profile recovery ownership. Original copies reopen after actual browser restart with the listener stopped. Explicit close retains undurable drafts and releases ownership only after disposal. Browser editing requires a secure context and Web Locks; ordinary insecure HTTP LAN editing is unsupported. [377](377-document-sharing-https.md) adds optional PEM-file HTTPS through original WebServer/Settings, certificate hostname/validity checks, real encrypted writing/media/recovery and cleanup of unfinished TLS handshakes. Recipient trust and reachable IPv4 DNS/address setup remain external, and same-machine tests do not qualify another physical device. [378](378-recipient-offline-media.md) subsequently adds explicitly saved reading snapshots with authorized attachment binaries, atomic replacement and original media previews after browser restart. [379](379-recipient-offline-editing.md) adds cold private native/Markdown writing, original recovery autosave, durable private files and reviewed publication after actual browser restart. Reading-copy removal retains files used by private writing. Downloaded recovery-file import, private-file cleanup, wider delivery/interrupted media, verified personal identities and full acceptance remain unfinished. Named bearer grants and display names are not personal accounts. |

## Quality requirements remain part of all three layers

- Actual OS input has scoped Linux Xwayland/IBus/libpinyin evidence, including
  candidate selection, saving and restart in [259](259-native-editor-input.md).
  Native Wayland, other input methods, macOS and Windows remain separate work.
- Keyboard access, screen-reader semantics, focus and EN/ZH dark/light narrow
  layouts must cover the actual controls and failure paths. Screenshots supplement,
  rather than replace, interaction checks.
- Long-document responsiveness, many-note search and media-heavy memory/scrolling
  need their own measurements. [272](272-incremental-document-blocks.md) retains
  historical 5,000-passage misses. [298](298-writing-response.md) now records
  three final-build runs at each size: both formats meet the unchanged 50/100 ms
  candidate p95 budgets at 2,000/5,000 passages. The 5,000-passage Markdown median
  p95 is 48.1 ms versus the 80.4 ms baseline. Collected renderer heap increases
  about 2.1/3.5 MB, and separate 5,000-passage dispatch delay does not improve.
  This scoped Linux result does not establish sustained-use, whole-app memory,
  media-heavy or cross-platform performance acceptance. The latest [388](388-native-writing-response.md)
  closes spec 387's native response regression for the unchanged corpus: all three
  5,000-passage runs meet 100 ms in both formats, and the 2,000-passage run meets
  50 ms. Native median p95 falls from 101.5 to 76.0 ms with original recovery intact.
  Dispatch delay and collected renderer heap remain separate measurements; no
  whole-app memory or sustained-use improvement is claimed. [319](319-mixed-library-response.md)
  separately measures 2,000/5,000-note mixed libraries with scoped Linux editing,
  exact local files and restart; broader scale, remote providers and sustained use remain.
- Autosave, histories, Trash, recovery originals and assets need sustainable storage
  and retention. [321](321-automatic-document-retention.md) now qualifies opt-in background
  policies for histories of currently discovered notes and verified document-Trash
  copies. [322](322-restored-document-copies.md) extends the original owners to
  completed Markdown restoration copies, with a separate opt-in policy and explicit
  manual handling of legacy/changed/missing copies. [366](366-retained-history-locations.md)
  adds review and separate opt-in automatic retention of the original saved history
  locations, including former/unlisted sources. Archived copies outside those owned
  directories, other operation originals and attachment/provider retention remain
  open. Never remove resources still owned
  by drafts or recoverable versions.
- External interoperability requires actual independent consumers and preserved
  content/assets. Writing a ZIP or displaying a preview alone is insufficient.
- Original terminal/module workflows and Harness/locale/API/Slot integrity remain
  required. No replacement runtime, local model inference or daily-profile changes.

## Delivery priority and completion

Complete the daily writing chain first: create, type, paste mixed content,
rearrange blocks, undo, close, reopen, find/reference and share the result. Close
format inconsistencies and concrete reliability defects along that chain.
Then finish the personal-library gaps and the full Agent/module/sync/publication/
collaboration layer. Optional graph/canvas/database modules do not replace any
requirement above.

All forty numbered requirements and cross-cutting quality gates remain in the
original program. None of the three layers is declared complete by this inventory.
