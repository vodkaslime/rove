# One browser owner for an invitation's recovery records

Status: scoped implementation and verification complete. The original three-layer,
forty-requirement program remains active and incomplete. This increment continues
A09 without reducing its remaining acceptance scope.

The original recipient uses a grant-scoped identity for its native and source
Store records. Two tabs in the same browser can currently construct independent
editors for that same identity, and disconnected input in one overwrites the
other's private recovery. The build-132 reproduction is retained in
`.artifacts/recipient-ownership-before.json`: the first tab's private text is
present initially and absent after the second tab types; the owner file remains
unchanged. This is a recovery data-loss defect, not an invitation authorization
failure.

Acquire the browser's standard exclusive Web Lock for that exact identity before
constructing any original editor/store. A second tab gets a clear explanation
and can still preview/download the original local copy. Different grants and
independent browser profiles remain independent. Release ownership only after
original editor saving/recovery and transport disposal have finished. Cancellation
or failed construction must release it. Browser termination releases the lock
through the browser lifecycle, with no persisted lease or custom lock service.

Provide Close document so a user can return to invitation intake and continue
in another tab without closing the browser. An undurable draft or attachment
operation prevents that close; downloads and the current editor stay available.
An address/browser without Web Locks must explain the secure-context requirement
before constructing an editor. A second build-132 reproduction,
`.artifacts/recipient-insecure-before.json`, confirms that an actual insecure
origin already fails with `crypto.randomUUID is not a function`. Keep original
local-copy downloads available; do not present a broken or unsafe editor as
working LAN support. Full secure LAN delivery remains required.

Verify native and Markdown same-profile contention, private recovery after owner
closure, original reviewed reconnect, concurrent distinct invitations/profiles,
failed storage during close, cancelled admission and unsupported HTTP behavior.
Exercise the original sharing/media/offline journeys and desktop continuation.
Inspect actual EN/ZH and narrow screenshots. Preserve all preceding evidence.

## Implementation

The single-document composition now opens asynchronously. It uses the original
transport's grant-scoped recovery identity to acquire an exclusive Web Lock
before constructing EditorService or either recovery store. Admission uses
`ifAvailable`; a denied or cancelled attempt never creates a waiting editor.
Different invitations and browser storage partitions use separate ownership.
Failed construction releases the lock and disposes the original carrier.

The recipient keeps the lock until original service disposal and transport
draining finish. The browser releases it when its document dies. There is no
stored owner record, expiry timer, heartbeat or alternative persistence owner.
Original grant roles, live sessions, snapshots and reviewed merging are unchanged.

Close document freezes the writing surface, flushes original owners, and refuses
to leave while a draft or attachment is not durable. The existing view and
downloads remain available after refusal. A successful close disposes the editor
before returning to invitation intake and releasing ownership. The view uses
retained document kind/role metadata so disposal cannot make it dereference a
closed carrier while React is unmounting it.

The intake retains a fragment-provided invitation only in its existing masked
input state until opening succeeds. A refused tab can retry with the original
Open action after the other document closes. The fragment is still removed
immediately, and the token is never persisted in browser recovery or page caches.
Unsupported origins/browsers get a translated secure-context/Web-Locks message
while original local-copy inspection and downloads stay available.

The recipient wrapper owns one recovery warning. Ordinary workspace panes keep
their existing warning; embedded recipient panes no longer repeat it. A refused
close leaves the download and review controls usable, and a subsequently durable
draft clears the obsolete close error. Native body, properties and comments are
all inert while closing, preventing new input during the final flush.

## Verification

The immutable checkpoint is `.artifacts/recipient-ownership-progress.json`,
produced by `.artifacts/verify-recipient-ownership.py`. Final build 137 matches
734 base inputs, a separate overlapping 3,702-entry dependency/fixture inventory
and 1,185 compiled outputs. These input counts are not additive. All 41 preceding
receipts and spec 375's 114 retained evidence files remain unchanged.

- Twenty-one affected ownership, offline, recovery, sharing and Host cases pass;
  the comprehensive recipient type check and ten engineering gates pass.
- Browser run 04 passes all seven workflows. Both native and Markdown verify
  duplicate-tab refusal, distinct grants and profiles, offline private input,
  failed-storage close refusal, retained ownership, explicit close, tab closure,
  original reviewed merging and exact saved/recovered content. Failed editor
  construction leaves the malformed recovery record intact and releases the
  lock. Simultaneous tabs admit exactly one editor. A real insecure HTTP origin
  shows the requirement without constructing an unprotected editor.
- The original recipient and offline workflows also pass on the final build:
  original editing/media/recovery remains usable; both browser-restart offline
  journeys download exact local copies with the listener stopped. Every one of
  the 233 cached public assets per format matches its compiled bytes.
- Desktop run 167 passes four workflows: both invitation/reopening journeys and
  both ordinary Markdown save/recovery journeys. The outer launcher exits zero,
  and no test input changes during execution.
- Seven final ownership screenshots were inspected. They show readable narrow
  Chinese intake, retained native/Markdown text and download/close controls, one
  recovery warning after failed close, clean continuation and the unsupported
  origin explanation. No owned test process remains.

Earlier failures remain retained. Domain run 01 accidentally selected Node's real
Web Locks by passing `undefined` in the unsupported fixture; explicit `null` now
tests the absent API. The first type run exposed a nested Promise and a required
callback generic; both were fixed without suppression. Browser runs 01 and 02
exposed incorrect fixture assumptions about separate native blocks, matching a
particular recovery key and creating another page in an implicit context.
The original recipient test also counted other pages' polling as recovery-page
traffic. Its corrected per-page accounting still verifies all requests' access
headers and separately requires zero HTTP(S) requests from the offline recovery
page. Browser run 03 passed behavior but its screenshots exposed duplicate
warnings; builds 136–137 resolve that presentation defect and freeze all native
inputs while closing. All earlier logs, builds and screenshots remain retained.

## Remaining limits

Browser editing requires a secure context and Web Locks. The retained build-132
HTTP reproduction establishes that ordinary insecure LAN editing already failed
on `crypto.randomUUID`; previous loopback browser tests did not qualify it. This
increment provides a clear requirement and original recovery downloads, not a
complete HTTPS/LAN deployment.

Ownership is scoped to the origin and browser storage partition. Separate grants
and profiles continue through original Host collaboration. Offline attachment
binaries, cold offline editing/import, verified personal identities, broader
deployment/platforms, sustained concurrency and complete accessibility/performance
acceptance remain unfinished. No local model or real inference was used.
