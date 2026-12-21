# Direct Markdown and workspace-file autosave

Date: 2026-12-11. Status: scoped Linux source workflows verified; full program incomplete.

This increment advances D01/D10/D12 and K11/K12 in the document editor program.
It uses the existing built-in editor, original Cordis/Host runners, filesystem,
Settings and module lifecycle. No model invocation or replacement runtime is
required. Structured `.rove.json` documents keep their existing block editor.

## Source ownership and presentation

Ordinary Markdown files remain canonical text files. Live Markdown and Markdown
source are presentations of the same CodeMirror state, selection and undo history;
switching views never imports or serializes the file through BlockNote. The mode
is remembered per open file. BOM, unchanged mixed line endings, frontmatter and
unrecognized syntax remain in the original source. Inserted line breaks follow
the detected file style; undo can restore exact original line terminators.

Live presentation styles headings, emphasis, inline code, quotes and code/table
source. Active lines expose their syntax. Native checkboxes change the underlying
Markdown marker. Local images load through the original workspace-contained Host
filesystem, bounded chunks and version checks; views release their blob resources.
Ctrl/Cmd-click opens relative workspace file links. Image source remains editable.
Raw HTML is not executed and remote image URLs are not fetched by this surface.

Source formatting commands and Ctrl/Cmd+B or I use ordinary editor transactions.
The active snapshot exposes normalized UTF-16 offsets; exact raw text is owned by
the file buffer and used for persistence and guarded writes. Existing external
source-edit APIs retain their instance/document/revision checks.

## Saving and external changes

Named workspace files autosave by default through the existing `save` RPC.
Each buffer owns a debounce, a maximum scheduling delay, its pending write and
its error state. Switching tabs cannot redirect a write or lose typing that
arrives during the write. The original Settings preference `autoSave` controls
this behavior; manual saving remains available. An unnamed file still needs its
first destination and explicit creation. Structured notes retain automatic naming
and their existing save behavior.

Observation checks open file versions through the original filesystem. Clean
files accept outside updates while mapping the editor state; dirty files retain
both versions and suspend automatic writes. Comparison offers non-overlapping
three-way merge, local or disk content, with ordinary undo. Applying a comparison
rereads disk and checks the captured editor revision and file version. Stale
comparisons cannot overwrite newer work. Save As can preserve a separate copy.
Missing/unreadable files retain editor content instead of becoming empty buffers.

Ordinary module cleanup flushes enabled autosave work before disposing editor
resources. Recovery remains in the original Client Store. This does not replace
the app shutdown owner or establish power-loss/forced-kill durability. Disabling
autosave leaves unsaved source drafts in the existing recovery workflow.

The Inspect contract describes the source snapshot, autosave setting, modes and
version-checked conflict methods. It is not the pending structured-block API.

## Qualification ledger

- `markdown-files-desktop-01.log` exposed an omitted SVG MIME mapping and implicit
  comparison labels whose accessible names included textarea content. Both were
  corrected before the next build; failing evidence is retained.
- `markdown-files-host-tests-02.log` passes the original Host route test including
  observation, stale writes, source image chunk bytes, containment, limits and
  the external autosave setting. The first Host run reproduced the SVG defect.
- `markdown-files-tests-07.log` passes 87 editor tests on the final product source, including raw-file fidelity,
  real debounce, pending writes across navigation, external-update undo, conflicts,
  stale comparison rejection and terminator-preserving merges. The added cases
  reproduce and fix undo reverting an outside newline-only change, preserve exact
  mixed endings through grouped deletion, and retain later typing after a failed
  autosave until explicit retry. `markdown-files-fidelity-01.log` retains the
  newline-only failure. The raw mapping also avoids a per-character offset array.
- `markdown-files-desktop-02.log` passes the two existing manual-save journeys and
  the Markdown writing journey. Its conflict-journey failure compared CodeMirror
  DOM `textContent` with line breaks, although the editor rendered separate lines;
  the corrected test asserts each rendered line and subsequently checks disk bytes.
- `markdown-files-desktop-03.log` passes both new journeys on build 03, including
  image decode, source bytes, automatic saves, actual relative-link navigation,
  formatting/checkbox undo, conflict resolution, stale comparison, separate copies,
  module recovery, app restart and EN/dark plus ZH/light/narrow presentation.
  No page/console errors or model requests occur in the checked sessions.
- `markdown-files-host-tests-02.log`, `markdown-files-types-05.log`,
  `markdown-files-host-types-05.log` and `markdown-files-scenario-types-04.log`
  pass the Host route and explicit renderer/Host/scenario type checks.
- `markdown-files-i18n-02.log` passes 1,709 EN/ZH messages across 180 owned sources.
  The corresponding Harness, shell, API, Slot and three Slot scanner checks pass.
- `markdown-files-regressions-01.log` passes all 29 editor, document, module and
  terminal/layout journeys on build 03. It precedes the final raw-history and
  multiline formatting adjustments.
- `markdown-files-build-04.log` builds the final product source. The four affected
  journeys pass again in `markdown-files-desktop-04.log`; the expanded Markdown
  tests additionally check exact multiline formatting/unformatting and actual
  external newline-only changes followed by undo/redo and automatic disk saves.
  Fixtures use temporary workspaces/profiles and no model inference. No prepared
  runtime, frozen release, daily profile or app shutdown owner was modified.

## Remaining requirements

This is not full Obsidian Markdown or Notion editing parity. Markdown tables are
styled source, not native visual tables. Reference-style images, wiki links,
block transclusion, complete clipboard/media insertion, configurable note roots,
unified structured/Markdown library discovery and external rename tracking remain.
The direct Markdown workflow does not inherit structured-note metadata, backlink,
template or history controls merely because both surfaces share a module.

The document/source navigation distinction, crowded controls and narrow-pane
composition remain usability work. Full OS input-method behavior, accessibility,
long-document/media performance, crash qualification and broader platform/format
corpora remain open. Structured Agent edits, custom module blocks, synchronization,
publication and collaboration remain in the full three-layer program.
