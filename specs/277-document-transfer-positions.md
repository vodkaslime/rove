# Choose content-transfer destinations within a document

Date: 2026-12-14. Status: implemented with scoped Linux acceptance; the editor program remains incomplete.

## Requirement

Copy or move content before or after a chosen passage in a destination document.
Keep start/end shortcuts and one mixed native/Markdown picker. Searchable passage
choices must include existing native nesting and column contents. The resulting
destination preview must show the actual insertion before application.

Reuse the original transfer planner, guarded files, attachment ownership, preview
version, history and interrupted-operation journal. Markdown positions are exact
saved-source offsets at complete-block boundaries. Never split metadata, a
fence, list, table, formula, HTML block or attached standalone block identity.
Reference repairs must map the insertion position through changed link lengths.
Changing the destination must discard the previous document's passage choice.

## Implementation

The existing transfer dialog offers start/end shortcuts and contextual before/
after placement. Passage search and paging appear only for those contextual
positions. Twenty choices render at a time; nested native choices retain their
actual sibling groups, including content inside columns. Structural column
containers are not offered as siblings for ordinary inserted content. Keyboard
selection retains focus when the asynchronous preview temporarily disables a
control. A selected passage remains identifiable while filtering the list.

Native requests reuse the original `parent`/`after` operations. Markdown requests
carry `destinationOffset` against the reviewed saved version. The shared planner
validates a complete-block boundary, groups attached identities with their
passages, protects multiline formulas, and maps the original position through
reference-repair edits. It neither reserializes unselected Markdown nor derives
an insertion position from potentially newer text. Escaped literal caret text
remains visible in passage labels even beside an equal standalone identity.

Both native and mixed-format routes use the existing Client preview/apply owner.
Native source editability is checked before acquiring the operation's own file
locks; the frozen source/selection check runs again inside those locks. This
retains raw-source draft protection without rejecting admitted transfers merely
because their own destination/source locks are active. No replacement journal,
runtime, attachment owner or Settings system is introduced.

The insertion-boundary check uses the same formula-aware syntax tree as passage
discovery. An unfinished formula at the end cannot absorb appended content;
inserting before that formula remains available. The rejected append performs
no file writes and the accepted alternate position retains complete undo.

## Acceptance

- Native/native, native/Markdown, Markdown/native and Markdown/Markdown insertion
  before and after actual destination passages, including native nested groups.
- Original BOM, line endings, unrelated text, properties and local assets survive.
- Incoming and self links retain their intended passages, including duplicate
  heading slugs and rewritten links before the insertion point.
- Invalid/interior/stale positions refuse writes. Undo restores complete originals;
  interrupted apply and restart use the existing recovery owner.
- Actual desktop pointer and keyboard selection, filtered/paged passage choices,
  destination switching, destination preview and local files; Chinese/light and
  narrow-window controls remain reachable.

Direct dragging across separate editor canvases and inserting within a Markdown
list item remain distinct work. Long destination previews still require scrolling
from the beginning to inspect a middle insertion; the inspected desktop evidence
does not establish a focused, immediate insertion-neighbourhood preview. Broader
provider/layout fidelity, input/accessibility and large-library performance remain
open. This increment does not complete the three-layer editor program.

## Verification

- `transfer-positions-domain-full-02.log`: all 506 editor domain/Host cases pass
  on the build-04 source boundary. This includes the original draft/lifetime
  guards, actual Host termination, recovery and exact-file restoration.
- `transfer-positions-formula-01.log` preserves the reproduced unclosed-formula
  failure. Build 05 changes only `shared/document-transfer-position.ts` and
  `shared/document-content-transfer.ts` to use the same formula-aware tree when
  checking insertion boundaries. `transfer-positions-domain-04.log` passes all
  39 final affected cases, including that regression. The 506-case result is
  not relabeled as a final-boundary full run.
- `transfer-positions-desktop-04.log`: all five build-04 journeys pass: start/end
  transfers, all four format pairs with passage selection, original native
  transfer/recovery, columns and Markdown references. They check actual saved
  content, local image pixels/bytes, incoming references, exact undo, restart,
  filtering/paging, keyboard focus, destination replacement and Chinese/light
  520-pixel layout. Native/native insertion targets a column; Markdown/native
  insertion targets a nested group. Unchanged column content is checked on disk.
- `transfer-positions-desktop-05.log`: all four final-build journeys pass:
  start/end transfers, the expanded passage journey, original native transfer/
  recovery and Markdown technical content. The new journey includes actual
  refusal of an append after an unfinished formula, accepted insertion before
  it, exact local files and complete undo. Together with build 04, all six
  affected desktop cases have scoped passing evidence.
- Final Host types (log 04), renderer types (log 06) and original gates (log 04)
  pass. The gates retain 5,099 Harness files, shell/API checks, 73 Slot contracts,
  all three scanner tests and 2,617 English/Chinese messages.
- Three final-build screenshots were inspected: native column insertion,
  formula refusal and the actual 520 by 740 Chinese/light position picker.
  Build-04 native/Markdown insertion-content screenshots were also inspected.
  Long previews still need manual scrolling; screenshot inspection does not
  establish broader writing or accessibility maturity.
- All 228 final product inputs match manifest 05. All five private launchers are
  terminal, and no owned process groups, recorded Electron/Host PIDs or test
  profiles remain active. `transfer-positions-verification-01.json` records
  source, test, compiled-artifact, screenshot and evidence hashes plus that audit.

Failed evidence is retained. Desktop 01 reproduces focus loss while loading a
preview. Desktop 02 exposes a test locator that conflated passage/loading status
with the operation result. Desktop 03 reproduces the misplaced native editability
check rejecting the transfer's own file locks; the new Client regression verifies
the correct pre-lock draft guard and in-lock immutable-source check. The early
renderer type attempt used old runtime locale declarations; rebuilding the
original runtime refreshed them. None of these failures counts as acceptance.
Desktop builds were not rebuilt while owned desktop tests were running. Tests
use temporary workspaces/profiles and do not change daily settings or use a model.
