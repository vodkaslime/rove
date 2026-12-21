# Long-document writing

Status: scoped recovery optimization verified; performance program incomplete.
This increment measures and reduces native recovery work; it does not complete
the three-layer document-editor program.

## Problem and scope

An editor that saves correct bytes can still be uncomfortable to write in.
The actual desktop baseline shows native input becoming noticeably slower as
the document grows. This is a daily-writing quality gap, not an absent control.

`DocumentSession.emit()` previously serialized and persisted the full recovery
on status-only changes as well as edits. Its v2 recovery also included the active
document twice, in `documents` and in the legacy `current` field. The original
Client Store serialized that redundant payload synchronously; the editor then
serialized it again to verify browser persistence.

The change keeps the original Store as the synchronous writer and retains every
actual edit, all dirty documents, merge bases, unfinished source and opaque data.
The stored v2 value omits the redundant `current`; existing v2 readers already
restore `documents`. Legacy v1 recovery and the public in-memory fallback retain
their existing contracts. File autosave timing, guarded writes, undo, original
attachments and runtime ownership remain unchanged.

Immutable recovery records permit reusing the expected JSON for status-only
updates. Every emission still reads actual storage. Removal, corruption, denied
reads and failed writes cannot inherit an earlier successful durability status;
the original Store receives a fresh root when a write must be retried. Changed
recovery is written immediately, without a new debounce.

## Repeatable corpus and measurement

`tests/document-scale-desktop.spec.ts` uses the actual private Linux desktop,
original launcher and a temporary workspace/profile. It creates equivalent
2,000- and 5,000-passage native/Markdown documents with English and Chinese text.
Native content includes headings, lists, a preserved unknown block and 10/25
references to one small local PNG. This is a long-writing corpus, **not** a
many-note or media-heavy corpus. The latter remain required by spec 199.

The journey uses actual keyboard input with a 15 ms requested interval, captures
CPU profiles, verifies actual-file autosave and exact Markdown bytes, performs
undo/redo, checks opaque data and PNG bytes, then restarts the app and verifies
both files. Page/console errors and model requests must be empty.

Recorded timings include startup, document open/reopen, typing, dispatch delay,
long tasks and renderer heap. The per-key metric runs from captured keydown to
two animation frames; it is a paint proxy, not a compositor presentation or
end-to-end physical keyboard measurement. CDP profiling adds overhead. The
private test uses software rendering and a 1440 × 1000 desktop with the editor
beside Terminal. Performance comparisons require the same corpus and setup,
with builds and CPU-heavy checks stopped during measurement.

Candidate quality budgets are p95 <= 50 ms for 2,000 passages and <= 100 ms for
5,000 passages. These are explicit development targets, not cross-machine
guarantees. Repeat measurements and inspect the distribution before accepting
them. Correct-content test success alone does not establish either budget.

Run each corpus separately after building and stopping other desktop instances:

```sh
python3 scripts/test-editor-desktop.py pnpm exec playwright test \
  --config tests/desktop.config.ts tests/document-scale-desktop.spec.ts
ROVE_WRITING_BLOCKS=5000 python3 scripts/test-editor-desktop.py \
  pnpm exec playwright test --config tests/desktop.config.ts \
  tests/document-scale-desktop.spec.ts
```

## Baseline: library-sync build 11

Machine: AMD Ryzen 7 8745H, 16 logical cores, approximately 30.24 GB RAM.
Each row is one recorded run; variation is not yet established.

| Passages | Native / Markdown bytes | Native key p50 / p95 / max | Markdown key p95 | Native open | Renderer used heap |
| --- | --- | --- | --- | --- | --- |
| 2,000 | 465,812 / 285,009 | 46.3 / 60.1 / 65.4 ms | 40.3 ms | 1,042.6 ms | 134.75 MB |
| 5,000 | 1,167,287 / 714,189 | 140.8 / 167.0 / 265.6 ms | 58.6 ms | 3,172.8 ms | 193.20 MB |

Evidence: `.artifacts/writing-scale-desktop-01.log` and `-02.log`, with metrics,
profiles and screenshots in `writing-scale-desktop-Hs3EmB` and
`writing-scale-desktop-SLLBcX`. Both content journeys pass; both native p95 values
miss the candidate budget. The 5,000-passage screenshots were inspected: content
is present, but the library controls remain dense and a filter label is clipped.
No broader visual-quality acceptance is claimed.

## Verification and remaining work

The new domain regression verifies immediate exact recovery, unchanged-state
write avoidance, opaque data and merge-base preservation, actual storage removal
and corruption, failed-write retry, denied reads and restart. Its first run
called the wrong pane helper; that failed log is retained as
`.artifacts/writing-scale-domain-01.log`. The fixture now uses `activatePane`.

The original nonfatal behavior also covers invalid in-memory extension data that
cannot be serialized. A separate regression retains that data in the fallback,
reports it as undurable and permits session construction; it does not claim that
non-JSON values can be saved as documents. Build 02 adds this serialization-error
guard to build 01. The fixture intentionally bypasses the JSON type contract;
its initial missing cast is retained in `writing-scale-scenario-types-02.log`.
The corrected scenario type check passes in `-03.log`.

### Measured improvement and its limits

Build 01 has three optimized runs per size (`writing-scale-desktop-03.log`
through `-08.log`). Native p95 ranges are 41.8–45.1 ms for 2,000 passages and
122.7–135.2 ms for 5,000 passages. All six actual-content journeys pass.
Build 02 repeats both corpora after adding the serialization-error guard:

| Passages | Native key p50 / p95 / max | Markdown key p95 | Native open / reopen | Renderer used heap |
| --- | --- | --- | --- | --- |
| 2,000 | 37.7 / 44.4 / 58.4 ms | 42.7 ms | 1,067.2 / 677.8 ms | 72.13 MB |
| 5,000 | 89.9 / 131.5 / 162.5 ms | 89.0 ms | 2,249.1 / 1,949.6 ms | 95.63 MB |

Final evidence is `writing-scale-desktop-09.log` and `-10.log`, with metrics,
profiles and images in `writing-scale-desktop-98qfL4` and
`writing-scale-desktop-qpgEjH`. Page/console error lists are empty. The native
2,000-passage screenshot and Markdown 5,000-passage screenshot were inspected;
the dense controls and clipped filter label remain visual gaps.
`writing-scale-comparison-02.json` records all ten measured runs and the explicit
candidate-budget result. The native 5,000-passage budget remains **unmet**.

The final 5,000-passage native profile attributes about 900 ms of sampled self-time
to `setItem`, versus 1,765 ms in the baseline; `emit` falls from about 1,758 to
852 ms. The same writing sequence finishes sooner, including fewer intervening
save/status cycles. These totals support the recovery-work improvement; they do
not identify all remaining layout/conversion costs. Markdown has no product
change in this increment, and its measured variation is not an optimization
claim. Startup remains roughly six seconds in this private test setup.

Heap readings are single snapshots without forced collection, not peak memory
or retained-memory guarantees. This increment does not establish a memory
improvement, sustained-use bound or general Notion/Obsidian performance parity.

### Final checks

- `writing-scale-domain-03.log`: all 474 editor domain cases pass.
- `writing-scale-renderer-types-02.log`, `writing-scale-scenario-types-03.log`
  and `writing-scale-host-types-03.log`: final renderer, scenario and Host types pass.
- `writing-scale-gates-01.log`: original locale, Harness integrity, shell, API,
  Slot and Slot-test gates pass.
- `writing-scale-build-02.log`: final desktop build succeeds; scoped inputs are
  recorded in `writing-scale-build-02-inputs.json`.
- `writing-scale-desktop-11.log`: all 15 affected final-build desktop regressions
  pass. These cover native/Markdown immediate window closure and app quit,
  actual permission failures and latest-draft retry, simultaneous file/browser
  failure, renderer/whole-instance termination, independent/shared panes,
  source drafts, undo-related attachment ownership, history and reading positions.
- `writing-scale-process-audit-02.json`: all eleven private launchers are terminal,
  with zero live owned processes. Daily profiles were not used.
- `writing-scale-verification-02.json`: all 221 scoped product input hashes still
  match, with built-output/scenario/evidence hashes and exact build boundaries.
  This is scoped editor evidence, not a whole-repository release qualification.

Broader block conversion costs, Markdown publication, mixed libraries,
media-heavy writing, accessibility, visual density and the remaining program
stay open. The full goal must not be marked complete from these scoped results.
