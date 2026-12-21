# Developer workflow opportunities beyond the terminal

Research date: 2026-12-09. Status: product research and recommendations, not an
implementation commitment or release qualification.

The assessment below records the research baseline, not a requirement to add
permanent application concepts for each need. The user subsequently rejected
the built-in Project and Tasks direction. See [workspace direction](194-developer-workspace-delivery.md)
for the superseding product decision. References below to those proposed modules
are historical recommendations, not the current implementation plan.

This extends [terminal community research](188-agentic-terminal-opportunity-research.md)
and assesses the source implementation through
[module source reuse](192-module-source-reuse.md). It does not replace those
documents' evidence or promote the development source into a packaged release.

## Product judgment

Rove has enough underlying capability to build useful, configurable developer
tools. It does not yet offer a consistently complete workflow for configuring,
connecting, operating and reusing arbitrary tools across projects and machines.
The main gap is product integration, rather than another execution runtime.

A useful direction is **a personal, programmable developer workspace**: users
keep their editor, shell and existing project tools, and use Rove to turn
repeated work around them into tools they can operate and retain. Terminal is
the default module and a valuable interaction surface. Other modules can be
forms, command surfaces, artifact viewers, environment controls or dashboards.

This is a positioning hypothesis. Agent-generated interfaces, background
execution, worktrees and extensibility are already available elsewhere. Rove
must demonstrate that a developer can adapt and repeatedly use a particular
workflow with less setup and maintenance than the alternatives.

The desired sequence is:

> Understand the task → select its actual target and configuration → observe
> current state → act → verify the result → retain the useful capability.

Not every step requires inference. Configuration changes should use existing
settings; existing tools should be composed; code should be generated for the
missing behavior. Routine use of a saved deterministic tool should not require
another model request. Tools that intrinsically require inference remain an
explicit exception.

## Evidence and method

This is a targeted desk study of developer research, current official tool
documentation, selected community discussions and Rove source. It is not a
representative survey of demand, a competitive usability test, or a claim that
every documented feature ships in every stable release.

- Stack Overflow's 2025 survey reports 49,009 retained responses from 177
  countries, collected May 29–June 23, 2025. Recruitment was primarily through
  its own channels, so engaged Stack Overflow users are overrepresented [1].
  Individual questions have smaller response populations.
- In its work-tool question, 54% report using six or more tools; that question
  has 27,378 responses [2]. This establishes multi-tool work, not that changing
  applications is inherently wasteful or that one application should absorb all
  the others.
- In the AI-frustration question, 66% select solutions that are almost right,
  and 45.2% select time-consuming debugging of generated code; that question has
  31,476 responses [3]. These are self-reports, not measured error rates.
- The Atlassian/DX/Wakefield report summary describes over 2,100 developers and
  managers. It reports 69% of developers losing at least eight hours per week
  to inefficiencies, with technical debt and insufficient documentation among
  developers' explanations [4]. The page's URL names 2024 and its displayed
  publication date is January 14, 2025. These broad losses are not time that
  Rove can claim to recover.
- The SPACE publication's Microsoft Research abstract rejects a single
  activity-based measure of productivity [5]. DORA's 2025 report summary
  describes AI as amplifying existing organizational strengths and weaknesses
  [6]. These support measuring completed work and maintenance burden rather
  than generated code, tool calls or module counts. Only the accessible
  abstract/summary was used, not an asserted reading of their full reports.
- Eight targeted GitHub issue searches returned 25 issue records across VS
  Code, its remote extension, devenv, mise and Process Compose. Search results
  were ordered by comments, with three or four results per query. Bodies and
  selected documentation were inspected; all nine available comments on
  Process Compose #360 were also read. This is a qualitative convenience
  sample with query and popularity bias. Closed issues describe historical
  needs, not necessarily current defects.

Raw responses, extracted text, requested/final URLs, HTTP status and issue
search queries are retained locally in
`.artifacts/developer-workflow-research-2026-12-09/`. ACM's two requested
publication pages returned access challenges, and one Microsoft DevEx request
timed out; none is used as if its full text had been read. Documentation is a
dated snapshot and may describe preview, experimental or Insiders features.

## Competitive correction: what VS Code already covers

The current documentation goes substantially beyond a file editor with a
terminal attached:

| Capability | Documented support | Consequence for Rove |
| --- | --- | --- |
| Project execution | Tasks, dependencies, background problem matchers, cwd/env/shell overrides and multi-root task discovery [7] | Running several commands or exposing a task list is baseline functionality. |
| Custom applications | Webviews support fully custom interactive interfaces and state restoration [8] | Dashboards and small apps are technically possible in VS Code. |
| Parallel agent work | The Agents window covers concurrent and multi-day sessions, projects, worktrees, remote hosts, review and browser inspection [9] | A parallel-agent dashboard is not an uncontested category. |
| Generated interactive tools | Canvases can be installed through plugins; an available `/create-canvas` skill can create a workspace canvas from a request [10] | “Describe an interface and the agent creates it” is already competitive functionality. |
| Reusable agent capabilities | Plugins bundle skills, tools/MCP, agents, hooks, canvases and other supported customizations [11] | Bundling and sharing capabilities are not unique to Rove. |
| Recurring work | Local automations and documented cloud automations use saved prompts and session configuration [12] | Scheduling an agent is not a differentiator by itself; cloud availability has its own restrictions. |

The canvas documentation specifically requires an active initialized Copilot
harness session; it does not support every harness or browser client. This is
a concrete limitation of that canvas feature, not proof that ordinary VS Code
extensions cannot supply independent interfaces. Availability and restrictions
must be checked against the user's build and account.

There is consequently no credible broad claim that these workflows are
impossible in VS Code. A defensible opportunity is a better default experience
for persistent personal tools, direct operation and integration with the
developer's chosen applications. That advantage still needs observation.

## Higher-level needs and suitable Rove responses

### 1. Resume an activity with its working context

A developer returning to a bug needs the right checkout, runtime, services,
test case, browser URL and previous evidence. Reopening files or terminal tabs
restores only part of that context. Independent features and urgent fixes also
need separate resources, not merely separate chat histories.

Git worktrees address working files [13]. Even VS Code's worktree guide
explicitly notes that ports, databases and external resources can still be
shared [14]. A project workspace therefore needs to know which resources are
associated with the current activity and which are shared.

**Rove response:** a project/work module discovers existing commands and
references the selected checkout, environment, endpoints and artifacts. It
rechecks live state on return rather than claiming restored processes from
saved output. Start by remembering a few useful bindings in one project;
automatic worktree creation, resource allocation and cleanup are later work.

**Current foundation:** project switching, separate remote windows, layouts,
retained visible shells, durable conversations and configurable modules.
**Gap:** a coherent activity-level binding across those owners, including
first-class worktree/service associations. A retained layout is not a complete
development-environment snapshot.

### 2. Run work in the intended environment, with familiar tools

The important question is not only “what command?” but also “on which machine,
in which directory, through which toolchain and with which configuration?” A
button that fails while the same task works in the interactive shell is a
broken workflow even when both execution engines are functioning correctly.

mise defines tasks in the project's tool/environment context [15]. Development
Containers specify environment and lifecycle behavior while explicitly
deferring multi-container orchestration to formats such as Compose [16].
devenv and Process Compose already provide readiness, dependencies and process
control [17][18]. These are integration targets, not specifications for another
Rove process orchestrator.

**Rove response:** adapt one project's existing runner and show its commands,
prerequisites, actual target and observed readiness. Preserve the user's shell,
editor, prompt and keyboard habits. Let an action open the relevant file in
their editor or the existing application in their browser.

**Current foundation:** original subprocess/Bash services, visible terminal
interaction, shell integration, remote Hosts and Settings. **Gap:** visible
shells, Agent commands and third-party CLIs do not automatically share the same
environment. There is no qualified universal devcontainer/mise/Compose binding
or environment doctor. General adoption also requires native platform evidence
beyond the current Linux qualification.

### 3. Make verification a short, observable loop

A backend change often needs a fixture, an API request, a database or queue
observation, logs and a browser check. The developer's question is “did the
change produce the expected behavior?” A dashboard that only displays metrics
does not complete that loop.

Playwright's Trace Viewer joins actions, DOM snapshots, source, network and
console evidence [19]. The survey's AI frustrations make verification relevant
to generated code as well as human changes [3]. Neither source proves a new
generic dashboard is needed; they support connected, inspectable evidence.

**Rove response:** a small project-specific tool selects a fixture, invokes the
existing request/test command, shows the observed result and provides the next
useful action. Examples include replaying a local webhook fixture, inspecting
a failed migration against a disposable database, or comparing an API response
before and after a change. Open existing trace viewers and debuggers when they
already solve the investigation.

**Current foundation:** Host/Client modules, tools, structured output, files,
terminal command captures and durable session evidence. **Gap:** reusable
bindings to test artifacts, browser traces and project resources; common
inspection/action UI; and explicitly scoped fixture/reset operations. Parsed
terminal output is bounded screen evidence, not a complete execution trace.

### 4. Manage attention during asynchronous work

Builds, test suites, CI, remote experiments and coding agents compete for
attention. “Running,” “waiting for input,” “failed,” “result ready,” and
“connection lost” call for different human actions. A wall of terminals creates
monitoring work when the developer only needs to know what requires attention.

**Rove response:** a quiet module observes an explicit set of tasks, surfaces
meaningful state changes, and opens the relevant result or decision. Default
to deterministic observation; use an agent for an explanation or repair when
requested. Keep unknown and stale states visible.

**Current foundation:** original Jobs registry, background output, cancellation,
completion delivery, subagents, external-agent adapters and session reminders.
**Gap:** a unified user experience across independent CLIs/CI/services, native
notifications with useful navigation, and verified reconnection semantics.
Known adapters do not establish automatic supervision of any agent launched
inside a visible terminal. Jobs are process-local; local Host restart does not
resume them. Reminders are not an OS notification daemon. Unattended work must
use a provider that actually owns that lifetime.

### 5. Connect development work to the computer and external tools

System integration is a distinct, important need. It includes more than system
metrics or fleet administration:

| Integration boundary | Developer example | Sensible delivery |
| --- | --- | --- |
| Local OS and applications | Open a failure at a file/line in the preferred editor; reveal a generated file; copy a preview URL; notify when a long check completes | Small native adapters through existing application ownership and policies. |
| Runtime resources | Explain a port conflict; identify the service using memory; start only the services needed for this task | Read the actual OS/runner state and operate the identified resource through its owner. |
| Remote execution | Run the existing integration suite on a selected remote machine and retrieve its artifact | Existing SSH/Host transport, explicit target and credential binding, existing file transfer. |
| External services | Show the relevant CI result, issue, preview deployment or test account beside local work | CLI/API/MCP integration, with normal provider authentication and observable failures. |
| Hardware and personal automation | React to a connected device, switch a test target, or apply a personal work setup | Optional platform-specific modules, only where an actual recurring scenario justifies them. |

Raycast's scripts and extension APIs demonstrate demand for personal commands,
shared tools and ready-made UI; Hammerspoon demonstrates window, hotkey, Wi-Fi,
USB and URL-event automation [20][21]. Their existence does not quantify the
market or mean Rove should reproduce their entire catalogs.

**Current foundation:** Host access to filesystem/subprocesses, original MCP
and remote services, native file dialogs, external-link opening and basic
system metrics. **Gap:** a documented general native integration surface for
module commands, OS notifications, application deep links and system events.
Existing incidental clipboard/link handling is not a complete module API.
`ctx.system.metrics()` describes the Host machine, which may be remote; it does
not automatically describe the computer displaying the window.

### 6. Adapt a workflow to a person's role and current task

Two developers in the same repository can need different services, inputs,
displays and shortcuts. Generic products cannot prebuild every combination.
This is a strong use case for configuration and small custom modules.

Process Compose #360 gives a concrete example: frontend, backend and
documentation developers want different default services. The discussion
describes the combinatorial growth of shared presets and the ergonomics of
personal overrides. The feature was delivered in v1.75.1 [22]. This is evidence
of the need and an existing solution, not an unresolved gap to claim for Rove.

**Rove response:** let a developer say “for this project, show these services
and these two actions; keep the rest out of the way.” Change configuration
first. Compose existing modules next. Generate a small missing adapter or UI
only when needed. Offer direct controls for routine operations after creation.

**Current foundation:** schema-backed Settings, slots, shared services and
events, dynamic Host/Client authoring, source review and live module controls.
**Gap:** clearer scope and binding conventions, reusable interaction components,
and robust configuration/copy behavior across module instances. Module source
ownership does not automatically establish project-scoped settings.

### 7. Turn individual knowledge into reusable working tools

“How do I test this integration?” often lives across documentation, shell
history and a teammate's memory. A useful reusable result includes its inputs,
prerequisites, target, action and expected outcome. Saving an agent transcript
alone does not provide that experience.

Backstage's catalog joins software metadata and ownership, with source-controlled
metadata maintained by owning teams [23]. Rove can consume such context, when
present, without becoming an organization-wide catalog or duplicating its
authority. Smaller projects may only need a README and an existing task file.

**Rove response:** keep a useful workflow as a readable, configurable module
whose dependencies and data sources remain discoverable. A teammate supplies
their own environment bindings and credentials, tests the result, and uses the
same controls. Preserve links to authoritative docs and code rather than
silently turning an old generated summary into truth.

**Current foundation:** saved source, versioned packages, import/export,
editable copies, reviewed startup, original settings and durable storage.
**Gap:** dependency/setup guidance, portable configuration and resource
bindings, migration conventions and a personal/team discovery path. Import
currently copies declared source only, not settings, credentials, extra files
or running state. Copies do not rewrite IDs or namespaces automatically.

## Is customization sufficiently complete today?

There are several independent dimensions. “The agent can write React and call
a service” establishes programmability, not completion of all of them.

| Dimension | Current source | Product work still needed |
| --- | --- | --- |
| Appearance | Live terminal font/cursor/scrollback settings, persistent terminal color overrides, semantic themes and module UI composition | Per-workspace/per-view overrides where useful; consistent module styling without bespoke CSS for each tool. Terminal colors are implemented under [the lightweight direction](194-developer-workspace-delivery.md). |
| Behavior and preferences | Original schema-backed Settings, discovery, revisions, owner-defined tools/actions | Configurable controls only exist when the owning module exposes them; clear user/project/instance scope and defaults. |
| Data and execution target | Host services, filesystem, subprocesses, MCP and remote Hosts | Reliable binding of a view/action to the right project, host, runner, API account and resource; missing-dependency diagnostics. |
| Composition | Cordis services/events/dependencies, slots and typed Host/Client calls | A few shared integration conventions so independently authored modules can cooperate; avoid duplicated polling and ad hoc string identities. |
| State and lifecycle | Original Settings and JSON/domain storage; source/startup persistence; retained workspace views | Authors still declare/save/migrate their state. Saving source does not save live state; restart, disconnect, disable and external-resource ownership need explicit behavior. |
| Reuse | Review, save without running, import, editable copies, package export and enable/disable | Portable configuration/assets, dependency handling, independent instances and consistent discovery across package/module forms. |

The standalone Modules destination is a good library. Daily work happens in the
Workspace, inside the tools. Library completeness should not be confused with
a complete workflow inside each tool. Users should not visit module management
to repeat ordinary actions or re-enter chat for every parameter change.

## Implementation principles for the next product work

Continue to use the original Cordis/Harness composition, Settings, storage,
Jobs, subprocess providers, authorization, runners and package transactions.
No replacement sandbox, scheduler, module registry or generic orchestration
engine is proposed by this research.

1. **Use the existing owner.** A module wrapping mise, Compose or Process
   Compose should discover and call that tool. Its UI must not introduce a
   competing definition of process dependencies or state.
2. **Make target and scope explicit.** A useful binding names its host,
   project/directory and relevant provider/resource. Preferences, reusable
   source, credentials and transient run state have different owners. Encode
   this through existing services and schemas, not a parallel configuration
   system.
3. **Give people and agents the same underlying operations.** Buttons,
   shortcuts and agent tools should call the owning service's operations. This
   is a consistency rule, not a claim that their authorization is identical.
   Existing policies still apply; enabling a module is not blanket permission
   to execute every external action it can describe.
4. **Complete the observation/action loop.** Show real status, time and source,
   then the useful next action. A lost connection must not leave a stale green
   success indicator. Return to existing editors, browsers and trace viewers
   where they are more capable.
5. **Keep deterministic tools inexpensive.** Cache or subscribe through the
   real owner; avoid unnecessary polling and model calls. Test hidden views
   and multiple modules on a modest laptop. An attractive interface that
   consumes more attention and resources than the old workflow has failed.
6. **State lifetime honestly.** Closing a view, disabling its module,
   disconnecting a Client and restarting a Host are different operations.
   Dispose owned subscriptions and jobs through existing mechanisms. Disabling
   a module does not undo a shell-config edit or an external database change.
7. **Grow contracts from concrete reuse.** Build a first vertical workflow,
   then a second one. Extract shared bindings and components when the repeated
   need is observable. Do not require a universal workflow language first.

## Three candidate reference workflows

These are recommended validation slices, in order. The titles describe example
modules rather than additional top-level application navigation.

| Workflow | First useful scope | Reuse rather than rebuild | Acceptance evidence |
| --- | --- | --- | --- |
| Project setup and daily start | Discover one project's existing runner, show prerequisites/services, start the selected subset, expose relevant links and open failures in the chosen editor | Existing project tasks and one supported runner; original jobs/settings/transport | Works in the selected project environment; no duplicate start; failed readiness is visible; personal choices persist; reopening does not silently rerun side effects. |
| A project-specific verification tool | For a web/API project, choose a fixture, invoke its existing test/request, inspect output/artifacts and repeat | Existing test runner, CLI and trace viewer | A successful and a deliberately failing case are distinguishable; exact target/input/result are inspectable; the same saved tool is reusable without another generation request. |
| Attention for long-running work | Observe a small explicit set of local jobs or one external CI/provider, surface failures and ready results, open the right evidence | Original Jobs and a specific provider API; native notification adapter only if the journey needs it | Correct attribution, cancellation and disconnected state; useful notification without noise; no claim of process survival the provider cannot deliver. |

Start with the first workflow and one runner, rather than simultaneous
integration with every shell, operating system and platform. Use a source-owned
reference module as the reliable baseline, then test whether the Agent can
configure and customize it. Also test an actually missing behavior to assess
generation and repair; configuring a template alone does not qualify that.

A small research cohort could include six to eight developers across full-stack,
backend, CLI-heavy and remote workflows. Observe their current tasks first,
then compare the same tasks using Rove and their existing editor/scripts/tools.
The sample would be for discovery, not population estimates. Measure:

- Time to a usable environment and to a verified result.
- Manual context reconstruction and unnecessary actions, not merely app switches.
- First-run success, repair effort and maintenance after a project change.
- Repeated use during a second week without author assistance or regeneration.
- Import into a second project/machine with different paths and credentials.
- Resource use with several live modules, and behavior after disconnect/restart.

No cohort has been recruited or run for this document. If an existing task
command or editor feature already completes a workflow more simply, integrate
it or choose a different problem. A useful stopping rule is failure to show
repeat use or reduced friction: another impressive generated demo is not
evidence of adoption.

## Source register

All links below were accessed for this research on 2026-12-09. Vendor documentation
is evidence of documented behavior, not a hands-on qualification.

1. [Stack Overflow 2025 methodology](https://survey.stackoverflow.co/2025/methodology).
2. [Stack Overflow 2025 work](https://survey.stackoverflow.co/2025/work), tools used and reasons to reject technology. The latter ranks lack of AI below usability, cost and other concerns; AI branding alone is weak positioning.
3. [Stack Overflow 2025 AI](https://survey.stackoverflow.co/2025/ai), AI tool frustrations and agent integration concerns.
4. [Atlassian developer experience research summary](https://www.atlassian.com/blog/developer/developer-experience-report-2024), DX/Wakefield collaboration.
5. [SPACE publication abstract, Microsoft Research](https://www.microsoft.com/en-us/research/publication/the-space-of-developer-productivity-theres-more-to-it-than-you-think/).
6. [DORA 2025 report summary](https://dora.dev/research/2025/dora-report/).
7. [VS Code Tasks](https://code.visualstudio.com/docs/debugtest/tasks) and [multi-root workspaces](https://code.visualstudio.com/docs/editing/workspaces/multi-root-workspaces).
8. [VS Code Webview API](https://code.visualstudio.com/api/extension-guides/webview).
9. [VS Code Agents overview](https://code.visualstudio.com/docs/agents/overview) and [Agents window](https://code.visualstudio.com/docs/agents/run/agents-window).
10. [VS Code canvases](https://code.visualstudio.com/docs/agents/run/canvases), including session/harness requirements and creation skill.
11. [VS Code agent plugins](https://code.visualstudio.com/docs/agent-customization/agent-plugins).
12. [VS Code automations](https://code.visualstudio.com/docs/agents/run/automations), with separate local/cloud requirements.
13. [Git worktree](https://git-scm.com/docs/git-worktree).
14. [VS Code agent worktrees](https://code.visualstudio.com/docs/agents/run/worktrees), including shared ports/databases and missing ignored files.
15. [mise tasks](https://mise.jdx.dev/tasks/).
16. [Development Containers configuration reference](https://containers.dev/implementors/json_reference/).
17. [devenv processes](https://devenv.sh/processes/).
18. [Process Compose README](https://github.com/F1bonacc1/process-compose), including process control and API.
19. [Playwright Trace Viewer](https://playwright.dev/docs/trace-viewer).
20. [Raycast Script Commands](https://github.com/raycast/script-commands) and [extension API](https://developers.raycast.com/).
21. [Hammerspoon getting started](https://www.hammerspoon.org/go/).
22. [Process Compose #360](https://github.com/F1bonacc1/process-compose/issues/360), closed; comments document delivery in v1.75.1.
23. [Backstage Software Catalog](https://backstage.io/docs/features/software-catalog/).

Local assessment references: [background jobs](16-development-tools-and-jobs.md),
[terminal commands](49-terminal-commands.md), [reminders](54-session-reminders.md),
[terminal preferences](59-terminal-search-and-preferences.md),
[external agents](46-external-subagents.md),
[remote clients](138-remote-clients.md),
[module library](190-module-library-implementation.md),
[module navigation](191-module-navigation.md), and
[source reuse](192-module-source-reuse.md). Source checks include runtime
composition, module manifests/registry, `SystemService`, original Settings,
Commands and storage/domain services, and desktop native entry points.
