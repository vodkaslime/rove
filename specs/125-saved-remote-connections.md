# Saved remote connections

**Status:** Qualified source Linux workflows. The prepared alpha.9 runtime remains unchanged. This work continues [remote workspaces](124-remote-workspaces.md) and does not complete the [product plan](09-product-completion.md).

## User workflow

In a connected remote window, **Remote connection → Save this connection** saves a name, the selected project and conversation. **Connect to Host → Saved connection** reopens it. Browser drafts remain in their original Electron partition, including after the user authenticates at a changed forwarding address. Forgetting the saved connection removes its preferences and saved sign-in; it preserves open windows, browser drafts and remote files.

Remembering sign-in is optional. Without it, reopening asks for a current Host sign-in URL. With it, the existing native OS credential provider encrypts the original Harness signed Cookie. The process-token URL is never saved. Unavailable system encryption leaves credential-free connection saving available, with no plaintext fallback. Expired or unavailable sign-in remains an actionable saved connection.

**Open when Rove starts** is an explicit preference requiring remembered sign-in. Startup opens selected connections after local startup; each attempt has a fifteen-second deadline, and the local window offers **Cancel automatic opening** for the active restoration pass. Disabling a queued connection prevents its later opening. Failure leaves local terminals available and a visible connection notice. The saved-connection form can disable automatic opening while the Host is offline. Shutdown cancels and awaits startup restoration before disposing native settings.

## Ownership and persistence

`SavedConnections` registers `rove-connections` with the original Harness Settings provider in the existing native Settings context. Revision checks reject stale edits. Public metadata contains names, origins, Host and project identities, conversation selections, browser partition identity and opening preferences. Authentication remains in `DesktopCredentials`; renderer status, settings and diagnostics never receive the Cookie.

The encrypted credential includes its original origin. A saved Cookie cannot be sent to another authority, including a changed forwarded port. Changing the address requires the original token-to-Cookie authentication at the new origin. Its authenticated Host hostname and initial workspace must match the saved connection before activation. Successful reopening updates the origin and selected project while retaining the browser partition. A different Host process produces the existing fresh-shell notice.

Connection saving follows the existing model-profile settings/credentials split. An incomplete credential write keeps the saved row with a visible repair message. Forgetting retains its row when the encrypted credential cannot be removed, allowing retry after system storage is unlocked. Ordinary project navigation updates only public connection preferences.

The original Host, Gateway, runners, operation policies and native page/window owners remain unchanged. Reopening a saved connection creates a new native window owner; it does not revive closed terminal processes. Multiple independent clients and multiple windows for one remote Host remain separate work.

## Pending cleanup

A newly authenticated forwarding address can acknowledge pending closure from the saved previous address only when hostname, initial workspace and original process identity still match. A replacement Host process receives no old window-close operations. **Forget cleanup…** presents a native confirmation before retiring one exact pending record and cancels background retries when no remaining record belongs to that origin and process. It removes the local retry intention without claiming remote process termination. Already admitted requests may finish.

## Verification and remaining scope

Maintained native scenarios exercise credential-free saving, selected-project and conversation restoration, retained drafts across desktop restart and changed forwards, cleanup of an old address, encrypted sign-in with actual OS storage, automatic opening, offline startup recovery, disabling automatic opening and cancelling a stalled startup connection. Service tests cover encrypted persistence, stale edits, origin binding, unrelated Host refusal, expired credentials, locked system storage and explicit cleanup retirement. Evidence is recorded under `.artifacts/remote-saved-connections/`. Fourteen distinct Electron scenarios have passing coverage across saved connections, original connection lifecycle, remote modules and Agents, plugin Remotes, terminal recovery and native multiwindow behavior. Fourteen service cases pass, including the original native model/credential regressions. Actual system encryption is exercised by the native startup scenario. Builds, desktop types, separate Host/Client test programs, generated API and the 5,058 Harness/seven shell import records pass. The retained alpha.9 runtime comparison has 821 matching entries.

Abrupt desktop death, remote Host restart and address changes across broader compositions, updates while remote work continues, SSH startup/tunnelling, multiple remote clients, installed/packaged delivery and macOS/Windows remain required. Public distribution and real-model module authoring quality remain part of the full product objective.

The final application build adds the visible startup-cancellation control and connection-form polish. Its controls run passes three scenarios and exposes a fixture observation error in the fourth: the TCP forward did not consume request bytes or distinguish idle HTTP-pool replacement sockets from pending requests. An independent Fetch/AbortController reproduction retains that failure; the corrected fixture consumes bytes and counts actual pending requests. Both affected desktop scenarios then pass with their original cancellation assertions and deadlines. Earlier missing-model fixture failures, the select-label failure, the asynchronous checkbox response and the test-only native-dialog overload error remain in their original logs. Current source and compiled artifacts are hashed in `checkpoint.json`; this does not qualify a packaged remote release, hosted delivery or the full product objective.
