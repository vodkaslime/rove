# Local plugin packages

## User workflow

In a managed installation, open **Desktop Plugins… → Install from file…** and select an npm `.tgz` plugin bundle. Saved modules exported by Rove and independently built plugin bundles use the same entry point. The package must declare `dsh.bundle.patch` and satisfy the receiving runtime's dependencies. Cancelling the picker leaves the workspace running. The app keeps its own copy of the selected archive, so deleting or moving the received file does not affect the installed plugin.

Installed local packages show **Local archive** and **Replace from file…**. Replacement requires the same package name; the selected archive supplies its version. Package installation, replacement and removal retain the original staged pnpm transaction, Host health check, activation and rollback. A failed candidate preserves the previous installation. These operations restart the workspace, close terminals and jobs, and discard unsaved temporary plugins, as registry operations do. An active Agent must finish or be cancelled first.

Exported saved modules appear in **Modules** after installation. Review their source and choose **Enable** to run them through the existing Harness Host/Client runners. Installing an exported module does not execute its saved source during the candidate check. Independent static bundles retain their normal startup behavior. No package operation preserves arbitrary live plugin state.

## Source persistence

The selected file is read as one bounded snapshot and inspected with the existing `tar` dependency. It must be a regular file of at most 64 MiB, with exactly one regular `package/package.json` of at most 1 MiB. Package identity and bundle metadata are validated before pnpm installs it. Application-owned core packages cannot be replaced through this entry point. The ordinary registry-name input retains its original validation.

The original staged profile carries the archive under `desktop-plugin-packages/<sha256>.tgz` and records a relative `file:` dependency. Subsequent registry mutations and core release installation copy referenced archive bytes and verify their hashes before using them. The original profile transaction owns failure recovery. Successful replacement and removal prune unreferenced archives from the active profile; the previous profile remains available under the installer's existing rollback policy. A damaged or missing retained archive fails the operation instead of resolving an unpublished package from npm.

This is an additional package source in the existing installer, not another loader, evaluator, dependency resolver or permission model. pnpm owns extraction, dependency resolution and build policy. A local archive does not make its external dependencies offline; dependency downloads can still be required. Source development retains explicit Include composition and disables the desktop package manager.

## Verification

`apps/desktop/test/plugin-archives.test.ts` verifies exact bytes, registry-input separation, invalid or ambiguous metadata, non-bundle refusal and file-size/type limits. `tests/local-archives-managed.spec.ts` runs real pnpm and Electron against an independent installed runtime. It covers picker cancellation, unpublished Host/Client package installation, deletion of the received file, interaction, wrong-name refusal, failed candidate recovery, replacement, unrelated registry install/removal, core reinstallation after all author/received files are deleted, restart interaction and final removal. It requires that the unpublished package never be requested from the registry.

Linux qualification passed the final application build and desktop typecheck, 27 desktop service tests, five runtime export tests, one source Electron scenario and five installed Electron scenarios covering local archives, registry transactions, export, core configuration and download failure recovery. The fresh 216-package runtime passed offline preparation and external executable startup; all 5,138 packed non-manifest files and 216 manifest identities/source-declared fields match the build. The 45 desktop importer outputs match both retained pinned upstream trees, and all 4,771 recorded imports pass their hash gate. No new upstream compilation or full repository test run is claimed. The installation and export screenshots were reviewed. Evidence is retained in `.artifacts/local-plugin-archives-checkpoint.json`; the qualified runtime is promoted to `.desktop-build/runtime`.

Public distribution, broader plugin/version compatibility, other-platform qualification and the full product scope remain in [Product completion](09-product-completion.md).
