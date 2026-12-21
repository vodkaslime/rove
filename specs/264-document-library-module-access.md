# Document library access for independent modules

Status: scoped Linux desktop acceptance complete; the complete three-layer editor
program remains active and incomplete.

An independent module or Agent must discover and inspect saved native/Markdown
documents without requiring the user to open every note first. Keep loaded-buffer
discovery and guarded editing intact. Extend the existing `roveEditor` service and
original read-only `RoveEditor` Inspect provider; do not introduce another file
service, search index, authorization path or runtime.

## Behavior

- `listEditors(workspaceId)` exposes enabled editor identities and library roots
  even before any document is open, without returning live buffer contents.
- `searchDocuments(editorId, query)` uses the selected editor's existing mixed
  library search, including its configured roots, filters, pagination and errors.
  Searching never opens a tab, changes a selection or saves a dirty buffer.
- `readSavedDocument(editorId, path)` reads an existing native document or Markdown
  file through the original guarded read. The result explicitly identifies saved
  content, its storage kind, path and version. Native documents preserve opaque
  block data; Markdown preserves exact source, including BOM and line endings.
  Saved reads do not pretend to be live revision targets or include unsaved text.
- `openDocument(editorId, path)` is an explicit Client module action, not a
  read-only Inspect method. It uses the existing navigation and document owners,
  reveals the appropriate native/Markdown surface and returns its live target.
  Opening an existing dirty document preserves its draft and undo history.
- Public queries reject unavailable/disposed editors and late completion after
  their owner stops. Workspace/path checks and source/native size limits remain
  owned by the existing Host. No writes or implicit document creation occur.
- `listDocuments` and `readDocument` retain their loaded-native meaning. Original
  stable-block proposals still require live identity/revision and user review.
  The contract and module-authoring guidance explain this distinction.

## Acceptance

Use actual local files to prove discovery and exact reads of unopened native and
Markdown documents, scoped search/pagination, no navigation or writes, outside
path refusal, external changes, dirty-buffer preservation and owner withdrawal.
An independent saved module must open both formats in the real desktop and retain
normal editing/undo/autosave through module/app restart. Exercise new read-only
methods through original Inspect, using deterministic tool fixtures without model
inference. Preserve source/build boundaries, failures and scoped evidence. Keep
the original types, locale, API, Slot and upstream integrity gates.

Expanded selection APIs, cross-workspace libraries, linked-note bundles, broader
independent-provider quality, publication, synchronization and collaboration remain
requirements of the full program.

## Implementation

The existing Client service publishes contract v7. Original `library.search`,
`notes.open` and source `open` handlers retain the Host's search, file policy and
size bounds. Saved results are detached from owner state and carry `origin:
saved`, never a live revision. Explicit opens reuse `openLibraryDocument` and
the retained navigation surface; the panel no longer mirrors a separate local
surface flag back into that owner. Initial restoration refuses to replace a
newer explicit surface selection.

The library-query schema uses the original Harness supported subset. Bounds are
described in annotations and enforced by the existing Host search; no upstream
validator or policy is relaxed. A regression test validates the schema with the
original validator, checks malformed filters and exercises the original Host's
pagination, length and identity-count limits.

## Retained failures

- Desktop attempt 01 exposed unsupported schema keywords that prevented the
  entire original Inspect provider from registering. An original-validator
  reproduction records the exact rejection. The fixture also referenced an
  undefined workspace identifier. Build 02 restores all nine Inspect results
  and passes the complete original proposal/undo/restart journey.
- Desktop attempt 02 completes saved reads, native/Markdown opening, manual
  editing, native autosave and undo, then uses an obsolete direct Disable button.
  The fixture now uses the existing module action menu.
- Renderer type attempt 02 rejects a schema interface as a protocol JSON value.
  Build 03 retains inferred JSON shape with `satisfies JsonSchemaNode`; renderer
  type attempt 03 and scenario type attempt 04 pass.
- Desktop attempt 03 reaches module re-enable and draft recovery, then expects a
  manually started companion to restart automatically. Automatic startup must be
  explicitly selected through the original review flow; no product startup policy
  is changed for this test. The mixed-library regression also expects a direct
  switcher button at narrow widths. Its corrected fixture opens the existing
  localized action menu and actually opens/closes the switcher.
- The original authoring-guide test detects an 8,836-character result exceeding
  the unchanged 8,192-character pruning threshold. Build 04 removes repeated
  editor guidance while preserving lifecycle, review and live-target rules;
  contract v7 retains detailed parameter documentation. The complete 8,053-
  character result and subsequent original Agent proposal workflow pass.

## Accepted evidence and boundaries

The final source build is `document-library-access-build-04.log`, exit 0. Its
341 recorded source/test inputs are unchanged after verification. Build 04 differs
from build 03 only in the runtime authoring guide and corrected desktop fixtures;
editor product code is unchanged. Build warnings about substantial chunks remain.

- `document-library-access-tests-02.log`: all 431 editor tests pass on build-03
  source, including actual original Host discovery/read/open, unchanged disk and
  navigation, exact BOM/newlines, opaque native data, manual drafts/undo, original
  path/size/query guards and late owner withdrawal. This is not a second full-suite
  run after the authoring-guide change.
- `document-library-access-desktop-03.log`: eight of ten affected Linux journeys
  pass. The two retained failures are the startup and narrow-menu fixtures above.
- `document-library-access-desktop-04.log`: all three final-build journeys pass:
  independent module access, mixed-library navigation and the original Inspect/
  proposal workflow. These include both corrected failures; all ten affected
  desktop cases therefore have passing evidence across builds 03 and 04.
- The independent module uses actual review and automatic startup, reads unopened
  files without changing the active document, opens both surfaces, retains manual
  Markdown editing/undo, saves native edits, stops/re-enables the editor, restarts
  the app and restores autosave. Actual saved Markdown retains its BOM and mixed
  line endings. `document-library-access-desktop-GSR2E0/evidence.json` records the
  exact bytes and empty page-error list.
- Original Inspect returns all nine expected results, including saved native and
  Markdown reads, search, editor metadata and existing block/extension discovery.
  The same journey retains rich review, stale refusal, complete undo and restart.
  It uses deterministic HTTP tool replies, not model inference.
- `document-library-access-authoring-guide-02.log`: both original runtime tests
  pass on build 04, including unchanged tool-result pruning and the subsequent
  Agent proposal/review boundary.
- Renderer types (`renderer-types-03`), expanded scenario types
  (`scenario-types-05`) and final runtime/domain types (`domain-types-04`) pass
  with `--noEmit`. Final i18n, Harness, shell, API, Slots and Slot-test checks pass
  in `document-library-access-gates-build04.json`.

Final dark Markdown, Chinese/light 520-pixel native and Markdown, mixed-library
and proposal-review screenshots were inspected. They establish the named flows,
not general input, accessibility, visual parity or performance acceptance.
Earlier screenshots and failures are archived rather than overwritten. The
private-desktop audit finds no live processes owned by attempts 01–04; daily
profiles and original runtime policy were not changed.

Evidence indexes: `.artifacts/document-library-access-validation.json` and
`.artifacts/document-library-access-process-audit.json`. Expanded selection APIs,
cross-workspace libraries, linked-note bundles, retention, wider quality,
publication, synchronization and collaboration remain full-program requirements.
