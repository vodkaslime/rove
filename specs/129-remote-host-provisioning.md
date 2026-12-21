# Remote Host provisioning

**Status:** Source native project preparation, saved managed connections and explicit restart pass focused Linux x64 workflows in `0.1.0-alpha.10-dev.0`. [Installation recovery](130-remote-host-install-recovery.md) extends qualification in `alpha.10-dev.1` to damaged/partial transfers, SSH-loss and native cancellation during admitted installation, failed candidate checks and activation rollback, and repaired upgrades. Other interruption phases, broader targets and packaged desktop delivery remain incomplete. The prepared alpha.9 release is unchanged.

## Intended behavior

Selecting a remote project should prepare the matching Rove Host, open its authenticated connection and preserve its running work when the client disconnects. Explicit shutdown remains a separate action. Installation uses the original Harness desktop release transaction, migration hooks, candidate Host checks and activation recovery; plugin execution, authentication and operation policies retain their existing owners.

## Current implementation

`scripts/prepare-remote-host.mjs` packages an existing matching offline runtime, the official Node executable, a bundled installer and the migration package's `package-identities.json` resource. Its descriptor records application version, operating system, architecture, archive size and SHA-256. Packaging requires a new output directory on the native Unix target. There is no public package acquisition service or multi-platform package catalog yet.

The private SSH preparation function probes the remote platform and home, resolves an existing project directory, verifies the local archive and transfers it through the original OpenSSH session. The remote command verifies the archive before extracting and publishing its runtime cache. Project data is kept separately under a directory derived from the canonical project path. Shell arguments are quoted, and an unavailable project is refused instead of falling back to the home directory.

The bundled installer holds the original transaction lock while applying the release through `DesktopProjectManager`. Candidate checks use the original `DesktopHostProcess`; activation and recovery use the existing persistent Host controller. The final result supplies the original login URL and discovered Host port to the SSH forward.

## Native project workflow

In **Connect to Host…**, select **SSH project**, enter an SSH destination and an existing remote project directory, and connect. Optional SSH file settings retain their original meaning. Native prompts handle host trust and key authentication. Preparation reports project checking, transfer progress, installation and connection, with cancellation available. **SSH · running Host** retains the previous sign-in URL workflow.

The original local Node Host owns SSH and preparation through its existing subprocess service. Native IPC returns the prepared login URL only to the private connection carrier. Connection status and saved settings contain the destination, canonical project and forwarding metadata, never the URL or Cookie. Saving a managed project can enable startup opening without storing Host credentials: the next opening authenticates over SSH and obtains the original Host's current login URL. A saved connection still verifies the returned machine and original project before opening.

Disconnecting retains remote work. Reconnecting prepares or reuses the same project; explicit shutdown offers a separate confirmation, and subsequent reconnection starts its Host again. New Host identities retain the existing fresh-shell notice. Saved browser partitions and selected conversations retain their original owners.

## Focused Linux evidence

Evidence is retained in `.artifacts/remote-host-provisioning/`. The first actual SSH test failed because bundling moved the migration module without its adjacent `package-identities.json`. Packaging now includes that unchanged resource beside `install.mjs` and in the transferred archive. The migration implementation is unchanged, and both failed package outputs remain retained.

The corrected package is `.desktop-build/remote-host-alpha10-dev0-linux-x64-3`. `prepare-package-third.log` records its construction; `ssh-provision-second.log` records one passing real-SSH workflow:

- Install the actual offline runtime into an isolated remote home and verify the installed profile version.
- Refuse a nonexistent project and accept a project path containing spaces, quotes, Unicode and shell metacharacters.
- Authenticate, save a module and run a real shell in the installed Host.
- Close SSH, reopen the same project without transferring again, and retain the Host identity, shell process and shell variable.
- Stop the Host explicitly and verify its state record is removed.

The fixture runs a separate sshd on the same Linux machine and asserts its isolated home before installing. It does not establish behavior on another machine, platform or architecture. The initial runtime predates native integration and remains retained as its own checkpoint.

The native candidate is `.desktop-build/runtime-remote-host-native-alpha10-dev0`, containing 234 real core packages, with archive output `.desktop-build/remote-host-alpha10-dev0-linux-x64-4`. The first native test exposed an older remote Client package: connection and shell use worked, but its saved-connection controls did not know managed projects. The complete current build was prepared as a separate runtime and package; no installed same-version profile was replaced in place.

`native-project-second.log` records five passing Electron scenarios: native project installation/reconnection, original SSH trust and saved forwards, authentication cancellation and changed-key refusal, initiating-window closure, and explicit remote shutdown. The new project scenario also saves without a Cookie, preserves its live shell across disconnect, restarts a stopped Host with saved modules, and automatically reopens the saved project after desktop restart. `native-services-first.log` records eight passing service cases, including locked credential storage, credential-free managed startup and refusal of unrelated project metadata. `transfer-cancel-first.log` records cancellation after at least 1 MiB of actual transfer, removal of upload staging, continued SSH use and successful retry through the complete installed-Host workflow. Builds, desktop types, separate Host/Client test programs and original import/API/shell checks pass.

Repeat the focused workflow with:

```sh
TMPDIR=/home/jiachen/workspace/.rove-tmp \
ROVE_REMOTE_HOST_PACKAGE=/home/jiachen/workspace/rove/.desktop-build/remote-host-alpha10-dev0-linux-x64-4 \
node --import tsx/esm --test apps/desktop/test-built/ssh-provision.test.ts
```

For the native workflow, supply the same `ROVE_REMOTE_HOST_PACKAGE` directory and run `pnpm exec playwright test --config tests/desktop.config.ts tests/ssh-project-desktop.spec.ts` with a working display. Without the explicit prepared package, that dedicated scenario is skipped. Source desktop launch uses the same environment variable; a packaged desktop reserves `resources/remote-host`, whose delivery remains open. Run packaging and desktop scenarios sequentially.

The reviewed connected screenshot contains one original subprocess diagnostic. `project-diagnostics.json` identifies the upstream fallback when a user-systemd scope or private bootstrap is unavailable in this SSH fixture. Ordinary shell lifecycle checks pass, but they do not establish cleanup of descendants that escape the fallback process group or direct-parent tree. The warning remains visible; no execution provider or containment mechanism was replaced. `native-project-third.log` records the additional passing native workflow that captures this diagnostic.

## Remaining work

The focused transfer, admitted-installation and versioned failure/recovery workflows now pass in [Installation recovery](130-remote-host-install-recovery.md). Qualify interruption during other startup/activation phases, broader native failure/retry behavior, SSH authentication/configuration, multiple targets and package acquisition. Deliver and qualify the changed desktop application and remote runtime as a matching versioned release without replacing retained same-version installations silently.

Remote plugin-package transactions, conversation deletion, multiple independent clients, other platforms, public application/SDK distribution and real-model module quality remain open under [Remote workspaces](124-remote-workspaces.md) and [Product completion](09-product-completion.md).
