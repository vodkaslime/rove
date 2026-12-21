# External document changes and reviewed merging

Date: 2026-12-11. Status: scoped Linux desktop workflows verified. The full
[editor program](199-document-editor-program.md)
remains active and incomplete.

## User behavior

Open structured documents observe changes made by an external editor or Agent.
A clean document adopts the new version in its existing editing views. The
editor does not recreate the canvas on every external refresh. Local selections
and undo history map through the changed content; same-document panes receive
the same document while retaining their separate selections.

Pending local writing is never silently replaced. The editor retains the local
draft and shows **Review disk version**. The comparison uses the common saved
version, local draft and current disk version. Independent changes can be
combined; overlapping edits require a local/disk choice. The merged preview is
readable text, not a fully formatted visual diff. Applying a reviewed result
returns it to the normal guarded autosave queue.

Changing either version invalidates an open comparison. Apply re-reads the disk
and checks the local revision before accepting the result. A later outside write
is still subject to the original filesystem version guard during autosave.
**Undo merge** restores the complete preceding local document, including its
metadata, while that merge remains the most recent edit. Body replacements also
participate in normal editor history. Later changes must be reviewed through
normal undo/history instead of blindly replacing them with the old local draft.

The common base is included in pending-draft recovery. Restarting with a local
draft and a changed disk version retains both. Legacy recovery records without a
base remain recoverable, but require a whole-document choice or a separate copy.
An optional base with a different creation identity is ignored without hiding the
recoverable draft.
Missing, corrupt, identity-replaced or invalid known-block content does not replace
the open document. The recovery banner retains the original and allows review
after the disk file is repaired.

## Existing provider and lifecycle ownership

The module's `notes.observe` handler uses the original Host filesystem stat/read
operations. Up to 24 open documents are checked in one batch; unchanged versions
do not transfer document bytes. Requests validate containment and canonical note
paths. Observation is read-only and does not introduce a filesystem backend,
runtime or authorization path.

Mounted editor views own a reference-counted two-second observation timer. Focus
also requests observation, and library discovery refreshes at most once every
15 seconds during ordinary polling. Opening the source editor inside the same
module keeps that ownership. Disposing the view releases its observer; module
stop disposes the remaining resources and ignores late observation results.
Transport outages retain the last versions and retry through this lifecycle.

Saving, loading, organization and pending attachment mutations are excluded from
observation until settled. Every observation carries its requested version and
path so a late response cannot replace a newer saved or moved document. Known
block content is checked against the mounted editor schema before adoption. A
merged result is also checked before publication, keeping invalid combinations
out of the active document and its autosave queue.
Unknown provider data continues through the existing preserved-block fallback.

The merge engine separates stable block identities, content, parentage and sibling
order. Maintained MIT-licensed `node-diff3` handles independent text/sequence
changes. URLs and identities are atomic, not synthesized by merging characters.
Ambiguous text, deletion/edit, ordering and parent-cycle changes remain explicit
choices. Selecting a structural layout also selects its sibling order and retains
independently inserted blocks. Conflict markers never enter saved documents.
A type conversion concurrent with another content edit requires a complete
block choice, since each type governs its own content and properties.
Diff input above 12,000 elements requires explicit choice instead of unbounded
LCS work. The existing document size and nesting limits still apply.

## Verification

`tests/document-external-desktop.spec.ts` uses source desktop builds and temporary
workspaces/profiles, with original native startup, module activation, filesystem
writes and shutdown. No model inference or daily-profile mutation is involved.

- Clean outside updates reach both existing panes without Refresh; the canvas
  identity, middle-paragraph caret and unchanged-layout scroll position remain.
  Undo removes the user's earlier edit while keeping independently updated first
  and last paragraphs, and redo propagates to the other pane.
- Corrupt, missing, replaced-identity and malformed table files leave the original
  readable. Repair allows explicit review. A document created externally appears
  in the title switcher after focus without pressing the library Refresh button.
- Independent edits in one paragraph combine with external metadata. Explicit
  merge undo restores the prior text and metadata. Overlapping text requires a
  choice, another disk edit invalidates the preview, and refresh permits reviewing
  the latest version before applying.
- Restart retains both pending local content and external bytes with the common
  base. Recovery choices save the selected version. English/dark and Chinese/light
  compact-window comparison screenshots were visually inspected.
- The final journey applies and undoes merges across two same-note panes and
  resolves a local paragraph-to-heading conversion against concurrent outside
  text changes. The chosen type and content persist together.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-external-tests-02.log` | Earlier run: 65 passes, one failure selecting the disk layout of a parent-cycle conflict |
| `.artifacts/document-external-tests-03.log` | 67 editor tests pass after structural ordering and transaction-test fixes |
| `.artifacts/document-external-tests-05.log` | Final 69 editor tests pass, including conversion/schema guards and valid/invalid common-base recovery |
| `.artifacts/document-external-desktop-01.log` | Both new desktop journeys pass with no page/console errors or model requests |
| `.artifacts/document-external-regressions-01.log` | Broad desktop run: 24/25 pass; the built-in source-editor test reads a new file before asynchronous creation and fails immediately on ENOENT |
| `.artifacts/document-external-desktop-02.log` | Final build: 4/4 pass, covering both strengthened external-change journeys, shared panes and the corrected built-in source-editor journey |
| `.artifacts/document-external-build-02.log` | Final source desktop build passes; existing upstream directive and bundle-size warnings remain |
| `.artifacts/document-external-types-04.log`, `document-external-host-types-02.log`, `document-external-scenario-types-03.log` | Renderer, Host and scenario type checks pass |
| `.artifacts/document-external-i18n-03.log` | All 1,602 EN/ZH messages pass |
| `.artifacts/document-external-harness-01.log`, `document-external-shell-01.log`, `document-external-api-01.log`, `document-external-slots-01.log`, `document-external-slot-tests-01.log` | Original integrity, API and 73 Slot contracts pass; all three Slot scanner tests pass |

The earlier renderer failure in `document-external-types-01.log` used stale
runtime locale declarations. Rebuilding the runtime and rerunning the check
passed; the failed record is retained. Desktop screenshots and error records are
under `.artifacts/document-external-desktop/`.

The broad regression precedes the final block-conversion/schema and optional-base
safeguards. The final 69-test run and four desktop journeys include those source
changes. The source-editor failure screenshot already showed **File saved** after
the first file read failed; its polling callback now retries only ENOENT and still
requires exact final file bytes. The final targeted run passes that complete
journey. The failing run remains recorded rather than presented as 25/25 passing.

## Remaining program requirements

This increment covers canonical structured `.rove.json` documents. Automatic
following of an external rename, direct Markdown/source-file integration and
cross-device synchronization remain incomplete. Local same-document panes and
filesystem observation do not establish distributed collaboration.

General mixed-content selection mapping, reading anchors after externally rewritten
passages, rich visual conflict comparison, cross-platform behavior and sustained
large-document performance still need their own acceptance. The current selection
and undo evidence concerns independent paragraph edits with retained block order;
it must not be generalized to arbitrary block moves or all structural replacements.
Forced process termination and power-loss recovery also remain broader program work.
