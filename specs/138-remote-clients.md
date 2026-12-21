# Independent remote desktop clients

**Status:** Source implementation with focused service and native Linux evidence, including two independent managed SSH desktops. Matching versioned application/SDK/Host delivery is in progress in [Remote client delivery](139-remote-client-delivery.md). Broader concurrency and the full product objective remain open. The prepared alpha.9 default and retained dev.4 release bytes are unchanged.

## User outcome

Two independently installed desktop profiles can connect to the same Host and use its projects, conversations, Agents and plugins. Each desktop retains its own terminal panes, saved arrangement, output, working directories and browser drafts. Disconnecting or quitting one desktop leaves the other desktop's shells and plugin subscriptions usable. A Host restart is shared: both desktops reconnect explicitly and restore their own saved presentation with fresh shells.

## Existing owners

The application event endpoint accepts independent subscriptions through the existing authenticated Harness Connection. Cancelling one subscriber removes only its controller and abort listener. Host shutdown closes all subscribers. Original Gateway calls and streams remain owned by the existing native page transport; page release and window closure keep their established cleanup behavior.

The existing native connection Settings stores a random, persistent desktop-profile identity. The trusted native carrier includes it with its existing window/page address, and the Host retains it with that page. This identity selects presentation data; it grants no authorization or separate trust level. Authentication, plugin execution, permission policy and Session ownership remain original Harness mechanisms.

The existing revisioned `rove-layouts` settings retain per-client project documents alongside legacy project documents. The first connection copies legacy layouts once through the original settings mutation queue. Later saves use the same revision and reviewed-baseline conflict checks. Unsaved arrangements belong to a native window and are released with that window; page reload retains them.

Terminal history continues through the original Storage Domain and JSON providers. Version 3 records add an optional desktop identity and accept versions 1 and 2. Existing unscoped record keys remain unchanged. Remote record keys include desktop, workspace and saved tab identities. First restoration copies a legacy record without deleting it; later writes and pruning affect the matching desktop. The Host permits matching saved tab IDs in different desktop profiles, while retaining duplicate refusal within one profile and the existing window checks on terminal actions.

No new runner, authorization broker, process supervisor or synchronization service is introduced.

### Application-data import

Importing a previous application home retains each terminal record's desktop identity when selecting its destination key. Timestamp reconciliation compares records belonging to the same desktop, project and saved tab. Shared legacy histories keep their original keys; one desktop's newer output or directory must not replace another desktop's history. Source homes remain retained by the original directory transaction.

The regression in `application-data-migration.test.ts` combines shared legacy history, two desktop owners and existing destination records with different timestamps. Before the correction, the first desktop's newest output overwrites the shared history. The corrected importer passes this case and the existing migration, interruption, provider-replacement and terminal-history cases: nineteen passing cases in `.artifacts/remote-client-management/migration-after-fix.log`. The original failing run is retained in `migration-before-fix.log`. This source correction is absent from the previously prepared multi-client Host and desktop candidate; matching delivery remains required.

## Verification

Evidence is retained under `.artifacts/remote-clients/`:

- `service-first.log` retains thirteen passing cases and two initial failures: a missing method brace and a draft assertion that compared unnormalized JSON. The existing event, layout and history cases pass there.
- `service-second.log` passes seven cases, including two actual authenticated HTTP clients, same-tab independent shells, cross-window refusal, retained plugin streaming, page reload, window closure, separate saved output/directories and actual Host restart. Saved desktop identity persists across settings restart and differs across profiles.
- `history-migration.log` passes ten cases, including copying version-two histories, independent pruning, original settings/storage replacement and interrupted legacy migration.
- `native-first.log` retains the initial hidden-plugin-tab assertion failure. The actual two desktops had connected, shared plugin updates, retained independent drafts and reloaded successfully.
- `native-second.log` passes the full two-process desktop journey in 45.9 seconds. It exercises real plugin streaming, same-tab shells, saved connection identities, separate layouts/drafts, disconnection/reconnection, quitting/reopening one app while the other remains active, and restarting the shared Host. Both restored screenshots were inspected. No model requests occur.
- `native-final.log` adds actual visible terminal-output assertions and the existing remote workspace/saved-connection regressions. Four pass; the encrypted-sign-in case fails its explicit prerequisite because the private D-Bus session has no available Secret Service. `encrypted.log` then passes that unchanged case in 42.9 seconds using the existing desktop's real Secret Service with the same isolated display and candidate. Both results remain retained; no plaintext backend or substituted encryption was used.
- `local-windows.log` passes the existing local two-window project/module/draft/shell lifecycle in 13.3 seconds against the isolated candidate.
- Application compilation, separate Host and Client test type programs pass. The isolated candidate reuses the preceding complete desktop UI and recompiles the current native source without replacing the ongoing release qualifier's application bytes.

The source stage of future release qualification includes the maintained native scenario. The retained dev.4 qualifier loaded its earlier selection and does not qualify this change.

### Managed SSH operations

The complete shared scenario in `remote-client-management-scenarios.ts` passes in 5.5 minutes against the independently prepared multi-client desktop and matching Host archive. Evidence is `.artifacts/remote-client-management/native-fifth.log` and its native result directory. Two separate Electron profiles use separate authenticated SSH connections to one real Host. They install a shared package, contend for the original fail-fast transaction lock, retain an editor draft after refusal, reject a stale package/configuration revision, explicitly reload and apply configuration, recover a rejected replacement through the original rollback, delete a shared conversation family, and remove the package. Both desktops restore their own drafts and terminal output with new remote shells; their local shell processes remain unchanged. Retained module source, surviving conversation families and released transaction state are checked. Final desktop and rejected-candidate screenshots were reviewed.

The first three attempts retain native-focus failures before package operations. An isolated probe establishes that background Wayland applications cannot grant themselves activation and that removing `WAYLAND_DISPLAY` alone does not select X11. The maintained scenario explicitly selects Xwayland and requests real window-manager activation before checking Electron's focused-window identity. The fourth attempt passes installation, lock contention and recovery, then fails a test assumption that an untouched optional configuration file already exists. The final test compares the actual initial file state and the editor's existing absent-file default. No application focus policy, transaction behavior or deadline was changed.

The same scenario now has source and relocated portable/AppImage entry points in release qualification. Packaged execution still needs the new matching delivery; the earlier native pass alone does not qualify those carriers. Direct native Wayland window-switcher automation remains outside this Xwayland test's evidence.

### Concurrent Agents and generated Client plugins

The `alpha.10-dev.5` source scenario in `remote-client-agents-desktop.spec.ts` runs two independent Electron profiles against one compiled HTTP Host. Both real AgentLoops hold a model request concurrently in different Sessions, then define and request their own interactive Host/Client plugins. Both desktops observe both approvals; each approves its intended plugin. The second desktop attaches to the first plugin through the original Run action and observes the same Host counter and run identity.

After the first desktop quits, the second retains its unsent draft and can still use that plugin. Its Agent queries the actual Client Slots provider, creates a new version of its own plugin, and activates the update through the previously approved original flow. Independent counter state, retained Session selection, stop/removal, style cleanup, absence of local model requests and absence of page errors are asserted. This uses deterministic model responses and does not establish real-model authoring quality.

`.artifacts/remote-client-delivery/agents-fourth.log` passes this scenario in 35.7 seconds and the existing Client lifecycle and global-panel regressions, three desktop cases in 1.5 minutes. The remaining-desktop screenshot was reviewed and the Client test type program passes. Earlier runs retain failures during asynchronous conversation selection, automatic approval-panel opening and the test helper reading the final removed badge. The maintained test waits for the new Session and the original approval count; the shared panel helper waits for removal and reads badge presence/expansion together. Application code, runners, policy and deadlines are unchanged. Future complete release qualification includes this scenario in its source stage; independent packaged Agent concurrency still requires its own evidence.

## Remaining acceptance

1. Carry the verified managed SSH operations into the matching independent release artifacts and broaden active-Agent, abrupt-disconnect and transaction-interruption combinations.
2. Deliver matching versioned desktop, SDK and Host artifacts and qualify independent installed, portable and AppImage consumption and predecessor migration.
3. Extend the verified two-Agent/generated-Client-plugin workflow to independent delivery carriers, slow/disconnected subscribers, more clients and abrupt process loss. An authenticated desktop still has the Host's existing cooperative authority; this feature is not multi-user tenancy.
4. Same-application duplicate windows for one Host remain intentionally deduplicated by the existing native window manager. Broader native platforms, cross-target Host acquisition, real-model quality, public distribution and every other product requirement remain active.

Saved presentation belongs to a desktop profile, not an account. Copying a complete desktop profile also copies its identity. Losing that profile creates a new presentation owner; cross-device synchronization or recovering a deleted desktop profile is not provided by this change. Shared Host restart still ends terminal processes and background work under the original lifecycle.
