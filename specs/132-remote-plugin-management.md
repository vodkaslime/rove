# Remote plugin management

**Status:** Focused source Linux qualification passes in `0.1.0-alpha.10-dev.3`: three real-SSH transaction/interruption scenarios, a reproduced and corrected inventory-concurrency regression, and the native install/reject/repair/remove journey. The subsequent [startup repair](133-remote-plugin-recovery.md) checkpoint supplies native stopped-Host repair and clearer failure presentation. Broader interruption and delivery work remains. This work is not part of the retained alpha.9 prepared default and has no complete release qualification.

## User workflow

An active managed SSH project exposes **Remote Plugins…** in the application menu. The management page names its remote machine and project. **Desktop Plugins…** is disabled while a remote workspace has focus. Direct HTTP connections and SSH forwards to independently managed Hosts do not expose package mutation: they have no application-owned external installer.

The original management page lists installed bundles, installs npm packages or local `.tgz` archives, accepts explicit target versions, replaces retained archive packages and removes bundles. A local archive is inspected and snapshotted by the same original archive reader, transferred through the existing SSH master, then passed to the original remote installer. Its retained source copy belongs to the original content-addressed archive storage. Core-profile editing was excluded from this checkpoint; [remote core configuration](134-remote-core-configuration.md) subsequently connects the same editor and original transaction to managed SSH projects.

Package changes require idle Agents. They drain the current Client, restart the remote Host, reconnect its project and selected conversation, and reopen the existing window. Terminals start fresh shells after this Host restart; the local workspace retains its own live shells and accepts terminal input during remote package installation. Saved modules, canonical history and original browser drafts retain their existing owners. Installation progress uses the original bounded diagnostic stream and application redaction. Private sign-in results stay inside native and Host controllers.

## Original ownership

`withRemoteHostInstallation` shares the existing runtime validation, `host-control.lock`, `DesktopProjectManager`, migration hooks, candidate Host check, activation and rollback. Plugin changes require an already installed matching release and the observed Host instance identity. Activity is checked before mutation and before each Host stop. No additional package journal, evaluator or supervisor is introduced.

The private bootstrap runs outside the Host being replaced. An admitted transaction can finish after its SSH output reader disappears. The local carrier reads progress through the original subprocess output cursor. When the installed Host reports a new port, OpenSSH cancels the old mapping and forwards that same local port to the new Host through the existing authenticated master. A rejected candidate is followed by a fresh inventory read and authenticated reconnection; mutation is never automatically replayed. Concurrent inventory refreshes share one read, and a subsequent mutation waits for that read. This avoids conflicts between the original page’s action-completion refresh and progress-completion refresh while preserving one mutation at a time.

The native window owns planned disconnect/reconnect and waits for its package operation before closure. The desktop's existing operation guard excludes concurrent local Host replacement, application updates and other package transactions. Unexpected SSH loss still requires explicit project reconnection. Original startup recovery owns interrupted installation journals.

## Evidence and remaining qualification

Evidence is retained under `.artifacts/remote-plugin-management/`:

- `ssh-plugins-final.log`: three actual OpenSSH scenarios pass against the second prepared dev.3 Host archive. Registry add/update, local archive install/replacement, busy-Agent and stale-instance refusals, failed candidate recovery, repaired retry and removal use the original installer. A published module view proves activation; saved source, profile assets and a real Agent conversation survive. Separate registry/archive interruption cases complete the admitted command exactly once after SSH loss, retain the installed package and clean temporary upload data.
- `inventory-race-before.log` reproduces rejected concurrent inventory reads. `inventory-race-after.log` passes after shared reading and mutation ordering were added. This supplements the preceding three transaction scenarios rather than claiming a new combined suite run.
- `native-fifth.log`: the actual Electron management journey passes. It selects the SSH target, uploads a local package, uses its workspace view, rejects a bad replacement, reconnects the preceding Host, installs a repaired replacement and removes it. Remote model settings, editable unsent text and saved modules survive. The original local shell accepts input during remote installation and retains its PID; the remote shell restarts. The read-only inventory and later archive action use the real native pipe bridge.
- `ssh-connections-first.log`: three existing real-SSH authentication, changed-key, port and native-carrier ownership scenarios pass.
- `local-profile-first.log`: the shared original management page passes its existing local core-configuration journey, including drafts, busy refusal, conflicts, failed checks and startup repair. It uses the source shell and second independently prepared runtime; it does not qualify remote packaged delivery.
- `race-types.log`, `race-build.log`, `race-service-types.log`, `race-native-types.log`: application builds and the affected source/test type programs pass. Import/API/shell checks are retained separately.
- `default-comparison.json`: all 821 prepared-default entries still match the retained alpha.9 runtime.

The initial native typecheck and first four Electron runs remain retained. The first three native failures exposed missing test model setup and selectors addressing duplicate/hidden module presentations. The fourth run exposed the inventory/action conflict; its original snapshot and reviewed installed screenshots are retained. The fifth run uses the actual pane tab and a saved model provider, without weakening the package or retention assertions.

Screenshots in `native/` were reviewed for the named target, installed view, retained model/draft and removal. These screenshots expose excessive package-manager output in the status area. [Startup repair](133-remote-plugin-recovery.md) subsequently separates the original error result from diagnostic output; the earlier images remain retained.

The first service run uses the matching dev.3 bundled bootstrap and offline runtime with the existing test registry executable. Its registry redirection does not change installation policy, staging, health checks, locks or activation. The SSH daemon and remote home are isolated on this Linux machine; this does not qualify other machines or platforms.

The second prepared runtime and Host archive are retained under `.desktop-build/runtime-remote-plugin-management-alpha10-dev3-2` and `.desktop-build/remote-host-alpha10-dev3-linux-x64-2`. Subsequent native recovery, copy and inventory-ordering corrections are verified in the source desktop; these prepared bytes must not be promoted as the final desktop release.

The subsequent [startup repair](133-remote-plugin-recovery.md) checkpoint addresses native failure feedback and management when a matching installed Host cannot start. Remaining requirements include registry/native interruption journeys, repacked application/SDK delivery, broader SSH failures and platforms, remote permanent deletion and multiple independent clients. Public distribution, real-model authoring quality and the full [product completion objective](09-product-completion.md) remain active.
