# Saved module startup

**Status:** Qualified in source, independently installed and packaged Linux x64 applications. Its runtime is retained as the predecessor of the [child-file checkpoint](100-child-file-input.md), which preceded the current [attachment-draft checkpoint](102-durable-attachment-drafts.md). The full [product completion plan](09-product-completion.md) remains active.

## User workflow

Open **Modules → Review source → Run and start with workspace** to run the inspected saved module and remember its startup choice. The choice applies to saved modules and installed saved-module packages, including Host-only, Client-only and combined modules. Source and startup state are global to the application data home; live runs and views remain owned by the workspace that starts them. Existing custom modules stay manual until selected. Unchanged enabled application templates retain their existing automatic behavior.

Reopening the project starts the selected saved source through the original Harness runners. Saved workspace layouts reconnect to its stable view IDs. A new Host starts fresh plugin state. Reloading the page reattaches the original Client to an already running Host version and retains that Host's state. Successful restoration does not send a model request. Original handler and render-failure feedback continues to belong to Harness.

**Disable**, **Stop** and **Stop all modules** retain their durable disabled state and prevent automatic activation. **Enable** restores the existing startup choice. **Use manual startup** changes future startup without stopping the current run. Startup choices belong to the global module catalog, including when multiple workspaces use the same module name.

The choice covers the inspected manifest and declared source halves. Editing them, installing a source revision, or receiving changed package source pauses automatic startup until the user reviews and chooses the new version. The Modules button includes these entries in its review count. Files and an existing live run remain available. Unsaved runtime repairs do not replace the selected saved version or receive automatic Client activation.

The CLI uses `/module review NAME` to show both source halves and the digest, `/module startup NAME DIGEST` to remember that exact version, and `/module startup NAME off` to keep startup manual. Changing this choice leaves the current run unchanged. Headless startup prepares selected Client packages without opening an Agent approval request; a connected desktop remains necessary to load their interfaces.

## Original ownership

`ModuleRegistry` stores an optional `startup` map in the version-1 `<data-home>/module-state.json`. Each entry contains the reviewed source digest, or `null` for explicit manual startup. Existing records without this field remain readable. The original directory lock and atomic write own state updates; failed writes do not update the in-memory choice. Recovered interrupted installations retain their disabled state.

The existing project scan starts selected Host-only source and prepares selected Client packages without creating a model-driven run request. The ordinary native integration plugin observes the original Session selection and native module changes. It asks for the exact ordinary conversation's eligible saved packages, then calls Harness's original `startUserRun` interface. This is the user's retained startup choice; it grants no approval to another package or an Agent's pending update. The original runner continues to own activation, page-local state, dependency waiting, failures and disposal. No evaluator, permission model, scheduler or isolation mechanism is added.

Client restoration uses the original module owner, including after conversation changes in the same project. Stale native reads are discarded after selection, module events or Host transitions. A stopped or failed run is not automatically retried in the same page. Ordinary controls remain available for repair. With the native integration plugin or required conversation services withdrawn, automatic Client restoration is unavailable until that composition returns. Terminal-only startup retains its existing restriction on Agent-owned generated modules.

## Verification

Runtime scenarios exercise reviewed custom Host startup, manual and disabled modules, changed source, invalid durable state, installed-package registration and updates, and preservation of original Agent-requested approvals. The shared source/installed/packaged Electron journey verifies source review, automatic reopening, saved view layout, Host-state retention across page reload, disabling while a startup read is held, manual startup, changed-source review and independent project choices. It also verifies multiple saved modules, a Client-only contribution and an activation failure that remains actionable without retrying or blocking the other modules. Its local model endpoint counts unexpected model execution. A real-process CLI journey checks source inspection, stale-digest refusal, headless Client preparation and persisted manual selection. The exported-module journey covers automatic startup of an independently installed archive and review after a package update.

Six focused startup runtime cases pass, alongside the affected package and installation-recovery regressions. Two real-process CLI cases pass in source, and the startup journey passes with the independently installed and packaged CLIs using their bundled Node. Production build, typechecking and API/import/shell gates pass.

Five distinct source Electron scenarios, three independently installed scenarios and four packaged scenarios pass across focused runs. These cover saved startup, module management, project Client runs, export/install/update, native capability withdrawal/restoration, packaged plugin transactions, legacy-data recovery and actual AppImage launch. Successful restoration and the tested activation failure produce zero model requests. The first installed export run reached restored startup but failed navigation because its old fixture intercepted Electron's dialog rather than the original Linux directory-picker command. Reusing the existing native-picker fixture corrects the test; the complete exported-package journey passes without changing navigation or runner implementations.

All 4,946 Harness imports and the dependency lockfile remain unchanged. Both prepared and packaged seeds match 225 packages, 5,369 non-manifest files and 225 normalized manifests. All 795 portable-archive files and their permissions match the tested unpacked application. Source, installed and packaged failure controls and AppImage presentation were visually reviewed. Evidence and retained initial failures are recorded in `.artifacts/module-startup/checkpoint.json`. No full repository suite or new upstream compilation is claimed.

## Local artifacts and remaining scope

The retained runtime `.desktop-build/runtime-module-startup` and `.desktop-build/runtime-before-child-files` have seed SHA-256 `5af9e6e7ab1d1ec90b0005b9706becd8e94974e1e6f273157604b9387420cf80`. Its predecessor remains at `.desktop-build/runtime-before-module-startup`, with seed SHA-256 `2bf66e53b895286b48d01a0b35c0a5492015c311576e873d8c87a2b948d6a373`. The current prepared default belongs to the [attachment-draft checkpoint](102-durable-attachment-drafts.md).

Matching artifacts are under `.desktop-build/packaging-module-startup/`:

- `linux-unpacked/rove`
- `rove-0.1.0-alpha.2-linux-x86_64.AppImage`
- `rove-0.1.0-alpha.2-linux-x64.tar.gz`
- `release.json` and `SHA256SUMS`

The original installer reuses existing same-version profiles. Local promotion neither upgrades those profiles nor publishes a release. Cross-platform release qualification, arbitrary live-state persistence, broader provider composition, real-model authoring quality and public distribution remain in the full product plan.
