# Complete authoring Skill resources

The bundled plugin-development Skill rendered 22,073 characters through the
original Skill tool. The original result pruner retained 5,159 characters,
omitting the execution environment, service access, cleanup, timers, Events,
Client UI, private RPC and repair sections. This is a reproduced documentation
delivery defect. It is not established as the cause of the failed real-model
module journeys.

## Delivery through existing tools

Development source `0.1.0-alpha.10-dev.33` uses the checked Harness importer to
divide the adapted upstream guide into an entry and five references:

| Resource | Instructions |
| --- | --- |
| `SKILL.md` | Original introduction, workflow and execution environment, followed by reference navigation. |
| `references/discovery.md` | Tool usage, platform selection and Provider navigation. |
| `references/runtime.md` | Service access, owned effects, timers and Events. |
| `references/client-ui.md` | Slot registration, Settings, page data, cards, overlays and styling. |
| `references/host-client.md` | Private RPC, dynamic Tools and live-data boundaries. |
| `references/lifecycle.md` | Version identity, approval, updates, rollback, modification and repair. |

Every complete adapted upstream section occurs exactly once. Examples and
execution rules retain their original content. The importer refuses missing,
duplicate or unassigned sections. The original Skill provider supplies the
installed resource directory, and its ordinary `read` tool opens each selected
reference. This changes packaged documentation, not the Skill API, evaluator,
inspection contracts, pruning policy or approval flow.

Read only the references needed for the task. Each complete result fits the
existing per-result budget; this does not make the combined conversation exempt
from normal context compaction. The root guide always includes the JavaScript
function-body requirement, a returned Plugin example and the no-JSX rule.

## Evidence and remaining work

Evidence is retained in `.artifacts/authoring-skill-resources/`:

- `baseline.json`, `baseline-full.txt` and `baseline-retained.txt` reproduce
  the missing sections through the actual bundled Skill and original pruner.
- `content-preservation.json` verifies all 18 original sections across the six
  resources. The entry is 4,543 characters and the largest reference is 5,289.
- `import-review.json` reproduces all 5,097 records from both retained
  independent upstream builds. Only the guide, its five references and the
  versioned build manifest change. Original source hashes are retained; the
  references all identify the same original upstream `SKILL.md` content hash.
- `runtime-tests.log` passes four cases: complete entry/reference reads,
  subsequent model-request retention of the selected repair instructions, and
  existing Skill visibility, invalidation and durable-context behavior. All
  six actual tool results fit the unchanged pruner; the largest is 5,857
  characters. These use scripted model decisions.
- Production build and focused runtime/desktop-scenario types pass. The desktop
  file-reader scenario now reads the installed Runtime, Client UI and Host/Client
  references and requires their complete results in a subsequent model request
  before its existing approval, refresh and cleanup assertions.

The initial regression tried to retain all references simultaneously through
a later turn in a 32k context. Original semantic compaction removed the entry;
its failure and diagnostic logs remain retained. That observation does not
show per-result truncation. The final checks separately cover every complete
tool result and a task-selected reference in subsequent model context, matching
the documented selective-reading workflow. No context or pruning limits were
changed.

`delivery-preparation.json` passes matching 235-package runtime preparation,
SDK packing, independent author creation/build and a dev.32 author upgrade.
All 6,306 frozen application inputs remain unchanged. The packed-resource
review checks all six Skill resources byte-for-byte in the prepared runtime.
Native and installed/package journeys and real-model follow-up remain required.
The dev.32 full qualifier was intentionally superseded with its original
interrupted reports retained. Current delivery is consolidated on dev.35,
which retains these resources and passes source and independently installed
authoring/discovery journeys. Those results qualify the tested successor,
not a separate dev.33 release. The prepared default remains dev.20.

The available `DEEPSEEK_API_KEY` still returns HTTP 401 on the provider's model
directory. The retained local-model failures remain failures. Successful
creation, use, repair, saving and restart, public delivery, hosted CI and native
macOS/Windows qualification remain open under the full product plan.

A separate audit of Rove's existing `module_api` tool reproduces another
oversized authoring result: 15,558 characters become 5,159 after original
pruning. `module-api-audit.json` and the full/retained text preserve that
observation. The Skill restructuring does not change this separate tool.
[Complete module authoring guidance](170-module-authoring-guide.md) addresses
that separate output in dev.34 while retaining the original execution and
discovery owners. Its matching delivery and real-model qualification remain open.
