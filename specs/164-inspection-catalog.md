# Progressive inspection catalog

## Observed loss

The dev.28 Qwen3.5-9B precise-coding attempt receives an 11-provider Inspect
catalog rendered as 11,314 characters. The original tool-result pruner retains
5,159 characters and removes the Client `Slots` provider, including its `root`
input schema. Eight recorded model requests contain that reduced result. The
Agent repeats the no-input Slot query six times and defines no plugin before
the original four-minute deadline.

This loss is not established as the sole cause of failed creation: every
request still contains the native workspace query example. A separate real
model diagnostic through the unchanged native adapter successfully supplies
the exact nested `input` in both a minimal prompt and the retained failed
conversation. The application does not need a different tool transport or
plugin evaluator to carry that argument.

Evidence is retained in `.artifacts/inspection-catalog/observation.json` and
`.artifacts/qwen35-model-evaluation/inspection-input-probe-01/`. The failed
module journey remains a failure; these diagnostic calls create no module.

## Model-facing catalog

From `0.1.0-alpha.10-dev.29`, the original `cordis_inspect_list` tool separates
method discovery from complete method documentation:

- Without `method`, it returns provider identities and method names, with at
  most 20 methods per page. Pass `nextOffset` as `offset` to continue using the
  same filters. `totalMethods` counts matching methods, not providers.
- `platform` filters the directory. Add `provider` to browse that provider's
  methods; a provider ID requires its platform because both runtimes may use
  the same ID.
- Supply `platform`, `provider` and `method` together to receive that original
  method's complete description and input/output schemas, together with its
  provider description. Exact-method lookup does not accept an offset.
- Construct `cordis_inspect_query.input` from that returned input schema.
  Provider manifests describe inspection queries; they are distinct from the
  business-service contracts returned by those queries.

For example, read the Client Slot query contract with:

```json
{"platform":"client","provider":"Slots","method":"listSubTree"}
```

Then call `cordis_inspect_query` with the same selectors and
`input: {"root":"rove.workspace"}`. The normal call presentation identifies
the selected method as a schema inspection.

Each list operation reads the current original registry. There is no catalog
cache, retained snapshot or new provider registry. Directory offsets refer to
that live ordering; refresh discovery after composition changes. Very large
individual third-party method schemas remain subject to the original output
budget; this change does not guarantee arbitrary schema sizes.

## Compatibility and ownership

The no-argument tool result now contains names instead of complete manifests.
Consumers must follow pagination and select a method before reading its
schemas. The original `ctx.cordisInspect.list()` still returns complete
manifests. Query validation, Host/Client routing, registration/disposal,
Cordis lifetimes, plugin runners and authorization are unchanged.

The checked importer adapts source, emitted JavaScript, the original prompt
and the runtime bundle. Both retained independent upstream builds reproduce
the same 5,058 import records. No new upstream compilation is claimed. The
original dynamic-plugin Skill remains unchanged; the tool and original system
prompt describe the additional exact-method lookup.

## Verification and remaining work

The original application reproduces catalog pruning in a regression with an
independently registered multi-method provider. Focused checks cover paginated
discovery, complete schemas on both platforms, real provider queries,
ambiguous/invalid selectors, provider disposal and retention in subsequent
actual model requests under the original pruner. The first run also exposes
an obsolete copied-preset assertion expecting the previous full-manifest tool
result; its consumer assertion is updated without changing shared-registry or
Agent-scope requirements.

The initial native scenario successfully discovers exact Client contracts but
its new late assertion fails after normal conversation compaction summarizes
an older Slot result. Persisted requests retain the exact 1,203-character
schema through requests 4–22; request 23 follows compaction. The revised
scenario checks retention when the schema is subsequently consumed, while
retaining its original registration-contract assertion, runtime policies and
deadline. The first failure and profile remain preserved.

Production build, separate Host/source and desktop scenario types, API/import
checks and 23 distinct focused runtime cases pass. The three catalog cases
also pass after the final call-presentation change. The native scenario passes
with the original deadline: its complete directory occupies 1,983 characters,
the exact Slot schema 1,203, and the exact Client Service schema 1,641. Actual
model requests retain the selected schema before ordinary compaction. Native
call presentation, exact query routing, source definition, approval, live
interaction, stop cleanup and terminal identity pass; the source screenshot
and actual application receipt are reviewed.

Matching runtime/SDK preparation, independent SDK consumption and the dev.28
author-workspace upgrade pass. The SDK archive checksum and application/SDK
versions are verified. A separate managed journey closes the source bootstrap
and relaunches the independently installed dev.29 desktop entry. It passes the
same discovery, approval, interaction, cleanup and retained-terminal assertions;
its directory and exact schemas have the same sizes as the source results.
The actual launch receipt and counter screenshot are reviewed. Evidence is in
`.artifacts/inspection-catalog/delivery-preparation-review.json` and
`managed-review.json` in that directory.

Matching packaged delivery and complete release qualification remain open.
Successful real-model creation, repair, saving and restart remain unqualified.
The prepared default stays dev.20, and every requirement in
[Product completion](09-product-completion.md) remains active.

## Real-model follow-up

The unchanged-task dev.29 Qwen3.5-9B precise-coding attempt passes the actual
adapter probe but fails the original four-minute creation deadline. Seven
model requests and nine tool calls produce no plugin, draft or workspace view.
Refresh, repair, saving/restart and the second task remain unexecuted.

The new Host and Client provider directories occupy 1,083 and 1,235 characters.
Both remain exact in every subsequent request carrying their results, including
the Client Slot provider and schema-lookup guidance. The model does not request
an exact method schema. It reads task data, queries the original Host Service
catalog and Client Slot/Builtin providers, then requests the nonexistent
`workspaceFile` service before looking up `fs`.

That original Host `Service.listService` path still exposes oversized reference
data: its 64,443-character directory becomes 5,159 characters and loses the `fs`
entry. Its exact 14,949-character filesystem contract also becomes 5,159
characters, losing `readText`. The earlier `RoveRuntime` and Client Service
adaptations do not cover this Host reference provider. This is a remaining
discovery defect, not an established single cause of the failed module task.

The failure screenshot, seven recorded requests and original assertions are
retained in `.artifacts/qwen35-model-evaluation/attempt-04/`; `review.json`
records the outcome. Request comparisons are retained in
`.artifacts/inspection-catalog/real-model-catalog-observation.json`. Application
and frozen-driver inputs remain unchanged, and the inference and owned step
processes have exited. No retry or acceptance changes were made.
