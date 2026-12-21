# Saved-module package export

## User workflow

Each saved module has an **Export plugin** action. The dialog accepts an npm package name and exact version, then uses the native Save dialog to write a `.tgz` archive. Cancelling the dialog writes nothing. Export uses the inspected saved manifest and source; a later file edit rejects that export until the dialog is reopened. Running repairs must be saved first. Export does not stop or alter the current run and does not publish to a registry.

The CLI provides `/module export NAME PACKAGE VERSION OUTPUT.tgz`. The destination may contain spaces and resolves from the CLI's working directory. An existing destination is replaced on successful export; choose a new name to retain an earlier archive.

The archive is an ordinary npm package with `package.json`, `dsh.bundle.patch`, an ESM Host registration entry, the unchanged `module.json`, declared Host/Client source files and a README. It declares the exact matching `@rove/runtime` peer version. It contains no checkout links, SDK tarballs, workspace data, auxiliary module files, stored model credentials, session history or unsaved runtime versions. Source is included verbatim: references to local paths, external services or credentials embedded by the author are not rewritten or removed.

Install the archive through **Desktop Plugins… → Install from file…** in a managed installation, or install a published export by its package name and version. Both use the original npm resolution, staging, health checks, restart and removal transactions. Local archives remain available after the received file is deleted and can be replaced through **Replace from file…**; see [Local plugin packages](79-local-plugin-packages.md). Development profiles can install the archive using npm/pnpm when their matching Rove runtime is available, or extract it and explicitly compose its `plugin.js` through `ROVE_PLUGIN_CONFIG`. Publishing the extracted package is a separate user action. Public SDK/runtime registry releases remain delivery work.

## Installed modules and lifecycle

The exported Host entry calls `ctx.modules.registerPackage()` to register its source. It does not evaluate that source during startup or the installer's Host health check. Installed modules appear in **Workspace modules** with package provenance, **Enable**, **Disable**, **Review source** and **Export plugin** actions. Enable uses the existing module service and original Harness definition, Host runner and Client user-run flow. Client-only exports need no synthetic Host source. Installed packages do not add a new evaluator, compilation format, approval scheme or isolation mechanism.

Package identities use `package:<npm-name>` internally, separate from project directory names. A local module with the same original name can coexist without either overwriting the other. Different modules can still conflict if their authored code registers identical service or slot identities; export does not rewrite code to change those identities.

The registration belongs to its calling Cordis Fiber. Removing the owning package stops and undefines its runtime definition and removes its module entry. Original runner disposal retracts handlers, effects and Client UI. The module-registry event refreshes desktop cards after live registration or removal. Disabled preferences and reviewed startup choices persist in the global module catalog. New packages register as available and initially require explicit activation. **Review source → Run and start with workspace** remembers exact source for reopening through the original runners. Changed package source pauses this choice for a fresh review. Restart does not restore ephemeral execution state; see [Saved module startup](99-saved-module-startup.md) for qualification. Registered package source is an immutable snapshot until its owning package reloads; manual edits inside an installed package are not a live editing path. Source and save can retain a runtime repair as a separately named global module without writing into installed npm files.

## Archive implementation

The exporter stages its fixed file set beside the destination and uses the maintained `tar` library to create the standard `package/` archive. It replaces the destination only after packing succeeds and removes staging on completion or ordinary failure. The immutable snapshot and inspected digest keep export independent of a running plugin. Validation refuses invalid npm names and versions, malformed manifests and invalid source syntax. The original compile-only checks never execute the exported source.

This packaging step does not compile temporary source into a static plugin or infer npm dependencies. Generated code continues to consume the services actually composed in the receiving Rove runtime. The package's README makes the receiving-runtime and source-portability requirements explicit.

## Verification

`packages/runtime/test/module-export.test.ts` exercises unchanged source bytes, excluded auxiliary files, relocation, the exported Host entry, separate project/package identity, original handler execution, owner disposal, both-half and Client-only exports, retained disabled preferences, stale source refusal, invalid identities and failed writes preserving the destination.

`tests/module-export-managed.spec.ts` exercises the desktop export controls and native dialog cancellation, exports two source versions, deletes the original workspace, serves the real archives through the local npm fixture and installs them through the original managed installer. It checks Client interaction, disabled-state restart, updated source activation and removal. Native file selection is stubbed to choose the test destination; packing, npm transactions, Host execution and Electron rendering are real. Screenshots are written to `.artifacts/rove-module-export.png` and `.artifacts/rove-installed-module-export.png`.

`tests/module-export-desktop.spec.ts` uses an explicit original live profile, removes and reintroduces the package through its user patch, and checks module-card invalidation, effect cleanup and source-review activation. As in the original profile tests, successive simulated editor saves are separated beyond Chokidar's change-throttle window. `apps/cli/test/module-export.test.mjs` exercises real stdin, invalid-version recovery and an export path containing spaces.

Linux validation passed application typechecking and production build, the generated API gate and all 3,321 imported hashes. The full `pnpm test` run passed 124 tests: 116 runtime, one CLI and seven desktop Host tests; the subsequently added CLI export test also passed. Seven relevant source Electron scenarios passed across focused runs, covering dynamic/project plugins, the global panel, layouts, core profiles and live package removal/reintroduction. A final 146-package offline seed passed both managed Electron scenarios, including export, fresh installation after deletion of the source workspace, interaction, disabled-state restart, version upgrade and removal. The final export dialog and installed-module screenshots were visually reviewed. These checks do not qualify live-model authoring quality or non-Linux platforms.

Cross-platform validation, public publication and the broader product requirements remain in the [completion plan](09-product-completion.md).
