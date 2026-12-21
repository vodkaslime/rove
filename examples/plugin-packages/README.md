# Load a local plugin package

From the Rove repository, after `pnpm install`:

```sh
ROVE_PLUGIN_CONFIG="$PWD/examples/plugin-packages/plugins.cordis.yml" pnpm desktop:start
```

The Focus timer appears beside the terminal. Start, pause, and reset it with the original Harness Button component. Its duration formatter arrives from a separate package. Settings → Plugins → Plugin list shows the actual configured entry names, including `./focus-timer/index.js`.

`ROVE_PLUGIN_CONFIG` explicitly selects an original Cordis Include entry-list file. An absolute path works with any workspace; relative paths resolve from `ROVE_WORKSPACE`. The application does not discover and execute a workspace configuration automatically. Restart Rove after editing the file or a package. Remove the environment variable to return to the built-in composition; setting an entry's `disabled: true` omits that package on the next start.

Each package has a real Host entry, `dsh.client` metadata, and an exported Client artifact. The formatter is a Client library with a no-op Host entry, matching Harness's package convention. Both packages are explicitly composed by the entry list. A package listed in `dsh.client.external` must be a shared platform module or another composed Client package; installing an npm dependency alone does not add a Loader entry. Bare package names also work when installed in the configuration file's own Node package tree.

These tiny examples include readable, prebuilt `window.__ModuleLoader__.load({ id, factory })` artifacts. Factories share Rove's React, Cordis, stores, Slots, complete UI primitives, and docking kit. For a TypeScript/TSX source workspace with CSS and generated Remotes, use [Plugin authoring](../../packages/plugin-tools/README.md). Both package paths are separate from the original no-import temporary-plugin source format.

The Host entry contributes a system-prompt section. The Client entry owns its Slot contribution, and React disposes the timer on unmount. Host plugins follow Harness's cooperative trust and provider policies. This example does not introduce another evaluator or permission system.

Registry installation, extension bundle layers and transactional upgrades are available in [managed desktop mode](../../specs/26-managed-plugin-packages.md). The compiled source workspace supports ordinary npm package export. Saved modules can also produce installable npm archives through **Export plugin**, retaining their exact source and original runner activation; see [Saved-module package export](../../specs/37-module-package-export.md). Independent service namespaces, strict calls and subscriptions are covered by [Plugin Remotes and discovery](../../specs/27-plugin-remotes-and-discovery.md).
