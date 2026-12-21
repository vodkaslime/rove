# Progressive Slot discovery

## Observed problem

The original Client `Slots.listSubTree` provider recursively expands every live
descendant with registration summaries. In the dev.22 real-model attempt, 66
keys occupied 40,627 characters. The original result pruner retained 5,159
characters and removed `rove.workspace`. Exact workspace queries remained
available, but discovering the application from its root was unreliable.

The regression reproduces pruning through both the original tool renderer and
pruner and an actual desktop Agent request. Earlier model failures, source
artifacts and the default dev.20 runtime remain retained.

## Query behavior

Development source `0.1.0-alpha.10-dev.23` adapts the existing provider:

- With no root, return the live roots and their immediate children.
- With an exact root, return that node and its immediate children, together
  with the original `selected` contract and live occupants.
- Each child carries `name`, `kind`, `scope` and `childCount`. A nonzero count
  identifies more direct children; query that name as `root` to descend.
- Missing exact roots retain `requestedRoot.available: false`. Withdrawal and
  redeclaration follow the original live Slot snapshot.

`trees` no longer recursively expands descendants. Consumers that previously
walked the complete returned tree must issue further root queries. Exact
registration documentation, guarded keys, replacement risks, owner props and
occupants remain in `selected`. The provider manifest describes this navigation
before a caller chooses a query. No slot is selected or hidden by product name.

The checked importer applies the same transformation to source, emitted ESM and
the Client bundle. Original source hashes remain recorded. The original
registry, evaluator, Guard, tool renderer, pruning budgets, approvals, Gateway
and activation lifecycle remain unchanged. Two retained independent upstream
builds produce identical imports; this is not a new upstream compilation.

This bounds recursion per query, not arbitrary result size. An exceptionally
wide node or large exact contract can still exceed the original result budget.
Supported application compositions need their own navigation checks.

## Preset guidance

PTC and Creator still used the direct-registration example already corrected
in Workspace. Actual desktop tests reproduce a missing view after frame
restoration in both modes. All three presets now teach the original
`ctx.slots.inject` registration lifetime. PTC acceptance uses the original
`run_code` transport to define and activate the example.

## Acceptance and evidence

The maintained service regression enumerates all 158 dynamically declared keys
through original tool rendering and pruning. Its largest result is 4,123
characters. It checks exact occupants, guarded keys, missing roots, withdrawal
and redeclaration. Nine related service cases pass; the emitted-provider
regression also passes separately. Build, scenario types and API/import/shell
gates pass.

Source desktop checks cover progressive workspace discovery in all three
presets, actual Host calls, two frame restoration cycles, retained PTY state,
and stopping without resurrection. Additional Client approval/update/repair,
business-card and slot/theme cases pass. Initial failures remain retained:
two old scenarios did not await the native startup page; they pass after using
the existing startup helper without changing application bytes or deadlines.
Complete source navigation now recovers all 66 live application keys through
21 actual Slot queries. The largest result is 6,988 characters; none of these
queries is pruned. All three preset screenshots and application receipts are
reviewed.

Evidence is under `.artifacts/preset-authoring/` and
`.artifacts/slot-discovery/`. The initial import comparison used an older
retained build and correctly refused an unrelated sidebar artifact difference;
the corrected comparison uses the matching retained builds. A first unit-test
cleanup used the wrong Context disposer and was terminated after the test had
failed; corrected cleanup exits normally. A first complete-tree fixture also confused original compaction model requests
with normal tool turns and reused an earlier result, causing a synchronous test
loop. Its live state, screenshot and profile were retained before interruption.
The maintained helper answers compaction separately, correlates tool results
by call ID, and validates traversal roots and cycles. The corrected traversal
passes without changing application bytes or pruning/compaction policy. These
test-setup failures do not establish application regressions.

The matching SDK archive now passes independent creation/build, relocation,
export, migration, failure recovery and an actual dev.22 author-workspace
upgrade. `.artifacts/slot-discovery/sdk-review.json` records its checksum and
retained test output. Runtime preparation, installed/packaged acceptance,
successful real-model journeys and complete successor release qualification
remain open.
The default remains dev.20. This source checkpoint does not complete the
[product objective](09-product-completion.md).

## Real-model follow-up

The same Qwen3-4B-Instruct-2507 model and frozen task driver still fail the
original four-minute creation phase. Eight model requests and eight tool calls
now include successful progressive Slot discovery, an exact workspace query,
the complete service directory and an exact filesystem query. All three Slot
responses (984, 1,948 and 541 characters) remain intact in subsequent requests.
The 79 service keys also remain intact.

The Host definition uses `await` inside a non-async `apply` and fails parsing.
The Agent then supplies invented plugin/package IDs to `cordis_run`; the
original registry correctly rejects them. No plugin or draft exists when the
deadline expires. Refresh, repair, saving, restart and the second task do not
execute. The rejected Client source also contains JSX despite the existing
instructions, but Host parsing fails first; it is not an observed Client
activation failure.

Exact filesystem discovery exposes a separate output issue. The full result
has 14,950 characters; requests seven and eight retain 5,159 characters and
lose the `readText` signature while retaining `FsTarget`. The source also
uses the declared `fs.resolve` method and the undeclared `fs.readFile` method, but that code never executes. The retained original review incorrectly called both undeclared; `.artifacts/service-members/prior-evidence-correction.json` records this correction without changing the original failure evidence. This
observation motivates progressive exact API lookup and does not establish the
single cause of the failed creation.

The reviewed screenshot, rejected source, tool results and request-by-request
retention are recorded in `.artifacts/slot-discovery/live-attempt-01/review.json`.
The provider probe passes, all 6,290 application files remain unchanged, and
the provider and test processes exit. No packaging or other native jobs run
concurrently. The model, inference settings, original pruning/compaction policy,
deadlines and acceptance remain unchanged. Successful real-model creation and
repair remain unqualified.
