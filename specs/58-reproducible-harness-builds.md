# Reproducible Harness imports

## Maintainer workflow

`pnpm harness:rebuild --source /path/to/deepseek-harness --check` builds the revision recorded in `vendor/harness-import.json` in two independent checkouts. The supplied repository is only a Git object source: its working files, installed dependencies and existing build outputs are not copied. Each checkout installs the upstream frozen lockfile with its exact pnpm version, then runs the original native and Host/Client library build commands. Rove's existing importer runs against those outputs in a separate candidate tree.

The command retains build logs, candidate packages and `report.json` under a fresh `.artifacts/harness-rebuild-*` directory. `--output` selects a new directory outside the source repository and refuses an existing destination. `--revision` selects an explicit full commit for an upstream update. `--offline` requires a populated dependency store. `--once` is useful for investigation but does not establish reproducibility. The upstream repository and active vendor files remain unchanged by this command.

The report records the commit, Node/pnpm/platform identity, both upstream lockfile hashes, Rove importer inputs, the explicit build environment and every candidate difference. Public `DSH_CLIENT_*` environment overrides are cleared. The original `repositoryClientBuildEnvironment` helper supplies the pinned upstream version and commit before the temporary CSS-path adaptation; the library build uses production mode. The importer copies the complete checked helper family, including later adapters. Each candidate passes the existing import hash verifier, including the original Cordis and cosmokit foundations. Two different checkout paths must produce matching original/imported hashes for every recorded file. With `--check`, the candidate must also match the active snapshot. A failure leaves its logs and candidates available for inspection.

Upstream compilation uses each isolated checkout's installed dependencies. Only Rove's integration compiler and the desktop helper's declared build dependencies resolve through the installed Rove toolchain; its lockfile and importer files are fingerprinted. The ordinary application build continues to consume the checked-in snapshots, so contributors need neither the upstream repository nor its complete compiler tree to run Rove.

Review the report and relevant source changes before importing a candidate into the active app with the existing `node scripts/import-harness.mjs /path/to/rebuild/a/upstream` command. Then run the app's required checks and appropriate source/installed scenarios. A reproducible build proves the recorded artifact inputs; it does not establish behavioral compatibility with a new upstream version.

`.github/workflows/verify-harness.yml` configures the same two-build check on Linux with a pinned Node version and the manifest's upstream commit. It retains the report and step logs. This workflow is configured locally; a hosted CI result is not implied by local qualification.

Pull-request coverage includes all scripts and root package-manager/workspace
and TypeScript configuration. The former script allowlist omitted imported
helpers such as `harness-typert-package-paths.mjs` and
`harness-history-scheduling.mjs`; changing those files now requests the same
independent rebuild as changing the importer. Actionlint 1.7.11 passes for
this workflow revision; evidence is in
`.artifacts/workspace-agent-guidance/import-workflow-review.json`. Import
algorithms and the pinned upstream revision remain unchanged.

## Build-path correction

The pinned Client preset used absolute CSS paths both in virtual module identities and as Lightning CSS's filename input. Consequently, clean checkouts in different directories produced different CSS class names and bundle comments. This affects copied Client bundles and independent plugin authoring.

The checked transformation in `scripts/harness-build-paths.mjs` supplies repository-relative, slash-separated CSS identities. The original loader still resolves the physical stylesheet for reads and watch registration. CSS compilation, exported class maps, plugin-owned style injection, source maps and runtime disposal remain original. The same transformation is used by the isolated upstream build and the imported authoring preset. Build adaptation hashes belong to the rebuild report; the original source file is restored in the isolated checkout before the importer reads its provenance.

## Current status-text integration

The dev.18 status-text correction exposed missing importer helpers and missing original version metadata in the library-only rebuild path. The command now copies all importer helpers and uses the original upstream metadata resolver before applying the CSS-path adaptation. Two fresh offline builds reproduce all 5,058 import records. After updating first-party manifests, the active dev.18 import equals an independent final import from the second upstream build. Reports are retained under `.artifacts/status-text-contrast/rebuild/` and `integration.json`. Application/native and release acceptance remain separate requirements in [Plugin status text](153-plugin-status-text.md).

## Compatibility boundaries

[Harness package compatibility](60-harness-package-compatibility.md) now preserves the original upstream package identities across Host, Client and generated metadata. Reproducible builds establish artifact provenance; compatibility is qualified separately through unchanged published packages, independent authoring and the installed application. The original Host and Client evaluators remain in use.

## Verification

The initial two-directory reproduction detected 24 differing Client bundles. After the recorded path correction, two clean builds produced identical hashes for all 4,286 recorded files, including 56 newly covered Cordis/cosmokit source, artifact and metadata files. After importing that candidate, the final `--check --offline` run repeated both clean builds and found zero differences between either candidate and the active snapshot. The original source repository remained clean.

Application typechecking, production builds, all 227 application tests, the generated API gate and both shell integration hashes passed. Four source Electron scenarios passed across independent plugin authoring, dynamic plugins, slots/theme and reminders. The authoring scenario independently reinstalls and rebuilds the same project at a path containing a space and compares the Host bundle, Client bundle/map and three generated Typert artifacts byte-for-byte. Existing CSS watching, Host/Client HMR, generation failure/repair and retained terminal ownership still pass.

A fresh 199-package offline seed passed both managed Electron scenarios: independent Client API installation/composition/reload/removal, and original registry installation/update/incompatible-update recovery/removal/restart. Source and installed screenshots were reviewed. Imported files pass the Git ignore check, and the new CI workflow parses; hosted execution has not been claimed. Public SDK publication, direct upstream plugin compatibility, release installers and other-platform qualification remain in the [product completion plan](09-product-completion.md).

[Complete source delivery](168-complete-source-delivery.md) includes original Cordis/cosmokit `.map` files in the foundation importer and Git-selected snapshots. All 30 files match both retained independent upstream builds and their emitted map references. They are upstream build artifacts; Rove does not regenerate their contents. This removes the previous need to supplement an independent source copy with ignored maps.
