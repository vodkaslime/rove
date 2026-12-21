# Complete Tool schema discovery

The original Host `Tool.listTools` query returned all 63 visible Tool schemas
in one 71,721-character result. The existing tool-result pruner removed its
middle, including Tool names and parameter definitions, and left incomplete
JSON. `.artifacts/tool-schema-discovery/baseline-full.json`,
`baseline-pruned.json` and the failing regression retain the original behavior.

## Behavior

Development source `0.1.0-alpha.10-dev.35` extends the existing Host `Tool`
provider's `listTools` query:

- Omit input for at most 20 Tool names, the current total and page offset.
- Follow `nextOffset` with `input.offset` to continue the directory.
- Select `input.name` for one complete original description and parameter
  schema in the `tools` array. Do not combine a name with an offset.
- Missing names and invalid selectors fail explicitly. Refresh the directory
  when Tools change; pages are live observations, not a frozen snapshot.

The provider still obtains every result from `ctx.tools.schemas(context.agent)`.
Original Agent scope, shadowing, restrictions and disposal own visibility.
Selecting a schema does not execute its Tool. The actual Tool schemas supplied
to model requests, registration, dispatch, permissions and runners are unchanged.
The existing reference-page helper owns pagination; no additional provider or
execution mechanism is introduced.

The checked importer applies the same adaptation to original TypeScript,
emitted ESM and the runtime bundle. The original plugin-development Skill's
discovery reference explains the new inputs. Callers that previously expected
all schemas from a no-input query must paginate names and select exact Tools.

## Verification and remaining work

The focused runtime suite passes 15 cases, including existing temporary-plugin
and Skill-resource behavior. The new cases cover all 63 visible Tools through
67 directory/exact queries, with the largest complete result at 5,445 characters.
Each selected definition is compared with the complete original schema. Scope
shadowing, private visibility, withdrawal and invalid-input recovery pass. An
actual Agent loop with scripted model decisions inspects the `read` schema,
uses its reported parameters to read independent file data and retains the exact
schema in a later request after original pruning. Focused runtime types pass.

The shared native file-reader scenario now traverses Tool names, inspects the
exact `read` schema, reads independent data through that Tool and checks that the
complete schema survives in subsequent model context. It retains the existing
Skill, Host/Client discovery, approval, refresh, source saving and cleanup checks
and deadlines. Both source and independently installed graphical executions
pass; their actual launch paths and screenshots are reviewed.

The first importer run refused a source-only TypeScript assertion not handled
by its checked replacement; its error remains retained. A later import from the
local upstream checkout exposed 33 unrelated pre-existing Client build artifact
differences despite the same source revision. That input was rejected. Reimport
from the retained independent upstream baseline leaves exactly five expected
records changed: three Tool provider forms, the Skill discovery reference and
the versioned SDK build manifest. Original upstream source hashes remain intact.

Production build passes with the retained upstream baseline in
`build-retained.log`. Both retained independent upstream builds reproduce all
5,097 import records; `import-review.json` records the exact five changes and
unchanged upstream source hashes. The final `checks.json` records 15 passing
runtime cases, runtime/scenario types and import/API/shell/Slot gates. This uses
previously built upstream inputs and does not claim a new upstream compilation.

Matching runtime/SDK preparation passes, including offline installation and
external executable startup. The independent SDK consumer creates and builds
an author project, then upgrades an actual dev.34 author project to dev.35.
`delivery-preparation.json` and `sdk-consumption.log` retain those results.

The frozen source copy passes all ten independent installation, build, type and
catalog checks. All 6,714 selected source files and executable modes remain
exact; all 6,305 non-cache application inputs match the main build. Only three
explicitly identified, unshipped TypeScript incremental caches are excluded
from that comparison. The 235 runtime and 106 SDK package archives match the
independent source: 5,581 runtime and 2,024 SDK non-manifest files, with source
manifest fields checked after ordinary workspace resolution. Both distributions
retain all 15 original foundation declaration maps and omit the three caches.
`source-comparison-review.json` and `package-comparison.json` record this scope.

The older dev.32 full qualifier was intentionally superseded after this
candidate's independent build, runtime and SDK checks passed. It retains 43
source, 36 installed and 34 portable passes, one interrupted portable case and
the unexecuted later stages. Both dependent native queues refused the failed
prerequisite without starting a graphical run. Their original reports remain
unchanged. `delivery-transition.json` records the reason and confirms that
the earlier coordinator and queues exited before direct dev.35 acceptance.

Both direct native journeys pass. Each discovers all 63 Tool names, inspects
the complete 868-character `read` schema, reads independently generated data,
and retains the schema in the following request. The original Skill/reference,
workspace contract, approval, no-model refresh, exact pending-source draft and
Stop cleanup assertions also pass. The managed journey relaunches the actual
separately installed desktop before those checks. `source-review.json` and
`managed-review.json` record launch identities, evidence hashes and inspected
screenshots. The screenshots retain the existing terminal color-environment
warning; they do not establish clean terminal output or exhaustive UI polish.

The real-model follow-up launcher preserves attempt-08's provider configuration,
process lifetime and the unchanged task driver. `model-preparation-review.json`
verifies those inputs and requires the native launch/screenshot reviews before
execution. Input readiness is not a model-quality result. Package-carrier
delivery and complete dev.35 release qualification remain pending. The prepared default remains
dev.20. Real-model creation/use/repair/save/restart, public delivery and every
remaining requirement in [Product completion](09-product-completion.md) remain
open; scripted decisions do not establish model authoring quality.

The dev.35 real-model follow-up passes its adapter probe but fails creation.
Two model requests load the complete 4,588-character Skill and ask where the
named task file is located; the full Skill remains exact in the second request.
No file read, plugin definition or view occurs before the four-minute deadline.
The original question UI correctly waits for an answer, and the test does not
answer automatically. Later stages and the second task do not run. The reviewed
screenshot, original failure and confirmed provider cleanup remain in
`.artifacts/qwen35-model-evaluation/attempt-09/review.json`. Tool-schema lookup
is not exercised in that attempt. [Workspace Agent working guidance](172-workspace-agent-guidance.md)
records the subsequent prompt correction without attributing the entire failure
to one instruction or changing the runtime or original acceptance.
