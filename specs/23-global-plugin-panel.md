# Global plugin panel

## User workflow

**Cordis Plugin** in the workspace footer opens Harness's original global panel. It appears when definitions exist, shows the running count, and opens when a new approval request arrives. The current conversation's plugins appear under **This session**; other conversations remain accessible under **Other sessions**. Pending approvals are ordered first within their group.

The panel owns version selection, **Run**, **Stop**, **Remove**, **Allow this version only**, **Allow future versions of this plugin**, and **Decline**. It retains the original retry and rollback controls, independent Host/page status, and load/render failure display. A page reload can leave a Host active with its Client unloaded; the original reload action attaches to that Host run. User actions use the defining conversation even when another conversation is selected.

The project area retains source inspection, exact-version saving, drafts, installation, project Enable/Disable, and links to the owning conversation. Its duplicate temporary-plugin approval/run/stop/remove controls have been removed. The source-version selector chooses what to inspect or save; the panel's version selector chooses what to run.

Stopping a saved module through the panel persists its disabled state in the global catalog. Running it through the panel clears that disabled state after successful activation. Removing a definition stops its associated module and leaves it disabled while retaining its files. Unchanged built-in templates restore after restarting only when enabled; custom-source modules retain their existing explicit-activation rules.

## Upstream integration

`plugin-ui.ts` mounts the original `CordisPanel` under `sidebar.footer.action`, using the same shared inventory, active-run, load-error, loaded-package, and render-failure sources as the upstream entry point. Inventory reconciliation has one owner; the project view no longer independently reconciles stale application snapshots into approval state. The application refreshes its project/source views when the shared inventory changes.

Approve, decline, and user-run calls use the original Client runner. Stop/remove use Rove's existing project-aware application operations, which call the original Host runner and update saved-module enablement. Successful user-run calls also persist project enablement. No second runner, approval state machine, or permission mechanism is introduced.

The application declares the original footer slot at its root and renders it at the bottom left of the terminal workspace. The original fixed popup fits beside the terminal even at the minimum supported window size. The English definition-card hint names this location; the rest of the panel's dictionaries, components, and CSS are unchanged.

## Real session data

The panel receives the standard `useSessions` hook from an app-owned, fully typed `SessionListState` store. Its rows come from Harness's original `ApiSessionList`, including canonical blank state, activity timestamps, titles and projection values. Live rows and background job snapshots come from each retained Agent. The original workspace-path helper supplies untitled display names.

The original SQLite session-query provider supports the list service. It uses the current workspace's persistence provider and opens its search database on first search; this milestone does not expose a search UI. The importer adds the existing session-controller list artifact as `./list`, without modifying its implementation.

Cold listing does not activate saved Agents. The Client merges cold summaries with current live rows so an asynchronous read cannot replace newer live state or selection. While the first complete list is pending, known live rows and the selected conversation remain available. A list failure leaves terminals and plugin controls usable and offers **Retry conversation list**. Subagent navigation is not composed, so its catalogs and current address are empty. The app does not supply a partial substitute for Harness's `ISessions` service or claim to mount the full SessionController.

## Evidence and remaining work

Existing real Electron workflows now use the original panel for Client approvals, future-version authorization, decline, version switching, reload, stop and removal. They retain their assertions for Agent feedback/repair, styles and slot cleanup, canonical replay, saving, and cross-conversation state.

`tests/plugin-panel-desktop.spec.ts` verifies grouping, running count, popup bounds at a 1000-by-680 window, cross-conversation project control, persisted stop/run/remove behavior, retained project files, independent remaining modules, and history-read failure/retry without losing the terminal or panel. `.artifacts/rove-global-plugin-panel.png` records the visually reviewed panel. The runtime session regression checks blank and active summaries, durable titles and timestamps, and cold listing without Agent activation.

Milestone validation passed: `pnpm typecheck`, `pnpm build`, `pnpm test` with 79 runtime tests and four desktop configuration tests, the generated API gate, all 2,543 pinned source/artifact hashes, and all 19 real Electron scenarios on Linux. Desktop model scenarios use local fixtures; live-model quality and macOS/Windows release qualification remain pending.

Static plugin inventory and configuration cards are now integrated in [Plugin settings and static inventory](24-plugin-settings-and-inventory.md). Original Client package delivery and explicit local entry lists are integrated in [Client package delivery](25-client-package-delivery.md). Profile/bundle installation, registry dependency acquisition and dockable plugin layouts are integrated in their corresponding specifications. Original Conversation assembly is integrated in [Workflows and Conversation](40-workflows-and-conversation.md). Broader distribution remains in the completion plan. The dynamic global panel is now integrated; this does not establish full product completion.
