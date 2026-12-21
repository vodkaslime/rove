# Durable editor attachment owners

Status: scoped Linux durable ownership and close handoff accepted. Retention,
cleanup and the complete three-layer program remain open.

Persist the latest acknowledged cross-window attachment references through the
original Harness `storageDomain` and its configured backend. Do not introduce a
database, transport, heartbeat, attachment store or deletion API. Reopening a Host
must restore previously open owners as disconnected and incomplete, never assume
that their missing Clients released drafts or undo-held resources.

Use an authoritative single-layout domain with validated, bounded records. A
registration or new snapshot is acknowledged only after the original storage
write succeeds. Serialization, schema/version or write failures cannot become an
empty ownership set. Keep known references and expose incomplete review results;
a later successful request can retry without restarting a healthy stream.

## Closing and recovery

The native shutdown adapter already awaits `rove/client-flush` while Remote is
available. After those guards accept closure, `rove/client-closing` lets domain
owners finish their handoff before the original kernel disposes its providers.
Editor disposal is idempotent, blocks new instances, stops document operations
and persists recovery through the existing owners. The final attachment snapshot
therefore contains surviving recovery, not discarded live undo state. A failed
handoff retains the open durable record as incomplete; it does not invent a clean
close or prevent the existing native teardown from completing.

An empty complete close retires that window. A close with recovery references
retains them as a closed owner, displayed separately from responding/disconnected
windows. A profile-scoped UUID follows the existing localStorage draft boundary.
Only a complete scan from that same profile/workspace can replace its cleanly
closed records. An unavailable identity store cannot claim another profile's
recovery. Crashed owners remain incomplete until their exact window reconnects;
this increment does not infer crash retirement from a newly opened profile.

The recovery identity follows the original browser storage partition, not an
account or machine identity. The reopen journey uses the same desktop profile
and forwarded Host origin. A different connection origin cannot claim the earlier
partition's drafts or reconcile its closed records merely by using the same
workspace directory.

Keep existing limits: 128 retained owners, 16 concurrent reviews, 10,000 references
and 1,000 errors per owner, 4 Mi UTF-16 units per reference snapshot and 16 Mi
across snapshots. Persisting closed owners is not content synchronization. Files,
draft text and attachments retain their original owners.

## Acceptance

Verify durable registration and response ordering, restart, stale generations,
empty close, retained recovery, profile/workspace isolation, incomplete final
scans, corruption refusal, actual atomic-write failure and successful retry.
Exercise two independent desktop Clients, real disconnection, module stop/start,
normal close, same-profile reopen, a killed Host and exact unchanged files.
Check dark and 520px Chinese/light presentation and ensure no model requests.
Run editor regressions, original Gateway integration, types and original gates
using private profiles. Preserve failed attempts and inspect actual screenshots.

This is necessary ownership work for spec 255. It does not complete mutation
fencing, recoverable cleanup, retention decisions, external-consumer coverage,
browser-tab cloning or all three editor layers.

## Validation and reproduced failures

The first domain attempt used a hyphenated storage-domain name, which the original
storage package rejects. The corrected underscore name passes the focused domain
and real storage-backend tests. Actual atomic replacement failure retains both
the last in-memory value and the original bytes; corrupt authoritative data is
rejected unchanged and can be reopened after its original file is restored.

The complete two-Client Linux journey passes builds 02 and 03, including normal
close, same-profile draft recovery, original module stop/start, forced Host
termination and restart. Exact document and attachment bytes remain unchanged;
there are no page errors or model requests. Development CSP and original carrier
cancellation warnings are retained. Build-02 screenshots are preserved separately.

The first full editor run passes 398 of 399 tests and exposes a real lifecycle
regression: deferred service disposal left block providers registered for one
microtask. The corrected service publishes its one drain promise before
synchronously withdrawing extensions. Reentrant disposal returns that same promise
and creating a new editor is refused immediately. All 31 focused module/extension/
editing-reference tests and all 399 final-source editor tests pass.

The native close-refusal journey now edits again after both refused window close
and refused application quit, then restores storage, saves the latest content and
reopens it. Merely retaining the old rendered text does not prove that a rejected
close left the editor usable.

Evidence includes `durable-attachment-owners-domain-01.log` (retained failure),
`durable-attachment-owners-domain-03.log`,
`durable-attachment-owners-storage-01.log`,
`durable-attachment-owners-desktop-01.log`,
`durable-attachment-owners-desktop-02.log`,
`durable-attachment-owners-tests-final.log` (retained lifecycle failure), and
`durable-attachment-owners-disposal-01.log`.

The final product build 04 passes all 19 affected Linux desktop journeys in one
private desktop run: durable two-Client ownership, nine native save/close/crash
workflows, three attachment-library/repair workflows, editing-session ownership,
built-in editor settings, module composition, independent block providers,
independent writing extensions and Markdown resources. The earlier build-03 run
also passes its 16 cases; it predates the synchronous withdrawal correction.
The strengthened refusal case verifies continued typing after both refused native
close and refused application quit, actual latest file contents and reopening.

Final renderer/scenario types and the original generated Gateway integration pass.
The product build includes Host/Electron compilation. Original locale, API, Slot,
Harness and shell checks and all three Slot tests pass. Dark recovery/reopened
screenshots, 520px Chinese/light attachment review and narrow failed-save recovery
were inspected. This is scoped panel/workflow evidence, not complete shell,
accessibility, input-method or cross-platform acceptance. Build warnings and
original development/lifecycle diagnostics remain recorded.

The validation manifest and owned-process audit are
`.artifacts/durable-attachment-owners-validation.json` and
`.artifacts/durable-attachment-owners-process-audit.json`. All final desktop
acceptance uses build 04. No model inference, daily profile changes, shared-provider
deletion or frozen-release mutation occurred. Crashed-owner retirement, safe
mutation fencing and the remainder of spec 255 still require implementation.
