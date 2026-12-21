# Interactive Client plugins

## Implemented behavior

The Electron desktop runs temporary Client plugins through DeepSeek Harness's original Client runner. A plugin can register React components in additive application slots, insert styles, and call its own Host handlers through `host.call()`. Workspace content uses `rove.workspace`; toolbar, sidebar, status, and settings locations are described in [Application slots and appearance](15-application-slots-and-theme.md). The agent discovers the live slot with `cordis_inspect_query`, platform `client`, provider `Slots`, method `listSubTree`, and input `{ "root": "rove.workspace" }`.

An agent-requested activation follows Harness's approval flow. The user can approve one version, approve future versions of that plugin, or decline in the original global panel. A direct **Run** gesture uses the upstream user-run API. The panel distinguishes the Host inventory from the Client loaded on this page and displays load/render failures. Stop retracts both halves, disposes registered effects, and removes inserted styles; remove also forgets the temporary definition.

Rendering can fail after activation succeeds. Harness reports the exact run and slot to the Host, records a diagnostic, and steers the owning agent. The agent can inspect the failure, define a corrected immutable package on the same plugin, and update it. The session log records that feedback and the subsequent tool calls.

## Upstream composition

The pinned revision is `b2e3b2a0125854567a4a5fcba75782e42fe84901`. Source and build snapshots retain upstream algorithms; package-name and build integration adaptations are recorded in [vendor provenance](../vendor/README.md).

| Component | Rove integration |
| --- | --- |
| ClientModuleSystem and Cordis Loader | Original factory-format Client bundles load as classic scripts and register in the upstream module table. The original Host graph delivers package factories. The original Web platform seed shares Cordis, React, ReactDOM, stores, Slots, UI primitives, and docking kit. |
| TypertRegistry and Gateway | Host registers the generated `TYPERT` contribution; Client mounts the generated Remote descriptor. Upstream codecs, Agent lookup, ownership checks, and result validation apply. |
| Connection and Remote | The supported `window.__DSH_TRANSPORT__` override carries unary Connection envelopes and pull-driven Gateway streams over validated Electron IPC and the original Harness framed-pipe carrier to the Node Host. There is no new plugin-method dispatcher. |
| API Remotes | The original Host plugin forwards Cordis events through the Gateway event stream. |
| UI Renderer and Slots | Original renderer and registry, with an app-owned root declaring workspace, toolbar, sidebar, status, and settings list slots, plus keyed conversation tool views, original ClientSessions/UiSession bindings, scoped Agent contexts, projections, and native selection synchronization. |
| Client runner | Original evaluator, guard, loader integration, orchestrator, timers, inspection providers, and render-failure observer. |
| Application controls | Original global panel, completion, Cordis cards, and business views. Rove supplies project-aware stop/remove and successful-run persistence; source saving and project installation remain application operations. |

The IPC adapter forwards registered unary methods, streams and reserved events through the original Gateway. Installed packages can contribute their own namespaces through the original Typert Loader and Client Remote mounting; see [Plugin Remotes and discovery](27-plugin-remotes-and-discovery.md). Each integration must supply its actual Host service and matching descriptors.

## Source and trust

Client source is a plain JavaScript async-function body returning a Cordis plugin. It receives the upstream `React`, `console`, `styles`, and `host` symbols; use `React.createElement` rather than JSX. Imports, TypeScript, direct browser `fetch`, and ambient timers are not the authoring API. Declare dependencies in `inject`, and use composed services and owned timers.

The original Client evaluator requires `script-src 'unsafe-eval'` in the desktop CSP. Electron context isolation and sandboxing remain enabled, Node integration remains disabled, and network delivery uses preload IPC with `connect-src 'none'`. The evaluator and Cordis facade retain Harness's cooperative trust model; these settings do not establish hostile-code confinement. Host execution uses Harness's `node:vm` path in one shared upstream-Node Host process, launched with the original desktop transport and lifecycle. No QuickJS, WASM, per-plugin worker, or replacement permission system is introduced.

## Page and process lifetime

A page refresh starts with no loaded Client packages, matching Harness. The optional native contribution in [Saved module startup](99-saved-module-startup.md) reapplies the user's retained choice for exact saved project/package source through the original user-run interface. Other temporary packages retain the original explicit-run behavior. The Host inventory and pending approvals remain available. The original panel's page-reload action loads the selected Client source again and attaches to an already active Host run without resetting its handlers. Host definitions disappear when the application process exits.

Main-frame navigation, renderer loss, window closure, and application shutdown abort old IPC streams and clear the old Client inspection manifest. Supported page refresh and renderer recovery reconnect the same Host-owned native terminals; explicit window closure and Host/application shutdown end their owned processes. See [Page reconnection](103-terminal-page-reconnection.md). Client page cleanup does not stop temporary Host plugins. Stream opening checks cancellation before publishing an iterator, and cancellation releases a pending read. A new page registers its own inspection manifest and streams.

## Integration and limits

Host/Client source saving, reopening, live-plugin promotion, and shared runtime identity are implemented in [Saved plugin packages](14-saved-plugin-packages.md).

- Workspace, terminal toolbar, sidebar actions, status, and settings slots are implemented. Original tool-result primitives, extensible tool-view slots, and Cordis business views are integrated. Workspace entries now participate in [mixed terminal/plugin layouts](31-workspace-layouts.md), preserving original slot rendering and ownership.
- The original theme service, token inspection, palette sheets, appearance rows, settings transport, and persistence are integrated. The full component kit is shared with compiled Client packages; temporary source retains its original symbol set.
- The app retains multiple local projects and conversations in one Host. Selection updates the Client session adapter without replacing the runner or root views; see [Conversations](20-conversations-and-live-sessions.md). Ordinary local folder navigation retains the workspace Host; explicit legacy import and recovery restart it; see [Local workspace switching](38-workspace-switching.md).
- Original completion, recorded Cordis cards and the global panel are integrated; see [Plugin references](21-plugin-input-and-client-scopes.md), [Plugin cards and business views](22-plugin-cards-and-business-views.md), and [Global plugin panel](23-global-plugin-panel.md). Original Settings navigation, plugin configuration cards, and static composition inventory are integrated; see [Plugin settings and static inventory](24-plugin-settings-and-inventory.md).
- Original Client module dependency delivery and explicit local package composition are integrated in [Client package delivery](25-client-package-delivery.md). Registry transactions, profile/bundle layers and independent package authoring are implemented in [Managed packages](26-managed-plugin-packages.md), [Core profiles](28-core-profiles.md) and [Plugin authoring](29-plugin-authoring.md). Saved-module npm export is implemented in [Module package export](37-module-package-export.md); public SDK releases remain pending. Dynamic source follows the same no-import format as Harness.
- Original operation approvals and the permission selector/settings are integrated over the complete Session controller in [Operation permissions](33-operation-permissions.md). The original editor, slash commands, Skills, and third-party input sources are integrated in [Skills and extensible input](34-skills-and-composer.md). Queued/steering submissions and the original queue dock are integrated in [Queued messages](35-queued-input.md). Original Conversation/Chat and Trajectory assembly is integrated in [Workflows and Conversation](40-workflows-and-conversation.md); ordinary-conversation image/file input is integrated in [Attachments](41-attachments.md).
- The CLI has no Client runner. A package requiring a page cannot activate there without a connected page.
- [Renderer recovery](105-renderer-recovery.md) reconnects the native interface without restarting its Host, with Linux source, installed and packaged qualification. Real-model generation quality, other-platform behavior and broader concurrent workloads remain open; [Capability status](101-capability-status.md) records the current evidence.

Temporary definitions disappearing on process restart, explicit reactivation of unsaved temporary Client packages after page reload, and cooperative execution are inherited Harness semantics. Reviewed saved modules can restore through the existing native startup contribution described above. No additional isolation mechanism is required to match Harness.

## Verification

`tests/client-desktop.spec.ts` launches real Electron with a local streamed model fixture. It checks live slot discovery, approval recovery after reload, explicit Client reload without resetting Host state, Host button calls, future-version approval, updates, actual React rendering failure, model-visible feedback, repair on the same plugin, decline, stop/restart, combined stop, removal, and style disposal. The repair fixture waits for a user-role message containing Harness's render-failure report; source text containing the error does not trigger repair. The test checks the logged feedback and four immutable package versions. A screenshot is retained at `.artifacts/rove-interactive-plugin.png`.

`packages/runtime/test/client-transport.test.ts` checks generated Host codecs, Agent lookup and ownership refusal, JSON handler results, source lookup, stale-run refusal, forwarded retract events, pending-read cancellation, page cleanup and reopening, cancellation during stream opening, and invalid stream payloads. Simulated-model fixtures establish integration behavior; they do not establish arbitrary model-authored plugin quality.
