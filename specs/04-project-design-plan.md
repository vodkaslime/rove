# Project design plan

**Status:** MVP in progress

**Scope:** Initial implementation of Rove as a desktop-first, terminal-centered agentic workspace.

The desktop and CLI share a working Cordis runtime with a real PTY, saved desktop model profiles, native encrypted credentials, agent tool calls, persistent template modules, live views, and custom source drafts. Dynamic modules use DeepSeek Harness's Host runner, Context facade, and Fiber lifecycle. See [Project modules](05-project-modules-mvp.md), [Agent module authoring](06-agent-module-authoring.md), [Agent cancellation](07-agent-cancellation.md), and [Harness dynamic module runtime](08-harness-runtime.md) for implemented behavior. The broader package split and remaining workspace/task persistence below remain design targets. Canonical sessions use the original Harness JSONL backend, and model profiles use Harness settings plus native encrypted credentials; those implemented choices supersede SQLite for these two domains. See [Session recovery](17-durable-session-recovery.md) and [Model profiles](18-model-profiles-and-credentials.md).

The Cordis host serves both the interactive CLI and Electron desktop. The CLI remains a development and diagnostics surface for the shared runtime.

## 1. Design goal

Build the smallest complete Rove loop:

```text
Open a repository
→ use a real terminal
→ let an agent understand the workspace
→ describe an ongoing task
→ generate a controlled plugin
→ expose a live capability in the terminal
→ stop, edit, or save the capability
```

The first implementation should validate this loop before expanding into remote infrastructure, a marketplace, or a general-purpose IDE. The loop must prove that a capability can be created outside the Rove core and mounted into a workspace without rebuilding the application.

## 2. Technical decisions

### Language and runtime

- TypeScript for application, runtime, plugin SDK, and UI code.
- Node.js 22 LTS for the local host process.
- ESM modules with strict TypeScript settings.
- pnpm workspaces for the monorepo.

### Runtime and plugin system

- Cordis provides `Context`, `Service`, dependency injection, events, effects, Fibers, and plugin loading.
- Rove owns workspace semantics, agent orchestration, auditing, persistence, and user-facing behavior.
- Dynamic execution follows Harness's implementation and trust model. Copy its evaluator, guards, lifecycle, and timer behavior; extend operation policies through its service-provider conventions.
- The public Rove plugin API must remain independent of internal Cordis package names where practical.
- The default agent runtime is shipped as a Cordis bundle of replaceable services and plugins, not as a privileged hard-coded path.
- The module format must be usable by people and agents and must not require a central registry for local creation or use.

### Desktop and terminal

- Electron is the first desktop shell because it integrates directly with Node and the Cordis host.
- React and Vite provide the desktop UI and non-terminal surfaces.
- `@xterm/xterm` renders terminal sessions in the renderer.
- `node-pty` creates real local shell sessions in the host.
- The terminal must remain usable without an active agent or network connection.

### Model configuration and built-in agent

- The application provides a default agent runtime bundle, composed from replaceable Cordis services and plugins, rather than asking users to assemble an agent before they can start.
- First-run setup collects a provider, model, endpoint, and credential. Environment variables and local profiles are also supported for CLI and development workflows.
- First-run setup writes a local model profile and configuration overlay that can be inspected and replaced like other application configuration.
- The host exposes a provider-neutral `llm` service and keeps provider adapters replaceable.
- Persisted credentials use an operating-system secure storage abstraction and are never stored as plain text in the workspace database.
- The sidebar conversation is a control surface for the agent. It creates and observes tasks; it does not replace the terminal or workspace UI.

### Process boundaries

The application separates renderer presentation from the Cordis host:

```text
Electron renderer
  → typed IPC
Rove host process
  → Harness Host evaluator (node:vm, same process)
  → cordis-dynamic Fiber group and composed services
```

- The renderer owns presentation and user interaction.
- The host owns Cordis, workspaces, agents, PTYs, dynamic Host plugins, persistence, and IPC.
- The host is authoritative. The renderer displays structured module cards and mutates host state through the application protocol.
- Host code evaluates in a fresh VM context and runs in the host process. This is Harness's cooperative trust model; the VM and Context facade are not security boundaries.
- The synchronous VM evaluation timeout does not preempt plugin callbacks or disposal. Stop awaits Cordis cleanup, and reload retracts the old run first.
- Dynamic Client code uses Harness's original runner and approval flow. Both source halves can be saved as global modules; see [Client plugins](13-client-plugins.md) and [Saved packages](14-saved-plugin-packages.md).

### Protocols and persistence

- Use a versioned typed event and request protocol between the renderer and host.
- Use JSON-RPC-like requests with explicit event streams for the first implementation.
- Validate external messages at boundaries with a schema library such as Zod.
- Use SQLite for workspace metadata, sessions, tasks, plugin manifests, and event history when replacing the MVP's JSON files and JSONL session log.
- Keep terminal output as a stream with configurable retention rather than placing all output in the primary state store.

## 3. Repository layout

The initial monorepo should use this shape:

```text
apps/
  desktop/              # Electron application
  cli/                  # Headless commands and diagnostics

packages/
  runtime/              # Rove host bootstrap and Cordis integration
    src/harness/        # Copied Harness Host runner and Cordis timer
  workspace/            # Workspace, task, and target models
  session/              # Durable event log and session projections
  terminal/             # PTY lifecycle and terminal protocol
  agent/                # Agent loop, model adapters, and tool execution
  conversation/         # Sidebar conversations mapped to workspace tasks
  config/               # Model profiles and application configuration
  plugin-sdk/           # Public plugin types and capability declarations
  module-sdk/           # Module manifests, composition, and mounting API
  ui/                   # Shared React components and live views
  storage/              # SQLite repositories and event persistence
  protocol/             # Versioned host and renderer messages

specs/                  # Product and technical specifications
```

The packages should have narrow responsibilities. A package may depend on Cordis, but UI code should not import host internals. Dynamic plugins receive Harness's Context facade: service property access follows `inject`, and optional `ctx.get()` remains available. These are dependency rules, not an access-control list. Module authoring and mounting must remain possible without modifying the Rove core packages.

## 4. Runtime model

### Application startup

1. The desktop shell starts the Rove host.
2. The host creates the root Cordis `Context`.
3. The default profile loads a small, explicit Cordis bundle including configuration, `llm`, agent, conversation, session, workspace, terminal, and module services.
4. The renderer connects through the versioned protocol.
5. The user creates or selects a model profile. First-run setup makes this step explicit, and the selected profile is applied through the same configuration layer as other services.
6. The user selects or creates a workspace.

Startup failures must be visible and actionable. A missing optional connector should not prevent the terminal from starting; a missing core service should fail loudly.

### Agent and conversation lifecycle

1. The user sends a message through the sidebar conversation or starts a task from the terminal.
2. The conversation service creates or resumes a workspace task.
3. The built-in agent receives the bounded workspace context and the selected model profile.
4. The agent emits a plan and requested actions as structured events.
5. The user approves, edits, pauses, or cancels actions through the sidebar or terminal.
6. The agent invokes the tool registry and mounts installed Host modules through the same Harness runner used by direct user actions.
7. Terminal output, module views, approvals, and final results remain attached to the task.

### Workspace and task lifecycle

1. A workspace is created from a local directory or reopened from storage.
2. Rove discovers repository metadata, available commands, and active processes.
3. A task is created from a user request or a direct command.
4. The agent receives a bounded workspace context and selects existing services.
5. The task owns all child plugins, subscriptions, processes, and temporary files.
6. Stopping a task disposes its Fiber tree and releases owned resources.

### Terminal lifecycle

1. The renderer requests a terminal session.
2. The host creates a `node-pty` process with an explicit working directory and environment policy.
3. PTY output is streamed to `@xterm/xterm` through the protocol.
4. User input is sent directly to the PTY unless an explicit agent action is being executed.
5. Terminal sessions can outlive individual agent tasks, but must belong to a workspace and be disposed with that workspace.

### Dynamic plugin lifecycle

```text
request
  → generate manifest and source
  → compile-only Host body check
  → inspect and install proposed project files
  → retract the previous run, if any
  → evaluate with the Harness Host runner
  → mount a Cordis Fiber, waiting for missing services
  → observe events and views
  → reload, stop, or persist
```

The plugin manifest must identify:

- plugin name and version;
- source and provenance;
- required capabilities;
- workspace and task scope;
- exposed commands, services, events, and views;
- lifecycle and persistence behavior.

### Module mounting

Modules are the user-facing extension unit. A module manifest wraps one or more plugins and defines:

- module name, version, and provenance;
- dependencies and composition inputs;
- default scope: task, workspace, or project;
- configuration schema and defaults;
- required capabilities;
- commands, services, events, and views exposed after mounting.

The host must be able to mount a local module from a project directory, mount a generated module for one task, and unmount it without restarting Rove. A module that is not part of the built-in package set must have the same lifecycle and audit behavior as a built-in module.

## 5. Core domain objects

### Workspace

Represents a developer's durable working context. It includes a root location, environment metadata, terminal sessions, known capabilities, and user preferences.

### Task

Represents an active goal. It includes the request, plan, status, actions, events, approvals, and owned resources.

### Session

Represents the durable append-only event log for an interaction. It records user and assistant messages, model requests, tool calls, approvals, module lifecycle events, and committed results.

### Model profile

Represents the provider, model, endpoint, feature flags, and credential reference used by the built-in agent. The profile contains a reference to secure credential storage rather than a raw secret.

### Conversation

Represents the sidebar projection and control surface for one or more workspace tasks. It reads from session events and stores presentation preferences, task references, and model profile selection; it is not the source of truth for terminal, module, or plugin state.

### Module

Represents a user-facing extension that can be mounted into a task, workspace, or project. It includes its manifest, composition inputs, configuration, provenance, and the plugins it owns.

### Plugin

Represents a loaded capability. It includes its manifest, source revision, run ID, Fiber state, missing dependencies, and audit history.

### Service provider

Provides an operation such as reading files, running commands, or publishing views. Following Harness, operation policy belongs to the provider. `inject` describes service dependencies and manifest capability descriptions explain behavior; neither is a permission grant.

### Event

Represents a significant state change or action. Events should be structured enough to support live views, diagnostics, and future replay.

## 6. Security and trust model

Use the DeepSeek Harness Host design and retain its actual limits. The [port manifest](../packages/runtime/src/harness/README.md) identifies copied code and integration changes.

- Treat Host code as cooperative code running in the application process. The VM, guards, and Cordis effects do not confine hostile JavaScript.
- Keep Harness's guarded Context and service-return behavior, including optional service lookup and metadata-only tool introspection.
- Keep provider-owned policies for filesystem, shell, network, and credential operations. Rove's current terminal provider is local and has no OS sandbox; Harness's full provider graph has not been imported.
- Keep Host-only activation free of a separate runtime approval step. Rove's draft review protects project-file installation and is not an execution grant.
- Own timers, views, tool registrations, and subscriptions through Cordis effects. Await disposal without inventing a worker watchdog or forced-cleanup deadline.
- Record module provenance, lifecycle changes, agent actions, and file-installation review.
- Reuse Harness's corresponding providers and Client approval flow when adding those features; do not introduce another module isolation design.

## 7. Implementation phases

### Phase 0: repository foundation

Deliver:

- pnpm workspace and TypeScript configuration;
- package boundaries from the repository layout;
- formatting, linting, type checking, and unit test commands;
- minimal Electron shell and host bootstrap;
- initial protocol package;
- model profile storage and first-run configuration flow;
- initial sidebar conversation shell;
- documentation for local development.

Acceptance criteria:

- A fresh checkout can install and start the empty desktop shell with one documented command.
- Host and renderer exchange a versioned health message.
- A user can create a model profile without persisting the raw credential in renderer state or the SQLite database.
- Core packages can be built and type-checked independently.

### Phase 1: terminal workspace

Deliver:

- `node-pty` session manager;
- `@xterm/xterm` renderer with fit, resize, search, and Unicode support;
- terminal input/output protocol;
- workspace creation from a local directory;
- session cleanup and restart behavior.

Acceptance criteria:

- A user can open a repository, run an interactive shell, resize the terminal, and use common CLI programs.
- Closing a workspace does not leave owned PTY processes behind.
- The terminal remains usable when the agent service is unavailable.

### Phase 2: workspace context and agent loop

Deliver:

- repository and environment discovery;
- task model and task event stream;
- provider-neutral model adapter interface;
- built-in agent service connected to the selected model profile;
- sidebar conversation mapped to tasks;
- basic tools for files, Git, processes, and terminal actions;
- action preview, approval, cancellation, and audit records.

Acceptance criteria:

- A user can ask the agent to inspect a repository and explain its current state.
- The agent can perform a bounded multi-step task with visible actions.
- A sidebar message and a terminal-started task use the same task and event model.
- A user can cancel an active task and see all owned actions stop.

### Phase 3: controlled dynamic plugins

Deliver:

- public plugin manifest and SDK;
- module manifest, SDK, and mounting flow;
- plugin generation and validation pipeline;
- copied Harness Host evaluator and Context facade;
- Cordis dependency activation, plugin loading, and awaited Fiber disposal;
- module source inspection, run identity, and audit history.

Acceptance criteria:

- A generated plugin can subscribe to a permitted local event source and expose a task view.
- Stopping or reloading the plugin removes its listeners, timers, processes, and views.
- Missing injected services leave a module waiting; provider appearance activates it and provider removal cleans up its effects.
- Optional `ctx.get()` and declared property lookup match Harness; capability descriptions are not treated as permissions.
- A hand-written local module and an agent-generated module can both be mounted without changing the Rove core.

### Phase 4: live views and persistence

Deliver:

- task and plugin panels in the desktop UI;
- conversation history and task-linked agent events;
- structured logs and event timeline;
- SQLite persistence for workspaces, sessions, tasks, conversations, model profiles, and plugins;
- save, disable, update, and rollback for project plugins;
- module composition, forking, and project-local loading;
- headless CLI diagnostics.

Acceptance criteria:

- A user can close and reopen Rove without losing workspace and plugin metadata.
- A user can reopen a conversation and continue the associated task history.
- A temporary plugin can be saved into a project and loaded again.
- A user can inspect why a live view exists and which plugin owns it.
- A user can compose two local modules and mount the result into a workspace.

### Phase 5: open-source hardening

Deliver:

- cross-platform packaging and CI;
- crash and resource-leak diagnostics;
- documented plugin API and example plugins;
- integration of Harness operation providers where additional execution policies are needed;
- contributor guide and security policy.

Acceptance criteria:

- The first supported platforms have repeatable release builds.
- Example plugins can be built and run from a clean checkout.
- Security-sensitive behavior is documented and covered by regression tests.

## 8. Initial risks

### Native terminal dependencies

`node-pty` requires native builds and platform-specific packaging. CI must cover the supported operating systems early, and the desktop packaging workflow must rebuild native modules correctly.

### Cooperative Host execution

Harness's Host runtime does not isolate hostile code. Long-running plugin callbacks or non-cooperative cleanup can block the application. State this contract accurately and keep the copied behavior aligned with upstream.

### Protocol drift

The renderer and host will evolve independently. Protocol messages need explicit versions, compatibility checks, and useful error messages from the beginning.

### Agent reliability

Generating a plugin is not enough. The system must validate behavior, surface uncertainty, and make cleanup reliable even when the agent or plugin fails halfway through a task.

### Scope expansion

Remote infrastructure, dashboards, team sharing, and a marketplace are valuable extensions, but they must not delay the local terminal-to-plugin loop.

## 9. Out of scope for the first release

- Full IDE features such as editing, indexing, and language-server management.
- A hosted control plane or mandatory cloud account.
- A public plugin marketplace.
- Arbitrary untrusted remote plugins without platform sandboxing.
- Full support for every operating system and shell on day one.
- A requirement that users replace their existing terminal, shell, or CLI tools.

## 10. Definition of done for the first usable release

The first usable release is complete when a developer can:

1. Install and launch Rove locally.
2. Configure a model profile without putting credentials in plain text.
3. Open a repository and use a real interactive terminal.
4. Ask the built-in agent from the sidebar or terminal to inspect the repository and perform a bounded task.
5. Inspect and install generated module files, then run them through the Harness Host runner.
6. Observe the plugin's live output in the workspace.
7. Stop the task and verify that its resources are cleaned up.
8. Save a useful module to the project, load it again later, and compose it with another module.

