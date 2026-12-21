# Nested Markdown writing surfaces

Status: qualified scoped Linux increment. All forty requirements in
specs 199/200 and complete three-layer acceptance remain active and incomplete.

## Contract

Lists and quotations retain their visual hierarchy when their children are web
cards, tables, formulas, diagrams or media. A block preview must not leave its
first-line marker on a detached empty line. Neighboring prose and media align with
the same container, including ordered lists, task markers, list continuations and
mixed list/quotation nesting. Narrow panes keep the child surface usable.

Use the maintained Markdown grammar and existing presentation fields. Share only
container presentation and source-position calculation; do not introduce another
parser, document model, history, resource or persistence owner. Expanded preview
ranges may cover a recognized container prefix, but never rewrite it. Source
editing, inline content, literal code/HTML, exact BOM/endings, private suggestions,
original undo and original media/player disposal retain their owners.

## Acceptance

Exercise actual main and private source views, nested card editing, visual table
input/undo, formula/diagram source access, media, continuation text, raw source,
acceptance, autosave and restart. Inspect desktop geometry rather than relying on
node counts: markers belong beside their block, nested children are indented,
prose shares that indentation and narrow views avoid horizontal page overflow.
Include EN/ZH and dark/light screenshots and original insertion, suggestions,
tables, technical/code, media and discussion layout regressions. Preserve prior
immutable qualification records and record failed attempts and remaining limits.


## Implementation and desktop findings

The existing grammar validates each authored prefix. A shared inert gutter uses
its measured columns, quotation rails and ordered/bullet markers, with the
original checkbox remaining the task marker. Prose line decoration and the
original block widget roots receive the same indentation. Web/technical block
ranges cover their first prefix; callbacks add its exact byte length before
addressing the original source. Table roots retain their original DOM owner and
update only the inert gutter. Prefix identity includes byte length as well as
visual columns, so replacing spaces with tabs cannot retain a stale callback.
No parser, document, history, worker, player, resource or persistence owner is added.

Actual desktop run 01 found that a Lezer HTML block can include a recognized
card's trailing container blank/continuation lines. Excluding every HTML ancestor
left continuation paragraphs misaligned. The original cached card ranges now
exclude only the card itself from ordinary prefix presentation; container markers
outside the card retain the shared layout. Code/fence/table owners are excluded
from overlapping ordinary line replacements. The web and technical fields also
observe incremental grammar progress instead of waiting for another user edit.

The first helper test attempted to read a completed parse before applying the
maintained parser's ordinary state update; the corrected test applies that update.
Run 02's private editor fixture retained its previous scroll after switching mode;
the fixture now uses the actual Home shortcut in the resulting view. Run 03 read
only virtualized source DOM lines, truncating the expected private replacement.
The final fixture checks actual Select All/Copy output against the independently
known complete authored replacement. These failed runs remain retained. No
production behavior was changed to hide either fixture failure.

The stronger pointer-writing check in run 04 found an actual 16-pixel mismatch
between the visible continuation and CodeMirror's measured line position. Run 05
retains direct geometry diagnostics. The child card's vertical margins collapsed
outside its original widget root, escaping the measured border box. Giving that
same root a flow-root display contains the original margins, preserving the card,
portal and player owners while correcting downstream pointer coordinates. The
final fixture checks the actual native caret line before typing and verifies the
exact saved source and undo. The diagnostic-only view introspection is removed.
Run 06 reaches correct pointer typing, complete private restart/copy and acceptance,
then exposes a fixture replacement-string error: JavaScript interpreted the
formula's `$$` while constructing the expected string. The final fixture uses a
literal replacement callback. The actual accepted file retained both delimiters
and required no product change for that test failure.

Run 04's outer command received SIGTERM (143) while the isolated group continued.
Its original inner result records the real failing pointer workflow and twelve
passing regressions. After completion the private group had exited, previous
fixed-name evidence was restored with hashes checked, and no owned processes
remained. The outer launcher summary is absent and was not fabricated; the signal
source is unknown. Final acceptance uses shorter batches on build 05. Run 07 again loses the outer
launcher to SIGTERM while its private group continues; all three inner workflows
pass. The original inner result, final log, exited group, restored prior evidence
and absence of the outer summary are retained separately in the immutable
qualification record. This is not described as normal outer-launcher completion;
the earlier failed run 04 is not accepted as final qualification.

## Qualified evidence and remaining scope

Immutable record: `.artifacts/container-presentation-validation.json`.

- Production build 05 retains 579 unchanged captured inputs and 918 matching
  outputs, with no post-build source/test changes.
- All 133 affected logic cases in eleven files pass in
  `.artifacts/container-presentation-logic-03.log`. Coverage includes tabs,
  ordered/task/quote combinations, continuations, exact BOM/endings, complete
  card-prefix ranges, source caret reveal, callback identity, late grammar
  completion and original insertion/web/technical/table/media/source history.
- Thirteen final-build Linux desktop workflows pass in runs 07–10: the strengthened
  new nested-presentation journey, original nested insertion, multiline media,
  technical content, visual-cell writing, persistent table widths, table media,
  private web cards, structural source suggestions, native/Markdown discussion
  layout, primary web cards and source resources. The new journey measures actual
  block/prose/image positions and marker placement, verifies no detached visible
  markers or narrow-page overflow, clicks source/card/table controls, types in a
  continuation paragraph, checks original code copy, edits/undoes exact files,
  retains an iframe through neighboring table edits, restores and copies the full
  private draft after restart, applies it with exact accepted source, and checks
  whole-document undo/redo and a further restart. No model calls are involved.
- Ten gates pass: renderer/scenario types, all 3,100 EN/ZH entries and original
  patch/Harness/API/Slot/shell integrity. Four new final-build screenshots are
  inspected. The immediate Chinese/light screenshot includes the technical worker's
  temporary source fallback during locale reconfiguration; it is not standalone
  evidence of a settled localized formula. Original technical regressions cover
  the preview lifecycle separately. Previous immutable discussion/private-web evidence is preserved;
  private desktop processes stop and the daily profile is unchanged.

The deterministic embedded frame qualifies the original player lifecycle, not a
real external service's playback or eligibility. Language changes still redraw
CodeMirror web widgets. This scope is explicit source-live containers; lazy
continuations, literal code/HTML layout, deeper nesting and broader dialects,
independent converted/review/export surfaces, narrow discussion chrome and full
input/accessibility/platform quality remain separate work. All forty original
requirements and complete three-layer acceptance remain active and incomplete.
