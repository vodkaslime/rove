# Document tabs and retained editing state

Date: 2026-12-11. Part of the [complete editor program](199-document-editor-program.md).
The subsequent [independent-pane implementation](204-independent-document-panes.md)
supersedes this checkpoint's single-pending-document and independent-pane limits.
The original checkpoint and its evidence remain recorded below.
This increment implements the tab/navigation foundation of D17. Independent
side-by-side views and simultaneous editing of the same document are still open;
this is not acceptance of D17 or the complete three-layer program.

## Interaction

Structured documents have named tabs in the existing document toolbar. Opening a
note keeps previous notes open. Up to 24 documents can remain open in one editor
module; the library still contains every saved document. A searchable switcher,
library navigation and back/forward history continue to work.

Tabs support pointer activation and arrow/Home/End keyboard navigation. Pinning
places a document before unpinned tabs and removes its close affordance until it
is unpinned. Pinning is distinct from library favorites. Closing a tab does not
delete its file. Closing the final tab leaves an empty editor, including after
restart; the library remains available for reopening documents.

Each visited tab retains its BlockNote instance and preservation archive during
switching, including independent undo/redo history. Only the selected editor DOM
is mounted. Returning from the separate source editor also reuses that instance.
Closing the module or restarting the application releases in-memory undo history;
durable document versions continue to provide historical recovery.

Scroll and text selection positions are remembered separately from document
content. The original Client Store persists open identities, paths, selected tab,
pins and positions. Position restoration verifies the file version and validates
the selection against the current editor document. Arbitrary table/block selection
restoration across restart is not established by this increment.

## File and lifecycle behavior

Canonical documents remain actual local files, written through the original Host
filesystem with version guards. View metadata never replaces document storage or
pending recovery. Startup resolves saved identities against the actual library,
so moved notes can reopen and missing notes cannot accidentally open another file
occupying an old path.

Every switch reopens the file through the existing service. An unchanged version
retains its editing generation and cached editor; an external change starts a new
generation using the new content. Older callbacks must match both document ID and
generation before writing. They cannot mutate a different active document.

Switching and closing currently flush the selected document first. A failed save
keeps that tab selected, editable and recoverable. It does not silently discard
the draft or close the tab. A conflict copy transfers pending content into its
new document; reopening the original reads the actual original file. Copying a
clean document retains the original tab. This single pending-document boundary
remains a limitation to remove when independent editing panes are implemented.

BlockNote may temporarily unmount when its editable state changes during loading.
Scroll and selection observers ignore those transitions, so temporary empty DOM
or initial selections cannot overwrite the user's last position. Subscriptions
and timers are removed on unmount. Original Cordis activation, Settings, filesystem
authorization, module ownership and teardown remain unchanged.

## Acceptance and remaining work

The controller fixtures cover stable editing generations, pins and positions,
external-version invalidation, failed saves, stale-view callbacks, recovery copies,
closing the final tab, and validation of restored metadata.

The desktop journey exercises real files, independent per-document undo/redo,
caret and scroll restoration, source-editor round trips, restart, pins, keyboard
navigation, closing tabs, and external modification of an inactive file. Chinese
light/narrow controls are included. The final targeted run passes both the view
journey and the original document foundation in
`.artifacts/document-views-desktop-final.log`. The 30 editor tests pass in
`.artifacts/document-views-tests-final.log`. Broader regression evidence and
explicit failure/correction boundaries are recorded in the program ledger.

Still required: independent panes with concurrent dirty documents, same-document
view synchronization, full reading-mode behavior, broad accessibility and IME
qualification, large-document/cache memory measurements and the rest of the
original editor program. These are not redefined as completed by tab support.
