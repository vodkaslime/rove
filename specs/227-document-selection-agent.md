# Document selection Agent

Date: 2026-12-11. Status: scoped native implementation, deterministic Linux and approved-cloud verification complete; full editor program incomplete.

This increment advances A01 in [the complete editor program](199-document-editor-program.md).
It uses the reviewed document changes from [spec 226](226-structured-document-proposals.md).
It does not establish general Notion/Obsidian parity or complete the other layers.

## Experience

Selecting text in a native document adds **Ask Agent** to the existing floating
formatting toolbar. A contextual dialog shows the captured text, an action and
optional instructions. Actions are improve writing, shorten, summarize, translate,
explain and custom instructions. Translate and custom require instructions. The
dialog explicitly states that selected content goes to the configured Agent and
that edits require review. It adds no permanent toolbar row.

A pending request uses the document footer. Editable results use the existing
**Review changes** window with before/after documents, accept/reject and complete
undo. Explanations and unchanged results have a readable response dialog. Errors
remain accessible from the footer. Once a proposal owns an editable result, the
footer does not retain a redundant request-dismiss button.

Acceptance uses ordinary local autosave. Rejection, explanations and unchanged
results never edit the document. **Dismiss selection request** withdraws the
editor request; it deliberately does not claim to cancel the shared conversation.
**Cancel task** in the original conversation stops its Agent execution. Both
paths prevent a late selection response from applying content.

## Original services and lifecycle

The Client prepares the currently selected ordinary conversation in the same
workspace. It uses the original scoped `conversation.send()` service. The
existing original provider selection, credentials, authorization, conversation
queue, Agent and tool dispatcher remain authoritative. There is no direct model
API call, replacement inference runtime, generated-plugin requirement or new
transport. The original Inspect contract remains read-only.

The module's existing private Client-to-Host RPC registers a short-lived selection
request. The built-in `document_selection_result` tool can return a response only
for that request's exact conversation and workspace. Its result is a suggestion,
never a disk write. Client polling materializes valid replacements through the
same document-proposal owner as independent module edits.

The Host mailbox accepts at most 64 pending requests, expires them after 30
minutes and withdraws each module owner's requests on stop. Requests and results
are bounded, validated, cloned JSON; unexpected fields and duplicate/missing
passage IDs fail. Matching duplicate tool results are idempotent; conflicting
second answers are refused. Selection text is quoted data in the Agent prompt.
No credential is included in a selection request or persisted by this feature.

The Client owns each request across document-view changes. Stop drains admission
and polling work, clears timers/subscriptions and removes Host ownership. It does
not replace `window.rove.client.onStopping` or cancel unrelated conversation work.
Pending suggestions and response state are not persisted across module/app stop;
accepted document content is saved normally.

## Selection fidelity

A request captures the native instance, document, epoch, revision and immutable
ProseMirror state. It includes up to 100 selected text passages and 65,536 UTF-16
code units. Passages split at text-block and inline-atom boundaries, including
separate table cells. Unselected text, block structure, images, formulas and opaque
provider data remain outside the model's replacement surface.

Replacements are plain text with exactly the captured passage IDs. A detached
transaction modifies only selected ranges, from last to first, and emits stable-ID
content updates for changed blocks. It preserves marks common to an entire
rewritten passage, including complete non-inclusive links; it never spreads a
link that covered only part of the passage. Mixed styling inside a rewritten
passage can be simplified to its common marks. Unchanged passages retain all
original inline styling. Review exposes the resulting document before acceptance.

Typing or document replacement invalidates an editable result. Acceptance also
rechecks disk through the original guarded-write path. An explanation describes
the captured selection and is read-only. A finished conversation is checked
against the mailbox again before reporting a missing response, covering a result
published between polling and the terminal session snapshot.

## Verification ledger

- `document-agent-desktop-01.log`: reproduced an actual startup failure: the
  tool's nested parameter schema used JSON Schema's `required` array instead of
  the original value-schema DSL. `-02.log` caught its mandatory explicit
  `additionalProperties` declaration. Both are fixed; passing type checks were
  not treated as evidence that the application started.
- `document-agent-desktop-03.log`: exposed the action selector's ambiguous
  accessible label. The control now has an explicit localized name.
- `document-agent-desktop-04.log`: exposed a scoped-service access error. The
  bridge now follows the original conversation consumers' scoped `get()` access.
- `document-agent-desktop-05.log`: fixture incorrectly chose a later injected
  context message instead of the editor's user request. The fixture now locates
  the request-bearing user message.
- `document-agent-desktop-06.log`: partial rewrite, full undo and cross-block
  translation/rejection pass; the table fixture used a wrong cell selector.
- `document-agent-desktop-07.log`: complete deterministic desktop journey passes
  on source build 05. Checks include real original tool invocation, reviewed
  partial edits, marks, images/opaque blocks, cross-block translation, table-cell
  boundaries, explanation, stale typing, dismissal, original Agent cancellation,
  no-result failure, module stop/re-enable, restart, file/asset bytes and actual
  520-pixel Chinese/light geometry.
- `document-agent-desktop-08.log`: strengthened journey passes on final build 06,
  adding shorten, summarize, custom instruction validation and unchanged results.
  Build 06 also removes the redundant completed-request footer button.
- `document-agent-domain-04.log`: 11 focused tests pass, including malformed and
  oversized payloads, owner isolation, result cloning, marks/atoms/outside-text
  preservation, admission/dismissal/stop races and the original desktop plugin
  composition/schema compiler/tool execution pipeline.
- `document-agent-all-domain-01.log`: all 183 editor tests pass on build 05 source;
  subsequent product change is the completed-request footer presentation only.
- `document-agent-host-routes.log`: original bounded-file and guarded-write Host
  route passes on build 06.
- Renderer/Host types pass in `document-agent-types-05.log` and
  `document-agent-host-types-05.log`. Scenario/domain types pass in
  `document-agent-test-types-final.log`. Cloud scenario types pass separately.
- `document-agent-locale-final.log`: 1,935 EN/ZH messages and 200 owned source
  files pass. Original Harness integrity, API freshness, 73 Slot contracts and
  Slot tests pass in the `document-agent-{integrity,api,slots}-01.log` and
  `document-agent-slot-tests.log` records.
- Dark selection and actual 520-pixel Chinese/light response screenshots under
  `.artifacts/document-selection-desktop/` were visually reviewed. The scoped
  dialogs fit; the wider editor/workspace quality requirements remain open.

- `document-agent-cloud-01.log` and the corresponding run directory: all three
  real-model desktop repetitions pass on final build 06, with zero retries.
  Each repetition uses the approved `gpt-6-astra`, `xhigh`, original Responses
  provider configuration and its environment credential. Each performs rewrite,
  cross-block Simplified Chinese translation and explanation through the actual
  `document_selection_result` tool, with six durable model requests per repetition
  (18 total). Separate temporary profiles/workspaces preserve the daily profile.
- Cloud evidence includes exact request/session records, before/after screenshots,
  accepted documents and readable model responses. Reviewed outputs are concise
  English rewrites, fact-preserving Chinese translations retaining 42, and brief
  accurate explanations of local terminal output. Prefix/suffix outside the
  rewrite selection, bold styling, images, opaque blocks and metadata remain
  unchanged. Files stay unchanged before accept and after reject; complete undo
  restores the original content. The original asset bytes remain exact.
- `document-agent-cloud-types-final.log` passes the live-scenario type check.
  No model key is persisted; captured text evidence is redacted by the existing
  cloud-test helpers. No frozen/prepared runtime or daily profile was changed.

All ten affected serial desktop regressions pass on build 06 in
`document-agent-regressions-01.log`: media, independent proposals/Inspect,
same-note panes, canonical source, all four writing/clipboard/table/search
journeys, built-in editor settings and companion module composition.

A subsequent source review removed the redundant full `DocumentRead` snapshot
from the Client proposal request. It now supplies only the four target fields,
summary and operations. Otherwise a valid document close to 16 MiB could exceed
the request-validation bound when its selected change was small. The new near-limit
regression and all 12 focused tests pass in `document-agent-domain-final.log`.
Final source build 07 succeeds (`document-agent-build-07.log`). All 184 editor
tests pass on the final source (`document-agent-all-domain-final.log`), and both
the strengthened selection journey and independent proposal/Inspect journey pass
on build 07 (`document-agent-desktop-final.log`). Renderer and domain/scenario
types also pass on the final source in `document-agent-types-07.log` and
`document-agent-test-types-07.log`. The cloud/provider path is unchanged from the three passing
build-06 repetitions. The cloud examples establish the
recorded provider/workflow behavior, not broad model writing quality.

## Remaining full-program work

This entry targets native structured documents, not ordinary Markdown selections.
It does not implement inline tracked changes, automatic rebase, persisted pending
Agent responses, selected non-text media interpretation or arbitrary structured
rewrites of whole blocks. Provider-neutral accessibility, OS IME, large-document
performance and wider actual-model writing quality remain qualification work.
Custom module blocks, editor extension points, structured terminal/live blocks,
reference transclusion, broader Markdown parity, synchronization, publication and
collaboration remain in the unchanged three-layer program.
