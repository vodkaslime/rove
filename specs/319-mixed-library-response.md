# Mixed-library discovery and search response

Status: implemented; scoped Linux qualification complete. This increment advances
K01 and the original many-note/startup/memory quality gate. The complete program
remains active; no requirement is removed or replaced by a benchmark.

Measure real 2,000- and 5,000-note workspaces split between ordinary Markdown and
native documents. Use nested folders, repeated metadata, body-only and Unicode
queries, local media references and independent outside edits. Record cold
discovery, repeated exact-result search, actual desktop entry/search, provider
operations and memory on the same corpus before and after changes. Preserve
baselines, hardware, source/build inputs and failures.

Improve the original rebuildable indexes and presentation where measurements
show cost. The original filesystem remains authoritative; do not introduce a
second document store, stale time-window cache, alternate filesystem provider or
unbounded parallel work. Keep deterministic discovery, limits/errors, stable
identities, metadata/snippets/pagination, hidden/excluded folders, symlink and
workspace boundaries, mutation invalidation and disposal. External changes must
appear through the existing discovery/search flow, with no rewriting of files.

Qualification includes independent outside changes during discovery, deletion,
renaming, duplicate native IDs, directory failures, bounded concurrency and
shared callers. Actual desktop search/navigation and editing must remain usable
at the measured sizes; results are checked against corpus expectations, not only
timings. Original mixed-library, links, moves, search/filter and module access
flows remain regressions. Use private desktop profiles and temporary workspaces;
no daily-profile mutation or model inference is needed.

## Implementation

Native and Markdown discovery prepare at most eight file entries per walk, in
provider order. Directory boundaries drain those batches before recursion; the
native and Markdown walkers may run concurrently. Native duplicate identities,
workspace/symlink checks and errors keep their original owners. Markdown only
prepares metadata ahead; content reads, parsing and cache publication remain
ordered under the existing 10,000-document / 32 MiB total / 1 MiB per-file limits.

One request shares the original provider's directory-list promises across native
notes, Markdown and folder enumeration. This reduces duplicate traversal without
retaining file content or directory entries between requests. Failed directory
reads are likewise request-local and retried by a subsequent request.

The original shared write queue now invalidates both indexes. Markdown discovery
has the same drain-and-rescan generation check as native discovery. Mixed list
and search results also check the queue generation and selected roots after both
halves settle, covering a native scan that finished before a Markdown scan while
a peer module saved. This is a consistency guard for owned mutations, not an
atomic snapshot across arbitrary outside filesystem writers.

Search rows now expose two lines of the existing excerpt and keep body matches
near its beginning; the complete excerpt remains accessible and available on
hover. Qualification checks the actual match range against the visible clipped
area in English/dark and Chinese/light narrow layouts.

## Corpus and measurement boundaries

`tests/fixtures/mixed-library.ts` generates deterministic 2,000- and 5,000-note
workspaces, half native and half ordinary Markdown. Nested folders contain tags,
properties, repeated prose, body-only English/Chinese search tokens, and real
local SVG references. The 5,000-note corpus contains 5,904,165 source bytes and
52 expected token matches. Host checks assert all results and exercise independent
outside writes and concurrent requests. Desktop checks use the original private
launcher, real local autosave/undo, both writing surfaces, independent outside
create/rename/delete, restart and retained content.

Host timings measure actual repository calls with filesystem-operation counts
and garbage-collected process heap. Desktop timings include Electron startup,
the existing search debounce, locator polling and assertions. They are end-to-end
automation elapsed times, not frame timestamps or a controlled typing-latency
measurement. Report Host improvements separately; these desktop samples cannot
establish the same percentage improvement in perceived search latency.

The unchanged baseline desktop is Word-import build 02. Baseline Host source,
input/build hashes, corpus and measurements are retained under
`.artifacts/mixed-library-baseline-*`. Final inputs, builds and runs use distinct
names and refuse overwriting. Performance runs use one private desktop at a time
and never a daily profile. No inference is invoked.

## Measured Host response

AMD Ryzen 7 8745H, 16 logical CPUs, 30,243,090,432 bytes RAM. Each final-source
size has three fresh process runs, each with one cold discovery and five warm
searches. Values below are the median cold time and median of the three per-run
warm medians. The baseline has one fresh process run at each size, with five warm
queries; these are descriptive comparisons, not statistical significance claims.

| Notes | Cold discovery before → after | Warm search before → after | Retained GC heap before → after |
| --- | --- | --- | --- |
| 2,000 | 941 → 782 ms | 225 → 167 ms | 11.95 → 11.99 MiB |
| 5,000 | 2,164 → 1,766 ms | 541 → 388 ms | 25.95 → 25.99 MiB |

At 5,000 notes, final cold times span 1,765–1,802 ms and per-run warm medians
387–389 ms. The median comparison improves cold discovery by 18% and warm search
by 28%, without a material retained-heap change. Warm queries perform zero file
content rereads in both versions. Directory enumerations fall from 43 to 22 at
2,000 notes and from 103 to 52 at 5,000; authoritative file metadata checks remain.

Final-source measurements are `.artifacts/mixed-library-final-host-{2000,5000}-{04,05,06}.json`.
Each retains hardware, source hashes, exact expected counts, all operation/timing
samples and process-memory readings. Runs 01–03 precede the excerpt-only change;
intermediate candidate 01/02 are not final qualification.

## Desktop measurement

Final build 02 passes the complete scale workflow at both sizes (runs 09/10).
The English/dark and Chinese/light screenshots were inspected, and the scenario
also checks the actual match glyph rectangles inside each clipped excerpt.

| Notes | Startup before → after | Open library before → after | Five-search median before → after | Opened renderer heap before → after |
| --- | --- | --- | --- | --- |
| 2,000 | 6.28 → 6.24 s | 1.58 → 1.10 s | 831 → 829 ms | 52.95 → 52.98 MiB |
| 5,000 | 6.21 → 6.24 s | 2.58 → 2.65 s | 856 → 856 ms | 55.14 → 55.24 MiB |

These single-workflow elapsed samples establish no whole-app startup or desktop
search latency gain. Library-entry timing is mixed. The narrower Host speedup
must not be promoted into a claim that the entire editor is 28% faster. Both
surfaces still edit, save exactly, undo/redo, follow independent file changes and
reopen at the measured sizes. Renderer retained heap after search/edit is likewise
stable (59.44 → 59.36 MiB at 5,000 notes).

## Final acceptance record

`.artifacts/mixed-library-final-validation.json` verifies final build **02**,
277 matching source/build inputs, 852 matching compiled outputs and no owned
private desktop processes. All **52** affected domain/Host cases pass on final
source, including the strengthened settled-native / pending-Markdown race.
Renderer, original editor remote-project and updated scenario types pass, together
with the original i18n, Harness, shell, API and Slot gates.

Nine distinct desktop workflows have final-build passing evidence: the scale
journey runs at two sizes (09/10); six original workflows pass in regression 11
(calendar filters, independent-module access, configured folders, mixed moves,
native links and Markdown links); corrected original library/history and mixed
library/draft workflows pass in run 12. That is ten passing final-build executions,
not nine separate scale benchmarks. The four final scale screenshots were
inspected, and existing evidence was restored and hash-checked after every
successful wrapper completion.

Regression 11 retains two failures: old fixtures assumed the compact library was
always visible. Run 12 expands the existing pane/library through ordinary controls,
uses the current source-settings menu, and replaces hardcoded translated selectors
with shared locale keys. Both complete journeys pass, including actual history
restore conflicts, exact source/BOM/line-ending preservation, manual drafts and
restart. No product change or new build was needed for those fixture corrections.

## Preserved failures and scope

- Baseline 01 used an incorrect accessible label. Its wrapper also repeated
  artifact-directory names and moved restored evidence twice. All 11 affected
  files were recovered by original hashes and all 225 preserved historical files
  were verified. The recovery record is
  `.artifacts/mixed-library-preservation-recovery-baseline-01.json`. That run has
  no normal completed result record; its original launcher/start/output remains.
  The wrapper now deduplicates directory names before moving anything.
- Baselines 02–04 expose Chromium `Input.insertText` collapsing a leading newline
  in an empty contenteditable line. Run 04 retains the actual CodeMirror document,
  end selection and DOM before/after insertion. The final scenario uses actual
  clipboard paste and retains the original exact-byte expectation. Complete
  baseline workflows 05/06 pass at 5,000/2,000 notes respectively.
- Build 01 passes complete desktop scale runs 07/08 and three Host repetitions at
  each size before the screenshot-discovered excerpt presentation fix. Final
  build 02 contains that fix. Its strengthened scenario additionally checks that
  the searched text itself is visible inside the two-line excerpt.
- Initial scenario types passed before adding the new Host cases; the next check
  found a missing type-only sandbox-policy augmentation in the test. The fixture
  now imports the original declaration. No replacement runtime or policy exists.

This qualifies one local Linux corpus and the affected existing workflows. It is
not sustained-use or media-heavy library acceptance, a remote-provider benchmark,
a cross-platform qualification, an atomic outside-file snapshot, or a completed
sync/collaboration product. Whole-app startup and perceived search still need
separate measurement and improvement; the full three-layer program remains open.
