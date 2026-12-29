# Harness Chat integration

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-chat.

The original Chat plugin owns its registries, views, settings and dictionaries. Successful branching uses the original sessions.open on every carrier. The native application reads the selected Session explicitly instead of overriding Client navigation. Fork failures reach the original Conversation input notices. Checked transformations cover source, emitted ESM and the Client bundle; projection, branching and paging implementations remain original. Rove contributes captured terminal evidence through the original context-node slot. The original ContextMessageNodeView, AssistantNodeView and commandOf helpers are provided through chatPresentation for the lifetime of this plugin. The public Client entry declares its service interface. Rove consumes it through original Cordis injection, so removing or replacing Chat also retracts dependent presentation without preventing application startup. No helper implementation is copied or re-evaluated. See ../harness-import.json and ../../specs/82-chat-composition.md.

Rove adapts the file-link callback to the application-owned `roveFiles` navigation service. Chat no longer injects or opens `sidebarRight`; the callback publishes the Session workspace and relative path to the first-class Files workspace module. The checked source, emitted ESM and Client bundle carry the same adaptation.

## Rove appearance adaptation

The appearance adapter gives user-message bubbles compact corners and renders the original working status as steady semantic text instead of a blue shimmer. Source CSS, emitted CSS and the original Client factory carry the same presentation change; messages, tools and execution remain original.

The status-copy adapter in `scripts/import-harness-status-text.mjs` replaces the original branded activity label with the shared Rove `Roving…` translations. The original Chat locale key, language-pack contract, status lifetime and elapsed-time indicator remain unchanged. Source, emitted locale ESM and the consumed Client bundle carry the same copy.
