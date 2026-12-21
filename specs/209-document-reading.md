# Reading, statistics and semantic position restoration

Date: 2026-12-11. Status: implemented and verified for the scoped Linux workflows below.
The full three-layer document-editor program remains active.

## Reader behavior

**Document actions → Reading mode** changes the active pane to a readable,
selectable document without editable text, title, block menus or replacement
controls. Search, native copy, ordinary links and attachment playback/preview
remain available. **Edit document** returns to the retained editing instance and
its undo history. The current mode appears in the existing status area and a
return-to-editing action appears near the title.

Reading is a local view preference, not filesystem permissions or a document
lock. Another pane can edit the same document, and changes continue to appear in
the reading pane. Each stable pane slot retains its mode across restart. Closing
a pane releases its mode; newly created documents open ready to write.

## Statistics

**Document statistics** reports words, visible grapheme characters, characters
excluding spaces, recursively counted blocks, attachment blocks and estimated
reading time. It updates while the current document changes. Body text, table
cells and captions count; the document title, file names, URLs and metadata do
not. Inline formatting boundaries do not split words. The selected language's
native `Intl.Segmenter` supplies word/grapheme boundaries. Reading time explicitly
uses a rough 200-word-per-minute estimate, not a measured personal reading rate.

## Position ownership

The existing original Client Store view record now optionally retains a stable
block identity, a text offset or media fraction, and its viewport offset. Text
caret/selection and pixel scroll remain available for legacy/fallback behavior.
Canonical file versions continue to guard restored positions. No new persistence
provider or runtime is introduced.

The renderer captures the visible reading passage independently from the editing
caret. Native resize observation reapplies its position after image decoding,
font changes, library/panel changes and pane resizing. Restoring a hidden passage
can reveal its collapsed ancestors through the editor's native toggle controls.
User scrolling, typing and intentional toggle changes take precedence over a
queued restoration. Position listeners are scoped to the canvas, while retained
positions and editor instances belong to the existing document/view lifetime.

Local same-document transactions retain each pane's independent caret/undo and
reading anchor. The original shared save queue, draft recovery, media ownership
and Host filesystem remain unchanged.

## Contextual panels and available width

Preferences, outline, backlinks, Trash and statistics now occupy layout space.
They sit beside the document in wide modules and below it in modules at most
740 pixels wide. The lower panel is bounded to 42% of the body height and scrolls
independently, retaining its close control. A competing document library is
temporarily hidden when a contextual panel is open in a module at most 1,000
pixels wide; its prior preference, query and filters return when the panel closes.
The hidden library remains mounted and pauses its search requests. Opening the
library explicitly dismisses the competing panel.

Document panes choose columns or rows from their actual remaining width, with a
320-pixel column minimum. This accounts for library and inspector space rather
than assuming the whole module is available. The actions menu also has a bounded,
scrollable height. History retains its existing separate comparison layout.

## Evidence and discovered failures

| Record | Result and scope |
| --- | --- |
| `.artifacts/document-reading-tests-03.log` | 55 editor tests pass, including Unicode/table/caption statistics, validated view metadata, mode restart/new-note behavior and stable pane-slot lifecycle |
| `.artifacts/document-reading-desktop-05.log` | Reading protection, actual system-clipboard copy, read-only search, delayed real local image decode, collapsed-section navigation, font/library changes, restart, independently reading/editing the same note, live counts and undo across mode changes pass |
| `.artifacts/document-reading-regressions-01.log` | 17 pass, 3 fail; records the outline navigation, inactive-pane closure and shared-pane pointer-selection regressions described below |
| `.artifacts/document-reading-targeted-02.log` | Final four targeted journeys pass: library/outline/history, independent panes, reading/statistics and synchronized panes with the strengthened pointer-selection assertion |
| `.artifacts/document-reading-regressions-02.log` | 20/20 Linux desktop journeys pass on the final product source: documents, files, library, links, media, panes, reading, uploads, views, writing, search, source editing, module composition and terminal/layout |
| `.artifacts/document-reading-desktop-06.log` | Final targeted reading journey passes after adding test-only assertions for internal-link navigation, nested-block navigation while reading and Ctrl+H from the read-only body |
| `.artifacts/document-reading-build-10.log` | Latest source desktop build passes; original directive/bundle warnings remain |
| `.artifacts/document-reading-types-08.log`, `.artifacts/document-reading-scenario-types-08.log` | Final renderer and desktop-scenario TypeScript pass |
| `.artifacts/document-reading-host-types-01.log` | Host TypeScript passes |
| `.artifacts/document-reading-i18n-04.log` | 1,504 EN/ZH messages verified across 167 owned sources |
| `.artifacts/document-reading-harness-01.log`, `.artifacts/document-reading-shell-01.log` | 5,099 original Harness and 8 shell-integration files verified |
| `.artifacts/document-reading-api-01.log`, `.artifacts/document-reading-slots-01.log`, `.artifacts/document-reading-slot-tests-01.log` | API freshness, 73 Slot contracts and 3 Slot scanner tests pass |

The initial domain run exposed needless rewriting of saved view metadata when
false reading-mode entries were normalized; persisted mode maps now contain
only active reading modes. Initial renderer checks caught a statistics type
inference error and stale generated locale declarations; later checks pass.

Desktop attempt 01 exposed a queued restoration overwriting a subsequent scroll
after closing search. Attempt 02 revealed that the image-delay fixture needed to
intercept the native `src` property as well as `setAttribute`. Attempt 03 had an
incorrect settings-button locator. Attempt 04 reached live statistics and
exposed an actual contextual panel intercepting clicks on the editing pane;
the responsive layout fixes that defect. Attempt 05 passes with these changes.
Later reading-status, bounded-menu and deliberate-toggle handling changes are
covered by the passing twenty-journey regression and final targeted reading run.

The first broad regression also exposed explicit outline navigation being
overridden by an old reading anchor, an adjacent-paragraph click in the delayed
upload workflow, and inactive-pane closure changing the error footer before the
click completed. Explicit navigation now replaces the restoration anchor, and
close controls do not first activate their pane. Pointer focus no longer restores
an old keyboard caret, but that change alone did not fix the upload workflow.
Native event evidence in `.artifacts/document-shared-panes-desktop/pointer-events.json`
showed the correct pointerdown target followed by a 17-pixel layout shift: the
recovery notice appeared when the pane became active, changing the mouseup target.
Recovery notices now follow all visible documents rather than the active pane.
The strengthened journey checks the clicked block's actual selection before
typing. All four targeted workflows and the twenty-journey regression pass on
build 10. The broad run precedes the final test-only read-only link/shortcut
assertions; attempt 06 verifies those assertions on the same product source.

The actual dark-reading and Chinese/light/narrow-statistics screenshots were
visually reviewed. Statistics no longer cover the document. Narrow document tabs
remain cramped; the increment does not claim the whole interface is finished.

## Remaining boundaries

- A missing anchor falls back to stored pixel position; it does not infer a new
  equivalent passage after external replacement or deletion. A file-version
  mismatch invalidates old restored editing positions.
- Text offsets are not semantic merge tracking when another writer rewrites the
  anchored passage itself. General non-text selection restoration remains open.
- Native input-method, screen-reader, very long document and media-heavy memory
  qualification remain required. This increment is scoped Linux evidence, not
  macOS/Windows or packaged-release acceptance.
- Word counts and reading time are documented estimates for the selected locale.
- No inference, daily-profile modification, frozen release change or managed
  runtime preparation occurred. The original Cordis/Harness lifecycle is retained.

Links, reading and statistics do not complete interoperability, metadata and
templates, references/embeds, semantic Agent APIs, third-party blocks, sync,
sharing, collaboration or the remaining quality requirements in
[the full program](199-document-editor-program.md).
