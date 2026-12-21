# Reuse saved source and activate it deliberately

Date: 2026-12-09. Development implementation following
[module navigation](191-module-navigation.md).

## Product behavior

Import module source in Modules opens the native file picker for a saved Rove
`module.json`. The user names the destination copy and creates a review draft.
The existing draft review then offers Save without running and Install and run.
The library selects the new draft and subsequently its saved project module.

The import dialog puts the destination name and folder first, with transfer
details and exact source available on demand. Its title and actions remain
visible while long source scrolls. Host/Client source supports keyboard and
horizontal scrolling within each code block; the manifest is inspectable too.
Conflicts and renaming consequences remain visible, and failed preparation
keeps the error beside the actions. Creating a draft does not run the source.

This works in source desktops without npm installation or a desktop restart.
In a remote workspace, the picker selects source on the user's computer; the
source snapshot is sent to that window's original Host and saved in the remote
project. The dialog identifies the destination. This does not browse remote
folders through a local filesystem path.

Manage → Make editable copy uses the same review flow for saved and installed
modules. The installed package remains an independent source. A copy receives
the selected project name and retains the source version, description and
capability descriptions. It is not linked to subsequent package updates.

Only the manifest and its declared `index.js` and/or `client.js` are transferred.
Source bytes are unchanged. Settings, credentials, extra files, running state
and unsaved runtime repairs are excluded. Renaming the project module does not
rewrite view IDs, settings namespaces or paths embedded in code. The dialog
explains this when a copy is renamed, because running both versions can cause
intentional Cordis shadowing or shared configuration. Customize with Agent for
an installed module now requests an editable project copy first.

The copied bytes form a snapshot for review. Changes to the source folder after
selection do not silently change the draft. Selecting the source again captures
its new version. Existing destination files are never overwritten by import;
name conflicts are shown in the dialog and enforced by the Host and original
review/install transaction.

## Save without running

The original draft transaction now has a save-only mode. It validates the exact
review digest, applies the same conflict checks and atomic file replacement,
and records the same applied draft and backup. It skips Host definition,
evaluation, Client activation and plugin adoption.

A new module is saved disabled with manual startup, including after restart.
Enable uses the original module runner and Client orchestration later. Saving
an update retains the current live version and selects manual startup. Details
show that saved files changed while that version was running. Loading the saved
version explicitly applies it. Existing Install and run behavior is retained.

Recovery remains the original directory transaction and module journal. An
interrupted installation retains complete source and review records; recovery
does not run the imported code. No second module registry, source installer,
sandbox, package store or execution runtime is introduced.

## Implementation

- `module-source.ts` reads the existing format without importing or evaluating
  code. Package source inspection reuses it. It accepts bounded regular files,
  rejects symlinked module directories and entry files, and retains the existing
  fixed entry-name validation.
- The native picker returns an inert source snapshot. Its caller must be an
  existing application window. The Host revalidates source and uses
  `ModuleRegistry.proposeImport` through its original per-project queue and
  draft store. The destination workspace must match the invoking page's selected
  project; a stale destination is rejected.
- Import drafts retain local provenance and have no automatic template startup.
  They do not inherit an original plugin/run identity, permission decision or
  startup choice. Original draft parsing now admits both local and generated
  custom source.
- `applyDraft(..., 'save')` shares file installation and receipts with the
  existing run modes. `savedChanges` is presentation metadata for retained live
  versions; scans also compare saved bytes with the loaded revision.
- Original module dialogs, native focus behavior, draft views and module
  selection handle the UI. Archive export remains the distribution route for
  installing a package through the existing desktop package manager.

## Verification and limits

Runtime coverage includes inert reads, excluded extra files, malformed manifests,
symlinks, exact source/version preservation, no Plugin definition during save,
disabled restart, competing imports, installed-package independence, retained
live runs, backups, manual startup and explicit activation of saved updates.
Existing module, draft, package, startup and interrupted-transaction cases remain
part of the regression checks.

The build, desktop and scenario typechecks, Harness/API/Slot/shell verification
and three Slot catalog tests pass. The targeted runtime suites pass 57 cases;
the four desktop scenarios for library lifecycle, source management, module
navigation and source reuse pass.

The native desktop scenario imports source between independent local projects
and into an independent remote Host, checks picker cancellation and wrong-file
errors, names and conflicts, focus return, no eager activation, retained terminals,
restart, enable/disable, and installed editable copies. It makes no model
requests. Screenshots are in `.artifacts/module-reuse/`.

Configuration migration, auxiliary-file packaging, dependency installation,
automatic source rewriting, personal/global libraries and generic multi-instance
modules remain separate work. Source reuse does not claim that every arbitrary
module will run unchanged in another project's environment. This is development
verification, not a packaged-release qualification.

```sh
pnpm desktop:build
pnpm --filter @rove/desktop typecheck
pnpm exec tsc -p tests/tsconfig.module-library.json
pnpm verify:harness
pnpm verify:api
pnpm verify:slots
pnpm verify:shell
pnpm test:slots
node --import tsx/esm --test packages/runtime/test/module-reuse.test.ts \
  packages/runtime/test/drafts.test.ts packages/runtime/test/modules.test.ts \
  packages/runtime/test/module-export.test.ts packages/runtime/test/project-packages.test.ts \
  packages/runtime/test/module-recovery.test.ts packages/runtime/test/module-startup.test.ts
pnpm exec playwright test --config tests/desktop.config.ts \
  tests/module-reuse-desktop.spec.ts tests/module-library-desktop.spec.ts \
  tests/module-manager-desktop.spec.ts tests/module-navigation-desktop.spec.ts
```
