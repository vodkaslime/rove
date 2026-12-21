# External subagents

**Status:** The original ACP, Codex, Claude Code and Harness SDK providers are integrated. Runtime, source Electron and independently installed Electron workflows are verified on Linux. The wider [product plan](09-product-completion.md) remains active.

## Configure and delegate

External agents are optional Host providers. No external account is contacted or child process started during ordinary Rove startup. Copy a matching Host patch from [the examples](../packages/runtime/config/examples/external-agents/) and select it with `ROVE_CONFIG_PATCH=/absolute/path/provider.patch.yml`. Multiple providers can be inserted in one patch. Persistent managed profiles can use their original `cordis.patch.yml` layer instead. The original plugin inventory exposes each mounted provider and its activation diagnostics.

In **Settings > Agent presets**, duplicate **Workspace**, open the copied preset folder and append the matching entries from [agent.cordis.yml](../packages/runtime/config/examples/external-agents/agent.cordis.yml). Select the copy in an empty conversation. These are original `tool-subagent` consumers with distinct tool names, `backgroundMode: one-shot` and `maxDepth: provider-managed`. Registering a Host provider alone never grants its tool to a session. A waiting tool follows original provider registration and withdrawal; a session without that consumer cannot invoke it.

| Provider | Host package | Tool in the example | Configuration |
| --- | --- | --- | --- |
| Codex | `@deepseek-ai/dsh-subagent-codex` | `delegate_codex` | Packaged official Codex app-server, native account/configuration, optional fixed model and explicit environment. Original default permission mode is `never`. |
| Claude Code | `@deepseek-ai/dsh-subagent-claude-code` | `delegate_claude_code` | Official Agent SDK and its packaged CLI, native account/configuration, optional fixed model and explicit environment. Original default mode is `dontAsk`. |
| ACP | `@deepseek-ai/dsh-subagent-acp` | `delegate_acp` | Explicit stdio command/arguments, optional cwd/environment and original `permission: reject` or `allow`. |
| Harness SDK | `@deepseek-ai/dsh-subagent-dsh-sdk` | `delegate_dsh_sdk` | Independent original Harness CLI, absolute isolated `dshHome`, profile, optional patches and explicit child model/credentials. |

For example, enable Codex with:

```yaml
- insert:
    - id: subagent-codex
      name: '@deepseek-ai/dsh-subagent-codex'
      config:
        permissionMode: never
```

Append its original consumer to the copied preset:

```yaml
- id: delegate-codex
  name: '@deepseek-ai/dsh-tool-subagent'
  config:
    provider: codex
    toolName: delegate_codex
    maxDepth: provider-managed
    backgroundMode: one-shot
```

The default external call waits for its result. `run_in_background: true` starts an original Harness job; **Background tasks** shows it and **Stop** cancels it. The Agent can collect output with `job_output` or stop it with `job_kill`. Foreground **Cancel task** aborts the original provider and waits for disposal. Successful and failed tool results retain their original presentation and canonical parent history across restart. An external run is not a locally continuable child conversation; its job, remote process and unsaved state do not resume after restart.

## Ownership and credentials

Each external run starts fresh in its delegating session's workspace unless the original ACP/SDK configuration explicitly overrides cwd. It receives the supplied task, not the parent's conversation, tool registry, plugin Context or system prompt. Provider capability checks remain original. Codex, Claude Code and ACP do not accept parent-enforced model routes, persona, output schema, tool filters or numeric recursion budgets. The SDK provider supports its original route overrides; other policies remain owned by the child runtime. Use `provider-managed` depth as shown instead of claiming the parent can enforce an external recursion limit.

The subprocess seam scrubs ambient credential variables; explicit `config.env` entries are applied afterward. Rove's native active-model key is not implicitly forwarded. Codex and Claude Code retain their own native account/configuration lookup. For independent credentials or settings, configure their native home/config directory in the provider's explicit child environment. ACP receives the environment its executable requires. The SDK example's isolated Harness home is separate from Rove's profile; configure credentials there or explicitly supply the child environment. Secret values do not belong in committed example files.

Native permission decisions and retries remain those of the original providers and external products. ACP prompts are answered by its configured policy. Codex and Claude Code operate unattended under their selected modes and do not route native dialogs to Rove's approval UI. The parent's workspace permission preset does not impose its policy inside an external product. Native authentication retries can keep a call pending; the user can cancel it through Rove. Keyless failure fixtures explicitly set Claude Code's native retry count to zero to observe the terminal error without waiting through its retry policy.

Codex, Claude Code and ACP use the original shared subprocess provider and its managed-range cleanup. The Harness SDK client owns its subprocess transport through the original documented exception, including environment scrubbing, protocol shutdown, EOF grace and termination. No alternative scheduler, process runner, permission layer or isolation engine is introduced.

## Imported packages and distribution

All four providers, the SDK client and SDK protocol are copied from the pinned Harness revision with original package identities. The original Codex/Claude Code bundle patches are copied and hash-verified alongside their declared package metadata. Runtime dependencies include the exact official Codex and Claude Code SDK versions declared upstream.

The SDK client retains its original independent `@deepseek-ai/dsh@0.1.5-alpha.2` runtime dependency and same-version launcher check. This external package is not rescoped into Rove's Host; the default SDK child launches its own installed CLI. The published CLI relies on automatic peer installation, which the original desktop installer disables. The imported SDK client manifest therefore explicitly supplies the tested original-namespace peer closure. After canonical identity restoration, dependencies covered by the managed core package map resolve to its pinned local artifacts; remaining CLI dependencies resolve from the registry. The child remains a separate process, but it does not have a wholly disjoint package graph. The compatibility regression therefore invokes its actual Cordis inspection tools as well as requesting a model response. The registry dependency graph is recorded by the application and prepared-seed lockfiles. `dshBin` remains the original explicit override for an independently installed compatible CLI. A custom child must implement the SDK protocol expected by the imported client; matching a package name alone does not establish compatibility.

The desktop build policy additionally allows the tested original `@deepseek-ai/dsh-subprocess-local@0.1.5-rc.3` postinstall used by that registry CLI graph. The reviewed script only restores the executable bit on node-pty's existing spawn helper. The exact version remains explicit; arbitrary extension lifecycle scripts do not gain permission. Source, emitted desktop code and prepared installation retain the same policy.

## Verification and remaining work

`packages/runtime/test/external-subagents.test.ts` composes the real Rove AgentLoop and original scoped consumers. It invokes actual packaged Codex/Claude Code binaries against local Responses/Messages fixtures, an ACP subprocess, and the default independent Harness CLI against a local model service. It exercises success, provider/transport failure, foreground cancellation, process cleanup, secret/context separation, durable result recovery and preset-local tool omission. SDK child PIDs are observed with a test-only preload in that child's explicit environment; the application transport is unchanged.

`tests/external-subagents-scenarios.ts` shares the source and managed Electron workflow. It configures a copied preset through the original settings UI, invokes all four providers, renders results and startup errors, cancels a foreground child, stops a background job, reopens canonical history and verifies omission in a new ordinary conversation. No real cloud credentials are used. These fixtures verify integrations and lifecycle behavior, not live account access or model output quality.

External persistent conversations, child attachments, child-created UI/handoff, native account-management UI, cross-platform release checks and real-model qualification remain separate requirements. SDK API publication and general drop-in upstream plugin compatibility are not established by importing the SDK client for delegation.

[SDK and ACP application entry points](57-automation-entry-points.md) separately let external programs drive a Rove process. They do not change this provider's default independent Harness child or its launcher version check.

Linux verification passed application typechecking and the full 170-test suite (158 runtime, two CLI and ten desktop Host tests), plus the generated API gate and 3,849 imported hashes. The final twelve external-provider tests passed again with explicit child configuration isolation and the default independent SDK profile. Source Electron passed the external scenario and both original in-process subagent scenarios; Web search passed with its corrected credential guidance. A fresh 174-package offline seed passed the external-provider Electron scenario, including all four real providers, failure, cancellation, background Stop and restart. The results and job controls were visually reviewed. All three final managed Electron scenarios passed against that seed: external delegation, real registry installation/update/incompatible-update rejection/removal, and all three Web Search providers.
