# Live Markdown window drops and unchanged placements

Status: scoped implementation and Linux verification complete. Advances D05 and
D06; the complete forty-requirement program remains active and incomplete.

Independent windows on the same original Host can reorganize one Markdown file
in Live Markdown as well as source mode. The existing parser, source owners,
complete-block review, peer guards and transfer journal remain authoritative.
This increment qualifies the visual interaction; it does not add another editor,
save owner, synchronization service or runtime.

Moving saved content back to its current sibling boundary is an unchanged
placement. Native blocks compare their original structure, including contiguous
groups and nested children. Markdown compares parsed sibling/container boundaries
before removal, padding, link rewriting or serialization. Original whitespace,
reference spelling, BOM, mixed line endings, numbering and definitions therefore
remain byte-identical. Copies remain real operations with independent identities.
Invalid self-nesting, descendant anchors, interior Markdown positions, stale
versions and unexpected conversion payloads retain their original refusal.

The Host validates the captured source, catalog and peers before returning an
empty write set. It does not write snapshots, update timestamps or create an
empty durable journal. Existing recovery records still require nonempty content.
Client transfer history ignores empty writes, preserving previous undo and redo.
Same-page native drops also avoid an edit receipt when the structure is unchanged.
The existing transfer preparation and flush policy remains in force; this is not
a new policy for unsaved drafts or collaboration.

The existing status area says “Content is already at this position.” without an
Undo button or a redundant review dialog. A review whose selected position is
unchanged offers Done and allows choosing another position. EN/ZH copy uses the
original locale dictionaries.

## Verification

All 88 affected planner, edit, Client, Host and peer cases pass. Seven new cases
cover unchanged native/Markdown positions, nested definitions, exact bytes,
zero Host writes, unchanged versions/history, stale apply and retained proposal
redo. The original recovery, interrupted writes and reference-repair cases remain.

Build 159 captures 750 inputs and 1,190 compiled outputs. Comprehensive types and
ten engineering checks pass. Four original desktop workflows pass in run 181:
native dragging, cross-format canvas drops, library drops and same-file selection
drops. Its expanded window workflow passes all new native, source and Live
Markdown operations, then stops because an unscoped test selector matches two
Connect to Host buttons while launching the third window. The final fixture
scopes that selector to the actual Workspaces dialog. This is the only post-build
input change; product sources and compiled outputs remain unchanged.

Run 182 passes the complete corrected independent-window workflow. Real OS
pointer gestures move/copy Markdown passages in both modes; both windows render
the retained image and exact media bytes remain unchanged. Original and copied
anchors, BOM/newlines, saved source, undo and redo are checked. Native and Markdown
unchanged drops preserve file bytes, filesystem modification time and durable
transfer entries, expose no fake Undo, and retain earlier undo/redo in both windows.
The original dirty-third-window, conversion, forged-token, stale-review, module
lifecycle and closed-source checks also pass. All three Electron processes stop,
the outer launcher exits normally and no renderer page errors are recorded.
Six final screenshots were inspected, including Live Markdown and Chinese/light
compact review and refusal.

The baseline no-op suite retained five failures out of six, including one malformed
nested-list fixture (an ordered list starting at 3 needs separation from its parent
paragraph). The corrected fixture retains its numbering and definition assertions.
The first type check used stale generated locale declarations; the ordinary full
build updates them and both subsequent comprehensive checks pass.

`.artifacts/live-window-drops-progress.json` and
`.artifacts/verify-live-window-drops.py` retain the source/build boundary, corrected
fixture, failures, inspected screenshots and unchanged earlier evidence.

## Remaining boundary

The new visual journey moves/copies a paragraph while retaining rendered media;
it does not qualify arbitrary mixed selections spanning multiple widgets. This
scope uses Linux X11 clients in a private Mutter session. Native Wayland, other
platforms, unrelated Hosts/workspaces, live-collaboration transfers, broader
format/provider fidelity and full daily-writing or layer acceptance remain open.
