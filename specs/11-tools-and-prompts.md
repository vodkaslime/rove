# Tools and prompt contributions

## Implementation

Rove imports the unchanged Harness ToolRuntime, SystemPrompt, tool-call timeout policy, and their dependency closure at the revision recorded in `vendor/harness-import.json`. The Host guard is the complete upstream file with their original package identities. Rove does not maintain a separate dynamic-tool schema implementation.

The app mounts `tools` and `systemPrompt`. App-specific module tools use Harness's `defineTool`; their existing DTOs are materialized to JSON at the adapter. Dynamic plugins use the upstream `harness.defineTool` and `harness.registerTool` helpers, which require lossless JSON. Their parameters are an implicit open property map with per-property `required: true`; outputs declare the value schema and a content renderer. Nested/output object schemas declare `additionalProperties` explicitly. A successful executor returns the canonical value, not content blocks or a ToolResult envelope.

Harness owns registration effects, input and output validation, pre-execute policy, monotonic guards, around-dispatch hooks, post-execute policy, final-result observation, scope visibility, and metadata projection. `timeoutMs` uses the imported cooperative timeout policy: abort reaches the body, cleanup settles, then the timeout result is returned. It does not abandon or force-kill work.

[Agent presets](42-agent-presets.md) now own model-facing consumers and Rove prompt contributions. The shared registries stay on the Host. Each Agent sees its original scoped tool/prompt view; Rove's app tool facade also passes the selected or initiating Agent when listing or executing tools.

[External MCP tools](43-mcp-tools.md) use the original MCP bridge to register server tools in their configured preset scope. The bridge retains canonical protocol results, output validation, cancellation, list-change updates and durable image projection. It is available in the installed runtime, with no external server enabled by default.

[Language-server navigation](44-lsp-navigation.md) composes the original LSP service, stdio provider and preset-local tool for definitions, references, implementations and hover queries. Server programs require explicit Host configuration; the original tool retains scope, bounded output and cancellation.

## Model requests and logs

Each model step assembles the current system-prompt sections, variables, runtime contexts, and tool schemas. A module can therefore contribute a tool or prompt section during a call and affect the next request. Disposing its Fiber removes the registrations. Rove's own instructions and workspace state use the same registry.

Before sending a request, the app appends `model/request` with the Harness provider-neutral messages, model, tools, endpoint, and request options. The unchanged pi-ai adapter converts these to provider wire messages and schemas. Credential headers are excluded. Tool completion events retain canonical values, rendered content, structured error information, and presentation metadata. The model receives rendered tool content, and deferred contexts are appended after their tool's result. Canonical Harness session events own recovery; display logs are rebuildable projections. [Durable session recovery](17-durable-session-recovery.md) and [Conversations](20-conversations-and-live-sessions.md) describe reopening and switching.

## Application integration and limits

- The app uses the actual Harness AgentLoop, history projection, hooks, streaming consumption, cancellation, and pi-ai model adapter. File/search/Bash/job tools and public web_fetch are mounted. Original automatic/manual compaction, token metering and tool-result pruning are integrated in [Context compaction](36-context-compaction.md). Ordinary image/file input is integrated in [Attachments](41-attachments.md); original provider configuration and search result presentation are integrated in [Web search](45-web-search.md).
- Harness session/agent scopes are active. Temporary definitions are session-owned; Host effects remain global unless the plugin scopes them. The desktop retains live conversations within one workspace Host and replaces that Host when switching local workspaces. Concurrent workspace windows and remote projects remain pending.
- Tool presentation metadata and original display descriptors are recorded. The original Conversation/Chat and Trajectory assembly owns streaming history and Tool dispatch; see [Workflows and Conversation](40-workflows-and-conversation.md). Tool-view extension slots, Cordis cards and plugin-reference completion are integrated. Subagent attachment intake and broader layout polish remain pending.
- `module_api` remains the project-authoring guide. Upstream Host inspection and the temporary registry are mounted, with a generated Rove live-service provider. The desktop Client runner provides live slot inspection. The original theme service and live token inspection are available in the desktop. See [Temporary plugins](12-temporary-plugins.md) and [Client plugins](13-client-plugins.md).

## Verification

`test/harness-tools.test.ts` exercises invalid input without body execution, invalid output, rendered results and metadata, policy/guard denial, around/post/observer hooks, cooperative timeout cleanup, scoped visibility/shadowing/disposal, and a generated Host plugin contributing to successive simulated-model requests. It checks request/result logging, credential-header exclusion, and removal on stop. Existing module, cancellation, process, and desktop tests cover the surrounding app workflows. These simulated-model checks do not establish real-provider generation quality.

The foundation composition, presentation adapter, desktop Node Host, and integration evidence are detailed in [Development tools and background tasks](16-development-tools-and-jobs.md).
