# Application module library and independent workspace

Date: 2026-12-09. Status: source implementation of the structural and lifecycle
stages of [the accepted design](189-module-product-experience.md). This is not a
new packaged-release qualification or a claim of universal module portability.

## Product behavior

- Workspace and Modules are destinations in the existing header. Modules fills
  the central area with a searchable list and details. It is never a workspace
  tab. Narrow work areas use list/detail navigation.
- Switching destinations hides the resident workspace. Shells, interactive
  views, background work and pane arrangement remain alive. Returning restores
  pane focus. Hidden-workspace shortcuts do not create terminal sessions.
- Terminal is a built-in capability, enabled and opened by default. Open focuses
  an existing instance or creates one. Configure renders the original Terminal
  settings editor, which remains available while Terminal is disabled.
- Disable reviews the affected sessions and ends them, including pending
  allocations. The choice persists for the workspace and desktop profile.
  Windows of that profile share the choice; other profiles and projects retain
  their sessions. The native creation route also enforces the preference.
- Disabling removes only Terminal's tabs from the live arrangement. Other module
  views remain usable. An empty workspace offers Add module. Re-enabling permits
  fresh shells; it does not resurrect commands.
- Create prepares a message in the original Agent composer; templates remain a
  secondary entry. Customize appends a request without replacing an existing
  draft. Live plugins use their exact reference and owning conversation. Neither
  action automatically submits a model request. Read-only child authors must save
  to the project before customization; application-level requests open the
  ordinary workspace conversation.
- Project modules retain enable/disable, reviewed source, startup, reload and
  export. Temporary plugins retain version inspection and exact-source saving,
  with direct enable/disable through the original runners. Installation moves
  selection to the saved module.
- Draft grouping uses persisted plugin and session origin. Temporary capabilities
  are filtered by their original Agent's workspace. The original global Cordis
  panel remains available for cross-conversation approvals and advanced controls.

## Ownership

The ordinary `@rove/desktop` Client contribution declares
`rove.workspace.layout`. Its layout entry declares `rove.workspace` for module
views and `rove.workspace.terminal` for Terminal instances. The existing layout
library and version-1 saved format remain in use.

Extensions replacing the former `rove.terminal.workspace` should use
`rove.workspace.layout` for a complete layout replacement, or
`rove.workspace.terminal` for individual terminal rendering. Ordinary view
contributions to `rove.workspace` keep their existing contract.

`roveDesktop.workspaceMemory` retains pane memory independently of Terminal.
`@rove/desktop-terminal` retains xterm surfaces and sessions, and contributes the
instance renderer and `rove.module.terminal.settings`. Withdrawing Terminal
through the original Loader leaves the generic layout and other modules' outlets
available. A full package withdrawal still closes its retained shells across
projects; the library's project switch does not unload that shared provider.

The original Settings provider stores choices in `rove-terminal-workspaces`.
Revision-fenced writes and scoped watches handle updates and provider replacement.
Native owners enforce the preference, review affected sessions and serialize
cleanup. Agent shell/subprocess services remain independent.

The old bottom `ModulesPane` was removed. `ModulesLibrary` owns presentation;
`ModuleDetails`, `DynamicPluginsPane` and `DraftsPane` use the existing source,
approval and package owners. No new runtime, sandbox, registry, layout engine,
navigation service or approval state machine was introduced.

## Verification

The 12 focused source-desktop scenarios passed across the targeted runs. The
17 Host/runtime tests and three catalog tests passed, as did the build, desktop
typecheck and Harness/API/Slot/shell verification gates.

Focused checks cover real shell PID/environment retention, no visible instance
tabs in Modules, Open without duplicate views, Terminal settings, persisted
disablement, process termination, pending-start cancellation and fresh enablement.
They cover independent projects, multiple windows in one profile and another
desktop profile; interactive view retention through navigation and Terminal
provider withdrawal; management without the Agent UI provider; empty recovery,
narrow navigation and focus; source review/install, module enable/disable and
installed package removal/re-registration. Existing docking, resize, page
replacement, cleanup, layout conflicts and light/dark checks remain relevant.

```sh
pnpm desktop:build
pnpm --filter @rove/desktop typecheck
pnpm verify:harness
pnpm verify:api
pnpm verify:slots
pnpm verify:shell
pnpm test:slots
node --import tsx/esm --test apps/desktop/test/workspace-modules.test.ts \
  apps/desktop/test/workspace-layouts.test.ts apps/desktop/test/terminal-reconnection.test.ts \
  apps/desktop/test/client-pages.test.ts packages/runtime/test/dynamic-plugins.test.ts \
  packages/runtime/test/slot-discovery.test.ts
pnpm exec playwright test --config tests/desktop.config.ts \
  tests/module-library-desktop.spec.ts tests/module-manager-desktop.spec.ts \
  tests/module-export-desktop.spec.ts tests/workbench-desktop.spec.ts \
  tests/terminals-desktop.spec.ts tests/workspace-layout-desktop.spec.ts
```

Actual application captures are in `.artifacts/module-library/`. These are
implementation evidence, separate from the earlier HTML prototype. Tests use
deterministic HTTP fixtures where needed; the library lifecycle scenario sends
zero model requests. No local inference, new live-model evaluation or frozen
release modification is involved.

## Remaining design stages

[Module navigation](191-module-navigation.md) subsequently implements direct
Client Open and Configure through original ownership, plus an entry to the
native package manager. Its limits distinguish dynamic modules from static
packages and full Settings sections from nested rows.

- This is a project library, not a personal/global marketplace. The original
  Desktop Plugins window owns installation/removal through the library's Install
  packages entry. Export/import is not a new single-step distribution experience.
- Configuration portability, prerequisites/data-source binding, generic
  multiple-instance creation and broad assistive-technology qualification remain
  subsequent work. This change establishes their independent workspace and
  first-class management surface.
