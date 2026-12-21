# Mixed content across editor windows

Status: scoped implementation and Linux verification complete. Advances D05 and
D06; the complete forty-requirement program remains active and incomplete.

A contiguous selection containing formatted text, an internal link, a local
image, a checked parent list with a nested child, and fenced code can move or copy
within one saved document across independent desktop windows on the same Host.
This scope covers native documents, Markdown source and Live Markdown. It reuses
the original selection, transfer planner, permissions, peer guards, local saving,
recovery journal and shared transfer undo.

## Correct native selection boundaries

A reproduced BlockNote drag included the next untouched paragraph when the text
selection ended at that paragraph's first character. Moving the selected content
after that paragraph could consequently be misclassified as an unchanged drop.
The existing maintained Core patch now respects the half-open text-selection
endpoint when expanding it to complete block nodes. Forward selection and reverse
selection retain the same four selected root blocks and their nested child.
No replacement drag engine or document state owner is introduced.

Moves retain original block identities and the checked state, formatting, image
properties and code. Copies receive independent identities and remap their
internal link to the copied child. Both windows render the retained media, and
undo/redo from either window restores exact saved files through original history.

## Markdown interaction and preserved content

The source capture retains the full mixed selection and maps normalized editor
offsets to the original BOM and mixed line endings. The existing parser expands
partial selections to complete blocks and presents the original review. Cancel
leaves the file unchanged. Complete selections use the existing direct-transfer
policy when no other review is required.

Desktop checks verify that every selected content kind reaches the destination,
not merely that its text survives somewhere in the document. Original frontmatter,
unique anchors, copied child-link targets, local media references and binary bytes
are checked, together with exact saved-file undo and redo. Live Markdown reveals
selected media as source; moving the caret outside the selection restores image
presentation. Both windows then decode the expected original and copied images.

## Verification boundary

Build 160 captures 750 inputs and 1,190 compiled outputs, including the installed
patched dependency. All 96 affected Client, planner, edit, Host and peer cases,
comprehensive types and ten engineering checks pass. Product sources and build
outputs remain unchanged after this build. Only the independent-window test
fixture was subsequently corrected and strengthened.

Run 191 passes the complete expanded independent-window workflow, including all
mixed operations, actual pointer input, review cancellation, original unchanged
drops, conversion, dirty-third-window refusal, stale review, forged drag tokens,
module lifecycle and closed-source refusal. Its three Electron processes stop,
its launcher exits normally and it records no renderer page errors. Three original
desktop regressions pass in run 184, and the canvas regression passes in run 185,
for five distinct passing workflows on build 160. Eight final screenshots were
inspected, including the mixed native/Live Markdown results and Chinese light
compact review/refusal. This does not identify the build in an already-open user
window or qualify another operating system.

The retained failure history matters:

- Run 183 reproduces the native selection-boundary defect on the preceding build.
- The first type check referred to a nonexistent Markdown reference field; the
  corrected fixture uses the actual reference contract.
- Domain run 01 passes 89/96; seven cases and the run-184 canvas startup encounter
  `/tmp` inode exhaustion. Dedicated temporary storage restores all 96 domain
  cases and the canvas workflow without deleting historical temporary folders.
- Run 184 reaches a legitimate Markdown expansion review that the initial fixture
  incorrectly expected to skip.
- Runs 185–187 reveal the fixture's coarse initial pointer jump changing the
  selection before native dragging starts. Removing Escape alone does not fix
  it. Passive DOM/model observations locate the change; staged native motion
  preserves the full selection, which is now explicitly asserted during dragging.
- Runs 188 and 190 correctly transfer complete single paragraphs directly. Old
  review assertions had depended on incidental selection truncation. The final
  fixture explicitly selects partial text when testing expansion review.
- Run 189 reaches Live Markdown copying with correct file content and references;
  its image assertion wrongly counts a selected image presented as source. The
  final fixture leaves the selection through normal input before inspecting media.

`.artifacts/mixed-window-drops-progress.json` and
`.artifacts/verify-mixed-window-drops.py` retain these runs, final fixture changes,
actual saved documents, inspected screenshots and unchanged preceding evidence.
Current installed dependency paths replace obsolete physical patch-store paths in
the final input inventory.

## Remaining work

This qualifies the specific mixed paragraph/image/nested-checklist/code chain,
not arbitrary tables, module widgets, external applications or collaboration
selections. Linux X11 clients in a private Mutter session do not establish native
Wayland, macOS, Windows or physical input-device coverage. The inspected Live
Markdown results still expose a nested parent-list anchor and need tighter media
spacing; narrow shell/tab density also remains open. These presentation gaps must
not be mistaken for completed daily-writing acceptance. Cross-Host/workspace
transfer, broader format/provider fidelity and full three-layer acceptance remain
unfinished.
