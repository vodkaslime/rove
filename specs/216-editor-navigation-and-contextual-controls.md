# Editor navigation and contextual controls

Date: 2026-12-11. Status: scoped Linux navigation verified; full editor program incomplete.

This increment addresses the first-layer interface gaps recorded in the capability
audit. The previous editor crowded document tabs between navigation, save status,
favorites and a full New document button. Workspace files added a separate return
row, a tab row and a permanent path/Open/Save toolbar. Expanded metadata exposed
an unused property form and wide history controls alongside the document.

## Interaction model

- Both structured documents and workspace files use one compact navigation row.
  Tabs receive the remaining width; their active item stays visible and keyboard
  navigation remains available. Library/file browsing, new content and contextual
  actions are fixed-size icon controls with translated labels and titles.
- Structured documents keep their switcher and library controls. Previous/next
  navigation and favorites move into Document actions; existing shortcuts remain.
  Local-save status and the actual file location appear in a quiet footer.
- Workspace-file navigation includes the return-to-documents control in the same
  row. The source editor stays mounted while file browsing or settings are open.
  Browse files contains the explicit path/Open form; Ctrl/Cmd+O opens it directly.
- Ctrl/Cmd+S saves a named file or opens the first-destination dialog. Save As and
  Ctrl/Cmd+Shift+S use that dialog. Closing it preserves the buffer and returns
  focus to writing. Failed writes retain the dialog, draft and error; existing
  file and buffer protections remain authoritative. Source editing and autosave
  continue through the existing controller, filesystem and Settings services.
- Markdown mode selection sits with the file status, leaving navigation width
  available for names. Save and source commands remain in Editor actions.
- Metadata stays a collapsible part of the document. Existing values edit in
  compact rows; Add property exposes its form only when requested. Tags submit
  inline. Metadata undo/redo remain available as labelled icon controls, retaining
  their existing independent history and autosave semantics. Removal controls
  appear on pointer hover or keyboard focus within the property row.

No editor data format, module runtime, authorization policy or external configuration
contract is replaced. The change does not unify structured and Markdown storage,
indexes, backlinks or reusable-content capabilities; those remain program work.

## Acceptance and evidence

Verification must exercise complete navigation and persistence workflows rather
than accept icon counts. Required coverage includes first save, Save As collision
and cancellation, keyboard focus, file browsing, manual/automatic save preference,
module composition, metadata changes/undo, favorite/history navigation, actual
narrow-pane geometry, English/dark and Chinese/light screenshots, and the existing
document/terminal regression set.

`editor-navigation-desktop-01.log` passes all seven affected journeys on build 01:
documents/files/library/reuse, built-in and independent source modules, and both
Markdown workflows. First-save collision preserves the existing file; cancelling
Save As creates no file and returns keyboard focus to the original buffer.
The 87 editor tests and the initial explicit type/locale checks also pass.

Visual review still found selected tabs clipped after reducing a pane's width.
Build 02 adds a shared tab-strip observer: it responds to resize, rename and tab
order, scrolling only the strip instead of its containing document/workspace.
The desktop checks now require the entire selected tab to lie inside the strip,
in addition to the source header's single-row height and usable tab allocation.
The final serial regression passes all 29 journeys on build 02, including the
new tab-bounds assertions, Ctrl/Cmd+O focus, first-save collision, Save As
cancellation, metadata/navigation, Markdown persistence and terminal/layout
regressions. The explicit type and contract gates pass on that build. The
regenerated dark/wide and Chinese/light/narrow properties screenshots and the
narrow Markdown screenshot were visually inspected: active tabs are fully
visible and the unused property-creation form no longer occupies the document.

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/editor-navigation-build-02.log` | Source desktop build passed; upstream directive and bundle-size warnings remain |
| `.artifacts/editor-navigation-tests-01.log` | 87/87 editor tests passed before the final tab-reveal hook; domain persistence is unchanged by that hook |
| `.artifacts/editor-navigation-desktop-01.log` | 7/7 affected desktop journeys passed on build 01; the later visual tab-clipping defect was not covered by this run |
| `.artifacts/editor-navigation-regressions-01.log` | 29/29 serial desktop journeys passed on build 02 in 9.3 minutes |
| `.artifacts/editor-navigation-types-02.log`, `editor-navigation-host-types-02.log`, `editor-navigation-scenario-types-02.log` | Explicit renderer, editor Host and desktop-scenario TypeScript checks passed |
| `.artifacts/editor-navigation-i18n-02.log` | 1,710 English/Chinese messages and 182 owned sources passed |
| `.artifacts/editor-navigation-harness-01.log`, `editor-navigation-shell-01.log` | Original Harness and shell integrity passed |
| `.artifacts/editor-navigation-api-01.log`, `editor-navigation-slots-01.log`, `editor-navigation-slot-tests-01.log` | API freshness, 73 Slot contracts and all 3 Slot tests passed |

At this checkpoint the source editor's dirty-state discard disclosure and wrapping
recovery text could still change the writing area's height during autosave. The
subsequent [technical-content increment](217-document-technical-content.md) fixes
that defect and checks stable surface height in both ordinary Markdown journeys,
including its 30-journey final regression. The long document actions
menu also needs more contextual discovery. Compact headers do not alone establish
Notion/Obsidian-level ease of use.

Verification used temporary Linux profiles/workspaces and the source build. It
performed no model inference and did not change daily profiles, frozen releases
or the managed desktop runtime. All test sessions completed normally.

The original document program remains active. Broader accessibility and real OS
input methods, mixed-content clipboard, Markdown library integration, media and
attachment management, technical blocks, Agent/block APIs, expanded module blocks,
sharing, synchronization and collaboration remain incomplete.
