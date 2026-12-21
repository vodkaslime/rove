# Model profiles and desktop credentials

**Status:** Desktop profile management, native encrypted credentials, connection checks, and restart selection implemented. The sidebar now labels this native editor **Saved profiles**. Multi-protocol provider configuration uses the original **Settings → Models** page in [Model provider settings](80-model-provider-settings.md). The encrypted vault described here applies to native saved profiles; original provider-page keys use the separate Harness local credential store. Headless saved-profile selection and release validation on macOS/Windows remain pending.

## User workflow

The unconfigured sidebar points to Settings → Models while keeping terminals and manual module controls available. **Saved profiles** opens a keyboard-accessible dialog with a saved-profile list and a named editor. A profile contains a provider label, model ID, API base URL, and an authentication choice. This native editor uses the original Harness pi-ai OpenAI-completions adapter; a provider label does not select a different wire protocol.

- **Save profile** saves the editor without changing a running task's model.
- **Save and use**, or a saved row's **Use**, selects a model and remembers that startup selection.
- **Use for this session** applies an unsaved profile for this application run. Its key is not persisted.
- **Clear default** clears the default for new conversations. Conversations using saved profiles and their reminders retain their model selections; this is not an offline or pause control. It disconnects the shared temporary/environment route. Explicit launch environment settings apply again on restart.
- **Delete profile** names the profile and key being removed. Conversations using that route require another selection; other conversations keep working.
- **Move to Models…** reviews an explicit transfer to original shared provider settings and a local credential file. Existing model routes and conversation selections are preserved; future edits use Settings → Models. See [Move native profiles to Models](98-native-model-migration.md) for the storage choice, recovery and qualification.
- Switching editors asks before discarding unsaved input. Closing the dialog restores keyboard focus to its trigger.

A blank key on an existing authenticated profile keeps its saved key. Removing that key is explicit. A new profile with no key supports local or other unauthenticated endpoints. Saved keys are never returned to the renderer; its password field contains only fresh user input, cleared after a successful save or application. Launch-environment keys are not copied into the editor or silently saved.

The API root must be an HTTP(S) URL without embedded credentials, query parameters, or a fragment. Provider authentication uses the credential field. The original adapter appends `/chat/completions`. Keyless endpoints receive the non-secret `rove-local` placeholder required by the upstream client; unrelated ambient provider keys are not substituted.

## Harness composition and application boundary

Desktop startup configures the native selection and its original adapter before opening the initial Agent and saved modules. The same ordering applies after a workspace switch or package transaction. This allows overdue [session reminders](54-session-reminders.md) to use the restored model immediately. A candidate Host used only for an installer health check does not open user sessions.

The Electron main process composes the original Harness FileSettingsProvider and CredentialProvider contract. The `rove-models` namespace lives beside appearance settings in Electron's user-data `settings.json`. Settings validation, namespace revisions, external-file observation, write coordination, and atomic replacement remain the original implementation. The renderer receives metadata and presence/writability facts.

Harness's local credential provider stores a private YAML file; it does not itself implement OS encryption. Rove's desktop provider implements the original credential interface with Electron `safeStorage`. It supports reference resolution/descriptions and the original tagged record methods. A versioned envelope in user-data `credentials.json` contains public reference names, record kinds, and encrypted payload bytes. No credential values enter the settings document or workspace logs as configuration.

The vault uses the existing Harness `withFileLock` and `writeFileAtomic` helpers, re-reads under the writer lock, and writes the encrypted envelope at mode `0600` on POSIX. It adds no custom lock algorithm, crypto primitive, or plaintext fallback. Its atomic-write and lock-recovery limits are the original helpers' limits; settings and credential writes are not a cross-file transaction.

Only Electron main calls `safeStorage`. The shared upstream Node Host receives the resolved saved-profile catalog through the existing desktop carrier. Its read-only credential provider resolves a distinct `ROVE_ROUTE_..._API_KEY` reference for each saved route; temporary, environment and CLI connections retain `ROVE_ACTIVE_MODEL_API_KEY`. The pi-ai composition contains references, not inline Authorization headers. A missing native key never falls back to another provider's environment credential.

This protects credentials at rest and keeps them off configuration read APIs. It does not add an isolation boundary against trusted Host plugins or code running as the same OS user. The cooperative Harness trust model is unchanged.

## Failure and concurrency behavior

The application model retains its constructor Context as the original pi-ai adapter's owner. This allows the adapter's optional Settings injection to register its original configuration section and replace it cleanly on model changes. A caller-traced service Context must not become the adapter's lifecycle owner; [Host diagnostics](56-host-diagnostics.md) records the activation-error regression and verification.

On Linux, `basic_text` and `unknown` backends are refused even if Electron reports encryption available. A locked or unavailable native store leaves keyless profile saving and **Use for this session** available. An authenticated saved profile with a missing or unreadable key does not silently become keyless: startup keeps terminals and manual module controls usable and shows a recovery message with a model-configuration action.

An explicit `ROVE_MODEL` launch configuration takes precedence over the remembered startup selection. The dialog identifies this source. The user may select another model for the current run; a subsequent launch with that explicit environment still uses the launch configuration.

Profile writes use the original settings revision. Stale editor writes fail before touching credentials. Following Harness's model editor, metadata commits before the credential stage; a failed key write returns the saved identity, current revision, and a distinct error so the editor can retry without pretending the key was saved. Deletion removes the owned key before removing its metadata and reports a failed second stage. Existing encrypted data is preserved when parsing or decryption fails.

Model selection is refused by the Host while a task is running or cancelling, including background-triggered agent turns. Saving, editing and deleting profiles also change the shared adapter directory and are refused while Agent work is running. Draft connection testing remains available. Saved profiles have independent routes, and the original conversation model selector owns per-session choices; see [Saved model routes](66-saved-model-routing.md). Testing a draft with an existing saved key may not send that key to a different draft endpoint: the endpoint must first be saved explicitly, or a new key entered.

## Connection testing

**Test connection** sends one small request through the original pi-ai adapter with no Agent, tools, or session ID. It therefore creates no conversation events or tool side effects. The UI explains that the provider may charge usage. The test has a 15-second deadline and a Cancel action; closing the dialog or application cancels outstanding testing.

Authentication, missing model/endpoint, quota, timeout, and network failures have actionable messages. All loaded native credential values and Bearer values are removed from displayed diagnostics and Agent failure messages before the original AgentLoop records them; provider failure codes remain intact.

## Verification

- `apps/desktop/test/model-profiles.test.ts` exercises encrypted payloads, value-free metadata, concurrent independent writers, original record mutation semantics, environment precedence, insecure-backend refusal, corruption preservation, saved-profile restart, stale-write refusal, key retention, partial write recovery, locked/missing keys, and temporary credentials. Its injected encryption codec is test-only; production uses Electron directly.
- `packages/runtime/test/model-configuration.test.ts` uses actual local HTTP model fixtures to verify request authentication, configuration read surfaces, recorded-error redaction, keyless requests, tool-free connection checks, error diagnostics, cancellation, and timeout.
- `tests/models-desktop.spec.ts` exercises the real dialog, saved-model switching and restart, deletion, focus restoration, lack of conversation mutation during a test, rejection of model changes during a task, insecure Linux backend behavior, and the actual native OS encryption round trip across Electron restarts. A platform without a secure backend skips that native round-trip scenario explicitly; it does not substitute a mock for it.

The Linux native-encryption scenario passed on the available secure backend. `.artifacts/rove-model-profiles.png` records the reviewed interface. These tests use local streamed model fixtures; live-provider quality and non-Linux release validation remain separate requirements.

Optional `contextWindow` and `maxTokens` metadata now persist with each profile and are editable without reading credentials. Their launch equivalents are `ROVE_CONTEXT_WINDOW` and `ROVE_MAX_TOKENS`. [Context compaction](36-context-compaction.md) describes adapter defaults, the separate summary output cap and current model-switch behavior.

[Saved model routes](66-saved-model-routing.md) extends this workflow with simultaneous saved connections, original per-session selection and Subagent model configuration. Startup and Host replacement retain canonical session choices; an explicit native Use action changes only the selected conversation and the future default. Existing shared-route histories can require explicit selection because they do not identify a saved endpoint.

[Session-owned model execution](67-session-owned-model-execution.md) removes the former desktop global-preview mode. Native default metadata no longer decides whether a conversation may execute; the original Session route and model directory do.
