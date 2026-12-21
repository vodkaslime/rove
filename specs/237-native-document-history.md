# Native document history

Date: 2026-12-11. Status: scoped Linux implementation verified; full editor program incomplete.

## Product behavior

Native document history should let a writer recognize the saved document directly:
images, tables, formatting, formulas, nested blocks and extension fallbacks remain
visible. The comparison freezes both the saved revision and the current content
when selected. Subsequent edits invalidate restoration without silently changing
the comparison. Links in the preview cannot navigate the working editor.

The history modal shows versions beside two read-only document previews on wide
windows. A compact change selector navigates both documents. Narrow windows keep
one preview visible at a time, with explicit Saved version and Current document
controls. Metadata changes have a compact comparison; raw saved data remains
available as a disclosure and after a rendering failure.

Block additions, removals, content changes and movement are indicated. A block can
be changed and moved simultaneously, with its old and new structural positions
shown. Metadata comparison also distinguishes an explicitly stored `null` from an
absent extension field. Inline text differences use the existing CodeMirror diff package and
ProseMirror decorations. Decorations are presentation only and never enter stored
blocks. Formatting/media-only changes retain block indication even without text
changes. Character diff work is bounded; large blocks retain structural highlights.

## Ownership and restoration

Both previews reuse the existing read-only document renderer. They are not editing
peers, do not join undo/synchronization groups and do not write the live document.
Embedded references use captured content, including nested saved references,
instead of replacing history with today's linked document. Independent block
providers retain the existing read/review lifecycle guards and readable fallback.

Restoration uses the original Host revision check and ordinary guarded save,
which retains displaced current content in history. Source drafts, pending
attachments, navigation and file moves block replacement. Incoming document data
passes the existing schema/editor validation. A concurrent edit made during the
Host write is retained for review, as before.

An unchanged restoration keeps the existing editor epoch and synchronizes an
undoable replacement into retained panes. A contextual **Undo restoration**
action restores body, title, tags, properties and reuse metadata together through
the ordinary autosave queue. It remains available after dismissing history until
another edit invalidates the receipt. Explicit undo rechecks the actual file and
refuses intervening writes. Keyboard body undo does not claim to undo metadata.
Session shutdown owns in-flight restore/undo operations through the existing
operation lifecycle; no runtime, storage policy or authorization path is replaced.

## Acceptance and evidence

Required desktop coverage: rendered old/new images, marks and tables; inline
highlights; moved-and-edited blocks; frozen embedded content; read-only previews;
actual local bytes after restore and complete undo; stale preview refusal;
module/app restart; EN/ZH, dark/light and an actual narrow window. Rendering and
resource lifetime changes also require proposal, reference, module-block and
existing source-history regressions.

The initial renderer check caught an extension factory that had not been invoked;
it was corrected to use the existing BlockNote extension API. An initial locale
insertion and a test-only ProseMirror schema default were also corrected. The
original 246-test suite passed; the final 250-test suite now includes four focused
history tests for schema-aware table/atom mapping, bounded comparison, movement,
opaque metadata and full original-repository restoration/undo.

Desktop run 01 exercised rich comparison, exact restore and full undo before a
fixture passed the wrong module-management locator. Run 02 reached the narrow
journey, but the operating-system window minimum prevented a real 520px width.
Run 03 used a real narrow window and exposed an ambiguous block-container selector.
Those fixture issues were corrected. Screenshot inspection also found that the
selected historical version could leave the visible navigation area after resizing;
the final UI observes the version list and reveals the selected entry.

Run 04 passes the complete build-05 workflow, including two retained editing panes,
frozen nested references, actual original/undo files, module/app restart, Chinese,
light theme, measured 520px viewport width and visible selected-version navigation.
Both final screenshots were inspected. A subsequent source review found the
null-versus-absent extension-field comparison gap. The final domain run includes
that fix, and the strengthened build-06 desktop journey verifies its visible
comparison and exact restoration/undo.

The twelve-journey build-05 regression passes eleven journeys and catches duplicate
Markdown history alerts when the local stale state and a failed restoration report
the same conflict. The final source renders the specific failure once instead of
repeating the stale warning. All three affected build-06 history journeys now
pass: native rich history, existing library/history and Markdown history. Final
wide/dark and actual 520px Chinese/light screenshots were regenerated and inspected.
The earlier failing records remain intact.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-history-domain-03.log` | 250/250 editor tests pass on the final domain source, including the four new native-history tests and the existing typing-during-restore protection. |
| `.artifacts/document-history-build-06.log` | Final source desktop build passes; existing upstream and bundle-size warnings remain. |
| `.artifacts/document-history-final-desktop-01.log` | All three final build-06 history journeys pass, including rich native content, null/absent metadata, full undo, source conflict reporting, actual files, module/app restart and narrow EN/ZH presentation. |
| `.artifacts/document-history-types-07.log`, `.artifacts/document-history-scenario-types-05.log` | Final renderer and focused desktop/domain scenario types pass. |
| `.artifacts/document-history-host-types-02.log` | Host TypeScript passes after the metadata correction; only the Markdown history alert presentation changed afterward. |
| `.artifacts/document-history-gates-02.log` | Final 2,063 EN/ZH messages, 217 owned sources, 5,099 original Harness files, eight original shell files, API freshness, 73 Slot contracts and three Slot scanner tests pass. |
| `.artifacts/document-history-regressions-01.log` | Eleven of twelve serial build-05 journeys pass: native history/library, independent module blocks, proposals, references, selection Agent, shared panes, canonical source and four writing/clipboard/table/search journeys. The duplicate-alert failure is resolved and its full Markdown history journey passes on final build 06 above. |

Tests use temporary profiles/workspaces, the original filesystem and lifecycle,
and no real model evaluation. The selection regression uses its deterministic
HTTP fixture. Daily settings and frozen/managed release inputs remain unchanged.

This increment extends K09 and daily recovery. Retention/pruning, sustained-use
storage limits, broad accessibility/performance/crash qualification and all other
open requirements in the three-layer program remain incomplete.

No product code changes follow the passing final build-06 history journeys.
