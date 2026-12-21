# Responsive source writing and recovery

Date: 2026-12-14. Status: scoped Linux qualification complete; the complete three-layer
editor program remains active and incomplete.

Continue daily-writing performance through the existing CodeMirror state,
original Harness Client Store, file writers, recovery, attachment and pane owners.
All forty requirements in specs 199/200 remain intact. This increment does not
substitute a performance benchmark for writing, interoperability or delivery.

## Measured bottleneck

The unchanged Markdown-link-authoring build 04 is the baseline. All 247 product
inputs and 830 compiled files match its manifests before measurement. The original
`tests/document-scale-desktop.spec.ts` remains unchanged: actual keyboard input,
15 ms requested key spacing, keydown to two animation frames, separate dispatch
delay, CPU profiles, exact local saves, undo/redo, opaque native blocks, PNG bytes
and application restart. Native and Markdown notes remain beside Terminal in a
1440-by-1000 software-rendered private Linux desktop. No model calls are made.

Three baseline runs per size are retained, including the first 5,000-passage run
that misses the source target. These are individual short-run distributions,
not a pooled or sustained-use estimate.

| Passages | Baseline runs | Native p50 range | Native p95 range | Markdown p50 range | Markdown p95 range |
| --- | --- | --- | --- | --- | --- |
| 2,000 | 02, 04, 06 | 26.5–26.7 ms | 33.2–34.2 ms | 34.2–35.0 ms | 43.2–48.4 ms |
| 5,000 | 01, 03, 05 | 59.4–60.0 ms | 77.1–95.2 ms | 69.8–71.3 ms | 80.2–111.6 ms |

The original candidate p95 budgets remain 50 ms at 2,000 passages and 100 ms at
5,000. Content-test success does not assert these budgets. Historical spec 272
records two native 5,000-passage misses; the current baseline's three native runs
are below the budget. The source baseline still has one miss. Neither fact
establishes whole-product performance acceptance.

The first source CPU profile attributes approximately 977 ms of sampled self
time to repeated snapshot description, 418 ms to UTF-8 encoding and 494 ms to
`localStorage.setItem`. Each source pane and the public snapshot separately
serialize the same complete recovery draft. Deferred parser/widget transactions
also persist that draft again although they change no recovery data. Native
recovery serialization remains a separate cost and is unchanged here.

## Changes

- UTF-8 sizes follow CodeMirror's public immutable `Text` tree. A weak cache
  reuses unchanged branch sizes; only changed leaves are encoded. Branches are
  separated by newline bytes, so their boundaries cannot join surrogate halves.
  Actual-file size adds the extra CR bytes preserved by the existing raw-source
  field. The original normalized-content admission limit stays unchanged.
- One publication computes document summaries and recovery durability once for
  all source panes and the public snapshot. Expected standard JSON is cached by
  the immutable draft root; actual storage is still read on each publication.
- Persistence compares all recovery content and small view records. A display
  transaction with unchanged data avoids rewriting the complete draft. Missing,
  corrupted or denied storage still triggers a fresh original-Store write.
- Real edits, selections, reading modes/positions, attachment receipts/failures,
  file identities and save bases remain synchronous plain-value writes through
  the original Harness Store. There is no debounced recovery, new storage schema,
  replacement runtime or change to original file saving and undo.
- Formatting-toolbar focus uses the original CodeMirror focus-change effect.
  It no longer dispatches a view update from the content focus-event microtask.
  The toolbar's field identity retains its own keyboard focus without adopting
  a neighboring editor's toolbar.

The retained expected JSON adds memory proportional to the latest source draft
collection. Report collected renderer heap alongside timing; this optimization
does not claim reduced whole-app memory or sustained-use growth.

## Qualification

Domain coverage compares sizes with standard UTF-8 encoding through shared trees,
Unicode/surrogate edits, line-ending-only changes and the original size limit.
Controller coverage checks complete immediate original-Store bytes, display-only
write avoidance, deletion/corruption/denial/retry, independent source panes,
selection/viewport restoration, attachment-only changes and typing during a save.

Actual desktop qualification repeats both sizes three times on unchanged build
01, followed by source writing, panes, links, reading, source ownership,
permission-failure, immediate-close and crash-recovery regressions. No build,
type check or CPU-heavy domain work runs during the performance measurements.
Each launcher must be terminal before another build or desktop measurement.

## Build 01 measurements

All six build-01 writing journeys pass actual-file saves, undo/redo, preserved
native opaque content, exact PNG/Markdown bytes, reopening and application
restart. Page/console errors and model requests are empty. All six individual
native and all six source distributions meet their unchanged candidate budget.

| Passages | Runs | Native p50 range | Native p95 range | Markdown p50 range | Markdown p95 range | Budget |
| --- | --- | --- | --- | --- | --- | --- |
| 2,000 | 02, 04, 06 | 26.1–26.8 ms | 32.0–34.3 ms | 25.6–26.4 ms | 39.7–41.6 ms | 50 ms |
| 5,000 | 01, 03, 05 | 58.4–59.3 ms | 76.8–87.9 ms | 44.7–47.9 ms | 52.7–55.1 ms | 100 ms |

At 5,000 passages, the median of the three Markdown p95 values moves from
80.4 ms to 53.2 ms. The original native implementation is unchanged, so the
native variation is not presented as an optimization result. The benchmark
excludes event-dispatch delay: source dispatch p95 is 0.4–1.1 ms at 2,000 passages
and 2.5–6.4 ms at 5,000, compared with baseline ranges of 10.1–10.5 ms and
0.8–4.5 ms respectively. These are not physical-keyboard/compositor timings.

The first build-01 profile reduces sampled source `setItem` self time from
approximately 494 ms to 227 ms. Full-document UTF-8 encoding is no longer among
the leading self-time entries. Expected recovery JSON is serialized once per
changed draft rather than again for every pane and presentation transaction.

After both formats have been opened and explicit garbage collection has run,
renderer JavaScript heap is 70.50–70.51 MB at 2,000 passages and 83.35–83.52 MB at
5,000. Baseline ranges are 68.40–68.43 MB and 79.86–80.00 MB. This is an observed
increase of about 2.1/3.5 MB, consistent with retaining one complete expected
recovery JSON value. Collection happens after input/save/undo checks. The figures
are not whole-application RSS, peak allocation or a sustained-use bound.

The build-01 5,000-passage Markdown screenshot from run 05 and 2,000-passage native
screenshot from run 06 are inspected. Actual content and saved status are
visible beside Terminal. The retained library leaves a narrow writing surface;
this performance increment changes no layout and does not establish complete
visual or writing-quality acceptance.

All twelve baseline/build-01 measurements and their metrics locations are retained
in `.artifacts/writing-response-comparison.json`. Baseline provenance remains
`writing-response-baseline-provenance.json`; the build-01 product/build hashes
remain `writing-response-inputs-01.json` and `writing-response-compiled-01.json`.

## Actual focus regression and repair

Build 01 passes all 645 editor domain cases and eighteen of nineteen desktop
regressions. The remaining actual Electron permission-failure case exposes a
selection defect: after inspecting the save error, replacing the source body
appends the new content instead. Two isolated repeats also fail. The original
assertion and input remain unchanged; this is not resolved by weakening the test
or accepting the appended result.

The retained probe records a full browser selection immediately before a
focus-triggered view update, while CodeMirror still has the previous caret at
position 39. That view update collapses the DOM range before `selectionchange`
and `beforeinput`; the subsequent input is consequently appended. The previous
formatting toolbar dispatches its own focus microtask before the original
selection observer can settle. The source controller's persistence optimization
does not authorize replacing that selection.

The toolbar now follows `EditorView.focusChangeEffect`. Its existing toolbar
withdrawal handling remains, with the owning field distinguishing peer editors.
This removes the competing content-focus dispatch through the original library
lifecycle. Build 03 passes the unchanged failing actual Electron workflow,
including exact replacement, saving and restart. Both mounted Chrome focus and
keyboard/pointer toolbar checks also pass. Those mounted cases already passed on
the earlier source; they supplement, rather than reproduce, the Electron failure.

The first focus-fix type checks reject an `Element` passed to the public
`findFromDOM(HTMLElement)` API. An explicit `closest<HTMLElement>` result fixes the
type; build 03 is the final carrier. Builds 02/03 have the same intended runtime
logic, but final evidence remains attributed to the actual tested build.

Retained evidence:

- `writing-response-regression-01.log`: eighteen passes and the original failure.
- `writing-response-retry-01.log`: two repeated actual failures, with traces.
- `writing-response-probe-01.log` and the scoped `focus-events.json`: the observed
  DOM/model selection transition; the temporary probe source is retained under
  `.artifacts`, and its executable copy is removed from `tests`.
- `writing-response-focus-01.log`: two mounted Chrome cases on the earlier code.
- `writing-response-types-02.log` and `writing-response-scenario-types-03.log`:
  the retained type error.
- `writing-response-retry-02.log`: the repaired actual case and both mounted
  cases pass on build 03. Final renderer/scenario types pass separately.

## Final build 03 measurements

The final performance corpus repeats both sizes three times after the focus
correction. All six journeys pass exact local saves, undo/redo, preserved native
opaque content, PNG/Markdown bytes, reopening and application restart. Both
formats meet the unchanged candidate p95 budget in every run. Page/console errors
and model requests are empty. Build-01 timing is not substituted for these final
measurements.

| Passages | Runs | Native p50 range | Native p95 range | Markdown p50 range | Markdown p95 range | Budget |
| --- | --- | --- | --- | --- | --- | --- |
| 2,000 | 08, 10, 12 | 26.7–27.2 ms | 33.0–35.0 ms | 27.1–27.5 ms | 41.1–43.9 ms | 50 ms |
| 5,000 | 07, 09, 11 | 58.8–59.9 ms | 82.5–96.6 ms | 42.8–45.9 ms | 47.6–52.5 ms | 100 ms |

At 5,000 passages, the median of the three Markdown p95 measurements is 48.1 ms,
compared with 80.4 ms on the baseline, approximately 40% lower. The native editing
implementation remains unchanged; its variation is not an optimization result.
The separate source dispatch-delay p95 ranges are 0.4–0.7 ms at 2,000 passages
and 1.1–6.3 ms at 5,000. The latter distribution is higher than the baseline's
0.8–4.5 ms; the primary keydown-to-two-frames metric excludes that delay. These
measurements do not establish physical-keyboard or compositor latency.

Collected renderer JavaScript heap is 70.50–70.55 MB at 2,000 passages and
83.34–83.57 MB at 5,000, an observed increase of about 2.1/3.5 MB over the baseline.
The retained expected recovery JSON trades additional memory for less repeated
serialization. Collection occurs after typing, saving and undo checks. Neither
whole-application RSS nor sustained memory growth is qualified here.

The final 5,000-passage Markdown screenshot from run 11 and 2,000-passage native
screenshot from run 12 are inspected. Content and saved status are visible beside
Terminal. The open library still narrows the writing surface; no layout change or
complete visual acceptance is claimed. All eighteen baseline/build-01/build-03
measurements remain in `.artifacts/writing-response-comparison.json`, with their
original metrics, screenshots and CPU profiles.

## Final regression qualification

The full affected desktop set is repeated after the focus correction. The
build-03 link-authoring journey reports a strict locator ambiguity: the test
opens Editor actions, then searches the entire editor for "Insert or edit link"
while the formatting tooltip can still contain its identically named button.
The retained error reports two matches before any click is attempted. The
scenario now scopes menu actions to the opened `details` menu. Its first retry
gets past the ambiguous link action but cannot find Editor settings inside that
menu: in the wide layout, settings is a separate visible toolbar button and the
compact menu entry is hidden. The final scenario uses that visible settings
button directly. Every content, saved-byte, focus, undo and restart assertion
remains unchanged. Product build 03 remains unchanged. The original scenario is retained as
`.artifacts/writing-response-link-scenario-before-selector-fix.ts`; the failed
run retains its error context, final DOM, screenshot and process record. The first
selector retry retains its own trace and intermediate scenario source.

The broad build-03 run reports eighteen passes and one failed scenario.
`writing-response-link-retry-02.log` then passes the complete corrected link
journey on the unchanged product build, including panes, module/app restart,
manual drafts, actual local bytes and Chinese/light/narrow controls. All nineteen
distinct affected desktop workflows therefore have passing final-product
evidence across these runs; this is not a claim of one clean nineteen-pass run.
The actual save-error focus case also passes in the broad run. Its inspected
screenshot contains only the intended replacement, with the pending draft and
permission error visible.

Verification boundaries:

- `writing-response-domain-02.log`: all 645 editor domain cases pass before the
  focus correction. `writing-response-domain-04.log`: all 72 affected cases pass
  on final product source. The full suite is not relabeled as a final-source run.
- `writing-response-retry-02.log`: the unchanged actual Electron focus failure
  and both mounted Chrome focus/toolbar checks pass on build 03.
- `writing-response-types-03.log` and `writing-response-scenario-types-06.log`:
  final renderer and the focused source/focus scenario types pass. The latter
  configuration did not include the corrected link-authoring scenario; its
  desktop run, rather than that type check, is the evidence above. Spec 299's
  `writing-room-scenario-types-01.log` subsequently includes that file explicitly
  and passes. Earlier type failures remain.
- Original Harness, shell integration, API, Slots, Slot tests and locale gates
  pass in their `writing-response-*-02.log` records. Locale coverage is 2,702
  messages and 278 owned source files; 5,099 original Harness source/artifact
  files remain unchanged.
- The final validation checks all 247 product inputs and 830 compiled files
  against build 03, the unchanged performance scenario, all eighteen measured
  journeys, all forty original requirements, retained failures and exact
  test-only locator changes. All twenty-six private launchers are terminal,
  with no live owned processes. The three final screenshots have been inspected.
- `.artifacts/writing-response-final-validation.json` records source, test,
  document, log and process evidence. No local inference, real-model request,
  daily profile change, replacement runtime or storage schema is introduced.

This increment cannot complete the full program: broader writing, media-heavy
and many-note performance, sustained memory, platform/input coverage,
interoperability, retention, sync, publication and collaboration remain required.
