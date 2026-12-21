# Read and edit Markdown reference definitions

Date: 2026-12-14. Status: scoped Linux acceptance complete; the full editor program remains incomplete.

Continue D01/D02/D08/D18 and K03/K06/K12 of the complete editor program.
Reference definitions must not expose long attachment paths as ordinary prose in
Live Markdown or reading mode. Consecutive definitions in the same container
have one compact, keyboard-accessible source entry in Live Markdown. Reading
omits their non-prose contents. Entering a definition through selection, search,
keyboard navigation or the entry reveals the exact original source for editing.

Use the original incremental Markdown tree, CodeMirror buffer, source history,
file writer and resource owners. Rendering must never rewrite Markdown, change
reference precedence or retain an obsolete resource. Preserve list/quote context,
multiline definitions, escaped labels, code/HTML/frontmatter exclusions, BOM and
mixed line endings. Original source mode always exposes the whole authored file.

Acceptance includes actual pointer and keyboard use, live image changes after a
definition edit, unchanged bytes during presentation, automatic/manual saving,
exact undo/redo, search, outside changes, two panes, module/application restart,
EN/ZH and dark/light compact layouts. Related media, reading, reference, transfer,
clipboard and source workflows remain regression requirements. All forty
requirements and the full three-layer goal remain intact and incomplete.

## Acceptance results and boundaries

Build 02 passes the complete new desktop journey and all fifteen related desktop
regressions. The new journey checks pointer/keyboard expansion, actual image
updates and bytes, automatic/manual saves, exact undo/redo, search, incremental
far-offscreen references, outside changes, same-file live/reading panes,
module/application restart and Chinese/light/narrow use.

The full editor domain suite passes 592 cases before the final renderer-only
locale wiring fix; domain and definition presentation logic remain unchanged.
Final renderer/scenario types and the final locale gate pass. The original
Harness, shell, API and Slot gates pass before that locale-only correction.
Three final screenshots were inspected: reading, independent panes and Chinese
light presentation. They retain wider writing gaps in code/list presentation and
spacing; this increment does not claim typography or general writing parity.

Desktop runs 01–04 remain retained failures. Runs 01–03 exposed test-fixture
issues in search query commitment, same-file pane selection and scoping the close
button. Run 04 reproduced a product defect: definition labels were absent from
the editor's locale bridge and remained English after changing language. The
final build connects both messages through that existing bridge. Run 05 verifies
the complete unchanged journey, including Chinese keyboard editing.

Evidence uses `.artifacts/definition-presentation-*`: `desktop-05.log`,
`regression-01.log`, `domain-02.log`, `types-03.log`, `scenario-03.log` and
`i18n-02.log`. Build-02 manifests match all 238 scoped inputs and 830 compiled
files. `final-validation.json` records all six terminal private launchers, no
owned live processes and all forty retained requirements. The new, unintegrated
spec-294 code presentation source is outside this increment's build boundary.

Cross-window transfer, broader writing/input quality, interoperability,
performance, retention, complete synchronization, publication and collaboration
remain open. The three-layer goal stays active and incomplete.
