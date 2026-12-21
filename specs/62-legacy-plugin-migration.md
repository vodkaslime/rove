# Legacy plugin source migration

## Upgrade contract

The standalone SDK initializer accepts `rove-create-plugin migrate <old-project> <new-directory> [--offline]`. It upgrades a copy of a Rove SDK author workspace and compiles it using the current original Harness toolchain. It never changes the original project, overwrites an existing destination, or creates the destination inside the original tree. The expected input is the documented `packages/<group>/<package>` layout with the root Host/Client compiler aggregates and `@rove/plugin-tools` development dependency.

The fixed identity catalog at `packages/config-migration/package-identities.json` records 196 observed former package names and their canonical identities, including Cordis and cosmokit. It was derived from the preserved source manifests before namespace conversion. The SDK release embeds that catalog. Rove-owned integration helpers retain their existing identities. This is migration data, not an alias resolver or runtime compatibility layer.

## Source and configuration changes

Migration copies ordinary files and preserves original source bytes in the input project. Git metadata, `node_modules` and TypeScript incremental caches are excluded. Source symlinks and special filesystem entries are refused before creating the destination. Existing local SDK files are retained in the copy, while the matching release packages replace their current counterparts.

The command rewrites dependency keys and matching SDK versions, peer metadata, and original Client/profile package declarations. It preserves unrelated package fields and custom dependency constraints. It replaces SDK overrides and starts dependency resolution from the new release's verified lockfile. This is an SDK upgrade, so the resulting dependency graph can change; authors must review the new lockfile. Dependency lifecycle scripts remain disabled.

After installation, migration uses TypeScript from the original Typert generator to parse source. It updates static imports, re-exports, import types, ambient module augmentations, literal dynamic imports, `require` and `require.resolve`. It preserves comments, quotes and unrelated strings. Remaining string literals that name old packages enter the report for manual review. Computed imports and custom runtime registration code are not automatically translated. Conventional `lib`/`dist` output trees are excluded from rewriting and are rebuilt by the original compiler/bundler.

Cordis YAML entry names, insertion lists and explicit groups are migrated through a YAML document parser. Comments and unevaluated `!!js` expressions remain present. Other configuration strings are not globally rewritten. A migrated original Cordis tools entry receives `registerInspectProviders: false` when absent, retaining old Rove's Host-owned discovery providers. A dynamic Cordis tools configuration requires manual review rather than an invented replacement expression.

The command runs the project's existing build after conversion. A successful build records `phase: built` in `.rove-sdk/migration.json`, with changed paths and unresolved legacy strings. That result establishes compilation, not universal runtime compatibility. An installation, migration or build failure retains the copy and report at the failed phase; the author can repair it with ordinary pnpm commands. Cancellation uses the initializer's existing owned subprocess path.

## Verification and remaining work

Parser tests exercise module references, subpaths, augmentations, ordinary-string preservation, nested configuration, comments, unevaluated code, invalid YAML and dynamic-policy refusal. The standalone SDK integration creates a historical source fixture, migrates and builds it from the actual installed archive, checks that original files are unchanged, verifies generated Remotes, reinstalls the result with its frozen lockfile, and exercises a failed build followed by source repair.

The managed Client reflection scenario consumes a migrated historical workspace. It exports the rebuilt package and uses the original desktop package manager to install, interact with, inspect, compose, reload and remove it. The historical fixture is source input; it is not evidence of an old installed application's upgrade path.

Linux qualification passed all three parser tests, the complete standalone SDK integration including source migration/failure repair, and the managed Electron scenario against the qualified 199-package runtime. All 4,286 Harness import hashes still match; no runtime algorithm or imported package was changed. The application dependency graph is unchanged. Source migration runs only when explicitly invoked on an author workspace copy.

[Installed profile migration](63-installed-profile-migration.md) now handles known previous desktop profiles and copies user presets into a preserved new generation. Arbitrary saved dynamic modules, custom preset JavaScript migration, binary-only third-party plugins, automatic SDK version upgrades and non-Linux qualification remain pending. The desktop release manager's original staging, health checks, journal and rollback remain the intended owner of application upgrades. Source migration is a prerequisite for rebuilding packages with embedded old Client identities; it does not replace that remaining release work or narrow the full [product completion plan](09-product-completion.md).
