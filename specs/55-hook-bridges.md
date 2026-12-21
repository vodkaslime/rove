# Codex and Claude Code hook bridges

## Configuration

Rove includes Harness's original `hooks-codex`, `hooks-claude-code` and shared `hook-protocol` packages. Hooks are opt-in Host plugins. Select an explicit [Codex patch](../packages/runtime/config/examples/hooks/codex.patch.yml) or [Claude Code patch](../packages/runtime/config/examples/hooks/claude-code.patch.yml) using `ROVE_CONFIG_PATCH=/absolute/path/hooks.patch.yml`. An installed desktop profile can instead add the same rows to its original `cordis.patch.yml` layer. The packages are included in the prepared runtime; no separate external Codex or Claude Code process is required to run these bridges.

The examples read `.codex/hooks.json` or `.claude/settings.json` under the selected workspace. This path is explicit application configuration, not automatic discovery or trust of every project file. Both bridges accept an event map or a settings object containing a `hooks` map. Multiple bridge entries can be composed deliberately. The original process-level `configPath` is read once when that plugin loads; restart the Host after changing the hook configuration. A relative `configPath` resolves from the process launch directory, so absolute paths or the supplied workspace expression are preferable in desktop profiles.

For example, this Claude Code configuration requests confirmation before Rove's `write` tool:

```json
{
  "hooks": {
    "PreToolUse": [{
      "matcher": "write",
      "hooks": [{
        "type": "command",
        "command": "node .claude/review-write.mjs"
      }]
    }]
  }
}
```

The command consumes the original JSON payload on stdin and writes its decision on stdout:

```js
let input = ''
for await (const chunk of process.stdin) input += chunk
const call = JSON.parse(input)
process.stdout.write(JSON.stringify({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'ask',
    permissionDecisionReason: `Review writing ${call.tool_input.file_path}`,
  },
}))
```

The original approval panel offers **Allow once** and **Reject**; cancellation also refuses the operation. Codex's bridge supports blocking but does not implement this `ask` decision. Match Rove's actual tool names, such as `write`, `read` and `bash`; the bridge does not rename them to another product's names. A tool denied before execution has no file effect. Post-tool blocking changes the feedback after execution and does not undo an effect already completed.

## Behavior and ownership

| Hook point | Codex bridge | Claude Code bridge |
| --- | --- | --- |
| `SessionStart` | Detached context injection; plain stdout or structured context. | Detached structured context injection. |
| `UserPromptSubmit` | Block the pending input or add plain/structured context. | Block the pending input or add structured context. |
| `PreToolUse` | Block a matching tool. | Block a matching tool or request original tool approval. |
| `PostToolUse` | Block feedback or append structured context. | Block feedback or append structured context. |
| `Stop` | A blocking result steers another step. | A blocking result steers another step. |
| `SubagentStart` / `SubagentStop` | Unsupported. | Best-effort context for a live in-process child at start; observation at stop. |

Hook commands execute in the owning Session's workspace through the composed shell provider. Commands inherit its bounded output, deadlines, cancellation and process cleanup. They are lower-level shell consumers: the original bridge does not pass a session-specific sandbox policy, so the executor uses its deployment policy. The Agent tool's own file/shell policy and approval checks still apply independently. A hook returning `allow` does not bypass those checks. The bridge's default timeout is ten minutes; configure `defaultTimeoutMs` or a handler's original seconds-valued timeout to change it.

Codex retains its regex matcher semantics, statically configured model field and stdin without a trailing newline. Its non-shell `tool_input` is the original reduced `{ command }` representation. Claude Code retains its own matcher semantics, actual tool arguments, newline framing and `CLAUDE_PROJECT_DIR` environment. Its `pluginRoot` and `projectDir` fields supply the original command substitutions. No additional protocol or configuration parser is introduced.

Turn-scoped invocations and outcomes are paired canonical `hook/invoked` and `hook/result` events, with bounded stderr summaries and timing. Additional model context uses durable plugin-attributed messages. The original conversation shows context and resulting tool failures, while the original plugin inventory lists the composed bridge under **Settings → Plugins → Plugin list**. Canonical history can reopen when the bridge is no longer configured without rerunning historical commands. Lifecycle hooks do not create out-of-turn `hook/*` pairs; their admitted context follows the original Agent path instead.

## Upstream limits

These are compatibility bridges for the original supported command-hook subset. They do not reproduce each external product's complete hook engine. Config read/parse failures issue an original Cordis logger warning and register no hooks. Unsupported handlers are skipped; a crashed, timed-out or otherwise abnormally terminated hook is a non-blocking failure, whereas exit code 2 blocks with stderr as the reason. The canonical stderr record and tool results remain available. The inventory's Running status alone does not prove a hook file parsed successfully. **Settings → Diagnostics** now exposes the original Host warning and its Loader entry, including startup configuration failures. See [Host diagnostics](56-host-diagnostics.md) for bounded capture, clear and restart semantics.

Detached `SessionStart` and child-start context can miss a request already in progress. Stop hooks must self-limit: `stop_hook_active` is always false and the bridge adds no consecutive-block cap. `continue: false`, input/output rewrites and `systemMessage` do not acquire additional semantics in Rove. Codex ignores asynchronous command handlers; Claude Code's accepted command handlers run synchronously without implementing its asynchronous options. Unsupported events, layered configuration discovery, per-session hook-file discovery and automatic file reload remain unsupported, as in the imported packages. Transcript paths are not exposed through these payloads. The pinned upstream [Codex bridge](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/packages/hooks/hooks-codex/README.md) and [Claude Code bridge](https://github.com/deepseek-ai/deepseek-harness/blob/b2e3b2a0125854567a4a5fcba75782e42fe84901/packages/hooks/hooks-claude-code/README.md) document the exact dialect limits.

Hook lifecycle remains Cordis-owned. Unloading the bridge removes its listeners and drains detached commands; cancelling an Agent turn reaches its active hook command. Hook contexts do not turn a child-owned capability into a parent/workspace module. [External subagent providers](46-external-subagents.md) and future inbound SDK/ACP entry points are separate integrations.

## Verification

The runtime suite invokes real Node hook commands through both original bridges and the actual AgentLoop. It checks tool denial without file effects, prompt rejection, post-tool feedback without rollback, attributed context and canonical restart, paired events, dialect payloads and framing, approval outcomes, self-limited Stop continuation, explicit composition, malformed configuration, timeouts, cancellation and shutdown. Cleanup scenarios use an explicit Full access deployment to observe native parent/child PIDs; ordinary tool/context scenarios use the default confined deployment. Claude Code's child scenario exercises actual delegation and start/stop ownership.

The shared source/managed Electron scenario covers original inventory, visible tool refusal, durable context, real file effects, Claude Code approvals, cancellation, terminal retention and reopening history after the bridge is removed from the Host composition. Both final source scenarios and both independently installed scenarios passed using the shipped YAML examples, with the original registry transaction regression also passing. Source and installed tool/context and approval screenshots were reviewed. These are Linux fixtures using scripted model decisions; real-model quality and other-platform qualification remain in [Product completion](09-product-completion.md).

The checkpoint passed all 205 application tests (192 runtime, two CLI and eleven desktop Host), application typechecking, production builds, the generated API gate, all 4,124 imported Harness file hashes and both shell source/license hashes. The nine new runtime scenarios cover both dialects and actual child/process lifecycles. A freshly prepared 190-package offline seed passed the three managed Electron scenarios. Node syntax checks and affected documentation links passed; test-owned processes and temporary workspaces were cleaned up. Public SDK delivery, upstream package compatibility, inbound SDK/ACP, other platforms and the rest of the completion ledger remain active. Host warning presentation is implemented in [Host diagnostics](56-host-diagnostics.md).
