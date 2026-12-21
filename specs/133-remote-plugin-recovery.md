# Remote plugin failure presentation and startup repair

**Status:** Focused source Linux qualification passes on `0.1.0-alpha.10-dev.3`: seven actual SSH service checks and four distinct Electron workflows across the recorded runs. The prepared alpha.9 default remains unchanged. This work extends [remote plugin management](132-remote-plugin-management.md) through its original installer and management page; it does not establish complete release qualification.

## Failure presentation

The private SSH installer returns its failure message on the existing JSON result channel and retains package-manager and Host diagnostics on stderr. The SSH transport preserves a failed command's bounded stdout separately from stderr. Only installer consumers interpret the error result; ordinary SSH and shell failures retain their own diagnostics. A truncated stdout response cannot be interpreted as a complete result.

The original management page receives the error through the existing redacted package-progress presentation. Its expandable output retains the installation and candidate-startup details. A candidate that emits substantial ordinary output before failing must still show its failure reason in the status area. The original installer, health checks, locks and activation journal are unchanged.

Connection forms and the disconnected workspace display the first line of a multiline error, with the complete original message under **Error details**. The details have a bounded scrolling area. Startup repair supplies a separate actionable notice; a new reconnect attempt clears the preceding notice. The reconnect control must remain visible with the details collapsed.

## Repair without a running Host

After an authenticated project installation/start fails, the application checks the original installed package inventory through the same SSH master. Repair is offered only when the matching application release is installed and its inventory is readable. Failed authentication, unsupported platforms, partial uploads and absent or incompatible installations retain their original connection failure.

The initiating native window owns the repair connection independently of an HTTP Host. The original **Remote Plugins** page opens with the remote destination and canonical project path. Users can update, replace or remove installed packages. [Remote core configuration](134-remote-core-configuration.md) subsequently enables the same editor for running and stopped managed SSH Hosts. A stopped Host mutation omits its instance ID; a running Host mutation binds to the inventory's current instance and retains original busy-Agent checks.

A rejected repair leaves the installed inventory available for another action. A successful original transaction starts the Host. The user reconnects the project through the existing connection/recovery controls; the desktop reuses the authenticated management connection, closes its repair page and restores the existing workspace or opens its normal window. This preserves the original browser-profile, saved-module and conversation owners. It does not replay a failed mutation.

Repair targets have unique native identities. A stale manager cannot act on a replacement target. Connection changes are refused while that target's package mutation is active. Closing the initiating window retires its target and waits for an admitted operation before closing SSH. Application shutdown drains remaining repair connections through the existing native lifecycle.

## Evidence

Evidence is retained under `.artifacts/remote-plugin-recovery/`:

- `summary-before.log` reproduces the old failure with the preceding management archive: ordinary package/startup output fills the status budget before the actual error.
- `service-first.log`: four actual SSH cases pass against the first new Host archive. They cover concurrent inventory, original registry/archive transactions, busy/stale-identity refusal, candidate failure and repair, retained module/history/assets, and exactly-once completion after registry/archive SSH loss. The rejected archive emits substantial ordinary output; the returned error excludes it while progress details retain both that output and the failure.
- `ssh-first.log`: all three original actual-SSH trust, authentication, forwarding and native ownership cases pass.
- `native-third.log`: both final source Electron journeys pass with the second prepared Host archive and final connection-error presentation. The existing-window journey covers install, rejected/repaired replacement, later startup failure, rejected repair, removal and reconnection. Saved model configuration, editable draft and saved module remain; the local shell stays usable with its original PID while remote shells restart. The first-connection journey closes its initiating window, observes the repair page close and the actual server disconnect, then repairs and opens the project from another local window. Successful reconnection uses the retained master without a second authentication prompt.
- `ssh-project.log`: two original source Electron workflows pass with the first Host archive: preparation, saved-project reopening, explicit stop/restart, and cancellation/retry during an admitted installation. These runs retain separate screenshots and do not overwrite the preceding delivery evidence.
- `feedback-build.log`, `feedback-types.log`, `service-types-second.log` and `native-types-final.log`: production build and affected application/test type programs pass. `imports.log`, `api.log` and `shell.log` record the unchanged imported-runtime/API/shell checks.
- `final-content-comparison.json`: 5,562 built-source files, 234 normalized package manifests and all 716 remote archive files match their prepared inputs. The second archive's bootstrap is byte-identical to the first archive used for service qualification. The service cases were not rerun against the second seed. `default-comparison.json` confirms all 821 default entries remain identical to the retained alpha.9 reference.

The first native test invocation failed while loading an ESM fixture through CommonJS; the fixture now uses actual dynamic imports. The first service/native type programs exposed test consumers requiring explicit connection narrowing and package resolution. Those failures remain retained. `native-second.log` records two passing journeys before the final feedback refinement; its screenshots exposed a long startup stack pushing Reconnect below the viewport. The final run verifies collapsed details, readable original summary, expandable full error and an immediately visible reconnect action. Reviewed final screenshots also show the repaired workspace, retained note/draft and a newly opened project.

The final prepared runtime is `.desktop-build/runtime-remote-plugin-recovery-alpha10-dev3-2`; its Host archive is `.desktop-build/remote-host-recovery-alpha10-dev3-linux-x64-2`. The archive is 375,632,662 bytes, SHA256 `4e6261034322479b6dfe6647035085cdd951c4a8ec43762b68f80fdae4af1958`. Both first candidates and all earlier evidence remain retained. Neither candidate is promoted as the desktop default.

## Remaining scope

Native registry/update and active-operation interruption/closure qualification, broader startup failures and version transitions, complete application/SDK release packaging and upgrades, remote permanent deletion, multiple independent clients and cross-target acquisition remain open. Public distribution, real-model creation/repair quality and native macOS/Windows qualification also remain required. The full [product completion objective](09-product-completion.md) stays active.
