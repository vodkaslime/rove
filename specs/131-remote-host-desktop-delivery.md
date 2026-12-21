# Remote Host desktop delivery

**Status:** Focused Linux x64 qualification passes in `0.1.0-alpha.10-dev.2`: six SSH project scenarios across source, relocated portable and actual AppImage candidates, three local packaged regressions, an actual alpha.9 application upgrade and the matching SDK author upgrade. Archive-content verification also passes. Complete release qualification remains required before promoting a prepared default. The qualified alpha.9 default and previous development packages remain retained.

## User workflow

A packaged application supplies the Host package used by **Connect to Host → SSH project**. Users enter their SSH destination and existing project directory without selecting a development checkout or setting an environment variable. Authentication, transfer verification, installation, cancellation, reconnect, saved projects and explicit Host shutdown keep their existing owners.

The initially bundled target matches the desktop's operating system and CPU. Selecting an unavailable remote target reports that requirement before transfer. Cross-target acquisition, a public Host package catalog and native Windows provisioning remain required product work; bundling one target does not establish them.

## Artifact ownership

Desktop packaging installs the verified offline seed, then builds the Host installer from that installation's compiled `remote-host-bootstrap.js` and migration data. It uses the same original package transaction and official Node executable as the desktop release. The archive contains its private bootstrap, complete offline runtime and migration resource. Its descriptor records version, target, size and SHA-256.

The desktop carries only the descriptor and compressed archive under `resources/remote-host`; the staging payload is excluded. The native carrier already selects that packaged resource directory. The standalone development packaging command shares the same archive builder and now requires the compiled desktop rather than bundling live TypeScript separately.

The packaged shell exports its own `package.json` so the existing remote version check resolves the installed application identity. Packaging checks that the compiled entry resolves the shell's own manifest and exact version in a fresh bundled Node process after dependency pruning. The builder process has already cached the installer project's original package scope, so an in-process check cannot validate the rewritten application manifest.

The first candidate omitted this self-reference and its actual bundled-entry lookup returned `MODULE_NOT_FOUND`. The second attempt added an in-process check and stopped on that stale package scope. Both failures remain recorded in `.artifacts/remote-host-desktop-delivery/packaged-identity-first.log`, `package-second.log` and `package-scope-cache.log`. The third attempt passes the fresh-process check, archive verification and actual packaged SSH journeys. The first candidate remains retained as failure evidence.

## Linux candidate evidence

The candidate is `.desktop-build/packaging-remote-host-delivery-alpha10-dev2-3`, built from `.desktop-build/runtime-remote-host-delivery-alpha10-dev2`. Its matching SDK archive lives under `.artifacts/remote-host-desktop-delivery/sdk/`. Evidence under `.artifacts/remote-host-desktop-delivery/` establishes the following scope:

| Evidence | Verified behavior |
| --- | --- |
| `package-third.log`, `contents-third.json` | Complete packaging and exact contents: 234 package manifests, 5,554 non-manifest package files, 257 seed entries, 835 portable files and 716 remote Host archive files, with zero differences. |
| `source-first.log` | Both source SSH project scenarios pass using the candidate's bundled Host archive. |
| `portable-first.log`, `appimage-first.log` | Both scenarios pass separately in relocated portable and actual AppImage applications: installation, live shell/environment retention through disconnect, saved credential-free startup, explicit stop/restart, and cancellation/retry during an admitted package transaction. An intentionally unusable development override cannot replace the packaged Host resource. |
| `local-packaged-first.log` | Three local regressions pass: actual AppImage/PTY startup, relocated portable model/draft recovery and interactive plugin installation/use/removal, and original legacy-data migration/selection recovery. |
| `upgrade-first.log`, `upgrade/packaged/result.json` | The actual alpha.9 portable predecessor recovers after an incompatible candidate check, then upgrades to alpha.10-dev.2 after author repair. Exact plugin archives, saved modules, model configuration, conversations, attachment/sidebar drafts and the second workspace survive. Subsequent installed starts verify original PTC, terminal directory/accessibility preferences, page reconnection and conversation deletion. |
| `sdk-test-first.log` | The exact standalone SDK creates and builds an independent author workspace and upgrades a retained alpha.9 author workspace. |
| `default-comparison.json` | All 821 prepared-default entries still match the retained alpha.9 reference. |

Screenshots of connected remote work, reduced-window cancellation, successful retry, the installed interactive counter and retained upgrade work were reviewed. The cold local plugin installation takes 129,247 ms in this run; that single observation does not establish predictable network performance. `checkpoint.json` records artifact/source identities, evidence and the remaining scope. No full release qualifier or automatic AppImage replacement is claimed for this candidate.

The SSH fixtures run an independent OpenSSH daemon and isolated home on this Linux machine. They do not establish another-machine or other-platform behavior. Remote diagnostics retain the original subprocess provider's weaker-containment warning when its user-systemd scope or private bootstrap is unavailable; these tests do not change or suppress that policy.

## Qualification obligations

- Verify archive integrity and exact seed/package-manager contents against their original prepared runtime, and the official Node against the desktop's packaged Node. Electron Builder's resource copying normalizes some file modes and omits empty `.gitkeep` files; the remote archive preserves its original inputs without those transformations.
- Relocate a complete portable application and use SSH project preparation without a source-package override.
- Repeat project installation, live shell retention across disconnect, saved startup, explicit stop/restart and cancellation/retry through the actual AppImage.
- Verify local terminal and module workflows and original package transactions in the changed packaged application.
- Retain previous versions and test an actual application upgrade before promoting a prepared default.

The focused candidate evidence above satisfies these workflows on Linux x64. Default promotion additionally requires the complete release qualifier against these exact application and SDK bytes; qualification of alpha.9 does not transfer to this development release.

The full [product objective](09-product-completion.md) remains active, including remote package/deletion operations, multiple clients, public distribution, cross-platform execution and real-model module quality.
