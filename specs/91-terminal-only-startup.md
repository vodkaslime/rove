# Terminal-only application startup

**Status:** Qualified in source and installed Linux runtimes for the workflows below. Thirteen distinct source and thirteen installed Electron scenarios pass, including cold startup, ordinary Client plugins, Settings, page reload, project remembering, return to the original conversation and affected provider lifetimes. This runtime is the prepared default, succeeding [Native terminal controls](90-native-terminal-controls.md). The full [Product completion](09-product-completion.md) goal remains active.

## User workflow

The supplied [terminal composition](../apps/desktop/config/terminal.cordis.patch.yml) disables Agents, their required Host consumers and conversation-dependent Client features through the original profile patch format. No model or canonical conversation is needed to open terminals, run ordinary plugin packages, change terminal settings, save a layout or reopen the last project.

For source development:

```sh
ROVE_CONFIG_PATCH="$PWD/apps/desktop/config/terminal.cordis.patch.yml" pnpm desktop:start
```

In a managed application, the same entries belong in **Desktop Plugins → Core configuration**. Preserve unrelated existing configuration when applying or removing these entries. The existing **Apply and restart** transaction performs the original candidate health check and rollback. Restart still closes running shells and tasks; saved terminal output and directories reopen in fresh shells.

Removing this composition restores the existing conversation workflow. Remembered canonical selection, message history and saved text drafts keep their original owners. Reconfiguration does not submit an interrupted or previous prompt. The normal explicit submission path resumes work after restoration.

Ordinary installed Host/Client packages can contribute root-scoped capabilities without a conversation. Temporary Agent-owned plugins and saved-source module controls require their original conversation providers. The original file sidebar is also Session-dependent and is presented with the conversation assembly. This composition does not transfer live state between those forms of extension.

## Original runtime and native integration

The original boot, Loader, activation audit, profile layers, Client module graph, renderer, settings and dependency lifetimes remain in use. Disabling Agents alone leaves enabled consumers unresolved and still fails the original audit. The explicit composition removes those consumers; no missing service is fabricated to satisfy them.

Native model configuration reads execution activity independently of conversation projection. When the native Agent provider is absent, configuration updates the actual model catalog without opening a Session. Native startup and project remembering no longer read full conversation state for a terminal-only application. Opening a project without a Session preserves any previously remembered real Session reference and creates no new reference.

The ordinary native Client plugin supplies the original English Locale and package diagnostics independently of its nested Session initialization. The terminal frame is an ordinary contribution to the original Layout; its conversation contribution depends on the actual original conversation services. File controls follow those dependencies. There is one Layout store and the existing terminal owner retains live surfaces across presentation changes.

Checked upstream integration adaptations are recorded in the importer and per-package provenance:

- The original renderer retains one outer scope provider and binds the real Session source only while its adapter is installed. Changing adapter availability does not replace the root component tree. Root outlets can render without a scoped binding. Session and session-maybe outlets still reject a missing adapter, and strict Session slots retain their selected-binding checks.
- The original default chat frame registers through Cordis injection of its actual UiSession dependency; the native terminal frame supplies its own ordinary contribution.
- The original Settings shell places conversation onboarding in a child component that reads the real Session source when composed. Settings remains usable without supplying empty Session data or changing the original preference providers. Separate components retain React hook order through provider changes.
- The original Session Controller mounts its Session scope fibers under an ordinary Cordis child plugin. The existing ordered effect owns that child's disposer, withdraws the Sessions service and waits for its dependents before releasing scopes. This prevents concurrent parent teardown from clearing persisted Conversation drafts while their store registration is still mounted. Ordinary scope removal still uses the original store cleanup.

## Error behavior

Ordinary plugin render errors retain the original per-entry error boundary and leave terminal processes usable. A missing required scope is an original assembly error and remains fatal to the rendered tree. The qualification fixture deliberately requests a Session-scoped view without its provider and requires that refusal; page reload restores its valid root view. This does not claim recovery from arbitrary invalid third-party compositions.

## Qualification and remaining work

The shared source/installed scenarios cover a fresh terminal-only profile, real shell output, a separately authored Client package, persisted terminal settings, diagnostics, splits, layout/output restoration, project changes and remembered startup. Installed qualification uses an ordinary registry transaction and deletes the author files before installation. A second journey switches full composition to terminal-only, restarts, then restores the original canonical conversation and draft and submits a new model request. Deterministic model responses verify routing and absence of replay, not real-model authoring quality.

Runtime checks require a successful terminal-only Host startup without Agents or canonical history and require an incomplete composition to fail the original audit. Native service checks cover execution activity and project history without a Session. Related full-application regressions cover provider replacement, attachments, file workflows, navigation and renderer replacement.

Broader regressions exposed Session-dependent sidebar rendering during provider restoration and concurrent Session scope cleanup that removed a saved text draft. The frame now follows its actual service dependencies, and the Session Controller uses the ordered child ownership described above. The thirteen distinct source scenarios cover the two terminal-only journeys, four Client service replacements, three attachment workflows, file workflows, renderer replacement, original Workspace navigation and alternative browser startup with remembered selection. After the final source/compiler corrections, Sessions replacement, both terminal-only journeys and remembered-selection startup pass again. All thirteen corresponding installed-runtime scenarios pass against the final candidate. Startup and provider-replacement journeys relaunch the actual installed application outside the checkout.

Ten runtime/native service cases, the production build, desktop typecheck and API/import/shell gates pass. Five adapted Client packages also pass their original strict compiler settings against retained upstream dependency declarations. This additional check caught an unused Context property and an earlier removed type assertion; the importer now retains both original source contracts. Both retained independent upstream builds reproduce all 4,946 imported files with zero differences. No fresh upstream compilation or full repository test run is claimed.

Source and installed screenshots were reviewed, including the terminal-only mixed layout, restored conversation and normal/narrow bootstrap presentation. One registry metadata connection timeout during installed qualification recovered through the existing installation behavior. No test assertion or installation policy was bypassed. Evidence and exact hashes are retained in `.artifacts/terminal-startup/checkpoint.json`.

## Prepared runtime and remaining scope

The 225-package candidate passes offline installation and executable checks. All 5,356 packed files and 225 normalized manifests match the current build. Its seed inventory SHA-256 is `d49281f8a329501d2f4cb34c51bb20750446fcc5eec064010638ddfcd1fcdd23`. It is promoted to `.desktop-build/runtime`; the previous `73f750d5` seed is retained at `.desktop-build/runtime-before-terminal-startup`. The earlier `e6b14d94` and `4c2bd12c` candidates remain unpromoted. The original installer reuses existing same-version profiles; this development seed promotion does not upgrade those installations or publish a release.

This qualification covers the explicit valid composition and tested providers. Arbitrary third-party compositions, remote and concurrent workspaces, terminal process survival, public distribution, real-model creation quality, other platforms and the remaining [Product completion plan](09-product-completion.md) requirements stay open. Agent-owned generated modules still require the original conversation providers; this checkpoint does not transfer their ownership or live state.

[Standalone Linux packaging](92-linux-desktop-packaging.md) is the successor prepared default. Its native selection correction retains terminal-only startup and full-conversation restoration in source and independently installed Linux regressions. This checkpoint remains the earlier terminal-only qualification baseline.
