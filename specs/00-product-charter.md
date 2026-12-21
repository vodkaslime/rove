# Product charter

## One-line definition

Rove is an agentic workspace with the terminal as its primary interface. It gives developers the freedom to create, compose, mount, and remove capabilities around the work they are doing right now.

## The problem

Developers move constantly between code, terminals, processes, logs, documentation, remote environments, and one-off scripts. Each tool may be useful, but the context between them is fragmented:

- A temporary need often requires a hand-written script, a custom monitor, or a chain of unrelated CLIs.
- AI assistants usually complete one exchange or one command sequence instead of continuously observing a changing work environment.
- Useful scripts and dashboards rarely make the transition from temporary artifact to maintainable project capability.
- Users cannot easily tell what an agent can see, which permissions it has, or which background resources it has left behind.

Rove turns this integration work into runtime capabilities. The user can write a module, combine existing modules, or ask an agent to generate one. The module can be mounted into a task or workspace without changing the core application. The user can inspect, edit, disable, remove, and save the capability to the project.

## Product shape

The application ships with a default agent runtime bundle rather than requiring users to assemble one before they can start. That bundle is still composed of replaceable Cordis services and plugins; “built-in” describes the default distribution, not a privileged execution path. During setup, the app asks for a model provider, model, endpoint, and credential. The configuration can come from a local profile or environment variables, and credentials must be kept in the operating system's secure storage when the app persists them.

The agent is controlled through a sidebar conversation, but the conversation is not the product's main work surface. A chat message creates or updates a task; the task acts through terminal sessions, workspace services, and mounted modules. The sidebar shows the agent's plan, approvals, actions, plugin changes, and results so the user can understand and control work that happens elsewhere in the workspace.

## Core value

### From intent to a working capability

Users describe goals rather than tool combinations. Rove turns requests such as “keep an eye on this service,” “assemble the context for this release,” or “classify failing tests as they arrive” into executable workflows and views.

### A workspace that users can extend freely

Rove is an open module runtime rather than a fixed list of built-in features. A developer can create a module for a personal workflow, mount it for a single task, compose it with existing modules, or commit it to a project. Agents can create the same kind of module, but they do not own the module or hide how it works.

### Preserve the working context

Rove keeps the repository, terminals, processes, file changes, agent tasks, and user decisions in one workspace. Every agent action is grounded in the current state of the work rather than an isolated chat message.

### Capabilities can grow and be withdrawn

Temporary plugins can be created immediately, updated while running, and fully removed when the task ends. Capabilities that prove useful can be saved, tested, reviewed, and shared.

### Keep people in control

Rove must make it clear what the agent will access, what it will do, how long it will run, and how to stop it. Automation should reduce repetitive work without hiding behavior.

## Target users

The first phase serves developers who work primarily through the terminal, especially backend, full-stack, infrastructure, and tooling developers who regularly coordinate code, processes, and development environments.

The long-term product is not tied to one technology stack. Any task that needs multiple tools connected, state observed over time, or a temporary capability created is within Rove's scope. The module system is open-ended: Rove should not require a central registry or a product release before a developer can add a local capability.

## Success criteria

Rove is successful when users feel that:

1. They can describe the work they are trying to accomplish instead of first searching for the right tool.
2. The agent understands their repository and environment and can follow changes over time.
3. New capabilities appear quickly, while every important step remains inspectable, stoppable, and reusable.
4. They can keep using familiar shells and CLIs instead of moving into a closed chat workflow.
5. They can make Rove fit their work without waiting for the core project to support every workflow.
6. They can configure a model once and use the built-in agent to create and operate workspace capabilities through the same controlled runtime.

