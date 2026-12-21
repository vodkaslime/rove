# Remote core configuration

**Status:** Focused source Linux workflows pass on `0.1.0-alpha.10-dev.3`, including actual SSH transactions and native configuration/startup recovery. The prepared alpha.9 default remains unchanged. This extends the original management page and installer used by [remote plugin management](132-remote-plugin-management.md) and [startup repair](133-remote-plugin-recovery.md); complete application/SDK release qualification remains open.

## Editing and ownership

Managed SSH projects expose **Core configuration** in **Remote Plugins…**, including when an installed matching Host cannot start. The page identifies the remote destination and project, displays the saved patch path, and uses the existing YAML editor, explicit discard confirmation, original error details and package progress. Direct HTTP connections and independently managed forwarded Hosts still have no application-owned external installer.

Drafts use the same `CoreProfileEditor` as local management. They remain in the native desktop process, keyed by the SSH destination, configuration/identity paths and canonical managed project. Closing the management page, restarting the remote Host or reconnecting SSH does not discard them. They are not written to a remote temporary directory or persisted across desktop application exit. Reading an existing draft does not silently adopt a new saved version. Explicit reload reads the remote snapshot and discards the previous draft only after the read succeeds.

The snapshot revision hashes the exact original package manifest, lockfile and user patch. Apply retains the submitted draft and sends its revision/source through the existing private SSH controller. A stale snapshot, changed package graph, busy Agent, invalid YAML or failed candidate leaves the draft available. The controller rechecks the saved revision during the original staging and activation hooks. Successful remote application adopts the returned saved snapshot; reconnect failure after commit does not replay the operation.

## Original transaction and transport

Remote application uses the existing `profile-refresh` operation: frozen offline dependency installation, staged patch parsing, original Host health check, activation journal and rollback. Running Hosts retain their observed-instance and idle-Agent checks. The same transaction can repair a stopped Host without an HTTP interface. Successful startup repair leaves explicit reconnection to the existing recovery controls.

As with remote package changes, an admitted native operation drains and remounts the Client. Its visible terminal panes can start fresh shells even when parsing rejects before Host replacement. The original remote candidate health check stops the preceding Host and starts it again after rejection; subsequent operations must use its newly observed instance. Saved configuration and native drafts survive these failures, while uninterrupted remote process identity is not promised. The separate local workspace retains its running terminal processes.

Inventory and configuration reads are serialized on the authenticated SSH management connection because both use the original installation lock. Repeated reads of the same kind share one pending result. A mutation waits for admitted reads and excludes further reads/mutations until its transaction settles. Native management still checks its current window/repair owner and uses the existing global desktop operation guard.

Configuration source retains the local editor's 1 MiB limit. The private JSON request/response permits 8 MiB to carry escaped source. Ordinary SSH command stdout and bounded diagnostics keep their existing limits. The native pipe uses its original streamed request/response transport. An admitted configuration transaction can finish after its SSH reader disappears; subsequent connection and inventory reads inspect its result without retrying the mutation.

## Qualification

Evidence is retained under `.artifacts/remote-core-configuration/`:

- `service-first.log` passes five of six actual SSH cases: mixed management integration, original package lifecycle and busy-configuration refusal, and exactly-once completion after registry/archive/profile SSH loss. Its new profile case initially reused the preceding Host identity after a rejected health check. `profile-diagnostic.log` confirms the original stale-instance refusal. `profile-second.log` passes that corrected case, including explicit refusal of the old identity, serialized inventory/profile reads, exact 1 MiB escaped source, over-limit rejection, external file/package conflicts, retained user source and stopped-Host repair. These runs together cover six distinct cases; the original six-case invocation is retained as a failing run.
- `native-final.log` passes the source Electron core-editor journey against the prepared Host archive, including settled editable controls after successful application. It covers management-page closure/reload, SSH disconnect/reconnect with retained draft, explicit discard confirmation, external conflict, an escaped source larger than 64 KiB crossing both native pipe and SSH, visible Shell settings after application, failed health checks, startup repair and authenticated reconnection. The saved module, conversation draft and local shell PID remain. The initial `native-first.log` core case incorrectly expected its terminal identity to survive management drainage; that failure and its screenshot remain retained. `native-second.log` also passes before the final completion-state assertion; its screenshot caught a completed transaction while the page was still finishing its refresh. The final run waits for editable source and enabled reload controls, and the reviewed image shows the settled completion message.
- The other two `native-first.log` Electron cases pass existing remote archive install/rejection/repair/removal and first-connection startup repair. Closing the initiating window retires its SSH connection; another window can repair and reconnect through the existing manager.
- `local-profile-first.log` passes the original managed local editor journey against the fresh runtime. `core-service-first.log` passes its three staged/conflict/rollback cases. `ssh-regression.log` passes the three existing real-SSH trust, forwarding and native ownership cases.
- `build-first.log`, application/test type logs and `imports.log`, `api.log`, `shell.log` record passing compilation and unchanged integration gates. The importer regenerates the management-page wording and provenance together; the original transaction and plugin runners remain authoritative.
- `content-comparison.json` verifies 5,562 built-source files, 234 package manifests and all 716 remote archive entries against their prepared inputs. `default-comparison.json` confirms the 821-entry alpha.9 default still matches its retained reference.

Reviewed screenshots cover actual Shell settings, rejected source with retained edits, the settled startup-repair page, recovered module/conversation drafts and the local editor regression.

The prepared runtime is `.desktop-build/runtime-remote-core-alpha10-dev3`; its remote package is `.desktop-build/remote-host-core-alpha10-dev3-linux-x64`. The archive is 376,250,964 bytes, SHA256 `4c245ba26db8903f3e3f067fcd90a19d7a4e8fe3ee0cb6c13c1b5e28ee54fc03`. Both are development candidates, not a promoted desktop release. The isolated SSH daemon and remote home run on the Linux qualification machine; these checks do not qualify other machines or platforms.

## Remaining product scope

Complete application/SDK release packaging and upgrades, broader native interruption/closure, remote permanent deletion, multiple independent clients, cross-target acquisition, real-model creation/repair quality, public distribution and native macOS/Windows qualification remain open. The full [product completion objective](09-product-completion.md) stays active.
