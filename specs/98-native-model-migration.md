# Move native profiles to Models

**Status:** Qualified in source, independently installed and packaged Linux x64 applications. Its qualified runtime is retained as the predecessor of [Saved module startup](99-saved-module-startup.md). The full [product completion plan](09-product-completion.md) remains active.

## User workflow

Open **Saved profiles**, select an existing profile and choose **Move to Models…**. Save or reload unsaved edits first. The review names the connection, settings document and credential file. For an authenticated profile, it explicitly explains that the API key will move from OS encryption into Harness's local, unencrypted credential file. **Keep saved profile** leaves both stores unchanged. Only the confirmation button authorizes the move.

The resulting provider appears in **Settings → Models** and keeps the existing provider route, model, endpoint and adapter configuration. Existing conversations and the future default retain their selections. The native profile and encrypted key are removed only after the original provider is saved. Future edits use the original Models page.

The completion view gives the settings path and provider route. Set `ROVE_SETTINGS_PATH` to that document when starting the CLI, SDK or ACP. To resume the same canonical history, also select the same `ROVE_DATA_HOME` and workspace. SDK initialization explicitly supplies the retained provider route and model; ACP and the interactive CLI use the original saved default and Session selection rules.

This is an explicit transfer to the existing shared configuration system. Headless processes do not decrypt the desktop vault. Profiles that remain encrypted retain their desktop-only credential behavior.

## Original ownership and failures

The native application resolves its existing encrypted credential privately. The Host reads the original adapter's composed profile and changes only its credential reference to the conventional reference used by the original Models page. Original `Credentials.set` owns credential storage and file permissions; original revisioned `Settings.mutate` owns both configuration writes. No routing, credential-storage or configuration-migration engine is added. No imported Harness implementation changes.

Native profile and original provider revisions fence the user's review. A custom Models override is refused before copying a credential, unless it is the exact provider already written by an interrupted move. A different shared credential or environment-owned reference is never overwritten. A locked or missing native key refuses migration. Running Agent work prevents the operation.

The shared credential is written before the new provider references it, so a failed provider write leaves the native route usable. The user has already approved local credential storage; an incomplete move may leave that copied key in the original credential file. Retrying reuses the same value. A completed provider write followed by a failed native-list update retains the encrypted source and reports partial completion. Retrying can retire it without replacing the saved provider. Credential or provider changes made independently require explicit review instead of being overwritten. A failed removal of the unused encrypted key is reported after the provider has moved.

The operation does not rewrite Session logs, change the future default, select another model, start a replacement conversation or restart terminals. Ordinary source-profile startup, managed installation and packaged execution use the same native controls and original services.

Application exit and Host replacement drain the existing native model-write queue before withdrawing the Client or Host. New native profile requests are refused once shutdown or replacement begins. This lets an admitted migration complete its original provider writes while those services remain available.

## Verification

The service regression covers actual original Settings/Credentials, an encrypted native fixture, model requests before and after transfer, canonical restart without the native catalog, retained capacities and image support, key privacy and file permissions. Refusal cases cover confirmation, both revisions, locked keys, custom overrides and an existing different shared key. Partial retirement retains the source and finishes on retry.

The shared Electron scenario exercises review, cancellation, unsaved-edit refusal, real OS encryption, original Models presentation, retained terminal and conversation identity, desktop restart, and actual CLI/SDK/ACP processes. Installed and packaged variants resolve their own CLI and bundled Node. It also holds an admitted migration while the user quits, verifies that Client shutdown has not begun, releases the write and checks the completed provider and retired native profile on disk.

Six distinct source, five independently installed and four packaged Electron scenarios pass across focused runs. They cover migration, native profile operations, saved-route selection, the original Models page, installed automation, registry package transactions, relocated application/plugin operation, legacy-data recovery and actual AppImage extraction-mode startup with Chromium sandboxing. The desktop service run passed 74 cases; the final focused migration run passed five cases, including the subsequently added keyless/default-selection regression. All 32 CLI cases pass. Production build, desktop typecheck, strict migration-test compilation and API/import/shell gates pass. No full repository test run or fresh upstream compilation is claimed.

The workflow exposed an SDK shutdown callback that left open stdin retaining the process. The callback now uses the original process-shutdown controller's exit-after-disposal path. The native quit regression also exposed Client withdrawal before admitted model writes had finished; shutdown now drains those writes before closing the Client and Host. Retained fixture failures include native startup readiness, the updated default-profile label, a save attempted before Agent settlement and an unsupported dynamic import inside Electron evaluation. Their corrections preserve the original product controls and use the actual packaged Host class for the held-write check.

All 4,946 Harness imports and the dependency lockfile remain unchanged from the child-terminal checkpoint. Prepared and packaged seeds match 225 packages, 5,369 non-manifest files and 225 normalized manifests. All 795 portable-archive files and their permissions match the tested unpacked application. Source, installed, packaged and AppImage screenshots were reviewed. Source hashes, evidence and retained failures are recorded in `.artifacts/model-migration/checkpoint.json`.

## Local artifacts and remaining scope

The retained runtime `.desktop-build/runtime-before-module-startup` matches `.desktop-build/runtime-model-migration-final`, with seed SHA-256 `2bf66e53b895286b48d01a0b35c0a5492015c311576e873d8c87a2b948d6a373`. The child-terminal predecessor remains at `.desktop-build/runtime-before-model-migration`, with seed SHA-256 `24c6cc7945177c530d98edaaacc07e897ece474e7835eac56dcce13038fa8266`.

Matching artifacts are under `.desktop-build/packaging-model-migration-final/`:

- `linux-unpacked/rove`
- `rove-0.1.0-alpha.2-linux-x86_64.AppImage`
- `rove-0.1.0-alpha.2-linux-x64.tar.gz`
- `release.json` and `SHA256SUMS`

The original installer reuses existing same-version profiles. Local promotion neither upgrades those profiles nor publishes a release. Unmigrated encrypted credentials remain desktop-only. Real-provider quality, public distribution, other platforms and every other requirement in the [product completion plan](09-product-completion.md) remain open.
