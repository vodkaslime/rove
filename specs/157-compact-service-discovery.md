# Compact service discovery

## Observed failure

The dev.21 real-model attempt recorded 79 live services in a 56,146-byte
RoveRuntime directory. The original Harness result pruner reduced it to 5,159
characters, preserving only six service keys and dropping `fs` from the middle.
The Agent could query the directory repeatedly without receiving the filesystem
key. The attempt also contains an invented service name, repeated compaction
and no created plugin; directory size is not established as its only failure
cause. The original evidence remains in
`.artifacts/author-guidance/live-attempt-01/review.json`.

Two regressions reproduce the failure before the correction. One passes the
actual desktop-composition tool result through the original pruner and finds
the pruning marker. The other uses a 32K model profile and scripted transport;
the Agent's next request receives the pruned, incomplete JSON directory. Their
original failures are retained in `.artifacts/inspection-directory/before-tests.log`.

## Behavior

Development source `0.1.0-alpha.10-dev.22` returns the complete sorted set of
mounted service keys as `{ services: [{ key }] }` from the existing RoveRuntime
`services` method when no exact key is supplied. It does not expand all method
signatures in the directory. The same method with `input: { service: 'fs' }`
continues to return the service's existing coding contract, documentation and
referenced types. Installed package metadata still takes precedence, missing
services still fail, and mount/unmount still changes the live directory.

The model-visible method description and authoring guide explain the directory
and exact-query distinction. The independent package regression now checks
discovery by service key and requires the same method signature in the exact
lookup. No known application consumer depends on directory method arrays.

Harness's inspection tools, result rendering, pruning budgets, compaction,
evaluator, Gateway and permission policies remain unchanged. No service is
filtered from the mounted directory. Very large custom compositions and long
exact contracts can still exceed configured result budgets; this correction
does not qualify arbitrary composition sizes.

## Acceptance

- The actual desktop composition's complete directory survives the original
  result pruner with all live keys, including `fs`, and valid JSON.
- Under the same 32K context and 8K output configuration used by the local model,
  the Agent receives `fs`, queries it and receives `readText` and `FsTarget`.
- The existing independent package still exposes its exact Remote methods and
  types, can be consumed by a temporary plugin, and withdraws on removal.
- Build, relevant service cases, test types and API/import/shell gates pass.
- Re-evaluate the unchanged real-model journeys separately. Scripted choices
  verify transport and discovery, not real-model authoring quality.

The production build, all 17 related service cases, dedicated test types and the
API/import/shell gates pass. The corrected directory retains all 79 services in
3,795 characters, and the 32K model-request workflow reaches the exact filesystem
contract. `.artifacts/inspection-directory/focused-review.json` records these
results.

The unchanged-task local Qwen3-4B evaluation finishes failed. Its provider probe
passes, and both service-directory results retain all 79 keys, including `fs`,
in every subsequent model request containing them. Ten requests and nine tool
calls produce no plugin or draft. The Agent repeatedly calls the nonexistent
`RoveRuntime.moduleViews` method, then finishes after about 155 seconds with a
statement of intended work. The required Test results view is absent, so the
original five-second visibility assertion fails; this is not a creation timeout.

No context compaction starts or ends. One original result-prune event affects
the inspection-provider list, not the service directory. The reviewed screenshot,
request observations, unchanged 6,289-file application inventory and process
cleanup are recorded in `.artifacts/inspection-directory/live-attempt-01/review.json`.
This verifies the directory correction in an actual model request, but no
complete real-model module journey has passed. Refresh, repair, saving, restart
and the second task remain unexecuted under the original failure policy.

## Matching local delivery

The separate dev.22 runtime contains 235 core packages and passes offline
installation and executable-startup checks. Its exact SDK archive passes
independent project creation, failure recovery, relocation, export and the
actual dev.20-to-dev.22 author-workspace upgrade. The recorded 6,289 application
files and prepared-default metadata remain unchanged during preparation.
`.artifacts/inspection-directory/delivery-preparation.json` owns these results.

The maintained author-guidance scenario now queries discovery through the real
Agent transport before using the model-visible Slot example. Source and
independently installed native applications pass: all 79 service keys reach the
model, exact `fs` lookup exposes `readText` and `FsTarget`, two frame cycles retain
the Host run and terminal environment, and stopping the plugin prevents its
view from returning. The installed journey closes the source launcher and
reopens the actual dev.22 desktop package outside the checkout. Both screenshots
are reviewed. Choices are scripted; these results do not qualify model quality.

The same scenario is included in the maintained source, installed, portable and
AppImage release stages. Both Linux packaging variants pass exact contents and
local application/SDK release-bundle verification: 235 core packages, 5,576
non-manifest files, 836 portable files and 717 remote Host files. The relocated
manual-download portable application and actual configured-update AppImage also
pass the same discovery/view-lifetime journey. Actual paths, dev.22 versions and
packaged identities are checked; all four carrier screenshots are reviewed.
`.artifacts/inspection-directory/delivery-checkpoint.json` records this focused
delivery. Complete successor release qualification remains separate; the
prepared default stays dev.20.

## Instruction-tuned model follow-up

A separate Qwen3-4B-Instruct-2507 Q4_K_M attempt uses a verified community
quantization, official base-model documentation/license and the same application,
frozen tasks, 32K context, 8K output cap and deadlines. Its actual adapter probe
passes. The module task makes five model requests and four tool calls, including
two identical definitions rejected for JSX syntax. Every request already
contains the original explicit no-JSX and React.createElement instructions.
The Agent is still generating at the four-minute deadline; no plugin or draft
exists, and later stages do not run. This does not justify changing the original
evaluator. The screenshot, rejected source and unchanged application inventory
are reviewed in `.artifacts/instruct-model-evaluation/attempt-01/review.json`.
Concurrent CPU-only packaging is recorded; this was not an isolated throughput
benchmark.

That attempt also exposes a separate discovery limitation: the complete live
Slot tree contains 66 keys in 40,627 characters. The original pruner retains
5,159 characters without `rove.workspace` in three subsequent requests. The
Rove prompt already supplies the exact `Slots.listSubTree` query with
`input: { root: 'rove.workspace' }`, which this attempt does not use. The
observation is retained in `slot-discovery-observation.json` beside its review.
Usable complete-tree navigation under the original inspection and pruning
contracts remains work; it is not established as the sole cause of failed
generation. Successful real-model journeys and all requirements in
[Product completion](09-product-completion.md) remain open.

## Progressive Slot follow-up

[Dev.23](158-progressive-slot-discovery.md) makes the existing Slot provider
return one topology level per query while preserving exact contracts. Source
desktop acceptance recovers all 66 live application keys through 21 queries,
none pruned, and verifies the Workspace/Creator/PTC registration examples.
Matching SDK consumption and the dev.22 author upgrade pass. This successor
does not replace the retained dev.22 model failures, delivery evidence or the
qualified dev.20 default. Real-model quality and successor runtime/release
delivery remain open.
