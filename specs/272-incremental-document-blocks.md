# Responsive block editing

Status: scoped conversion/recovery optimization verified; larger-document
performance and the full program remain incomplete.

This increment continues the daily-writing quality work in spec 271. Its
2,000/5,000-passage corpus and 50/100 ms native p95 targets remain unchanged.
The three-layer editor program remains active and incomplete.

## Changes through the existing owners

BlockNote 0.57.1 caches block objects by immutable ProseMirror node. The installed
`nodeToBlock` implementation in `getDefaultSlashMenuItems-DfDOr807.js` and
`BlockNoteEditor.blockCache` confirm this behavior. Rove previously discarded
that sharing: every input rebuilt the original-block index, restored all blocks,
cloned the entire tree through JSON and scanned every attachment again.

`DocumentBlockConversion` now follows those immutable snapshots. A live editing
view retains unchanged normalized blocks, converts changed content through the
same JSON boundary and checks the original archive identity before reuse.
Descendants are checked independently even when their parent editor node has not
changed, so outside metadata updates cannot remain hidden behind a cached parent.
The existing one-shot converter remains available to clipboard/layout actions.

`DocumentBlockArchive` retains a weak mapping from immutable canonical blocks to
their flattened data. It records each snapshot's own attachments once, restores
older snapshot identities on undo, and keeps historic attachment references.
ProseMirror still owns transactions and undo. Document/pane disposal owns both
caches; no additional runtime or persistent registry is introduced.

Recovery verification reuses standard JSON for unchanged saved merge bases.
The original Client Store still receives and synchronously writes the complete
plain recovery value. Verification compares actual storage against the complete
expected JSON. Existing storage-removal/corruption/denial/retry handling remains;
the new regression compares exact original-Store bytes across multiple documents,
escaped content, unfinished source, new typing during a save and a changed base.

A successful save can return an unchanged editing tree in a new transport object.
That previously made `DocumentEditors.synchronize()` rebuild each pane's full
ProseMirror document. The buffer now reuses submitted block identities only when
their JSON equals the returned blocks. It accepts the returned version, metadata
and any changed blocks. Newer typing during an in-flight save follows the original
revision rule; the returned record remains the saved merge base.

## Verification approach

Domain cases cover structural sharing, table/inline optional-field normalization,
opaque payloads, independently changed/removed descendant metadata, deletion,
undo, reorder, duplicate redo and historic attachment ownership. They compare
incremental output with the previous full conversion and explicit expected data.
A separate save-echo case verifies both reuse of unchanged blocks and acceptance
of authoritative metadata or changed blocks.

The desktop corpus remains `tests/document-scale-desktop.spec.ts`: actual
keyboard input, actual-file autosave, undo/redo, preserved future-block data,
exact PNG/Markdown bytes and app restart in temporary profiles. Input timing
remains keydown to two animation frames with CPU profiling enabled, not a
physical-keyboard/compositor measurement. No model inference is used.

The corpus now also collects the renderer heap **after** input/save/undo
measurements. Explicit garbage collection happens only after the timings and
is followed by re-opening the retained native view and restarting the app.
`heapAfterCollection` separates retained renderer heap from an arbitrary heap
snapshot. It does not measure whole-app RSS, peak memory or sustained-use growth.
The additional collection step is absent from runs 01–02 and present from run 03.

The first focused run used attachment fixture URLs without the required digest
directory, so two attachment expectations failed. Corrected fixtures use the
original managed-path format; production path rules are unchanged. The failed
`incremental-blocks-domain-01.log` is retained. Run 02 passes all 21 focused cases;
run 03 passes 36 recovery/conversion cases; run 04 passes 37 including save echo.

## Measurement boundaries

| Carrier | Changes | Recorded evidence |
| --- | --- | --- |
| Writing-scale build 02 | Previous recovery-copy/status-write optimization | Spec 271: final native p95 44.4/131.5 ms at 2,000/5,000 passages |
| Incremental-blocks build 01 | Incremental block conversion and archive | Desktop run 01: 5,000-passage native p50 69.7 ms, p95 106.0 ms; content journey passes |
| Incremental-blocks build 02 | Adds cached merge-base JSON for recovery verification | Desktop runs 02–07; three runs per size, including post-measurement heap collection from run 03 |
| Incremental-blocks build 03 | Adds guarded identity reuse after successful saves | Desktop runs 08–13: three measurements per size; all content journeys pass |

Evidence uses `.artifacts/incremental-blocks-*` logs/manifests; the shared corpus
continues to print its actual `.artifacts/writing-scale-desktop-*` metric and
profile directory. Never infer the carrier from that directory prefix alone.
Builds run only after the previous desktop launchers finish.

## Final-build measurements

Each row includes three runs on build 03. These are per-run distributions from
the same short writing sequence, not a pooled estimate or a sustained workload.

| Passages | Runs | Native p50 range | Native p95 range (median) | Target | Collected renderer heap |
| --- | --- | --- | --- | --- | --- |
| 2,000 | 09, 11, 13 | 28.1–28.5 ms | 33.2–34.8 ms (33.4 ms) | 50 ms; all three runs meet it | 67.80–67.93 MB |
| 5,000 | 08, 10, 12 | 66.5–66.7 ms | 86.1–118.2 ms (117.1 ms) | 100 ms; two runs miss it | 79.23–79.26 MB |

Compared with spec 271's final single-run native p95 of 44.4/131.5 ms, the
increment improves this measured workload, especially at 2,000 passages. The
5,000-passage requirement remains **unmet**. Run 12 alone falls below the target;
its event-dispatch delay p95 is also higher (31.2 ms versus 15.2–15.4 ms in the
other two runs). The keydown-to-frame metric excludes that delay. Do not select
only the best run or claim complete performance acceptance.

All six final-build journeys verify actual-file saves, undo/redo, opaque data,
original PNG bytes, reopening after collection and app restart. Page/console
error lists and model requests are empty. Markdown p95 is 35.2–42.5 ms for 2,000
passages and 79.1–82.5 ms for 5,000; this increment does not change Markdown typing
or claim a Markdown performance improvement. The save-echo identity guard avoids
unnecessary pane reconstruction but did not materially improve continuous-input
p95 in these observations.

`.artifacts/incremental-blocks-comparison-03.json` records all thirteen measured
runs and their build boundaries. The collected heap figures measure retained
renderer JavaScript allocations after both documents have been opened; they are
not whole-app memory, peak allocation or sustained-use bounds. Earlier spec 271
heap readings were uncollected snapshots and are not directly comparable.

The final native 2,000-passage screenshot from run 13 and Markdown 5,000-passage
screenshot from run 12 were inspected. Content and local-save status are visible,
but the library's controls remain dense, the document filter label is clipped
and the writing area is narrow beside Terminal. This increment changes no visual
layout and does not close those usability gaps.

The affected media/PDF and Chinese/light/narrow column screenshots were also
inspected and retained in `incremental-blocks-ui-review-03`. Local media, inline
PDF pages and stacked column content remain visible. The multi-pane media view
still leaves a narrow writing surface; these images do not establish broader
codec coverage or visual-quality acceptance.

## Final verification

- `incremental-blocks-domain-05.log`: all 479 editor domain tests pass, including
  the five additional conversion, exact-recovery and authoritative-save cases.
- `incremental-blocks-renderer-types-03.log`,
  `incremental-blocks-scenario-types-01.log` and
  `incremental-blocks-host-types-01.log`: final renderer, changed scenarios and
  Host types pass with no emission.
- `incremental-blocks-gates-01.log`: original locale, Harness integrity, shell,
  API, Slot and Slot-test gates pass.
- `incremental-blocks-build-03.log`: final desktop build succeeds. No product
  inputs or built outputs were rebuilt during desktop verification.
- `incremental-blocks-desktop-08.log` through `-13.log`: all six final-build
  writing journeys pass. The performance target is evaluated separately above.
- `incremental-blocks-desktop-14.log`: all 26 affected final-build desktop cases
  pass. They cover block operations and transfers, columns, external module
  blocks, rich clipboard/tables/find-replace, shared and independent panes,
  source drafts, attachment ownership, reading, cross-format reuse, references,
  history, technical writing, media, actual-file saves on close/quit, actual
  permission failures/retry, and renderer/whole-application recovery.
- `incremental-blocks-process-audit-03.json`: all fourteen private launchers are
  terminal, with no live owned processes. All profiles/workspaces were temporary;
  daily settings and the selected cloud configuration were not changed.
- `incremental-blocks-verification-03.json`: all 221 scoped product hashes match
  build 03, with exact scenario, built-output, evidence and documentation hashes.
  Only the five product files described above differ from writing-scale build 02.
  Four final screenshots were inspected. This is scoped editor verification,
  not whole-repository release or complete Notion/Obsidian qualification.

The failed initial attachment fixtures remain in `incremental-blocks-domain-01.log`;
no production path validation was relaxed. Earlier build measurements remain in
their own logs and are not promoted to final-build evidence.

## Remaining program work

The 5,000-passage target remains unmet. Many-note and media-heavy corpora, sustained
memory, visual density, broader writing/interop/accessibility quality, retention,
publication and collaboration remain requirements of the full program. The goal
must remain active rather than being marked complete from these scoped checks.
