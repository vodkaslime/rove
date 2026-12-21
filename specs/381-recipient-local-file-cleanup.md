# Review and clean local recipient files

Status: scoped Linux implementation verified. Part of A09 and local-retention
quality; the complete forty-requirement program remains active and unfinished.

The invitation intake exposes local attachment storage in a disclosure under
the existing local copies section. Inventory includes orphan binary companions
from interrupted imports, even when no text recovery record was committed. It
uses the existing browser database and Store identities; it does not introduce a
separate retention service, automatic collection or a new editor runtime.

Review uses the original native/Markdown recovery attachment collectors. Current
writing, legacy records, actual merge bases, unapplied source and private
suggestions protect their files. Every explicitly retained reading attachment
remains protected and downloadable. Unknown/malformed recovery, unfinished source
or pending uploads block deletion for that invitation. Active same-profile
editors prevent review and deletion through the existing exclusive Web Lock.

The user selects unused files and confirms permanent local removal. Apply
reacquires the original lock and compares the complete reviewed recovery,
reading snapshot and file metadata. It rereads and deletes through one existing
IndexedDB transaction and rechecks original recovery before commit. Changed
content, storage failure or cancellation aborts the batch; no partial deletion
is reported as success. Original Store records, reading copies and owner files
are never deleted or rewritten by this action.

Verification includes actual private writing/media intake, removal of an unused
file after leaving the editor, existing used media after browser restart, orphan
cleanup, stale-review refusal, active-owner exclusion, atomic failure/retry,
confirmation cancellation, reading-copy protection and EN/ZH narrow layouts. Private
files referenced only by legacy recovery remain protected until that recovery
itself is explicitly managed; this is not automatic retention of all recovery
originals or full three-layer acceptance.


Native media undo revealed an existing conversion defect: returning a media block
to a paragraph retained the old URL/name as invisible properties. The shared
editor conversion now removes known media properties absent from the destination
schema, while keeping authored appearance and unknown provider data. Original
archive references continue protecting in-session undo/redo media. The cleanup
collector still protects all actual references; it does not ignore invisible
fields to make files appear unused.


## Verification boundary

Final build 153 has 746 matching base inputs and 1,186 matching compiled outputs.
Every compiled output is byte-identical to build 152, used by the final browser
suite. Between those builds only a Host regression fixture changed: an already
saved lost-acknowledgment recovery must keep its original version, so an unchanged
peer session must remain usable. The revised test explicitly verifies both the
unchanged version/bytes and continued collaboration; a genuinely newly saved
recovery still requires outside-change review by the peer.

- All 126 affected domain cases pass in `recipient-file-cleanup-domain-06.log`.
  They include original native/source recovery, version bases, opaque module
  values, source and private-suggestion attachments, pending receipts, malformed
  data, legacy records, reading snapshots, size/origin bounds, block conversion,
  live native collaboration and the previous recovery-package behaviors.
- All 17 browser workflows pass together in `recipient-file-cleanup-browser-04.log`
  on build 152, whose product outputs match final build 153 exactly. Both cleanup
  journeys actually insert and undo private files, preserve a separate reading
  snapshot, release only unused references, cancel confirmation, open another
  real editing tab, reject stale review, fail the second queued deletion, prove
  rollback and retry, and clean binaries from a real quota-failed recovery import.
  They compare exact original/private file bytes and untouched text recovery,
  verify the owner file is unchanged, and close/restart Chrome offline to reopen
  the protected image and continued writing. No owner requests or page errors
  occur during private work.
- Final cleanup/recipient source and browser fixture types pass in
  `recipient-file-cleanup-types-04.log`; native Host/collaboration types pass in
  `recipient-file-cleanup-live-types-01.log`. All ten engineering checks pass in
  `continuous-presentation-gates-100.json`.
- The original desktop media upload, playback, PDF preview, copy/move, recovery
  and app-restart workflow passes on build 153 in desktop run 176. Its outer
  launcher also completes normally with exit 0 and restores preceding evidence.
- Six cleanup browser screenshots and two desktop screenshots were inspected,
  covering English/dark, Chinese/light narrow, failure confirmation, protected
  writing after restart and actual desktop multimedia. Previous 46 receipts and
  1,235 artifact files remain unchanged.

Failed runs are retained. Initial unit fixtures omitted a Markdown passage's
context and used an invalid empty native comment body. Initial types caught an
unlocalized Back label and an unbranded attachment fixture identifier. Browser
run 01 exposed the real media-undo reference defect and a fixture racing an
asynchronous refreshed selection. Build 150 failed a shared-schema property type;
browser run 02 was started before that build failure was collected and used stale
assets, so it is not accepted evidence for the fix. Browser run 03 completed the
cleanup operations but caught an unhandled rejection after a synchronous failure
in the second queued IndexedDB request. The existing request helper now captures
synchronous failures inside its Promise, keeping every batch request observed and
allowing the transaction to roll back without an uncaught browser error.
Domain run 05 and its retained diagnostic exposed the stale lost-acknowledgment
fixture expectation described above; final domain run 06 verifies both branches.

## Remaining work

Cleanup is explicit and scoped to original recipient private-file records. It
protects retained recovery originals rather than providing a policy to erase
those originals. Browser eviction remains outside the application's authority.
Wider interrupted/concurrent media and provider qualification, arbitrary source
folder publication, verified identities, deployment, other platforms, accessibility
and sustained-use acceptance remain open. This checkpoint does not complete A09,
any entire layer or the full forty-requirement editor goal.
