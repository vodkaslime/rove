# Source-preserving Markdown suggestion editing

Status: scoped Linux qualification complete on build 04. Advances A09; all forty
requirements and the complete three-layer program remain active and incomplete.

Use the maintained Markdown live/source editor inside the existing private
discussion draft. Visual table cells and structural actions, inline formatting,
lists, technical content and local media must remain source edits. Preview
conversion must never serialize the original Markdown. Published before/after
review uses the original bounded Markdown reader and media leases.

The existing comment draft, source attachment upload/import queue, recovery Store,
filesystem authority, publication transaction and exact source undo remain the
owners. Uploaded media belongs to the private replacement until publication;
publishing a suggestion must leave the body untouched. Pending receipts survive
restart, and completion must never enter another pane or a discarded draft.
Attachment discovery covers private/recovered drafts, their editing history and
published suggested sources so storage cleanup cannot remove referenced media.

Qualification must exercise visual table edits, mixed structure/media, exact
source preservation, private restart, independent review, publication, guarded
acceptance and undo/redo, stale owners, read-only/failure handling, and an actual
narrow Chinese/light desktop. Existing Markdown discussions, source attachment
imports and suggestion journeys remain regression requirements. This increment
does not imply cross-format suggestion conversion, document guest authorization,
hosted publishing or full Notion/Obsidian parity.

## Implementation boundaries

The private editor mounts the existing CodeMirror parser, source-preserving raw
text field, history, live tables/media/technical presentation, formatting toolbar
and link transactions. Live/source switching reconfigures presentation without
serializing content or replacing the history owner. Table cell and structural
edits are ordinary source transactions. The primary pane explicitly excludes
this nested editor from its captured shortcuts; draft undo cannot undo the file.

`MarkdownCommentDraft` retains its original replacement string and gains optional
original-provider attachment receipts. Receipt validation is shared with the
existing source attachment field. The original upload/import queue now accepts
that private destination; it locates each receipt again after every await, maps
its source insertion point and publishes through the same recovery Store.
Discarded drafts cannot receive late insertion. Failed imports keep their receipt
and can retry after restart without another upload. A missing browser file must
be selected again. File pickers retain their captured draft and position; a stale
owner refuses. Pending imports prevent publication and storage snapshots.

The original attachment inventory includes replacement/captured source in private
and recovered drafts, mounted suggestion undo/redo, and stored before/after
suggestions. Rejected suggestions still retain their reviewable media. Actual Host
cleanup uses these references. Original media upload limits and filesystem
permission checks remain unchanged. No alternate writer, persistence provider or
Agent runtime is introduced.

Posted suggestions use the existing bounded Markdown transclusion reader and
read-only rich preview, with the exact source available in disclosure controls.
Preview parsing never writes back to the replacement. Applying a reviewed
suggestion still uses the existing source target/context guards, ordinary file
saving and body/decision undo. Empty replacement remains explicit deletion.

## Remaining scope

This provides source-preserving structural Markdown suggestion authoring, not
cross-format proposal conversion. Broader contextual reference/dialect fidelity,
collaborative interruption coverage, authenticated personal/document access,
hosted publishing and cross-platform/input/provider/scale qualification remain.
The forty-requirement program remains active and incomplete.

## Qualification and retained failures

All 117 relevant final-source logic/Host cases pass, including five added cases
for private upload/publication/undo, discarded owners, failed-receipt recovery
through a withdrawn pane, stale/read-only owners and actual Host cleanup. Original
source attachments, editing ownership, discussions, formatting, tables, links,
media, source writing and pane tests remain passing.

Seven distinct Linux desktop workflows retain passing evidence across builds 03
and 04. On build 03, independent comment panes, original discussions, ordinary
Markdown authoring/restart and external-file conflict/recovery pass. Run 03 on
final build 04 passes the complete new structural journey, original text
suggestions and original attachment media/clipboard/repair/restart workflow.
The new journey checks table cell undo/redo and inserted rows, nested lists/code,
private imported SVG bytes, actual restart before publication, unchanged original
body, an independent reviewing profile, body/decision acceptance, exact file
undo/redo, a second restart and an actual 620px Chinese/light window. Six final-build
screenshots are inspected, including exact local image pixels in the narrow review.

Renderer, Host and scenario types, original Harness/shell/API/Slot gates, Slot
tests and all 3,011 EN/ZH messages pass. The immutable checkpoint is
`.artifacts/markdown-structured-validation.json`: 333 source/build input hashes,
896 matching compiled outputs, precise desktop boundaries and three terminal
private launchers. No owned desktop processes remain. No real-model requests,
local inference or daily desktop/profile/model-setting changes occur.

Earlier failures remain preserved. The initial build helper names a nonexistent
test input and refuses before building. Build 01 exposes a misplaced insertion
in the Chinese dictionary import; build 02 corrects it. Early scenario types
reject an unbranded test receipt and unrefined image element types. Run 01's new
journey reaches private media/restart, then DOM `innerText` adds layout newlines
to an exact-source expectation; the original journey still assumes a textarea.
Source-line assertions correct those fixtures. Run 02 adds cell undo and exposes
a real primary-pane capture bug: it intercepts the private editor's undo before
CodeMirror. The final owner guard fixes it. That run also retains one remaining
textarea-only empty-value assertion, corrected before the final passing run.
The added Host retention fixture first uses an invalid zero-block comment body;
a valid empty paragraph fixes the fixture without relaxing validation. Final
production inputs, test inputs and compiled outputs remain unchanged after build
04; earlier partial success is not substituted for the final three workflows.
