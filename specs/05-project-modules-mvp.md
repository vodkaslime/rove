# Global modules: MVP contract

**Status:** Implemented for Harness Host/Client packages and application-owned templates. See [Saved plugin packages](14-saved-plugin-packages.md) for version 2, promotion, and shared runtime identity.

Custom agent-written source now uses the [source draft workflow](06-agent-module-authoring.md). This document describes the underlying installed module format and lifecycle.

[Cross-workspace runtime ownership](85-workspace-ownership.md) describes per-directory live runs, original Session ownership and explicit view publication for shared Host callbacks. Module source is now application-global; workspace switching changes the active run context, not module availability.

## User workflow

Create a module through **Modules** in the desktop topbar, through the CLI, or through the agent's `module_create` tool. The desktop's Modules panel starts collapsed; running views open beside the terminal. Each module has editable files under the application data home:

```text
<data-home>/
  modules/
    laptop-stats/
      module.json
      index.js
  module-state.json
  sessions/
    session-<uuid>.jsonl
```

`module.json` is a versioned definition. `index.js` contains an async function body returning a Cordis function or object plugin. Rove uses DeepSeek Harness's Host runner to evaluate it in `node:vm` and mount a Fiber under the host's `cordis-dynamic` group. The registry returns serializable metadata, including the run ID, source revision, and missing dependencies; plugin functions and Fibers never cross renderer IPC or enter the session log. See [Harness dynamic module runtime](08-harness-runtime.md).

## Manifest version 1

```json
{
  "schemaVersion": 1,
  "name": "laptop-stats",
  "version": "0.1.0",
  "description": "Local machine overview",
  "entry": "index.js",
  "scope": "global",
  "source": "generated",
  "capabilities": ["view.publish", "system.metrics", "timer"],
  "template": "system-metrics",
  "icon": "activity"
}
```

Names contain 2–49 lowercase letters, digits, or hyphens and must match their directory. `workspace-inspector` is reserved. Version 1 supports the global catalog and a single `index.js` entry. Directory traversal, symlink module directories or entry files, oversized source files, and duplicate creation are rejected. Reviewed source drafts can update existing modules after checking the original file digest. A partially written or invalid module is reported in the inventory without loading its code.

The `template` field is optional. `source` records local or generated provenance. Capability declarations describe behavior; they are **not permission enforcement** for trusted local JavaScript in this release.

`icon` is an optional short lowercase semantic ID. The desktop maps known IDs to local icons (`terminal`, `editor`, `mail`, `note`, `activity`, and others); unknown IDs use a generic module icon. It is presentation metadata only and cannot load markup, URLs, or code. Built-in modules ship with their own IDs, while older manifests remain valid through the generic fallback.

## Real template behavior

| Template | Behavior |
| --- | --- |
| `note` | Displays the description as text in a workspace card. |
| `system-metrics` | Updates memory usage, total memory, one-minute load average, and system uptime every second. |

The agent chooses a template and supplies its name and description. It cannot pass arbitrary source code into `module_create`; custom source goes through `module_propose` and explicit draft review instead. Template descriptions are encoded as data. A note about watching tests does not implement a test watcher; the tool schema and standalone CLI preview response make this distinction explicit.

The no-model preview recognizes a small English command pattern and creates notes. It is a deterministic demo, not local model inference. A configured model can choose either supported template through tool calls.

## Lifecycle and persistence

States are `starting`, `waiting`, `awaiting-approval`, `active`, `disabled`, `available`, and `error`.

- Creation writes source files and mounts the module. Duplicate creation fails without overwriting files.
- Disable disposes the Fiber, removes its view, and records the disabled name in `module-state.json`. Files remain editable. The old `module_remove` tool now means disable, not delete.
- Enable, reload, and `module_run` delegate to the Harness registry. Host-only code runs directly. Desktop Client activation uses the original user-run API; agent-requested Client activation follows the original approval flow.
- Missing injected services leave a module waiting. Cordis activates it when the providers appear and disposes its effects when they disappear.
- Startup restores enabled, byte-for-byte unchanged application templates. Disabled modules remain stopped. Other saved code in the global catalog is discovered as `available` without execution.
- Inspect shows the manifest, source, and a SHA-256 digest. A caller can supply that digest when running source; changed files then reject that request. This file identity check does not create a runtime permission grant.
- Invalid modules are visible in the inventory. Their failure does not prevent valid modules from loading.

The source and capability set of a template must match the installed application's template exactly to qualify for automatic activation. A manifest claiming `source: generated` or a template name is insufficient. There is no trust grant in repository-controlled files.

Module mutations are serialized. After compile-only prechecking, reload retracts the current run and evaluates its replacement, matching Harness. An evaluation or activation failure leaves the module failed and the old run removed. Stop awaits ordinary Fiber disposal. Full transactional rollback and multi-file dependencies are later work.

## Views and events

Plugins inject `moduleViews` and publish `{ module, title, text, values }`, optionally passing an absolute workspace directory as the second argument. The service adds an update time and emits `module/views(views, rootDir)` for the changed directory. Shared Host callbacks without an Agent initiator should supply that directory explicitly; the default binds the Fiber's first calling workspace, or the launch workspace for an agentless first publication. The desktop renders text and metric values from the selected workspace using React. Views disappear with the owning module's cleanup. The sample in `examples/modules/workspace-clock` demonstrates `ctx.effect` cleanup of a timer and view.

Mount, disable, and discovery failures are durable session events. High-frequency metric samples are transient and do not grow the JSONL log. The chat sidebar reads committed user and assistant messages from the same session log.

## Trust boundary and remaining work

Application templates and custom modules follow Harness's cooperative Host trust model. They execute in the application process; the VM, Context facade, and Fiber are not security boundaries. `inject` declares dependencies, optional `ctx.get()` remains available, and operation policies belong to service providers. The default VM timeout bounds synchronous body evaluation only. Saved and temporary Client code uses the original Harness Client runner in the desktop. See [Harness dynamic module runtime](08-harness-runtime.md) for the upstream behavior and integration limits.

Custom source generation, the Harness Host runner, Fiber-owned views and timers, and agent cancellation are implemented. Additional Harness providers, dependency bundles, complete task ownership, automatic rollback, and broader workspace/task persistence remain future work. Desktop model-profile persistence is implemented in [Model profiles and credentials](18-model-profiles-and-credentials.md). Execution-policy extensions should reuse Harness's providers and conventions.

## Acceptance checks

- Create a metrics module, observe changing output, disable it, and verify no timer output returns.
- Restart Rove: notes restore and disabled metrics stay stopped.
- Edit source, inspect and load the reviewed digest; reject stale digests and never execute edits merely by opening a repository.
- Keep serializable registry and event results across Electron IPC.
- Verify malformed manifests, reserved names, traversal, symlinks, duplicate creation, and failed plugin startup.
