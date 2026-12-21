# Model provider settings

## User workflow

Open **Settings → Models** to configure providers through Harness's original Models page. **Add provider** offers the installed adapter catalog. **Add a custom provider** accepts a route ID, display name, API root, protocol, key and model catalog. The original pi-ai adapter supplies OpenAI Chat Completions, OpenAI Responses and Anthropic Messages. **Fetch available models** discovers candidates from the entered endpoint; a failure leaves the form available for correction and retry. Models can also be entered manually with their capacities.

The unconfigured Agent has a direct **Model settings** action. **Agent options → Model settings** keeps the same route available after setup, including remote windows. Both use the original Settings navigation owner. Closing Settings returns keyboard focus to its trigger and preserves the unsent composer and terminal identities. Remote windows configure their connected Host; the local-only Saved profiles action is omitted there.

After adding a provider, choose its model from the conversation's original model menu. That selection belongs to the conversation and survives restart. Removing a selected provider leaves that conversation unavailable until the user explicitly chooses another model; Rove does not silently switch endpoints. After reselection, the original compaction engine can report that the previous provider is unavailable and continue the turn; this warning does not redirect the new request. Provider edits retain the running terminal workspace.

The sidebar's **Saved profiles** opens the existing single-model Chat Completions editor, including connection testing and native encrypted credentials. It remains available for existing installations and temporary connections. New provider configuration starts in Settings → Models. Both surfaces use the same original adapter registry and model selector; no automatic migration changes existing route IDs, stored keys or conversation history.

## Original ownership and integration

The desktop bundle includes `@deepseek-ai/dsh-client-ui-settings-models`. Its Client face loads through the original Host module graph and Cordis Loader. Its stores, provider forms, discovery, settings schema validation, revision conflicts, credential operations and invalidation subscriptions are unchanged. Rove's importer removes the two Harness-specific onboarding slot registrations: the internal-testing notice and the official DeepSeek key dialog. The import adaptation checks both original registrations in source and emitted artifacts before removing them.

A checked presentation adapter adds `data-rove-models` to the original section and its error state in source and emitted artifacts. Rove scopes compact spacing, provider rows, neutral focus and control corners to that marker. It retains every original field, discovery operation and submission path. The original Settings scroller handles long forms at narrow widths.

One original pi-ai plugin joins the native profile composition with the `llm-pi-ai` user-settings layer. The native startup path initializes that plugin even without a selected native profile, so the original provider directory and settings exist before configuration. Rove reports provider availability from the actual LLM registry and forwards adapter-directory changes to its native state subscription.

Original provider settings take precedence over matching native base-profile fields. Resetting the user override exposes the current saved profile again. The Models footer explains that precedence and the location of the native editor. Native profile updates cannot overwrite a user-settings override. Native credential references stay read-only through the original credentials API; edit those keys in Saved profiles.

## Credentials and failure behavior

Keys entered in Settings → Models use Harness's original local credential provider and its `.credentials.yaml` file beside the desktop settings document. This path is separate from Electron's OS-encrypted native saved-profile vault. Keys are not copied into provider settings or returned by credential-description APIs. Environment credential references retain the original provider semantics. The page's original owned-reference rules govern key deletion.

The original Models page uses revisioned settings mutations and refreshes from Settings, Credentials and LLM invalidations. A stale settings write fails instead of overwriting a newer edit. Settings and credential writes retain the original separate stages. Runtime request failures, stream cancellation, tool calls and subsequent recovery use the existing pi-ai adapters and AgentLoop. Native profile edits retain their existing busy-Agent refusal; the original provider editor retains upstream's configuration semantics.

## CLI use

The CLI and SDK/ACP entry points can select this original Settings document and its credential store through `ROVE_SETTINGS_PATH`. Conversation selection stays with the original owning service. Native encrypted Saved profiles remain separate until explicitly [moved to Models](98-native-model-migration.md), with review of the credential-storage change and retention of the original route. See [Saved CLI models](87-cli-saved-models.md) for commands, paths, verification and remaining limits.

## Qualification

`packages/runtime/test/provider-settings.test.ts` exercises original Gateway settings and credential calls, stale-write rejection, native/custom route coexistence, protected native keys, override/reset behavior and explicit recovery after provider removal. Responses and Messages cases execute the original file tool against a real file, verify the tool result in the next HTTP request, reopen canonical history after restart, fail a real request, cancel a held request and recover on the same route.

The shared source/installed Electron scenario configures all three protocols through the original page, checks the built-in directory, exercises discovery failure and retry, discovers one model and adds others manually, performs actual requests and file-tool round trips, checks authentication and endpoint paths, preserves the terminal, reopens the conversation after restart and removes the selected provider before explicit reselection. Existing native-model, routing, settings and dynamic-plugin scenarios remain regressions.

Linux qualification passed the application build, desktop typechecking, generated API gate, 14 focused runtime tests and six native model-service tests. Twenty distinct source Electron scenarios and seven independently installed scenarios passed; the final provider scenario also passed explicit diagnostic checks in both forms. The only observed diagnostic is the original removed-route compaction warning described above. Source and installed screenshots were reviewed.

The fresh 217-package runtime passed offline reinstallation and external executable startup. All 5,204 packed non-manifest files and 217 source-declared manifest identities match the current build. Both retained independently built upstream trees reproduce all 4,836 imported files. The change adds 65 original Models package files without changing existing imports; no new upstream compilation or full repository test run is claimed. Evidence is in `.artifacts/model-providers-checkpoint.json`. The qualified runtime is promoted to `.desktop-build/runtime`, with the previous version retained at `.desktop-build/runtime-local-archives-qualified`.

Deterministic local provider fixtures establish protocol integration, not real-model generation quality or non-Linux qualification. The earlier live-provider authentication failure remains unresolved and was not re-probed. Public distribution, full Client composition and the remaining product scope stay active in [Product completion](09-product-completion.md).

The later source-only entry and presentation increment extends the existing provider scenario with keyboard entry and focus return, retained unsent input, wide/narrow form checks, and configuration of a separate remote Host without changing local settings. It retains the three-protocol, discovery, restart and removal checks above. These newer entry checks do not qualify frozen packages; see [the delivery record](194-developer-workspace-delivery.md#model-setup-entry).
