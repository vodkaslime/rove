# Real-model application qualification

## Current development provider

The user selected the existing Codex cloud configuration for all subsequent
real-model agent development and testing on this computer. The non-secret local
record is `.artifacts/agent-testing-provider.json`; it names the endpoint, model,
Responses protocol, reasoning effort and credential environment variable. Read
the credential from the environment only. Local inference and model downloads
are no longer part of the development procedure, and there is no local fallback.
Deterministic integration fixtures do not run inference and remain available.

The local selection record is intentionally excluded from Git. A fresh checkout
needs its own explicit record before starting a live evaluation; copying source
does not copy a provider selection or credential. Create a JSON file with the
following fields, replacing the endpoint and model with the approved values:

```json
{
  "provider": "custom",
  "baseUrl": "https://api.example.test/v1",
  "model": "your-model-id",
  "wireApi": "responses",
  "reasoningEffort": "xhigh",
  "apiKeyEnv": "API_KEY",
  "localInferenceAllowed": false,
  "modelDownloadsAllowed": false,
  "fallback": null
}
```

This example endpoint is a placeholder, not a fallback. In the current working
checkout, retain the user's existing selection. The evaluation record differs
from the application's provider settings; the driver translates it through the
original Harness settings. For manual application setup, see the
[cloud model guide](../../docs/cloud-models.md).

Set `ROVE_QUALITY_CLOUD_CONFIG` to the absolute path of that local record. The
driver seeds ordinary `llm-pi-ai` and `agent-default-model` settings in each fresh
test profile, with the original Responses protocol, explicit reasoning capability
and selected effort. Only the credential variable's name is written to settings.
The driver checks those settings and the visible model on launch and cold restart.
Legacy model, URL, keyless and capacity overrides are refused in this mode.

```sh
export ROVE_QUALITY_LIVE=1
export ROVE_QUALITY_CLOUD_CONFIG="$PWD/.artifacts/agent-testing-provider.json"
export ROVE_QUALITY_APPLICATION=/absolute/path/to/qualified/rove/apps/desktop
export ROVE_QUALITY_OUTPUT=/absolute/path/to/new-cloud-qualification-run
pnpm exec playwright test --config tests/real-model/config.ts
```

Keep `ROVE_QUALITY_MODEL`, `ROVE_QUALITY_BASE_URL`, `ROVE_QUALITY_API_KEY`,
`ROVE_QUALITY_KEYLESS`, `ROVE_QUALITY_CONTEXT_WINDOW` and
`ROVE_QUALITY_MAX_TOKENS` unset. The chosen cloud record owns the route; supply
its named key through the environment. Select a packaged executable instead of
an application directory when qualifying a package. `--list` discovers the
planned tasks without starting Electron or making model requests.

## Proactive review relevance

`proactive-relevance.ts` checks a continuing conversation through the original
desktop Host composition and the approved Responses model. It seeds a historical
generic explanation, then checks arbitrary command noise, a repeated failed
search that needs one clarification, a new file-type clue that should receive a
concrete suggestion, a different command's missing argument, and an expected
no-match result. It verifies that questions wait before dependent work and that
quiet results do not suppress later help. No fixture chooses the model's replies.

```sh
ROVE_QUALITY_LIVE=1 \
ROVE_QUALITY_CLOUD_CONFIG="$PWD/.artifacts/agent-testing-provider.json" \
ROVE_QUALITY_OUTPUT="$PWD/.artifacts/proactive-relevance/new-run" \
node --import tsx/esm tests/real-model/proactive-relevance.ts
```

Build `@rove/runtime` first. The output directory must not exist. The runner uses
an isolated workspace, removes its temporary profile, and retains only redacted
public answers, questions, tool names and outcomes. This checks decision quality;
`tests/proactive-review-desktop.spec.ts` separately checks actual desktop states.

## Document selection scenario

With the same explicit cloud environment above, qualify only native document
selection actions with:

```sh
pnpm exec playwright test --config tests/real-model/config.ts tests/real-model/document-selection.live.ts
```

The scenario creates a fresh profile and local document per repetition. It uses
the actual selection toolbar and original conversation/tool execution for rewrite,
translation and explanation. It checks reviewed acceptance, rejection, full undo,
unchanged outside text, marks, metadata and attachment bytes. Evidence includes
redacted session/request observations, actual documents, readable responses and
screenshots. The default is three repetitions, one worker and no retries. This
scenario requires the approved Responses route and cannot use the legacy native
Chat Completions environment route.

The initial source-build qualification passes all three repetitions with 18
model requests; exact scopes and subsequent source changes are recorded in
[document selection Agent](../../specs/227-document-selection-agent.md). It does
not qualify ordinary Markdown selection or general model writing quality.

## Markdown selection scenario

Using the same approved cloud environment, run:

```sh
pnpm exec playwright test --config tests/real-model/config.ts tests/real-model/markdown-selection.live.ts
```

The default three fresh-profile repetitions use ordinary Markdown files with a
BOM, mixed newlines, formatting, a link and a local image. They exercise rewrite
preview/acceptance/exact undo, translation preview/rejection and explanation
without file changes through the original Agent and selection Tool. Checks cover
actual model requests, retained provider/model/effort selection, untouched outside
source and unchanged asset bytes. Retained text evidence is credential-redacted.
The scenario requires the approved Responses configuration. Results and limits
are recorded in [Markdown selection Agent](../../specs/231-markdown-selection-agent.md);
it does not qualify arbitrary Markdown rewrites or general model writing quality.

The initial completed qualification passes three repetitions in 2.2 minutes with
18 model requests. All nine original Tool receipts leave application to editor
review. An earlier attempt failed before model submission because its test
selection started at a visual wrapped-line boundary; the corrected driver starts
at the beginning of the document. Both attempts and the source-build boundaries
are retained in the linked specification.

## Personal memo scenario

Using the same approved cloud environment, run:

```sh
pnpm exec playwright test --config tests/real-model/config.ts tests/real-model/memos.live.ts
```

This scenario enables the actual Memos module in a fresh desktop profile. Two
Chinese requests create a dated memo, then find, read and update it through the
original Agent tool runtime. It checks the visible content, retained single
record, and `memo_create`, `memo_read` and `memo_update` in the canonical session
log. The initial Linux source-desktop run passes one repetition on the approved
Responses route. It establishes this workflow, not arbitrary model behavior or
external MCP compatibility. Deterministic module and desktop tests cover storage,
conflicts, reminders, recovery and disposal separately; see
[Personal memos](../../specs/399-personal-memos.md).

## Existing module scenarios

Nine configuration/redaction checks and the original desktop-composition
protocol test pass. The latter verifies `/v1/responses`, `xhigh`, environment
authentication, a real file-tool result and retained selection after restart
using a deterministic HTTP fixture with no inference. Desktop and Node test
types pass. The original provider's `compat.supportsStrictMode` option emits
`strict: false` so optional Tool arguments remain optional. The native driver
checks the explicit reasoning label and the read-only preset label after a
conversation starts, and retains redacted Rove display/request observations.
With the current application history layout, these workspace `.jsonl` files
are not the full original Harness canonical storage. Request observations record
provider/model/messages/tools; Responses and reasoning selection are verified
through persisted provider settings and the visible model selector, not through
individual captured wire headers.

The current lightweight workspace source passes six fresh journeys in 27.5
minutes with 209 model requests and zero retries. Both scenarios repeat three
times through the current Modules library, direct Open, source review and Manage
actions. Saving preserves the existing live run. Refresh, same-plugin repair,
exact-source installation, shell retention, new data after cold restart without
model requests, and disabling all pass. All twelve restoration/disable images
were inspected. Source hashes, request observations, provider settings, cleanup
and unchanged evaluation inputs are reviewed in
`.artifacts/workspace-cloud-02/review.json`; see
[workspace delivery](../../specs/194-developer-workspace-delivery.md).

The preceding `workspace-cloud-01` attempt reached installation but failed a
driver comparison of cross-process objects by reference. Deep equality fixes
that comparison without changing application inputs or phase deadlines. That
attempt remains a failure; it did not reach restart or disablement. The later
module-control styling increment is separately checked without another cloud
run. These workspace checks do not replace frozen release qualifications below.

The earlier selected cloud route passes all six native source-desktop journeys in
25.5 minutes: both randomized tasks repeated three times, with 220 actual model
requests. Creation, direct refresh, expected read failure, same-plugin repair,
exact-source draft/review/install, shell retention, cold restart without model
requests and disable all pass. Twelve restoration/disable screenshots have
direct visual review; all 54 snapshots are retained. Temporary profiles and
processes are cleaned up and frozen application files remain unchanged.
See [Cloud model qualification](../../specs/179-cloud-model-qualification.md) for
the two retained driver failures, evidence and limits. This does not qualify
other models, tasks, presets or platforms.

The actual manual-release dev.40 AppImage separately passes the same six journeys
in 26.7 minutes, with 208 requests, unchanged four-minute phases and zero retries.
Its review verifies the packaged application identity, canonical headers, exact
source and randomized input counts. Twelve restoration/disable images receive
direct visual review; all 54 snapshots are retained. Temporary profiles and owned
processes are absent after cleanup. These results cover the source desktop and
this AppImage; they do not establish arbitrary-model or arbitrary-task quality.

The local-model attempts and prepared launcher described below are historical
records. Their outcomes remain unchanged; their local-inference commands are
superseded by the current cloud-only requirement.

## Retained evaluation history

Development source dev.36 adds the original Harness discoverable-facts working
principle to ordinary execution and corrects the obsolete `module_api` claim.
Production build, 12 existing preset/question/authoring cases and import gates
pass. Matching runtime/SDK, independent author creation and dev.35 upgrade,
independent source build and exact package comparison pass. Source and actual
installed-desktop journeys pass with reviewed launch identities and screenshots.
Attempt-10 evaluates these inputs with attempt-09's unchanged provider command,
task driver and deadlines; creation fails as described below. Complete release delivery
and reliable model authoring remain open. See
[Workspace Agent working guidance](../../specs/172-workspace-agent-guidance.md).

Development source dev.35 retains the complete original plugin-development
Skill resources, the Rove module authoring/save guide and selected Tool schemas
through the original result pruner. Focused runtime checks, matching runtime/SDK
preparation, independent author creation/upgrade and package comparison against
independently built source pass. Source and independently installed native
authoring/discovery journeys pass, with reviewed launch identities and
screenshots. The real-model follow-up fails as recorded below; complete delivery
remains unqualified. These changes preserve the tasks,
limits and outcomes below. See [Complete Tool schema discovery](../../specs/171-tool-schema-discovery.md).

Resource review stopped preparation of a separate Qwen3-Coder-30B-A3B-Instruct
candidate. Its 18.56 GB weights plus a 32,768-token f16 cache require about
21.78 GB before other runtime allocations, while the observed available memory
was 10.44 GB. The verified official license/documentation and incomplete download
remain in `.artifacts/coder-model-readiness/`; no model was loaded and no quality
result is inferred. Partial-residency performance is unqualified. The planned
dev.35 follow-up used the already runnable Qwen3.5-9B and attempt-08's exact
provider configuration, after the new authoring/discovery native journeys passed.
The original task driver and deadlines remain unchanged. No inference starts
alongside graphical qualification.

The dev.35 attempt uses exactly attempt-08's Qwen3.5-9B provider command and the
unchanged task driver. It passes the adapter probe, then loads the complete
4,588-character Skill, which remains exact in the second model request. That
request asks where `test-results.json` is located without reading or searching
for the named file. The original question UI waits for an answer; the test does
not answer automatically. Creation exceeds four minutes with two model requests,
two tool calls and no plugin, draft or view. Tool schema discovery and later
journey stages do not run. The failure screenshot and verified inference cleanup
are retained in `.artifacts/qwen35-model-evaluation/attempt-09/review.json`.
The ordinary prompt lacks the upstream Plan guidance's discoverable-facts
paragraph and separately retains the stale `module_api` claim; dev.36 addresses
those instructions without treating either as a sufficient cause of failure.

The dev.36 attempt-10 passes its adapter probe and reads the actual task file
without a location question. Six Agent requests, one compaction request and ten
tool calls include
complete workspace Slot, Host/Client Builtin and filesystem member discovery.
Every completed tool text remains unchanged through the definition request; the
linked Skill reference files and exact filesystem member/type details are not
loaded. One submitted definition starts with an anonymous `async function`
declaration, which the original Host precheck rejects with its function-body
diagnostic. Compaction starts, then creation reaches the unchanged four-minute
deadline before repair. No plugin, draft or view exists; later stages and the
second task do not run. Reviewed screenshot, rejected source, exact tool-result
retention, unchanged application/task inputs and process cleanup are retained
in `.artifacts/qwen35-model-evaluation/attempt-10/review.json`. This observed
generation failure does not establish a new missing interface or runner defect.

These opt-in Linux desktop journeys ask the selected actual model to
create a test-results panel and a development-log summary. They exercise the
ordinary application, Agent, Host/Client runners, approvals and saved-module
controls. No generated plugin code or recorded model response is supplied.

The first local Qwen3-4B attempt against the frozen dev.20 application fails
the unchanged four-minute creation phase. The actual model adapter passes a
tool-call and unpredictable-result probe, but the Agent queries the proposed
module name as an existing service and event, then streams conversation code
without defining a plugin. The second task does not run under the original
stop-on-first-failure policy. No complete module journey has passed. The failed
attempt and reviewed screenshot remain in `.artifacts/local-model-evaluation/attempt-01/`.
Configuration tests, type checks and discovery establish runner readiness, not
successful generation, useful interfaces or repair quality. The earlier HTTP 401 remains an unresolved live-provider result;
do not retry unchanged credentials. See [Capability status](../../specs/101-capability-status.md).

A second local attempt uses dev.21 with corrected authoring guidance and the
unchanged tasks, model configuration and deadlines. It also fails creation:
eleven model requests, eight tool calls and no defined plugin. The Agent follows
discovery-error guidance and loads the Skill, but its large service-directory
result is pruned before subsequent requests; the retained head/tail omits `fs`.
Three compactions start before timeout. The reviewed failure and unchanged
application-file inventory are retained in
`.artifacts/author-guidance/live-attempt-01/review.json`. This evidence calls for
improving discovery output under the original result budgets; it does not prove
that doing so alone will make the task pass.

The dev.22 attempt corrects that directory defect in actual model requests:
both directory calls retain all 79 keys, including `fs`, in every subsequent
request containing them. The task still fails. Ten model requests and nine
tool calls include five attempts to call the nonexistent `RoveRuntime.moduleViews`
method, with no file read or plugin definition. The Agent completes after about
155 seconds, then the required Test results view fails the original five-second
visibility assertion. No context compaction starts; one result-prune event
affects the provider list. The reviewed evidence is retained in
`.artifacts/inspection-directory/live-attempt-01/review.json`. This is not a
creation timeout or a successful module journey; later stages and the second
task remain unexecuted.

A separate dev.22 attempt selects Qwen3-4B-Instruct-2507 Q4_K_M, with verified
community quantization and official base-model documentation/license. The probe
passes; creation still exceeds the same four-minute deadline. Five requests
and four tool calls include two identical definitions rejected for JSX syntax.
Every request already contains explicit no-JSX and React.createElement
instructions. No plugin is created and no later stage runs. The reviewed
screenshot, rejected code, application-file inventory and process cleanup are
retained in `.artifacts/instruct-model-evaluation/attempt-01/review.json`.
Concurrent CPU-only archive compression is recorded, so the run is not an
isolated throughput benchmark.

The same attempt observes a 66-key Slot tree pruned from 40,627 to 5,159
characters, omitting `rove.workspace` from subsequent tool results. The prompt
already supplies the exact root query, but the model requests the complete tree.
`slot-discovery-observation.json` records this separate navigation limitation.
Neither this observation nor the repeated invalid code establishes a single
sufficient explanation for the entire failure. Keep the original evaluator,
pruning policies and task acceptance when investigating the remaining work.

The dev.29 Qwen3.5-9B precise-coding attempt also fails the original creation
deadline, with seven model requests, nine tool calls and no plugin or draft.
The new Host/Client provider directories survive pruning exactly. The model
does not request an exact schema; it uses the original Host `Service.listService`
path, whose directory and filesystem contract are still pruned, removing `fs`
and `readText`, respectively. These observations do not prove a single cause
of failure. The original tasks and frozen driver remain unchanged, later stages
do not run, and inference cleanup is verified. See the reviewed failure in
`.artifacts/qwen35-model-evaluation/attempt-04/` and
[inspection catalog](../../specs/164-inspection-catalog.md#real-model-follow-up).

The dev.30 Qwen3.5-9B precise-coding attempt fails creation with ten requests,
thirteen tool calls and no plugin or draft. Provider directories and returned
Host reference/Client Slot/Builtin results survive pruning exactly. The first
Host Service page reports `nextOffset: 20`; the model does not paginate or
select an exact schema/member. It reads the task file but repeats seven Slot
queries without `input`. The original task, four-minute deadline and frozen
driver remain unchanged, and inference cleanup is verified. Later stages do
not run. See `.artifacts/qwen35-model-evaluation/attempt-05/review.json` and
[Host reference discovery](../../specs/165-host-reference-discovery.md#real-model-follow-up).

The dev.30 failure also retains obsolete bundled Skill guidance in eight
subsequent model requests, including the claim that a list call returns every
method schema. [Authoring Skill discovery](../../specs/166-authoring-skill-discovery.md)
corrects those instructions in dev.31. The actual Skill tool and pruning retain
the corrected initial workflow; the full guide still exceeds the result
budget. The dev.31 attempt passes its adapter probe but still exceeds the
original four-minute creation deadline after ten requests and nine tools.
The corrected guide remains in all nine subsequent requests containing it.
This run reads actual input and uses nested input for `main`, `rightbar` and
`rove.workspace`, then reaches the first Host Service page; no plugin or draft
is created. Later phases and the second task do not run. The reviewed failure
and verified inference cleanup are retained in
`.artifacts/qwen35-model-evaluation/attempt-06/review.json`. The earlier failures
remain failed; no causal quality improvement or complete journey is claimed.

## Legacy test configuration

This interface is retained for prior evidence and deterministic configuration
checks. Use the cloud configuration above for subsequent real-model testing on
this computer. Do not run the historical keyless local-model procedure below.

Use a graphical Linux session and a built application. The suite never builds
the selected application. Choose exactly one source application directory or
packaged executable; do not infer its version from another checkout.

```sh
export ROVE_QUALITY_LIVE=1
export ROVE_QUALITY_APPLICATION=/absolute/path/to/built/rove/apps/desktop
export ROVE_QUALITY_MODEL=your-model-id
export ROVE_QUALITY_BASE_URL=https://your-provider.example/v1
export ROVE_QUALITY_OUTPUT=/absolute/path/to/new-qualification-run
# Supply ROVE_QUALITY_API_KEY through your normal secret mechanism.
pnpm exec playwright test --config tests/real-model/config.ts
```

For a packaged build, unset `ROVE_QUALITY_APPLICATION` and set
`ROVE_QUALITY_EXECUTABLE` to the actual Rove executable. An AppImage can use the
original `APPIMAGE_EXTRACT_AND_RUN=1` environment setting. For an explicitly
keyless local model, set `ROVE_QUALITY_KEYLESS=1` and leave
`ROVE_QUALITY_API_KEY` unset. Ordinary application model variables are not a
fallback. This initial suite covers the native Chat Completions route; other
protocols and provider-settings workflows require their own qualification.

For a model absent from the provider catalog, optionally set
`ROVE_QUALITY_CONTEXT_WINDOW` and `ROVE_QUALITY_MAX_TOKENS` to the deployed
context capacity and output cap. Both must be positive whole numbers. The
journey passes them through the application's existing native model profile
and records them in its evidence. Omission keeps the adapter's ordinary
defaults; ambient `ROVE_CONTEXT_WINDOW` and `ROVE_MAX_TOKENS` are not inherited.
These settings do not change the task, assertions or execution deadlines.

The default is three independent attempts per task, one worker, zero retries
and a stop on the first failure. `ROVE_QUALITY_REPETITIONS=1` selects a first
connection/behavior attempt. After establishing a working provider, use
`--max-failures=0` to run every planned attempt and measure all outcomes. A
stopped or unexecuted attempt is not a pass. Generation, repair and saving each
have a four-minute deadline; a journey has a fifteen-minute ceiling. A run uses
the selected model and may incur provider charges.

Run this suite after any existing desktop qualification finishes. Do not share
the active test compositor with another Electron suite. In this worktree, use
the independently built candidate or a packaged executable: the main checkout
can retain a preceding desktop build while newer source is being qualified.

## Compare existing Agent presets

`ROVE_QUALITY_PRESET` defaults to `workspace`. Set it explicitly to `creator` or
`ptc` to run the same two complete journeys using those existing application
presets. The driver selects the preset through the ordinary menu before the
first task and checks that it remains selected after cold restart. It records
the preset in each result and adds a preset suffix to opt-in test names; ordinary
Workspace test names remain unchanged. Use a separate output directory for each
model, application and preset combination.

The tasks, unpredictable data, four-minute phase deadlines, three default
repetitions, zero retries, approval rules and source/identity assertions are the
same. This option changes neither the application's default preset nor Harness
execution, authorization or plugin lifecycle. A successful alternative-preset
journey would qualify that specific workflow; it would not turn earlier
Workspace failures into passes or establish quality for other models.

The retained Qwen3-Coder Q2 attempt against dev.39 spends 136.4 seconds processing
its 19,631-token first prompt and later makes a malformed inspection call. Those
are separate observations, not a single established cause of failure. An opt-in
PTC comparison can measure the effect of the original alternative tool
presentation without changing task acceptance. Configuration checks, scenario
types and discovery do not establish that this live comparison has passed. Do
not start inference alongside graphical release qualification or packaging.

The local `.artifacts/real-model-preset-evaluation/driver` is a separate copied
driver targeting frozen dev.40 dependencies. Its configuration tests, types and
all three six-case discovery commands pass; the complete task bodies remain
byte-identical to the retained original driver. Its accompanying
`run-preset-evaluation.py` requires an explicit preset, defaults to three
repetitions, and reuses the pinned Qwen3-Coder Q2 provider arguments. The actual
admission check refuses before inference while dev.40 release execution or
native evidence review is incomplete. No preset-specific live journey has run.
The frozen release source does not contain this later driver option.

## Observable acceptance

Each task follows the same complete journey:

1. Create a named interactive Host/Client plugin using API discovery as needed.
   Check its visible counts against randomized input files independently of
   the model's response. Preserve the original input bytes.
2. Change the input, click Refresh and check new counts without another model
   request. A visible interface that only repeats its original answer fails.
3. Move the input file and observe a visible read failure. Ask the Agent to
   repair the same plugin identity. Require a new package version, keep the
   old path absent and change the data again to verify the repair actually
   reads the new location.
4. Ask the Agent to save the exact running source as a reviewable draft. Check
   both source halves, then use the ordinary review/install/startup controls.
   Check that the original terminal process and shell variable survive this
   work.
5. Close the application, change the file while it is stopped and relaunch.
   Verify the saved view reads the new data without a model call, retains the
   same source and conversation, and disappears when disabled.

The test operator approves each version of the specifically requested plugin
through the normal Cordis panel. It does not approve unrelated generated
plugins, automatically answer arbitrary user questions or bypass operation
permissions. A task that requires such intervention must be reviewed as a
failed or incomplete journey, not silently repaired by the test.

## Evidence and interpretation

Per-attempt evidence contains the prompts, application identity, stage timing,
model-request counts, input files, generated source, runtime events,
screenshots and the final result. The configured API key is redacted from text
evidence; no browser traces or environment dumps are recorded. Temporary
application profiles are removed after shutdown. Treat evidence as local
until reviewed before sharing.

Request counts come from complete `model/request` records in the selected
workspace's persisted session observations. The original application rebuilds
its visible history from canonical events on restart and omits these diagnostic
rows, so counting the visible projection would incorrectly report fewer calls.
Two service regressions exercise the actual Session document and history
projection, including a newly appended request after reopening and observation
during a partial append. They do not invoke a provider. Run them with
`node --import tsx/esm --test tests/real-model/request-evidence.test.ts`.
Host evidence types use `tests/real-model/tsconfig.node.json`; desktop scenario
types use `tests/real-model/tsconfig.json` so their Cordis declarations stay in
their corresponding compiler programs.

Choose a new absolute `ROVE_QUALITY_OUTPUT` directory for each retained run.
The default is `.artifacts/real-model-results`; each run writes `report.json`
and a `results` subdirectory there. Playwright clears that results directory
when starting a new run, so reusing a path overwrites its preceding evidence.

Review screenshots and generated source as well as the automatic assertions.
Record the exact model/provider, application artifact, attempted and passed
counts, failed phase, request cost when available and any manual intervention.
The exact accessible labels in these tasks make behavior measurable; passing
does not establish general design quality, arbitrary plugin compatibility or
success on unrelated developer requests. Complete product acceptance still
requires broader tasks, real user review and the remaining release/platform
work.


The dev.23 Qwen3-4B-Instruct-2507 follow-up retains complete Slot and service
directories in actual requests but fails the same four-minute creation phase.
Its Host definition fails parsing and its subsequent run supplies nonexistent
IDs; no plugin or draft is created. The exact filesystem result is pruned and
loses `readText`. The unchanged driver and cleanup review are retained at
`.artifacts/slot-discovery/live-attempt-01/review.json`. This is a failed
qualification, not a passing generation or repair journey; see
[progressive Slot discovery](../../specs/158-progressive-slot-discovery.md).

The dev.24 follow-up still fails creation after eight requests and eight tool
calls. Live directories remain intact, but the model queries `moduleViews`,
reads the file with the existing tool and never queries the `fs` member/type
contracts. Host parsing rejects `await` inside non-async `apply`; the following
run supplies nonexistent IDs. There are no plugins or drafts, and later phases
do not execute. Source API/pruning regressions and scripted native file reads
pass, but this attempt does not establish actual-model adoption of exact
lookup. [Service member discovery](../../specs/159-service-member-discovery.md)
records the failed model attempt and preserved evidence.

The dev.25 [event payload lookup](../../specs/160-event-payload-discovery.md)
passes scoped runtime and scripted desktop verification. It does not establish
real-model authoring or repair quality, and the unchanged dev.24 failed model
attempt is not rerun. Separate Client measurements still identify oversized
`locale`, `sessions` and `slots` reference contracts.

The dev.26 [Client member/type lookup](../../specs/161-client-service-discovery.md) addresses those three original reference contracts through the existing provider. Its runtime and scripted source desktop checks pass. No new real-model attempt was made, and the earlier failed generation and unexecuted later phases remain unqualified.

The first dev.27 Qwen3.5-9B Q4_K_M attempt passes the actual adapter tool probe
but fails its first module request before a response: approximately 18,298
input tokens take about a minute to process, reaching the native adapter's
60,000 ms stream-idle override. No tool, plugin or draft is created. The reviewed
failure and unchanged inputs remain in
`.artifacts/qwen35-model-evaluation/attempt-01/`. [Native model timeout
policy](../../specs/163-native-model-timeouts.md) removes that application
override in dev.28 and retains the original provider defaults. The task driver,
four-minute phase deadlines and earlier failures remain unchanged.

The dev.28 follow-up retains the same model, sampling and frozen task driver.
It reaches eight model requests and seven tools without the former one-minute
abort, but still fails the four-minute creation deadline. Two definitions use
anonymous function declarations instead of returning plugins from plain bodies;
the unchanged parser rejects both. Every request contains the body and React
guidance, and later requests retain the original syntax failures. The model
reads `module_api` after those failures, but creates no plugin or draft before
timeout. Both definitions, the reviewed failure screenshot and unchanged inputs
are retained in `.artifacts/qwen35-model-evaluation/attempt-02/`. No later phase
or second task runs, and this is not a successful module-authoring result.

The third Qwen3.5-9B attempt keeps dev.28 and the frozen task driver, selecting
the official precise-coding configuration: thinking enabled, temperature 0.6,
top-p 0.95 and presence penalty 0. Its adapter probe passes. Creation again
exceeds four minutes after ten model requests and ten tools: the model loads
the development Skill, reads the input and service directory, then repeats six
root Slot queries without `input`. No plugin or draft is defined. The tool
schema exposes the optional input, every recorded request contains the native
workspace guidance, and one compaction finishes before timeout. No later phase
or second task runs. Reviewed evidence and verified process cleanup remain in
`.artifacts/qwen35-model-evaluation/attempt-03/review.json`. This is a failed
configuration-specific result, not evidence of general model inability or a
plugin-runner defect. Do not blindly repeat the unchanged configuration.

Review of the third attempt identifies a separate catalog defect: the original
11,314-character provider list is pruned to 5,159 characters, losing the Client
Slot input schema in subsequent requests. Exact nested input succeeds in both
minimal and retained-conversation diagnostics through the unchanged adapter.
[Inspection catalog](../../specs/164-inspection-catalog.md) addresses the
metadata loss in dev.29 through the original list tool. Runtime and scripted
source desktop verification pass; these results do not establish successful
real-model creation or repair, and the earlier failed journeys remain retained.

The dev.32 [Rove Slot contract integration](../../specs/167-rove-slot-contracts.md) addresses a separate observed discovery gap: the dev.31 request log has full catalog fields for `main` and `rightbar`, but none for the available `rove.workspace`. The original generator now covers the native application sources. No successful real-model follow-up is implied by catalog, fixture or build checks; the retained attempt-06 failure remains authoritative until a subsequent actual task completes.
