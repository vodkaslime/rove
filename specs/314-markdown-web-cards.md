# Web cards in ordinary Markdown

Status: implemented with scoped final-build Linux qualification. All forty original
requirements and the full three-layer program remain active and incomplete.

Markdown can author the same portable `figure data-rove-web` representation used
by native document HTML. Its ordinary anchor and description remain readable in
independent Markdown/HTML consumers. There is no executable frame in the file.
Only validated supported cards receive a live display; unknown, altered or
malformed HTML remains exact source. Original-format exports keep the file bytes.

A standalone web URL/link or empty paragraph can become a card through the
original editor actions. The dialog edits saved details and explicitly retrieves
metadata through the existing DocumentSession/Host web provider. Closing cancels
that request; stale source/pane/file versions refuse application. Original source
transforms own autosave, manual-save preferences, history and exact raw undo.

CodeMirror owns card widgets and their DOM lifetime; portals remain in the
original module React tree. Reading a saved card causes no network fetch. Existing
YouTube/Vimeo players load explicitly and retain their original origin/message,
timeout, retry and unload rules. Source/live/reading transitions and hidden views
release players. Static reading copies preserve card details and links.

Qualification must cover actual authoring, metadata success/failure/cancellation,
source fidelity, late changes, original private recovery, two panes, restart,
exports and independent consumption, native-card regression, EN/ZH and narrow
layouts. Real third-party playback remains distinct from deterministic player
lifecycle evidence. No model inference or daily desktop settings changes apply.

## Implementation and qualification notes

The first domain run exposes extra blank lines around a card in mixed-LF/CRLF
source. Boundary checks now recognize both existing line endings without
normalizing untouched slices. Runs 02–05 each pass all 85 affected cases; the final
run uses the final build-04 source. Tests cover inert HTML, retained unsupported
markup, metadata limits, explicit authoring targets, manual saves, raw undo,
failed-write recovery, stale disk/source versions and independent pane guards.

Desktop runs 01/02 expose Redo selecting the expanded HTML after a real selected
URL conversion. Merely supplying the final caret on the change transaction is
insufficient for the original CodeMirror history. The source transform now records
that caret with the existing selection-history mechanism; no extra body edit or
history owner is introduced. The strengthened domain case selects an actual URL
and verifies the first conversion's Redo caret, as well as later card updates.
Run 03 passes that path and identifies a fixture provider left inactive after
restart. The fixture explicitly activates its provider for each test launch and
resets its private request log before restart to verify zero implicit requests.

Run 04 identifies an ambiguous accessible name on the presentation select. Both
native and Markdown dialogs now give that select its explicit existing label.
Run 05 passes the complete new desktop journey on build 04: saved metadata,
manual/offline details, original-request cancellation, restart without automatic
fetches, exact Undo/Redo, explicitly loaded cross-origin player fixture, read-only
editing refusal, source-transition frame release, outside-change refusal,
original-format package, independent static HTML and Chinese/light/narrow cards
and dialog. The player fixture verifies local lifecycle, not real-service playback.
Four screenshots have been visually inspected and retained with hashes.

Final build 04 has 265 matching inputs and 842 matching compiled outputs. All 85
affected domain cases pass, as do renderer, Host and scenario types and the
original Harness, shell, API, Slot and i18n gates (2,845 EN/ZH messages).
Nine distinct desktop workflows have passing evidence on this build: the new
journey in run 05, six regression cases in run 06, Markdown suggestions in run 07
and native web cards in run 08. No product code changed between these runs.

Run 06 retains two fixture failures: empty clipboard items cannot construct a
ClipboardItem, and automatic module startup can remove Enable between observation
and click. Fixtures now preserve only actual clipboard payloads and accept the
startup transition only when Open view is visibly enabled. Run 07 passes Markdown
suggestions and exposes a stale exact-title selector in native web-card navigation;
the original tab now includes both title and path. Its corrected path-suffix lookup
passes the complete native journey in run 08, including exports, import, withdrawal,
restart and Chinese/light/narrow presentation. All failed records remain retained.

Run 06's outer launcher exited 143 while the original isolated run continued.
That inner run finished with exit 1 (six passes, two failures); it is not reported
as a passing suite. Recovery restored all 160 prior evidence file hashes. Runs
07/08 terminated normally, and the final checkpoint has no owned live processes.
The final manifest is `.artifacts/markdown-web-final-validation.json`; it verifies
source/output hashes, exact successful run boundaries, corrected scenario types,
four inspected screenshots and all forty retained requirements.

This completes the scoped Markdown authoring increment, not K07 or any program
layer. Real third-party playback, desktop-origin eligibility, broader providers,
other platforms and complete product acceptance remain open.
