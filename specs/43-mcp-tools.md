# External MCP tools

**Status:** Implemented and verified on Linux with local model and MCP service fixtures in source and independently installed runtimes. LSP navigation is integrated separately in [Language-server navigation](44-lsp-navigation.md). Search providers are integrated in [Web search](45-web-search.md). External subagent providers are integrated in [External subagents](46-external-subagents.md). The wider [product plan](09-product-completion.md) remains active.

## Configuration and user workflow

Rove includes Harness's original MCP client as `@deepseek-ai/dsh-mcp-client`. No external server is enabled by default. In **Settings → Agent presets**, duplicate Workspace or Shell and open the copy's folder. Add one entry per server to its `agent.cordis.yml`, then select that preset in an empty conversation. The existing composition viewer shows the configuration; **Settings → Plugins → Plugin list** shows its mounted entries. Preset activation failures appear through the original chooser and retain the previous selection.

A local server uses the original stdio transport. Supply an installed executable and its arguments; installing that external program is separate from enabling the bridge. For example:

```yaml
- id: mcp-project
  name: '@deepseek-ai/dsh-mcp-client'
  config:
    serverName: project
    transport: stdio
    command: /absolute/path/to/node
    args: [/absolute/path/to/mcp-server.mjs]
    cwd: !!js ctx.roveLaunch.rootDir
    env:
      SERVICE_TOKEN: !!js process.env.SERVICE_TOKEN
    failOnStartupError: true
```

A remote server uses Streamable HTTP:

```yaml
- id: mcp-team
  name: '@deepseek-ai/dsh-mcp-client'
  config:
    serverName: team
    transport: streamable-http
    url: https://mcp.example.com/mcp
    headers:
      Authorization: !!js '`Bearer ${process.env.TEAM_MCP_TOKEN}`'
    toolCallTimeoutMs: 60000
    failOnStartupError: true
```

Environment expressions read the Host's launch environment. Configure only values the selected server requires. The original stdio transport scrubs ambient credential-shaped variables before merging the explicit `env`. There is no additional MCP credential store or OAuth login flow. To make a connection optional, use the upstream default `failOnStartupError: false`; initial failures are logged and follow its reconnect policy instead of refusing preset activation. Loader **Running** describes plugin activation, not remote server health.

Tools appear under stable names such as `mcp__team__search`, with the server's descriptions and schemas. Calls and failures use the original tool history and expandable result rows. **Cancel task** forwards cancellation through the original tool runtime. Supported image results use the existing attachment store and model capability checks; durable history can reconstruct them after restart. MCP resources, prompts and task-required execution are not supported by this upstream bridge.

## Scope and lifetime

The bridge registers in its original Cordis scope. Putting it in a preset keeps its tools out of other compositions. Sessions using the same standing preset generation share its connection; different generations or copied presets have separate connections and can reuse a server namespace. A duplicate `serverName` in one scope is refused. Editing `agent.cordis.yml` creates a new generation for subsequent sessions, while existing sessions retain their original composition. Removing a preset does not terminate existing sessions that still use it. Workspace Host shutdown closes its MCP connections and owned stdio children.

To make a server application-wide deliberately, insert its entry through an explicit Host profile patch instead. That gives all Agent compositions access to its tools. Preset entries are the documented default for keeping capability choices local. External tools retain their server's own authorization and operation semantics; Rove's filesystem/shell permission presets do not convert arbitrary MCP operations into read-only calls.

## Original machinery and limits

The importer copies the complete `packages/mcp/mcp-client` package at the pinned Harness revision, including source, emitted artifacts and declarations, with their original package identities. The runtime dependency includes it in the independently installed desktop closure. There is no replacement transport, supervisor, tool registry or RPC layer.

A delayed MCP connection exposed a preset-selection race: the chooser displayed the staged choice before mounting finished, while a first prompt could run with the old tools. Rove's native composer now consumes the original chooser's `busy` state, shows **Preparing agent preset…**, and retains editable drafts while button and keyboard submission wait. A checked import correction wraps the original preset swap and selection record in the Agent's existing `runMaintenance` operation. Prompts admitted through another caller wait in the original inbox until the composition commits. Started-session checks and failed-mount rollback are unchanged; no new queue or locking service is added.

Original behavior includes stable tool-name normalization, paginated discovery, list-change notifications, atomic tool generations, output-schema handling, cancellation, image admission, and stdio reconnect with bounded exponential backoff. Tool-call timeout defaults to 60 seconds. `reconnect` accepts `enabled`, `initialDelayMs` (500), `maxDelayMs` (30,000), and `maxAttempts` (10). Exhausting its retry budget withdraws the tools; reload the plugin or restart the Host to retry. Setting `reconnect.enabled: false` retains registered tools after disconnect, but calls fail until reload. Streamable HTTP failures follow the SDK's per-request recovery; they do not use the stdio process respawn path.

Startup and discovery retain the SDK's 60-second request default; the bridge exposes no separate connection/discovery timeout. A slow server can delay preset activation and shutdown. Plain configuration-file authoring, the original preset UI and Host diagnostics are used; a dedicated MCP server editor and health dashboard are not supplied by the original package or this integration. The wider [product plan](09-product-completion.md) remains active.

## Verification

`packages/runtime/test/mcp.test.ts` uses real MCP SDK stdio and HTTP servers, the composed AgentLoop, local streaming model responses and canonical persistence. It verifies actual tool requests/results, scoped discovery, same namespaces in different presets, raw dotted names, environment scrubbing with explicit overrides, failure results, cancellation over both transports, timeout, list notifications, crash/reconnect, failed activation retaining the previous preset, authenticated HTTP, image admission and desktop/standalone restart reconstruction. A held discovery request verifies prompt admission during preset activation: no model request runs before release, the first request contains the selected tools, and the selection record precedes the first turn. Runtime shutdown checks that every observed stdio process has exited.

`tests/mcp-scenarios.ts` runs the same desktop workflow in source and independently installed modes: duplicate and edit a preset, surface a failed MCP activation, retain a draft during delayed discovery, select a working composition, invoke both transports, expand success/failure cards, cancel an external call, inspect mounted plugins, restart and continue history, and select Shell without MCP tools. Its external service fixtures use the real SDK, while model responses are scripted. Screenshot review also exposed native global button widths displacing the original inventory preset switcher; Rove's default button sizing no longer overrides that layout. The scenario checks that the switcher fits inside Settings and opens the real plugin details.

Milestone validation passed `pnpm typecheck`, production builds, generated API verification, all 3,694 imported source/artifact/manifest hashes and 148 tests: 136 runtime, two CLI and ten desktop Host tests. Nine distinct source Electron scenarios passed across the final focused runs, covering MCP, presets, three attachment flows, queued input, Skills and two plugin-settings flows. Three installed-runtime Electron scenarios passed for MCP, presets and actual package installation/update/incompatible-update recovery/removal/restart. The source inventory screenshot was visually reviewed. These checks do not establish live third-party service reliability, live-model authoring quality or non-Linux support.

After the native sizing correction, a fresh 162-package offline runtime was prepared and the strengthened managed MCP scenario passed again, including the visible preset switcher, expanded plugin status and process cleanup. Local links were checked in 49 documents.
