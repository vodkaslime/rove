# Markdown selection Agent

Date: 2026-12-11. Status: scoped implementation, deterministic Linux and
approved-cloud verification complete. The full
[three-layer editor program](199-document-editor-program.md) remains incomplete.

## User workflow

Select a contiguous passage in an ordinary Markdown file, in live or source view,
then choose **Ask Agent about selection** in the footer or Editor actions. The
shared request dialog offers improve writing, shorten, summarize, translate,
explain and custom instructions. Translation requires a target language; custom
actions require instructions. The preview displays the exact selected source.

Editable results open a compact before/after Markdown review. No replacement is
applied until the user accepts it. Acceptance uses the existing source transaction,
autosave preference and undo history. Manual-save files remain manual. Rejecting,
explaining, unchanged responses and dismissing a request do not change the file.
The dedicated undo action is available while the accepted revision is current;
ordinary source undo/redo remains authoritative.

Dismiss withdraws this editor request and its result ownership. It does not cancel
the original Agent execution; the conversation owns cancellation. Pending requests
are not persisted across editor disable or application restart.

## Existing services and source ownership

Native and Markdown selections share the original Agent bridge, selected
conversation, provider configuration, authorization and `document_selection_result`
Tool. The original document mailbox adds an optional, strictly validated
`format: 'markdown'` field. Native selections retain their plain-text contract.
No additional model client, inference runtime or tool dispatcher is introduced.

The selection request includes only the selected source, document title and user
instruction. It does not attach surrounding file text or load attachment bytes.
The existing conversation can already have its own context and tools. Prompt
instructions request reviewable replacements and forbid direct file changes;
they are not a separate authorization or isolation boundary.

Markdown replacements are literal source, not rich-document import/export.
The model is instructed to preserve syntax, links and resources within the
selection. The editor mechanically preserves everything outside the selected
interval, including BOM and mixed existing line endings. Accepted inserted line
breaks use the existing file policy. Complete undo restores original file bytes.
This does not guarantee that a model will retain arbitrary selected Markdown
syntax; users review the exact proposed source before acceptance.

Requests capture editor/buffer identity, revision, path, range and selected text.
Preparation checks the current disk version without forcing a manual draft to
save. It waits for an existing save and repeats the disk comparison if the
editor's own save completes during the read, even after its in-flight marker is
cleared. Intervening typing, outside changes, renames, closed buffers and module
stop invalidate old edits. Acceptance and dedicated undo require the original
buffer to be active; pending results can survive navigation to another buffer.
The original guarded save still prevents overwriting a later outside write.

## Verification ledger

All runs use temporary profiles/workspaces and the source desktop. Daily settings,
managed runtime and frozen releases are unchanged. The approved cloud scenario
requires the existing Responses provider record and environment credential.

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/markdown-selection-domain-03.log` | Initial implementation passes all 215 editor tests. |
| `.artifacts/markdown-selection-desktop-01.log` | Native selection passes; Markdown fails a test synchronization race after an outside edit. The fixture restored the file before the editor observed that edit. |
| `.artifacts/markdown-selection-desktop-02.log` | Full Markdown journey passes on build 02 after awaiting both outside observations. |
| `.artifacts/markdown-selection-desktop-03.log` | Build 03 journey passes, but direct screenshot review still finds a stretched dialog despite corrected colors/header and constrained comparison content. |
| `.artifacts/markdown-selection-save-race-01.log` | Reproduces erroneous rejection when an ordinary save finishes during a disk read and clears its in-flight marker. |
| `.artifacts/markdown-selection-domain-04.log` | All 20 native/source selection tests pass after comparing the pre-read save version/base and rereading when they advance. Actual outside changes remain rejected. |
| `.artifacts/markdown-selection-build-04.log` | Source desktop build passes with the save-race correction and explicit fit-content review sizing. Existing upstream directive/bundle warnings remain. |
| `.artifacts/markdown-selection-domain-05.log` | All 216 editor tests pass on final build-04 product source. |
| `.artifacts/markdown-selection-desktop-04.log` | Full Markdown journey passes, including compact dark and 520px Chinese/light review bounds, all six actions, exact autosave/undo, outside changes, dismissal, module disable/re-enable and app restart. |
| `.artifacts/markdown-selection-cloud-01.log` | First cloud scenario attempt fails before sending a model request: Home moved to the visual wrapped-line start, so the fixture selected the wrong source. |
| `.artifacts/markdown-selection-cloud-02.log`, `.artifacts/markdown-selection-cloud-02/review.json` | All three fresh-profile repetitions pass on build 04 in 2.2 minutes, with 18 actual model requests and nine non-applying original Tool receipts. The driver now selects from the document start; model/provider/effort and product source are unchanged. |
| `.artifacts/markdown-selection-regressions-01.log` | All ten affected serial Linux desktop journeys pass on final build 04 in 4.4 minutes, including strengthened live/source selection, native Agent, proposals, module blocks, Markdown files/conflicts/links/embeds, built-in preferences and independent editor composition. |
| `.artifacts/markdown-selection-renderer-types-02.log`, `markdown-selection-host-types-01.log`, `markdown-selection-editor-host-types-01.log` | Renderer, Electron Host and editor Host source typechecks pass. |
| `.artifacts/markdown-selection-scenario-types-04.log`, `markdown-selection-cloud-types-02.log` | Final deterministic/domain and cloud scenario types pass. |
| `.artifacts/markdown-selection-locale-01.log` | English/Chinese messages, placeholders, translation calls and JSX copy pass; no later locale changes. |
| `.artifacts/markdown-selection-harness-01.log`, `markdown-selection-shell-01.log` | All 5,099 original Harness and eight shell-integration files remain intact. |
| `.artifacts/markdown-selection-api-01.log`, `markdown-selection-slots-01.log`, `markdown-selection-slot-tests-01.log` | API freshness, all 73 Slot contracts and three Slot tests pass; the later save-race/CSS changes do not change those contracts. |

The cloud repetitions each rewrite a selected sentence, wait for review, accept,
verify only that source range changed and undo to the exact original file. They
then translate to Simplified Chinese and reject the preview, and request an
explanation without writes. Original formatting delimiters, opening/ending text,
frontmatter, BOM, mixed newlines, a link and local SVG bytes remain intact. The
original Tool receipts explicitly report `applied: false` before editor acceptance.
Only `document_selection_result` is called in these recorded runs. Provider
settings and the visible model/effort selection are checked; request observations
verify the model and request counts, not individual captured wire headers.

The three recorded rewrites are concise and retain the advice to save frequently;
translations and explanations are readable and preserve that meaning. This
qualifies those prose examples, not broad writing quality or arbitrary selected
Markdown syntax. All retained text evidence is checked to contain no credential value.
Representative cloud rewrite, translation and explanation screenshots were
inspected, as were final deterministic dark and Chinese/light narrow dialogs.
The corrected dialog fits its content; the previous passing build-03 screenshot
remains evidence that a functional test alone did not establish good sizing.

The affected desktop regression explicitly selects the same source passage in
live and source views and verifies the submitted text. It also covers native
selection, proposals, module blocks, ordinary Markdown files, links and embeds,
and built-in/independent editor modules. Source/test fingerprints are in
`.artifacts/markdown-selection-inputs.json`; they remain unchanged through the
completed regression. These runs qualify the recorded Linux source workflows,
not the user's already-open application window or the full editor program.

## Remaining full-program work

This increment addresses the ordinary Markdown part of A01, not the complete
editor program. Inline tracked changes, automatic rebasing, durable pending
suggestions, external selection-action registration, non-text interpretation and
whole-block structured rewrites remain additional work. Broader Markdown writing,
technical previews, reuse/history, portability, terminal integration, provider
extensions, synchronization, publication and collaboration remain in the program.
OS input, accessibility, long/media-heavy documents, crash recovery and broader
model writing quality require their own evidence.
