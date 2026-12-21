# Crashed editor window recovery

Status: scoped Linux same-profile recovery accepted on 2026-12-14. The complete
three-layer editor program remains open.

Reopening the same browser recovery partition should reconcile a window that has
actually terminated, without mistaking a network interruption for a crash. Use
original Remote services, profile recovery storage and browser Web Locks; add no
heartbeat, transport, expiry service or replacement runtime.

Each participating Client holds an exclusive browser lock for its attachment
window identity through the existing Client lifetime, including live Remote
provider withdrawal and editor-module disable. Native connection recovery reloads
the whole page: browser locks release, while the original session identity and
Host references remain. Reconnection reacquires ownership and reports a complete
recovery scan. The lock belongs to the existing editor service's
root lifetime, not its replaceable Remote dependency scope; release waits for
editor disposal and browser acknowledgement. A cloned session-storage identity receives a new ID
when another live page holds the original lock. Unsupported or denied lock access
keeps the existing conservative ownership behavior.

The Host offers only disconnected, lock-participating owners from the same
workspace and recovery partition. The reopening Client acquires their locks
without waiting or stealing, inspects its current editors and original persisted
recovery, and submits the selected generations while retaining those locks.
The Host rechecks live ownership, generation, profile, completeness and storage
bounds, then persists the replacement snapshot and retirement together. Failed
reads, cancellation before commit, reconnection or storage writes retain the previous records.
An admitted atomic storage commit may finish after caller cancellation.
An active cleanup guard cannot be bypassed. Old records without lock provenance
are never automatically retired.

Acceptance must demonstrate a real killed Client and reopened profile, retained
manual drafts and actual asset bytes, successful guarded cleanup afterward,
ordinary disconnected-window refusal, live lock ownership, module disable, changed generations,
different profiles/workspaces, incomplete/corrupt scans, storage failure and
browser lock unavailability. Use original generated Gateway codecs, domain tests,
private Linux desktops, EN/ZH and affected regressions. Record exact build/source
boundaries, failed attempts and process cleanup. No model inference is needed.

This does not implement permanent deletion or retention policies, discard recovery
from an unavailable profile, or qualify browser engines/platforms not exercised.

## Operation completion and admission

The first desktop attempt exposed a pre-existing cleanup-admission defect before
the new crash steps. The original request-settlement notification runs before the
editor's asynchronous final cleanup. Source and native observations therefore
notified while still busy, then silently became idle, leaving an attachment hold
waiting until its deadline. Two deterministic owner-level reproductions both
failed before the fix. Observations now notify through the existing snapshot
owners after clearing their work; the same correction covers native document
operations, file moves, import retries and attachment repair completion. No timer,
automatic retry, replacement state store or longer admission deadline is added.

## Validation record

- Builds 01–06 finish successfully. Build 06 includes the final observation
  notification correction and denied-lock identity behavior. Product inputs are
  recorded in `.artifacts/crashed-editor-window-build-06-inputs.json`.
- Domain attempt 01 reports 25/29: helper release timing, a fixture accidentally
  invoking Node's browser-lock default and the storage declaration were corrected.
  Attempts 02 and 03 pass 29/29. The pre-fix observation reproduction separately
  reports 11/13, with both added admission cases failing. Domain attempt 04 passes
  all 42 peer, storage, identity, ownership and editing-reference cases.
- Desktop attempt 01 reports 1/2 on build 05: the two-window undo-only preview
  exposes the missing idle notification. Attempt 02 reports 1/2 on build 06: the
  complete single-window cleanup passes, while a new test incorrectly expects a
  browser lock to survive the original native connection-recovery page reload.
  The corrected test verifies retained session identity, no lock on the recovery
  page, retained Host references and reacquired ownership after reconnect.
- Desktop attempt 03 reaches successful genuine Client termination/reopen,
  recovered manual content and durable old-owner retirement. It then fails because
  the new cleanup assertion matches both the cleanup and library-loading status
  elements. The assertion is scoped to the existing cleanup region. Neither
  correction changes the product source or increases a timeout.
- The first full-suite invocation uses default Node test concurrency alongside
  desktop acceptance and creates memory pressure. Its exact owned process group
  is explicitly cancelled (exit 143); it is not passing evidence. The second
  invocation uses `--test-concurrency=2`. The cancellation record and original log
  remain under `.artifacts/crashed-editor-window-tests-01*`.
- Previous fixed-path regression evidence was copied with hashes to
  `.artifacts/crashed-editor-window-prior-regression-evidence/` before rerunning.
  Dedicated cleanup/window attempts use unique directories.

The final build-06 product passes all 420 editor tests with no skips, the original
generated Gateway integration, renderer/scenario/Host types and original locale,
Harness, shell, API and Slot gates. Desktop attempt 04 passes all 16 complete
Linux journeys: two-window crash/recovery, editing references, nine native/source
save and recovery cases, built-in settings, independent extensions, module
composition and two Markdown workflows. Together with the single-window cleanup
pass in attempt 02, all 17 affected cases have passing evidence on build 06.
Only the test expectations described above changed after that product build.

The final two-window journey verifies exact retained attachment bytes, unchanged
manual-save files, recovered drafts, old-owner retirement and successful guarded
cleanup after a real killed Electron instance. It also exercises the original
network-recovery reload, module disable/enable, normal close, Host kill/restart
and 520-pixel Chinese/light presentation. The known manual draft was already
durably retained during an earlier normal close: this is not acceptance of every
write timing, storage failure or power-loss scenario.

Inspected final screenshots include dark cleanup, narrow Chinese/light Trash,
the recovered two-window draft and narrow closed-recovery presentation. They are
in `.artifacts/attachment-cleanup-desktop-iACEQF/` and
`.artifacts/crashed-attachment-windows-hND1yT/`. No page errors or model requests
occur in the complete final two-window journey. Development CSP and private
desktop portal/teardown warnings remain recorded; this is not a warning-free
platform or general layout acceptance.

The exact source/test hashes, retained failures, evidence and owned-process audit
are recorded in `.artifacts/crashed-editor-window-validation.json`. Daily profiles
and model settings are unchanged. Permanent deletion, actual space reclamation,
retention, legacy/unavailable-profile retirement and the wider editor program
remain incomplete.
