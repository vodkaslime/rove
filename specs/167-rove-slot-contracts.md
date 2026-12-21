# Rove Slot contracts

The original Client inspection provider could discover Rove's live Slots but
had no static catalog entry for them. The retained dev.31 real-model attempt
receives complete `catalog` fields for `main` and `rightbar`, then receives
`rove.workspace` with only its name, kind, scope, owner and occupants. This
establishes a missing application contract, not the cause of the whole failed
authoring task.

## Original generator integration

Development source `0.1.0-alpha.10-dev.32` imports Harness's original
`scripts/gen-client-catalog.ts` and `scripts/slot-walk.ts` as build tooling.
Only source globs, helper/output locations and maintenance instructions are
adapted. The scanner reads flat Rove packages, application Client and renderer
sources, and imported package sources. Original validation, registration
options, owner and framework props, replacement notes, minimal examples and
per-entry budgets remain unchanged.

The generated catalog retains all 61 prior keys and adds ten integration
contracts: `layout.frame`, `rove.frame.content`, `rove.terminal.workspace`,
`rove.workspace`, `rove.terminal.toolbar`, `rove.header.actions`,
`rove.sidebar.actions`, `rove.status`, `rove.settings` and
`rove.workspace.directoryFlow`. Their owning declarations document the
intended contribution and availability. Terminal and frame replacements expose
exported owner props with field documentation.

The existing runner's source catalog, emitted module and Client bundle receive
the same generated data. `pnpm generate:slots` regenerates these artifacts and
records their imported hashes while preserving original upstream hashes.
`pnpm verify:slots` and the desktop build reject stale artifacts. Independent
Harness import candidates copy and hash the Rove source inputs as well as the
importer; the CI path filters include those inputs.

This changes compile-time discovery data. The original provider still checks
live availability, and its evaluator, registration, approval, RPC and cleanup
mechanisms remain unchanged. A catalog entry does not make an unmounted Slot
available. Original one-level owner-type expansion and referenced type names
remain; this does not introduce a general transitive type browser.

## Verification and delivery

Evidence is retained under `.artifacts/rove-slot-contracts/`:

- `baseline.json` and `baseline-slot-catalog.ts` retain the observed gap.
- `import-review.json` reproduces all 5,062 records from both retained
  independent upstream builds, including four added build-tool files. Six
  existing records change: the versioned build manifest, two directory-flow
  declaration files and the three Slot catalog artifacts. Original source
  hashes remain. No new upstream compilation is claimed.
- The catalog tests cover actual application declarations and all three
  artifacts, admitted source roots, excluded test/build roots, and original
  refusal of undocumented, missing-owner and duplicate declarations.
- The existing Slot discovery regression queries every new contract through
  the original tool renderer and pruner and checks withdrawal. The existing
  desktop file-reader journey additionally requires the exact loaded Skill
  query to return workspace registration details and retain them in the next
  model request, before its original approval, file refresh and Stop checks.

`checks.json` records the passing production build, desktop/scenario types,
eight related runtime cases and API/import/shell/Slot gates. The subsequent
`freshness-tests.log` passes all three catalog cases, including actual stale
source and emitted/bundle rejection. The original tool/pruner retains all ten
new contracts; the largest Slot query in this regression is 4,123 characters.
`catalog-review.json` verifies all prior descriptions, registration options and
examples are retained, the scanner source is unchanged, and the Client bundle
diff outside the catalog array is empty.

`delivery-preparation.json` passes matching 235-package runtime preparation,
SDK packing, independent author creation/build and the dev.31-to-dev.32 author
upgrade. All 6,297 application files remain unchanged during preparation.
`packed-catalog-review.json` verifies exact source, emitted module and Client
factory bytes inside the prepared runtime. The independent SDK retains its
106-package authoring closure; it does not ship the application Client runner.
The failed initial assumption about that SDK archive is retained separately.

[Complete source delivery](168-complete-source-delivery.md) subsequently adds
30 unchanged foundation maps to import provenance and Git selection. The
5,092-record import, independent source build and exact runtime/SDK package
comparison pass. Its frozen dev.32 source/driver now passes both native source
and independently installed desktop journeys. Each executes the exact query
from the loaded authoring Skill, requires the full `rove.workspace` description
and registration options, retains that response in a subsequent model request,
and passes original approval, independent file refresh, Stop cleanup and
terminal-identity checks. Actual launch identities and screenshots are reviewed
in `source-review.json` and `managed-review.json` under
`.artifacts/rove-source-delivery/`. Frozen inputs remain unchanged.

Both matching Linux packaging variants now pass exact contents and local
release staging/verification. The relocated manual-download portable and actual
configured AppImage also pass the same loaded-Skill, complete-contract,
approval, independent file refresh, Stop and terminal-identity journey.
`packaging-review.json` and `packaged-review.json` under the same evidence
directory record exact artifacts, launch identities and reviewed screenshots.
The complete dev.32 qualifier was intentionally superseded after 43 source,
36 installed and 34 portable cases passed. One portable case was interrupted;
later configured stages and the manual variant did not run. The original
reports remain retained in [Complete source delivery](168-complete-source-delivery.md).
Current complete release work belongs to dev.35, which retains these contracts.

The earlier dev.30 complete qualifier was intentionally superseded after its
43 source and 19 managed cases passed; its interrupted result remains retained
in [Host reference discovery](165-host-reference-discovery.md). It exited before
the new native journeys began. The prepared default remains dev.20. Complete
successor release, successful real-model creation, repair,
saving/restart, public distribution and the full product objective remain open.

## Real-model follow-up

The dev.32 Qwen3.5-9B precise-coding thinking-mode attempt passes its actual
adapter probe but fails the original four-minute creation phase. Ten model
requests and nine tool calls produce no plugin, draft or view. The model loads
the corrected Skill, reads the actual input file, selects the exact Host
Service and Client Slot method schemas, and queries `rove.workspace` with
nested input. Its complete 2,383-character response, including required `id`,
optional `label` and restoration guidance, reaches the next model request
unchanged. The Host lookup stops at its first service-directory page; no
filesystem member is selected.

The failure screenshot shows the original terminal and the Agent announcing
plugin creation, with no required view at the deadline. Refresh, repair,
saving/restart and the second task do not run. Application and frozen task
inputs remain unchanged; inference and owned step processes exit. Evidence
is retained under `.artifacts/qwen35-model-evaluation/attempt-07/review.json`.
This establishes delivery of the added documentation in an actual request,
not successful authoring or a proven cause for the whole failure. No retry or
deadline change is used.

One official non-thinking configuration comparison on the same frozen dev.32
application also fails the unchanged creation deadline. Five requests and seven
tool calls submit one definition, which the original parser rejects because its
Client source contains JSX. No plugin, draft or view is created. The complete
workspace Slot response is retained in both subsequent requests, and explicit
no-JSX/`React.createElement` instructions remain in all five requests. The
submitted source also uses uninspected APIs and a function declaration without
returning a Plugin; these are source observations, not later runtime failures.
The Agent acknowledges the syntax problem but submits no correction before
the deadline. The original input data, task driver, acceptance and application
remain unchanged. Inference and owned step processes exit normally.

The official configuration uses `enable_thinking: false`, temperature 0.7,
top-p 0.8, top-k 20, min-p 0 and presence penalty 1.5, with the same 32k context
and 8192-token output maximum. Selection and launcher comparison are recorded
in `.artifacts/rove-source-delivery/instruct-preparation-review.json`; only the
provider command and module description differ from the thinking launcher.
`.artifacts/qwen35-model-evaluation/attempt-08/review.json` retains the actual
failure and rejected source. Neither configuration qualifies creation or the
later repair/save/restart stages. These failures do not justify changing the
original plugin evaluator or blindly repeating either configuration.
