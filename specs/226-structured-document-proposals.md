# Structured document APIs and reviewed module edits

Date: 2026-12-11. Status: scoped implementation and Linux verification complete; full program incomplete.

This increment advances A02 and supplies review/undo foundations for A01 in
[the full document program](199-document-editor-program.md). It does not implement
selection Agent actions, third-party block registration, live terminal blocks,
synchronization or collaboration. The three-layer program remains incomplete.

## Experience

An enabled Client module can read a loaded structured document and propose named
changes to its title, tags, properties and stable-ID blocks. A proposal changes
neither the editing buffer nor its disk file. The document footer gains a compact
**Review changes** action; **Document actions → Review proposed changes** opens the
same review. No permanent extra toolbar is added.

The review shows readable before/after documents, including formatting, tables,
local images, captions, properties and preserved unknown blocks. It uses read-only
instances of the same maintained BlockNote schema, not live editing peers. Dark
and light themes use the document's existing styles. Narrow windows stack the two
versions vertically. Several pending proposals can be selected in one review.

**Accept changes** revalidates the target and disk, applies the complete document
through the existing buffer owner, synchronizes its panes and schedules ordinary
local autosave. **Reject proposal** discards only the suggestion. **Undo accepted
changes** restores body, title and metadata together before any subsequent edit.
Ordinary body undo remains available in the editing engine; it does not substitute
for the explicit complete-document undo receipt.

Local typing, external changes or replaced module/document identities invalidate
old proposals. Their original review stays readable, with acceptance disabled.
Pending saves, imports, source drafts, organization and conflicts require resolution
before acceptance. Accepted content survives ordinary saving/restart. Pending
proposals and live undo receipts are deliberately not persisted across module stop
or application restart.

## Original runtime and public contract

Client provider **RoveEditor**, contract version **4**, retains all existing source
buffer methods and Settings behavior. Original Inspect exposes only read methods:

- `contract({})`
- `listDocuments({ workspaceId })`
- `readDocument({ editorId, documentId? })`

Trusted Client modules inject the existing `roveEditor` Cordis capability:

```js
const current = ctx.roveEditor.readDocument(editorId, documentId)
const proposal = ctx.roveEditor.proposeDocumentEdit(editorId, {
  instanceId: current.instanceId,
  documentId: current.documentId,
  epoch: current.epoch,
  revision: current.revision,
  summary: 'Clarify the introduction',
  operations: [{
    kind: 'update',
    id: 'intro-block-id',
    content: [{ type: 'text', text: 'Reviewed wording.', styles: {} }],
  }],
})
// The editor now offers a human-readable review. Creating it changes no file.
```

`listDocumentProposals`, `acceptDocumentEdit`, `rejectDocumentEdit` and
`undoDocumentEdit` are Client service methods. Accept returns a receipt containing
all target fields and `proposalId`. Complete undo requires that receipt's revision
to remain current. These trusted service methods are not a permission sandbox;
the existing Harness authorization and module lifecycle still apply.

Supported ordered operations:

| Operation | Behavior |
| --- | --- |
| `title` | Replace the document title |
| `tags` | Replace the tag array |
| `properties` | Merge named JSON values and explicitly remove keys |
| `update` | Update a stable block ID; optionally change type, merge/remove props or replace content |
| `insert` | Insert complete blocks with fresh unique IDs |
| `remove` | Remove selected roots, avoiding double-removal of selected descendants |
| `move` | Move selected roots in document order, retaining their IDs and descendants |

For insert/move, omitted or null `parent` selects the document root. Omitted
`after` appends; null prepends; a string must identify a sibling in the destination.
Cycles, missing IDs and invalid anchors fail without partially changing the input.
Unmentioned and opaque document/block fields remain intact. Caller-owned input and
returned snapshots cannot mutate the stored proposal.

All data passes a bounded lossless-JSON check: no undefined/nonfinite values,
cycles, getters, symbols, hidden object properties or sparse/decorated arrays.
The existing 16 MiB document limit applies. One proposal contains at most 1,000
operations; each live session retains at most eight pending proposals and 64 MiB
of serialized before/after/operation data. The renderer validates known content
against the maintained schema even before an editing canvas exists.

`instanceId` identifies the native document session and must come from
`readDocument`, not from a source-buffer snapshot. `epoch` protects replacement
and reopening; `revision` protects local changes. Autosave-only updates to
`updatedAt` and the disk version do not invalidate an otherwise unchanged target.
Acceptance reads disk again, then rechecks the live target. The original guarded
filesystem save remains the final boundary against a subsequent outside writer.
This is not an atomic transaction with arbitrary external applications.

Existing module disposal drains in-flight acceptance/undo and clears pending
proposals. No global `window.rove.client.onStopping` hook, private-RPC direction,
filesystem provider, Settings storage or Cordis runtime is replaced.

## Verification ledger

- `document-proposals-domain-01.log`: six tests pass; one exposes an existing
  explicit-review bug. A same-version disk read was treated as an outside change
  when local typing was dirty, blocking its normal save. `reviewExternal` now
  reports unchanged disk versions as unchanged to the existing observer.
- `document-proposals-domain-02.log`: all seven initial tests pass after that fix.
- `document-proposals-domain-03.log`: all nine focused tests pass, additionally
  covering ordinary autosave timestamps, complete undo after subsequent typing,
  pending-capacity limits, public snapshot ownership and competing acceptance.
- `document-proposals-all-domain-final.log`: all 172 editor tests pass on the
  current product source.
- `document-proposals-build-02.log`: source desktop build succeeds, including
  preview typography and loaded-document-only discovery. Existing bundle-size
  warnings remain.
- Desktop attempts 01–04 retain fixture failures: duplicated block wrapper
  selection, an obsolete Agent button name, missing explicit reactivation of the
  saved companion after restart, and a saved-module selector used for the built-in
  package. Each failure occurs after the preceding assertions, but none is a
  passing full journey. Attempt 04 also exposed that the native minimum width
  prevented a nominal 520-pixel resize; the fixture now lowers the native minimum
  and asserts the actual renderer width before claiming narrow-window evidence.

- `document-proposals-desktop-05.log`: the complete independent-module Linux
  journey passes on build 02. It checks real decoded images, rich previews,
  accepted/rejected/stale proposals, local file bytes, two-pane rendering, full
  metadata/body undo, stale receipt refusal, restart, module stop/re-enable,
  invalid rich-block rejection, original Inspect contract/list/read queries,
  original attachment bytes, and Chinese/light presentation at an asserted
  actual 520-pixel renderer width.
- Final dark/wide and Chinese/light/narrow screenshots in
  `.artifacts/document-proposals-desktop/` were visually reviewed. The earlier
  unstyled callout in the preview now uses the existing document page styling.
- `document-proposals-host-routes.log`: the original Harness editor Host-route
  journey passes, including bounded reads and version-guarded file behavior.
- Renderer, Host, focused domain and desktop-scenario types pass in
  `document-proposals-types-final.log`, `document-proposals-host-types.log`,
  `document-proposals-domain-types-final.log` and
  `document-proposals-scenario-types-final-02.log`.
- `document-proposals-locale-01.log`: all 1,892 EN/ZH messages and 196 owned source
  files pass locale checks. Original integrity, API freshness and 73 Slot contracts
  pass; the three Slot tests also pass. The original Harness check retains all
  5,099 files at `b2e3b2a0125854567a4a5fcba75782e42fe84901`, and the shell check
  retains eight files at `c4453f8ea430795f941c1b2ff6c9321135a74a02`.

`document-proposals-regressions-01.log` passes all nine affected serial Linux
journeys on final build 02: outside refresh, reviewed merge, local multimedia,
module proposals, metadata/reuse, shared panes, canonical source, built-in editor
and companion editor modules. All test/build processes completed normally. Tests
use temporary workspaces and profiles; daily settings, prepared runtime and frozen
release inputs remain unchanged.
The desktop scenario uses a separately authored saved Client module through the
original activation path. Its deterministic model fixture only exercises the
original Inspect tools; it makes no real-model inference request and does not
qualify selection Agent behavior.

## Remaining boundaries

- Native structured documents only; ordinary Markdown continues through its exact
  source-buffer API. Read discovery covers loaded buffers, not arbitrary unopened
  files or a new indexing service.
- Review presents complete before/after documents, not inline tracked changes or
  an automatic rebase. Stale proposals must be regenerated.
- Pending proposals and complete undo receipts are scoped to the live module.
  Existing saved version history remains the durable recovery mechanism.
- Cross-block text selections, approved-cloud Agent operations, module-defined
  blocks, richer extension points and broader performance/accessibility acceptance
  remain in the full program.
