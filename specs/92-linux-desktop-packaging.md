# Standalone Linux desktop packaging

**Status:** Qualified locally on Linux x64. Public distribution, signing and update delivery remain open. [Versioned release upgrades](107-versioned-release-upgrades.md) records the latest prepared default and artifacts; this packaging checkpoint remains available and does not complete the full product plan.

## User workflow

The desktop release is intended to run without the source checkout or a
preinstalled Node.js or pnpm. Electron Builder produces an unpacked `rove`
application, an AppImage and a portable tar archive. The original desktop
installer creates the user-owned profile from the included offline seed.
Subsequent plugin installation retains the original pnpm transactions,
health checks, restart and rollback behavior.

The packaged shell keeps the source desktop package name so Electron's
default user-data location remains unchanged. Product and executable names
are Rove and `rove`; the Linux entry and window association use `rove.desktop`.

The initial target is the native Linux build architecture. The scripts
accept Linux x64 and arm64; successful x64 execution alone does not qualify
arm64, another distribution, macOS or Windows.

## Build

```sh
pnpm desktop:prepare
pnpm desktop:package
```

Packaging consumes the prepared seed, including its exact desktop version,
instead of mixing the seed with separately built desktop code. Maintainers
can preserve the current runtime and use a candidate:

```sh
pnpm build
node scripts/prepare-desktop-runtime.mjs .desktop-build/runtime-packaging-candidate --cache-runtime .desktop-build/runtime
pnpm desktop:package .desktop-build/runtime-packaging-candidate .desktop-build/packaging-candidate --dir
DISPLAY=:0 ROVE_TEST_EXECUTABLE="$PWD/.desktop-build/packaging-candidate/linux-unpacked/rove" pnpm test:desktop:packaged
```

Omit `--dir` to produce AppImage and tar artifacts. `release.json` records
the seed inventory digest, Node archive digest, Electron/pnpm versions,
shell dependencies and artifact hashes. `SHA256SUMS` accompanies archive
outputs. These hashes detect changed bytes; they are not publisher signatures.

The local artifacts for this packaging checkpoint remain under `.desktop-build/packaging-qualified`:

- `rove-0.1.0-alpha.2-linux-x86_64.AppImage`
- `rove-0.1.0-alpha.2-linux-x64.tar.gz`
- `linux-unpacked/rove`
- `release.json` and `SHA256SUMS`

Run the AppImage as an executable, or use
`./rove-0.1.0-alpha.2-linux-x86_64.AppImage --appimage-extract-and-run`
when using its built-in extraction mode. The extraction-mode launch is
qualified on this machine; FUSE-mounted execution is not separately qualified.
Extract the portable tar archive and run `rove` inside its top-level folder.

After building archives, set `ROVE_TEST_APPIMAGE` alongside
`ROVE_TEST_EXECUTABLE` when running `pnpm test:desktop:packaged` to include
the AppImage entry test. `pnpm test:packaging` verifies refusal of a damaged
cached Node archive. Large build/test temporary directories can use a
disk-backed `TMPDIR` outside the checkout when `/tmp` has a restrictive quota.

## Original implementation and resources

The build follows Harness's Electron Builder layout: an ASAR application
and external Node, pnpm and offline seed resources. Node preparation adapts
the original official-release download, SHASUMS256 comparison and executable
check. The Node version comes from the verified seed release. Electron
Builder is pinned to the original 26.15.3 release line.

Rove's native application entry is bundled from the installed seed. Original
package dependencies remain ordinary pnpm-installed packages so their
relative assets, migration workers, native binaries and package identities
remain intact. pnpm prunes the shell's dependency graph from the installed
seed and pins newly direct registry dependencies to their installed versions.
Lockfile preparation can request registry metadata; its subsequent frozen
artifact installation is offline. No additional dependency resolver, plugin
loader, evaluator or lifecycle mechanism is introduced.

The pure `@rove/runtime/terminal-output` export shares terminal snapshot
metadata with native persistence without loading the Host runtime in the
Electron main process. Existing terminal-context exports remain available.

MIT and third-party notices accompany the application. Electron retains
its Chromium notices; the Node archive supplies its own license. The build
disables publishing and supplies no DeepSeek update URL or signing identity.

An explicit `ROVE_DESKTOP_UPDATE_ORIGIN` can now embed Rove's generic HTTPS update configuration. The default remains unconfigured, and packaging still disables publishing. The native update/recovery candidate has source, installed and unpacked packaged qualification; actual AppImage replacement/relaunch and public delivery remain open. See [Desktop update delivery](108-desktop-update-delivery.md).

## Verification and remaining work

The packaged scenarios relocate the application outside the checkout and
launch its executable with `app.isPackaged`. They cover the real terminal,
saved model selection with a local model endpoint, canonical conversation
and draft recovery, saved terminal output, local plugin installation and
removal, Host/Client interaction, and the existing native legacy-data
migration journey. PATH traps detect attempts to launch system Node/pnpm.

Eight source and six independently installed Electron scenarios pass,
covering the corrected native startup, four Client provider replacements,
terminal-only startup/restoration and alternative-renderer startup. Both
relocated packaged application scenarios pass with Chromium sandboxing
enabled. A separate AppImage extraction-mode launch passes with the same
sandbox setting, seed identity and real terminal output. The portable
archive's 795 files match the tested unpacked application, including
executable permissions, with no missing or changed files.

The production build, desktop typecheck, nine terminal-history service
cases, damaged-Node refusal, API gate, 4,946 Harness import hashes and seven
shell integration hashes pass. All 225 packed runtime packages and 5,365
non-manifest files match their source/build; package manifests match their
normalized source fields. The verified official Node binary matches the
previously qualified Node binary. Source and packaged screenshots were
reviewed. Evidence is in `.artifacts/desktop-packaging/checkpoint.json`.

The seed inventory SHA-256 is
`6060919d09b98e95229e6f9938f29dc5bb3eb544505529689ea941dca2b2f099`.
It is promoted to `.desktop-build/runtime`; the previous terminal-startup
runtime remains at `.desktop-build/runtime-before-linux-packaging`.
The original installer reuses existing same-version profiles, so local
promotion does not upgrade those profiles or publish a release.

A local package is not a published release. Signing, hosting, automatic
updates, hosted CI, additional platform qualification and real-model
authoring quality remain in the full [product completion plan](09-product-completion.md).

Initial packaged qualification exposed an existing cold-start selection race,
also reproduced in the source application. Original Workspace navigation could
observe a ready list without the native remembered selection and create an
extra conversation. Native integration now registers restoration before
Locale activates Workspace navigation and uses the original Sessions list
notification and `open` operation. The source migration/recovery journey
passes with the correction, as does the final packaged regression. No imported
Harness implementation or persistence format changes for this correction.
