# Session-owned desktop model execution

## Product behavior

Desktop Agent execution follows Harness's original per-session model selection. The native Models dialog manages available connections and the default for future conversations. A missing native default does not disable conversations that already have a valid saved route.

**Clear default** leaves existing saved-profile selections and their scheduled work intact. New conversations require an explicit model choice through the original composer menu. Clearing the default survives page reload, Host replacement and application restart unless an explicit launch environment supplies `ROVE_MODEL` again. Selecting through the original menu works even if the native dialog has no active profile.

Temporary and environment connections still share the process-local `rove` route. Clearing the default disconnects that route; conversations using it must select another model. They do not have the independent retention of saved profiles. The Models dialog states this before the action and in its completion notice. Independent temporary routes and headless use of native OS-encrypted Saved profiles remain separate work.

Deleting a saved default removes that exact provider route. Conversations using it show the original unavailable-model block and require an explicit replacement. Conversations using other routes continue normally. Startup does not silently substitute a legacy native selection when a stable saved route has been removed.

A new installation without a model remains a usable terminal workspace. Users can create, inspect, run, stop and save modules through their manual controls. The Agent composer uses the original unavailable-model state and offers the model menu alongside native configuration. Desktop submissions never manufacture deterministic Agent answers or create a template in response to a pretend model request.

## Original ownership

The original model-selection Client plugin stays mounted for the page lifetime, following Harness. Rove removes its conditional model-plugin mounting and the accompanying import correction for disposing model directories during global-preview toggles. The imported source, emitted ESM and Client bundle return to the original implementation.

Native connection configuration still publishes the saved directory through the original pi-ai adapter and credential interface. Clearing a default stores the existing `rove/unconfigured` application default through the original default-model service. It does not select that route for existing conversations. Native **Use** and the original composer menu retain their explicit current-conversation selection behavior.

The desktop no longer has a global local-preview execution mode. Holding the original maintenance lane indefinitely would also prevent normal preset and compaction operations; a separate pause scheduler would add behavior beyond the original execution model. Original reminders instead use their owning conversation's route, consistently with manual messages. Clearing a default is not an offline or pause control. Existing background-job and Agent cancellation controls retain their original purposes.

The interactive CLI now composes the original Session Controller and uses saved provider selection as documented in [Saved CLI models](87-cli-saved-models.md). It no longer substitutes deterministic preview answers; the low-level standalone runtime API retains its separate behavior. Earlier display-only preview records remain readable in desktop history. This change does not rewrite canonical requests, invent endpoint identities or change the original schedule dispatch/retry rules. Removing a route can still make its outstanding scheduled task fail through the original Agent error path; automatic retry of such failures is not established here.

## Verification

Native Host tests cover unconfigured submission failure without a manufactured module, original Session selection with no native default, retained current routes after clearing, explicit new-conversation recovery and a saved-route reminder delivered after a cold restart while the default stays cleared.

The shared source/installed Electron routing workflow deletes the default while another conversation uses a different endpoint, sends and restarts with no native default, repairs unavailable historical routes, clears the future default and restores a new conversation through the original menu after restart. The desktop workspace regression exercises real PTY output and manual saved modules without a configured model. Model-profile, plugin-package transaction, reminder and previous-installation flows remain regressions.

Linux qualification passed all 275 repository tests (235 runtime, 18 CLI, 19 desktop Host and 3 SDK parser), including both new native routing/reminder cases. Final typechecking, production builds, the generated API gate, 4,319 Harness import hashes and both shell hashes passed. The final seven-scenario source Electron run passed after the Models dialog wording was narrowed to saved-route retention; three additional source regressions passed preset management, compaction and plugin input. The earlier routing assertion expected process-local diagnostics after a restart; it was corrected and the complete final source run passed.

A freshly prepared 201-package offline runtime passed all four installed scenarios: session-owned model routing, original plugin install/update/rejection/removal transactions, actual previous-installation upgrade and reminder recovery. Ninety packed implementations and renderer assets match the current build. Source and installed screenshots were reviewed and retained alongside logs and hashes in `.artifacts/session-models-checkpoint.json`.

The importer and all 4,319 imported files match both independent candidates from `.artifacts/harness-rebuild-6fHQbI/report.json`. Removing the temporary lifecycle adaptation restores that previously reproduced original snapshot; no new upstream compilation was needed. The comparison is retained in `.artifacts/session-models/independent-imports.json`.

These checks use local model fixtures. The full product goal remains in [Product completion](09-product-completion.md), including real-model authoring quality, child capability handoff, broad plugin compatibility, temporary/environment route retention, headless native encrypted profile selection, public releases and platform qualification. Desktop global preview is removed rather than retained as a pending pause/offline feature.
