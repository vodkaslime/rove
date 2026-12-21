# Multiline Markdown embeds

Date: 2026-12-12. Status: scoped build-20 Linux acceptance complete. The complete
journey, all 327 editor tests, final types/integration gates and all fifteen
affected desktop cases have passing evidence within the boundaries below.
The complete three-layer editor program remains active and incomplete.

## User workflow

Valid multiline Markdown image syntax displays the same local images, audio,
video, PDF pages and document/section references as single-line syntax. Labels,
destinations and titles may wrap across lines. Lists, nested quotations and
surrounding prose retain their meaning. Invalid/unsupported syntax, code, HTML
and frontmatter remain ordinary source. Wiki links retain their existing syntax.

Editing an embed reveals its complete authored source. Selection and navigation
never rewrite a file; ordinary source edits retain local autosave, manual-save
preference, guarded writes and undo. Switching presentation, moving the caret,
changing definitions, scrolling, switching documents and stopping a module must
not leave stale players, PDF sessions or document-reference callbacks.

## Original owners

CodeMirror's direct StateField decorations own replacements that span line
breaks, before viewport calculation. The existing incremental Markdown tree
discovers candidates and continues through its existing bounded parse scheduling.
The existing shared Markdown parser interprets each multiline candidate in its
original enclosing block, retaining list/quote prefixes and first-definition
semantics. Image and document-reference extraction share one maintained parse.
Snapshot-relative offsets stay separate from cached fragment-local offsets.
Unchanged contexts can be reused across edits; the cache is bounded to 512
fragments and 1,048,576 source characters, and changed global definitions invalidate
it. A large context can still be reused within its current snapshot without
entering the cross-edit cache.
No alternative Markdown grammar, serializer, document store or runtime is added.

Mounted replacements use the existing media owner and reference widget/React
portals. PDF pages retain the original Harness renderer and lifetime from spec
245. State-only decoration construction must perform no attachment reads. Single
line presentation and ordinary source bytes retain their existing ownership.

## Acceptance

- Real multiline inline/reference-style images, local audio/video/PDF and document
  references, including nested containers and prose before/after an embed.
- Exact original BOM/line endings, source/live switching, pointer source editing,
  keyboard selections, ordinary typing/autosave/manual-save behavior and undo.
- Changed/deleted/restored definitions and sources, including playback teardown,
  offscreen playback ownership, PDF disposal and source-preview lifetime.
- No false embeds in frontmatter, fences, inline code, raw HTML or invalid syntax.
- Module/application restart, original saved attachment bytes and existing
  single-line media/reference/table/technical-content regressions.
- Actual dark and narrow Chinese/light desktop screenshots, viewport stability,
  no normal-use page/console errors, domain and type checks, locale and original
  integration/API/Slot gates. Temporary profiles only, without model inference.

This closes a Markdown presentation gap, not all editor quality, file migration,
sharing, synchronization, collaboration or other approved program requirements.

## Lifetime repair

CodeMirror may reuse a widget's DOM while replacing the equal `WidgetType` instance.
Instance-owned cleanup then loses the original mounted callback. Reference and
technical-preview cleanup now belongs to the DOM through a WeakMap, as does the
multiline media widget's delegate. Actual original PDF Workers, formula observers
and reference observers are counted in the desktop journey. Repeated caret moves,
source-mode switching and module stop must leave those counts at zero after
unmount. No alternate renderer, worker runtime or resource service is introduced.

## Evidence and failures

- `multiline-embeds-desktop-01.log`: first build-02 journey passes, but its screenshot
  named `03-multiline-chinese-light.png` still shows English/dark. Writing settings
  and finding an image did not wait for the original Settings propagation. That
  screenshot is invalid evidence for translated/light presentation. Original
  artifacts are retained in `markdown-multiline-desktop-build02-first/`.
- `multiline-embeds-desktop-02.log`: strengthened build-02 journey passes. It now
  asserts the actual document language and computed color scheme, localized image
  controls, real 520px geometry and horizontal containment before capture. Manual
  saving covers the original debounce/deadline, live/source switching, explicit
  save and exact-byte undo. Reference observers join the original Worker and
  technical observer cleanup assertions.
- `multiline-embeds-tests-02.log`: all 326 editor tests pass on build-03 source,
  including repeated equal containers, shifted offsets and changed definitions.
- `multiline-embeds-build-03.log`: desktop build passes; upstream directive and
  chunk-size warnings remain. No new dependency or locale key is introduced.
- `multiline-embeds-desktop-03.log`: complete build-03 journey passes. Actual local
  WAV/VP8 WebM playback, original PDF pixels, offscreen ownership, source changes,
  exact BOM/CRLF files, manual and automatic saves, undo and module/app restart
  are exercised without model requests or page/console errors.
- `multiline-embeds-scenario-types-03.log` and
  `multiline-embeds-final-gates-03.log`: scenario, renderer and Host types pass;
  shared locales, original Harness/shell integrity, API, Slot freshness and all
  three Slot catalog tests pass.
- The build-03 reference/formula screenshot was taken before the asynchronous
  formula renderer finished after restart. The earlier lifecycle assertion proves
  rendered math, but this screenshot does not. The final test now waits for the
  actual formula before that capture; the build-03 final rerun passes and its
  screenshot visibly contains both the PDF page and rendered formula.
- `multiline-embeds-regressions-03.log`: ten of twelve affected desktop cases pass.
  The history case races original file observation: after an external write, the
  comparison has already become stale and its Restore button is disabled, so the
  old fixture waits for a click that must never succeed. It now deterministically
  checks the visible stale-comparison alert, disabled Restore and unchanged
  external bytes. Existing Host/controller history tests still reject stale
  writes during the restore operation, and snapshot-tampering refusal remains
  exercised through the actual dialog. Failure evidence is retained as
  `markdown-history-desktop/failure-1797069226877.*`.
  The table case fails before paste: an empty clipboard item has no MIME types
  and cannot be passed to Electron's `ClipboardItem` constructor. Its backup now
  filters only those empty items, retaining every actual format and restoring the
  original clipboard. Table editing/paste assertions are unchanged. Evidence is
  retained in `markdown-tables-multiline-regression-failure/` and
  `multiline-embeds-regression-results-03/`.
- `multiline-embeds-final-04.log`: reruns both corrected complete journeys and the
  strengthened multiline screenshot journey on unchanged build-03 product code;
  all three pass. Thus all twelve affected build-03 cases have passing evidence
  across the initial serial run and these corrected-fixture reruns. Original
  failures remain recorded above; the final captures are retained in
  `markdown-multiline-desktop-build03-final/`.

## Oversized frontmatter correction

An additional boundary check reproduced a real presentation error on build 03:
a completed YAML header longer than 65,536 characters is correctly excluded by
the maintained resource parser, but the preview's truncated header scan reports
no header and exposes an image from inside it. The comparison returned zero
shared-parser resources and one presentation resource. This is distinct from the
two fixture failures above.

Build 04 reuses the same existing delimiter grammar over the complete immutable
buffer, cached by buffer identity, for both single-line and multiline presentation.
Ordinary documents without an opening delimiter do not allocate/scan a full source
string. The YAML property editor keeps its original size/complexity limits; this
does not enable editing oversized metadata through property controls. Source,
saving, definitions, undo and original filesystem ownership are unchanged.

The regression fixture places an image inside a 70 KB header and another image in
the body. It requires raw header syntax with no media widget, a visible body image
after navigation and exact unchanged file bytes. All 327 editor tests and final
types/integration gates pass on build 04. Five of six final affected desktop cases
pass in `multiline-embeds-final-05.log`, including media, both file journeys,
properties and tables. The multiline case encounters a new navigation issue.

The first new scenario moves focus to the footer immediately after Control+End;
the 70 KB wrapped line has not settled when focus leaves it. Retaining focus until
the actual end is in the viewport fixes that assertion. The next run,
`multiline-embeds-final-06.log`, passes both header/body assertions but exposes a
separate product defect: opening the next file inherits the previous file's pixel
scroll distance, showing line 1,347 while its saved caret is at line 1. This cannot
be accepted as correct new-file navigation. Failure artifacts are preserved in
`markdown-multiline-desktop-build04-long-line-failure/` and
`markdown-multiline-desktop-build04-navigation-failure/`.

## Independent source view positions

The source controller keeps CodeMirror's original scroll effect in each original
buffer's StateField and maps it through that buffer's edits. Switching files,
opening a new file, saving under a new name and replacing an attached source view
use the original scroll effect. A new buffer reveals its initial caret instead of
inheriting another document's scroll distance. A returning buffer is intended to
restore its own anchor and offset; the long-line case has build-20 evidence below.
Capturing or restoring a view neither changes file bytes
nor advances document revision or adds an undo step. Admitted shutdown saves do
not require viewport dispatch. No second editor, history or position mapper is
introduced.

The multiline scenario now also switches back to the long-header document and
requires its end and body image to remain visible with unchanged bytes. These
snapshots are local to the original in-memory buffer. Full persisted reading
position across application restart and broader input/accessibility/performance
requirements remain open; saved caret restoration alone is not that guarantee.
Persisted source reading positions after application restart and broader
input/layout/platform qualification remain open.

`multiline-embeds-final-07.log` reproduces unstable initial End navigation with
the snapshot-only build 06. Build 07 keeps opaque metadata in the content font
and removes inappropriate Markdown emphasis; `multiline-embeds-final-08.log`
then reaches the body but fails on returning to the document. Build 08 anchors
through the original coordinate/scroll APIs instead of a large offset from a
wrapped line's beginning; `multiline-embeds-final-09.log` still fails the return.
The subsequent type-only effect correction passes renderer, Host and scenario
types in `multiline-embeds-types-09.log`.

Diagnostic runs 02–04 expose both delayed initial movement and inaccurate return
positions. Build 10 removes vertical padding from ordinary Markdown source lines:
CodeMirror's default row measurements must also describe wrapped rows, whereas
padding is applied only once per source line. Its 327 editor tests pass in
`multiline-embeds-tests-10.log`; its desktop diagnostic still fails. Original
failure/position evidence is retained in
`markdown-multiline-desktop-build10-scroll-failure/`. The diagnostic's repeated
scroll attempt also fails and is removed from the scenario.

Builds 11–13 additionally preserve a visible caret during deferred multiline
replacement, avoid rebuilding an unchanged Markdown mode, and expose live-page
padding through the original scroll-margin facet. The final-11/12/13 logs still
fail the returning-document assertion. Diagnostic 05 confirms that the captured
anchor is already inside the wrapped line, although the caret remains at the
document end. A build ran during that diagnostic; it is diagnostic evidence only,
not an acceptance run. All explicit types pass on build-11 source.

Build 14 handles the zero-sized collapsed DOM range at an empty final line when
checking whether the existing caret is visible. These changes use public
CodeMirror/DOM APIs and retain original source and undo ownership. They remain
insufficient: final-14 fails the return, and final-16 fails body-image retention.
Build 16 captures caret visibility before rather than after deferred replacement;
that application-level compensation is also insufficient. These speculative
caret/scroll-margin compensations are removed in build 17. Temporary diagnostic
access to private view internals is removed from the acceptance scenario.

## Original scroll owner and final correction

An isolated Electron reproduction removes Rove, media and Markdown presentation.
Unmodified CodeMirror 6.44.2 still loses End navigation with a 70 KB wrapped line
in a proportional font: the End line settles at y=1,223 outside a 700px editor.
The monospace control remains visible. The four controls cover plain/Markdown
language and zero/two-pixel source-line padding. Original samples are retained in
`codemirror-longline-diagnostic.json`; the first launch failure is a diagnostic
fixture error and the corrected launcher passes in diagnostic-02.

The tracked pnpm patch `patches/@codemirror__view@6.44.2.patch` retains an explicit
scroll target for the remainder of CodeMirror's existing measurement cycle when
wrapped-line gaps are present. Later height refinements reapply that request;
the original iteration bound and all other scrolling retain their existing owner.
Both ESM and CommonJS distributions are patched, with the lockfile and notices
updated. `codemirror-longline-patched-diagnostic.json` keeps all four passing
controls: proportional End settles at y=653 and remains there over the sampled
frames. These diagnostic runs precede installation of the tracked patch.

Build-17/18 final journeys establish stable initial navigation and a decoded body
image, but still fail returning to the document. Build 20 additionally retains
explicit source navigation across deferred parsing/media geometry through the
original scroll effect. It follows the native document viewport's user-ownership
rule: typing, selection, wheel/touch/pointer input and outside programmatic scroll
cancel or replace the pending target. Each original view owns one coalesced frame;
destroying it cancels that frame and removes its listeners. The state buffer still
owns the mapped in-memory position. No source bytes, revisions, undo history or
saved-draft format change because of a viewport adjustment.

The build-19 run exposes a real manual-scroll regression: CodeMirror's synchronous
scroll measurement updates expected coordinates before the navigation listener
observes the user's scroll, so the view returns to the old position and retains
the PDF Worker. Build 20 listens during capture, before that original handler.
`multiline-embeds-final-20.log` passes the complete journey, including manual
scroll, offscreen audio, Worker release, exact files, long-line return, module/app
restart and translated narrow controls. All earlier failed assertions remain.
The first build-20 evidence/screenshots are preserved in
`markdown-multiline-desktop-build20-first/` and were visually inspected.

All 327 editor tests and the original types/locale/integrity/API/Slot gates pass
on final build-20 source in `multiline-embeds-tests-20.log` and
`multiline-embeds-final-gates-20.log`. The expanded journey also leaves the caret
at the start while reading a numbered passage in the middle, then requires the
same passage/vertical position after switching away; this passes in the serial
build-20 regression run. Final dark, split/narrow Chinese/light and maximized
screenshots were inspected, including actual PDF pixels and rendered math.

## Final affected regression evidence

`multiline-embeds-regressions-20.log` passes thirteen of fifteen cases on final
build-20 product code. Both source-file journeys, source round-trip, built-in
configuration, module composition, history, links, properties, the expanded
multiline journey, references, tables and technical content pass. Two existing
fixtures fail before their intended actions:

- Selection Agent focuses by clicking the center of the live document. That
  coordinate now lands on **View original image**, opening the attachment modal;
  the following Agent button is correctly blocked. The fixture now explicitly
  focuses the editable surface and asserts focus before its unchanged keyboard
  selection. The entire selection journey passes in
  `multiline-embeds-regressions-21.log`, including original Agent/Tool requests,
  accepted/rejected changes, exact undo, outside-write guards and module lifetime.
- The attachment fixture makes the same center-click assumption after module
  recovery. Its separately awaited file-chooser promise rejects before the
  pending action can be diagnosed, and the first screenshot captures shutdown's
  empty inert root. Joining the action/wait in `Promise.all` exposes the actual
  still-open attachment modal in `multiline-embeds-resource-diagnostic-22.log`,
  with no page or console error. Explicit focus before keyboard edits repairs
  that fixture. The complete attachment/clipboard/origin/recovery/repair/restart
  journey passes in `multiline-embeds-resource-final-23.log`.

The product is unchanged after build 20. Assertions remain intact; no forced
click, retry loop or bypassed modal is used. Initial screenshots are retained in
the `*-multiline-build20-failure/` directories, and the attachment-dialog evidence
is retained in `document-markdown-resources-desktop-multiline-dialog-failure/`.
Final attachment and Agent Chinese/light screenshots were also inspected.
The expanded scenario type check passes in `multiline-embeds-scenario-types-23.log`.
Thus all fifteen affected cases have passing final-product evidence across the
serial run and these corrected-fixture reruns, with original failures retained.

All evidence paths above are under `.artifacts/`. The private native Linux desktop
runner uses disposable settings/workspaces and leaves daily settings unchanged.

## Measured performance boundary

The repeatable collection measurement is in
`.artifacts/multiline-embeds-performance.mjs`; run it through Node stdin from
`packages/editor` with `node --import tsx/esm --input-type=module`. Before/after
JSON files retain every sample and candidate count. Measurements exclude initial
incremental parsing and therefore do not establish whole-editor latency.

| Fixture | Before median / p95 | Build-03 median / p95 |
| --- | --- | --- |
| 10,000 paragraphs, 20 multiline images, 659 KB | 19.9 / 24.7 ms | 16.5 / 18.1 ms |
| 300 separate multiline images, 10 KB | 32.3 / 35.2 ms | 1.4 / 2.1 ms |
| 300 images in a quoted list, 13 KB | 44.4 / 49.8 ms | 1.5 / 1.6 ms |

Initial collection is still distinct: 22.8, 63.1 and 44.3 ms respectively on the
build-03 measurement. Whole-tree traversal still has a cost in sparse long notes.
An edit inside one large enclosing container still reparses that container.

The actual build-03 desktop journey additionally types twenty characters into
each of two real files and measures from capture-phase `beforeinput` to the second
following animation frame. The 1,500-paragraph media note records p95 31.2 ms;
the 300-image quoted-list note records p95 31.9 ms. The original samples are kept
in `markdown-multiline-desktop-build03-initial/evidence.json`. Saved bytes are checked after
typing and restoration. These are rendering-scheduling measurements, not physical
display latency, real IME evidence, a sustained-use benchmark or a memory bound
for arbitrary documents. The full program's performance requirement remains open.

The final expanded build-20 journey records p95 31.6 ms and 32.9 ms for the same
two typing fixtures. Samples and exact-file checks are retained in the current
`markdown-multiline-desktop/evidence.json`; the first build-20 samples are separately
preserved in `markdown-multiline-desktop-build20-first/`. These share the same
measurement limitations above.

## Remaining scope

The original parser, media types, PDF limitations and supported reference forms
remain authoritative. This increment does not add network fetching, arbitrary
HTML execution, new codecs or editable content inside a referenced document.
Broader keyboard/accessibility/input quality, external-application clipboard,
attachment retention, linked-note migration, synchronization, collaboration and
the remaining three-layer requirements are still incomplete.
