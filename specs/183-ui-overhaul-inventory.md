# UI overhaul surface inventory

Companion to [the execution plan](183-ui-overhaul-plan.md). Source discovery was
completed on 2026-12-08. Shared presentation is now applied; principal workflows
have focused evidence. The [implementation disposition table](184-ui-overhaul-foundation.md#surface-disposition)
tracks every S01–S30 row and its remaining acceptance; the
[content/dialog checkpoint](185-ui-content-and-dialogs.md) updates its next pass.
The [Open R adoption](186-open-r-identity.md) updates S01/S04/S28/S29 branding.
The ownership inventory
below is the research baseline; it must be reconciled when routes, windows or
Slot contributions change.

## Surface register

Every row inherits the common state/accessibility matrix in the
[validation plan](183-ui-overhaul-validation.md). The states below identify
additional feature-specific cases. Empty/loading/error are not silently excluded
because a reference screenshot shows only the successful state.

`renderer` means `apps/desktop/renderer/src`; `integration` means
`packages/desktop-integration/src/client`; `terminal` means
`packages/desktop-terminal/src/client`; `ui-*` names the corresponding
`vendor/harness-client-ui-*` package. Exact paths are listed in the ownership
ledgers below.

| ID | Surface and user entry | Primary owners | Required feature states | Slice |
| --- | --- | --- | --- | --- |
| S01 | Ordinary launch / Client loading | renderer `main.tsx`, `StartupProgress.tsx`, `client-runtime.tsx`; `harness-browser`; native window creation | Fresh profile; saved Light/Dark/System; unchanged managed profile; local/remote; first frame through ready terminal; slow Host; quit | P1 |
| S02 | Actual install/update preparation | `StartupProgress.tsx`; Electron package progress; original manager | Output and silent installation; checking/activation/restart; redaction; elapsed feedback; failure/retry; quit/close while busy | P6 |
| S03 | Startup, dependency and renderer recovery | renderer `main.tsx`, `ClientPackageStatus.tsx`, `ConnectionControl.tsx`; original Renderer and browser kernel; Electron recovery | Missing bundle; pending optional provider; cyclic/failed activation; details/copy; transient retry; renderer crash before/during/after startup; retained Host | P1/P6 |
| S04 | Workspace frame, header, footer, Agent toggle and global views | `DesktopFrame.tsx`, `App.tsx`; ui-layout/sidebar/slots; desktop-client | Full and terminal-only profiles; original frame replacement/withdrawal; Agent hidden with pending work; global panel/back; plugin footer near screen edge | P3 |
| S05 | Workspace picker, recent projects and windows | `WorkspacesPane.tsx`, workspace navigation; ui-workspace/directory-picker; Electron local/remote windows | No recents; long paths; switching/busy; open in new window; already-open project; saved window restore; small available display area | P3/P6 |
| S06 | Tabs, splits, pane actions and layout dialogs | terminal `TerminalWorkspace.tsx`, workspace-layout; ui-dockkit; existing resize library | Add/search views; rename; save/unsaved layout; parse/recovery; drag and keyboard docking; close vs stop; hidden tabs; maximize; empty set; removed view | P3 |
| S07 | Live terminal canvas | terminal `terminal-workspace.ts`, `TerminalPane.tsx`; xterm | ANSI 16/256/true color; selection/cursor/search marks; default/custom fonts and contrast; wide glyphs/CJK/IME; inactive tabs; retained output and PTY; high output | P1/P3 |
| S08 | Terminal search, history, status and evidence actions | `TerminalSearch.tsx`, `TerminalPane.tsx`; integration terminal capture/input components | Search options/no match/next/previous; starting/ready/exited/failed; interrupted command; unknown exit status; history/directory failure; selection/screen/command capture; retry/reconnect | P3 |
| S09 | Main Agent sidebar and conversation | `App.tsx`; ui-conversation/chat/session; desktop-client agent-panel/session-list | Unconfigured model; empty/long history; stream; background session notice; collapse/resize; busy/cancelled/failed; return after reload; unavailable conversation provider | P4 |
| S10 | Composer, attachments and input menus | ui-conversation/attachment/input-trigger/commands/skill/reference/model-selection/agent-preset; integration terminal captures | Draft/queued input; edit/retry; paste/drop/file failure; image lightbox; attachment removal; terminal captures; trigger search/empty; model unavailable; preset selection; IME | P4 |
| S11 | Message, tool and trajectory presentation | ui-chat/tool/trajectory/deliverables; integration conversation-view/TerminalInputRow | Markdown/code/diff/math/table; long paths and unbroken output; reasoning/disclosure; tool pending/running/failure; nested calls; file/image result; unknown generic tool fallback; copy/branch actions | P4 |
| S12 | Approvals, questions and permission modes | ui-approval/user-questions/permission-presets/cordis; integration `SessionPermissions.tsx` | Allow/deny/cancel; plan review; multiple-choice/free-text; details and sensitive scope; background/hidden Agent; disabled/busy response; focus after completion; page reconnection | P4 |
| S13 | Plan, goal, schedule, workflow and job feedback | ui-plan/goal/schedule/workflow-run; renderer `JobsPane.tsx` | Active/completed/failed; pause/cancel controls where already supported; queued work; long progress; tool output; empty catalogs; workflow detail | P4 |
| S14 | Child conversations and child tool ownership | `SubagentPane.tsx`; ui-subagent; original conversation surface | Parent return; nested child address; active/failed/waiting; child draft, image/file/terminal; child model/permissions; parent background work; input reply | P4 |
| S15 | Conversation list, search, events and deletion | `SessionsPane.tsx`, `ConversationEvents.tsx`; ui-session/chat | Title/message/full-event modes; child matches; paging/cancel; rename; empty results; complete-event details; delete review; remote capability limitation; retained drafts | P4 |
| S16 | Modules discovery, creation and live views | `ModulesPane.tsx`; runtime modules; `rove.workspace` | Empty/filter/no match; creation templates; installed/project/temporary identity; startup waiting/approval/active/disabled/error; open multiple views; live state during tab changes | P5 |
| S17 | Module drafts, source review, versions, save and export | `DraftsPane.tsx`, `DynamicPluginsPane.tsx`, `ExportModule.tsx`; `ModulesPane.tsx` | Current/proposed Host and Client sources; digest conflict; install/run vs dismiss; save temporary plugin; version rollback; long source; validation failure; local/remote export and overwrite | P5 |
| S18 | Cordis footer panel, run cards and external package state | ui-cordis; `ClientPackageStatus.tsx`; dynamic plugin presentation | Definitions/approvals/runs; stopped/failed/waiting; error retained after activation failure; uninstall/disable; popover collision; Agent hidden; HMR withdrawal/recovery | P4/P5 |
| S19 | Files, produced files and download actions | `WorkspaceFiles.tsx`; ui-sidebar-right/sidebar-files/deliverables; integration `FileDownloads.tsx` | Trees/empty/error/refresh; nested tabs; large names; output/download progress/cancel/retry; remote save/open local copy; right panel sizing | P5 |
| S20 | Document previews | ui-sidebar-documentpreview; original resources | Text/code/Markdown/HTML/image/PDF; dark viewer with light document; line selection; paging/large file; changed/deleted file; blocked resource; preview error; opaque iframe boundaries | P5 |
| S21 | General and Terminal settings | ui-settings/settings-general/theme; terminal `TerminalPreferences.tsx`; integration plugin-settings | Light/Dark/System/font; OS changes; user overrides; font/cursor/scrollback/contrast/screen reader/output/directory settings; validation/reset; reload/restart | P1/P5 |
| S22 | Provider/model settings and saved-profile migration | ui-settings-models/model-selection/agent-preset; `ModelSettings.tsx`; native model services | Catalog and custom provider; endpoint/protocol/model/reasoning; env credential vs encrypted key; missing key/model; connection test; saved profile conflict/migration; local vs remote ownership | P5 |
| S23 | Plugin settings and startup preferences | ui-settings-plugins/settings-plugin-inventory; integration module-startup/plugin-settings | Nested schema fields; long descriptions; unavailable package/provider; enable/disable; per-module startup and review; validation/save errors; slot removal/reappearance | P5 |
| S24 | Diagnostics | integration `Diagnostics.tsx`; header indicator | Empty/filter/severity/copy/clear; read failure/retry; truncated entries; long output; warnings retained after recovery; busy state | P5 |
| S25 | Separate Desktop Plugins / Core configuration window | `harness-desktop/renderer/plugin-manager.*`; Electron main/preload-plugins; original manager | Local/SSH target; offline recovery; package install/update/remove/archive replacement; progress/redaction; core YAML edit/conflict/discard/apply; independently reopened window; target lost | P6 |
| S26 | Remote connection, authentication and lifecycle | `ConnectionControl.tsx`; Electron remote workspace/SSH services | HTTP sign-in; SSH destination/forward; password/host-key prompt; saved credentials; provision/transfer/cancel; connect/disconnect/reconnect; pending cleanup; stop Host confirmation | P6 |
| S27 | Application data review/migration | `ApplicationDataPane.tsx`; Electron application-data services | Scan/no data/conflict; review/import/restart; busy guard; selection changed while dialog open; persistent decision; failure/retry; cancel | P6 |
| S28 | Native integration, updates and branding | Electron main, remote-workspace-windows, desktop-updates; original update-prompt; `apps/desktop/build/icon.*` | App/Edit/View menus; focused window target; open/save dialogs; update available/unsupported/error; quit/reload recovery; multiple display scale; platform icon/title bar | P6/P8 |
| S29 | Shared controls, overlays and infrastructure | `WorkbenchControls.tsx`, native CSS/HTML; ui-primitives/layout/renderer/theme/settings/slots | Buttons/fields/checkbox/radio/switch/select/combobox; menu/submenu/tooltip; modal/disclosure; list/table/code; scrollbars/backdrops; portals; forced colors; icon-only hit areas | P2 |
| S30 | User-created and independently installed views | module-authoring guidance; original Client runner/style/theme/Slot APIs; plugin-tools template | Terminal-adjacent note, file/data view, dev tool and dashboard; optional custom theme; mixed fonts; CSS isolation by scoping; multiple instances; dispose/HMR/re-enable; missing Slot/service fallback | P7 |

## Coverage boundaries

| Boundary | Required treatment |
| --- | --- |
| Arbitrary third-party modules | Theme-aware defaults, stable tokens and control guidance; test representative contributions and original overrides. Do not override authored content globally or promise all arbitrary CSS will conform. |
| HTML/PDF/image previews and shell output | Theme the viewer and its controls. Preserve document colors/content, sandboxing and ANSI/true-color semantics. No CSS injection into opaque HTML previews. |
| OS file dialogs, title bars and native menus | Keep native APIs, labels, keyboard conventions and window ownership. Apply supported native appearance; record platform limitations. |
| External sign-in/browser pages | Verify open/cancel/return and local/remote ownership. Their page design is outside Rove's control. |
| CLI/ACP and headless Host | Preserve behavior; their standalone text interfaces are outside this desktop redesign. Desktop connection/configuration affordances remain covered. |
| Original fallback frames and optional features | Treat withdrawal/replacement as a real state. Presence in vendor does not mean always mounted; verify through the relevant composition or mark the inactive route explicitly. |

## Source ownership ledgers

The following ledgers are exhaustive for the recorded static discovery, with
supporting non-TSX owners listed separately. They assign responsibility, not an
instruction to edit every file. An unchanged file still needs a disposition if
shared styling affects it. Lists must be refreshed when the source inventory
changes.

<!-- BEGIN SOURCE_LEDGERS -->

### Rove-owned presentation sources (37 files)

| Source | Surface IDs |
| --- | --- |
| [apps/desktop/renderer/index.html](../apps/desktop/renderer/index.html) | S01, S29 |
| [apps/desktop/renderer/src/App.tsx](../apps/desktop/renderer/src/App.tsx) | S04, S09, S12 |
| [apps/desktop/renderer/src/Brand.tsx](../apps/desktop/renderer/src/Brand.tsx) | S01, S04, S29 |
| [apps/desktop/renderer/src/ApplicationDataPane.tsx](../apps/desktop/renderer/src/ApplicationDataPane.tsx) | S27 |
| [apps/desktop/renderer/src/ClientPackageStatus.tsx](../apps/desktop/renderer/src/ClientPackageStatus.tsx) | S03, S18 |
| [apps/desktop/renderer/src/ConnectionControl.tsx](../apps/desktop/renderer/src/ConnectionControl.tsx) | S03, S26 |
| [apps/desktop/renderer/src/ConversationEvents.tsx](../apps/desktop/renderer/src/ConversationEvents.tsx) | S15 |
| [apps/desktop/renderer/src/DesktopFrame.tsx](../apps/desktop/renderer/src/DesktopFrame.tsx) | S04, S05 |
| [apps/desktop/renderer/src/DraftsPane.tsx](../apps/desktop/renderer/src/DraftsPane.tsx) | S17 |
| [apps/desktop/renderer/src/DynamicPluginsPane.tsx](../apps/desktop/renderer/src/DynamicPluginsPane.tsx) | S17, S18 |
| [apps/desktop/renderer/src/ExportModule.tsx](../apps/desktop/renderer/src/ExportModule.tsx) | S17, S19 |
| [apps/desktop/renderer/src/JobsPane.tsx](../apps/desktop/renderer/src/JobsPane.tsx) | S13 |
| [apps/desktop/renderer/src/ModelSettings.tsx](../apps/desktop/renderer/src/ModelSettings.tsx) | S22 |
| [apps/desktop/renderer/src/ModulesPane.tsx](../apps/desktop/renderer/src/ModulesPane.tsx) | S16, S17 |
| [apps/desktop/renderer/src/SessionsPane.tsx](../apps/desktop/renderer/src/SessionsPane.tsx) | S15 |
| [apps/desktop/renderer/src/StartupProgress.tsx](../apps/desktop/renderer/src/StartupProgress.tsx) | S01, S02, S03 |
| [apps/desktop/renderer/src/SubagentPane.tsx](../apps/desktop/renderer/src/SubagentPane.tsx) | S14 |
| [apps/desktop/renderer/src/WorkbenchControls.tsx](../apps/desktop/renderer/src/WorkbenchControls.tsx) | S29 |
| [apps/desktop/renderer/src/WorkspaceFiles.tsx](../apps/desktop/renderer/src/WorkspaceFiles.tsx) | S19 |
| [apps/desktop/renderer/src/WorkspacesPane.tsx](../apps/desktop/renderer/src/WorkspacesPane.tsx) | S05 |
| [apps/desktop/renderer/src/client-runtime.tsx](../apps/desktop/renderer/src/client-runtime.tsx) | S01, S03 |
| [apps/desktop/renderer/src/main.tsx](../apps/desktop/renderer/src/main.tsx) | S01, S03 |
| [apps/desktop/renderer/src/styles.css](../apps/desktop/renderer/src/styles.css) | S29 |
| [apps/desktop/renderer/src/workbench.css](../apps/desktop/renderer/src/workbench.css) | S04, S29 |
| [packages/desktop-integration/src/client/Diagnostics.tsx](../packages/desktop-integration/src/client/Diagnostics.tsx) | S24 |
| [packages/desktop-integration/src/client/FileDownloads.tsx](../packages/desktop-integration/src/client/FileDownloads.tsx) | S19 |
| [packages/desktop-integration/src/client/SessionPermissions.tsx](../packages/desktop-integration/src/client/SessionPermissions.tsx) | S12 |
| [packages/desktop-integration/src/client/TerminalContextCard.tsx](../packages/desktop-integration/src/client/TerminalContextCard.tsx) | S08, S11 |
| [packages/desktop-integration/src/client/TerminalInputRow.tsx](../packages/desktop-integration/src/client/TerminalInputRow.tsx) | S08, S11 |
| [packages/desktop-integration/src/client/conversation-view.tsx](../packages/desktop-integration/src/client/conversation-view.tsx) | S11 |
| [packages/desktop-integration/src/client/terminal-captures.tsx](../packages/desktop-integration/src/client/terminal-captures.tsx) | S08, S10 |
| [packages/desktop-terminal/src/client/TerminalPane.tsx](../packages/desktop-terminal/src/client/TerminalPane.tsx) | S07, S08 |
| [packages/desktop-terminal/src/client/TerminalPreferences.tsx](../packages/desktop-terminal/src/client/TerminalPreferences.tsx) | S21 |
| [packages/desktop-terminal/src/client/TerminalSearch.tsx](../packages/desktop-terminal/src/client/TerminalSearch.tsx) | S08 |
| [packages/desktop-terminal/src/client/TerminalWorkspace.tsx](../packages/desktop-terminal/src/client/TerminalWorkspace.tsx) | S06 |
| [packages/plugin-tools/template/packages/example/counter/src/client/counter.module.css](../packages/plugin-tools/template/packages/example/counter/src/client/counter.module.css) | S30 |
| [packages/plugin-tools/template/packages/example/counter/src/client/counter.tsx](../packages/plugin-tools/template/packages/example/counter/src/client/counter.tsx) | S30 |

### Original Harness UI packages (39 directories)

These packages retain their original ownership. Packages without TSX/CSS in this
inventory still provide settings, references or Slot infrastructure. Feature
availability follows the actual composition; this is not an always-visible menu list.

| Source package | Surface IDs | TSX/CSS sources |
| --- | --- | ---: |
| [vendor/harness-client-ui-agent-preset](../vendor/harness-client-ui-agent-preset) | S10, S22 | 6 |
| [vendor/harness-client-ui-approval](../vendor/harness-client-ui-approval) | S12 | 2 |
| [vendor/harness-client-ui-attachment](../vendor/harness-client-ui-attachment) | S10, S11 | 13 |
| [vendor/harness-client-ui-chat](../vendor/harness-client-ui-chat) | S09, S11, S15 | 37 |
| [vendor/harness-client-ui-commands](../vendor/harness-client-ui-commands) | S10 | 2 |
| [vendor/harness-client-ui-conversation](../vendor/harness-client-ui-conversation) | S09, S10 | 24 |
| [vendor/harness-client-ui-cordis](../vendor/harness-client-ui-cordis) | S12, S18 | 7 |
| [vendor/harness-client-ui-deliverables](../vendor/harness-client-ui-deliverables) | S11, S19 | 7 |
| [vendor/harness-client-ui-directory-picker-browse](../vendor/harness-client-ui-directory-picker-browse) | S05, S19 | 2 |
| [packages/dockkit](../packages/dockkit) | S06, S19 | 7 (Rove-owned fork; upstream provenance at [vendor/harness-client-ui-dockkit](../vendor/harness-client-ui-dockkit)) |
| [vendor/harness-client-ui-goal](../vendor/harness-client-ui-goal) | S13 | 4 |
| [vendor/harness-client-ui-input-trigger](../vendor/harness-client-ui-input-trigger) | S10 | 2 |
| [vendor/harness-client-ui-layout](../vendor/harness-client-ui-layout) | S04, S29 | 3 |
| [vendor/harness-client-ui-model-selection](../vendor/harness-client-ui-model-selection) | S10, S22 | 2 |
| [vendor/harness-client-ui-permission-presets](../vendor/harness-client-ui-permission-presets) | S12 | 2 |
| [vendor/harness-client-ui-plan](../vendor/harness-client-ui-plan) | S13 | 2 |
| [vendor/harness-client-ui-primitives](../vendor/harness-client-ui-primitives) | S29 | 61 |
| [vendor/harness-client-ui-reference](../vendor/harness-client-ui-reference) | S10 | 0 |
| [vendor/harness-client-ui-renderer](../vendor/harness-client-ui-renderer) | S03, S29 | 3 |
| [vendor/harness-client-ui-schedule](../vendor/harness-client-ui-schedule) | S13 | 2 |
| [vendor/harness-client-ui-session](../vendor/harness-client-ui-session) | S09, S15 | 1 |
| [vendor/harness-client-ui-settings](../vendor/harness-client-ui-settings) | S21, S23, S29 | 0 |
| [vendor/harness-client-ui-settings-general](../vendor/harness-client-ui-settings-general) | S21 | 8 |
| [vendor/harness-client-ui-settings-models](../vendor/harness-client-ui-settings-models) | S22 | 13 |
| [vendor/harness-client-ui-settings-plugin-inventory](../vendor/harness-client-ui-settings-plugin-inventory) | S23 | 2 |
| [vendor/harness-client-ui-settings-plugins](../vendor/harness-client-ui-settings-plugins) | S23 | 12 |
| [vendor/harness-client-ui-sidebar](../vendor/harness-client-ui-sidebar) | S04, S19 | 2 |
| [vendor/harness-client-ui-sidebar-documentpreview](../vendor/harness-client-ui-sidebar-documentpreview) | S20 | 17 |
| [vendor/harness-client-ui-sidebar-files](../vendor/harness-client-ui-sidebar-files) | S19 | 3 |
| [vendor/harness-client-ui-sidebar-right](../vendor/harness-client-ui-sidebar-right) | S19 | 8 |
| [vendor/harness-client-ui-skill](../vendor/harness-client-ui-skill) | S10 | 2 |
| [vendor/harness-client-ui-slots](../vendor/harness-client-ui-slots) | S29, S30 | 0 |
| [vendor/harness-client-ui-subagent](../vendor/harness-client-ui-subagent) | S14 | 4 |
| [vendor/harness-client-ui-theme](../vendor/harness-client-ui-theme) | S01, S21, S29 | 10 |
| [vendor/harness-client-ui-tool](../vendor/harness-client-ui-tool) | S11 | 17 |
| [vendor/harness-client-ui-trajectory](../vendor/harness-client-ui-trajectory) | S11 | 16 |
| [vendor/harness-client-ui-user-questions](../vendor/harness-client-ui-user-questions) | S12 | 4 |
| [vendor/harness-client-ui-workflow-run](../vendor/harness-client-ui-workflow-run) | S13 | 2 |
| [vendor/harness-client-ui-workspace](../vendor/harness-client-ui-workspace) | S05 | 6 |

<!-- END SOURCE_LEDGERS -->

## Supporting owners outside TSX/CSS/HTML discovery

- Open R identity: `docs/brand/rove-open-r.svg`, `rove-wordmark.svg`,
  `scripts/import-harness-brand.mjs`, `scripts/generate-brand.mjs`, generated
  `brand-artwork.ts`, and `apps/desktop/electron/brand.ts` own shared artwork
  generation and native icon paths (S01/S04/S28/S29).

- Added during implementation: `scripts/import-harness-ui-foundation.css` and
  `vendor/harness-desktop/renderer/rove-foundation.css` are the shared input and
  derived asset (S01–S30 semantic foundation, S25/S29 delivery).
- Added during implementation: `apps/desktop/electron/appearance.ts` and
  `vendor/harness-desktop/renderer/rove-appearance.js` project the original
  appearance into native/secondary documents (S01/S21/S25/S26/S28).
- Added during implementation: `scripts/import-harness-appearance.mjs` and
  `import-harness-settings-watch.mjs` record the original presentation/default
  adaptations and atomic-write observation correction (S01/S09/S21/S25/S29).
  No new page, window or Slot contract was added; `verify:slots` still reports 71.
- Added in the content pass: `scripts/import-harness-dialog-focus.ts` and
  `scripts/import-harness-dialogs.mjs` adapt original Modal/Settings focus and
  Menu ownership (S12/S21/S22/S29). The appearance adapter also covers rich code
  and preset styles (S10/S11/S22); no original component API was added.
- `apps/desktop/src/client/index.ts`: frame and child-Slot declarations; fallback
  frame, Files entry and conversation-dependent composition (S04/S19/S29).
- `packages/desktop-client/src/client/index.ts`, `agent-panel.ts`, `session-list.ts`:
  retained services, preference/state ownership and navigation (S04/S09/S15).
- `packages/desktop-terminal/src/client/terminal-workspace.ts`,
  `workspace-layout.ts`, `index.ts`: xterm lifetime, layout/Slot integration,
  renderer-independent PTY and preference ownership (S06–S08/S21).
- `packages/desktop-integration/src/client/index.ts`, `module-startup.ts`,
  `plugin-settings.ts`, `browser-drafts.ts`: feature contributions and draft
  lifetime (S10/S21–S24/S30).
- `apps/desktop/electron/main.ts`, `model-profiles.ts`, `window-state.ts`,
  `remote-workspace-windows.ts`, `preload.cts`, `preload-plugins.cts`,
  `package-progress.ts`, `startup-paint.ts`, `desktop-updates.ts`: native startup,
  settings projection, secondary documents, trust boundaries and updates.
- `vendor/harness-browser/{boot.ts,boot-page.ts,boot-page.module.css,base.css,theme-presenter.ts}`:
  original browser boot and theme handoff; retain original kernel ownership.
- `vendor/harness-client-ui-theme/src/{index.ts,theme-settings.ts,boot-theme.ts}`
  and `src/client/{index.ts,settings-store.ts}`: schema default, bootstrap,
  Appearance row, registration, override and disposal (S01/S21/S29).
- `vendor/harness-desktop/renderer/plugin-manager.{html,css,js}` and
  `vendor/harness-desktop/src/{project-manager.ts,update-prompt.ts}`: separate
  management document and original transaction/native update behavior (S25/S28).
- `packages/runtime/src/module-authoring.ts`, `module-manifest.ts`, `modules.ts`
  and `packages/plugin-tools/template`: author-facing patterns and built-in
  module-template behavior (S16/S17/S30).
- `examples/plugin-packages/focus-timer/client.js`, its `format-duration`
  dependency, and `examples/modules/workspace-clock/index.js`: first-party
  examples implemented with plain JavaScript/Host-published cards rather than
  TSX. Review their rendered controls, numerical typography and inherited theme
  alongside the SDK counter (S16/S30).
- `tests/fixtures/legacy-sdk/packages/example/counter/src/client`: historical
  author input, not a current template to restyle. Preserve its bytes and use it
  to check compatibility with the updated application (S30).
- `scripts/import-harness.mjs`, `import-harness-browser-boot.mjs`,
  `import-harness-desktop.mjs`, existing presentation adapters,
  `harness-client-catalog.mjs`, `build-desktop-ui.mjs`: reproducible provenance,
  generated Slot contracts and consumed bundles. Extend the existing import
  mechanism rather than making unrecorded edits to emitted files.

## Slot reconciliation

The existing generator currently reports 71 contracts. The complete snapshot,
including declared-by source and occupants, is retained in
`.artifacts/ui-overhaul-research/slot-inventory.json`. Reconcile those declarations
against the source ownership ledgers and S01–S30 in P0 and again in P8.

Cover root/session scopes, list/keyed/single contributions, nested slot lifetimes,
empty slots, replacement, HMR and disposal. In particular, custom `rove.workspace`
views, header/status/settings additions and the original conversation and
approval seats must remain usable after visual changes. A CSS pass is not
permission to flatten the Slot tree or recreate components to force restyling.

## Maintenance rule

For any new presentation file, BrowserWindow, Settings/preview type or Slot:
assign an existing surface ID or add a new row before treating the UI overhaul
as complete. Track the actual trigger, runtime owner, applicable state list,
test/fixture and evidence path. Resolve unknown reachability explicitly; do not
silently discard a source file as legacy because it is absent from the first
window screenshot.
