# Markdown formulas and diagrams

Date: 2026-12-11. Status: scoped Linux source implementation verified. Link
interaction failures recorded here have subsequent repairs and scoped acceptance
in [document link interactions](233-document-link-interactions.md).
The [full three-layer editor program](199-document-editor-program.md) remains open.

## Writing behavior

Ordinary Markdown live view renders inline dollar math, display math and fenced
`math`/`mermaid` content through the existing KaTeX/Mermaid renderer. Source view
always shows the authored file. Preview actions move the caret to the corresponding
source; the caret's technical passage stays editable across focus changes, then
returns to preview when the caret moves elsewhere. Preview errors retain source
and offer error details for block content. Language and theme use existing app
preferences; no separate model configuration or inference is involved.

The canonical text buffer, original filesystem writes, autosave preference, undo
history, external-version guards and module lifecycle remain authoritative.
Presentation effects do not modify text or write the file. Existing BOMs, mixed
line endings, frontmatter and unedited source slices remain exact.

## Parsing and layout

The existing mdast/micromark math parser supplies semantics and source positions.
Frontmatter and an initial BOM use the same offset-preserving reader as document
links. Code literals, HTML and escaped opening delimiters remain source. Dollar
syntax follows that parser's math dialect; this is not a claim of support for every
Obsidian/LaTeX dialect. Unrecognized syntax stays available for source editing.

Whole-document parsing on the renderer was measured at approximately 18 ms for
9.6 KB/100 formulas, 105 ms for 96 KB/1,000 formulas and 581 ms for 768 KB/8,000
formulas on this development machine. The implemented version therefore bundles
the maintained parser into a view-owned browser Worker. It is application parser
code, never document-supplied executable content. It uses the existing CSP and
module owner; it is not a plugin sandbox, model runtime or authorization layer.

One parse may be in flight per view. New text is debounced; stale responses cannot
replace a newer document's presentation, and the latest document is rescheduled.
Mode/document changes and view/module disposal terminate the Worker. A parser
failure leaves readable source and a visible preview-unavailable message; a
subsequent edit or source/live remount can retry. No model or network is needed.

Multiline replacements come from a CodeMirror StateField before viewport layout.
Only mounted widgets render SVG/math. Async rendering checks widget lifetime;
ResizeObserver requests a new measurement and is released on destruction. The
existing KaTeX limits, Mermaid serialization/cache, SVG sanitization and original
local font bundle are reused. General math/diagram source remains local text.

Block widgets use zero vertical margin and internal padding. CodeMirror's measured
widget bounds exclude vertical margins; using those margins displaced pointer hit
testing after a preview expanded into source. Keeping source visible across focus
changes alone did not fix that defect. Unrelated transactions retain decorations,
and files with no technical syntax bypass Worker startup.

## Verification record

All evidence uses temporary Linux profiles/workspaces and the source desktop.
Daily configuration, managed runtime and frozen releases remain unchanged.

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/markdown-technical-domain-01.log` | Initial parser tests exposed two incorrect fixture assumptions about retained math CRLF and escaped delimiters inside an already-open math span. |
| `.artifacts/markdown-technical-domain-02.log` | All nine new/existing technical parsing/interchange tests pass with expectations matching the maintained parser. |
| `.artifacts/markdown-technical-domain-03.log` | All 222 editor domain tests pass before the final caret/presentation adjustments. |
| `.artifacts/markdown-technical-desktop-01.log` | Desktop catches Worker initialization failure: the dependency's browser export uses DOM entity decoding. The bundled Worker now resolves its DOM-independent default export. |
| `.artifacts/markdown-technical-desktop-02.log`, `-03.log`, `-04.log` | Desktop reproduces wrong pointer placement after revealing a multiline diagram. The strengthened test checks the actual selection line before editing. Focus stability alone is insufficient; the vertical-margin measurement defect is corrected in build 05. |
| `.artifacts/markdown-technical-desktop-05.log` | Pointer mapping is corrected. The driver exposes CodeMirror Smart Home behavior: the first Home reaches the first non-whitespace character. The test now presses Home twice before replacing the complete source line. |
| `.artifacts/markdown-technical-desktop-06.log` | The complete build-05 journey passes, including pointer edits, large-note input, narrow Chinese/light UI and module/app lifecycle. |
| `.artifacts/markdown-technical-build-06.log` | Final product-source desktop build passes, including whitespace after code fences, no-technical-content fast path and Worker error recovery. Existing upstream directive and bundle-size warnings remain. |
| `.artifacts/markdown-technical-domain-04.log` | All 222 editor tests pass on final source. |
| `.artifacts/markdown-technical-desktop-07.log` | Strengthened final build-06 journey passes in 37.1 seconds: actual inline/display/diagram rendering, pointer caret position, exact mixed-newline/BOM autosave and undo/redo, no writes on presentation, parser-startup failure/retry, invalid source/correction, nested containers, large-note input/navigation, Worker disposal, module/app restart and narrow Chinese/light UI. No model requests, page errors or console errors. |
| `.artifacts/markdown-technical-regressions-01.log` | Nine of ten affected build-06 desktop journeys pass: native technical content, source round-trip, portability, built-in editor, Markdown media, two Markdown file/save/conflict journeys, references and original selection Agent. The native-link hover preview fails to appear in the mixed-link journey before any Markdown editor opens. No page/console errors were recorded. |
| `.artifacts/markdown-technical-links-recheck-01.log` | The unchanged mixed-link journey passes in isolation with tracing. This does not explain or resolve the earlier failure. |
| `.artifacts/markdown-technical-links-recheck-02.log` | Two of three further unchanged mixed-link repetitions pass. The other repetition reaches Markdown completion, then Enter inserts a newline instead of accepting the visible candidate. This distinct intermittent interaction failure remains unresolved; no assertion or timeout was weakened. |
| `.artifacts/markdown-technical-types-05.log`, `.artifacts/markdown-technical-scenario-types-04.log`, `.artifacts/markdown-technical-host-types-01.log` | Renderer, strengthened scenario/domain and unchanged Host types pass. |
| `.artifacts/markdown-technical-locale-01.log`, `-harness-01.log`, `-shell-01.log`, `-api-01.log`, `-slots-01.log`, `-slot-tests-01.log` | EN/ZH messages, original Harness/shell integrity, API, 73 Slot contracts and three Slot scanner tests pass. No locale keys or Host/contract changes follow these checks. |

The final journey's dark/wide and 720px Chinese/light screenshots were visually
inspected in `.artifacts/markdown-technical-desktop/`; the narrow editor pane is
approximately 360px wide. Formulas, diagram labels and edit controls remain
readable, with no editor horizontal overflow. The retained `failure.png`,
`failure.txt` and `errors.json` in that directory belong to attempt 05, not the
passing attempt 07. They are preserved as prior failure evidence.

`large-document-spec232.json` (archived before the subsequent spec-233 regression
updated `large-document.json`) records a 448,083-byte note with 8,000 formulas: the final
journey types while parsing, checks the saved bytes and navigates to the last
diagram. Its observation window contains 78 frames, a maximum frame gap of 63 ms
and no gaps above 100 ms. This single scoped run does not qualify arbitrary long
documents, startup, memory use or sustained performance. The initial regression's
failure screenshot, HTML and error context are retained separately in
`.artifacts/markdown-technical-link-regression-failure/`, alongside the later
completion failure's trace and error context. The initial affected regression set
is not accepted as clean. Spec 233 subsequently reproduces and fixes these problems,
including first-entry listener timing, editor-state subscriptions and immediate
completion acceptance, with nine passing repeated Linux journeys and 15 affected
desktop regressions (including this technical scenario) on its build 09.
No cloud-model test is needed for this local parser/presentation change.

## Remaining full-program work

This increment addresses ordinary Markdown technical previews in K08. Broader
math/diagram syntax, nested presentation polish, arbitrary long-document and
media-heavy performance, OS input/accessibility and other platforms still need
their own evidence. The wider program retains Markdown table editing, templates,
history, portability, editor extension points, terminal integration, synchronization,
publication and collaboration. No layer is declared complete here.
