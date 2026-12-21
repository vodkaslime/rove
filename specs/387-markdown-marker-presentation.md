# Unobtrusive Markdown block identities

Date: 2026-12-16. Status: scoped presentation implementation and Linux verification
complete; native long-writing performance still misses its target. Advances D01
and K03. The full forty-requirement program remains active and incomplete.

Block identities should support links without appearing as ordinary prose in
Live Markdown or creating empty visual paragraphs after media. Their original
source must remain editable, navigable, copyable and exactly preserved on disk.

## Presentation through the existing editor

The original incremental Markdown grammar identifies paragraph, heading and GFM
Task suffixes. Task nodes account for parent checklists that the previous
Paragraph-only presentation missed. YAML, code, HTML blocks, tables, reference
definitions and escaped identities remain excluded. Navigation still uses its
existing shared parser; no link, document or storage owner changes.

Inline suffixes use the existing hidden-syntax style. Top-level lines containing
only an identity use CodeMirror state-field block replacements, before viewport
height calculation. An isolated identity collapses its own line and one following
blank separator because it already has a separator before it. An identity on the
last line of multiline prose collapses only its own line: preceding prose and
the following paragraph separator remain visible. List and quote prefixes retain
their original container structure.

Selection exposes the original identity and separators in editing mode. These
ranges are not atomic: ordinary keyboard movement can enter and edit them.
Reading mode keeps identities compact. Source mode, search, clipboard, original
undo, autosave, source byte preservation and restart keep their existing owners.
Immutable document/tree caching avoids rescanning on caret-only updates. Delayed
incremental parsing refreshes presentation through the existing view lifecycle.

## Reproduced defects and corrections

- Build 160 / desktop run 193 exposes `^parent` beside the checked parent item.
  Two otherwise identical images have different following gaps: 50.40625 px for
  the plain image and 95.203125 px for the image with an identity line.
- The first implementation could collapse the preceding prose when an identity
  shared a multiline paragraph. A retained reproduction and domain case protect
  that prose. Build 162 / run 195 preserves it and passes six desktop workflows.
- Inspecting run 195's actual screenshots exposes a smaller remaining defect:
  collapsing the separator after that same multiline paragraph compresses the
  next paragraph. Build 163 preserves this separator. Domain and actual desktop
  geometry assertions cover the boundary; image gaps still have their own checks.

Earlier failed attempts remain evidence. Run 192 did not open the source editor;
the fixture now does. The initial delayed-parser domain fixture needed to accept
the parsed state. Build 161's type checks exposed an exported private anonymous
plugin type and a test callback returning a number; the public `Extension`
return type and void callback correct them. Run 194's marker workflow reached
the Chinese restart but used an English-only module selector; the final workflow
uses the already restored editor. Its five other workflows passed. These fixture
and type failures are not relabeled as product passes.

The unchanged historical long-writing scenario first fails in run 197 after
native save/undo/redo: it assumes the document library is always visible. The
current compact pane hides it. The inspected failure screenshot shows the saved
native document and the collapsed library. The scenario now opens the library
through the existing visible helper, then chooses the same file by its stable
path. The corpus, input timing, profiling, exact saved-content/undo/restart checks
and candidate budgets remain unchanged. This is a test-only navigation correction
after build 163, not a product change. The original fixture and failed run remain
retained.

Run 198 then reaches both measurements and exact save/undo checks but its return
navigation still looks for a generic button. The open document now has the
accessible `tab` role. The final fixture selects that visible tab by name; no
measurement or content assertion changes. Its failure screenshot, partial metrics
and intermediate fixture remain retained, without counting a complete journey.

## Verification scope

The new desktop workflow opens actual local Markdown with BOM and mixed line
endings. It checks image decoding and spacing, parent/child identity visibility,
literal escapes and code, link navigation, checkbox editing and exact saved undo,
keyboard entry into a folded identity, source copy, reading mode, Chinese/light
narrow layout and application restart. Multiline prose and its next paragraph
must remain separate. The regression set includes container presentation,
primary/private media continuity, reading and mixed content across independent
desktop windows.

Build 163 passes all 54 affected domain cases, the focused scenario/source type
check and ten existing engineering gates. Run 196 passes all six desktop
workflows. The five actual marker screenshots have been inspected: live writing,
after edit/undo, reading, narrow Chinese/light and restart. The final image gaps
are both 50.40625 px. Multiline prose has a 26.390625 px line box and 44.796875 px
separation from the next paragraph. This measured correction does not accept
overall media density or reading-focus styling.

Build inputs contain 752 files and compiled outputs contain 1,190 files. The new
desktop fixture, performance fixture and focused type configuration are separately
captured in the final-input record; they were not among the 752 build inputs.
There are no product changes after build 163. The prior build-162/run-195 six-pass result and
earlier failures remain attributed to their actual source.

No model calls, daily-profile edits, replacement runtime or storage schema are
introduced.

## Long-writing measurements and open performance gap

The final build runs the original corpus and timing method, with only the two
navigation corrections above. Actual keyboard input requests 15 ms key spacing;
timing runs from keydown to two animation frames, separately retaining event
dispatch delay. The 1440-by-1000 private software-rendered Linux desktop keeps
Terminal beside the editor. No build, type check or CPU-heavy domain work runs
concurrently. The current compact library is collapsed while writing, so these
runs are not a controlled comparison with spec 298's historical layout/build.

| Passages | Run | Native p95 | Markdown p95 | Unchanged candidate target |
| --- | --- | --- | --- | --- |
| 2,000 | 199 | 37.1 ms | 41.3 ms | 50 ms |
| 5,000 | 200 | **107.2 ms** | 78.7 ms | 100 ms |
| 5,000 | 201 | 92.2 ms | 63.6 ms | 100 ms |
| 5,000 | 202 | **101.5 ms** | 61.5 ms | 100 ms |

All four complete journeys pass actual local saves, undo/redo, preserved native
opaque content and PNG bytes, exact Markdown content and application restart.
Page/console errors and model requests are empty. The 2,000-passage native
screenshot and first 5,000-passage Markdown screenshot were inspected. Together
with the five marker screenshots, seven final-build screenshots were inspected.

Native writing misses its 5,000-passage target in two of three runs. All results
remain recorded, including the initial miss and both predetermined repeats; the
passing middle run does not accept performance. Markdown meets this candidate
target in each measured run, without establishing sustained-use performance or
the causal cost of this presentation change. Separate 5,000-passage dispatch-delay
p95 is 12.5–17.8 ms for native and 3.3–6.6 ms for Markdown; the primary metric
excludes that delay and is not physical keyboard/compositor latency.

Collected renderer JavaScript heap is 71.47 MB at 2,000 passages and 83.89–85.39 MB
at 5,000. These are post-input collections, not whole-application RSS or sustained
memory limits. Run 200's native CPU profile attributes approximately 652 ms of
sampled self time to `setItem` and 343 ms to `recoveryJson`. Recovery serialization
and persistence warrant the next performance investigation; this observation
does not authorize weakening synchronous recovery or changing its original owner.

## Retained evidence

`.artifacts/markdown-marker-presentation-progress.json` records build 163, all
failures, accepted workflow boundaries, the four complete writing measurements,
seven inspected screenshots and the current limitations. Its final-input and
saved-file manifests retain exact source and local content. The verifier checks
all 752 build inputs, 1,190 compiled outputs, forty requirement IDs, test-only
benchmark changes, preceding evidence and terminated owned processes. All 2,449
prior artifact files and 52 prior receipts remain unchanged. Historical specs
and receipts retain their original boundaries.

## Remaining work

This removes identity-induced visual clutter; it does not finish Markdown format
parity, media controls/density, reading-focus presentation, arbitrary mixed
selections, accessibility, physical input or cross-platform qualification. Longer
media-heavy sessions, many-note workloads, interoperability, retention, sync,
publication and collaboration retain the complete program's acceptance needs.
No entire layer or Notion/Obsidian parity is accepted by this increment.
