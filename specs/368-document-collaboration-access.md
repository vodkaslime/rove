# Document-scoped collaboration access

Status: implementation in progress. Continues A09; the complete three-layer
program remains active. The preceding goal turn made verified implementation
progress in retained-history recovery.

## Required outcome

An owner can invite a person to a single native or Markdown document, choose
read-only or editing access, review who has access, change that access and revoke
it. A recipient can open the shared document without receiving the workspace
login credential or access to terminals, settings, unrelated files or module
execution. Native and Markdown use their original collaborative editors, durable
saving, independent undo and retained drafts.

Authenticated personal identities remain part of complete A09 delivery. A named
bearer invitation proves possession of that grant; its owner-selected name is not
verification of an email address or a person's real-world identity. Neither
self-selected following nor a trusted full-workspace login supplies document
authorization.

## Ownership and admission

Original Harness Credentials stores one bounded opaque grant record per workspace.
Its serialized record modification owns durable permission changes. Only hashes
of random invitation secrets are retained; creation returns a secret once to the
owner, and public listings never contain it. Version-bound updates prevent one
management surface from silently overwriting another's decision.

The repository's original workspace queue orders permission changes with document
operations. The original CodeMirror and ProseMirror authorities accept a scoped
admission guard. It runs before reading, before starting publication and before
returning content. Denied membership is removed from the original room; unchanged
trusted workspace clients retain their existing behavior. A write already admitted
to the original filesystem can finish while access is being withdrawn; subsequent
requests must be refused, and an unconfirmed local draft must remain recoverable.
No new scheduler, transformation engine, document store or save journal is added.

Grants name exact relative paths. Native grants also bind the native document ID,
so recreating that path with another document does not inherit access. Markdown
grants cover the content at the named file location; moves require a new invitation.
Configured library roots, regular-file/symlink checks and original filesystem
write policy still apply. Guest-provided names cannot replace the grant's display
name in shared presence.

## Delivery sequence

1. Durable grants and enforcement inside both original authorities, including
   stale management, expiry, revocation, concurrent writing and lifecycle tests.
2. A document-only transport through the original WebServer/connection facilities,
   with bounded requests and no workspace API exposure. Resource access must
   cover only authorized attachments; arbitrary authored paths cannot grant access.
3. Owner invitation management and recipient opening through shared editor
   components, clear EN/ZH states, preserved private drafts and explicit reconnect.
4. Personal identity binding and invitation/access flows, plus independent
   networked-client acceptance, denied-resource probes, actual files, restart,
   media, undo and existing terminal/module regressions.

Do not expose an invitation button that has no working recipient path, present
Host-only checks as completed sharing, or substitute a static reading copy for
editable collaboration. The first implementation stages do not complete A09.

## Implemented boundary

The original module now owns invitation CRUD through its existing Host RPC.
The grant ledger, optimistic management, native identity binding, configured
roots, filesystem policy, guarded collaboration scopes and grant-bound presence
names are implemented. Existing workspace participants retain their prior route.

`document-collaboration-server.ts` implements an **unmounted** document-only
carrier over an isolated original Harness WebServer. It carries the original
CodeMirror/ProseMirror join, exchange and leave protocols. Bearers travel only
in the Authorization header; session handles are bound to the bearer. It exposes
neither workspace API routes nor arbitrary file/attachment paths. Browser origins
must match the HTTP listener; no cookie authentication or CORS grant is provided.

The carrier bounds active requests at 32, retained sessions at 64, sessions for
one invitation at four, idle lifetime at two minutes, intake at 15 seconds and
JSON bodies at the original exchange allowance plus bounded envelope overhead.
Original scope disposal releases room membership. Rejected initial admission,
explicit close, idle expiry, access withdrawal and server disposal release scopes.
The current qualification exercises the four-session bound; wider saturation and
scale qualification still belong to recipient delivery.

A filesystem save already admitted can finish during credential withdrawal or
server disposal. Native and Markdown network tests verify exactly one retained
write, no successful acknowledgment and denial of later requests. Existing
private draft/reconnect workflows remain unchanged. A recipient interface must
retain unacknowledged input and use explicit recovery; these tests are not that UI.

There is **no shipped guest listener, invitation button or recipient application**
yet. Attachment authorization/upload/download and recipient editor integration
remain the next implementation work. A shared document's authored resource path
must never authorize unrelated file access. HTTP qualification is loopback-only;
Internet hosting, TLS/proxy origin policy and personal identities remain open.

## Qualification checkpoint — 2026-12-16

Receipt: `.artifacts/document-access-progress.json`.

| Evidence | Result and boundary |
| --- | --- |
| Original authorities and access tests | 97 passed in `document-access-domain-02.log`; nine new access cases plus existing collaboration/suggestion regressions. |
| Original shipped Host tests | 31 passed in `document-access-host-01.log`; includes owner invitation CRUD and original native/Markdown collaboration/suggestion routes. No model inference. |
| Actual HTTP and original WebServer | 10 passed in `document-access-network-05.log`; separate sessions, real local files/history, role changes, revocation, path/API isolation, origin refusal, expiry/close, malformed/oversized intake, aborts and admitted-write draining for both formats. |
| Existing desktop regressions | Six distinct Linux workflows passed: Markdown collaboration, native/Markdown Client/Host crash recovery and retained-history recovery on build 115/run 152; native collaboration on build 116/run 153. These are workspace clients, not guest recipients. |
| Engineering checks | Ten gates 78 passed on build 115; final comprehensive test types passed in `document-access-network-types-05.log`; final build 117 succeeded. |
| Exact final build | All 707 captured inputs and 940 outputs match. Existing build-116 runtime outputs are byte-identical; only incremental type-build metadata changed and two unmounted carrier compilation files were added. |
| Independent evidence checks | Actual recovered/downloaded source bytes, native metadata/identity/self-links, Markdown BOM/CRLF/relocations, retained original media and four collaboration/recovery result records checked. Six final screenshots inspected. |
| Preservation and cleanup | All 33 previous progress records and the preceding retained-recovery receipt's referenced files remain unchanged. No owned desktop processes remain. |

Qualification failures are retained. Run 152 reloaded a Client immediately after
clicking Leave, before its asynchronous RPC had completed; the interrupted
membership remained briefly visible. The fixture now waits for acknowledged
leave before reloading, and the complete native run 153 passed. The other five
run-152 workflows passed. Network run 01 had four fixture path errors (the native
case passed); run 02 passed all five then-existing cases. Run 03 used an already
resolved filesystem target incorrectly in the new delayed-write helper, stalled
and was explicitly stopped. The helper was corrected, a test timeout added,
and all nine run-04 and ten final run-05 cases passed. Prior failures are not
rewritten as successes.

This checkpoint does not complete A09 or any program layer. Continue with
authorized resources, owner and recipient flows, retained guest drafts, verified
personal identities and independent recipient acceptance. The original forty
requirements and remaining writing/interoperability/platform/sync/publication
acceptance are unchanged.
