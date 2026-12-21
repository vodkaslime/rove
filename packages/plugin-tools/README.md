# Plugin authoring

`@rove/plugin-tools` runs Harness's original Host compiler, Typert generator, Client compiler and Client bundler in that order. It uses TypeScript 6 from the generator's dependency tree without changing Rove's application compiler. The Client preset retains the original factory format, shared-module rules, CSS Modules, inline stylesheets and chained source maps.

Create a workspace without a Rove checkout using the [SDK matching your target application](../../docs/plugin-compatibility.md). Replace the archive path with the selected SDK:

```sh
rove_sdk=/absolute/path/to/matching-rove-sdk.tgz
pnpm --package "$rove_sdk" dlx rove-create-plugin /absolute/path/my-plugins
cd /absolute/path/my-plugins
pnpm build
```

`pnpm sdk:pack` produces this archive and its SHA-256 checksum in `.artifacts/sdk`. Public hosting and npm publication remain pending. See [SDK distribution](../../specs/61-plugin-sdk-distribution.md). The source-checkout convenience command uses the same template and creation path:

```sh
pnpm plugin:create /absolute/path/my-plugins
cd /absolute/path/my-plugins
pnpm build
```

The creator verifies the release template and refuses an existing destination. It copies the matching SDK packages into `.rove-sdk`, with local package overrides and a frozen lockfile, and installs them with its pinned pnpm. These are ordinary tarballs, not symlinks back to Rove. Keep `.rove-sdk` and the lockfile when moving the project: the adapted SDK packages are not yet published to a public registry. Installation skips dependency lifecycle scripts. If installation fails or is cancelled, the project remains available for inspection and `pnpm install --ignore-scripts --frozen-lockfile`. The standalone command also accepts `--no-install` and `--offline`.

SDK preparation starts from the Rove checkout's locked registry snapshots. pnpm resolves the template's workspace and SDK tarball entries once, retaining compatible registry versions from that baseline. Every workspace created from that archive starts with the same resolved lockfile; the creator does not perform a fresh resolution. The first install can still need registry access. Offline installs require the registry packages to be present in the local pnpm store.

The generated counter has a TypeScript Host service with `@Remote` methods, a published Client service for its heading, a TSX Client view, CSS Modules and an original Cordis bundle patch. `pnpm build` generates the Typert Host model and typed Remote descriptors, generates Client reflection through the original workspace hook, then checks and bundles the Client. Type errors and invalid artifact declarations fail the build; runtime implementations of other Harness plugins cannot be inlined into Client bundles. Ordinary library dependencies can be bundled, while shared Client packages must be declared in `dsh.client.external` and composed in the application.

For an earlier Rove SDK project using rescoped runtime package names, the standalone initializer also offers `rove-create-plugin migrate /path/to/old-project /path/to/new-project`. It copies and rewrites supported source/configuration references, resolves the current SDK and builds the new copy without changing the original. Review its migration report and dependency lockfile. See [Legacy plugin migration](../../specs/62-legacy-plugin-migration.md) for supported inputs and limitations.

For an existing workspace using canonical package names, invoke the selected initializer with `rove-create-plugin upgrade /path/to/my-plugins /path/to/upgraded-plugins`. It preserves the original, replaces SDK-owned archives and dependency declarations, retains custom source and dependencies, resolves a new lockfile and builds the copy. Review `.rove-sdk/upgrade.json` and the lockfile before exporting. `--offline` uses cached registry dependencies. An install or build failure retains the copy for repair. See [Plugin SDK upgrades](../../specs/106-plugin-sdk-upgrades.md) for qualification and supported layouts.

Run this from the Rove checkout after building the author workspace:

```sh
ROVE_PLUGIN_CONFIG=/absolute/path/my-plugins/plugins.cordis.yml pnpm desktop:start
```

The example uses a bare package entry so the original Typert Loader discovers its metadata from the configuration's package tree. The root manifest links the example workspace package. Add new packages under `packages/<group>/<name>` and list their Host and Client leaf configs in the corresponding root aggregates. Keep Host leaf configs named `tsconfig.node.json`; the original build hook locates the root aggregate through `tsconfig.host.json`. The aggregate files carry compiler settings as well as references because the generator uses them for its independent analysis programs.

The original bundler's manifest lookup and the SDK bundler watcher also recognize flat `packages/*`, `apps/*` and `vendor/*` directories, allowing native application contributions to use the same build tools. When choosing those layouts, include the packages in the workspace's pnpm declaration, root tsdown workspace selection and TypeScript aggregates. Directory discovery does not register or activate a plugin; the existing package metadata and explicit application composition still control delivery. The Client purity gate continues to reject value imports of another Harness plugin's internal implementation.

`@rove/plugin-tools/client` exports the original `clientBundle`, `clientLibrary`, `clientOnly` and `staticLinked` helpers. `@rove/plugin-tools/typert` delegates to the original `typertPlugin`; during development its decorator transform remains active while the compiler watcher owns generation. Use this SDK helper in package configs to avoid a cached bundler hook overwriting regenerated artifacts. Package configs select their phases explicitly. A Client service that publishes reflection adds the original `./client/typert` exports/files; `rove-plugin build` invokes the original Client-face workspace hook before Client tsc, allowing the source to import its own generated artifact. Register that contribution through `ctx.typert.register` from the plugin's owning context, as in the starter. Host and Client entry modules follow the original `src/index.ts` and `src/client/index.ts` convention; put JSX components in adjacent `.tsx` files when publishing Client reflection. Agents can query the desktop's `RoveClient` Inspect provider for those live contracts. See [Published Client APIs](../../specs/50-client-plugin-reflection.md).

To export the built example as an ordinary installable bundle:

```sh
pnpm --filter @rove-example/counter pack --pack-destination /absolute/path/export
```

The tarball includes the compiled Host/Client, source map, declarations, generated Typert/Remote artifacts and bundle patch. Its runtime dependencies must be available in the receiving Rove-compatible profile. `dsh.bundle.patch` lets the managed package installer compose it. Install the exported bundle through **Desktop Plugins… → Install from file…** in a managed Rove installation. The app keeps its own copy and offers **Replace from file…** for later versions; see [Local plugin packages](../../specs/79-local-plugin-packages.md). Registry publication remains a separate author action.

Run `pnpm dev` in the author workspace, then launch the source desktop with `ROVE_PLUGIN_DEV=1` and its `ROVE_PLUGIN_CONFIG`. After an initial complete build, TypeScript watches both compiler faces and Harness's original bundler watches the grouped plugin packages, including Host-only packages. Client TSX/CSS edits replace the running Client view while Host state continues. Host implementation edits replace the affected Host plugin and reset its local state; dependent plugins follow Cordis reactivation while terminals and conversations continue. Keep `noEmitOnError` enabled, as in the starter, to prevent Host type errors from publishing new compiler output. Component-local state resets; owned styles and subscriptions are disposed. Client activation failures appear in the workspace; Host activation failures appear in the original Settings plugin list. A corrected rebuild retries the affected plugin. Build diagnostics remain in the author terminal. Ctrl+C stops all watchers. Do not run a separate build concurrently.

`rove-plugin dev --poll=1000` changes the bundler polling interval (default 500 ms); the TypeScript watcher uses its fixed polling mode. Successful compiler cycles regenerate Host/Client Typert artifacts, including changed Remote descriptors. Client API changes reload through the existing Client HMR path. Changed Host contracts require restarting Rove because the original Loader caches metadata; the compiler terminal prints that requirement after generation. Package additions, manifest changes and build configuration changes require restarting development. Typert contract errors leave the watcher available for source repair but do not roll back JavaScript already emitted by TypeScript. See [Watched plugin APIs](../../specs/53-watched-plugin-apis.md) for ordering, failure behavior and verification. Host implementation reload is documented in [Host plugin development](../../specs/51-host-plugin-development.md). Managed desktop installations do not enable this development channel. See [Plugin development](../../specs/32-plugin-development.md) for the original runtime and carrier composition.

Saved modules can also produce standard npm archives through **Export plugin** or the CLI's `/module export` command; see [Saved-module package export](../../specs/37-module-package-export.md). They retain Harness's plain JavaScript source and original runner activation, while this compiler workflow produces independent static packages. Public SDK releases remain work in the product completion plan.
