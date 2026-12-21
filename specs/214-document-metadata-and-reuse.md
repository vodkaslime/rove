# Document metadata and reusable content

Date: 2026-12-11. Status: scoped Linux desktop workflow, final keyboard-insertion
check and the 27-journey related regression verified.
The full [editor program](199-document-editor-program.md) remains active.

## Product workflow

A compact **Document properties** disclosure below the title contains tags and
native text, number and checkbox properties. Valid value changes use the same
buffer, guarded autosave, recovery and local history as the document body.
Property names can be changed on Enter or blur. Duplicate names are rejected.
Structured JSON values remain readable and intact; advanced editing uses the
existing canonical source dialog. Reading mode disables metadata changes.

Metadata has its own bounded undo/redo history. Consecutive typing in the same
field is grouped. Undo changes only tags and properties, preserving later body
and title edits. A different metadata baseline invalidates stale undo and updates.
This history is scoped to the open document lifetime; durable document history
remains the existing repository history. Values persist across restart.

**Save as template** captures a document, including tags, properties, rich blocks,
local attachment references and opaque provider data. **New from template** opens
a searchable picker, previews readable text and creates an independent document.
Template changes affect future uses. Existing instances remain independent.

**Save as fragment** in the block menu captures selected root blocks and their
nested content once. **Insert fragment** is available from the document menu and
slash insertion. It inserts at the retained block anchor, enters ordinary editor
undo history and preserves formatting, local attachments and unknown block data.

The picker provides **Edit reusable content**. Templates and fragments are normal
local documents marked with optional `reuse: "template" | "fragment"` metadata;
they use the same editor, rename/move, history, trash/restore and portable export.
The library identifies their kind and filters by content type. Full-text search
includes property names/values; property-name/value and tag filters support reuse
and discovery. No separate template database, module runtime, project or task
management layer is introduced.

## Identity, ownership and concurrency

Capturing reusable content and using it allocate fresh structural block IDs.
Real inline self-links, including table cells and nested blocks, are remapped to
the copied identities. A fragment's links to uncaptured source blocks retain the
original target. Opaque provider fields and ordinary attachment references are
not interpreted as structural identities. The original Host assigns the final
new document ID and timestamps.

Local assets remain immutable workspace files. Capturing requires the existing
upload owner to finish and refuses pending canonical source drafts. Preview/use
checks the reusable file version. Inserting also checks the destination document,
editing generation, revision, pane, reading state and retained anchor after the
asynchronous read. A stale operation is refused instead of mutating another note.
Block schema validation precedes insertion. No model is required.

## Evidence

The domain suite exercises identity/reference remapping, opaque data preservation,
selected-root capture, independent template instances, metadata autosave during an
in-flight write, field undo/redo without reverting body edits, stale metadata,
search and original filesystem move/trash/restore.

- `document-reuse-tests-02.log`: initial fixture omitted the original filesystem
  policy callback for native file organization; its policy denial is retained.
- `document-reuse-tests-03.log`: 79 editor tests pass after providing the original
  runtime policy, without changing the policy or production authorization path.
- `document-reuse-desktop-01.log`: metadata and template capture pass; the picker
  fixture incorrectly requests a textbox for a native searchbox. The fixture now
  uses the actual accessibility role.
- `document-reuse-desktop-02.log`: complete initial desktop journey passes on
  build 02, with metadata, template instances, text fragments, restart and queries.
- `document-reuse-desktop-03.log`: adding a second fixture changes the initial
  library order; the test edits the wrong fixture and fails its original-file
  assertion. The test now explicitly selects the original document in the switcher.
- `document-reuse-desktop-04.log`: the expanded journey passes on the same build,
  adding property rename/undo, actual image and opaque-block insertion/undo,
  unchanged attachment bytes and stale destination refusal after an external write.
- `document-reuse-desktop-05.log`: slash-menu insertion completes, but the added
  disk-content assertion calls `includes` on an absent image content field. The
  assertion now treats missing inline content as empty while still requiring the
  exact number of inserted rich-text paragraphs.
- `document-reuse-desktop-06.log`: the complete final journey passes, including
  real `/fragment` keyboard insertion, rich-text disk content, all earlier media,
  stale-version, property, template and restart checks. No product source changed
  after build 02.
- Renderer type checks before rebuilding Runtime see stale generated locale
  declarations. The root no-project `tsc` command is not the editor gate; use the
  explicit renderer, editor Host and scenario projects.

English/dark and Chinese/light/narrow screenshots were visually inspected. Native
property rows and the picker are usable in the exercised layouts; crowded narrow
document tabs remain a separate usability gap. The broad regression passes all
27 journeys on build 02. A final targeted run qualifies the added slash-menu
keyboard assertions on the same product source.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-reuse-tests-03.log` | 79 editor tests pass |
| `.artifacts/document-reuse-desktop-04.log` | Expanded Linux metadata/template/fragment workflow passes on build 02 |
| `.artifacts/document-reuse-desktop-06.log` | Final expanded journey passes with actual slash-menu insertion and exact saved rich-text assertions |
| `.artifacts/document-reuse-regressions-01.log` | 27/27 serial Linux desktop journeys pass across documents, metadata/reuse, media, links, reading, portability/PDF, external changes, source, panes, writing, module composition and terminal/layout behavior |
| `.artifacts/document-reuse-build-02.log` | Source desktop build passes; existing upstream directive and bundle-size warnings remain |
| `.artifacts/document-reuse-types-04.log`, `document-reuse-host-types-02.log`, `document-reuse-scenario-types-06.log` | Renderer, editor Host and final scenario type checks pass |
| `.artifacts/document-reuse-i18n-02.log` | 1,677 EN/ZH messages pass across 177 owned sources |
| `.artifacts/document-reuse-harness-01.log`, `document-reuse-shell-01.log` | 5,099 original Harness and 8 shell-integration files remain intact |
| `.artifacts/document-reuse-api-01.log`, `document-reuse-slots-01.log`, `document-reuse-slot-tests-01.log` | API freshness, 73 Slot contracts and all three Slot tests pass |

All desktop journeys use temporary profiles/workspaces. Daily profiles, managed
runtime, frozen releases and the original native shutdown owner stay unchanged.

## Remaining scope

This is snapshot reuse, not live transclusion. The preview is readable text rather
than a fully rendered miniature document. Structured property editing remains in
canonical source; reusable typed metadata schemas, specialized date controls and
cross-workspace linked-content migration remain separate work. No template variable
language is introduced. Module-supplied actions/blocks, Agent edits, direct Markdown,
attachment management, wider quality qualification and delivery remain required by
the full program.
