# Markdown insertion inside lists and quotes

Status: qualified scoped Linux increment; complete three-layer acceptance remains open.

Extend the original D04/D05/D06/K08 insertion owners to explicit list and quote
lines, including ordered lists, checkboxes and combinations of nested containers.
All forty requirements in specs 199/200 remain in the original program.

## Contract

The slash request occupies only the empty content portion of a container line.
Keep authored markers, ordinal spelling, quote prefixes, checkbox state, unrelated
bytes and the original raw-source/history owners. Multiline snippets, attachments,
web cards and reusable fragments retain the parent container. Closed blocks leave
a writable paragraph in that container. Inline links keep the existing link owner.
Cancellation and failed or stale operations retain the authored request.

Use the maintained Markdown syntax tree to identify containers. Literal code,
HTML, math, frontmatter, headings and tables are not slash requests. Ambiguous
lazy continuation lines remain ordinary source rather than silently leaving a
container. Preserve private draft isolation, asynchronous receipt mapping,
file/Host authorization, autosave, exact undo/redo and module lifecycle.

Recognize inert web cards recursively using the original card validator, and
preserve nested card source when editing. Unknown HTML remains authored source.
Do not introduce a competing parser, editor, history, persistence store or runtime.

## Qualification

Exercise nested marker/indentation combinations and exact mixed-ending/BOM
transactions; inspect parsed semantics rather than only string inclusion. Verify
literal and stale guards, checkbox/ordinal retention, continuation typing,
multiple media, links, reuse and web-card editing. Run isolated actual desktop
workflows for primary panes and private suggestions, saving/restart, undo and
EN/ZH presentation. Retain immutable build/test evidence and previous checkpoints.

## Implementation

`markdown-container-insertion.ts` reads list/quote ancestry from the maintained
Lezer grammar. The menu supplies its original incremental tree; explicit content
operations use the same maintained grammar with a temporary content sentinel for
empty lines. It is an indentation adapter, not a second parser or document model.
The request replaces only content after the original prefix. Lazy continuations
on either side of a request are not silently turned into new top-level prose.
Nested math guards use the original bounded technical parser.

New lines retain the destination newline convention while fragment bytes retain
their authored endings. Code, table, math, diagram and fragment continuation
lines keep the original parent. Block insertion below an otherwise empty task
marker adds the portable `&#32;` space entity; GFM requires content after a task
marker, so a blank source line alone would lose its checked/unchecked semantics.
Inline links and media remain in the original checkbox paragraph.

Web recognition traverses existing Markdown container nodes and validates the
outdented inert card through the original HTML validator. Raw card ranges still
refer to the original file. Card editing reuses existing continuation boundaries
rather than accumulating blank lines. The original rich conversion owner retains
nested cards in quote/list children for suggestion review and export.

The original attachment receipt consumes the slash request, while the visible
caret remains empty. Primary and private owners follow completed imports only
when the caret still matches their insertion point; a moved caret is retained.
Queued insertions include their continuation in their actual source change so
subsequent receipts remain in the same container. Existing peer mapping, captured
pickers, private drafts, history, assets and file writes keep their original owners.

## Retained findings during qualification

- Initial expectation failures in the former top-level-only unit cases were
  updated to assert the newly supported list/quote behavior. The independent
  container cases check parsed parent nodes, checkbox values and exact undo.
- Desktop run 01 found that selecting the slash replacement left imported media
  selected; subsequent typing could replace it. Keeping an empty caret fixed
  this without removing captured replacement receipts.
- Run 02 then exposed insertion-boundary affinity: the next queued attachment
  could arrive after that empty caret. Original owners now follow the completed
  import only at the unchanged insertion point. A Host/controller case also
  checks that moving elsewhere prevents this follow behavior.
- The first version of that controller case reused an already-open buffer after
  changing its file fixture. It now uses distinct paths for the two cases, keeping
  the original open-buffer/observation owner authoritative.
- Run 03 exposed new nested fragment separators using the fragment's newline
  convention. They now use the target document's convention while preserving
  the fragment's own mixed endings.
- Run 04 reached rich nested review but inspected disk before the original
  autosave completed. The workflow now waits for the actual saved discussion,
  then checks exact acceptance, whole-document undo/redo and restart. This was a
  test timing defect; rich review alone is not treated as saved-file evidence.
- Build 03 predates one controller-fixture correction. Later builds capture the
  corrected test; no unchanged-input claim is made for build 03.
- Build-05 screenshot inspection found the otherwise inert empty-checkbox space
  entity rendered literally in live Markdown. The original syntax-presentation owner now hides that placeholder outside
  source editing. The strengthened desktop journey checks its presentation and
  actual checkbox toggling while preserving file source.
- The same run exposed a regression in private visual-table image paste: generic
  attachment caret following supplied an explicit source selection, withdrawing
  the original cell surface. Both source and private owners now defer to the
  original `markdownTableEditing` owner. No table selection/history replacement
  is introduced. The original structural-suggestion desktop workflow passes
  again on final build 06 after this correction.


## Qualified evidence and remaining scope

Immutable record: `.artifacts/container-insertion-validation.json`.

- Production build 06 retains 562 unchanged captured inputs and 918 matching
  output files; no post-build source or test changes are included in this claim.
- All 158 affected logic/Host cases in twelve files pass in
  `.artifacts/container-insertion-logic-11.log`.
- All nine distinct final-build Linux workflows pass across runs 06/07/08:
  nested insertion, original block/content insertion, link editing, local media,
  reuse, private structural suggestions, primary table media and web cards. The new journey checks
  real file choosers and image decoding, checkbox switching, exact undo/redo,
  continuation typing, private draft/file isolation, rich review, exact acceptance,
  whole-document undo, autosave/restart and Chinese/light menu cancellation.
- Eleven gates pass: renderer/scenario types, 3,100 EN/ZH entries and original
  patch/Harness/API/Slot/shell checks. Five final-build screenshots of the
  strengthened journey were inspected. Previous immutable records remain intact;
  all private desktops stopped and daily settings remained untouched.

This qualifies explicit-container insertion on the recorded Linux build. It does
not finish source dialects, lazy continuations, first-line BOM parser limitations,
private-editor card widgets, nested-widget indentation/empty-parent labels,
independent nested-card export fidelity, OS input/accessibility/performance or
cross-platform acceptance. All forty requirements in specs 199/200 remain active;
this checkpoint does not establish full Notion/Obsidian parity.
