# Harness dynamic module runtime

**Status:** Implemented from DeepSeek Harness's Host dynamic-plugin path. Source locations, revision, licenses, and integration adaptations are recorded in [the port manifest](../packages/runtime/src/harness/README.md).

Project modules and temporary packages use the same complete upstream Host runner, registry, model-facing tools, and actual AgentLoop. The former local evaluator/guard/lifecycle copies have been removed; compile-only checks and status helpers import original build artifacts. Their versioning, source-saving workflow, and integration limits are documented in [Temporary plugins](12-temporary-plugins.md).

## Source and execution

A project entry is `index.js`, containing the body of an async function. It returns a Cordis plugin function or an object with `apply(ctx)`. This is Harness's source format: plain JavaScript, no `import`, `export default`, JSX, or TypeScript. Compile-only prechecking does not execute the body; plugin shape is checked at activation.

The Host body evaluates in a fresh `node:vm` context in the runtime process (a shared upstream-Node Host in the desktop). `vmTimeoutMs` defaults to 5000 and is configurable through `createRoveRuntime({ modules: { vmTimeoutMs } })`. It bounds only synchronous body evaluation. Plugin application, asynchronous work, event callbacks, and disposal are cooperative and have no separate preemption mechanism.

The copied sandbox provides package-tagged `console`, `harness` helpers, `btoa`, `atob`, `TextEncoder`, and `TextDecoder`. `process` and `Buffer` are absent; callable traps redirect `require`, direct `fetch`, and Node timers toward Cordis services. The upstream cross-realm patch allows VM `instanceof` to recognize host values passed by services without modifying host constructors.

## Context and services

The copied facade exposes `effect`, `on`, `once`, `provide`, optional `get`, and the Cordis timer helpers. Service property access requires a declaration in `inject`. `ctx.get(name)` deliberately allows optional lookup without an injection declaration. Missing required services leave the plugin waiting; Cordis activates or suspends it as providers appear or disappear. Context-valued service returns and framework plumbing such as `root`, `fiber`, `registry`, and `plugin` are withheld.

These are dependency and lifecycle rules, not permissions. Manifest capability descriptions are informational. The VM and its host helper functions follow Harness's cooperative trust stance and are not a security boundary.

Rove currently composes its workspace, terminal, system-metrics, view, and timer services, together with Harness's sandboxed filesystem and shell providers, subprocess, tool runtime, system-prompt registry, tool-call timeout policy, file/search tools, jobs, spill storage, shell environment, and public Web fetch. See [Development tools and background tasks](16-development-tools-and-jobs.md). The imported timer implementation owns callbacks, promise waits, iterators, throttles, and debounces as Fiber effects. Dynamic tools use the complete Harness `harness.defineTool`/`registerTool` contract, including parameter validation, canonical output schemas, rendering, and presentation metadata; introspection returns metadata rather than another tool's executor. `harness.handle` registers run-local methods with lossless JSON results, and calls must identify the current run. See [Tools and prompt contributions](11-tools-and-prompts.md) for the mounted contract and remaining agent/UI integration.

Filesystem, web, shell execution policies, credentials, and approvals belong to their respective providers, as in Harness. The default filesystem and shell tool paths now use the original sandbox policy, approval and permission providers; see [Operation permissions](33-operation-permissions.md). Trusted low-level subprocess access remains available to cooperative plugins. See [Execution providers](10-execution-providers.md) for command ownership and cancellation. Generic trap messages may name Harness services absent from the Rove composition; `module_api` describes the services actually available.

## Activation and disposal

Dynamic Host plugins mount under a `cordis-dynamic` Fiber group. Each run records its source revision and run ID. Reload retracts the prior run before evaluating the replacement, matching Harness. A failed replacement stays failed; it does not preserve an earlier running instance. Source backups remain part of Rove's file-installation workflow.

Stop removes run handlers and awaits `fiber.dispose()`. Timers, views, tool registrations, event listeners, and other registered effects unwind with their owner. There is no per-module worker, heartbeat, heap quota, force-kill action, capability IPC, or persisted permission grant. A plugin must cooperate with asynchronous cancellation and cleanup; a JavaScript loop outside the initial VM evaluation can block the host.

Host-only activation has no separate runtime approval, matching Harness. `module_run`, Enable, and Reload run installed source directly. Draft installation still uses the existing review/digest workflow because it changes project files. Review is not represented as a capability grant. Custom project files are discovered as `available` without being executed on application startup; unchanged templates may restore, and disabled modules stay disabled.

The desktop also mounts Harness's original Client runner, module loader, Slots renderer, Connection, and Remote runtime. Temporary packages can render interactive React components in `rove.workspace` and call their own Host handlers. The upstream approval, update, render-feedback, and disposal paths apply unchanged; Electron carries the existing protocol over IPC. See [Client plugins](13-client-plugins.md) for the composition, verification, and remaining limits. Project files can retain Host and Client halves; see [Saved plugin packages](14-saved-plugin-packages.md).

## Migration

Replace old `index.mjs`/ESM entries with `index.js` Host bodies and change `export default` to `return`. Replace ambient timers with `ctx.interval`/`ctx.timeout` and declare `timer`. Use composed services rather than imports. Existing files are never rewritten automatically. The former per-module permission labels, approval cache, revoke command, and process controls have no runtime authority.

## Verification

Runtime tests exercise compile-only checking, synchronous VM timeout, sandbox globals, shared-host execution, cross-realm values, optional service lookup, Context return guards, missing-provider activation, Fiber-owned timers/views/tools, run-local handlers, replacement failure, direct Host activation, and awaited cleanup. Desktop tests exercise real PTY input/output, module creation, source installation, restart behavior, synchronous evaluation failure, ordinary stop, and agent cancellation. These checks do not establish hostile-code confinement.
