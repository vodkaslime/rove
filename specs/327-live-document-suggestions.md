# Accept suggestions during live editing

Status: scoped Linux qualification complete on build 04. Advances A09; all forty requirements and
the complete three-layer program remain active and incomplete.

Native text and block suggestions should be reviewable and acceptable without
leaving a live document. Acceptance must compare the complete captured document
against the current authoritative document, save body and decision together,
and deliver ordinary mapped ProseMirror steps to every participant. A changed
document refuses the old proposal; it never replaces a peer's unseen writing.

The original live authority, file repository, Client session, document buffer,
conversion and proposal undo/redo remain the owners. A reviewed proposal travels
through the existing exchange operation, separately from ordinary typing and
metadata batches. A retained request identity handles lost acknowledgments.
The original whole-document undo/redo remains explicit and is available only
while the accepted document is unchanged. It must not undo later peer or local
writing; ordinary typing continues to use each pane's ProseMirror history.

The original reply stream carries proposal changes as external steps, preserving
selections and each participant's typing history. Acceptance is acknowledged
only after the original guarded file save. While a reply is pending, local input
remains in its existing draft and is rebased through that stream. If it changes
the accepted result, whole-document undo is unavailable rather than destructive.

Qualification covers native text/structural acceptance, body/decision atomicity,
explicit undo/redo, simultaneous unrelated writing, stale proposals, read-only
access, failed saves, duplicate receipts and lost replies. Independent desktops
must verify exact files, continued collaboration, media and opaque payloads,
restart, keyboard interaction and EN/ZH presentation. Original non-live proposals
and collaboration workflows remain required regressions. No personal identity,
document invitation or secure guest-role feature is implied by this increment.

## Implementation boundaries

`LiveBlockProposal` is optional on the original exchange request. The existing
authenticated authority, repository queue, filesystem authorization, history and
save method admit it only as a separate operation at the current version. The
captured canonical document must still match. Original document identity and
creation time cannot change. The original minimal replacement transaction is now
shared by Client and Host; no alternative editor or collaboration engine is added.

The Host validates the complete proposed schema, prepares canonical conversion,
and saves body/metadata once before publishing steps or its receipt. The reply
uses a distinct proposal origin, so maintained ProseMirror collaboration maps
those changes through unconfirmed typing without consuming that typing's undo.
The existing 2 MiB exchange and 64-step proposal bounds remain explicit; a larger
reviewed operation refuses rather than splitting its body from its decision.

Canonical source accompanies a new proposal epoch until each Client acknowledges
it. This preserves fields and omitted defaults outside the ProseMirror schema.
Ordinary typing does not repeatedly send document snapshots once acknowledged.
The original codecs, block archives and document merger retain those fields and
private pending attachment receipts; the confirmed base remains free of private
receipts. Source identity and its final node are checked before Client acceptance.
Host-generated optional media attributes cross the original JSON boundary without
undefined values. Failed saves never publish a prepared archive or source epoch.

The buffer's existing proposal undo/redo owns acknowledged replacements and
their decision metadata. Whole-document undo is available only while the current
revision remains unchanged. Typing during the request, later local/peer writing,
or an unacknowledged failed call does not acquire an unsafe replacement checkpoint.
After a lost acknowledgment, the immutable pending request can recover the saved
result without duplicating it, but that failed call does not create an explicit
undo checkpoint. Original file history remains available. Ordinary typing keeps
its independent ProseMirror history throughout.

Only native discussion acceptance opts into this path. Other public proposals
retain their existing default availability contract. Read-only following remains
enforced by the original Host; display names still do not confer personal access
roles. This increment does not supply Markdown structural suggestion authoring,
hosted publication or document invitations.

## Qualification

All 129 affected final-source logic/Host cases pass. These include seven new
actual-Harness Host journeys and four authority cases, plus original live
collaboration, canonical conversion, document transactions, discussions/private
drafts, suggestions, attachments, bundles, proposals, panes and source editing.
Actual Host coverage verifies structural and text acceptance, body/decision
undo/redo, preserved typing history, authority-version races, input during delayed
replies, lost-acknowledgment retry, original read-only access and changed-payload
replay refusal. Canonical extra fields and private peer attachment receipts remain
intact. Authority tests verify failed writes, filesystem-policy refusal, source
acknowledgment, invalid identity/schema and all-or-nothing message/step bounds.

Five distinct Linux desktop workflows pass on the same compiled build 04.
Run 03 passes original structured suggestions, independent-module proposals,
text suggestions and native live collaboration. Its new workflow fails during
initial navigation before suggestion acceptance: the helper toggles the library
while the sole note is automatically opening. The corrected scenario simply
waits for that actual note. Run 04 passes the full new journey: two independent
desktops, nested table/image acceptance while live, exact body/decision undo/redo,
text acceptance, continued peer typing, guarded replacement undo, retained normal
typing undo, actual restart, original opaque payloads and local image pixels.
It also checks an actual 620px Chinese/light window after preview rendering.

All production sources and compiled outputs remain unchanged after build 04.
Only that desktop scenario changes; its final run records both pre/post hashes,
and final scenario types pass. Renderer, Host and earlier scenario types, original
Harness/shell/API/Slot gates, Slot tests and all 3,009 EN/ZH entries pass. Six
final-build screenshots are inspected: three new-workflow images and three
original live/structured-review images. The original image-selection fix remains
visible in the live-image regression.

The checkpoint is `.artifacts/live-suggestions-validation.json`. It records 325
final source hashes, 894 matching compiled outputs, the single test-only change
from the build input manifest, exact passing/failed run boundaries and four
terminal private launchers. No owned desktop processes remain. No real-model
requests, local inference or daily desktop profile changes occur.

## Retained failures and remaining scope

The first Host test command ran before rebuilding the shipped Host and is retained
as a failure against the preceding increment. The first new actual Host run then
exposed optional media attributes violating the original lossless-JSON boundary;
normalizing Host-generated nodes and steps fixes the actual failure. Canonical
source epochs preserve newly proposed fields without relaxing content assertions.
Early scenario types reference nonexistent locale keys and a nonexistent passage
field; the corrected fixture uses the original Settings and passage anchors.
The first desktop run also encounters duplicate maintained DOM `data-id` wrappers;
the corrected locator selects the actual first block. A later type check rejects
direct assignment of an intentionally out-of-schema corpus field; explicit
`Object.assign` retains that corpus without weakening product types.

Build 02 has a passing new desktop workflow, but it predates final canonical
source validation, private peer-attachment coverage and the enforced narrow
viewport; it is not the final qualification. The initial combined gate launcher
refuses to overwrite an earlier failed scenario log, and the corrected launcher
uses fresh final paths. Run 03's navigation failure and run 04's corrected fixture
remain separate. All earlier source/build/evidence manifests remain unchanged.

This native discussion increment closes the leave-live-editing restriction from
spec 326 within the stated bounds. Markdown/cross-format structural suggestions,
personal authentication, document invitations/roles/revocation, hosted publication
and broader input/platform/provider/interruption/scale quality remain in the
program. All forty requirements and the complete three-layer objective remain
active and incomplete.

The subsequent [Markdown structural suggestion increment](328-markdown-structured-suggestions.md)
adds source-preserving Markdown authoring and rich review. It retains the native
live acceptance boundary and all remaining program requirements.
