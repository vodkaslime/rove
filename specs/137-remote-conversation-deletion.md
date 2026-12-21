# Remote conversation deletion

**Status:** Source implementation verified on Linux. The real SSH controller/forwarding workflow and all four final native deletion, configuration and closure regressions pass. Fresh versioned delivery remains required; no prepared default or release candidate is promoted by this work.

## Behavior

A managed SSH workspace can permanently delete a reviewed conversation and its dependent children through the existing Conversations action. The native confirmation names the remote Host, project, conversation and affected family. Independent branches, saved modules, shared attachments and project files remain. Confirmation defaults to Cancel. Accepted deletion restarts that remote Host, ending its terminals, jobs, temporary plugins and queued messages; local workspace shells remain available.

Plain HTTP attachments and unmanaged SSH forwards cannot own this stopped-Host operation. Their deletion action explains that a managed SSH project is required. This does not introduce a new execution provider, evaluator, transaction mechanism or remote supervisor.

## Existing owners

The desktop reuses the remote package-operation lifetime for confirmation, Client drain, disconnection, SSH execution, replacement forwarding and native reloading. The same main-process operation guard prevents local runtime changes or updates from disposing its SSH carrier while the remote transaction is admitted. Closing the workspace or quitting waits on the existing operation.

The original deletion review verifies active Agents, original provider identities and configuration, and flushed canonical history. The native application checks it before and after confirmation. The SSH controller requires the same installed application version and Host instance, repeats the review and holds the existing managed-installation lock. It stops the Host, invokes Rove's existing local deletion transaction over the original Harness `DirectoryTransaction`, then restarts through the existing Host controller. Installed data readers and native dependencies resolve from that installed profile.

Committed deletion markers remain authoritative if cleanup or reconnection fails. Reconnection checks the existing marker before reopening a remembered selection, so a deleted conversation is not recreated. A committed deletion with incomplete recovery reports that distinction; it is not reported as an untouched conversation.

## Evidence

Evidence is retained in `.artifacts/remote-conversation-deletion/`:

- `service-first.log` retains the initial fixture failure: module creation needed an active Agent.
- `service-activated.log` passes the corrected actual SSH backend scenario in 35.1 seconds.
- `service-forwarded.log` passes the actual SSH management and replacement-forward scenario in 37.1 seconds. It rejects wrong Host identity and review revision, then changes canonical history by renaming the conversation and rejects that genuinely stale review without restarting. A fresh review deletes the exact family, reconnects through the forwarded address and retains the independent branch, other conversation, saved module and project file. Progress excludes the returned sign-in token.
- `types-ssh-first.log` retains the missing native proxy method. `types-native-first.log` and `types-ssh-service.log` pass after connecting the original native SSH carrier and Host route.
- `types-native-scenario.log` retains a Host/Client type-augmentation collision caused by importing backend result types through a shared transport. The wire types now belong to the existing remote management types module; `types-native-scenario-corrected.log` passes.
- `native-first.log` reproduces a remaining disabled Conversations button: the former remote-window restriction still disabled every remote deletion action. The failure screenshot was inspected. Native connection status now exposes managed deletion availability, and the original list uses that capability. A fresh independently prepared Host is required to deliver its updated Client bundle.
- `native-ui.log` passes the complete actual Electron/SSH scenario in 1.2 minutes: cancel without restart, changed canonical history during confirmation, active-Agent refusal, local mutation refusal while confirmation owns the SSH carrier, exact family deletion, retained local shell process, remote branch/draft/module/file retention, committed cleanup failure and authenticated reconnection after repair. Successful reconnection and failed-cleanup screenshots were inspected. They exposed an obsolete restart notice from a preceding operation; the final native correction clears that notice when a new mutation detaches its Client.
- `service-native-archive.log` repeats the SSH controller/forwarding scenario against the newly prepared Host in 43.9 seconds and passes.
- `native-final.log` passes all four final scenarios in 5.7 minutes against `candidate-final-desktop/`: local deletion (32.4 seconds), remote deletion/recovery with the corrected notice (1.1 minutes), remote core editing/startup repair (2.3 minutes), and manager/workspace closure plus application quit/reopening (1.7 minutes). The final failed-cleanup and recovered-workspace screenshots were inspected. Its remote Host uses the independently verified `candidate-ui-desktop/` seed; the subsequent notice-only correction belongs to the local native window carrier, and fresh versioned delivery must reunify these application bytes.
- `candidate-desktop/` retains the first backend build; `candidate-native-desktop/` emits native wiring separately. Original `apps/desktop/dist` and dev.4 release artifacts are unchanged.

The internal backend archive at `.desktop-build/remote-conversation-deletion-service-dev4` uses the retained dev.4 seed and the isolated bootstrap, with SHA-256 `d195fdf2e33beffbad2df0fa3e23dd7ad8910c7eef7556d2a08f73462289dced`. It is an internal source experiment, not a new versioned release. Native coverage uses a private headless Mutter Wayland display so the preceding release qualifier can continue on its own desktop.

`prepare-desktop-runtime.mjs --desktop-package` accepts an explicitly compiled desktop directory matching the application name and version. It uses the ordinary package closure, npm packing, offline seed construction and integrity verification, allowing the correction to be built without replacing a preceding candidate's running source artifacts. `candidate-ui-desktop/` contains the newly emitted native, original-factory Client and Vite renderer builds. Source, portable and AppImage release selections now include the shared deletion scenario; the already-running preceding qualifier cannot cover the subsequent change.

The isolated runtime completes offline preparation with 234 packages. `native-runtime-contents.json` compares 5,564 packed non-manifest files and all 234 manifests with their selected build sources. Its first report retains a checker omission for pnpm's seven inherited workspace LICENSE files; comparing those exact archive bytes with the root license resolves the discrepancies without changing any package. The updated Host archive is 377,735,888 bytes, SHA-256 `18ee2049239c5da11175131f7d48e20224ea69d68fb26a052dc1b9281fcd0544`, retained at `.desktop-build/remote-conversation-deletion-native-dev4`. The native scenario now uses that archive and isolated UI build, including an actual committed-cleanup failure and recovery attempt.

## Remaining work

Deliver fresh matching versioned desktop/SDK/Host artifacts and verify packaged deletion and recovery. Broader forced-interruption phases, multiple independent clients, cross-target Host acquisition, broader provider compatibility, real-model quality, public distribution and native macOS/Windows execution remain in the full [product completion objective](09-product-completion.md).
