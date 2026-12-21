# Language-server navigation

**Status:** Implemented and verified on Linux with an actual TypeScript language server, local model/protocol fixtures and source/independently installed Electron workflows. The wider [product plan](09-product-completion.md) remains active.

## Configuration

Rove includes the original `lsp`, `lsp-stdio` and `tool-lsp` packages. The base Host mounts only the shared `lsp` service. No language server starts and no model-facing LSP tool appears until explicitly configured. Install the language server separately, then select a Host patch through `ROVE_CONFIG_PATCH=/absolute/path/language-servers.patch.yml`:

```yaml
- insert:
    - id: language-servers
      name: '@deepseek-ai/dsh-lsp-stdio'
      config:
        servers:
          typescript:
            command: /absolute/path/to/typescript-language-server
            args: [--stdio]
            extensionToLanguage:
              .ts: typescript
              .tsx: typescriptreact
            initializationOptions:
              tsserver:
                path: /absolute/path/to/typescript/lib/tsserver.js
```

The absolute TypeScript path makes the server independent of a project's own dependencies. Other language servers can use their own commands, extension mapping, initialization options and static configuration. Their compatibility must be verified separately. Executable lookup and invalid configuration fail at Host startup through the existing error screen; repair the patch and choose **Retry**. Actual server processes start on the first matching query. **Settings → Plugins → Plugin list** shows the provider entry; **Running** describes plugin activation, not language-server health.

In **Settings → Agent presets**, duplicate Workspace or Shell, open the copy's folder, and append this entry to `agent.cordis.yml`:

```yaml
- id: lsp-tools
  name: '@deepseek-ai/dsh-tool-lsp'
  config:
    timeoutMs: 60000
    maxLocations: 100
    maxResultChars: 16000
```

Select the copy in an empty conversation. The `lsp` tool and its original prompt guidance belong to that preset; other presets retain their existing tool sets. Providers belong in the Host patch because the original provider registry is Host-global. Sessions share each configured provider's workspace process; preset switching does not own or terminate it. Workspace Host disposal retracts providers and closes their servers.

## Behavior

The model can request `goToDefinition`, `findReferences`, `goToImplementation`, or `hover` with a source file and one-based UTF-16 line/character coordinates. References include the declaration. The original prompt recommends ordinary search/read first and LSP when precise symbol relationships are needed. The tool returns bounded locations or hover text through the existing tool history, result presentation and canonical session log. Cancellation and timeout use the original tool runtime and provider cancellation; an unresponsive request can cause its server process to be replaced.

Queries read current source through the original filesystem service, validate canonical workspace containment, transiently open the document, query it, and close it. The original provider pools one process per server/workspace and serializes queries within it. Transport failure can retry a read-only query once on a fresh server. Ordinary server errors and malformed responses appear as structured tool failures. Shutdown first requests the original graceful protocol, then escalates through the subprocess provider when necessary.

The importer preserves all three packages' algorithms, source, emitted artifacts and declarations at the pinned upstream revision, with their original package identities. Runtime composition and dependencies include them in the independently installed desktop. There is no new language-server client, parser, supervisor or navigation implementation.

## Limits

- This is read-only Agent navigation. Rename, completion, diagnostics subscriptions, formatting, code actions and an editor's continuous document synchronization are not provided by this original integration. Server-initiated `workspace/applyEdit` is rejected without modifying files.
- The original Conversation UI presents LSP through its generic tool row with expandable arguments and output. It does not provide a dedicated symbol browser or clickable result-location list.
- Server configuration uses explicit files; there is no dedicated LSP configuration form or automatic language-server installer. A selected tool with no matching provider returns the original unavailable error.
- The original provider requires UTF-16 positions and transient open/close support. Actual TypeScript-server checks establish one compatibility floor, not support for every language server.
- Configured servers are trusted programs with their own filesystem/process access. Rove retains Harness's cooperative Host model and original provider operation policies. Workspace validation limits the queried source path; it does not confine the language server itself.
- Graceful Host disposal cleans up servers. The original initialization uses `processId: null`, so a forcibly killed Host does not promise automatic server cleanup.

## Verification

`packages/runtime/test/lsp.test.ts` uses the actual TypeScript language server and a separate JSON-RPC process fixture. It checks all four operations, live source reads, coordinates, tool/prompt scope, model input/output, canonical desktop-to-standalone restart, missing/outside/symlink source rejection before spawn, unavailable routes, malformed results, empty results, server error presentation, cancellation, timeout, transport replacement, server edit refusal, startup errors and process cleanup.

`tests/lsp-scenarios.ts` provides the shared source/managed Electron workflow: copy and select a preset, navigate a real TypeScript program, render original result rows, display server failures, cancel a pending request, inspect the Host provider, repair an invalid server command through startup **Retry**, reopen canonical history, continue with changed source, and switch to a conversation whose preset omits LSP.

These checks use local model/protocol fixtures and an installed TypeScript server. They do not establish live-model navigation quality, other language-server compatibility or cross-platform release qualification.

Milestone checks passed: application typechecking, production build, the generated API gate, all 3,742 imported file hashes, 141 runtime tests, two CLI tests and ten desktop Host tests. Four focused source Electron scenarios passed across LSP, presets, MCP and core-profile startup recovery. The core-profile test now searches the original inventory before selecting global entries, since Agent Presets make that group collapsed by default. A fresh offline seed contains 165 core packages; both managed LSP and real package installation/update/incompatible-update rejection/removal/restart scenarios passed against that seed. Source and managed navigation/provider screenshots under `.artifacts/` were visually reviewed.
