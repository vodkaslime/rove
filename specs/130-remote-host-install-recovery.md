# Remote Host installation recovery

**Status:** Focused Linux source qualification passes in `0.1.0-alpha.10-dev.1`: actual SSH loss during installation, native cancellation/retry, damaged and partial transfers, candidate-check and activation failure recovery, and a repaired version upgrade. Six Electron scenarios pass against the rebuilt source desktop. The prepared alpha.9 release and preceding development artifacts remain retained; packaged desktop delivery and the broader product scope remain incomplete.

## Installation ownership

Once the installer accepts its complete request, the original desktop package transaction owns installation through candidate checking, activation and failure recovery. Cancelling or losing the SSH connection detaches its caller; it must not terminate that admitted transaction merely because stdout or stderr has lost its reader. User-facing progress explains this behavior, and cancellation leaves the project fields available for a later connection.

The standalone bootstrap handles closed output pipes and defers ordinary termination signals while installation settles. It introduces no additional package journal, plugin evaluator or execution provider. The original `DesktopProjectManager`, `TransactionLock`, migration hooks and Host processes still own installation, rollback, authentication and cleanup. Explicit remote Host shutdown remains separate from cancelling preparation.

## Reproduced failure and correction

`.artifacts/remote-host-install-recovery/ssh-loss-first.log` records the original regression. The test waits until the original package lock names a live pnpm child distinct from the installer, then closes the actual OpenSSH session. Both processes exited with their locks retained and no published Host. The fixture's final observation records those process and lock states without credentials.

The corrected bootstrap is packaged separately in `.desktop-build/remote-host-alpha10-dev0-linux-x64-5`, retaining the preceding archive unchanged. `ssh-loss-third.log` records successful completion without the SSH reader: locks are removed, the installer and package child exit, the installed Host remains available and a new SSH connection reuses it. The intermediate second run reached a published Host with released locks but sampled process exit prematurely; the corrected observation waits for the original processes to exit within a bounded deadline. Neither implementation deadlines nor failure assertions were weakened.

This initial correction packages the changed standalone bootstrap with the preceding prepared runtime. It is not a complete current-source desktop release. The subsequent development version separates its changed application bytes from retained same-version installations.

## Focused Linux qualification

The matching retained Host package is `.desktop-build/remote-host-alpha10-dev1-linux-x64`, prepared from `.desktop-build/runtime-remote-host-recovery-alpha10-dev1`. The source desktop was subsequently rebuilt with the connection-dialog scrolling correction; these source/native results do not qualify delivery of that later renderer in an installed or packaged application.

Evidence lives in `.artifacts/remote-host-install-recovery/`:

| Evidence | Verified behavior |
| --- | --- |
| `versioned-first.log` | Two real-SSH scenarios pass with the matching Host runtime: installation finishes after its SSH reader disappears; an actual `alpha.10-dev.0` to `alpha.10-dev.1` upgrade rejects a version-incompatible plugin, restores the predecessor after candidate-check failure and after persistent-Host activation failure, and upgrades successfully after author repair. |
| `versioned-upgrade.json` | Exact predecessor profile files remain unchanged through both failures. Saved module source survives recovery and upgrade; repaired source and an unrelated asset are retained. Retry reuses the verified transferred archive. The original transaction drains the previous shell rather than preserving its process across an upgrade. |
| `native-cancellation-first.log` | The initial native cancellation scenario passes while a real admitted pnpm child is paused. Cancelling preserves the local terminal and editable connection fields; resuming pnpm completes installation, and retry connects to that same Host. |
| `native-final.log` | All six source Electron scenarios pass after the dialog correction: native installation/saved restart, cancellation/retry at reduced window size, SSH trust and encrypted-key authentication, changed-key refusal, initiating-window closure, and explicit remote Host shutdown/reconnection. |
| `transfer-integrity-first.log` | A real SSH receiver rejects deliberately changed archive bytes after local verification, before extraction or Host installation. Upload staging is removed. Subsequent partial-transfer cancellation also cleans staging, and retry installs and retains the Host, shell process and shell environment through reconnect. |
| `build-dialog.log`, `types-dialog.log`, `host-types-transfer.log`, `client-types-dialog.log`, `api-final.log` | Desktop production build, desktop types, separate Host/Client test programs and generated API verification pass. The 5,058 Harness and seven shell source/artifact records also verify. |

Connection-dialog headers and their Close buttons remain outside the scrolling form. Reviewed `native-cancelled.png` and `native-retried.png` show the reduced-window retry controls and the usable reconnected terminal/module. Initial build/type logs and the earlier installation failures remain retained. All 821 entries of the prepared default still match the retained alpha.9 runtime. `checkpoint.json` records source, compiled and evidence hashes.

Repeat the installation and transfer checks with the explicit matching package:

```sh
TMPDIR=/home/jiachen/workspace/.rove-tmp \
ROVE_REMOTE_HOST_PACKAGE=/home/jiachen/workspace/rove/.desktop-build/remote-host-alpha10-dev1-linux-x64 \
node --import tsx/esm --test apps/desktop/test-built/ssh-provision.test.ts
```

The versioned scenario in `apps/desktop/test-built/ssh-install-recovery.test.ts` also requires `ROVE_PREVIOUS_REMOTE_HOST_PACKAGE` pointing to the retained previous package. With a working display, run `pnpm exec playwright test --config tests/desktop.config.ts tests/ssh-project-desktop.spec.ts tests/ssh-connections-desktop.spec.ts tests/remote-host-stop-desktop.spec.ts` under the matching `ROVE_REMOTE_HOST_PACKAGE`. The dedicated native project cases skip without an explicitly supplied package.

Fixtures use a separate sshd and isolated home on the same Linux machine. They do not establish other-platform or another-machine behavior. Original subprocess fallback diagnostics retain their meaning from [Remote Host provisioning](129-remote-host-provisioning.md).

## Remaining scope

Keep interruption during other startup/activation phases, broader native failure/retry usability, package acquisition and target selection, versioned desktop delivery, remote package/deletion operations, multiple clients, broader SSH/platform coverage, real-model module quality and public distribution active under [Product completion](09-product-completion.md). The separate SSH fixture shares this Linux machine; these results do not establish another-machine behavior, universal crash recovery or a completed remote product.
