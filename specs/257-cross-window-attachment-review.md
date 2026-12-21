# Cross-window attachment review

Status: scoped Linux cross-window reference review accepted. Retention, cleanup
and the complete three-layer editor program remain open.

The subsequent [durable-owner increment](258-durable-editor-attachment-owners.md)
adds original-storage persistence and clean-close recovery handoff. The evidence
and restart/retirement limits below describe this earlier increment's own scope.

Storage review must include the editing owners in other Clients connected to the
same Host and workspace. Reuse the original generated Typert Remote service and
Remote Stream carrier, cancellation and reconnect supervision. Do not add a
transport, heartbeat, runtime or attachment deletion path.

Each page registers one workspace stream while its EditorService owns that
workspace. Host-issued generation tickets prevent late responses from a replaced
connection from satisfying a new review. A review requests fresh references from
every registered live page, including all its editor instances, undo holds and
inactive persisted recovery. Scanning happens on demand, not on every keystroke.

Keep the latest known references after disconnect, timeout or invalid replies and
report incomplete coverage. Bound requests and retained records explicitly;
exhaustion must fail visibly, never silently evict ownership. Membership changes
during review also make the result incomplete. Never navigate a remote draft as
though it were a local saved document.

This increment is a read-only observation. It cannot establish a mutation fence,
outside-application ownership or durable disconnected ownership across Host
restart. Safe cleanup still requires spec 255's complete coverage, final rescan,
retention and recoverable custody. Do not expose deletion based on these snapshots.

Acceptance requires generation/stale-response, cancellation, timeout, workspace
isolation and unchanged-history tests; original generated Remote integration; real
two-Client editing/review, disconnect/reconnect and module/app lifetime checks;
translated compact presentation; affected editor regressions and original gates.
Use private profiles without model inference or daily configuration changes.

## Ownership and limits

One page keeps one stream per workspace for its EditorService lifetime, including
after its last editor module stops so inactive recovery remains observable.
Replies carry Host-issued tickets and request IDs. Concurrent callers share a
pending snapshot; cancelling one caller does not cancel another caller's review.
A five-second deadline produces an incomplete result. A successful later snapshot
can replace earlier holds; an incomplete snapshot retains the prior references.

The Host retains at most 128 page/workspace owners, 16 simultaneous reviews,
10,000 references and 1,000 errors per snapshot, 4 Mi UTF-16 code units per
snapshot and 16 Mi across retained snapshots. Bound failures remain visible and
do not evict old ownership. Disconnected records remain until that page reconnects
or the Host stops. Durable custody and clean-close retirement remain necessary
before final cleanup can be accepted.

## Client assembly and window identity

The Client mounts the original generated `TYPERT_REMOTE` contribution and injects
both `remote` and `remote.roveEditorAttachments`. Injecting the namespace alone
does not grant access to Cordis's `remote` service; the desktop scenario asserts
that no subscriber/access failures are hidden behind a rendered interface.

Native remote disconnect/reconnect reloads the renderer. A window-scoped UUID in
session storage survives those reloads, so a new generated stream replaces the
same window's old generation instead of inventing an extra disconnected owner.
If session storage is unavailable, a fresh owner leaves the old references
retained and the review incomplete. This is window identity only: it does not
persist attachment snapshots across Host restart or establish clean-close
retirement. Cloned/restored browser tabs and other platforms remain unqualified.

## Acceptance evidence

Final product build 10 passes all 391 editor tests and the original generated
Gateway integration. The complete Linux desktop journey passes two independently
profiled Clients connected to one separate Host, actual carrier loss/reconnect,
peer drafts, detached Undo/Redo inspection, module disable/re-enable, inactive
peer recovery and application close. Review neither saves manual drafts nor
changes their undo history. Assertions read the exact original document and
attachment bytes. The final journey records no page errors, editor subscriber
failures or model requests. Original lifecycle cancellation diagnostics and the
development Electron CSP warning remain recorded, not presented as zero console
warnings.

All seven affected build-10 desktop regressions pass: three attachment-library/
repair journeys, editing ownership, built-in preferences, editor composition and
Markdown resources. Final dark peer-draft/disconnected/reconnected screenshots and
the actual 520px Chinese/light window were inspected. The latter exposes the
retained peer draft through ordinary panel scrolling and checks window containment.

| Evidence under `.artifacts/` | Verified scope |
| --- | --- |
| `cross-window-attachments-build-10.log` | Final product build, original aggregate Host types and generated faces; existing bundle-size warnings remain |
| `cross-window-attachments-editor-tests-04.log` | 391 editor tests on final product source |
| `cross-window-attachments-domain-04.log` | 11 focused generation, cancellation, retention, bound and window-identity cases |
| `cross-window-attachments-remotes-02.log` | Generated original Gateway stream/unary codecs, cancellation and Host module withdrawal |
| `cross-window-attachments-desktop-11.log` | Complete final two-Client and module-lifetime journey |
| `cross-window-attachments-regressions-01.log` | All seven affected Linux desktop journeys on build 10 |
| `cross-window-attachments-renderer-types-07.log`, `cross-window-attachments-scenario-types-07.log` | Final renderer and expanded scenario types |
| `cross-window-attachments-i18n-03.log`, `cross-window-attachments-{api,slots,harness,shell,slot-tests}-02.log` | 2,374 EN/ZH messages and original integration gates |

The initial Host-only integration did not exercise Client assembly. Desktop
failures exposed the missing generated Remote mount, then the undeclared parent
`remote` dependency; builds 07 and 09 respectively correct them. Desktop run 07
exposed a new identity after native reload; build 10 retains window identity.
Runs 01/02 also exposed outdated connection navigation and a duplicate shared
module-enable race. Runs 06/08 corrected fixture assumptions about rendered
CodeMirror newlines and coalesced rapid `fill()` history; the final journey uses
actual keyboard deletion and proves exact Undo/Redo text. Run 10 used an obsolete
direct Disable button; run 11 uses the current module action menu. All failed
logs and captured failure directories remain available. Run 09 already passed
the complete pre-module-lifetime journey on the same build 10.

The runtime fixture now gives each temporary root its own `dataHome`, preventing
original credentials from falling back to the daily profile. An interrupted
earlier test left one lock from a confirmed-dead owned PID; only that lock was
removed, as recorded in `cross-window-attachments-lock-recovery.json`. Credential
contents were not read or edited. No local model was started.

Source/evidence hashes and terminal private-desktop process checks are recorded
in `cross-window-attachments-validation.json` and
`cross-window-attachments-process-audit.json`. This increment does not qualify
durable disconnected ownership, clean-close retirement, mutation fencing,
retention/deletion, browser-tab cloning or a packaged/cross-platform release.
