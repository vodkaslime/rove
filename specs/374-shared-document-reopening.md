# Continue shared writing after reopening

Status: scoped implementation and verification recorded. Continues A09 and spec 373 without reducing
the three layers, forty requirements or remaining acceptance scope.

The trusted desktop editor checks the original Host's active invitation state
when it opens or restores a native or Markdown document. If sharing is running
and a valid grant exists for this exact document, a clean owner buffer joins the
original live editing session before ordinary saving resumes. Reopening must not
require a second invitation, a browser token or a manual session join. Ordinary
documents and stopped/revoked/expired invitations keep ordinary local editing.

Original buffer, file-version, identity, attachment and recovery guards remain
authoritative. Automatic joining must never flush a dirty/recovered buffer, clear
a conflict, discard typing received while opening, or publish a private draft.
Failed joins remain visible and recoverable through original live/conflict
controls. Module stop disposes pending work and any late session. No new runtime,
save queue, recovery format or global document watcher is introduced.

Qualify real owner/browser typing after app restart, module re-enable and document
reopening for both formats, plus exact local files, independent undo, revoked and
stopped sharing, and retained dirty recovery. Preserve previous receipts and run
affected original collaboration/recovery and ordinary opening regressions.

## Implementation

The shipped Host advertises the optional sharing integration and answers a bounded
trusted-owner query using the running listener and original invitation ledger.
Native matching also checks the persisted document identity. The query returns
only a boolean; it does not disclose a bearer or create a grant. Browser recipients
remain document-only and do not use this owner integration.

Original native open/link/restore boundaries and source open/tab/restore boundaries
consult that state. The native buffer's existing operation hold and the source
controller's existing busy/save controls span both lookup and session joining.
Only clean, unchanged buffers can enter the original live session automatically.
Ordinary unshared/stopped documents resume their normal local saving. Late replies
cannot join a disposed module or publish input received during opening; original
Store records retain uncertain edits for review.

Native recovered writing keeps the original disk-comparison boundary while sharing
is active. Source restoration protects both the foreground draft and dirty
background tabs. Automatic joins reject dirty/conflicted/error states before an
observer read can change their recovery state. The original source observer now
returns its in-flight work to callers that need to await it.

A reviewed native merge that already equals the current disk content now adopts
that exact saved record without another write. This preserves its file version
and avoids invalidating other original live participants. Actual merged changes
still use the same local save/history/undo path. No alternative merge or saving
owner is added.

## Verification and remaining scope

Final build 130 matches 728 base inputs, a separate overlapping 3,691-entry
presentation/dependency/fixture inventory and 1,184 outputs. All 124 affected
domain/Host cases, comprehensive types and ten engineering gates pass. Desktop
run 164 passes nine workflows: native/Markdown invitations with actual owner and
guest typing after app restart, module restart and document reopening; four
ordinary/invited Client/Host crash-recovery journeys; independent document panes;
and two ordinary Markdown save/recovery regressions. Exact saved files and ten
final screenshots were inspected. Thirty-nine preceding receipts and spec 373's
98 retained evidence files remain unchanged; no owned test processes remain.
The retained record is `.artifacts/shared-reopening-progress.json`.

Earlier failures remain recorded. Domain verification exposed an automatic join
clearing a recovered native conflict before observation; clean-state guards now
run first. Desktop run 162 stopped at an ambiguous fixture selector. Run 163's
invited native crash scenario exposed the redundant merge write fixed above.
Run 164's inner runner records exit 0 and unchanged tests, but collected outer
command session 73265 exits 143 after completion. Its outer launcher is therefore
not reported as a normal exit; restored evidence and process cleanup were checked
independently.

Automatic participation applies at open/restore boundaries while a valid grant
and the original listener are active. It does not watch unrelated already-open
buffers for later grants. Dirty recovery still requires reviewed merging or a
separate copy. Failed/stale joins remain visible and can require explicit retry.
Offline cold recipient loading and attachment binaries, verified personal
identities, broader networks/platforms, sustained concurrency, interrupted media
and full quality acceptance remain unfinished. All three layers and forty
requirements remain active; this checkpoint does not complete A09 or the program.
