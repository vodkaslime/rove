# Module authoring guidance

## Observed defects

The Workspace preset sent an interactive-view example using a direct
`ctx.slots.register` call. That registration succeeds while the desktop frame
declares `rove.workspace`, but its contribution disappears when the frame
withdraws the declaration. Restoring the frame does not rerun the plugin's
`apply`. The existing `module_api` guide already teaches the original
`ctx.slots.inject` lifetime; the always-present preset example contradicted it.

A native dev.20 regression extracts the exact registration expression from an
actual model request, uses it in a temporary Client plugin, approves its run and
successfully calls its Host counter. After withdrawing and restoring the frame,
the view fails to return. The failure is retained in
`.artifacts/author-guidance/original-results`. Earlier test-setup failures are
retained separately: a five-second startup expectation and a fixture overlay
covering the plugin-panel button. The maintained scenario uses the existing
sixty-second startup allowance and places its test-only controls away from that
button. These setup failures do not establish application regressions.

The `module_api` guide also incorrectly said that no Web Search provider was
configured, although the default Host composition selects DeepSeek search.
Provider selection and a usable search credential are separate facts.

## Correction

Development source `0.1.0-alpha.10-dev.21` uses Harness's original
`ctx.slots.inject` around the registration example. The view keeps a stable ID
and label. Slot declaration withdrawal disposes the contribution; redeclaration
restores it under the existing plugin Fiber. Stopping that plugin removes the
subscription, so later frame changes cannot resurrect it. Host state retains
its original run while the React component is recreated.

The authoring guide now describes the default search selection, the original
Settings location, its separate credential and explicitly configurable Host
compositions. RoveRuntime inspection identifies exact directory keys in its
input descriptions. Missing service and event queries remain failures and
include the existing directory query needed to recover; they do not manufacture
services or treat a proposed plugin name as an API.

No Harness runner, evaluator, permission policy, Gateway or Slot implementation
changes. The original development Skill remains unchanged. This correction does
not establish the cause of the failed Qwen3-4B journey or prove real-model quality.

## Acceptance

- Execute the registration expression actually sent to the model through the
  ordinary dynamic Host/Client tools and approval controls.
- Withdraw and restore the desktop frame twice. Require the view to return and
  its Host counter and original run to continue. Verify the original terminal
  and shell environment remain usable.
- Stop the plugin, repeat frame withdrawal/restoration and require no returning
  view or additional model calls.
- Verify missing service/event queries remain errors, their advertised directory
  requests work and an exact returned name resolves successfully.
- Run the production build, relevant service cases, separate desktop scenario
  types and the existing API, Harness-import and shell gates.

## Verification

The dev.21 production build, 21 related service cases, desktop scenario types,
API generation check, 5,058-file Harness import gate and eight-file shell gate
pass. The native source scenario passes both frame cycles, continuing Host
counter state, terminal environment retention and stopped-plugin disposal. Its
restored-interface screenshot is reviewed. The first corrected-source run
reaches a restored, working view before a test assertion incorrectly compares
two serialized run objects by reference. Comparing their package/run IDs by
value corrects that assertion without changing application bytes or the required
behavior. All earlier outputs remain retained.

`.artifacts/author-guidance/focused-review.json` records these focused results.
A separate real Qwen3-4B attempt against the same built dev.21 source fails the
original four-minute creation phase. Its provider probe passes, but the complete
attempt makes eleven model requests and eight tool calls without reading the
input file or defining a plugin. Refresh, repair, saving, restart and the second
task do not execute. The original frozen task driver, model configuration and
stop-on-first-failure policy remain unchanged. All 6,288 recorded application
files remain unchanged during evaluation; the provider and native processes
exit. The reviewed screenshot and failed result are retained in
`.artifacts/author-guidance/live-attempt-01/review.json`. The dev.20 failure also
remains retained.

The new evidence identifies another usability issue: the live services directory
contains 79 services in 56,146 bytes. Harness's original result pruner retains
5,159 characters, including only six service keys; the `fs` key disappears from
the result received by the model. After querying an absent `workspaceFilesystem`,
the Agent follows the new error guidance back to that same directory. It later
queries `agents`, loads the development Skill and repeats provider discovery.
Three compactions begin and two finish before the deadline. This does not
attribute the whole failure to directory size, model capability or hardware.

The next correction must keep live service discovery useful within the existing
result budget, with exact API queries retaining their contracts. It must retain
the original inspection tools, pruning and compaction policies and the unchanged
task acceptance. This discovery correction is not implemented in dev.21.

The subsequent [dev.22 discovery correction](157-compact-service-discovery.md)
also retains this authoring correction. Its matching runtime/SDK and actual
dev.20 author upgrade pass. The same native example now passes in source,
independently installed, relocated portable and actual AppImage dev.22
applications. Both packaging variants pass contents and local release-bundle
verification; complete release acceptance remains open. The prepared default remains the
qualified dev.20 runtime. Successful real-model evaluation and the full
[product completion plan](09-product-completion.md) remain required.

## PTC and Creator follow-up

Dev.23 corrects the same stale registration example in the PTC and Creator
presets. Native regressions reproduce failed frame restoration in both modes
before the correction. All three preset examples then pass two restoration
cycles, Host counter continuity, retained terminal state and stopped-plugin
cleanup. PTC uses its original `run_code` tool transport. [Progressive Slot
discovery](158-progressive-slot-discovery.md) records the combined source
checkpoint and its remaining delivery and real-model qualification.
