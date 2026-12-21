# Guarded attachment cleanup

Status: scoped Linux recoverable cleanup accepted. Permanent deletion, retention
and the full editor program remain open.

Complete the recoverable cleanup workflow required by spec 255 through the
existing editor, filesystem, storage and Remote owners. A read-only inventory is
not a deletion proof: editing, undo, imports and disconnected windows must remain
accounted for at the point of mutation.

## Behavior and ownership

- Review unused managed workspace assets from the existing attachment library.
  Ordinary linked files and the shared immutable attachment provider are not
  cleanup targets. Show the selected paths and bytes before acting.
- Briefly hold native and source editing in all connected editor windows while
  collecting references and performing the guarded operation. Preserve dirty
  drafts and undo; do not force manual-save files to disk. In-flight operations,
  pending imports, unavailable windows and incomplete scans prevent cleanup.
- Use the original Remote stream for hold/release and generation cancellation.
  Membership changes invalidate the operation. A failed or cancelled operation
  releases every held editor; no new transport, heartbeat or runtime is added.
- Recheck references, policy, identity, version and digest before capturing each
  selected file. Keep a reviewed snapshot and the captured inode in local
  attachment Trash. Outside writes must not overwrite either a competing file or
  the reviewed snapshot. Restore without replacing an occupied destination.
- Keep recoverable files visible after restart, with explicit restore and download
  actions. Moving to attachment Trash does not reclaim disk space. Permanent
  deletion and history/Trash retention remain separate, explicit decisions under
  the complete spec 255 requirements.

## Acceptance

Exercise dirty native/Markdown content, undo-only references, two independent
Clients, in-flight work, stale previews, cancellation, disconnection and original
module/Host lifetimes. Verify actual files, policy denial, occupied restoration,
corrupt records and writes through held file descriptors. Inspect dark and narrow
Chinese/light desktop presentation. Run domain, affected desktop, type and
original integration gates with isolated profiles and no model inference.

Record failed attempts and exact source/build boundaries. This increment cannot
claim complete retention, permanent deletion, synchronization, collaboration or
the full three-layer program merely because guarded custody passes.

## Implementation

The existing AttachmentPeers owner sends hold/release frames on its original
Remote stream. A guard requests every connected owner, includes closed recovery,
refuses incomplete responses and aborts on membership changes. It always releases
the matching holds. Request IDs and existing stream generations reject late or
stale receipts. No stored peer schema changes are required.

EditorService tracks original requests without changing their invocation timing.
It holds each native/source owner synchronously, refuses new editor instances in
that workspace and unwinds earlier holds if a later owner is busy. Original
CodeMirror transaction filtering and native block guards retain dirty content,
selection and undo without forcing manual files to save. Read-only document APIs
remain available and report that writing is paused. Native flush refuses closure
while an attachment operation holds the editor.

Guard admission listens for original request settlement and editor state changes
for up to four seconds before refusing a busy window. Cancellation unwinds holds
even during reentrant subscription notifications. Losing a stream generation
releases that generation's hold and continues the original stream consumer.
Refreshing unused-file review clears the old result and selection before waiting,
so stale empty-state announcements do not overlap the current operation.

The original DocumentRepository serializes inventory and custody with its other
workspace writes. Only managed assets under its registered library roots qualify.
Fresh references, file versions, exact hashes and policy are checked for the
whole selection before capture, then again for each file. Preview batches are
bounded to 100 files and 512 MiB, with remaining candidates reported explicitly.

Each operation retains a manifest, a verified independent reviewed copy and the
captured inode in `.rove/documents/attachment-trash`. Capture verifies identity,
size, timestamps and bytes. Failed captures attempt no-replace restoration while
retaining custody. Reviewed restoration publishes a separate verified copy;
captured restoration retains the original inode. Neither variant overwrites an
occupied destination. Original filesystem policy and path checks govern all
native file operations. Shared immutable provider objects are never removed.

The existing attachment dialog has contextual unused-file and Trash views. It
keeps explicit selection, file locations, byte totals, errors, downloads and
restoration in that dialog. EN/ZH resources cover the new controls and errors.
No permanent-delete or automatic-retention control is exposed by this increment.

## Earlier incomplete validation checkpoint

At this checkpoint implementation was not accepted. Build 05 includes the copy adjustments
but predates the client admission-wait and stream-generation cancellation changes.
The later source changes pass 17 focused admission/controller tests in
`.artifacts/guarded-attachment-cleanup-admission-02.log`; they still require a
fresh build and full affected desktop acceptance.

- `.artifacts/guarded-attachment-cleanup-tests-02.log` passes 410 editor tests
  before the latest admission changes and added test. It is not final-source
  acceptance.
- `.artifacts/guarded-attachment-cleanup-desktop-04.log` passes the single-window
  build-05 journey but fails the expanded two-window undo-only preview with a
  transient busy refusal. The admission changes have not yet been verified
  against that complete journey.
- `.artifacts/guarded-attachment-cleanup-regressions-01.log` finishes with 17
  passes and one failure on build 05, terminal exit 1. The failure is the narrow
  Chinese editor-module journey expecting a direct settings button after controls
  have moved into the compact action menu. That interaction still needs an
  updated fixture and a complete passing rerun; it is not waived.
- The standalone Host type-check configuration inherited emit/root-directory
  settings and failed. Correct it to use `noEmit` and an explicit common root
  before rerunning. Rebuild after that correction; do not infer artifact integrity
  from the failed type-check attempt.

These failures remain available. Final acceptance below supersedes this checkpoint;
the full editor program remains incomplete.

## Final Linux acceptance

`guarded-attachment-cleanup-build-06.log` is the final product build. It includes
the admission/cancellation changes and refreshed-preview correction. The repaired
Host type-check configuration uses `noEmit` and a common root. Its earlier failed
emitting run produced 104 JavaScript/declaration files beside TypeScript sources;
those exact files were identified by timestamps and paired sources, archived with
hashes under `.artifacts/guarded-attachment-cleanup-unintended-emit/`, and removed
from source resolution before build 06. They were not discarded. The final input
manifest confirms unchanged product sources and artifacts after acceptance.

- `guarded-attachment-cleanup-tests-03.log`: all 411 editor tests pass, terminal
  exit 0. Cases include real filesystem custody, stale whole-selection refusal,
  incomplete inventories, read-only policy, occupied restoration, immutable
  reviewed snapshots after restoration, late writes through held descriptors and
  actual Host termination after capture. Client cases cover dirty native/source
  holds, ordinary undo, waiting, partial rollback and reentrant cancellation.
- `guarded-attachment-cleanup-desktop-05.log`: all three final-build journeys pass,
  terminal exit 0. Single-window review, stale selection refusal, custody, exact
  Electron downloads of both copies, occupied restore, application restart,
  restored content and continued local autosave pass. Its screenshots and files
  are under `.artifacts/attachment-cleanup-desktop-AwTaBv/`.
- The complete two-Client journey in that same run passes manual dirty references,
  actual move/restore, undo-only protection, continued undo/redo, disconnected
  cleanup refusal, reconnect, original module stop/start, normal close/reopen and
  killed/restarted Host. Its artifacts are
  `.artifacts/guarded-attachment-windows-HK4BT2/`. Page errors and model requests
  are zero; it also rejects subscriber/stream/injection warnings.
- The third journey repairs the previous narrow-settings fixture by opening the
  compact action menu, entering settings, checking the persisted font value and
  returning to the unchanged draft. Its full module save/composition/undo/recovery
  journey passes; the earlier failure is retained.
- All 20 affected desktop cases have passing evidence across the 17 passing
  build-05 regression cases and the three final-build journeys above. This is not
  a claim that the entire regression suite was repeated on build 06. Build 05
  predates admission waiting, generation-cancellation handling and the refreshed
  cleanup preview; build 06 exercises those changes in the dedicated workflows.
- Original generated Gateway integration passes in
  `guarded-attachment-cleanup-remotes-01.log` on build 04. Host/Remote product
  source is unchanged since that run; it verifies both streams, hold/release,
  generated validation, actual custody/restoration and provider withdrawal.

Final renderer types (`renderer-types-final-04`), scenario types (`types-final-02`),
Host/Remote types (`remote-types-02`) and the original locale/API/Slot/Harness/shell
gates (`*-final-02`) all exit 0. Scenario and Host type runs precede only the final
preview-state reset; final renderer types include it. The final dark cleanup,
520-pixel Chinese/light Trash and closed-recovery screenshots were inspected, as
was the corrected narrow editor-module screenshot. This qualifies the recorded
controls, not general shell-layout or accessibility parity.

Earlier failures include the request-tracker microtask regression (explicitly
cancelled full suite, exit 143), a domain fixture missing revision/range, the
read API's overly broad hold guard, duplicate status locators, Electron download
event assumptions, missing-destination polling and the transient busy refusal.
Their logs and cancellation record are retained. Early two-window attempts
overwrote screenshots in the historical fixed
`.artifacts/document-durable-attachment-owners-desktop/` directory; historical
manifests/logs remain, but those original screenshots must not be claimed intact.
Current two-window attempts use unique directories. Build-05 module screenshots
were copied before the corrected rerun.

The validation, build-input and owned-process records are
`.artifacts/guarded-attachment-cleanup-validation.json`,
`.artifacts/guarded-attachment-cleanup-build-06-inputs.json` and
`.artifacts/guarded-attachment-cleanup-process-audit.json`. All six owned desktop
launchers are terminal, with no remaining processes matching their groups or
exact private configuration paths. No model inference or daily-profile mutation
was used.

## Remaining program

This workflow retains recoverable copies and does not reclaim disk space.
Permanent deletion, history/Trash retention, crashed-owner retirement and
cross-workspace libraries remain required. External applications are not fenced
by editor holds. Wider platforms, large libraries/media, sustained performance,
accessibility, interoperability, expanded APIs, publication, synchronization and
collaboration remain under the complete three-layer program.
