# Remote file downloads

**Status:** Qualified source Linux desktop workflows. The prepared alpha.9 release does not include this feature. The full [product objective](09-product-completion.md) remains active.

## User workflow

In a connected remote workspace, open a file through **Files** or a delivery card's preview. Right-click its preview tab and choose **Save to this computer…** or **Save and open…**. The native save dialog chooses the local destination. The remote path and local destination are shown separately in the Downloads panel.

One file transfer can run per native window. The panel shows byte progress, cancellation, errors and a retry action. Dismissing the preview menu, closing its tab or hiding the Downloads panel does not cancel the transfer. Click outside the panel to hide it; Escape hides it and returns focus to its header button. The latest transfer remains available through **Downloads** for the lifetime of that window. A completed download can be opened again without contacting the Host. An operating-system opening failure retains the saved file and offers another opening attempt.

Page release, project replacement, disconnection and window closure cancel active transfers through the existing native download owner. Reconnecting the same window retains its last transfer state. Retrying chooses a destination again and reads the current file. It does not resume a partial transfer or silently reuse an old overwrite decision.

## Original file authority

The file tab's original resource address supplies its Session and file path. The native consumer uses the generated `workspaceFiles.stat` and `workspaceFiles.readBytes` descriptors over the existing authenticated, page-owned Connection RPC carrier. Generated codecs validate requests and responses. The Host resolves the original Session scope and filesystem provider; no separate file endpoint, raw Host filesystem bypass, evaluator or permission mechanism is added.

Reads omit the byte-window length, leaving the maximum to the original provider configuration. This supports paged downloads beyond the preview's whole-file limit. Original restrictions on final symlinks and non-regular files remain authoritative. Files outside the workspace are not independently prohibited when the selected original provider permits them. The native save destination never enters a Host request.

The destination is replaced only after staging beside it, reading complete contiguous windows, comparing path/version/size, checking EOF against a reported size, closing the file and performing a final original stat. Cancellation and failed transfers remove staging and preserve the previous destination. Provider version tokens are opaque freshness observations, not immutable snapshot guarantees. There is no fsync/power-loss durability or abrupt-process-death staging recovery promise.

Original delivery-card **Open in default app** and file-manager actions retain their Host-desktop meanings. They are not silently redirected to local downloads. The preview-tab actions explicitly select a local copy.

## Qualification and remaining scope

Maintained service coverage is in `apps/desktop/test/remote-file-download.test.ts`; native workflows are in `tests/remote-file-download-desktop.spec.ts`. Evidence and original failures are retained under `.artifacts/remote-file-downloads/`.

Fourteen Electron scenarios pass on the final application build: both new download journeys plus original local file delivery/previews, strict plugin Remotes, remote connection cancellation/offline cleanup, remote module export and independent installation, saved connections and encrypted startup, remote Agents/plugins/workspace navigation, and three local multiwindow workflows. Native opening records the exact local destination and exercises the operating-system opener through a test executable. A separate injected association error verifies saved-file retention and retry. The pending-read fixture holds only file requests at the native Fetch boundary; real remote file requests, Host processes, native windows and ordinary connections remain in use. Closing a preview tab leaves its transfer running; explicit cancellation, disconnection and window closure drain the held read and remove staging.

Initial failures remain in `first-native.log`, `second-native.log` and the first typecheck log. They exposed an opener-observation race, a Fetch fixture matching the pre-forwarding URL, a test clicking a covered tab, and an awaited reconnect losing its page context. The corrected tests retain their destination, cancellation and native-opener assertions. The Downloads panel also gains outside-click dismissal and Escape focus restoration. `third-native.log` passes both corrected journeys before the final path-label and preview-close checks; `final-native.log` passes all fourteen on the final build. Sixteen service tests pass, covering the new paged downloads and existing authentication, cancellation, module export and cleanup. Build, desktop types and separate Host/Client test programs pass. All 5,058 Harness records, seven shell records and generated runtime API checks pass. All 821 prepared-runtime descendants match retained alpha.9; no release promotion or publication occurs. Final source/artifact hashes and check results are recorded in `checkpoint.json`.

SSH lifecycle, remote package transactions and permanent conversation deletion, multiple independent remote clients, installed/packaged/versioned delivery, other operating systems, broader provider recovery and full product qualification remain separate work in [Remote workspaces](124-remote-workspaces.md). Download history is not persisted across window closure or application restart. Arbitrary external applications' rendering and editing behavior is outside the download workflow.
