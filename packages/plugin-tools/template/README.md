# My Rove plugins

This project carries its matching SDK in `.rove-sdk`, including `release.json` with the Rove version and pinned Harness revision. Keep that directory and `pnpm-lock.yaml` when sharing or moving the project. If dependencies have not been installed, run `pnpm install --ignore-scripts --frozen-lockfile`. Use `--offline` only after the registry dependencies have been cached. Creating and compiling this project does not require the initializer or the Rove source tree.

Run `pnpm build` from this directory. The original Harness tooling compiles the Host, generates Host/Client Typert and Remote artifacts, then checks and bundles the TSX/CSS Client. The example publishes a Host counter and a Client heading service. Its Client registers its generated reflection through the original Fiber-owned Typert registry, making its API discoverable through Rove's `RoveClient` Inspect provider. Edit `packages/example/counter/src` to change the example.

To run the example during development, launch a compatible Rove source application with `ROVE_PLUGIN_CONFIG=/absolute/path/to/this/directory/plugins.cordis.yml pnpm desktop:start` from its checkout. The example counter appears beside the terminal. Managed installations accept published bundles by name or local `.tgz` bundles through **Desktop Plugins → Install from file…**. They do not enable this source development channel. Public Rove installers and a plugin registry publication workflow are still pending.

For plugin development, run `pnpm dev` here and launch Rove with `ROVE_PLUGIN_DEV=1 ROVE_PLUGIN_CONFIG=/absolute/path/to/this/directory/plugins.cordis.yml pnpm desktop:start`. The command builds both faces first, then runs Harness's original bundler over the grouped packages and TypeScript watchers for both faces. Editing TSX or CSS rebuilds and replaces the Client view without restarting the Host or terminal. Component-local state resets. Client activation failures appear in the workspace; Host activation failures appear in Settings → Plugins → Plugin list. Correcting and rebuilding retries the affected plugin. The compiler terminal reports type and bundler errors. Do not run `pnpm build` concurrently with `pnpm dev`. Ctrl+C stops the watchers.

Host implementation edits rebuild and reload their Loader plugin, resetting its local state and reactivating its dependents. Keep the starter's `noEmitOnError` so type errors leave the preceding implementation output available. Successful compiler cycles regenerate Host/Client Typert artifacts. Client API changes reload through existing HMR; Host API changes require restarting Rove because its Loader caches metadata. Use `typertPlugin` from `@rove/plugin-tools/typert` in package configs so the compiler watcher owns generation without a competing cached bundler hook. Package manifest changes and newly added packages require restarting development. Typert errors appear in the terminal and a source repair retries; they do not roll back JavaScript already emitted by TypeScript. This development mode uses the original Harness WebServer on an automatically selected loopback port and forwards its event stream over the desktop protocol; ordinary launches and managed installations do not enable it. `pnpm dev --poll=1000` selects the bundler polling interval; TypeScript uses its fixed polling watchers.

`pnpm --filter @rove-example/counter pack --pack-destination /absolute/path/export` exports the package with its bundle patch and generated artifacts. The package uses the matching Rove SDK dependencies. This development workspace carries packed SDK copies in `.rove-sdk`; keep them and the lockfile when moving it. Dependency lifecycle scripts are not needed for the build workflow.

Add packages beneath `packages/<group>/<name>`, register their leaf compiler configs in the root Host/Client aggregates, and add the packages to the root dependencies and Cordis configuration. Host leaf configs use `tsconfig.node.json` so the original Typert build hook finds the workspace-level `tsconfig.host.json`. Follow the original manifest exports and `files` conventions for Typert artifacts; the generator validates them during the build.

Install the resulting plugin bundle in a managed Rove installation through **Desktop Plugins… → Install from file…**. Rove retains the archive independently of this workspace. **Replace from file…** accepts a replacement with the same package name. Installation restarts the workspace and closes its terminals; save temporary plugins first. Publishing to npm is optional.

## Visual integration

The example scopes its styles with CSS modules and inherits Rove's semantic
`--dsw-*` tokens. New profiles default to dark; support saved Light/System and
custom theme overrides as well. Keep readable content, neutral ordinary actions,
visible keyboard focus, compact 4–6px corners and at least 24px control targets.
Use tabular numbers for live measurements and pair status colors with text.
Provide empty, loading, failure and retry states as needed. Own styles and theme
subscriptions through the original Cordis lifetime. Custom visual treatments
are welcome; do not globally restyle unrelated views or remount on theme changes.

## Localized views

The counter uses the original Harness locale registry with its own
`example.counter` namespace. It ships English and Simplified Chinese copy.
Dictionary and subscription disposers belong to the plugin's Cordis scope;
the slot's `locale` property supplies a reactive, typed `t` prop. Label thunks
update tab names without replacing the view. User-renamed headings stay literal.

