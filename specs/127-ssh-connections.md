# SSH connections

**Status:** Focused source Linux workflows qualified. Rove can attach to an already running remote Host using system OpenSSH. [Remote Host lifecycle](128-remote-host-lifecycle.md) adds explicit shutdown and private launch/forward primitives. Remote Host installation, automatic startup from the native interface, packaged delivery and native macOS/Windows qualification remain required by [Remote workspaces](124-remote-workspaces.md). The prepared alpha.9 release does not contain this work.

## User workflow

Choose **Connect to Host… → Connection method → SSH**. Enter an SSH destination such as a configured host alias or `user@hostname`, and the original loopback sign-in URL printed by the remote Rove Host. Optional absolute configuration and identity file paths are passed to OpenSSH. The app does not parse or rewrite the user's SSH configuration.

OpenSSH owns key selection, the SSH agent, proxy configuration and host verification. Its actual fingerprint and authentication questions appear in the initiating window, including during automatic opening and reconnection. Trust confirmation is explicit; password and passphrase fields are transient. Cancel and Escape abort authentication and drain its processes. Changed host keys retain OpenSSH's refusal and diagnostic; the application does not rewrite known_hosts to repair them.

The SSH forward reaches only the selected remote loopback Host listener. Rove then performs the original Harness process-token and signed-Cookie exchange, followed by its existing application-version and workspace checks. Remote terminals, Agents, plugins and files keep their original Host ownership.

## Process and window ownership

The existing local Node Host runs OpenSSH through its original `ctx.subprocess` provider. Electron uses the original desktop pipes for open, prompt response, status, closure and exit observation. Remote Hosts do not register these local SSH management routes. This avoids running the subprocess bootstrap under Electron or modifying the original provider.

Each connection owns a dedicated OpenSSH control socket with ControlPersist disabled. Readiness requires OpenSSH's control check and successful forwarding command. A socket or TCP port belonging to another process cannot establish readiness. Configured or saved forwarding-port conflicts fail without taking over that port.

The system askpass helper communicates over a private temporary Unix socket with a per-connection nonce. Its executable wrapper uses the actual Node executable. Questions are serialized; answers return only to OpenSSH and are never written to saved connection metadata. The provider's existing managed ranges own child cancellation and process cleanup. Temporary files are removed after closure.

Disconnect closes the local SSH forward and detaches the desktop while retaining remote Host work. Reconnect opens the same local port and attaches to the existing remote owners when available. Closing a connected remote window first uses the existing Host cleanup, then closes the forward. A cancelled opening, initiating-window closure, timeout or application shutdown aborts pending authentication and drains the connection.

Native operations that replace the local Node Host first release its SSH connections. Draining connections for an update leaves the native manager reusable if the existing updater recovery resumes the desktop. Remote windows enter their existing recovery surface; their independent remote Host keeps running. Reconnecting after the local Host starts uses the same remote Session and live shell. This implementation does not keep SSH connections alive across local Host replacement.

## Saved connections

Saved metadata contains the destination, optional configuration/identity paths, and local/remote forwarding ports. It contains no login URL, password or passphrase. Original encrypted sign-in stores only the Host Cookie, tied to its exact forwarded origin. Reopening uses the recorded local port; if that port is occupied, the connection fails before credentials are sent. Changed remote ports require a fresh original Host URL.

The existing saved-connection schema remains compatible with URL-only records. SSH metadata is optional and validates its origin and known fields. Saving, startup opening, project/Session selection and browser drafts use [Saved remote connections](125-saved-remote-connections.md).

## Qualification and remaining requirements

The maintained fixture starts an actual isolated OpenSSH daemon with temporary server/client keys, an encrypted private key, and a dedicated known_hosts file. It never modifies the user's SSH configuration, keys or trust store. Tests run through the original subprocess provider and actual native desktop entry; fake model fixtures do not establish real-model quality.

| Check | Result and retained evidence |
| --- | --- |
| Final desktop workflows | Five cases pass in `final-focused-native.log`: three SSH journeys and both existing connection-cancellation/offline-closure journeys. They cover real trust prompts, a non-ASCII encrypted-key passphrase, remote plugin calls, retained shell PID/environment/directory after disconnect and local Host replacement, saved encrypted sign-in after desktop restart, changed-key refusal, authentication cancellation and initiating-window closure with another local window retained. |
| Related native regressions | Nine additional cases pass in `broader-regressions.log`, covering remote files, saved connections, remote Agent/module workflows and concurrent local windows. That earlier fourteen-case run passed thirteen cases and exposed the asynchronous-cleanup observation failure corrected above; the final five-case run verifies the corrected lifecycle test and the final SSH changes. These are focused results across two builds, not a complete release qualifier. |
| Services | Twenty-one cases pass in `final-service.log`, including actual OpenSSH forwarding, trust refusal, occupied-port refusal, cancellation, Host retirement, reuse after native draining, original saved-connection recovery, paged file downloads, native page ownership and authenticated remote operations. The remote Host refuses the local-only SSH route. |
| Build and types | Desktop build, desktop typecheck and separate Host/Client test programs pass in `final-build.log`, `final-types.log`, `final-host-test-types.log` and `final-client-test-types.log`. |
| Original imports and API | All 5,058 Harness records, seven shell records and the generated API gate pass. No imported plugin runner or subprocess provider changes. |
| Retained release | All 821 descendants of the prepared alpha.9 runtime match its retained release in `prepared-release-comparison.json`. No release promotion or publication occurs. |

Evidence is retained in `.artifacts/ssh-connections/`. Inspection of the original subprocess launcher ruled out mounting it directly in Electron main. Recorded failures include the reconnect TypeScript narrowing error, optional-object schema defaults breaking URL-only saved records, OpenSSH host-key questions without an askpass hint, JSON cancellation arguments arriving as null, and incorrect native-test locators/transition observations. A broader regression also exposed a test reading the cleanup file immediately after direct browser destruction; the corrected test waits for the existing asynchronous commit without changing its cleanup assertions. Review added reusable native SSH state after an updater recovery and UTF-8 socket decoding. Original failure logs remain available alongside corrected results.

Remaining work includes remote Host acquisition and versioned installation, automatic start with a selected project in the native interface, packaged source delivery, multiple independent clients, remote package/deletion transactions, system-agent/password/ProxyJump qualification, other operating systems and broader network failures. Explicit shutdown and private launch/forward qualification are recorded in [Remote Host lifecycle](128-remote-host-lifecycle.md). Windows SSH currently reports that it is unavailable. Matching the tested loopback SSH fixture does not establish deployment on other machines or network topologies.
