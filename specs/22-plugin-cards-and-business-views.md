# Plugin cards and business views

## User workflow

The conversation renders Harness's original `cordis_define`, `cordis_run`, `cordis_stop`, and `cordis_undefine` cards. Definition cards expose the recorded Host and Client source. Run cards identify the package and run, show its current status, and mount a plugin's interactive view in the latest eligible result. Earlier run cards remain readable without mounting duplicate interfaces.

A Client plugin registers `{ name: 'tool.view.cordis', key: 'self' }` to place an interface in its own run result. The original runner resolves `self` to the exact plugin and package. Buttons can call the same plugin's Host handlers. A plugin can also register `tool.call.toolview`, keyed by its exact tool name, to present that tool's results. Stopping the presenter restores Rove's generic result display; it does not erase the recorded result.

Model `cordis_run` requests create a fresh run, even for the same package. Selecting another conversation unmounts its session views but retains the Host run; returning mounts them with the owning session ID. Component-local state can reset on selection. After a page reload, explicitly loading an already active package reattaches the Client without restarting its Host handlers. A new application process restores historical cards but does not restore temporary definitions or execute their source.

Tool views receive the original running or settled `ToolCallBlock`, tool identity, workspace directory, and file-opening callback. Opening a relative path resolves it against the workspace and asks the operating system to open it. The original Chat dialog reports failures and offers Retry. Image/file input and editor line navigation are not implemented.

## Original Harness integration

`plugin-ui.ts` registers the original `CordisDefineRow`, `CordisRunRow`, `CordisActionRow`, dictionaries, inventory hooks, and per-session `CordisRunCardRegistry`. The `cordis_run` contribution owns the keyed, session-scoped `tool.view.cordis` child slot, following the upstream registration. The original Tool plugin now owns its parent `tool.call.toolview` slot, and Rove supplies Harness's original `renderSessionArea` adapter.

The original SessionController and Conversation/Chat assembly now provide canonical node sources, tool blocks and frozen result metadata directly. The former `tool-history.ts` and Rove tool timeline have been removed; see [Workflows and Conversation](40-workflows-and-conversation.md).

The importer exposes the original emitted ESM components and copies their CSS alongside them. The Cordis UI, input trigger, session-controller, conversation, chat, and session UI packages share the `./ui/*` export convention. Original source and artifacts remain hash-verified. Rove's stylesheet allows the definition title and name to shrink inside the narrow terminal sidebar; upstream component logic and styles remain unchanged.

The main process owns native file opening and checks the calling renderer. The preload exposes only the application operation. The model's prompt describes live slot discovery, owner fields, current file and attachment limits, and the difference between a fresh model run and a Client reattachment.

## Verification

`tests/plugin-cards-desktop.spec.ts` drives the actual AgentLoop through a local model fixture in real Electron. It checks live slot inspection, original cards, approval, interactive Host calls, custom tool presentation, native file-open requests and visible errors, rerun supersession, conversation switching, page reattachment, package updates, render-failure feedback and Agent repair, stop/remove cleanup, and generic result fallback.

The test deletes the display log before restarting and verifies that the original cards and source tabs recover from canonical history without new model requests or live plugin interfaces. `.artifacts/rove-plugin-business-card.png` records the rendered result. Native file opening is mocked in the test; no external editor is launched.

Repository typechecking, production builds, 78 runtime tests, four desktop configuration tests, generated API verification, and 2,533 pinned source/artifact hashes passed. After correcting terminal dialog focus restoration and the narrow definition-card layout, desktop typechecking/build, the four affected card/terminal scenarios, and the complete 18-scenario Electron regression passed on Linux. The updated screenshot was visually reviewed. Tests use local model fixtures; live-model quality and other release platforms remain unqualified.

## Remaining plugin integration

The original global Cordis panel is now integrated; see [Global plugin panel](23-global-plugin-panel.md). It owns approvals and runtime controls while Rove retains source saving and project installation. The original static plugin inventory and plugin settings tabs are now integrated; see [Plugin settings and static inventory](24-plugin-settings-and-inventory.md). Original Client package delivery is integrated in [Client package delivery](25-client-package-delivery.md). Profile/bundle installation, registry dependency acquisition, and journaled upgrades remain separate work. Plugin views cannot yet be freely docked or have their layout restored.

Original completion and cards remain integrated. [Skills and extensible input](34-skills-and-composer.md) adds third-party input sources. [Workflows and Conversation](40-workflows-and-conversation.md) replaces the custom retained-event projection with original Conversation/Chat node sources, Tool dispatch, paging and Trajectory. Image/file input and broader large-history performance qualification remain incomplete. These are application integration and product gaps, not missing replacements for Harness's cooperative runtime.
