# Reorganize one document across windows

Status: scoped Linux implementation and verification complete. Advances D05 and D06;
the complete forty-requirement program remains open.

Two independent editor windows connected to the same original Host can move or
copy content within one document. They use the existing opaque drag token,
source-owner checks, affected-file guards, versioned planner, recoverable journal,
refresh and transfer undo. No second save owner or synchronization engine exists.
Same-page shared-buffer operations retain their original edit/undo path.

Native moves preserve structural identities and opaque provider data; copies
allocate independent identities and remap their own internal links. Markdown
keeps original source outside admitted changes, retains shared definitions and
media references, maps destinations through removal and link repair, and repairs
backlinks when repeated headings acquire different slugs. Copies receive distinct
block anchors while existing references continue to target the original passage.
Partial Markdown selections retain the existing complete-block review.

The same-file journal includes its document once. It retains checksummed original
bytes, guarded recovery and exact undo; dependent Markdown backlink writes can
resume after interruption. Changed sources, dirty peers, unavailable owners,
invalid self-nesting and stale versions remain refused by the original owners.

## Verification

All 72 affected planner, Client, Host and peer-coordinator cases pass. Nine new
cases cover native move/copy identities and opaque data, Markdown media and
metadata, repeated-heading and copied self-links, nested shared definitions,
invalid destinations, stale versions, interrupted backlink publication, repository
reopening and exact-file undo/redo. Later outside writing refuses undo before
replacement. Existing cross-file, peer and original shared-buffer cases remain.

Final build 158 captures 749 base inputs and 1,188 compiled outputs. The outputs
are byte-identical to build 157. Four original desktop workflows pass in run 179:
native dragging, cross-format canvas drops, library drops and same-page source
selection drops. Run 179's expanded independent-window workflow stopped when a
selection toolbar covered the next pointer target after undo. The fixture now
focuses the original editor and dismisses the toolbar with Escape before choosing
the next selection. No forced clicks or product bypass were introduced.

Run 180 passes the full independent-window workflow on final build 158: actual
OS dragging moves native blocks and Markdown passages in the same document;
copies preserve visible native images and independent block identities. Both
windows refresh, either window can undo, redo restores the same result, and real
files and original media bytes are checked. The same workflow retains its
cross-format, dirty-third-window, stale-review, forged-token, module-lifecycle
and closed-source checks. All three independent Electron processes exit, there
are no renderer page errors, and the outer launcher completes normally. Six final
screenshots were inspected, including both same-file formats and Chinese/light
compact review and refusal.

Comprehensive final types pass. Ten engineering gates pass on build 157's
byte-identical runtime. Initial test failures are retained: the first expected a
returned undo failure where the original owner correctly rejects before writing;
the second expected a literal relative URL instead of checking its preserved
semantic target. The corrected tests do not weaken content or overwrite guards.
The new test also needed a type-only original sandbox-policy Context import;
its emitted JavaScript is independently verified unchanged. No tests were edited
while they were running.

`.artifacts/same-document-drops-progress.json` and
`.artifacts/verify-same-document-drops.py` record the final source/build boundaries,
failed attempts, inspected images and unchanged preceding evidence. All 1,754
prior artifact files and 49 earlier receipts remain unchanged.

## Remaining boundary

The new Markdown window journey uses source mode; Live Markdown interaction is
not newly qualified by this run. Cross-Host/workspace operations, live-collaboration
transfers, arbitrary unreviewed partial Markdown moves, native Wayland, other
platforms and complete program acceptance remain open. Invalid self-nesting and
unsupported positions retain the original refusal behavior. This completes one
scoped manipulation gap, not the complete D05/D06 requirements or any layer.
