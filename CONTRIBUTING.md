# Contributing to Rove

Rove is a terminal-first agentic workspace. Contributions should help developers create, use, compose and keep capabilities while working in their terminals. Read the [project specifications](specs/README.md) and [product completion plan](specs/09-product-completion.md) before choosing work. The completion plan distinguishes implemented behavior from qualified behavior and remaining requirements.

Keep identifiers, code comments and project documentation in English. Product copy
belongs in locale dictionaries with complete English and Simplified Chinese
resources. Follow [Languages and translation](docs/internationalization.md), use
typed placeholders and run `pnpm verify:i18n`. Keep selectors and protocol values
independent of translated labels.

## Set up the application

Use Node.js `^22.19.0 || >=24` and the pnpm version declared in the root `package.json`. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm desktop:start
```

The desktop requires a graphical session. Linux is the currently qualified development platform; macOS and Windows release qualification remains open. A model is optional for terminals and manual module controls. Configure a provider in Settings → Models when using the Agent. Keep credentials, local profiles, generated workspaces and test artifacts out of commits.

Editor tests that drive another desktop application can use
`python3 scripts/test-editor-desktop.py pnpm exec playwright test --config tests/desktop.config.ts tests/native-document-drop-desktop.spec.ts`
after building the desktop. The launcher isolates the display, D-Bus and XDG
directories. The native drag test requires Nautilus and XTest and checks real
file-manager events, local file bytes, undo and restart; see
[native file-drop acceptance](specs/250-native-document-file-drop.md) for dependencies
and platform boundaries. Synthetic browser drag events do not establish OS
file-manager integration.

Platform-delivery changes run `pnpm test:platform`, `pnpm test:packaging` and `pnpm test:release`, verify the imported release helpers, and require native build/installed/plugin/upgrade evidence before claiming another supported platform. `.github/workflows/desktop-platforms.yml` configures native macOS and Windows builds and managed plugin transactions; its execution remains unqualified. Stage each target in its own directory so its generic manifests, checksums and matching SDK remain together. Signing configuration and artifact layouts are documented in [Native desktop platforms](specs/117-desktop-platforms.md).

## Find the owner of a change

| Location | Responsibility |
| --- | --- |
| `packages/desktop-terminal` | Ordinary Client plugin owning terminal surfaces, workspace views, search and preferences. |
| `packages/desktop-integration` | Ordinary Client contributions for native captures, presentation, diagnostics, settings and API inspection. |
| `apps/desktop/electron` | Native windows, desktop IPC, installed profiles and Host process ownership |
| `apps/desktop/renderer/src`, `apps/desktop/src/client` | Native bootstrap, application frame and transport integration with Harness Client plugins |
| `apps/cli` | Command-line and automation entry points |
| `packages/runtime` | Rove services, terminal integration, saved modules and Host composition |
| `packages/plugin-tools`, `packages/create-plugin` | Independent plugin authoring and SDK distribution |
| `vendor` | Pinned upstream implementations with recorded provenance |
| `tests` | Real Electron, installed-runtime and independent-author workflows |
| `specs` | Product behavior, limitations and acceptance evidence |

Use the corresponding DeepSeek Harness implementation for shared behavior. Its Loader, runners, service dependencies, effects, operation policies and Session ownership remain authoritative. Terminal-specific code should contribute through those existing services and slots. Register resources with the owning Cordis context and dispose them with it. Preserve canonical history for model-visible input, including terminal evidence. The [vendor guide](vendor/README.md) records the imported revision and application adaptations.

## Verify the affected behavior

Build before running tests that consume emitted application files. Prefer the scenarios that exercise the changed behavior:

```sh
pnpm build
pnpm typecheck
node --import tsx/esm --test packages/runtime/test/sessions.test.ts
pnpm exec playwright test --config tests/desktop.config.ts tests/sessions-desktop.spec.ts
```

Desktop scenarios use temporary projects, real PTYs and local model fixtures. They do not need a live provider key. On Linux, `xvfb-run -a` can provide a display for tests that do not require native window management. Window restoration and full release qualification need a compositor: use `dbus-run-session -- mutter --headless --virtual-monitor 1440x900 --wayland --wayland-display rove-tests --` before the command, with a private user-owned `XDG_RUNTIME_DIR`. This supplies both Wayland and Xwayland. Pass `--require-wayland` to the release qualifier so a missing compositor environment refuses instead of skipping that coverage. Inspect screenshots and user-facing errors for presentation changes; a passing model fixture establishes integration behavior, not real-model generation quality.

Terminal accessibility changes can run the [actual Orca workflow](tests/screen-reader/README.md) with `python3 tests/screen-reader/session.py`. It uses private desktop services and requires system assistive-technology packages; it is separate from ordinary DOM accessibility tests and the default desktop suite. Run source, managed and packaged carriers sequentially when the affected behavior crosses those boundaries. Speech-provider output is evidence of integration, not audible usability.

[Real-model module qualification](tests/real-model/README.md) provides an explicit, separate desktop suite for generated test-results and log-summary panels. It checks live data changes, same-plugin repair, source review and cold restoration against independently generated input. Select the exact built application and model; ordinary test commands do not enable live calls. Retained live Qwen attempts fail creation; no full creation/repair/save/restart journey has passed. Scripted integration tests and complete documentation delivery do not establish model quality. Do not report those preparation checks as model-quality evidence.

The first Electron window now contains native startup feedback before its Host is ready. `firstWindow()` can still report its initial blank document: startup tests wait for `rove-plugin://app/index.html` to reach `domcontentloaded` before observing the loading page, without waiting for native preparation. Tests for an already-running workspace can use `waitForNativeStartup` from `tests/native-startup.ts` before their existing UI assertions. Keep document delivery, native preparation and assertions about Client activation, exact conversation identity and terminal behavior separate.

Startup selection changes must retain the symbolic-link journeys in `bootstrap-composition-scenarios.ts` and `application-data-scenarios.ts`, explicit `ROVE_SESSION_ID` precedence, and the missing-conversation recovery case in `native-workspace-scenarios.ts`. The latter checks that Retry with a new conversation does not reapply an invalid remembered selection. Run the corresponding source and installed scenarios; the packaged data journey also covers canonical selection.

Skill discovery changes should exercise `packages/runtime/test/skills-events.test.ts`, `packages/runtime/test/skills.test.ts`, `apps/desktop/test/skills-catalog.test.ts` and the shared `skills-live-desktop.spec.ts` / `skills-live-managed.spec.ts` / `skills-live-packaged.spec.ts` journeys. They cover actual filesystem changes, scoped Remote catalogs, pending-read invalidation, invocation, reset and restart. Retain the original Skills/input and Agent preset scenarios as affected regressions. See [Live Skill discovery](specs/95-live-skill-discovery.md) for evidence and inherited limits.

Queue or attachment changes should exercise `packages/runtime/test/queue-attachments.test.ts`, the shared `attachments-desktop.spec.ts` / `attachments-managed.spec.ts` journeys and `queued-input-desktop.spec.ts`. The mixed queue journey edits and clears text while retaining admitted images, exact file bytes and terminal captures, then verifies actual model input and canonical restart. `attachments-packaged.spec.ts` runs the same journeys with `ROVE_TEST_EXECUTABLE` pointing to a packaged desktop binary and Chromium sandboxing enabled. Keep source, installed and packaged Electron suites sequential.

For plugin build-tool changes, `pnpm --filter @rove/plugin-tools test` exercises original Host/Client bundling, supported workspace layouts, import-purity refusal and source/CSS watching. `pnpm test:sdk` additionally packs and installs the standalone SDK, migrates an earlier author workspace, and rebuilds after relocation outside this checkout.

SDK upgrade changes also require `pnpm --filter @rove/create-plugin test` and the upgrade journeys included in `pnpm test:sdk`. `ROVE_TEST_PREVIOUS_SDK=/absolute/path/to/retained-initializer.tgz` selects a retained earlier canonical initializer, whose sibling `.sha256` file is verified before installation; without it, the test uses the current archive as its starting SDK. `ROVE_TEST_SDK_ARCHIVE=/absolute/path/to/candidate.tgz` qualifies that exact archive instead of packing a fresh candidate. Verify source preservation, custom dependency retention, obsolete archive/output removal, cancellation, failed install/build repair and relocation. `tests/client-reflection-managed.spec.ts` consumes an upgraded package through real desktop installation, interaction, discovery and removal. Distinguish an earlier same-version development archive from a publicly released predecessor. See [Plugin SDK upgrades](specs/106-plugin-sdk-upgrades.md).

For package or installation changes, prepare a separate candidate and run the affected installed scenarios against it:

```sh
node scripts/prepare-desktop-runtime.mjs .desktop-build/my-candidate
ROVE_TEST_RUNTIME="$PWD/.desktop-build/my-candidate" pnpm exec playwright test --config tests/managed.config.ts tests/managed-runtime-desktop.spec.ts
```

When a previous candidate is still being tested, prepare a separate compiled desktop directory and pass `--desktop-package /absolute/path/to/compiled-desktop` to the runtime preparation command. Its package name and application version must match the checkout. The ordinary package closure, offline installation and integrity checks still run; the preceding candidate's compiled files remain available to its tests.

Preparation packs the current build, so rebuild after source edits. Keep the last qualified runtime while investigating a candidate. Installation scenarios exercise real package transactions and can need registry access. See [managed packages](specs/26-managed-plugin-packages.md) and [independent plugin authoring](packages/plugin-tools/README.md) for their respective workflows.

Remote Host delivery also needs the system OpenSSH client and server. `tests/ssh-project-packaged.spec.ts` relocates a packaged application or AppImage, supplies an unusable development-package override, and exercises its bundled Host through a separate test-owned SSH server. Set `ROVE_TEST_EXECUTABLE` to the candidate executable and run it with `tests/packaged.config.ts`; `ROVE_TEST_REMOTE_HOST_ARTIFACTS` selects its evidence directory. The source counterpart uses `ROVE_REMOTE_HOST_PACKAGE`. Run packaging and these Electron scenarios sequentially. The release qualifier includes source, portable and AppImage SSH journeys; native Windows and cross-target Host acquisition remain separate work in [Remote Host desktop delivery](specs/131-remote-host-desktop-delivery.md).

Application version changes additionally require the shared `release-upgrade-managed.spec.ts` and `release-upgrade-packaged.spec.ts` journeys. Set `ROVE_TEST_PREVIOUS_EXECUTABLE` to a real retained predecessor, and select the new seed with `ROVE_TEST_RUNTIME` or the new packaged binary with `ROVE_TEST_EXECUTABLE`. Keep the original registry origin across both applications so pnpm can use its existing offline metadata. Verify failed-candidate recovery, exact retained user/plugin state and later package removal before promoting the new default. Finish packaging before inspecting its archives or launching their contents. See [Versioned release upgrades](specs/107-versioned-release-upgrades.md).

Desktop update changes require `tests/desktop-updates-desktop.spec.ts`, the corresponding managed journey and `tests/desktop-update-feed-desktop.spec.ts`, plus the packaging unit cases. Retain native model-write shutdown, renderer recovery and package-transaction regressions. The native journey substitutes the external updater boundary while retaining the original coordinator and actual Host; the HTTPS journey uses real metadata and download-integrity handling but observes final installer handoff without executing its fixture bytes. Neither proves actual packaged replacement/relaunch or public delivery. Use a separate candidate and preserve the current qualified default until those release workflows pass; see [Desktop update delivery](specs/108-desktop-update-delivery.md).

Actual replacement requires both cases in `tests/appimage-upgrade-packaged.spec.ts` with completed predecessor and candidate AppImages. Preserve the generated update channel when redirecting the feed to the test server. Keep the real installer and process launch, attach to the automatically launched successor, and verify executable bytes, native process retirement, retained user/plugin state and exact draft submission. Isolate default native paths with XDG variables. The custom case supplies `--user-data-dir` only to the predecessor and observes the original updater's inherited environment without inserting a profile argument or marker. Use `ROVE_TEST_APPIMAGE_UPGRADE_ARTIFACTS` to retain a separate milestone's evidence. Run Electron suites sequentially. See [Actual AppImage release upgrades](specs/109-appimage-release-upgrades.md) and [Native profile restoration](specs/110-update-profile-restoration.md).

Native update-profile changes also require `tests/update-profile-desktop.spec.ts`: preserve both Electron storage paths before single-instance ownership, consume the existing update marker, retain explicit directory priority and leave ordinary launch semantics unchanged. Keep the original updater and Harness implementations intact.

After changing Rove's published service declarations, run `pnpm generate:api` and review the generated changes. `pnpm verify:api`, `pnpm verify:harness` and `pnpm verify:shell` check the recorded APIs and imports. `pnpm test` runs repository service tests and those gates; the Electron suites are separate.

## Qualify and deliver a release

The [release delivery specification](specs/116-release-delivery.md) documents the application/SDK artifact contract, local commands and GitHub workflows. `pnpm test:release` checks release integrity and publication refusal paths. `pnpm release:qualify` runs existing SDK, source, managed and packaged journeys sequentially against completed artifacts; it does not rebuild them. Select an explicit predecessor bundle to verify application and author-workspace upgrades. Add `--powershell /absolute/path/to/pwsh` to include visible and Agent-owned PowerShell workflows in every application stage; its preflight refuses an unavailable interpreter.

Dispatch `Publish Rove release` from the exact `v<version>` tag after configuring the repository's `release-publish` environment. Its publication job consumes the successful qualification job's exact assets without rebuilding. The initial workflow publishes manual-download builds; it does not deploy an automatic-update service or publish the SDK to npm. Public and hosted-CI qualification remain pending until their actual execution.

## Update upstream integrations reproducibly

Agent-terminal changes should exercise `packages/runtime/test/agent-terminals.test.ts` and the shared `agent-terminals-desktop.spec.ts` / `agent-terminals-managed.spec.ts` / `agent-terminals-packaged.spec.ts` journeys. Retain visible terminal context/input, Preset selection, dynamic plugins, page reconnection, permissions and Host-provider lifetimes. The original backend's per-Agent mode fence tracks one registry: persistent shell consumers and explicit terminal tools must share that registry. Verify actual processes, owner refusal, mode-change refusal, canonical replay and Cordis-owned cleanup; see [Agent terminal sessions](specs/104-agent-terminal-sessions.md).

Set `ROVE_TEST_PWSH` to an installed PowerShell executable to run the optional PowerShell backend case in that runtime test. It selects the original backend and persistent consumer through ordinary configuration, then verifies real process state, permission fencing, shell reset and disposal. PowerShell-on-Linux evidence does not qualify Windows behavior, and the test executable is not bundled with Rove.

Terminal reconnection changes should exercise `packages/runtime/test/terminal-connection.test.ts`, original saved-output/process tests, and the shared `terminal-reconnection-desktop.spec.ts` / `terminal-reconnection-managed.spec.ts` / `terminal-reconnection-packaged.spec.ts` workflows. Retain terminal close/quit cleanup, native capability replacement, workspace navigation, terminal-only startup and attachment-draft regressions. Renderer-crash recovery must inspect the same native WebContents: Playwright retains the old Page's crashed state even after Electron reloads its renderer. See [Terminal page reconnection](specs/103-terminal-page-reconnection.md).

Native renderer-recovery changes additionally exercise the shared `renderer-recovery-*` journeys, the initial-document regression and the pending-installation workflows. Observe actual process termination, same-window automatic reload, native dialog choices, active Agent work and exact draft bytes. Start installed recovery journeys from the independently installed native application after initial preparation. Await native `did-finish-load` before evaluating a recovered page; executing JavaScript in the crashed context can leave an observation pending. Keep Electron suites sequential and retain the previous qualified seed until packaged workflows pass. See [Renderer recovery](specs/105-renderer-recovery.md).

Attachment-draft persistence changes should exercise the shared `attachment-drafts-desktop.spec.ts` / `attachment-drafts-managed.spec.ts` / `attachment-drafts-packaged.spec.ts` journeys and the Conversation, native-capability and Workspace navigation composition regressions. Retain ordinary attachments, queue editing and child image/file/terminal scenarios. Verify exact restored bytes and ownership, failed-save recovery, explicit damaged-record discard, original submission reconciliation, pending-write removal and shutdown. Wait for the original background-child completion notification before measuring restoration-only model requests. The storage/controller insertion sources are part of the reproducible importer; see [Durable attachment drafts](specs/102-durable-attachment-drafts.md).

Do not hand-edit an imported runtime artifact alone. Change the owning import transformation, reproduce its source and built outputs from the pinned upstream revision, and verify the resulting manifest. Keep the upstream checkout separate from Rove. [Reproducible Harness imports](specs/58-reproducible-harness-builds.md) describes the full rebuild and comparison workflow. Preserve upstream license files and document every retained adaptation in the vendor provenance.

## Prepare a release

Follow [Application and SDK release delivery](specs/116-release-delivery.md) to build, package and qualify matching application and SDK artifacts. Use a fresh output directory and retain the exact candidate while its sequential native tests run. The [capability status](specs/101-capability-status.md) identifies the prepared default and which candidate stages have actually completed.

The GitHub publication workflow is dispatched from the matching version tag. It qualifies the selected source, then publishes those exact artifacts through the separate `release-publish` environment. It currently produces manual-download Linux x64 releases; configured update hosting, npm SDK publication and other-platform delivery require their own setup and verification. See the specification's [GitHub workflow instructions](specs/116-release-delivery.md#github-workflows) for repository configuration and predecessor selection.

## Describe a contribution

For real-model work, use the explicitly selected remote provider and environment
credential described in [Real-model qualification](tests/real-model/README.md).
The local selection record is excluded from Git. Ordinary service tests use
deterministic HTTP fixtures and do not require model inference. The
[cloud setup guide](docs/cloud-models.md) covers manual Responses configuration.

Explain the user-visible problem, resulting behavior and relevant validation. Link the affected specification and update its current limitations when behavior changes. Report the exact scope of source, installed and platform checks; keep incomplete requirements open. Include steps to reproduce failures and remove credentials or private workspace contents from logs and screenshots before sharing them.

Child image changes should run `packages/runtime/test/subagent-images.test.ts` and the shared `subagent-images-desktop.spec.ts` / `subagent-images-managed.spec.ts` / `subagent-images-packaged.spec.ts` journeys. Retain ordinary attachment and original Subagent regressions. See [Images in child conversations](specs/96-child-image-input.md) for ownership, qualification and remaining file limitations.

Child terminal-context changes should run `apps/desktop/test/subagent-input.test.ts` and the shared `subagent-terminal-desktop.spec.ts` / `subagent-terminal-managed.spec.ts` / `subagent-terminal-packaged.spec.ts` journeys. Retain ordinary terminal-context, attachment, queue and child-image regressions. The native adapter must use the original Host child-delivery wrappers and retain exact parent authorization; see [Child terminal context](specs/97-child-terminal-context.md).

Model migration changes should run `apps/desktop/test/model-migration.test.ts` and the shared `model-migration-desktop.spec.ts` / `model-migration-managed.spec.ts` / `model-migration-packaged.spec.ts` journey. Retain native profile, saved-route, original Models and CLI regressions. Verify explicit storage review, unchanged route identity, failed-write recovery and shutdown while an admitted write is held. CLI/SDK/ACP checks must use the tested installation's executable and bundled Node. See [Move native profiles to Models](specs/98-native-model-migration.md).

Saved-module startup changes should exercise `packages/runtime/test/module-startup.test.ts`, `apps/cli/test/module-startup.test.mjs` and the shared `module-startup-desktop.spec.ts` / `module-startup-managed.spec.ts` / `module-startup-packaged.spec.ts` journey. Retain module-manager, project-Client, export and native-capability lifetime regressions. Restoration must use the original user-run path without waking an idle Agent or approving an Agent-requested update. See [Saved module startup](specs/99-saved-module-startup.md).

Child-file changes should exercise `apps/desktop/test/subagent-input.test.ts` and the shared `subagent-files-desktop.spec.ts` / `subagent-files-managed.spec.ts` / `subagent-files-packaged.spec.ts` journey. Retain ordinary attachments, child images/terminal context, original Subagent and native-capability composition regressions. Exact parent receipts, cold uploads without model execution, failed-send retry, empty/binary files, queue editing and provider withdrawal must retain the original ownership rules. See [Files in child conversations](specs/100-child-file-input.md).

Remote multi-client changes should run `apps/desktop/test/remote-clients.test.ts`, the related layout/history/saved-connection tests and `tests/remote-clients-desktop.spec.ts`. The native scenario uses two independent desktop profiles and a separate Host. Set `ROVE_TEST_SOURCE_APPLICATION` to an isolated compiled desktop directory when a retained release qualifier is using the default build; the remote Host and supported native fixtures consume that same directory. Keep encrypted-sign-in regressions on a session with a real Secret Service; a private D-Bus session without one cannot qualify OS-encrypted storage. See [Independent remote desktop clients](specs/138-remote-clients.md).
