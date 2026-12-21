# SDK release discovery and verified download

**Current status:** Dev.40 is the prepared default after both complete Linux
release reviews, twelve selected-cloud module journeys, normal independent Git
clone installation/build and four matching Orca terminal checks. Dev.20 remains
available for rollback. Earlier sections retain their checkpoint-time results;
the final readiness and promotion record is below. Public delivery and the full
product objective remain open.

## User workflow

An independent plugin author can compare the SDK recorded in an existing project with a supplied Rove release manifest, download that release's verified SDK archive, and select it for the existing copy-and-build upgrade. This extends SDK distribution without changing Harness plugin execution, authorization, application installation or lifecycle.

The initializer exposes:

```sh
rove-create-plugin check-updates <existing-project> <release-manifest-url>
rove-create-plugin download-sdk <release-manifest-url> <new-directory>
```

There is no assumed public origin. The commands consume the existing schema-version-1 `release-manifest.json` produced by release staging. They select one SDK entry matching the exact release version and retain its Harness revision, bytes and SHA-256. Other application assets remain the responsibility of the application release verifier.

## Behavior

Update checks read the original author SDK ownership metadata and compare semantic-version precedence. JSON output distinguishes a newer release, the current version and an older channel. They neither fetch the archive nor mutate the author project.

Downloads use a temporary sibling directory and verify the complete archive before creating the requested destination. Existing and concurrently created destinations remain untouched. The successful directory contains the archive, checksum sidecar and a download receipt. Failure or cancellation removes temporary files and any incomplete destination created by this operation. No downloaded code executes; the author chooses the archive explicitly when upgrading into a separate project directory.

HTTPS and loopback HTTP are supported. Embedded URL credentials and fragments are rejected, including on redirects before those requests occur. Redirects are bounded to ten, manifests to 1 MiB and thirty seconds, and archive transfers to ten minutes plus the declared exact byte count. Asset URLs resolve beside the requested manifest URL so release-channel aliases remain usable after manifest asset redirects. Publisher trust comes from the selected origin; the checksum is not a publisher signature. A changing alias may require another download after verification rejects mismatched bytes.

The CLI preserves the original create, migrate, upgrade and signal behavior. New network commands have no offline mode. SDK preparation already copies initializer `.mjs` modules and the package's declared runtime dependencies, so the release module travels through the existing packaging path.

## Verification and delivery status

Development-source tests exercise actual loopback HTTP and CLI processes: numeric prerelease ordering, unchanged project metadata, redirected manifest/archive aliases, exact archive bytes and receipts, invalid or ambiguous manifests, malformed/oversized JSON, HTTP failures, partial responses, forbidden redirects, redirect loops, corrupted/short/oversized/disconnected archives, existing and concurrently created directories, stream cancellation and CLI signals. Existing migration and SDK dependency-upgrade tests remain required.

All sixteen initializer tests pass with `node --test packages/create-plugin/test/*.test.mjs`. The offline lockfile/install operations add only the initializer's direct semver 7.7.4 dependency. The maintained independent SDK test now uses the installed initializer to discover and download its actual archive through a redirected local release alias, installs the downloaded archive, and runs the existing author upgrade/build/export checks with that initializer. The downloaded initializer must also report `update-available` for the actual predecessor author project and `current` for the upgraded copy, with unchanged source inventories and no archive request during either check. Selecting a predecessor of the same or a newer version fails this acceptance. A run without a predecessor tests `current` for both copies. This expanded distribution test now passes against the actual dev.40 archive and retained dev.39 predecessor after the original release and sustained-workload reviews complete.

The main source manifests select `0.1.0-alpha.10-dev.40`. Its production build, application/scenario types and Harness import/API/Slot/shell gates pass. The matching 235-package runtime and 106-package SDK are prepared separately. The SDK archive is 4,303,932 bytes with SHA-256 `48457ef4122ae24891ec9b3b52fc0576e3cfea67ec516c99f3eda505b2ffa073`; its initializer release, CLI, SDK and upgrade modules match the checked source exactly. Frozen dev.39 evidence remains unchanged. The prepared application remains dev.20; matching dev.40 desktop packaging now passes, while complete release qualification, public hosting and broader product requirements remain open.

The sequential delivery helper at
`.artifacts/sdk-release-discovery/run-delivery-preparation.py` completes all ten
steps successfully. It requires completed dev.39 release qualification from
`complete-delivery-retry-01-execution.json`, including both complete passing
variants, and reviewed
installed/AppImage sustained workloads, checks the selected manifests and feature
inputs, then runs build/type/import/API/Slot/shell gates before preparing the
matching runtime and SDK. Its independent consumption step uses the downloaded
initializer for the dev.39 author upgrade, build and export. It retains the old
archive and writes separate logs and a terminal result. The original
`delivery-preparation.json` records the passing execution; `delivery-review.json`
records the subsequent archive, assertion and evidence review. All twenty
prepared feature inputs remain unchanged. `source-built.json` retains the
6,311 current application source/artifact hashes for subsequent delivery.

`distribution-checks-preparation.json` records the expanded before/after upgrade
checks and the hashes of all three integration-test modules. Their independent
execution now passes in 87.236 seconds with no skips: the actual downloaded
initializer reports `update-available` for dev.39 and `current` after upgrading
the copy to dev.40. Both checks leave source inventories unchanged and make no
archive request. Edited source, binary files, custom dependencies and author
notes survive; the original project remains unchanged. After removing both
initializers and downloaded archives, relocated projects still install offline,
build and export ordinary plugin packages. Existing cancellation, migration,
collision and failed-install/build repair assertions also pass.

The helper also requires the final `complete-delivery-retry-01-review.json`
to pass for dev.39 before any build or output creation. Successful execution
alone is insufficient. Its execution record retains hashes of
that review, the complete delivery execution and both sustained-workload
reviews. Both the execution and review complete before the separate fixed-setting
memory investigation starts. The supervisor exits successfully. The redirected
local HTTP fixture does not qualify public release hosting, publisher signatures,
hosted CI or other platforms. No application promotion follows from this SDK
checkpoint.

## Matching desktop delivery

After the complete fixed-setting memory investigation and its numerical, native
and cleanup review, a separate dev.40 source copy passes all ten preparation
steps: offline dependency installation, production build, import/API/Slot/shell
checks, catalog cases and the relevant native/scenario types. All 6,740 selected
source files and modes remain unchanged. The independent build produces 7,068
files and matches all 6,307 compared application inputs. Three unshipped compiler
caches and one ignored local CLI session are explicitly excluded from this build
comparison; no source map is excluded. Exact inspection of all 235 runtime and
106 SDK archives matches that independent source, includes the original foundation
maps, and confirms that caches and local session data are absent.

The evidence is retained under
`.artifacts/sdk-release-discovery/desktop-delivery/`, including
`source-delivery-review.json` and `package-comparison.json`. The retained SDK
archive is not repacked. Both configured and manual Linux packaging, exact
content comparison and local release staging/verification now pass: all eight
steps exit successfully. `packaging-review.json` verifies the retained release
files and all 7,068 unchanged built inputs. Both variants contain the 235-package
runtime, 5,581 non-manifest package files, 258 seed files and 717 remote Host
files; the configured variant additionally carries its update configuration.
The same `rove-dev40-delivery-01.service` now runs the complete configured native
qualifier before the manual variant. They retain dev.20 application/SDK predecessors, the dev.4
remote Host predecessor, explicit PowerShell, Wayland/X11 and configured
multiwindow AppImage replacement. Original commands and acceptance remain in
use. Complete native qualification and screenshot review remain pending;
public hosting, real-model quality and the full product scope stay open. The prepared default remains dev.20.

The configured source stage passes all 47 cases in 35.0 minutes.
`configured-source-evidence-review.json` reconciles sixteen scoped reviews,
100 original-resolution screenshots and 217 distinct evidence files, with no
unreviewed source screenshots. Coverage includes authoring discovery, plugin
status and terminal contrast, real Linux PowerShell, remote package rollback
and startup repair, search cancellation, terminal output and layout, four pinned
published plugins, and native X11/Wayland window restoration. The original
service has entered the managed stage. The earlier 24-case incremental record
remains retained.

Per-case launch-receipt and fixture limits remain explicit. The source updater
cases simulate external updater behavior and inherited restart settings;
actual AppImage replacement remains a later stage. Remote fixtures use local
Hosts and a real local SSH server. The retained compositor log records failed
accessibility-bus activation; this suite does not qualify native screen-reader
integration. Complete installed/portable/AppImage delivery, actual upgrades,
the manual variant and real-model authoring quality remain open.

The separate `rove-dev40-evidence-observer-01.service` passively retains observed
versions of shared screenshots and reports before later carriers can overwrite
their paths. It reads selected evidence directories every two seconds, checks
read stability, and records source identity, stage observation and content
hashes without mutating qualifier inputs or output. Collector smoke checks
verify retained replacement versions and incomplete-file retry. Versions shorter
than the polling interval can be missed; retained files still require explicit
case attribution and visual review. Records live in
`desktop-delivery/shared-evidence-observer-01/` beside the original release
evidence. This observer does not change test acceptance or qualify screenshots.

The configured managed suite passes all 38 cases in 43.7 minutes and completes
evidence review: fifteen scoped reports reconcile 77 original-resolution
screenshots and 314 distinct evidence files in
`configured-managed-evidence-review.json`. These cover sidebar retention, authoring
discovery across the three presets, actual crash recovery, child and event
search, deletion recovery, update coordination, package transactions, readable
plugin states, PowerShell, versioned upgrade and the published-plugin journey.
Independent installed application launch receipts are distinguished from source
bootstrap entries. The updater failure fixture imports the source native
integration with a managed Host and finally reopens the installed application;
it does not replace release bytes. The package transaction case also uses the
source desktop carrier with an independently installed Host/profile. Neither
case is presented as an entirely independent installed application execution.

The actual managed-profile upgrade from the retained dev.20 executable rejects
an incompatible candidate, preserves the predecessor's work, and installs dev.40
after author repair. Saved source, presets, profile assets, attachments and the
original exported plugin archive survive the executed byte checks. Six reviewed
screenshots and fourteen evidence files are preserved with matching observer
versions. The second project is created after the upgrade and survives subsequent
Host/application restarts; this case does not establish two-window retention
across version replacement or actual AppImage replacement.

Remote crash recovery retains the other connected client's shell and restores
the crashed client's draft, output and directory in a fresh shell. Local search
recovers from a corrupt derived index and cancels held requests. All 45 terminal
contrast measurements are independently recomputed; the explicit original-color
setting intentionally disables correction. Five recorded installed desktop
launches cover directory recovery and independent output/directory preferences.
Four further installed launch receipts cover focus, small panes, a 14 MiB burst
and concurrent streams. The burst displays in 874 ms; the short concurrent case
records 129 ms for Settings interaction and 875 ms for page reload. These cases
do not establish sustained performance or general memory stability.

The published-plugin case explicitly launches the installed desktop before its
npm transaction. Its original comparator records twenty matching reference
provider runtime/license files and the four expected metadata/documentation
differences; the three external packages match all published files. All 51
retained published-input files independently match the checksum-verified archives.
The installed fixture is removed after success, so retrospective inspection of
its installed bytes is not claimed. The reviewed jobs UI, guarded edit, Skill,
reload, cancellation and removal qualify only these four pinned package versions.

Both native projects retain their drafts and modules through package installation,
replacement, rejection, removal and core-configuration recovery. Terminal-only
composition and application restart retain both windows; restoring the original
composition reconnects their modules. X11 and Wayland restoration, unavailable
project/conversation recovery, legacy-import conflicts, shared deletion and
concurrent Agents also pass. An actual renderer SIGKILL leaves the peer Client
plugin run intact. Five restoration/import/update-environment cases emit no
screenshots; their executed assertions and preserved final settings remain
distinct from visual evidence. The managed compositor segment records 112 failed
accessibility-bus activations, so this suite does not qualify native screen-reader
operation.

Two registry-proxy request timeouts occurred during the package case. The same
case subsequently passed in 3.2 minutes without restarting delivery or changing
acceptance. Its three screenshots are preserved separately and match the passive
observer's recorded managed-stage versions. All scoped reports retain their
original assertion and launch limits. The completed managed process exits zero,
and the same qualifier advances to portable execution. Portable/AppImage delivery,
actual AppImage upgrades, the manual variant and real-model quality remain open;
this stage review does not promote the prepared default.

The first sixteen configured portable cases now pass and complete scoped
evidence review. Five reports reconcile 25 original-resolution screenshots and
the retained files in `configured-portable-progress-01.json`. Actual packaged
application receipts identify the relocated portable `resources/app.asar`;
the separate relocation/package and legacy-data cases rely on their executed
packaged-entry assertions and retained native logs. The three authoring presets
retain the original discovery contracts, including an independently reconstructed
66-key Workspace Slot traversal. These use scripted model decisions and do not
establish real-model authoring quality.

The relocated application uses its bundled runtime, retains the draft and saved
model route, and installs, runs and removes a local plugin. Its cold installation
takes 43.694 seconds with the original registry policy checks and retained
network/dependency warnings. Legacy migration, stale-review refusal, deferred
sources and conflicting-data recovery pass. Seven shared packaging/data files
are preserved and matched to the observer's configured-portable versions.
The packaged updater refuses a damaged HTTPS payload and recovers from an
emitted installer failure while retaining the draft. That case uses a local
HTTPS fixture and a substituted final installer; it does not replace release
bytes. Event-listener disposal and exact Host discovery/source saving also pass.
The same delivery invocation continues with the remaining portable cases;
AppImage, actual replacement, the manual variant and final review remain open.

The next portable checkpoint completes review through case 35. Fourteen scoped
reports reconcile 99 screenshot files, 95 distinct screenshot contents and 304
verified evidence files in `configured-portable-progress-04.json`. The earlier
sixteen-, twenty-one- and twenty-four-case checkpoints remain unchanged. Four status-reconnection images are
byte-identical to previously reviewed failure images; that reuse is recorded
explicitly. All twenty-two plugin-status contrast ratios are independently
recomputed and exceed 4.5:1.

Actual PowerShell 7.5.4 on Linux retains Agent shell state through calls and page
reload, disposes independent sessions, reports visible command failure without
inventing an exit code, and restores directories containing quotes and Unicode.
Cold restart starts fresh shells without replaying commands. The actual
dev.20-to-dev.40 portable/profile upgrade rejects an incompatible plugin, permits
author repair and retains reviewed source, settings, drafts, attachments and the
exported plugin archive. Fourteen shared upgrade files are preserved and matched
to the observer's portable-stage records. The second window is created after
the version transition. The scenario's later `installed` launches reuse the
portable executable; they are not independent profile application entries or
AppImage executable replacement.

An actual desktop SIGKILL then leaves the peer client's shell and shared counter
usable. Reconnection restores the crashed client's draft, output and directory
in a fresh shell, retires its orphan terminal and preserves the peer's PID and
exported shell state. Its two original screenshots are reviewed. This case uses
an independent local Node Host from the portable application's installed profile;
it does not qualify multiple machines. The original packaged-entry assertions
are retained separately from cases that emit application-path receipts. No
complete portable-stage result or real-model authoring success follows from this
partial checkpoint.

The following three cases provision the actual bundled Host through a real local
SSH server. Two independent desktops retain their drafts and saved module through
competing package changes, stale-configuration refusal, a failed replacement,
shared conversation deletion and removal. Remote terminals start fresh after
Host transactions; independent local shell PIDs remain unchanged. Deletion
rechecks canonical history, refuses a busy Agent, and distinguishes committed
history deletion from incomplete cleanup. Repairing the intentionally unsafe
projection permits original startup recovery without deleting its external file.
Native workspace close and application quit wait for admitted configuration
transactions, then reopen with the committed plugin and saved note. Twelve
original-resolution screenshots and the original assertions are reviewed in
`configured-portable-remote-management-review.json`. Packaged-entry and bundled
Host assertions are distinct from application-path receipts. Native confirmation
responses are intercepted; the one held model request is scripted. These local
SSH scenarios do not establish multi-machine or actual-model qualification.

Two subsequent remote repair cases add eleven reviewed screenshots. An installed
plugin's deliberate startup failure leaves the original SSH installer usable
without an HTTP Host. A second broken replacement is rejected; removal restores
the Host while retaining the saved note, model configuration and draft. Invalid
configuration follows the same repair path. Unsaved YAML survives manager/page
and connection changes, and a concurrent edit requires explicit reload. The
original assertions verify exact transfer and persistence of source containing
96 KiB of tabs. A parse refusal preserves Host identity but management remounts
the Client and starts a fresh remote terminal; independent local shells survive.

Search, SSH preparation/cancellation and terminal preferences add ten reviewed
screenshots. Three actual portable search launches cover corrupt-index fallback,
repair and original Remote cancellation. The SSH fixture provisions the bundled
Host from a relocated application, retains work through reconnect and reopens a
saved project without copying a sign-in URL. Cancelling preparation while the
actual admitted pnpm process is held preserves local work; resuming installation
allows retry to reuse the completed Host. Its retained diagnostics explicitly
record weaker process-tree containment. All forty-five rendered terminal contrast
values are independently recomputed and match managed results. Five actual
portable launches cover independent output/directory preferences, failed-history
retry, unavailable-directory fallback and invalid-record backup.

Four layout and short-output cases add six reviewed screenshots and four actual
portable launch receipts. Startup preserves the subsequently selected pane's
focus. At 1100 by 760, the smallest stacked output surface is 59.328125 pixels;
the original controls, keyboard maximize/restore and shell ownership survive
page reload. The 14,942,208-byte burst reaches visible completion in 874 ms. The
two-producer case records 133 ms for draft/Settings interaction, 927 ms for reload
and 82/74 ms for independent interruption. These measurements describe this
short execution, not sustained performance or memory stability. The completed
portable review below extends this partial checkpoint.

Configured portable qualification now completes all 45 cases in 52.9 minutes.
`configured-portable-evidence-review.json` reconciles eighteen scoped reports,
105 screenshot paths, 101 distinct screenshot contents and 400 verified evidence
paths. The four identical status-reconnection images remain explicit; the
checksum-verified published Skill image is an archive asset rather than a desktop
screenshot. The original Playwright result has no failed tests. The same
sequential qualifier starts AppImage only after the portable child exits zero.

The published-plugin case verifies the four pinned archives and all 51 retained
published files. Original installed-file comparison retains twenty matching
reference-provider runtime/license files with four metadata/documentation
differences; all external jobs/editor/Skill files match. Typed Remote calls,
guarded editing, Skill loading, a real background job, reload, cancellation and
removal pass. The installed temporary profile is removed after success, so its
receipt and executed comparator remain distinct from retrospective file reads.

Both native projects retain their own sessions, drafts, notes and layouts through
local-archive installation, replacement, rejected activation and removal. The
recorded operations take 30,075, 22,653, 30,514 and 22,733 ms respectively. An
active Agent refuses the shared restart; a stale configuration refuses application
without changing terminal identities. Terminal-only composition and restart
retain both windows, and restoring the original composition reconnects their
modules. Actual X11/Wayland restoration, unavailable project/conversation recovery,
legacy-import conflicts and updater-environment restoration pass. The five
restoration cases emit no screenshots; their original assertions and preserved
final settings support their recorded scope. The updater-environment case does
not replace application bytes.

Independent native windows preserve separate same-name modules, drafts and
terminal ownership through reload and closure. Retained shell receipts confirm
the asserted PID/environment pairs. Shared conversation deletion restores both
project selections and retains correct module ownership. Actual renderer SIGKILL
in one window leaves the other Client plugin run intact; it remains interactive
and supports live Slot inspection until explicit Stop. The final ten cases add
six reviewed screenshots. Native picker/confirmation responses are controlled,
and all Agent decisions in these cases are scripted. AppImage execution, actual
single/two-window replacement, the complete manual variant, final delivery review
and real-model quality remain open. The prepared default remains dev.20.

The first seven configured AppImage cases now pass and complete scoped review.
`configured-appimage-progress-01.json` reconciles three reports, eleven distinct
original-resolution screenshots and 48 verified evidence paths. Four sidebar
launch receipts record the actual extracted application and AppImage identity;
three authoring receipts identify the extracted `app.asar`. The independent
copied-AppImage startup checks the actual seed inventory and runs a real shell
without a model. Its shared screenshot, launch receipt and stderr are preserved
with exact configured-AppImage observer matches. Sidebar resizing, narrow layout,
attachments, questions, original Client approval and independent window drafts
pass. All three authoring presets retain the reviewed portable discovery and
registration contracts; independent reconstruction again finds all 66 Workspace
Slot keys. Their scripted generated views survive frame replacement and file
refresh, then withdraw on Stop. The remaining 36 AppImage cases, actual version
replacement, manual delivery and real-model quality remain open.

The next configured AppImage checkpoint completes review through case 15.
`configured-appimage-progress-02.json` reconciles five scoped reports, 23 distinct
original-resolution screenshots and 104 evidence paths, with all retained hashes
reverified. Forced main-process crashes preserve independent drafts and keep
submitted text retired. Child search retains its request count through restart;
Client discovery, complete event search and deletion cleanup retry preserve their
original routing, cancellation and ownership assertions. Nine extracted-AppImage
receipts accompany cases 8-12; deletion retains its packaged-entry assertion
without a separate application-path receipt.

Three further actual extracted-application receipts cover update recovery and
Event/Host discovery. The update case removes APPIMAGE to test portable refusal,
then uses a fake predecessor, local HTTPS and an emitted installer failure. It
rejects the damaged payload and restores a fresh shell and draft; no executable
release bytes are replaced. All three Event and eleven Host results match the
reviewed portable contracts. The complete reference bodies and 63 Tool names
match, with only the reference files' leading temporary path metadata differing.
The approved reader refreshes actual file data without a model request. Saving
retains exact Host/Client source as a pending draft, and Stop withdraws the view.
The same original delivery service continues; remaining AppImage cases, actual
replacement, manual delivery and final review are pending. Subsequent real-model
work uses the selected cloud-only Responses route in
[Cloud model qualification](179-cloud-model-qualification.md); no local model is
started and no real-model success is inferred from these scripted decisions.

The next configured AppImage checkpoint completes review through case 19.
`configured-appimage-progress-03.json` reconciles eight scoped reports, 52
screenshot paths, 48 distinct screenshot contents and 164 verified evidence
paths. Four status-reconnection screenshots are byte-identical to their failure
counterparts. All twenty-two status contrast values independently exceed 4.5:1;
theme overrides dispose correctly and failure survives page reconnection. Two
extracted-application observations surround that reload, not separate launches.

Real PowerShell 7.5.4 on Linux retains Agent shell state, enforces the original
shared mode fence and cleans up on explicit exit and Host shutdown. The visible
terminal reports boolean command failure without inventing an exit code. Its
monitor, exact multiline input, saved directory and missing-directory fallback
pass without replaying commands. Five original screenshots are reviewed. These
cases use explicit Full access and scripted Agent responses; they do not qualify
Windows or real-model decisions. Their selected AppImage and packaged-entry
assertions are distinguished from separate runtime application-path receipts.

The remote-client crash case adds two reviewed screenshots. An actual Electron
main-process SIGKILL leaves the peer's shell, draft and shared counter usable.
Reconnection retires the crashed owner's orphan shell and restores only its own
saved output, draft and directory in a fresh shell. The completed assertions
observe no model requests. This fixture uses an independent local Node Host,
not an SSH-provisioned Host or a multi-machine deployment. Removed temporary
files and processes are not retrospectively inspected. The same delivery service
continues; cases 20-43, actual replacement, manual delivery, final review and
selected cloud-model qualification remain pending.

Configured AppImage review now covers cases 1-35.
`configured-appimage-progress-04.json` reconciles fifteen scoped reports, 94
screenshot paths, 90 distinct screenshot contents and 333 verified evidence
paths. The four status-reconnection duplicates remain explicit; the published
Skill image is a verified archive asset, not a desktop screenshot.

Five remote management cases add twenty-three reviewed screenshots. Actual local
SSH and the bundled Host retain both clients' work through competing transactions,
stale configuration, rejected replacement and shared conversation deletion.
Changed history refuses a stale deletion review. A committed deletion with failed
cleanup remains distinguishable and completes through original startup recovery.
Native workspace close and application quit drain admitted configuration changes.
Plugin and core-configuration startup failures remain repairable through the
original SSH installer without a working HTTP Host. Repair preserves saved
modules, drafts and model settings; independent local shells retain their PIDs.
These fixtures do not establish multi-machine networking or real-model authoring.

Search, SSH preparation/cancellation and terminal preferences add ten reviewed
screenshots and eight actual extracted-application receipts. All forty-five
rendered terminal contrast values are independently recomputed and match the
managed observations. Directory restoration, unavailable-directory fallback and
independent output retention pass. The SSH fixture's weaker process-tree
containment remains explicit. Four layout/output cases add six screenshots and
four actual launch receipts. The smallest stacked output surface is 59.328125
pixels. The 14,942,208-byte burst reaches visible completion in 874 ms; the
two-producer case records 164 ms for interaction, 470 ms for reload and 93/126 ms
for independent interruption. These short measurements do not establish sustained
performance or memory stability.

The published-plugin case adds one reviewed screenshot and the installed-file
comparison receipt. All four pinned archive integrities and fifty-one retained
published files independently match. Twenty reference-provider runtime/license
files match, with four metadata/documentation differences; the other three
packages match throughout. Typed calls, guarded editing, Skill loading, a real
background job, reload, cancellation and removal pass. The two-window package
case adds two screenshots and a preserved post-removal manifest. Both projects
retain their work through failed replacement, stale configuration and terminal-only
restart. The same delivery service continues; cases 36-43, actual application
replacement, manual delivery, final review and cloud-model qualification remain
pending. The prepared default remains dev.20.

Configured AppImage qualification now completes all 43 cases in 51.3 minutes.
`configured-appimage-evidence-review.json` reconciles seventeen scoped reports,
97 screenshot paths, 93 distinct screenshot contents and 364 verified evidence
paths. All screenshots under the stage's evidence roots are accounted for; four
identical status-reconnection images remain explicit and the published Skill
asset is excluded. The original Playwright result has no failed tests. The same
sequential qualifier enters actual AppImage upgrade only after this child exits
zero; its next-stage startup log is preserved.

The final eight cases verify actual X11/Wayland restoration, unavailable project
and conversation recovery, legacy-import cancellation/conflicts, inherited-updater
environment restoration, independent native windows, shared deletion and
concurrent Agent/Client recovery. Five final window-settings snapshots and both
unchanged import-conflict contents are preserved. Those snapshots follow the
scenarios' final launches and closures; they are not intermediate geometry
receipts. The five restoration cases and shared deletion emit no screenshots.
Three original native-window screenshots are reviewed. Independently retained
shell receipts preserve the asserted PID/environment pairs and module files keep
their project ownership. Actual renderer SIGKILL in one window leaves the peer's
Client run and counter usable until explicit Stop.

These results retain the original scripted-model and controlled native-dialog
scope. The inherited-updater environment case does not replace release bytes.
Actual single/two-window AppImage replacement, complete manual delivery, final
delivery review, cloud-model qualification and the broader product requirements
remain open; the prepared default is unchanged.

Actual single-window AppImage replacement now passes both default and custom
profile cases in 4.8 minutes. `configured-appimage-automatic-upgrade-review.json`
records ten directly reviewed original screenshots, the complete retained
receipts and five unchanged scenario/helper source hashes. Both dev.20-to-dev.40
replacement hashes match the configured release metadata and manifest. Original
installer and child-launch operations replace application bytes, retire old
application/shell processes and automatically restore one window.

Saved model settings, exact module sources, installed archive bytes, layouts,
history, unsent text and image/binary/terminal attachments remain usable. Both
counter types execute freshly after replacement; the installed counter is
explicitly enabled. Its later unavailable pane after reload does not establish
Client execution survival. The custom profile includes spaces and Unicode and
leaves unrelated default settings unchanged. Sidebar resizing, accessibility,
actual shell directory, scripted PTC module creation and subsequent durable
conversation deletion pass. A second window is created after replacement in
these cases, so its later retention is separate from automatic two-window upgrade.

Each transfer rejects multipart ranges and succeeds through full-download
fallback. Retained stderr includes an unattributed DNS failure, expected fallback,
guarded terminal-close refusals and Chromium diagnostics; it is not described as
clean. These controlled Linux integration cases make no real-model quality claim.
Actual two-window upgrade review, manual delivery, final reconciliation and the
selected cloud-model journeys remain pending. The prepared default remains dev.20.

Actual two-window AppImage replacement also passes both profile cases in 4.8
minutes. `configured-appimage-multiwindow-upgrade-review.json` records ten directly
reviewed screenshots and the completed original assertions. Both projects exist
before replacement; both old shells terminate and the original updater restores
exactly two application pages. Project ownership selects the second page, whose
Session, draft, module source, layout and usable fresh shell survive automatic
replacement, later normal reopens and shared conversation deletion. No separate
second-window success screenshot is emitted, and the original scenario removes
successful temporary fixtures; its assertions and result records support that
scope. The predecessor is the same dev.20 archive as the single-window stage,
despite the fixture's generic multiwindow-predecessor label.

The custom before image catches the binary attachment still showing Uploading.
The successor image and completed byte assertions establish its later usable
retention. Counter activation/reload limits, controlled dialogs, scripted model
decisions, full-download fallback and diagnostic stderr remain explicit. The
configured qualifier now reports every stage passed and the original delivery
service has entered the manual variant. Full configured evidence reconciliation,
manual completion and selected cloud-model qualification remain separate work.

The complete configured evidence reconciliation is now recorded in
`configured-evidence-review.json`. All nine qualifier stages pass in 197.2
minutes, including 177 desktop cases, the remote Host upgrade and independent
SDK consumption. Seventy-three review records reconcile 399 screenshot paths,
378 distinct screenshot contents and 1,127 verified evidence paths. Sixteen
status-reconnection repeats and five further cross-stage cleanup/sidebar repeats
retain their separate provenance. Earlier visual methods remain those documented
in each scoped review; the final reconciliation rechecks hashes. The original
qualifier verifies the large release archives before its successful exit.

Managed launch distinctions, controlled dialogs, local SSH fixtures, finite
performance checks and four pinned published plugins retain their stated scope.
The compositor still reports accessibility-bus and portal failures; DOM settings
and keyboard assertions do not establish native screen-reader operation. The
configured update origin is a local qualification fixture, and no public release,
signature, native macOS/Windows acceptance or prepared-default promotion follows.

`manual-prerequisites-review.json` now records the manual variant's exact contents,
dev.4-to-dev.40 remote Host recovery/upgrade and dev.20 SDK project upgrade. Its
235 packages and 836 portable files match the previously reviewed manual
packaging; the missing automatic-update configuration accounts for the one-file
difference from configured packaging. Remote and SDK cases pass without skips,
and the same original delivery invocation enters the 47-case source suite. The
full manual desktop stages and subsequent selected cloud-model journeys remain
unfinished. No local inference or competing graphical workload is started.

The manual source checkpoint now covers cases 1-22 in seven scoped reviews.
`manual-source-progress-01.json` reconciles 58 screenshot paths, 54 distinct
original images and 146 verified evidence paths. The four reconnection images
are byte-identical to directly reviewed failure images from this same manual
stage; their visual basis is recorded explicitly. Frozen scenario hashes match
the configured-stage reviews. The service and passive observer retain their
original invocation identities and remain running at this checkpoint.

Sidebar interactions, module authoring/discovery, crash recovery, nested search,
durable deletion, update controls and complete Host/Event contracts pass within
their original scripted scope. The updater case uses simulated external
installation and does not replace release bytes. Plugin status review recomputes
all 22 measured label contrasts, whose minimum is 4.983 against a 4.5 threshold.
Its two application identity receipts bracket renderer reload rather than two
separate launches. This limited contrast check does not establish general
accessibility or native assistive-technology operation.

Actual Linux PowerShell 7.5.4 retains live state across calls and page reload,
enforces the original mode fence and cleans up on exit. Cold restart restores
the saved directory and history with fresh execution; a removed directory gives
a usable workspace fallback. Command failure remains boolean, without an
invented numeric exit code. Both scripted Agent-owned and visible-shell cases
pass, with five original screenshots and fixture-only launch provenance.

Four remote-client cases also pass. Actual desktop crash recovery leaves the
peer shell intact, retires the abandoned owner and restores the crashed client's
draft and history with a fresh shell. Concurrent scripted Agents preserve
independent conversations and plugin ownership. Real local SSH transactions
refuse competing or stale configuration edits, roll back the deliberately broken
package and retain independent drafts and saved source through shared deletion.
Host restarts end remote shells and reset runtime counters while local shells
remain live. Nine original screenshots corroborate the frozen assertions; these
cases retain no separate application launch receipts and do not qualify
multi-machine networks or real-model authoring.

Manual source cases 23-47, later managed/portable/AppImage stages, complete
manual reconciliation and selected cloud-model qualification remain unfinished.
The cloud test driver retains the selected Responses route and environment-only
credential reference described in [Cloud model qualification](179-cloud-model-qualification.md).
No local inference, competing native workload or prepared-default promotion
follows from this checkpoint.

The next manual checkpoint, `manual-source-progress-02.json`, extends the
review through cases 23-24: eight scoped reports now reconcile 66 screenshot
paths, 62 distinct images and 162 verified evidence paths. Remote deletion
defaults to cancellation, rejects changed history and a busy Agent, and preserves
independent work. A deliberately blocked projection cleanup reports that deletion
has committed while recovery is incomplete; repairing that path and reconnecting
finishes cleanup without modifying the external symlink target.

The remote core editor retains malformed and rejected drafts across reopening
and reconnection. Exact configuration containing 96 KiB of tabs passes through
the original native/SSH channel, and the actual Shell setting becomes 73. Repair
through the original installer works while Host HTTP is unavailable and retains
the ordinarily saved provider, draft, note and independent local shell. Parsing
rejection preserves Host identity but remounts the Client with a fresh terminal.
Eight original screenshots and the deletion confirmation arguments are reviewed;
controlled dialog answers, local SSH and fixture-only application provenance
remain explicit. Manual cases 25-47, subsequent delivery stages and actual cloud
journeys remain unfinished.

The manual source stage is now complete: all 47 cases pass in 30.9 minutes.
`manual-source-evidence-review.json` reconciles sixteen scoped reviews, all 100
emitted or preserved application screenshot paths, 96 distinct contents and 283
verified evidence paths. The four status reconnection duplicates retain explicit
visual reuse; the other originals have direct visual reviews. Both service
invocations are unchanged, and the delivery has entered the manual managed stage.

The remaining source reviews cover admitted remote transactions during closure,
plugin rollback and failed-startup repair, derived search recovery, literal SSH
paths and installer cancellation. They retain local fixture and controlled-dialog
limits. The SSH diagnostic explicitly reports weaker process-tree containment
when a user-systemd scope or private bootstrap is unavailable; escaped descendants
are not guaranteed to terminate or delay `waitForExit()`.

Terminal preference review independently recomputes 45 contrast measurements.
The original-colors preference deliberately uses a minimum of 1; its observed
1.068 ratio is not described as accessible. The finite output case renders
14,942,208 bytes in 873 ms, and separate streaming terminals interrupt without
replacing their original shells. These cases do not establish sustained memory
stability. Four pinned published Harness archives match every retained member
hash; the source branch composes extracted packages directly, leaving managed
installation and removal to their later stages. The mixed-workspace screenshot
is preserved with manual source provenance before its fixed path is reused.

All eight native window cases also pass. Three current original screenshots and
scoped final fixture snapshots corroborate the original assertions. Project A
retains shell `701155|A`; project B retains `701358|B` across renderer reload before
its explicit closure starts a fresh shell. The Client survivor screenshot follows
explicit Stop; earlier assertions establish counter 3, Slot discovery and peer
plugin ownership after renderer termination. Final window-settings snapshots are
not intermediate geometry receipts. Wayland asserts dimensions, and updater
relaunch here simulates inherited environment without replacing executable bytes.
No separate application identity receipts are emitted by these native cases.

Manual managed, portable and AppImage stages, final manual reconciliation and
the selected cloud-model journeys remain unfinished. This
checkpoint launches no competing application, build or model workload, changes
no frozen source and makes no public-release or prepared-default promotion claim.

`manual-managed-progress-01.json` now covers managed cases 1-11 through three
scoped reports, nineteen directly reviewed original screenshots and seventy
verified evidence paths. Sidebar retention identifies live shell `704701` and
four installed application launches. Each authoring preset records a source
bootstrap followed by an independently installed application before its behavior
assertions. Exact contracts match the configured review; independent traversal
reconstructs all 66 Workspace Slot keys from 21 queries. The visible composition
controls are intentional fixtures, and all model choices remain scripted.

Draft crash recovery, nested search, Client discovery, precise-family deletion
and complete-event search pass in this managed checkpoint. Twelve retained
receipts distinguish nine installed entries from three source bootstraps; deletion
asserts its installed entry without emitting a separate receipt. Exact Client
contracts and native confirmation arguments match the earlier review. The latter
defaults to Cancel and uses intercepted responses rather than visual native-dialog
acceptance. At that checkpoint, managed cases 12-38, later carriers and actual
cloud-model qualification remained pending.

### Manual managed checkpoint through case 29

`manual-managed-progress-02.json` now reconciles cases 1-29 across twelve scoped
reviews, 72 screenshot paths, 68 directly reviewed image contents and 305 verified
evidence paths. Four plugin reconnection images are independently byte-identical
to the corresponding current failure images. The original delivery and passive
observer retain their service invocation identities; no competing application,
build, packaging or inference workload was started.

Cases 12-19 cover update coordination, event and Host reference discovery, real
npm transactions, plugin status and Linux PowerShell. Update coordination
simulates the external installer boundary; the generic package case uses a source
desktop entry with an installed Host. Neither is described as an independently
installed application launch. Failed package replacement retains the prior
version, plugin disposal removes its UI contributions, and all 22 recorded
plugin-label contrast measurements exceed 4.5. PowerShell 7.5.4 preserves live
shell state, reports boolean command failure without inventing an exit code, and
restores quoted/Unicode directories into fresh shells without replaying commands.

Case 20 passes the actual dev.20-to-dev.40 managed-profile transaction after an
intentional candidate startup rejection. Original assertions check twelve retained
files across rejection and the exported archive's SHA-256 after its source is
removed. Six reviewed screenshots corroborate restored work, a 442-pixel sidebar,
PTC plugin execution, conversation deletion and a second project created after
upgrade. That second project does not establish two-window retention across
version replacement. Retained stderr includes the intentional rejection and
operation guards; the package installation also reports dependency warnings.

Cases 21-28 verify remote desktop crash recovery without replacing the peer's
shell, persisted conversation search, directory recovery, terminal contrast and
pane/output behavior. All 45 recorded terminal contrast values were independently
recomputed; the explicit original-colors preference remains outside readability
acceptance. The 14,942,208-byte burst reaches visible output in 870 ms. Two finite
streams retain their shell state through UI work and reload, then interrupt in
94 and 75 ms. These timings do not establish sustained performance or memory
stability. Current application receipts and assertion-only provenance remain
distinguished in each scoped review.

Case 29 verifies the original managed installer with four pinned published
Harness packages. All 51 retained published-input files match their verified
archives. The installation receipt retains the pinned reference provider's twenty
matching runtime/license files and four expected publication metadata differences;
the other three packages match all published files. Typed calls, observation-gated
editing, packaged Skill loading, live Client jobs, cancellation and removal pass.
The successful temporary installation was removed by the original scenario;
installed-byte comparisons rely on its executed comparator and retained receipt.

At that checkpoint, managed cases 30-38, portable/AppImage qualification and
final manual reconciliation remained open. Actual cloud
authentication and complete model-authored creation/use/repair/save/restart also
remain unqualified. Those later journeys must use the selected Responses cloud
configuration and environment credential, after delivery and evidence review
finish. This checkpoint changes no frozen release input or prepared default and
makes no public-release or arbitrary-plugin compatibility claim.

### Complete manual managed review and portable opening

All 38 manual managed cases pass in 41.9 minutes. The complete
`manual-managed-evidence-review.json` reconciles fifteen scoped reports, 77
screenshot paths, 73 reviewed image contents and 365 evidence paths. The final
Playwright receipt has no failed tests, and the unchanged sequential qualifier
has entered portable execution. Both original service invocation identities
remain live. The preserved managed compositor interval contains 112 failed
accessibility-bus activations; this suite does not qualify native screen-reader
operation or establish clean diagnostic output.

Case 30 retains both projects through real install/update/rejection/removal,
stale core-editor refusal, failed provider activation and terminal-only restart.
Two reviewed screenshots show the second project before and after restoring the
full composition. The actual retained profile manifest confirms the timer package
was removed; original assertions establish both projects' drafts, conversations,
modules and fresh shell restoration.

Cases 31-35 pass native X11/Wayland window restoration, missing-project/session
recovery, legacy-import cancellation/busy-state/conflict handling and updater
environment restoration. Five scoped final settings snapshots corroborate final
window ownership, while intermediate geometry and restoration rely on executed
assertions. Both conflicting import inputs remain unchanged. Wayland asserts
dimensions rather than compositor placement, and the updater-environment case
does not replace executable bytes. These scenarios emit no screenshots and use
controlled native dialog responses.

Cases 36-38 pass independent project/module ownership, shared deletion and peer
renderer-crash recovery. Project A's shell proof remains `800067|A`; B retains
`800270|B` across renderer reload before explicit closure starts a fresh shell.
The three reviewed screenshots include the Client survivor after explicit Stop;
earlier assertions establish its counter reaching 3 and unchanged active run
through the peer crash. Post-case module files corroborate project ownership.
Runtime launch assertions identify the independently installed bootstrap-profile
desktop entry, with no separate launch receipts for these native scenarios.

`manual-portable-progress-01.json` covers portable cases 1-6 through two scoped
reviews, ten directly reviewed original screenshots and 47 evidence paths. Four
sidebar receipts identify the relocated executable and packaged `app.asar`.
The live retained shell is `805484`; sidebar resizing and attachment/draft
restoration retain their original semantics. Each authoring preset records one
actual packaged entry. Exact common contracts match current manual managed and
configured portable results; independent Workspace traversal reconstructs all
66 Slot keys from 21 queries. Deliberate composition controls remain test UI,
and all model responses are scripted.

Qualification scope is now stated explicitly: the manual no-feed variant runs
seven stages, including its portable predecessor-to-candidate upgrade and
manual-update guidance. The two extra automatic AppImage replacement stages are
conditional on a configured update feed and belong to the already completed
configured variant. Earlier checkpoint wording that implied separate automatic
replacement stages for the manual build was inaccurate; no such additional
stage is claimed or awaited. Portable cases 7-45, manual AppImage execution,
final manual reconciliation, selected actual cloud-model journeys and broader
product acceptance remain open. Frozen release inputs and the prepared default
remain unchanged.

### Manual portable review through the release upgrade

`manual-portable-progress-02.json` reconciles cases 1-20 through eight scoped
reviews, 58 screenshot paths, 54 directly reviewed image contents and 212 evidence
paths. Four reconnection images exactly match current reviewed failure images.
The captured log also passes case 21, whose evidence review remains pending.
Both original service invocations remain active. Twenty-one shared package,
migration and upgrade files are preserved with exact manual/portable observer
source and hash matches.

Cases 7-16 cover crash-safe drafts, nested conversation and event search, exact
Client/Host contracts, local package operations, migration conflicts and no-feed
update guidance. Event and Host discovery each record the actual portable
`app.asar`; the manual-update fixture launches the selected executable without
an independent application identity assertion or receipt. Its native dialog is
intercepted, while the unchanged terminal, successful subsequent command and
retained draft are asserted. The relocated local installation takes 26.066
seconds with dependency warnings. Packaging and migration logs contain eighteen
handler diagnostics, including deliberate conflict refusals and transition
guards; no clean-stderr claim is made.

Case 17 independently reproduces all 22 status contrast measurements, with a
minimum ratio of 4.983. Original theme overrides and their disposal, approval,
failure and reconnection retain the same live terminal. Cases 18-19 use actual
PowerShell 7.5.4 on Linux: Agent shell state survives turns and renderer reload,
explicit exit resets it, and Host shutdown cleans it up. Visible PowerShell
reports boolean failure without an invented exit code, supports multiline and
Unicode paste, and restores its saved directory with a fresh environment after
restart. A missing directory produces a usable workspace fallback. The five
reviewed images and retained reports do not qualify Windows or live-model quality.

Case 20 passes the actual dev.20-to-dev.40 portable/profile transaction in 3.5
minutes. An intentionally incompatible profile plugin rejects the candidate
without changing twelve selected retained files; repairing it permits upgrade.
Six reviewed images corroborate retained drafts, attachments, module source,
layout and preferences. The second project is created after upgrade and survives
later Host/application restarts; this is not two-window version-replacement
coverage. The scenario's three later launches labelled `installed` reuse the
portable executable. No executable bytes are replaced in this case. The current
stderr retains five handler diagnostics and two Chromium frame-latency messages.

Portable cases 21-45, manual AppImage qualification and final seven-stage manual
reconciliation remain open. Actual cloud authentication and complete model-authored
journeys still await delivery and evidence review, using the selected Responses
configuration with `API_KEY`. No inference or competing workload was started,
and frozen release inputs and the prepared default remain unchanged.

### Manual portable remote ownership and transaction review

`manual-portable-progress-03.json` extends the completed review through case 24:
ten scoped reports, 72 screenshot paths, 68 reviewed image contents and 247
verified evidence paths. Both original service invocations continue unchanged.

Case 21 uses two actual packaged desktops with a separate local Host process.
Killing the first Electron main process preserves the peer's shell and shared
counter. Reconnection restores the first client's draft, directory and owned
output, retires its orphan shell and starts a fresh one. Both reviewed images
show counter value 2; the executed assertions establish peer PID retention and
zero model requests. This Host fixture is distinct from SSH provisioning.

Cases 22-24 use the relocated portable application and its bundled remote Host
through actual local OpenSSH. Twelve reviewed screenshots corroborate competing
package/configuration rejection, repair of a failed candidate, independent drafts,
shared deletion and interrupted-cleanup recovery. Native management-window
replacement preserves an admitted transaction. Workspace close and application
quit wait for that transaction; reopening retains its result and saved module.
Native menu and quit operations execute normally; file-picker and deletion-dialog
responses are controlled. Temporary fixture files are removed by the original
teardown, so intermediate filesystem and process claims rely on the completed
assertions. Diagnostic badges and unavailable fixture models remain visible;
these checks do not establish model readiness or clean diagnostic output.

Portable cases 25-45, manual AppImage qualification, final manual reconciliation
and actual cloud-model journeys remain pending. The selected cloud configuration,
original Harness lifecycle, frozen release inputs and prepared default are unchanged.

### Manual portable recovery, terminal and published-plugin review

`manual-portable-progress-04.json` reconciles cases 1-36 through fifteen scoped
reports, 100 screenshot paths, 96 directly reviewed image contents and 391 verified
evidence paths. Both original service invocations remain active.

Cases 25-26 cover remote plugin rejection/rollback/removal and core configuration
repair without a running HTTP Host. Eleven reviewed images corroborate retained
drafts, saved modules and model selection. Original assertions establish stale
revision refusal, exact 96 KiB configuration transport and independent local-shell
retention; ordinary management may replace the remote shell. These are actual
local SSH workflows, with no real-model inference claim.

Cases 27-31 pass canonical conversation search, SSH project preparation and
cancellation during admitted installation, terminal contrast and independent
directory/output preferences. Ten images and eight actual portable launch receipts
are reviewed. The bundled manual Host descriptor matches its retained manifest,
archive size and passed contents hash; it differs from the configured variant's
archive. All 45 contrast measurements independently recompute and match the current
manual managed results. The recorded weaker process-tree containment warning
remains a limitation; temporary fixture assertions and intercepted native Stop
confirmation do not establish broader process containment or native dialog rendering.

Cases 32-35 preserve focus, controls and shell ownership through small-pane layout,
maximize/restore, output bursts, concurrent streams and reload. Six images and four
portable launch receipts are reviewed. Minimum small-pane output height is 59.328125
pixels. The 14,942,208-byte burst reaches visible completion in 871 ms; the two-stream
case records 163 ms for UI interaction, 468 ms for reload and 77/79 ms for independent
interruption. These short observations are not sustained-performance or memory claims.

Case 36 passes the four pinned `0.1.5-alpha.2` published Harness plugin workflows.
All 51 retained published files match their checksum-verified archives. The installed
comparison retains the original pinned reference provider's four metadata/documentation
differences and no executable differences. The reviewed screenshot shows the live
jobs view; executed assertions cover typed calls, guarded editing, Skill loading,
reload, job stop and removal. Model decisions and the file picker are scripted.

Portable cases 37-45, manual AppImage qualification, final seven-stage reconciliation
and selected cloud-model authentication/authoring remain pending. No competing GUI,
build or inference workload was started; frozen release inputs remain unchanged.

### Complete manual portable review

All 45 manual portable cases pass in 51.2 minutes. The completed
`manual-portable-evidence-review.json` reconciles eighteen scoped reviews, 105
screenshot paths, 101 directly reviewed contents and 433 evidence paths. The
passed Playwright last-run record and original sequential qualifier's transition
to the 43-case AppImage suite confirm stage completion. All 106 retained PNG files
are accounted for: 105 screenshots and one verified published Skill asset.

Case 37 passes two-window package installation, replacement, rejected-candidate
recovery, removal and core-composition restart. Both screenshots and the retained
post-removal manifest are reviewed. Cases 38-42 pass actual X11/Wayland restoration,
independent recovery, legacy import and inherited updater-environment handling.
Those five cases have no screenshots; final settings snapshots and conflict files
support the executed assertions without representing intermediate geometry or
application-byte replacement. Cases 43-45 add independent project/module/draft and
terminal ownership, shared deletion recovery, and original Client approval and
interaction through a peer renderer's actual SIGKILL and closure. Three reviewed
images and preserved shell/module files corroborate their scoped results.

Both original service invocations continue unchanged. Manual AppImage review and
final seven-stage reconciliation remain pending, followed by authentication and
complete authoring journeys with the selected cloud Responses configuration.
Configured automatic AppImage upgrades are already reviewed. Public delivery,
other platforms and broader product acceptance remain open; frozen release inputs
and the prepared default are unchanged.

### Manual AppImage review through terminal output

`manual-appimage-progress-03.json` reconciles cases 1-33 through thirteen scoped
reports, 91 screenshot paths, 87 directly reviewed original-resolution image
contents and 264 evidence paths. Four post-reconnection status screenshots are
byte-identical to their reviewed failure images. The prior checkpoint remains
unchanged. Its log also records completed case 34, whose review remains pending.
Both original service invocations continue unchanged.

Actual extracted application entries, retained sidebar work and bundled-seed
startup are verified. Three shared launch artifacts have exact manual/AppImage
observer source and hash matches. Workspace, Creator and PTC discovery fields
match the current manual portable evidence; independent traversal recovers all
66 workspace Slot keys. Crash-safe drafts, child history, Client contracts,
deletion/cleanup recovery and complete-event search pass. The current child
search retains five fixture requests before and after navigation/restart.

Event and Host discovery match the current manual managed contracts, including
three complete reference bodies, Tool schema and both pending saved source
bodies. The manual-update check retains the terminal and draft while explaining
the absent update feed. Its native dialog is intercepted and it has no independent
application identity receipt.

All 22 original status-label contrast ratios independently recompute above 4.5.
Real Linux PowerShell 7.5.4 retains live session state and restores saved locations
without replay after restart; the scripted Agent/visible cases record 18/6 requests.
Actual first-client main-process SIGKILL preserves its peer and recovers the saved
owner state through a separate local Node Host. The three following cases instead
use actual local SSH and the AppImage's bundled Host. Competing/stale package
changes, rejected replacement rollback, exact-history deletion, interrupted
cleanup recovery and native close/quit transaction draining pass. File-picker and
deletion-confirmation responses are intercepted; intermediate process/filesystem
claims rely on the unchanged executed assertions, with temporary fixtures removed.

Plugin and core-configuration startup repair also preserve saved source and drafts
through actual local SSH while the HTTP Host is unavailable. Message search,
obsolete-query cancellation, SSH preparation/cancellation and independent directory
recovery pass. Search has three extracted application receipts, and directory
recovery has five distinct packaged main-process receipts. The bundled manual Host
descriptor matches the previously reviewed manual release. Its original weaker
process-tree containment warning remains an explicit limit.

All 45 terminal color measurements independently recompute and match the current
manual managed data; original-color mode deliberately disables correction.
Layout/output cases add four packaged launch receipts and six reviewed screenshots.
The minimum small-pane output height is 59.328125 pixels against the original
54-pixel requirement. A 14,942,208-byte burst reaches the Host and visible screen;
two real producers retain state through page reload and stop independently.
Recorded timings describe this short run, without implying sustained performance
or memory stability.

These are scripted integration workflows, not actual cloud-model quality results.
Cases 34-43, final manual delivery reconciliation and the selected cloud-model
journeys remain open; no competing workload was started.

### Complete dev.40 delivery review

The original delivery supervisor and evidence observer have completed with exit
status zero. Both release variants pass. `manual-evidence-review.json` reconciles
all seven manual stages, including 173 desktop cases in 179.25 minutes, two
prerequisite tests and contents verification. Its 71 review records cover
379 screenshot paths, 359 distinct image contents and 1,201 evidence paths.
Reconciliation verifies existing reviews and exact-byte image reuse; it does not
claim a second visual inspection. Large archive sizes and recorded checksums
agree with the publication manifest; the original qualifier verified their bytes.

The final AppImage aggregate covers all 43 cases in 50.8 minutes through
17 scoped reviews, 97 screenshot paths, 93 distinct image contents and
372 evidence paths. Cases 34-43 add four checksum-verified published plugins,
two-window package/core recovery, actual X11/Wayland restoration, independent
workspace/shell/module ownership, shared deletion and original Client approval
through renderer failure and peer closure. All 51 published files match their
archives. Final settings and retained files corroborate the executed assertions;
they do not stand in for intermediate geometry or application-byte replacement.

Configured delivery was already reviewed across nine stages and 177 desktop
cases, including actual single/two-window AppImage upgrades with full-download
fallback. Its 399 screenshot paths and 1,127 evidence paths remain unchanged.
Both variants retain their controlled-dialog, local SSH, short-workload and
accessibility limits. The manual compositor log contains 374 failed
accessibility-bus activation lines; native screen-reader support is unqualified.
Frozen inputs and the prepared default remain unchanged. Subsequent selected-cloud
authentication, all six source-desktop authoring journeys and all six actual
AppImage journeys now pass in
[Cloud model qualification](179-cloud-model-qualification.md). Public delivery,
other platforms and broader model/workflow acceptance remain open.

## Independent Git build, accessibility and local default

The normal independent Git qualification is retained under
`.artifacts/git-source-qualification-dev40/`. A local source snapshot is committed
only in its isolated directory and cloned with `--no-local`; the main repository
is not committed or published. `pnpm install --frozen-lockfile`, production build,
types and API/import/shell/Slot checks pass with all 6,745 source files unchanged.
The installation uses the ordinary local package store and dependency-script
policy, not an empty-cache environment. All 68 runtime, 8 CLI and 224 desktop
emitted files match the frozen candidate byte for byte. The clone's reviewed
commit is `10c35393540617071a47d6ad0ff3193e37d33a33`.

The maintained Orca checks then run from that clone, using the frozen source,
matching runtime, relocated portable application and actual manual-release
AppImage. All four pass without a model request. The review under
`.artifacts/native-screen-reader-dev40/` verifies application identity, actual
speech-provider announcements, independent AT-SPI focus, native X11 keyboard
navigation and shell retention across page reload. Four original screenshots and
51 evidence paths are reviewed; recorded process groups and shell PIDs are absent
afterward. Speech goes to ALSA null, so audible usability, native Wayland, other
assistive technologies and other platforms remain outside this result.

`release-readiness-review.json` combines those results with both complete release
reviews and the twelve selected-cloud journeys. The read-only promotion check
passes before the explicit apply step. `promotion.json` records dev.40 replacing
only `.desktop-build/runtime`, with dev.20 retained at
`.desktop-build/runtime-before-sdk-discovery-dev40`. All 825 entries, including
713 files, match the qualified runtime, preserving modes and symlinks. The main
checkout's 300 emitted application files already match the frozen candidate; no
additional build or application-source change is needed. Frozen candidates,
release archives, user profiles and all earlier reports remain unchanged.

This is a local prepared-runtime update. Public repository selection, publication,
hosted CI, signing, native macOS/Windows acceptance and the remaining
[product requirements](09-product-completion.md) stay open.
