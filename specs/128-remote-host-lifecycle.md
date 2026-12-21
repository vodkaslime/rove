# Remote Host lifecycle

**Status:** Source implementation with focused Linux qualification. Native shutdown, a private persistent Host launcher and SSH launch/forward primitives are implemented. Automatic acquisition, versioned installation and the project-based SSH interface remain in progress. The prepared alpha.9 release is unchanged.

## User behavior

A connected remote window exposes **Stop remote Host…** when the Host advertises shutdown support. Its native confirmation identifies the machine and project, explains that Agents, terminals, plugins and background jobs will stop, and defaults to **Cancel**. Cancellation leaves work running. Acceptance acknowledges the shutdown request and opens connection recovery. Local windows remain usable. Saved source, canonical conversations and browser drafts remain available after the remote Host is started again.

**Disconnect** keeps its existing meaning: close the local connection while remote work continues. Closing a workspace window retains its existing window-owned terminal cleanup. Neither operation implicitly stops the remote Host.

At this lifecycle checkpoint, the native connection workflow attaches to an already running Host using its sign-in URL. The subsequent [remote Host provisioning](129-remote-host-provisioning.md) work connects the project selection, installation and opening interface; its qualification is separate from this checkpoint.

## Original owners

The HTTP stop route uses the original Connection's Host, Origin and Cookie checks. It requires POST, an empty body and the exact process instance reviewed by the caller. Shutdown begins only after the acknowledgment has been written. The acknowledgment confirms admission; it does not claim that all cleanup has already completed. The existing application disposal drains Agent execution, original subprocess ranges, Client transport and Cordis effects.

The private managed launcher runs an ordinary detached Node application. This changes application process ownership without changing plugin execution. The same original Host/Client runners, operation policy and authentication remain responsible for plugins and application requests.

Original `TransactionLock` instances serialize start/stop and own the daemon's lifetime. Repeated start authenticates the recorded Host and reuses its process identity. A different project/profile using the same data directory is refused. A running predecessor can be inspected and stopped using its recorded application version; starting it as a different version is refused until installation reconciles the release. An absent process can be replaced, while a live but mismatched identity is never killed by a saved PID.

The daemon prepares original application data, creates a loopback listener, then publishes its ready record. The private home is created with mode 0700; its rendezvous file and log use mode 0600. Only start returns the transient original login URL. Status reports public process information. The desktop does not save this token URL. Startup cancellation owns the actual ChildProcess and uses bounded graceful/forced cleanup; normal stop uses authenticated shutdown and waits for original state and lock retirement. Failed startup releases acquired owners so the next launch can retry.

## SSH launch foundation

An authenticated system OpenSSH master can now execute application launch commands and transfer bytes before a loopback forward exists. Arguments are individually shell-quoted; command input carries JSON or a byte stream. Commands use the established control socket and refuse implicit replacement connections. Cancellation drains the corresponding local subprocess range; closing the session drains commands and the master through the original provider.

After the application reports its actual port, the same master adds the forward. The existing native attachment flow uses this shared implementation. Native authentication prompts, saved forwarding ports and local-Host replacement retain their previous owners.

The real SSH fixture verifies the private launcher on a separate SSH server process with an independent project and Host data directory. This fixture shares the test machine's filesystem; it does not establish installation on another machine or target architecture.

## Qualification

Evidence and original failures are retained under `.artifacts/remote-host-lifecycle/`. The checkpoint binds the passing runs to their source and built artifacts.

| Check | Linux result |
| --- | --- |
| Native remote/SSH workflows | Eight scenarios pass on the final build in `native-qualified.log`. |
| Host, Client and SSH services | Eleven cases pass in `services-qualified.log`. |
| Built application processes | Four cases pass in `process-qualified.log`, including the existing development entry. |
| Build and types | Desktop build, application types and separate Host/Client test programs pass. |
| Original imports and API | 5,058 Harness records, seven shell records and generated API checks pass. |
| Prepared release | All 821 descendants still match the retained alpha.9 runtime. |

- Managed-process scenarios cover launcher exit, repeat-start identity, private files, token-free status, original shutdown authentication/refusals, real shell and child cleanup, retained module source, stale records, different projects, transaction contention, broken profiles and startup cancellation.
- The SSH launch scenario transfers exact binary bytes to paths containing spaces, quotes, Unicode and shell metacharacters; starts and reuses a Host; forwards its actual port; preserves it across SSH closure; stops it explicitly; and cancels an individual command without losing the master.
- The Agent shutdown scenario uses the actual AgentLoop with a scripted model transport, holds its next request, and stops a real background job through the original confined provider. It observes the child in the parent PID namespace and requires request cancellation, process exit and a completed external plugin disposal effect without a completion wake request.
- The native scenario covers confirmation cancellation/acceptance, live external plugin state, actual remote shell cleanup, continued local terminal use, retained drafts and reconnection to a restarted Host. Related SSH and remote-connection regressions are included in the checkpoint.

After `pnpm desktop:build`, the process and SSH launch checks can be repeated with:

```sh
node --test tests/managed-remote-host.test.mjs
node --import tsx/esm --test apps/desktop/test-built/ssh-managed-host.test.ts
node --import tsx/esm --test apps/desktop/test/remote-host-stop.test.ts
pnpm exec playwright test --config tests/desktop.config.ts tests/remote-host-stop-desktop.spec.ts
```

The SSH fixture requires system OpenSSH and its isolated sshd fixture. Desktop checks require a working display. Never rebuild application artifacts while a desktop scenario is using them.

## Remaining work

[Remote Host provisioning](129-remote-host-provisioning.md) records the subsequent development implementation and its focused installation/reuse evidence. It does not extend this lifecycle checkpoint to native provisioning or a packaged release.

Complete target detection, matching Host acquisition, transfer and original offline seed installation/rollback; wire the launcher into the native project-based SSH workflow and saved connection metadata; qualify cancellation and failure throughout provisioning, including SSH loss during startup or installation. Preserve the distinction between stopping a Host and disconnecting its client. A new release must carry the changed application bytes: the retained alpha.9 seed does not contain this launcher, and the original same-version installer must not be bypassed to replace it silently.

Remote package/deletion transactions, multiple independent clients, installed/packaged remote delivery and upgrades, system-agent/password/ProxyJump coverage, native platforms, real-model authoring quality and public application/SDK distribution remain required. This lifecycle checkpoint does not complete the remote workspace or full product objective.
