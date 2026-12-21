# Development tools and background tasks

## User behavior

The workspace agent can read, write, edit, and search project files; execute Bash commands; fetch public HTTP documentation; and start, collect, and stop background commands. The desktop task history keeps each call beside the conversation that caused it. Expand a call to inspect numbered file content, an applied diff, grouped search results, command output and exit status, or a web retrieval summary. Raw arguments and rendered output remain available under Call details. Reading older history does not force the viewport back to the latest event.

Background tasks appear below the task history, with their original label, id, status, and producer detail. Stop requests termination; the row remains stopping until the producer settles. Completed and failed rows remain inspectable for the application lifetime. Viewing these rows never consumes output. The agent collects output with `job_output`; its recorded result is visible in the task history.

The visible interactive terminal is a separate PTY. Model Bash commands do not inherit its shell variables or change its working directory.

File and shell tools now use the original per-session operation policies and approval flow. See [Operation permissions](33-operation-permissions.md).

## Original Harness composition

`packages/runtime/config/base.cordis.patch.yml` mounts the imported filesystem tool suite, filesystem observation policy, ripgrep search tools, local spill store, shell environment registry, local job registry, job tools, Bash tool, WebRuntime, public HTTP fetch provider, and web tools. Their source and built artifacts are unchanged except for package names, at the revision in `vendor/harness-import.json`.

File observations belong to the actual agent session. Editing an existing file requires an observation; a new write is create-if-absent, and observed replacements compare the recorded version. An external change causes refusal instead of an overwrite. These are Harness's provider mutation rules. Direct plugin filesystem operations retain their explicit intent/version arguments.

Search uses packaged `@vscode/ripgrep` through the original subprocess provider, with the agent session cwd matching the local filesystem root. `sampleOverCapGlobResults` is explicitly false, matching the upstream base composition. Inline results and presentation metadata retain their upstream limits. Complete over-cap formatted results are saved by the original spill provider under `.rove/spill`, with the original owner-only file creation and age-based retention.

Bash uses the original shell environment registry, with `DSH_HOME` configured to this workspace's `.rove` directory. Existing `DSH_*` variable names remain the upstream protocol. The original job registry owns identity, output cursors, ownership checks, status, completion, and teardown. The default completion delivery remains wakeup, including its three-consecutive-wake limit and reset on human input. Rove does not maintain a second job state machine. Application Stop calls the original registry, records the user action, and injects a notice through the agent's logged inbox without opening an unsolicited turn.

The public HTTP provider retains its original address, redirect, timeout, and response-size policies. Only `web_fetch` is enabled: no search provider is configured. The original `read_image` tool mounts when a composed attachment store is available, including the desktop. Base CLI composition does not supply that store.

## Presentation

The application records each definition's original `presentCall` and `presentResult` descriptors with its existing action projection. The model still receives the original tool content; presentation adds no model input. Tool presentation exceptions do not change tool execution outcomes. Completed descriptors survive plugin removal and remain in the JSONL log.

The desktop uses Harness's original ReadBlock, DiffBlock, SearchBlock, TerminalBlock, WebBlock, and MarkdownText primitives, with English labels. A malformed optional display falls back to raw output. Nonzero command exit codes remain visible even when the tool itself successfully reports that command result. Search cards retain the original truncated/total fields. The original assembler now projects canonical tool events for extensible tool-view slots and Cordis business-view cards; the complete conversation assembly remains pending. See [Plugin cards and business views](22-plugin-cards-and-business-views.md) and [Plugin references](21-plugin-input-and-client-scopes.md).

## Desktop Node Host

The desktop follows Harness's application process design: Electron owns the window and preload, while one upstream Node process hosts the Rove composition. All Host plugins share that process and the original cooperative runtime. This is not per-plugin isolation.

`vendor/harness-desktop` imports the original DesktopHostProcess, both framed-pipe codecs, and the Host transport lifecycle. Framing, byte backpressure, request cancellation, shutdown, and process-exit handling remain upstream code. The adaptations select Rove's child entry and substitute `createAppHost` for Harness profile/Web boot. Rove routes its existing application calls and notifications over this carrier; the existing Gateway, Connection, Remote, and Client-runner protocol still handle plugin calls. No listening socket is opened.

Using upstream Node is required because Harness's private subprocess runner launches through `process.execPath`. Running the composition inside Electron would launch an Electron process as that helper. The development launcher passes its Node executable through `ROVE_NODE_BINARY`; direct development Electron launches fall back to Node on PATH. Packaged builds must supply a bundled upstream Node executable at the documented resource path; packaging remains pending.

## Verification and limits

`packages/runtime/test/foundation.test.ts` exercises read-before-edit, create-if-absent and stale-write refusal, packaged ripgrep, over-cap spill recovery, command exits, foreground cancellation, background output cursor preservation, ownership refusal, user Stop, job completion waking the actual AgentLoop, descendant cleanup during shutdown, original HTTP transport conversion/cancellation, and retained/failing tool presenters. HTTP tests first verify production loopback refusal, then inject a local fixture resolver into the original provider for transport tests; production address checks are unchanged.

`tests/foundation-desktop.spec.ts` uses real Electron, the copied Node Host carrier, and a local streamed model fixture. It edits a real file, searches it, executes a nonzero command, expands original result components, starts and stops a background process, and verifies that UI refreshes did not consume the agent's output. Screenshots are `.artifacts/rove-development-tools.png` and `.artifacts/rove-background-tasks.png`. The existing desktop suite verifies plugin approvals, page reload, source saving/reopening, theme/settings, PTYs, and cancellation through the same Node Host.

Sessions now support explicit restart resume through [Durable session recovery](17-durable-session-recovery.md). Background jobs are not reopened after process restart. Token metering, compaction and desktop attachment intake are now integrated. Original search providers and configuration are integrated in [Web search](45-web-search.md). Full Harness tool/plugin coverage and release validation on Windows/macOS remain in the product completion plan. These local-model fixtures prove integration behavior, not live-model generation quality.

The combined runtime regression has 66 passing tests, and the real Electron regression has 8 passing scenarios. Type checks, production builds, API-catalog verification, and 1,336 imported source/artifact hashes pass. The generated API was also checked from a separate temporary checkout path.
