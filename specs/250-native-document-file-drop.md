# Native document file drag and drop

Status: scoped build-02 Linux native-drop acceptance complete. The full editor program remains incomplete.

## Requirement

Qualify and complete more of D06/D08 with actual OS file-manager drags into native
documents and ordinary Markdown. Images, PDFs and generic files must arrive at
the requested position, retain locally owned original bytes, use ordinary
autosave, and remain usable after undo/redo, source removal and module/app restart.
Multiple-file drops must preserve a comprehensible order and undo boundary.
Read-only/invalid destinations must not navigate the application away or lose
existing content. Existing internal block movement must remain intact.

Use a real independent Nautilus window and XTest pointer events on a private
Linux desktop. Require trusted browser drag events and inspect actual content
and attachment bytes. Synthetic DataTransfer/dispatchEvent tests remain useful
separate regression evidence but do not prove OS integration. This corpus does
not establish native Wayland, other file managers or macOS/Windows support.

Preserve the maintained editors, original Cordis/Harness providers, attachment
ownership, authorization, saving and history. Use disposable profiles/workspaces;
no model inference, daily settings changes or replacement runtime is required.

The complete three-layer editor program in spec 199 remains active, including
broader writing quality, local-library/attachment workflows, module composition,
publication, synchronization and collaboration.

## Implementation

Editor surfaces own file drag events after their maintained insertion handlers
have processed them. Previously the conversation attachment listener at document
level overwrote the accepted drag effect with `none`, preventing the operating
system from delivering a drop. Local boundaries now retain the editor's decision
and prevent files from reaching unrelated conversation receivers. Read-only pages,
titles and other non-content areas refuse files locally. Internal block movement
keeps its original event route.

The existing tracked BlockNote Core patch also corrects a real multi-file ordering
defect: upload completion previously triggered another screen-coordinate lookup,
inserting every following file above the last one. Native file paste/drop now
creates one ordered batch in a single history operation, then admits every upload
through the original attachment owner. URL resolution is not a separate undo
entry. The original receipt, stale-target, persistence and shutdown checks remain.
Ordinary Markdown retains its existing ordered, individually undoable imports.

## Reproduction

After the ordinary desktop build, run:

```sh
python3 scripts/test-editor-desktop.py pnpm exec playwright test --config tests/desktop.config.ts tests/native-document-drop-desktop.spec.ts
```

The checked-in launcher uses a private Mutter desktop, D-Bus session and XDG
directories. It requires Linux, Mutter with headless virtual-monitor support,
Xwayland, Nautilus, X11/XTest libraries and ImageMagick's `import`. The source
file manager uses the private settings backend with automatic home indexing
disabled. Native pointer input and keyboard focus target only its owned window.
The test creates disposable files and settings; it runs no model and changes no
daily desktop profile.

## Evidence and failures

- Baselines 01–03 stop in fixture capture/accessibility setup. Baseline 04 reaches
  the real editor but receives no drop; baseline 05 records trusted drag-over
  events with an overwritten `none` effect. No files are imported in these runs.
- Build 01 plus `native-document-drop-desktop-01.log` passes actual individual
  image, PDF and text-file drags, trusted events and exact local attachment bytes.
- Expanded runs 02–05 expose fixture defects: an ambiguous read-mode button,
  a double-click opening the image viewer, and Ctrl+A sent without file-manager
  keyboard focus. They do not establish batch acceptance. Explicit focus and the
  captured real selection resolve these fixture problems.
- Run 06 receives all three files in the correct OS order but saves their blocks
  in reverse order. This is the product defect fixed by the maintained Core patch.
- `native-document-drop-desktop-07.log` passes the full build-02 journey: three
  individual drops, native and Markdown multi-file drops, native batch undo/redo,
  Markdown import undo/redo, read-only/title rejection, unchanged application URL,
  exact original bytes, source deletion, module disable/re-enable and application
  restart. Five trusted drop events contain the nine expected imported files;
  the two rejected destinations do not receive a drop. Native and live-Markdown
  screenshots were inspected. Markdown retains its source insertion position.
- Renderer and scenario type checks pass; original Harness/shell integrity,
  locale and API/Slot freshness checks pass, including all three Slot tests.
  `native-document-drop-editor-tests-02.log` passes all 334 editor tests on the
  final build-02 source.
- `native-document-drop-regressions-01.log` passes all twelve affected desktop
  cases in one serial build-02 run: real incoming/outgoing clipboard, columns,
  local media, same-document panes, delayed uploads, four writing/clipboard/table/
  find-and-replace journeys, independent editor-module composition and Markdown
  attachments. This includes original internal block dragging and upload
  completion across module shutdown. The full editor program remains incomplete.

Logs use the `.artifacts/native-document-drop-` prefix. Actual file/event and
image evidence is in `.artifacts/native-document-drop-desktop/`. These results
cover Nautilus and Electron on private Linux Xwayland, not every desktop platform,
native Wayland, other file managers, directories, remote mounts or large batches.
Long-upload/interruption timing and broader import quality remain program work.
