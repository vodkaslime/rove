# Execution providers

Rove composes DeepSeek Harness's local subprocess and sandboxed filesystem/shell implementations. Their source and runtime artifacts are imported at the revision recorded in `vendor/harness-import.json`, with package-name substitutions and the documented terminal adaptations below. The import includes their dependency closure; importing a library does not mount every service it contains. `node scripts/verify-harness.mjs` verifies the recorded source and artifact hashes.

## Foreground commands

`ctx.terminal.run(command, args, options)` executes argv through `ctx.subprocess`. A Cordis effect owns the command: plugin unload aborts and terminates it and awaits the provider-managed range. Normal settlement also releases the command's effect and stops remaining descendants in that range. Long-running background work should use the shell/background-job interfaces instead of detaching a foreground command.

Options accept `cwd`, `env`, `signal`, and `timeoutMs`. Results include `code`, `stdout`, `stderr`, `signal`, `timedOut`, `aborted`, `truncated`, and optional spill paths. A nonzero exit, timeout, or cancellation after spawn is a result; a pre-aborted request or infrastructure failure rejects. This is a trusted app/plugin API. The former `terminal_run` model tool is removed; agent commands use the original shell tools and operation policies.

The application configures defaults through `createRoveRuntime({ terminal: ... })`: command timeout 120 seconds, maximum timeout 600 seconds, per-stream retained output 64 KiB, complete-stream spill cap 8 MiB, and termination grace 500 ms. Harness supplies timeout fusion, bounded output, process-range selection, termination escalation, credential scrubbing, and quiescence. Explicit environment entries are forwarded deliberately. Spilled output remains available at the returned path for recovery.

Host JavaScript runs cooperatively in the runtime process; the desktop now launches that composition in the same upstream-Node Host arrangement as Harness. Command process management does not change the Host runner's trust model. Linux uses Harness's user-systemd managed scope when available, with its documented process-group fallback; Windows and macOS retain upstream provider behavior. Low-level subprocess calls impose no file/network policy. The separately composed filesystem and shell providers enforce the original operation policy; they do not confine arbitrary Host plugins. Cross-platform release evidence remains pending.

## Filesystem and shell

`ctx.fs` is Harness's `SandboxedFileSystem`, inheriting `LocalFileSystem`. It resolves targets relative to the workspace, reads text/bytes and directory entries, performs atomic writes and literal edits, and supports optional version guards. Writes use the original per-call sandbox policy with its deployment fallback; reads retain upstream behavior.

`ctx.shell` is Harness's `SandboxBashExecutor` (the original PowerShell sandbox provider on Windows), inheriting local process mechanics. `resolve()` produces a complete execution spec, `run()` returns bounded foreground output and exit facts, and `start()` exposes a background process handle. Plugin authors own a background handle through a Cordis effect that calls `kill()` and awaits `done`. The original jobs registry and model tools are mounted; see [Development tools and background tasks](16-development-tools-and-jobs.md). The platform shell and an effective original confinement backend must be available; unavailable confinement fails closed. See [Operation permissions](33-operation-permissions.md).

Interactive desktop PTYs now use the original subprocess provider's `spawnTerminal` primitive beneath xterm. The imported terminal interface adds a `term` spawn option and direct node-pty `resize` operation for display consumers. A Linux cleanup correction follows successful final SIGKILL with a nonblocking stop of the exact owned systemd scope; early launcher cancellation can otherwise leave an empty scope marked active indefinitely. The original manager observation still determines quiescence. These adaptations are applied to source and emitted artifacts together. Terminals support retained tabs, nested splits, drag/keyboard docking, naming, exit/restart, and page-owned startup cancellation; see [Terminal workspace](19-terminal-workspace.md). Exhaustive interactive descendant cleanup and cross-platform qualification remain tracked in the product plan.

## Verification

`packages/runtime/test/processes.test.ts` exercises real stdout/stderr and nonzero exits, spill recovery, a real timeout, pre-dispatch cancellation, cancellation of a live parent and TERM-resistant child on POSIX, module-owned command disposal, runtime shutdown, and a simulated model consuming a real command result. Provider integration tests cover atomic filesystem edits, stale-version refusal, and a dynamic Host plugin using both filesystem and shell services.
