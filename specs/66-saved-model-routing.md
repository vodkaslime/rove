# Saved model routes and original selection controls

## User workflow

Save single-model Chat Completions connections through **Saved profiles**. Configure other protocols and provider catalogs through the original **Settings → Models** page; see [Model provider settings](80-model-provider-settings.md). Each saved profile has a stable provider route derived from its existing profile ID, so profiles with the same model ID, label or provider can use different endpoints and credentials. Valid saved profiles remain registered together through one original pi-ai plugin. Saving or editing profiles changes the available directory; it does not select another model for an existing conversation.

The composer mounts Harness's original model menu and `/model` command. They share the original model directory, Session Remote and durable model-selection projection. Choosing a model changes that conversation and the default for future conversations. Other conversations retain their choices. Reopening a conversation restores its pending selection or last request route. The native **Use** action also selects only the currently displayed ordinary conversation. Source and installed Host replacement load the saved connections before activating restored sessions.

The native profile dialog reads the original default-model settings for its remembered saved selection. Existing native `selected` metadata remains a migration fallback. Credentials remain in Electron's OS-encrypted store; the Host receives resolved values over the private desktop pipe. Settings, Client catalogs and canonical model-selection records contain route metadata and credential references, never key values. A locked or missing saved key remains a missing named credential; it never turns an authenticated profile into a keyless endpoint.

Harness owns routing, model catalogs, pending selections, request snapshots, model-switch notices, compaction and adapter behavior. Rove removes its desktop request-time override and reopen-time forced selection. Native profile edits use the original Cordis plugin update lifecycle, and unchanged directory configuration does not restart the adapter. The CLI now uses original saved provider settings and per-session routing in [Saved CLI models](87-cli-saved-models.md); headless use of native OS-encrypted Saved profiles remains separate work.

The original model-selection Client plugin now stays mounted for the page lifetime. [Session-owned model execution](67-session-owned-model-execution.md) removes the earlier global-preview toggle and its associated import correction; the original model-directory implementation is restored.

## Subagent settings

The Plugins settings page includes the original **Subagent** card and controller. The original Host settings owner stores `enabled` and exact `allowedModels` together. The Workspace preset opts its spawn tool into that original policy. A new eligible session snapshots the preference; existing sessions retain their recorded policy, including after restart. Fork keeps the parent's model, following the original shipped preset. The app does not add another child routing or authorization mechanism.

## Removal, temporary configuration and history

A removed saved route does not silently resolve to another profile, even when its model ID is identical. The original model menu reports an unavailable route and blocks submission until the user explicitly chooses another. A missing credential reports the original provider error and can be repaired through native profile editing. Native profile mutations remain refused while an Agent is running; the original per-conversation selector retains its next-request selection semantics.

On the first turn after repairing a removed historical route, the original step-compaction engine can report that the earlier request's adapter is unavailable. It records a warning and continues the turn through the newly selected route. The application keeps that diagnostic visible; it does not silently compact earlier history against a different endpoint.

Environment and unsaved configurations retain the existing process-local `rove` route. Unsaved keys survive an app-owned Host replacement in memory, but do not become durable saved profiles. [Session-owned model execution](67-session-owned-model-execution.md) replaces the former desktop preview mode with original per-session execution: clearing the native default affects future conversations, and removing one saved route leaves other conversations usable. The interactive CLI also uses original Session execution and no longer substitutes deterministic preview answers.

Histories written against the earlier shared `rove` route do not contain a stable saved-profile identity or enough information to infer their historical endpoint. When that route is absent, the original unavailable-model UI requires explicit selection from the saved directory. No historical event is rewritten and no endpoint is guessed. Arbitrary saved source migration and other legacy release work remain in the full completion plan.

## Verification

Runtime tests exercise two real HTTP endpoints with identical model IDs and different keys, independent conversations, default changes, cold restart, pending selection recovery, model-switch context, historical compaction, unavailable routes and keys, explicit repair, and original Subagent policy snapshots and execution. Existing single-profile, credentials, compaction and subagent tests remain regressions.

At the milestone 66 checkpoint, the shared Electron scenario exercised native profile creation, the original composer menu, multiple conversations, reload/restart, future-session defaults, the original Subagent settings form, removal of an inactive profile, an unavailable historical route, explicit repair, and the then-existing preview disposal/re-entry with retained sessions. It required any remaining diagnostic to be the original historical step-compaction warning. Both the source desktop and the independently installed Host passed that workflow on Linux. [Session-owned desktop execution](67-session-owned-model-execution.md) supersedes the desktop preview behavior and its verification.

The milestone 66 checkpoint passed 273 repository tests (235 runtime, 18 CLI, 17 desktop Host and three SDK parser cases), including the final native-key redaction changes. The final Client lifecycle correction subsequently passed typechecking, the API/import gates and six source Electron scenarios covering routing, native models and plugin settings. A fresh 201-package offline runtime passed four installed scenarios: routing, registry installation/update/rejection/removal, reminders and an actual previous-installation upgrade. The upgrade preserves the old installation after a failed candidate and explicitly repairs the old shared route through the original model menu before continuing the retained conversation. Five packed implementation files were compared with the current build.

Two independent pinned-source builds produced 4,319 imported files. Applying the final importer to both retained builds produces identical files and matches the active import, including the Client lifecycle correction; the follow-up report is `.artifacts/model-routing-final-imports/report.json`. Source and installed model-menu screenshots were reviewed. Logs, diagnostics, screenshots and source hashes are retained in `.artifacts/model-routing-checkpoint.json`. Fixture workflows do not establish real-model quality, public release readiness or other-platform behavior.

The broader scope remains in [Product completion](09-product-completion.md).
