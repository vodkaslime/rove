# Modules as a product surface

Date: 2026-12-09. Status: accepted design; the ownership and library implementation is tracked in
[implementation](190-module-library-implementation.md). The audit below describes the pre-refactor application. Builds on [the opportunity research](188-agentic-terminal-opportunity-research.md).

## Assessment

Rove has a substantial module execution and delivery foundation. It supports
temporary Host/Client capabilities, exact-source project saving, reviewed
activation, restart reuse, disabling, export and installation. These mechanisms
are enough to build and retain useful individual tools. They do not establish
that arbitrary customer requests are supported, or that the complete user
experience is understandable and convenient.

The current Modules surface presents implementation objects in several places.
It does not consistently present one recognizable user tool from creation to
configuration, saving, opening and sharing. A larger bottom panel alone would
not fix that problem.

Make **Modules an application-level library**, separate from the workspace's
module-instance tabs. Terminal is an ordinary, default-enabled built-in module,
not the owner of other modules' workspace. Retain the original Harness registries, execution,
approvals, ownership, package transactions and settings. This is a product and
presentation change, with specific metadata/navigation gaps to close, not a
proposal for another plugin runtime.

## What DSH actually says and implements

The reviewed local DeepSeek Harness checkout is revision
`b2e3b2a0125854567a4a5fcba75782e42fe84901`, also named by Rove's imported foundation.
The findings below come from source, package references and authoring guidance;
no new DSH application launch or real-model experiment was performed.

### Philosophy

The [architecture](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/docs/architecture.md)
states that every part of the product is a plugin, including the model adapter,
tool registry, session log and Agent loop. It explicitly says there is no
privileged core to patch. Services, typed events and reversible registrations
allow capabilities to be composed and replaced from configuration.

This makes the application itself programmable. Modules can change the Agent's
capabilities and the surrounding application, not merely place output in a card.
The [Cordis authoring preset](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/packages/preset/agent-presets/presets/cordis/agent.cordis.yml)
exists so a user can ask an Agent to author another Agent. It distinguishes shared
Host composition from per-session presets and directs authors to edit user-owned
copies rather than shipped presets.

The [dynamic tools](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/packages/extensions/tool-cordis/README.md)
follow **inspect → define → run → inspect failures → update the same plugin**.
Definitions and executions are separate; package versions are immutable. An
Agent can create a tool, service, event listener, Client interface, or a combined
Host/Client capability. Existing contracts should be inspected before authoring.

The [authoring guide](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/packages/preset/agent-presets/presets/cordis/skills/cordis-plugin-development/SKILL.md)
routes a capability to the owner closest to its data. It advises against replacing
an entire UI region when a small entry is sufficient. It explicitly treats
dynamic plugins as temporary and process-local, including transient interaction
state. This is evidence about DSH's dynamic authoring workflow, not a prohibition
on Rove's existing saved-module product behavior.

Persistent extension has a separate route: ordinary packages, bundles, profile
composition and user-authored Agent presets. The [publishing guide](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/docs/user/develop/basic/publish.md)
describes package installation and ordered configuration layers. DSH's dynamic
Cordis panel does not itself provide Rove's exact-source Save to project workflow.

### Presentation and management

DSH has several surfaces with distinct responsibilities:

| Surface | What the reviewed implementation does |
| --- | --- |
| Dynamic Cordis panel | A sidebar-footer entry opens a fixed popup, 420 px wide and at most 60 vh high. It groups the current session before others and exposes approvals, versions, run, stop, remove and failures. It opens when a new approval arrives. |
| Conversation cards | Define cards record name, purpose and source. Run cards show execution outcomes and can host the plugin's interactive business view. The cards retain their recorded meaning during replay. |
| Application slots | Client plugins put their useful interface at the appropriate declared location: workspace, settings, sidebar, tool result or another available slot. The management popup is not the only place a plugin can appear. |
| Composer references | `@pluginId` selects the current session's plugin and supplies precise context for further work on it. |
| Settings → Plugins | Configuration cards edit supported Host settings namespaces. A separate read-only inventory exposes Loader/preset composition facts. |
| Desktop Plugins window | A shell-owned package manager installs, updates and removes persistent packages. The application renderer does not receive arbitrary package-manager authority. |

Primary references: [Cordis UI](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/packages/extensions/ui-cordis/README.md),
[panel CSS](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/packages/extensions/ui-cordis/src/client/CordisPanel.module.css),
[plugin settings](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/packages/client/ui-settings-plugins/README.md),
[Desktop architecture](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/apps/desktop/README.md).

The panel's global reach has a concrete reason: an approval must remain reachable
when its owning conversation is not the one currently visible. Host execution
and Client loading also remain independent facts, since a page can reload while
the Host continues running. Any Rove redesign must preserve these behaviors.

DSH therefore supplies strong composition principles and runtime controls. Its
reviewed dynamic UI is not a polished personal tool library to copy wholesale.
Rove's persistent, terminal-centered product needs a more direct presentation of
the tools users keep, while continuing to use those original mechanisms.

## Current Rove audit

Visual inspection used the retained source-desktop capture
`.artifacts/compact-workspace/complete/workbench/02-modules.png`, alongside current
components and CSS. The capture shows the previous verified source workflow;
this review did not run a fresh application or qualify a new release.

### Capability coverage

| User journey | Existing implementation | Remaining product gap |
| --- | --- | --- |
| Create a tool | Agent-authored temporary Host/Client plugins; manual source drafts; two direct templates | New module opens a name/template form limited to Note and System metrics, rather than connecting the user's intent to the Agent workflow |
| Use an interactive tool | Module views occupy normal dockable workspace panes | The library row has no primary Open action; the separate pane ＋ picker lists available live views |
| Save useful work | Exact selected source becomes a reviewed project draft; installation can promote the original live instance | The journey moves through Source and save, Save project draft, Review draft and Install and run, with ownership and artifact vocabulary exposed along the way |
| Return later | Reviewed startup choices, stable view layout restoration, persistent disabled state | Startup choice is inside source review; users need a clear saved/running/startup distinction on the tool itself |
| Change the tool | Same-plugin immutable source updates and repair diagnostics | No obvious Customize with Agent action tied to the selected tool and correct owner; unsaved runtime changes are buried in details |
| Configure it | Original settings namespaces, cards and revision-fenced writes | Module rows do not consistently lead to their settings; the current module manifest has no general settings-card/action/view association |
| Share it | Saved source exports to an npm archive; managed local/archive and registry installation exists | Export/install is a developer-package workflow. Data-source binding, configuration portability and prerequisites are not a complete general import experience |
| Stop or remove it | Original runners plus project disabled preferences and native package removal | Close view, disable module, remove a definition and uninstall a package have different effects but live across different surfaces |
| Reuse beyond one project | Archives and installed packages can register modules for workspaces | No cohesive personal library or direct project-to-project adoption experience is established by those mechanisms |

Saving/restoring and export/install are implemented capabilities, not proposals
to rebuild them. Their qualification is documented in
[saved packages](14-saved-plugin-packages.md), [startup](99-saved-module-startup.md),
[export](37-module-package-export.md) and [local packages](79-local-plugin-packages.md).
The selected real-model coverage remains limited to the tasks in
[cloud qualification](179-cloud-model-qualification.md).

### Why the current UI resembles a console

1. `ModulesPane` is a content-sized section under the terminal, capped at 48% of
   the workspace. With few items it is a shallow strip; with many items or source
   details it becomes a constrained scrolling management surface.
2. The first action is a technical template form. The display emphasizes status,
   source review, versions and enablement; a running module has no obvious Open
   or Configure action on its row.
3. A user encounters Temporary plugins, drafts, project/installed modules, Live
   views, the separate Cordis Plugin footer and Desktop Plugins. These are valid
   implementation distinctions but do not form a coherent route through one tool.
4. An associated plugin's controls appear inside Details, and version controls
   add another disclosure. Saving or configuring a useful tool requires learning
   where its implementation category lives.
5. Discovery means scanning project modules in this menu; the label can suggest
   browsing available tools. The pane ＋ opens views from already available
   registrations, so disabled saved tools are not a complete browsing collection.

Source: [ModulesPane](../apps/desktop/renderer/src/ModuleDetails.tsx),
[DynamicPluginsPane](../apps/desktop/renderer/src/DynamicPluginsPane.tsx),
[DraftsPane](../apps/desktop/renderer/src/DraftsPane.tsx),
[module styling](../apps/desktop/renderer/src/workbench.css),
[view picker](../apps/desktop/renderer/src/Workspace.tsx),
[manifest](../packages/runtime/src/module-manifest.ts).

## Proposed experience

### Separate application navigation from module instances

The existing header provides two application destinations: Workspace and Modules.
Workspace contains the actual views and instances in use; Modules is a full-size
library for creating, configuring, enabling and disabling those capabilities.
Opening the library replaces the visible central workspace with the library.
Its module-instance tab strip is hidden along with the workspace. The library
never becomes a Terminal-adjacent tab or a dockable module view.

Use the existing application Layout/panel ownership and retained workspace
presentation, rather than introducing a second router or runtime. Returning to
Workspace restores its active pane, split arrangement and focus. Navigation does
not dispose modules, restart shells or pause background work. No extra permanent
toolbar, vertical rail or focus mode is required.

A full-height drawer is a possible compact-management alternative, but becomes
cramped for source review and can compete with the Agent sidebar. A permanent
application rail adds navigation chrome to every working session. The recommended
default is the application-level library reached from the existing header.

Use a compact list and a generous details area. Show the current project's tools
by default, with search and lightweight filters such as All, Running and Needs
review. On narrow panes, show the list first and navigate into a selected detail.
The ordinary shell remains the default initial view; the library appears on
request. Do not replace the terminal with an app store on every launch.

The library presents built-in user capabilities such as Terminal alongside
user-authored and imported tools, including temporary work worth keeping. Terminal
is installed, enabled and opened by the first-workspace defaults; its origin does
not exempt it from configuration and disablement. Low-level infrastructure
providers remain in the original Settings and Desktop Plugins interfaces. Runtime and installed-package identities still
exist, but appear in source/activity/provenance details rather than becoming the
primary browsing taxonomy.

### Terminal is a module; a terminal tab is an instance

One Terminal capability can create several terminal sessions, each with a view.
Likewise, one data tool may provide several views, while a background module
provides none. The module library manages capabilities; the workspace arranges
their actual instances. Closing one terminal session must not disable the
Terminal module, and disabling Terminal must not remove unrelated module views.

The current implementation only partially establishes this equality:

- `@rove/desktop-terminal` is already an ordinary Client plugin that can be
  withdrawn and restored through the original composition.
- Its registration currently declares `rove.workspace` as a child of
  `rove.terminal.workspace`. It also owns the mixed terminal/module pane layout.
  Withdrawing the terminal contribution therefore withdraws other modules'
  workspace outlets. The application frame reports "The terminal workspace is
  turned off" and returns from global panels with "Back to terminal".
- The terminal package's disposal calls `terminal.closeAll()`. Disabling it is
  a real process-lifecycle operation, not merely hiding a terminal view.

Sources: [Client registration](../packages/desktop-terminal/src/client/index.ts),
[terminal ownership](../packages/desktop-terminal/src/client/terminal-workspace.ts),
[application frame](../apps/desktop/renderer/src/DesktopFrame.tsx), and the
existing [composition qualification](84-application-composition.md).

Move the generic pane/layout and module-view declaration ownership into an
independent workspace contribution using the same Cordis services and existing
layout library. Terminal then contributes its own views, commands, settings and
resource lifetime to that workspace. This is an ownership correction, not a new
plugin framework. Application shell, workspace and management can themselves be
Cordis plugins; product hierarchy does not create a privileged runtime core.

Define the scope of disablement explicitly. A per-workspace Terminal switch must
not silently unload an application-wide provider or close another project's
sessions. Show affected terminal sessions before an intentional disable and
retain their existing shutdown semantics. Re-enabling creates new sessions as
supported; it does not resurrect terminated processes. Terminal rendering and
session ownership must not be confused with the separate shell/subprocess
services consumed by the Agent or other modules.

When Terminal is disabled, other tools continue in the workspace. If no views
remain, show a neutral empty workspace with an Add module entry. Module management
and recovery remain reachable; navigation or startup must not silently undo the
user's disabled preference. First-workspace defaults and persistent user choices
are separate facts.

### One recognizable tool, several truthful facts

Show a clear name, purpose, source/provenance and relevant actions. Keep these
facts distinct, even if the layout displays them compactly:

- **Persistence:** temporary, saved source, or running changes not yet saved.
- **Execution:** stopped, starting, waiting for a dependency, running or failed.
- **Review:** a concrete pending approval or source-change review, when present.
- **Presentation:** which views are available or open; some tools have no view.
- **Startup:** manual or the existing reviewed start-with-project choice.

Do not create a new all-purpose state machine to encode them. Derive presentation
from the original module, package, run, Client and draft owners. Associate records
using their actual IDs and provenance, not coincidentally matching display names.
A module may provide several views or none; a package may contain several
plugins. The presentation must not assume these relationships are one-to-one.

### Actions follow what the user can do next

| Situation | Primary action | Related actions |
| --- | --- | --- |
| Running tool with a view | Open, or focus its existing view | Configure; Customize with Agent; Disable |
| Running temporary tool | Save to project | Open if a view exists; Customize with Agent |
| Saved but disabled tool | Enable, or Enable and open when appropriate | Configure; source review; export |
| Background-only tool | Appropriate declared action, or status/details | Configure; disable; activity; no invented Open view action |
| Waiting for approval or changed source | Review | Exact original approval/source options, decline or cancel |
| Running repair differs from saved source | Review and save changes | Inspect current versus saved source |
| Broken tool | Inspect the failure or request a scoped repair | Original retry/version operations when applicable |

Open must not restart an already running Host or create duplicate views. Closing
a view keeps its module running. Disable retains saved source. Current project
Stop operations persist disablement; do not relabel them as a new transient pause
with different semantics. Package uninstall still goes through the native owner.

### Create, customize and save without losing the tool

Create should offer a natural-language starting point, a few useful examples,
templates, and an import entry. A natural-language request hands off to the
existing Agent and clearly identifies the workspace. It does not introduce a
second chat engine or require a model for templates/imported tools.

Customize with Agent should attach the actual selected plugin/package/module
identity and route to its appropriate owner. Use existing plugin-reference and
draft mechanisms. Do not silently address a plugin from another session or
grant an arbitrary conversation authority over it.

Save to project should open one comprehensible review flow in the selected
tool's detail, showing purpose, destination, selected source and startup choice.
Internally, exact-source draft creation, digest/conflict checks, installation and
activation retain their current boundaries. Files saved and activation failed
must remain distinguishable. A concise summary can precede expandable source;
source inspection and the original authorization options must stay available.

### Settings and sharing

Expose Configure only when an actual configuration contract or owner-provided
card exists. Reuse its settings namespace and revision transport, or navigate
to the original settings owner. A generic form cannot infer shell configuration,
credentials or restart semantics from a plugin name. DSH's Host settings and
Agent preset composition also remain different configuration planes.

Keep Export and Import available from the library, reusing existing archive and
native installation workflows. Import can lead to Desktop Plugins, which must
remain independently usable during renderer/Host recovery. An imported tool
returns to the library for activation or setup; do not grant the workspace
renderer new package-manager authority.

Portable setup needs additional declared inputs, prerequisites and links to
existing settings/credential references. The current source exporter does not
capture arbitrary auxiliary assets, configuration, process state or all external
dependencies. Do not promise a self-contained app export when it is a source
package requiring the receiving Rove services. Do not include secrets in exports.

### Preserve global attention without duplicate managers

Approval and failure attention must be reachable while the user works in a
terminal or another conversation. Use a compact badge/notice leading to the
correct module review and its actual owner. Preserve original exact-version and
future-version choices and denial behavior.

During migration, keep the original Cordis panel available until this path has
equivalent coverage. Once verified, it should be an advanced diagnostic entry,
not a second everyday module manager. Cross-session or cross-project requests
must retain explicit attribution rather than being merged into the current
project's tools by name.

## Visual and interaction study

[Interactive concept](../docs/design/module-library-concept.html) illustrates
the proposed application-level list/detail library, including Terminal as a
built-in module. Module-instance tabs appear only in Workspace, and the library
remains available when Terminal is disabled.
It uses sample data and simulated actions; it is not a running Rove feature and
does not execute plugins, save settings or contact a model. The source uses the
existing Rove artwork. [Preview image](../docs/design/module-library-concept.png).

The first concept's review is retained in
`.artifacts/module-product-research/concept-review.json`. Its module-library tab
placement is superseded by the application-level design above. The revised
concept's review is retained separately in
`.artifacts/module-product-research/application-library-review.json`. These are
isolated prototype checks, not application or model qualification.
The revised Chrome review passes application navigation, separate instance tabs,
simulated Terminal disable/enable, reachable management and empty-workspace
recovery, another module opening while Terminal is disabled, retained workspace
selection, Agent context and narrow list/detail navigation. The 1440 px and
680 px captures were visually inspected; the narrow page has no horizontal
overflow and the run reports no JavaScript errors.

First-class treatment means a stable place, useful content and direct actions.
Use the existing dark semantic palette, restrained accent, compact rows and
readable previews. Avoid huge decorative cards, a new dashboard home screen or
permanent extra navigation. Module identity should remain recognizable from the
library to its workspace view and the Agent's discussion of it.

## Implementation sequence and acceptance

1. Separate generic workspace ownership from Terminal and qualify other module
   views with Terminal disabled. Define scope and session shutdown for Terminal
   disablement through the existing owners.
2. Add the application-level library and semantic actions over the existing
   owners. Preserve module IDs, source review, disabled preferences and
   process/view lifetimes. Keep existing advanced controls accessible during migration.
3. Connect Create/Customize to the original Agent, complete Open/focus and save
   navigation, and make approval/failure attention work outside the library.
4. Connect real module settings and startup review, and make export/import return
   users to the installed tool. Add only the metadata the existing contracts lack.
5. Qualify portability and cross-project reuse with actual tools and prerequisites
   before presenting a personal/global library or promising universal sharing.

Acceptance should include a view-bearing tool, a background-only tool, a
temporary tool, a saved repair, an imported package and a failing activation.
Check library navigation with many modules, narrow panes, keyboard/screen-reader
operation, and multiple projects/conversations. Verify approval attribution,
version conflicts, independent Host/Client status, original package recovery,
restart reuse without a model call, and terminal retention throughout.
Terminal disable/enable additionally needs explicit checks for independent
non-terminal views, scope across projects, process shutdown, preserved disabled
preferences, empty-workspace recovery and a reachable module library.

A first-time user should be able to answer, without opening technical details:
What does this tool do? Can I use it now? Have I saved it? Will it return next
time? Where do I change it? How do I stop it? Those answers are the completion
criteria for the product surface, beyond whether its backend methods exist.
