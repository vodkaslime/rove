# Recovering interrupted live documents

Status: scoped Linux acceptance complete; the three-layer objective remains
active and incomplete. Extends A09, D09, D10 and D12 in the original program.

## Contract

Unconfirmed collaborative edits remain ordinary local recovery drafts. A network
failure, Client crash or Host restart must not replace them with an older saved
document or overwrite another participant's saved changes. Native drafts retain
rich blocks, opaque data and metadata; Markdown drafts retain exact source and
their common saved version. Original Client Store, editor buffers, guarded file
saving, comparison, history and authenticated connection recovery remain the
owners. Live room credentials and presence are ephemeral and are not recovery
data.

After a Client or Host restart, an expired live room is never silently resumed.
Recover the local draft through the existing editor flow. If the disk changed,
review and merge both versions before joining a fresh live session. Normal
recovery without a competing edit continues using the original autosave policy.

Joining also checks the saved file through the original observation owner before
capturing the expected version. A clean pane may be behind a recent peer merge
even though it displays "Saved locally". That ordinary delay must not force a
failed first join. Typing during the read remains local and still requires the
original save/conflict resolution; file guards remain authoritative if the file
changes again after the check.

## Acceptance

- Two independent desktop profiles connect to the original authenticated Host.
- A real TCP interruption leaves one participant's edits unconfirmed while a
  second participant continues saving; assert actual disk and local Store data.
- Kill the first Client process, reopen the same saved connection, review both
  versions, merge independent changes and continue ordinary writing.
- Kill and restart the Host with a pending draft. Reconnect through the original
  connection UI and recover without losing or duplicating content.
- Exercise native rich content/metadata and BOM/mixed-ending Markdown. Original
  media and opaque content must survive recovery and merging.
- Keep lost-acknowledgment and retired-room checks in the affected logic/Host
  suite. Screenshots supplement actual file, Store and interaction assertions.

This increment does not establish authenticated personal identities, document
invitations, roles/revocation, structural proposals or cross-platform/scale
acceptance. The complete three-layer objective remains active and incomplete.

## Implementation and accepted evidence

The original durable draft, comparison and reconnect owners already retain the
tested interrupted work. Qualification found and fixed a joining defect: both
formats could reject a clean pane that had not yet observed a peer's completed
merge. `DocumentSession.joinLiveBlocks` now checks through `reviewExternal`;
`EditorController.joinLiveText` uses the original observation before capturing
its version. Neither path blindly retries a stale write or replaces a local draft.
Targeted Host tests also guard typing that arrives during the native version read.

Final build **03** has **312 matching inputs and 886 matching outputs**. The
checkpoint is [live-recovery-validation.json](../.artifacts/live-recovery-validation.json).

- **85 logic/Host cases pass**, including disconnected and lost-acknowledgment
  drafts, exact recovery bases, duplicate prevention, reviewed peer-property
  merging, stale joins and typing during a join check. The complete final suite
  is retained in `live-recovery-combined-03.log`.
- **Four Linux desktop workflows pass on build 03**. Run 05 covers native and
  Markdown silent TCP interruption, independent peer saves, actual Client
  `SIGKILL`, saved-connection reopening, Host `SIGKILL`/restart, original
  reconnect UI, comparison, merging and continued two-client live editing.
  Run 06 repeats the two original collaboration workflows, including rich media,
  metadata/discussions, undo, following, presence and EN/ZH presentation.
- Native recovery preserves title changes, rich blocks, opaque provider data,
  properties and an actual managed image. Markdown preserves its original BOM
  and mixed newline bytes. Actual files contain each local and peer change once;
  comparisons leave peer files unchanged until the user applies the merge.
- Renderer, Host and both scenario type checks pass, along with original
  Harness, shell, API, Slot and locale gates: **73 Slot contracts and 2,993 EN/ZH
  messages**. Four final-build recovery/comparison screenshots were inspected.
- All six desktop launchers are terminal, with no owned private desktops left.
  Testing used isolated workspaces/profiles and no model inference.

## Retained failures and limits

Runs 01/02 corrected network fixture behavior: closing streams immediately enters
the original reconnect UI, while a silent outage must consume traffic after
unpiping sockets. Run 03 corrected a managed-image fixture missing its content
digest and waited for asynchronous comparison discovery. Run 04 then reproduced
the actual stale-join defect in both formats; run 05 passes the full workflows
after the production fix. Initial logic fixtures also corrected a nonexistent
length property, a BOM offset and the expectation that an unchanged lost-ack
merge would retire its room. No original product assertion was weakened.

An exclusive artifact write refused a reused final-check filename; complete
batch 03 retains all final checks without overwriting prior evidence. The
checkpoint records exact run/build boundaries and failed logs.

This evidence qualifies the described Linux process/network interruptions and
existing recovery UI. It is not a power-loss/fsync guarantee, arbitrary long-term
offline collaboration, complete accessibility acceptance or cross-platform
parity. Personal/document access, structural proposals and the remaining
three-layer capability inventory stay open.
