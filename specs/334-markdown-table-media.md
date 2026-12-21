# Media inside Markdown tables

Date: 2026-12-15. Status: scoped Linux implementation verified; full program incomplete.

Advance D07/D08/K06 by displaying local images, audio/video, PDF and file embeds
inside visual Markdown cells. Reuse the original media owner, resource leases,
PDF renderer, attachment preview, source parser, import queue, saving and undo.
Cell paste/drop must insert through that queue without breaking GFM rows or
escaping the private suggestion owner. No alternative editor or attachment store.

Preserve surrounding formatted prose, exact source, reference definitions and
local/Wiki resource paths. Raw HTML and remote URLs cannot become implicit fetches.
Editing media source returns to the correct live cell. Ordinary cell typing,
formatting, keyboard navigation, source/reading modes and private suggestions
retain their owners. Unchanged neighboring media must not reload on each keystroke;
changed definitions, removed media and module disposal release obsolete resources.

Qualify actual rendered dimensions/playback/PDF, file bytes, clipboard/drop,
local autosave, undo, restart, missing-file retry, source/read-only transitions,
private suggestion isolation and narrow EN/ZH presentation. Include original
table-writing and media regressions. All forty requirements and complete
three-layer acceptance remain open.

## Implemented behavior

Inactive visual cells now render local inline/reference images, Wiki image
dimensions, audio/video players, PDF pages and generic file labels with the
original source and attachment-preview actions. Safe formatted text remains
before and after the media. Remote images retain their alt text without fetching;
authored HTML cannot inject media controls, URLs or active attributes.

The maintained GFM parser supplies table ancestry and escaped Wiki separators to
the shared resource inventory. The original bounded media index shares reference
definitions and maps fragment offsets to the current source. Unchanged neighboring
media keeps its mounted DOM and playback during typing and undo. Changing source
or presentation, removing the table, or stopping the module releases its original
leases and players. No independent resource cache, file owner or renderer is added.

Media cells expose a keyboard group rather than nesting controls inside a button.
Tab reaches the original actions; Enter or Space on the cell enters its source.
The source action selects the exact media text in the original cell input. Plain
cells retain their existing focus-to-edit behavior. Controls use compact text;
authored image dimensions apply to the image independently of the cell wrapper.

Cell clipboard files and drops enter the original attachment queue and insert an
escaped inline link instead of introducing new Markdown rows or paragraphs.
Ordinary prose retains its existing block insertion. The primary document and
private suggestion editor provide separate callbacks through their original
buffers, recovery and undo. Reading mode refuses edits and hides editing actions.

## Qualification boundaries and findings

The initial five domain cases found that the default CommonMark tree lacks GFM
table ancestry. Reusing the already installed GFM parser fixes resource discovery
and cell insertion together; all 34 directly affected cases then pass.

Desktop run 01 on build 03 retained two fixture failures: an ordinary dispatched
paste event did not carry an effective ClipboardEvent payload, and the expected
file name ignored the original importer's pipe-to-underscore normalization.
The private suggestion case now supplies an explicit ClipboardEvent and checks
that the cell handles it. The main case uses the actual system PNG clipboard,
compares decoded bitmap bytes and preserves the preceding clipboard contents.
Its file drop is a DOM DragEvent through the real cell handler, not an OS
file-manager gesture. The previous actual file-manager qualification remains
in spec 250 and does not by itself qualify the new table target.

Inspected run-01 screenshots also exposed oversized action text and excess space
under small Wiki images. Scoped control typography and independent image/wrapper
widths fix those presentation defects. Build 05 retains these product changes.
Desktop run 02 passes the complete table-media and private-suggestion journeys,
including actual local bytes, autosave, exact undo, playback/PDF controls,
missing-file retry, source/reading transitions, module and app restart, and
520px Chinese/light presentation without horizontal overflow.

Desktop run 03 passes original table writing, table structure, resources and
inline PDF. Its multiline regression fails at an old expectation that oversized
frontmatter is initially visible. Spec 305 already opens documents at their body
and compacts complete properties. The fixture now first checks that entry, then
uses Control+Home to explicitly expose the header. Its original hidden-metadata
media exclusion, exact-source, playback, input, lifetime and restart assertions
remain; the complete run-04 journey passes on unchanged build-05 product code.
Only this desktop fixture differs from the build input manifest.

The first complete logic invocation terminated with exit 143 and no test summary;
it is retained as interrupted, not passed. Separate bounded batches cover every
editor test file against the unchanged source and compiled artifacts. All 925
cases in 124 files pass across six terminal batches. No product or logic-test
source changed during or after those runs.

## Final evidence

The immutable `.artifacts/table-media-validation.json` record captures build 05,
504 unchanged inputs out of 505, the explicit post-build multiline-fixture
correction, 912 matching outputs, all 925 logic cases and seven distinct passing
Linux desktop workflows. It preserves the failed desktop runs and interrupted
full-suite invocation rather than treating them as successful runs.

| Evidence in `.artifacts` | Result |
| --- | --- |
| `table-media-inputs-05.json`, `table-media-compiled-05.json` | Production inputs and outputs match; only the recorded multiline desktop fixture changed afterward. |
| `table-media-logic-02.log` | All 34 directly affected logic cases pass. |
| `table-media-logic-batch-01` through `06` (`.log`, `.json`) | All 925 cases in all 124 editor test files pass, with unchanged source and independent terminal results. |
| `table-media-desktop-02.log` | New media and strengthened private-suggestion workflows pass on build 05. |
| `table-media-desktop-03.log` | Four original workflows pass; the obsolete multiline startup expectation fails. |
| `table-media-desktop-04.log` | Corrected full multiline workflow passes on unchanged build-05 product code. |
| `table-media-gates-01.json`, `table-media-scenario-types-01.json` | Renderer, Host and all seven affected scenario types pass, as do Harness/shell/API/Slot gates and 3,083 complete EN/ZH messages. |
| `table-media-validation.json` | Five visually inspected screenshots, all four terminal private launchers, no live owned desktop processes, exact input boundaries and all forty original requirements. |

The five inspected images are in the run-02 table-media and private-suggestion
`evidence/` folders. They cover local players/PDF, authored small-image dimensions,
independent suggestion review and narrow Chinese/light layouts. Screenshots
supplement the actual interactions and source/asset assertions. The daily desktop
profile and selected model configuration were not changed; no model was invoked.

## Remaining scope

This increment closes embedded local media presentation/intake inside ordinary
visual Markdown cells. It does not provide persistent Markdown column widths,
merged cells, arbitrary block nesting in GFM cells, full spreadsheet interchange,
remote automatic image loading, wider codecs, or native Wayland/macOS/Windows
acceptance. Focused cell editing retains Markdown source. OS file-manager input
to table cells, wider assistive-technology coverage and media-heavy sustained
performance still need qualification. The complete forty-item program remains
active and incomplete.
