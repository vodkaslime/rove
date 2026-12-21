# Host plugin development

## Edit and run

Run `pnpm dev` in an independent plugin workspace, then launch the source desktop with `ROVE_PLUGIN_DEV=1` and its explicit `ROVE_PLUGIN_CONFIG`. The development command completes the ordinary build before starting Host and Client TypeScript watchers and Harness's original continuous plugin bundler. tsdown's existing `packages/*/*` workspace selection includes Host-only packages as well as packages with Client faces. The starter enables TypeScript's `noEmitOnError` so a Host type error leaves the previous emitted implementation available to the bundler.

Editing a Host implementation emits its JavaScript, rebuilds its bundle and asks the original Cordis HMR plugin to reload the corresponding Loader entry. The replaced plugin's local state resets and its effects are disposed. Services with dependencies on that provider follow the original Cordis reactivation behavior. Unrelated application owners, including the conversation and terminal provider, remain mounted. This does not migrate arbitrary plugin state between implementations.

Client TSX/CSS edits keep the workflow documented in [Plugin development](32-plugin-development.md). The bundler owns both faces, so they are not rebuilt by competing Host and Client bundler processes. Both TypeScript watchers and the bundler belong to the development command: interruption stops them, and an unexpectedly exited watcher ends the command and stops its siblings. `--poll` configures the original bundler's polling; TypeScript uses its fixed polling mode.

## Original Host lifecycle

`CompositionOptions.pluginDevelopment` enables the original Host HMR service for the directory containing the explicitly selected plugin configuration. Rove supplies that option from the existing source-desktop development flag. The original watcher resolves the directory, excludes dependencies and hidden directories by default, tracks the module graph, clears affected module caches and remounts affected Loader entries. The app adds no evaluator, module-cache implementation or reload protocol.

An explicitly composed HMR service retains its own configuration. Source profile patch watching remains governed separately by `patchReload`; development does not change a startup-only profile into a live user-patch profile. Ordinary launches do not enable Host development watching, and managed runtime composition rejects the development option. Installed package transactions continue to activate through the original Host restart.

Host build errors remain visible in the author terminal. Import failures retain the original HMR rollback behavior. An activation failure can leave the replacement Fiber failed and its service unavailable; the original Settings plugin inventory reports that state. Correcting the implementation reloads the entry again. Rove does not imply that an activation failure preserves the old plugin's memory.

## API changes and remaining work

The development command now regenerates Host and Client Typert artifacts after successful compiler cycles, as described in [Watched plugin APIs](53-watched-plugin-apis.md). Client declaration changes use the existing Client HMR path. The original Typert Loader caches Host metadata and imported declarations, so changed Host services, events and Remote contracts require restarting Rove after generation. Host implementation edits with unchanged public declarations can reload. Adding packages or changing package manifests requires restarting development.

Use the original profile mechanisms for provider composition. This workflow does not qualify arbitrary replacement of the core Agent, Session, model, storage or terminal providers while they own active work. Cross-platform watching, real-model authoring quality, public SDK distribution and upstream package compatibility remain separate requirements.

## Verification

The runtime scenario edits a real Host module through native file notifications in a directory containing spaces, `#` and `%`, observes state replacement, checks removal of the previous event listener, observes activation failure and repair, and verifies unchanged Agent and terminal ownership. The app passes the directory as an encoded file URL to the original HMR `base` option. Shutdown disposes the repaired plugin. A separate scenario confirms that ordinary source launches have no Host watcher and managed development is refused.

The independent authoring Electron scenario edits real TypeScript while the actual development command runs. A Host type error must leave the preceding bundle and running counter unchanged. A valid implementation change resets the counter and changes its behavior without page navigation. An activation failure must appear in the original plugin inventory, and a repaired edit must restore usable Host calls. The existing Client reflection/HMR checks remain in place, and the same terminal retains its shell variable and session identity through the edits.

That workspace also contains a separately built Host-only factor provider, selected through a normal Loader entry. The counter declares its Cordis dependency on that provider. Editing the factor's JavaScript rebuilds its own bundle, replaces the provider and reactivates the dependent counter; the next UI action observes the new factor. This covers packages without a Client manifest and dependency-driven replacement in the actual desktop, rather than only a bundled package with both faces.

The Linux checkpoint passed 188 application tests (176 runtime, two CLI and ten desktop Host), application typechecking and the generated API gate. The final encoded-directory correction passed both focused Host HMR tests. Three distinct source Electron scenarios passed across independent authoring, Client activation failure/recovery and typed Remote subscriptions; the authoring scenario was verified again after serializing its shared Agent submission and approval gestures. A fresh 184-package offline seed passed both managed scenarios for published Client APIs and registry installation, update, incompatible-update recovery and removal. All 4,012 Harness source/artifact hashes, both shell source/license hashes and the affected documentation links passed verification. Source and installed screenshots were reviewed, and test-owned processes exited. These checks use scripted model responses and do not qualify real-model authoring quality or other platforms.
