# Temporary plugins and agent integration

## Implementation

Rove composes the Harness AgentRegistry, AgentLoop, SessionStore, SessionProjectionRegistry, LlmRuntime, pi-ai adapter, DynamicCordisRunner, and Cordis tools from the revision recorded in `vendor/harness-import.json`. Checked application adaptations are recorded in [Vendor provenance](../vendor/README.md). The Rove agent service controls an actual Harness Agent through `followup`, `cancel`, and `whenIdle`; it does not implement a separate model tool loop. The deterministic no-model preview remains an application-only convenience.

The native saved-profile adapter uses pi-ai's OpenAI-completions route with the configured endpoint and model. Omitted request timeouts retain the original provider's defaults; an explicit native timeout configures both request and stream-idle deadlines. Automatic retries are disabled. See [Native model timeout policy](163-native-model-timeouts.md). Credentials resolve per operation through the original credential seam. Keyless local endpoints receive an authorization placeholder, `Bearer rove-local`, because the upstream OpenAI client requires a nonempty authorization value. Desktop profile persistence, native encrypted credentials, and connection checks are implemented in [Model profiles and credentials](18-model-profiles-and-credentials.md). Additional protocols in the native saved-profile editor remain outside this adapter's support.

## Temporary package workflow

The model can inspect the runtime, define a Host package, run it, append a corrected version, update the running plugin, stop it, and remove its definition. Definition validates source without executing it or writing project files. Harness owns stable Plugin IDs, immutable Package IDs, exact run identities, current/next version pointers, pending approvals, source inspection, and diagnostics.

The desktop exposes the owned plugin inventory, version selection, source inspection, run, stop, remove, and save-to-project controls. A direct Host run uses the upstream panel's `runHostHalf` path: an already active version is attached rather than restarted. Host-only panel activation does not call `settleUserRun`, which settles Client loading. Stop and remove use the upstream panel methods and queue user-action context for the agent's next step.

The CLI exposes `/plugins`, `/plugin source ID VERSION`, `/plugin run ID VERSION`, `/plugin stop ID`, `/plugin remove ID`, and `/plugin save ID VERSION NAME`. Desktop **Stop all modules**, CLI `/modules stop`, and CLI Ctrl-C stop saved modules and temporary plugins, including pending Client activation requests. Stopping keeps temporary versions available and leaves terminal sessions open.

Definitions belong to the creating session and disappear when the process stops, as in Harness. This ownership restricts inspection and lifecycle operations; running Host contributions may affect other sessions unless the author explicitly scopes them. It is not process isolation. Replacement retracts the previous activation before loading the new one; failed replacement does not retain a running fallback. An earlier immutable version can be selected and run again.

## Save and reuse

Saving copies both selected source halves into a reviewable global module draft without changing the run. The draft records the originating session, plugin, and package identities. Installing in the same session can promote the existing definition into a global module without resetting Host state. Updates retain backups and check both halves for conflicts. See [Saved plugin packages](14-saved-plugin-packages.md).

Project module names can differ from view keys in the saved source. Unclaimed live views remain visible in the desktop's **Live views** area; stopped temporary plugins do not display another running module's output. Both Host and Client source are supported.

## Inspection and feedback

Harness supplies Service, Event, Builtin, Tool, and self-inspection providers. Its Service provider is a generated upstream reference catalog; entries do not all correspond to services mounted by Rove. The additional `RoveRuntime.services` provider lists live service registrations and accepts an exact mounted service key for coding signatures. Rove service signatures are generated from TypeScript with `pnpm generate:api`; `pnpm verify:api` checks them and runs as part of `pnpm test`. Dynamic services without generated signatures can register their own upstream Inspect Providers.

Harness pre-step hooks process `@pluginId` references. Its Host handler and guard diagnostics steer the owning agent, allowing it to inspect the failed source, define a corrected package on the same plugin, and update it. The app records canonical Harness session events through the original persistence backend and retains UI projections in a separate JSONL log. Before model dispatch it records provider-neutral messages and tool schemas without credentials. Explicit restart resume now uses the original AgentLoop; see [Durable session recovery](17-durable-session-recovery.md). Process-local plugin definitions are not revived from transcript records.

## Application integration

- The desktop mounts the original Client runner, application slots, theme service, Remote calls, approval flow, render diagnostics, and original tool-result primitives; see [Client plugins](13-client-plugins.md). Original Cordis tool/business-view cards and plugin-reference completion are integrated in [Plugin cards and business views](22-plugin-cards-and-business-views.md) and [Skills and extensible input](34-skills-and-composer.md).
- Project modules now share the Harness runtime registry and its failure feedback. The project adapter owns files and disabled preferences; runtime repairs require explicit saving to persist.
- Desktop history selection, rename, live conversation switching, and extensible tool-result slots are supported; plugin controls span retained conversations. Queued/steering user submissions are integrated in [Queued messages](35-queued-input.md). Original Conversation presentation, local workspace switching and concurrent native projects are integrated in [Workflows and Conversation](40-workflows-and-conversation.md), [Local workspace switching](38-workspace-switching.md) and [Concurrent workspace windows](119-workspace-windows.md). See [Conversations](20-conversations-and-live-sessions.md) and [Skills and extensible input](34-skills-and-composer.md).

[Capability status](101-capability-status.md) tracks current release qualification, real-model authoring quality, compatibility coverage and remaining product limits.

## Verification

`packages/runtime/test/dynamic-plugins.test.ts` checks temporary definition without files or execution, version update and rollback, stale-run rejection, cross-session ownership, live service mount/unmount inspection, exact-source saving, panel attach behavior, combined stop controls, and actual AgentLoop recovery after an asynchronous Host handler failure. Recovery uses a local streamed model fixture to inspect, revise, and reactivate the same plugin.

`tests/dynamic-desktop.spec.ts` launches real Electron and exercises model-authored definition and update, manual version switching, exact-source review and saving, combined stop, restart, live-plugin promotion, draft installation under a different module name, and reopening the saved module after application restart. It uses a local streamed model fixture, not a live model provider. Client behavior has a separate real-Electron test described in [Client plugins](13-client-plugins.md); neither fixture proves general model generation quality.
