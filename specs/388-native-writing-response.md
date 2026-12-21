# Responsive native writing with the original recovery path

Date: 2026-12-16. Status: scoped implementation and verification complete. The
complete forty-requirement program remains active and incomplete.

Long native notes should remain responsive while keeping local autosave, immediate
recovery, rich comments and ordinary undo. Spec 387's measured 5,000-passage native
input misses the existing 100 ms p95 target in two of three runs. The response is
to remove unnecessary work from the writing path, without delaying recovery or
introducing another persistence owner.

## Root cause and final change

The native comment component observes `editor.prosemirrorState.doc` through
BlockNote's maintained `useEditorState` hook. Its default deep comparator calls
the ProseMirror node's `toString()` method. This walks the whole document while
checking React subscriptions and again while rendering, even when the comments
panel is closed and no thread exists. The retained CPU profiles show these calls
under the selector comparator and `useSyncExternalStoreWithSelector`.

The selector now uses the public `equalityFn: Object.is` option. ProseMirror
documents are immutable: an unchanged tree keeps its identity, and a document
transaction supplies a new tree. The existing effect still updates comment
positions after actual content or mark changes. Selection-only transactions do
not require a whole-document string comparison. The same public hook is already
used with identity comparison by the native search and web-selection components.

This is the only final product change. Existing Harness Store persistence,
recovery encoding/readback, save timers, local files, source buffers, comments,
permissions, close/crash guards and module lifecycle remain byte-for-byte unchanged
from the preceding accepted product inputs outside this selector and its comment.

## Retained experiment

Build 164 tests caching the expected JSON of unchanged block snapshots for
recovery readback, while retaining the original Store's complete synchronous
write. Its 51 domain cases pass; an intentional malformed-data fixture first
needs an explicit `unknown` cast to pass types. The 5,000-passage actual journey
passes saves/undo/restart but native p95 is still 102.0 ms, above the target.

The profile identifies the separate comment-selector bottleneck. Build 165
removes the experimental encoder, restores `documents.ts` exactly and applies
only the selector correction. No custom JSON cache is shipped. Candidate source,
tests, type failure, build and measurement remain retained under `.artifacts`;
their evidence is not attributed to the final implementation.

## Verification and boundaries

Build 165 passes the 54 affected domain cases, focused source/scenario types and
ten existing engineering checks. The original performance scenario, corpus,
requested 15 ms key spacing, keydown-to-two-frames measurement, CPU profiling,
exact saved-content/undo checks, opaque blocks, PNG bytes and restart remain
unchanged from spec 387's final fixture. Candidate sizes retain the 50 ms target
at 2,000 passages and 100 ms at 5,000. No build, type check or CPU-heavy tests run
during measurements. Actual event-dispatch delay and retained renderer heap are
reported separately; these are not physical keyboard/compositor timings.

Final qualification repeats 5,000 passages three times and 2,000 once. All four
complete writing journeys pass actual local saves, exact Markdown and opaque
native content, PNG bytes, undo/redo and application restart. Page/console errors
and model requests are empty. Both formats meet their unchanged candidate p95
target in every measured run.

| Passages | Run | Native p95 | Markdown p95 | Target |
| --- | --- | --- | --- | --- |
| 5,000 | 204 | 72.2 ms | 77.2 ms | 100 ms |
| 5,000 | 205 | 87.0 ms | 58.7 ms | 100 ms |
| 5,000 | 206 | 76.0 ms | 60.3 ms | 100 ms |
| 2,000 | 207 | 34.7 ms | 42.6 ms | 50 ms |

The median of the three native 5,000-passage p95 measurements changes from
101.5 ms on build 163 to 76.0 ms on build 165, approximately 25% lower in this
corpus. Build-input comparison identifies only the comment selector as changed.
The benchmark fixture and navigation are identical. These short distributions
do not establish sustained use, physical-keyboard latency or all-document scale.
Markdown implementation is unchanged; its timing variation is not attributed to
this native change.

Separate 5,000-passage event-dispatch p95 is 7.2–11.8 ms for native and 3.5–3.7 ms
for Markdown; the 2,000-passage values are 0.4 and 3.7 ms. The primary response
metric excludes this delay. These figures remain individual short-run samples.

The final run-206 native CPU profile records no sampled self time in `toString`
or `toStringInner`; the previous profiles identify the whole-tree comparison
there. Collected renderer JavaScript heap is 85.34–85.39 MB at 5,000 passages and
71.32 MB at 2,000, compared with the retained baseline's 83.89–85.39 MB and 71.47 MB.
No reduction in total memory, peak allocation or sustained growth is claimed.
The final 5,000-passage native and 2,000-passage Markdown screenshots were inspected;
both show actual saved writing beside Terminal.

All seventeen desktop regression workflows pass in run 208. Comments, replies,
anchors, reading, independent and shared panes, incomplete source, immediate close,
storage denial and real Client/Host crashes retain their existing acceptance
contracts. Both native and Markdown invited recovery workflows pass. The test
inputs remain unchanged during execution, and both the test process and private
desktop launcher exit successfully. Six actual screenshots were inspected across
long writing, comments, Chinese/light layout and crash recovery. The app and
renderer termination scenarios recover writing from the original recovery owners.

Build 165 contains 752 inputs and 1,190 outputs. Compared with build 163, the only
changed product input is the comment-selector file. All 2,795 retained prior files,
including 53 preceding progress/validation receipts, remain unchanged. The final
receipt and its verifier are `.artifacts/native-recovery-response-progress.json`
and `.artifacts/verify-native-recovery-response.py`. Candidate build 164 remains
separate evidence; its discarded cache does not contribute to final acceptance.

All forty requirements remain intact. This increment cannot establish overall
Notion/Obsidian parity, sustained or media-heavy performance, many-note scale,
physical input, other platforms, accessibility, full portability, retention,
sync, publication or collaboration acceptance.
