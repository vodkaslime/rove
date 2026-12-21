# Configurable Cordis plugin controls

## User workflow

The desktop bundle loads `@deepseek-ai/dsh-client-ui-cordis` as the `cordis-ui` entry. It owns the original global inventory panel, run approvals, Cordis tool cards, business-view slots and `@pluginId` input source. A profile or ordinary bundle can disable that entry and contribute replacement controls through the same application slots.

Disabling this presentation leaves the original Host and Client runners, project source controls and Agent tools available. It removes the original Cordis panel and its input source and card contributions. A replacement can inspect the original Remote inventory and use the original Client runner's user-run and approval methods. If no replacement provides approval controls, disabling the panel also removes the user's original surface for answering Client activation requests; it does not approve those requests automatically.

Native module source controls no longer direct users to a potentially disabled panel. The native input placeholder follows the original live trigger lexicon and advertises slash actions only when that Session has them.

## Original ownership and native integration

The duplicated `plugin-ui.ts` assembly is removed. The original package owns its inventory, run-card registry, registrations, dictionaries, input source, subscriptions and cleanup. The native application observes original runner and Remote events directly to refresh its project and temporary-module summaries, so the optional presentation does not own application state refresh.

Checked importer adaptations preserve three existing desktop actions. Stop and Remove use the native project-aware endpoints, and successful user Run records project enablement through the existing native activation endpoint. The original runner still owns execution, Client loading, approval and disposal. Other carriers keep the original operations. Native module/session notifications invalidate the same original inventory; they do not create a second registry. The English hint names the existing desktop location.

Saved Stop and Remove remain durable. Removing a live definition keeps its saved source and disables automatic reopening. A cold disabled module is enabled through its project source controls before it has a live definition to manage. Replacing or disposing a run is not treated as a user request to disable its saved source.

Installed package changes retain the original staged transaction and Host restart, closing terminal processes and losing unsaved temporary definitions. Restart restores saved project sources and their enablement; it does not preserve arbitrary plugin memory. Replacement controls and ordinary plugin interactions retain the current terminal process until such a restart.

## Verification

Linux qualification passes the application build, desktop typechecking, generated API gate and all 4,836 imported-file hashes. Twelve distinct source Electron scenarios pass global panel grouping and durable project actions, plugin references, temporary version changes and saving, Cordis business cards, original Client approvals/update/repair, saved interactive Clients, child delivery, module export, Skills and optional Client composition. Six independently installed scenarios pass panel and optional-feature replacement, module management, child delivery, export and original package transactions. Source and installed replacement/restoration screenshots were reviewed.

`tests/cordis-ui-composition-scenarios.ts` runs in source and independently installed configurations. It replaces the panel with an ordinary plugin that reads the original inventory and starts a generated Host/Client package through the original runner. Its interactive Client calls the generated Host handler. The scenario checks the actual graph, removal and restoration of the panel and plugin references, native summaries, real terminal output, replacement-local state, saved source retention and durable Stop/Enable/Run after restoration. The installed case removes author sources before installation and uses the installed application package outside the checkout on its second launch. Temporary definitions are recreated after restart, matching their original process lifetime.

The replacement scenario exercises explicit user Run. Original model-request approval, decline, update and repair are covered by the separate source Client scenario. Both replacement/restoration scenarios require empty Host diagnostics and no captured page errors. Passing source input and Skills scenarios still print control-stream pipe-unavailable diagnostics around teardown; cleanup attribution remains open. Deterministic model fixtures do not establish real-provider authoring quality.

Both retained independently built upstream trees reproduce all current import hashes. Exactly five Cordis UI source, emitted and bundle files change from the previous manifest. This reapplies the importer without a fresh upstream compilation. The prepared 217-package runtime passes offline preparation and external executable startup; all 5,204 packed non-manifest files and all source-declared manifest fields match the current build. The qualified runtime is promoted to `.desktop-build/runtime`, with the preceding Chat runtime retained at `.desktop-build/runtime-chat-qualified`. Evidence is retained in `.artifacts/cordis-ui-composition-checkpoint.json`.

The earlier typecheck failure exposed an implicit Sidebar declaration import from the deleted assembly; the native root now retains an explicit type-only import and the final typecheck passes. The final source follow-up uses the actual child-delivery test filename after an earlier command named a nonexistent test alongside valid files. No full repository test run is claimed for this checkpoint.

## Remaining scope

The application root, Workspace/Conversation/input and Agent preset assemblies still need their original plugin integration, with requirements in [Original application composition](84-application-composition.md). Shutdown control-stream diagnostics, broader layout and accessibility qualification, real-model quality, arbitrary version compatibility and stateful-provider replacement, public releases and other platforms remain open in [Product completion](09-product-completion.md).
