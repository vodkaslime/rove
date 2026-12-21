# Document collaboration client transport

Status: scoped transport implementation verified; recipient UI delivery remains
open. Continues A09 and spec 369; all three layers and forty requirements remain
active.

The recipient must use the existing native/Markdown editors, collaboration
sessions, save acknowledgments, resource leases and private recovery. This
increment connects those owners to the document-only carrier. It does not build
a second editor or expose the workspace RPC to an invited browser.

Keep the invitation bearer in memory. Send it only in an Authorization header to
the exact selected origin; omit cookies, referrers and redirects. Open one scoped
session, bound request/response sizes and lifetime, and close or cancel all work
on disposal. Reserve connection capacity for collaboration while media loads.
Do not automatically rejoin or retry mutations: the original live sessions retain
immutable unacknowledged updates and determine their explicit retry behavior.

Map original attachment range requests to the owner's current authorized resource
IDs. Never send an authored path to a file endpoint. Upload actual File bytes and
return the verified asset receipt for original insertion, without trusting a
claimed attachment-store ID. An invitation-specific recovery identity contains
no secret and does not share drafts with another invitation.

Qualify original live sessions over real HTTP with concurrent edits, undo, lost
replies, retry and revoked access. Qualify original Blob leases, exact uploaded
bytes, bounded intake, disposal, scoped routing and credential hygiene. Browser
rendering, invitation management UI, persistent recipient draft recovery and
complete independent editing acceptance remain subsequent delivery work. Keep
the carrier unmounted until that path is usable.

## Implemented boundary

`DocumentCollaborationTransport` provides typed native/Markdown join, exchange and
leave methods, reviewed resource discovery, original range-request adaptation and
actual File uploads. It has no workspace RPC, whole-document save, change queue,
merge engine, credential store or automatic rejoin. The original LiveBlockSession,
LiveTextSession and DocumentBuffer own pending edits, metadata receipts, undo and
saved acknowledgments. Original DocumentResources owns Blob leases.

The bearer uses private in-memory state. Requests omit cookies/referrers, reject
redirects and use the exact configured HTTP(S) origin. The current server remains
an HTTP local/LAN carrier; HTTPS deployment is not established by accepting an
HTTPS client origin. JSON input, streamed response bytes, connection count,
queued requests and request lifetime are bounded. Up to three media requests may
run, reserving the fourth slot for collaboration. Close cancels queued and active
client work and makes a bounded best-effort close request; original idle expiry
handles a lost close. A server accepts authenticated close even at its four-active
request bound. It removes admission immediately and lets original scope disposal
drain already accepted filesystem operations before returning.

Resource adapters convert only allowed original asset/file range methods into
current permitted IDs; authored paths never reach an HTTP file endpoint. Upload
receipts contain the verified original asset and grant resource, ready for the
original attachment insertion owner. The future recipient UI still needs to
connect those receipts to its original pending-attachment recovery. Recovery
identity is partitioned by origin and invitation ID without storing the bearer;
this is a namespace, not yet a persistent recipient recovery experience.

The adapter is not wired into a shipped recipient page. The desktop module still
exposes no invitation button or guest listener. Private drafts after browser
restart, recipient upload controls, complete media playback, access-management
UI, personal identity and end-to-end sharing remain open.

## Qualification checkpoint

Final build 120 retains 712 matching build inputs, one separately captured browser
fixture and 944 outputs. Its outputs exactly match build 119; the corrected close
test has the later input boundary. All 45 domain/HTTP cases, 32 original Host
regressions and ten engineering gates pass. The domain cases include eight client
transport workflows and the additional saturated-session close regression.

The independent Chrome workflow uses two separate browser contexts and the actual
original carrier. It uploads a 700,000-byte File, checks its exact local SHA256
and downloaded bytes, uploads and decodes an 8×8 PNG with exact RGBA pixels, and
refuses further reads after revocation. Ten actual requests omit cookies and
referrers; browser storage remains empty. This qualifies browser networking and
resource decoding, not recipient UI or durable recipient drafts.

Desktop run 155 strengthens the original local-media workflow: after opening the
PDF pane, and again after switching language/theme and resizing, both audio and
video must reach readiness, advance playback time and pause; video must decode
expected pixel colors. Both saved checkpoints show readyState 4 and nonzero
playback. The two inspected screenshots show settled audio/video controls and
actual video frames. Earlier creation, PDF, exact attachment copies/moves,
missing-file recovery and app restart checks also pass. This resolves the narrow
post-transition qualification gap noted in spec 369 without establishing wider
codec/platform or recipient-browser playback acceptance. No media product fix
was needed to pass the strengthened assertions.

Initial failures remain recorded. Domain run 01 passed three of seven cases: its
fixture used an unavailable/private read method and the wrong managed-resource
identifier; types also caught an incorrect resourceUrl argument. Run 02 passed
all seven corrected cases. Expanded run 03 passed 44 of 45: the new close test
incorrectly awaited original queue disposal while deliberately holding that
queue's I/O. The corrected assertion verifies immediate admission removal, then
releases the I/O and verifies original draining. That targeted case passes, and
all 45 pass in final run 04. The first browser run predates the final response
bounds; browser run 02 qualifies the frozen final source.

`.artifacts/collaboration-client-progress.json` retains logs, source/output
manifests, browser byte/pixel results, playback checkpoints, two inspected
screenshots and zero remaining owned desktop processes. Thirty-five preceding
receipts and the preceding receipt's referenced evidence remain unchanged. No
complete program layer, overall parity or full A09 acceptance is claimed.
