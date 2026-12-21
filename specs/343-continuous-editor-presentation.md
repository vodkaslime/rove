# Continuous editor presentation

Status: implementation and qualification in progress. The full three-layer goal
and all forty requirements in specs 199/200 remain active and incomplete.

## User contract

Changing language, theme, font or writing width updates the current writing
surface without restarting its media or exposing a formula's temporary source.
Main, split and private suggestion editors retain their own source, history,
selection, draft, tables, resource leases and original player/worker lifetimes.
Controls actually adopt the selected language, including search, completion,
folding, media actions, table actions and technical previews. A theme change may
rerender a theme-dependent diagram inside its original host, but must not reset
unrelated content or replace the document parser. Source/live changes, document
changes, resource invalidation and module disposal retain their explicit owners.

## Implementation boundary

The existing live-Markdown factories now separate immutable CodeMirror
configuration from retained field/plugin identities. Keep per-state configuration and per-view
media/worker ownership; do not introduce another document, runtime, history or
persistence owner, a global mutable translation dictionary, or a copied parser.

CodeMirror intentionally calls `setState` when its phrase facet changes. Any
retention adjustment must remain in the tracked, verified dependency patch and
preserve default behavior for callers that have not opted into incremental
localization. Refresh the original localized controls through their own owners;
retaining English labels or interrupting user input is not acceptance.

## Acceptance

Use production Electron with isolated profiles/workspaces. Load deterministic
supported-player frames and real local audio/video/PDF/image resources. Verify
node/player identity, continued playback position, unchanged resource/frame
requests, parser-worker identity and stable technical content through repeated
EN/ZH, light/dark, font/width and split-pane changes. Exercise actual controls,
source access, focused table and search inputs, undo, private draft isolation,
suggestion acceptance, restart, document/mode changes and original disposal.
Retain exact source bytes, previous immutable evidence, failed runs and honest
platform/interoperability limitations. Complete original affected regressions,
installed-patch/type/locale/Harness/API/Slot/shell checks and screenshot inspection
before qualifying this increment.


## Implemented appearance stage

The original controller and private suggestion editor now retain one
`createLiveMarkdown` configuration factory per lifetime. Its facet stores each
state's presentation options; existing properties, definitions, code, table,
multiline-media, ordinary-media and technical fields/plugins keep their identities.
Derived options retain identity until their source changes. Immutable language
support is reused while every editor keeps its own parser state. Media-index
caches cannot import reference definitions from another source snapshot or path.

Existing table inputs and media owners update controls in place. Attachment
invalidation subscribes through the original resource lease, so actual file repair
still refreshes mounted content. PDF registration remains with the original
renderer. Technical previews keep their hosts and parser workers; formulas retain
their rendered content, while theme-dependent diagrams render inside their
existing host with stale async results excluded. Source/live transitions and
private-editor initialization explicitly handle absent previous configuration.
The private editor reuses equal phrase dictionaries on appearance updates.

At the appearance-stage checkpoint, no incremental-localization patch had been
applied: a real phrase change still invoked CodeMirror's complete redraw.
The subsequent localization stage below addresses those original controls.
Private writing keeps its existing compact typography; global
font/width updates must preserve that private surface, rather than silently
replacing its independent content or applying primary-pane typography.

## Appearance-stage evidence and earlier regression

The immutable progress record is
`.artifacts/continuous-appearance-progress.json`; this is **not** full milestone
qualification. Production build 06 has 582 unchanged captured inputs and 918
matching compiled outputs. All 108 affected logic cases in fourteen files and ten
original gates pass, including 3,100 shared English/Chinese entries. Three new
workflow screenshots were inspected. No daily profile or model inference was
used; isolated desktops have exited.

Runs 05 and 06 pass the primary/private appearance, definition, multiline-media,
resource repair, table-media and technical workflows. Run 07 passes the original
private-web editing/recovery/acceptance workflow, but fails source-pane reading
position after restart. The same source, build and unmodified source-pane test
pass standalone run 08. Thus nine distinct workflows have observed passing runs,
but the original failure was unresolved at that checkpoint and its regression
qualification remained incomplete. Passing reruns were not a fix.

The failed reading record retains a partially visible paragraph 9 at scrollTop
648 before disable, then scrollTop 680 with paragraph 9 above the pane after
restart. The persistent anchor advances from position 328 to 357. The relevant
original owners are `captureSourceViewport`, `sourceScroll` and the controller's
viewport capture/restore path. Subsequent passive observation and the scoped
reading fix below preserve that original failure and its passing reruns.

Earlier failures are retained. Run 01 found an overbroad image fixture selector
and a real missing-configuration error on live-mode reentry/private initialization.
Run 02 found that untouched default preferences had not yet been persisted; the
fixture now applies a real settings change before testing outside updates.
Run 03 exposed the private equal-dictionary redraw; run 04 passes those four
workflows on build 05. Build 06 also updates the retained definition-count
attribute. A temporary self-referential field type-inference error was corrected
before the final type gates. None of these records replaces earlier milestone
evidence.

## Reading-restoration stage

Passive production observations identified a concrete geometry change with the
image already loaded: CodeMirror can retain the caret's line outside
`visibleRanges`, while the original presentation removed that line's heading
class. The first heading changed from 58.875 to 26.390625 pixels. A scroll request
could settle against this intermediate geometry and briefly move the retained
passage above the pane. Sampling only a later successful assertion concealed it.

The original presentation now caches heading line decorations against the source
snapshot and syntax tree, independently of the visible inline/media ranges.
Technical parsing invalidates that cache through the existing owner. Headings
inside literal code, HTML, tables and frontmatter remain excluded. No resource,
parser, document or history owner was added. The maintained ESM/CJS CodeMirror
scroll patch retains an explicit target throughout the current measurement
cycle for heading/widget refinement as well as wrapped-line gaps.

Stable heading geometry also exposed the original source-scroll owner's reliance
on incidental geometry changes after moving a pane. Native DOM reparenting can
reset scrollTop without changing dimensions, including removal and reinsertion
under the same parent. That owner now observes only direct child changes along
its existing DOM ancestry, keeps the original target during relocation and
restores through CodeMirror's original effect. Ordinary user/programmatic
scrolling retains its existing route. Observation, listeners and scheduled work
are disposed with the view; the source/history/draft owners remain unchanged.

The immutable `.artifacts/continuous-reading-progress.json` qualifies this scoped
reading fix. Build 09 retains 587 unchanged captured inputs and 918 matching
compiled outputs. All 31 affected logic cases in four files, two browser cases,
seven distinct production Linux desktop workflows and ten gates pass. Browser
cases exercise BOM/plain Markdown, transient overshoot, retained heading height,
remounting, hiding, reparenting, same-parent reinsertion and subsequent wheel
input. Desktop workflows cover source panes, long reading, Markdown reading,
primary/private appearance, nested containers and technical rendering. Original
media, table input/caret, PDF, workers, source bytes, undo and private isolation
retain their workflow assertions. Two final-build screenshots were inspected.

In run 13, both source panes retain exactly the same passage offsets before
disable, after enable and after app restart: -12.34375 and -14.9375 pixels.
Passive loaded-media observations contain no earlier overshoot of those passages
in the recorded restoration frames. This is observation of those workflows,
not a universal guarantee for every platform or asynchronous layout.

Failures remain visible. Browser 01 needed the unused technical-worker virtual
import marked external. Cases 02/03 checked only final positions. Case 04 then
failed the new transient assertion with/without BOM. The generalized scroll patch
passed case 05, but production run 12 still exposed the intermediate shift despite
three passing workflow assertions. Case 06 caught the heading height drop; cases
07/08 caught relocation and same-parent reinsertion. Final case 09 and production
runs 13/14 pass with all three fixes. Run 12's prior source-reading evidence was
preserved before its workflow started, hash-checked after restoration, and the
runner now preserves that evidence directory automatically. Earlier immutable
milestone and appearance records remain unchanged. No daily profile or model
inference was used, and all isolated desktops have exited.

## Incremental localization stage

The maintained CodeMirror View patch exposes the explicit `incrementalPhrases`
facet, defaulting to false. A phrase update avoids `setState` only when both the
old and new states opt in; unrelated callers retain upstream redraw behavior.
Rove's original source controller and private Markdown suggestion editor opt in.
No document, source, draft, parser, history or resource owner is replaced.

The original search panel refreshes placeholders, labels, checkboxes and buttons
in place. Original generated dialogs accept function-valued labels so goto-line
can translate without losing its entered destination; literal labels stay
literal. Completion updates its existing listbox, retaining the query and selected
choice in the original stable-provider regression fixture. Folding retains ranges and prepared data while default widgets refresh
their labels in place; custom placeholders retain their own rendering route.
Gutter markers, spacer labels and special-character descriptions use each state's
phrases, with no shared mutable locale. ESM and CommonJS changes are installed
and checked through the existing patch verifier. Shared product dictionaries
contain 3,131 complete EN/ZH entries, including the original phrase mapping.

Production testing found an additional application lifecycle defect: Markdown's
comment Composer included the language in its React key. Removing that key
component retains the original private suggestion and rich comment editor.
The existing BlockNote dictionary and placeholder extension update locally, and
controls rerender without replacing the editor. Read-only published comments
also retain their identity across locale changes. Comment text, selection, undo,
private draft isolation and actual translated controls remain required evidence.

### Scoped localization evidence

The immutable `.artifacts/continuous-localization-progress.json` qualifies
original-editor/media retention and the explicitly recorded control workflows.
It does not qualify the whole milestone or application slash-menu choices below.
Build 13 has 597 captured inputs, 596 unchanged inputs, one subsequent test-only
correction and 918 matching compiled outputs. All 85 affected logic cases in six
files, ten browser cases, twelve distinct production Linux desktop workflows and
ten original gates have passing evidence. Eight browser cases exercise ESM and
CommonJS localization and original opt-out behavior; two retain reading restoration.
Five screenshots from the final executable were inspected.

Desktop runs 18/19 cover retained primary/private audio, image, table input,
formula/diagram hosts and workers; primary PDF; original search fields; split
panes; rich comment placeholder/format controls, selection and undo; real local
VP8/WebM and explicitly loaded deterministic supported-player frames. Video
timeupdate counters and frame clocks advance at every final tested locale stage.
No frame reload, new blob request or metadata/empty event is observed during
those updates. Explicit unload, source mode and live-mode reentry retain their
original disposal and consent behavior. Original discussion, private-web
acceptance/recovery, appearance, technical and source-pane/reading-restart
regressions also pass. Exact source, BOM/CRLF, disk autosave, undo and private
isolation retain their workflow assertions. No daily profile or inference was
used; all isolated desktops exited.

Failure boundaries remain visible. Browser 01 records expected prepatch failures;
02 exposed the missing ESM import in the completion patch. Production 15 exposed
the language-keyed Composer remount. Run 16 then passed node-retention stages but
used a cached English locator for private undo after switching to Chinese. Run 17
passed both localization workflows; player fixtures failed on a BOM's visible
special-character marker and an ambiguous primary/private content selector.
Run 18 passed eleven workflows, but its actual primary source-copy check expected
LF where the original clipboard filter correctly retained CRLF. Only the player
test changed after build 13: it now expects exact separators and requires video
events to advance at each stage. Both player workflows pass in run 19 on the same
unchanged application. Prior reading/appearance and other milestone records
remain hash-checked and unchanged.

At that localization checkpoint, application slash choices still recreated their
completion provider and captured translated labels when queried. Private Markdown
also lacked an inline PDF renderer. Those gaps are addressed by the subsequent
implementation below; the immutable localization record retains its original
scope and does not retrospectively qualify these capabilities.

## Application completions and private PDF

The original controller retains path-bound link/completion extensions across
presentation updates, pruning entries against current buffer paths. A different
path receives different sources, preserving native query cancellation across
document/location changes. The private suggestion editor retains its original
completion configuration, with current actions and guards read through its
existing refs. Neither surface replaces the original query, insertion or history
owner.

The maintained autocomplete patch accepts a state-derived `displayLabel` alongside
the original string form. On phrase changes, its tooltip refreshes those label
spans in place, retaining the list, options, active descendant and scroll position.
Matching and insertion retain their original labels and source. Standard block
choices and generated Wiki-link fallback/create labels use this facility; authored
note titles and literal label overrides remain unchanged. ESM and CommonJS entries
and both declaration files carry the same change.

Private Markdown suggestions now render local PDFs through the original reader,
resource leases, context and fragment page interpretation. A shared React hook
retains independent mount collections for each surface; private mounts do not
replace the primary controller's renderer. Existing draft persistence, source
mode, acceptance and whole-document history remain authoritative. Offscreen pages
still release their canvases through the original reader.

The immutable scoped qualification record is
`.artifacts/continuous-completion-pdf-progress.json`. Build 16 has 602 unchanged
captured inputs and 918 matching compiled outputs. All 63 affected logic cases in
six files and ten ESM/CommonJS browser cases pass. Those suites ran before the
final build; its only differences from captured build-15 inputs are the two new
desktop fixtures, with application, installed dependency and logic/browser fixture
sources unchanged. Final-build run 24 passes all thirteen desktop workflows, and
ten type/locale/installed-patch/Harness/API/Slot/shell gates pass. Four final-build
screenshots were inspected. Previous immutable records and restored fixed-path
evidence remain hash-checked; no private desktop remains running.

Direct application-menu workflows retain list/option/label identity, selection,
scroll, caret and exact source through repeated language/theme/font changes. They
exercise actual Mermaid insertion and undo/redo, a Chinese table query retained
through switching to English, pointer acceptance, and an open Wiki-link creation
choice in source mode. Private PDF checks retain a focused uncommitted page field
and its existing canvas through language/theme changes, then exercise independent
primary/private pagination, actual changed-page/source-mode disposal, exact
clipboard source, local draft restart, reviewed acceptance and whole-document
undo/redo. Both accepted references are visited through the original reader.
The final batch also passes original block insertion, links/link editing, inline
PDF pixels/failure recovery/resource disposal, localization, actual local video
and deterministic web-player continuity, private web recovery and source panes.

The earlier failures remain recorded. Run 20 reproduced both application menus
being replaced on appearance updates before the fix. Browser 06 assumed a
different native sort order; 07 selects the intended option and passes. Run 21
passed menu retention/insertion but expected Mermaid rendering with the restored
caret inside its source; the fixture now moves the caret after redo. Run 22
passed the private menu workflow; the primary fixture incorrectly expected prose
typography in source mode, and the PDF fixture raced automatic module restoration
on restart. Both assumptions were corrected without changing production behavior.
Run 23 passed both complete menu workflows and PDF recovery/acceptance, then
incorrectly required offscreen PDF canvases to remain mounted. The final fixture
visits each reference instead of overriding the original offscreen resource
policy. All these corrections are captured in final build 16.

The complete matrix, wider interoperability/input/accessibility/platform quality
and all forty three-layer requirements remain active and incomplete. Broader
split-pane video/web/PDF control continuity and the full contextual presentation
matrix remain unqualified. Deterministic supported-player frames establish
lifecycle behavior, not real-service playback or desktop-origin eligibility.
At that checkpoint, the private menu was usable by keyboard and pointer, but its
compact popup and narrower discussion chrome remained usability gaps. The next
stage addresses concrete menu defects; wider discussion chrome remains open.
Neither stage qualifies the complete writing product.

## Usable completion space

The preceding screenshots exposed a daily-writing defect: the primary menu showed
five full options, while an empty private suggestion showed only two. Direct
Electron run 25 confirms those counts. The formatting toolbar's shared tooltip
space constrained every popup to the short private editor's 100-pixel scroll box;
the autocomplete base theme also overrode the intended list height and font.

The shared completion theme now addresses the original tooltip/list selectors at
their actual specificity. The private source editor uses its discussion panel's
visible area below the sticky header for original tooltip placement. Primary
editors retain their writing-viewport boundary. Build 17 exposes eleven full
choices on both wide surfaces, without replacing the menu or its query owner.

Narrow-window qualification found two additional original-tooltip defects. A
shrinking popup left its unchanged selected option outside the list. The maintained
autocomplete patch now uses the original list scroll helper when its dimensions
change; fixed-size presentation updates retain the existing scroll position.
Browser 08 reproduces the failure in ESM/CommonJS; 09 passes all twelve cases after
the fix. Desktop 28, on the preceding executable, passes the primary workflow but
retains the private selected-option failure.

Desktop 29 reproduces a distinct private-menu disappearance during responsive
layout: the source editor is in view, while its tooltip owner retains `inView:
false` and an offscreen top position with no pending measurement. Browser 10 also
reproduces stale placement on leaving/reentering a viewport at unchanged editor
size. Original scroll observers run before the source view measures new visibility.
The maintained view patch schedules the original active-tooltip measurement even
when the previous visibility value is false; no editor/query recreation or new
positioning owner is introduced. Browser 11 passes both departure/reentry cases,
the resize regressions, default/incremental phrase and original source-reading
behavior: sixteen cases across the original ESM/CommonJS entries and two reading
fixtures.

Earlier fixture boundaries remain explicit: run 26 sent a cursor-navigation key
that correctly dismissed completion, rather than isolating window resizing. Run 27
requested a 360-pixel window that the Linux test desktop clamped to 380 pixels;
subsequent runs verify 380 pixels directly. Its private placement failure is a
product defect retained in run 29 and the independent browser reproduction.
Final-build desktop run 30 passes all ten workflows. New primary/private journeys
retain menu identity and visible selected choices through repeated 1440/520/380
pixel transitions, Chinese/light pointer insertion, exact local source and
undo/redo, split panes and private formatting focus/history. The original block
insertion, completion localization, formatting, link editing/navigation, private
web recovery and source-pane/restart workflows also pass. On the final wide
surfaces, eleven full choices are directly visible; narrow private surfaces fit
their available panel area and retain the selected option. Five screenshots were
inspected, and all isolated desktops have exited.

The immutable scoped record is `.artifacts/continuous-menu-layout-progress.json`.
Build 19 captures 604 inputs and 918 matching outputs. The sole later input change
adds an erased `HTMLStyleElement` cast to the browser test's style-removal callback;
its prior generic `Node` type failed one type gate despite successful runtime
behavior. Final test types pass, alongside the nine unchanged passing checks in
gate batch 14. The application, all desktop fixtures and the other 603 inputs are
unchanged. Prior immutable records and fixed-path evidence remain hash-checked.
This Linux result does not qualify other window systems, the complete media/control
matrix, all discussion layouts, or the full three-layer goal.


## Compact discussion chrome and independent split media

The original native and Markdown discussion panels now expose storage information
through a keyboard-accessible disclosure. Empty libraries omit the filter, while
starting a draft removes the redundant getting-started hint. Existing discussions
retain open/resolved/all filtering, with an explicit empty-filter message. Saved
or unsaved draft status, stale-target messages and errors remain visible. Shared
spacing also removes empty-thread separators and the browser's default inset
around a selected-passage quotation. The original comment/draft/editor owners,
posting, selection and persistence are unchanged; EN/ZH copy stays in the shared
locale dictionaries.

The strengthened original layout workflows exercise keyboard disclosure and
retained private writing in both formats, including wide, split and narrow
Chinese/light presentation, closing, player retention and app restart. Old build
19 fails both new empty-filter assertions in desktop run 34. New build 20 places
the composer 44 pixels below its discussion header in the measured wide and
720-pixel Chinese layouts. These observations concern the discussion panel;
they do not qualify every control in the surrounding application chrome.

A separate production workflow now exercises two independent Markdown views of
the same file with an actual local WebM, deterministic supported-player frame and
PDF inside a visual table. Opening a peer retains the original player. Repeated
language/theme/font/width updates retain both players, frame requests, page
canvases and a focused, uncommitted PDF destination. PDF navigation stays local
to its pane. Original table undo/redo and exact local saving remain effective;
source/live changes release only that pane's resources, and closing it retains
the surviving player's clock and PDF page. No new player or persistence owner
was required for this already implemented behavior.

Fixture failures are preserved. Run 31 expected an offscreen PDF canvas to remain
rendered despite the reader's intended visibility-based disposal; the revised
mixed-content fixture places the PDF beside the video in the table. Run 32 tried
to focus the hidden textarea after leaving its visual cell; run 33 passes after
returning through the visible cell and asserting focus before undo. Both are
fixture corrections, not product fixes. Build 20 captures the new fixture and
production changes. A later layout-test-only correction scopes the disclosure's
nested selector relative to its details element. The renderer type check in
batch 15 initially used pre-build runtime locale declarations; it passes after
build 20 regenerates them, without a source workaround.

Desktop run 35 passes nine workflows but finds a real narrow-window regression:
a private completion list crosses the sticky discussion header by 14 pixels
after switching language. The shortened surrounding copy can relocate the
unchanged-size editor without an original CodeMirror geometry notification.
Private presentation configuration now calls the documented
`repositionTooltips` API after React commits the new layout. The original
measurement, query, selected option and popup owners remain authoritative; no
additional observer, positioning implementation or dependency patch is added.

The immutable `.artifacts/continuous-split-discussion-progress.json` qualifies
this scoped stage. Final-build desktop run 36 passes all ten workflows: both
formats' compact layouts, original native comments/rich block suggestions,
Markdown comments/suggestions, primary/private completion layout, private PDF
and split media. The unchanged private-menu regression now passes repeated
1440/520/380-pixel transitions, localized pointer insertion and private formatting
undo; the translated list stays below the header and inside the available panel.
All ten engineering checks pass in batch 16, including complete 3,133-entry EN/ZH
resources and the eight installed patches. Build 21 retains all 605 captured
inputs and 918 compiled outputs unchanged. Five final-build screenshots were
inspected; earlier records and fixed-path evidence remain hash-checked. All
isolated desktops have exited. The daily profile and model services were not used.

This does not qualify every media/provider/control combination, actual remote
service playback, all accessibility/input/platform behavior, or the complete
three-layer goal. Broader discussion ergonomics and surrounding application
chrome remain separate work. All forty original requirements remain active.
