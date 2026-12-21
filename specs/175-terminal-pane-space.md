# Usable output in small terminal panes

Terminal output must remain readable when panes are stacked in a smaller window.
Command history, action buttons and errors must not consume the entire output
area. Users must also be able to expand one terminal or plugin pane and return
to their arrangement without replacing its running processes or plugin owners.

## Reproduction and behavior

The native dev.38 regression deliberately creates three left panes beside one
right pane, executes a command in each, shrinks the window to 1100 × 760 and
reloads it. The smaller panes have only 11.5 pixels of output height. This is
independent of the corrected startup-focus bug. The original failure, exact
scenario, geometry and screenshots remain in
`.artifacts/terminal-pane-space/before/`.

Candidate `0.1.0-alpha.10-dev.39` gives the existing Workspace library a
180-pixel minimum tabset height. Terminal command history, status, actions and
errors share a scrollable region capped at 50% of the pane's content height.
Controls remain ordinary keyboard-focusable elements; opening command history
does not reserve the whole pane. These dimensions do not promise that unlimited
splits fit every window or font size.

The original `react-resizable-panels` `TabsetMaximizeButton` expands a tabset and
restores the existing arrangement. It appears beside terminal and plugin tabs,
has a stable accessible name and exposes its state through `aria-pressed`.
Original layout normalization and persistence retain its maximized state across
page reload. Existing keep-mounted content, Cordis ownership and PTY connections
remain authoritative; maximizing does not close hidden shells or plugins.

## Verification

The maintained native workspace-layout scenario checks the deliberate stacked
arrangement, usable output, actual shell text, command-history controls, search,
keyboard maximize/restore, page reload and the original shell variables. Its
predecessor run fails at output height before reaching the new control.

Production build, renderer/scenario types and import/API/Slot/shell checks pass.
All four native workspace-layout cases pass, including the deliberately stacked
layout, fresh shell output, default action-button visibility, expanded command
history, search, keyboard focus across maximize/restore, maximized page reload
and original shell identities/variables. The existing plugin case also verifies
retained state/subscriptions beneath the maximized terminal. Final output height
is at least 59.3 pixels at the measured viewport, versus 11.5 in the predecessor.
The source release qualifier now includes this maintained scenario file.

The two terminal cases now share `tests/terminal-layout-scenarios.ts` across
source, independent managed installation, relocated portable and AppImage
wrappers. The source file retains its two existing plugin/layout recovery cases.
Managed acceptance relaunches the actual installed desktop entry; packaged
acceptance requires `app.isPackaged`. Each terminal case records its application
path, version, executable, PID and AppImage identity, and requires zero model
requests. The maintained release qualifier includes all four carriers. Strict
types, test discovery and unchanged acceptance-body comparison pass. After the
sustained run, all four source cases also pass with the shared scenarios; launch
identities, unchanged inputs, 59.3-pixel minimum output and all four screenshots
are reviewed in `.artifacts/terminal-pane-space/shared-source/review.json`.
The same two terminal cases also pass after independent installation and relaunch
through the actual installed desktop entry. Its launch receipts, unchanged inputs,
59.3-pixel minimum output and four screenshots are reviewed in
`.artifacts/terminal-pane-space/shared-managed/review.json`. Both cases also pass
against the relocated portable executable and actual configured AppImage. Each
carrier has four reviewed screenshots, recorded launch identities, unchanged
inputs and the same 59.3-pixel minimum output height. Test-owned main processes
have exited. Their reviews are in `shared-portable/review.json` and
`shared-appimage/review.json` under the same evidence directory.

The first new-control run incorrectly expected the layout library to apply
`display:none` to covered panes. The corrected assertion verifies its actual
inert background and refusal to focus covered terminals. That exposes a real
keyboard-focus loss when the library moves its toolbar into the overlay; the
application now retains the button's focus unless the user selected another
control. The first 40% controls cap also clips default buttons in reviewed
screenshots. The final 50% cap passes an explicit visible-bounds assertion while
retaining output. Original failures and source snapshots remain retained.

Final stacked, maximized and restored screenshots and input hashes are reviewed
in `.artifacts/terminal-pane-space/source-review.json`. The unchanged four-terminal
workload passes its full 30-minute source qualification: 1,540,425,600 cumulative
bytes, five page reloads, original shell/producer identities, independent
interruption and complete cleanup, with zero model requests. Its three screenshots
and exact inputs are reviewed in `soak-source-30m/review.json` under that evidence
directory. These are measured source workflows; memory stabilization, matching
installed/package delivery and complete release remain required. Frozen dev.37 artifacts and their
update-readiness regression remain unchanged. Dev.38 focus and one-minute smoke
evidence remains in [Terminal focus during startup](174-terminal-focus-retention.md).
The prepared default stays dev.20; the complete
[product requirements](09-product-completion.md) remain open.

`soak-source-30m/memory-analysis.json` checks all sixty recorded samples against
the retained report. The same fourteen numeric PIDs occur at every sample;
summed RSS rises by 361,120 KiB, including 221,200 KiB in a process whose role was
not recorded. Shell RSS is unchanged. This workload alternates scrollback limits
and window sizes and reloads five times, so it does not establish steady-state
memory behavior. RSS includes shared pages, and the report contains no PSS,
process start times or heap profiles. A separate fixed-setting investigation
remains required; the original varied-settings workloads stay unchanged.

Matching dev.39 runtime/SDK preparation, independent author creation/build and
the dev.37 author upgrade pass. An independent source copy completes ten build
and verification steps and reproduces all 6,305 non-cache application inputs.
All 235 runtime and 106 SDK package archives match that source; only the original
workspace-manifest resolution and development-metadata removal are normalized.
The three unshipped compiler caches are absent, and all foundation declaration
maps remain present. `delivery-preparation.json`, `source-comparison-review.json`
and `package-comparison.json` under the same evidence directory record those
checks. Both configured-update and manual-download packaging variants pass all
eight package/content/stage/verification steps. `packaging-review.json` verifies
that all 7,053 frozen source and build files remain unchanged. This is local
packaging and focused acceptance; sustained installed/package workloads and
public distribution remain open. A sequential run of the complete configured-update
and manual-download successor qualifiers started with retained
dev.20 application/SDK and dev.4 remote Host predecessors, required Wayland/X11,
PowerShell and actual multiwindow AppImage replacement. Their execution record
is `complete-delivery-execution.json`; it now records the interruption below.
No completed release or default promotion
is claimed. Supplemental source/portable/AppImage
[view guidance verification](173-update-check-readiness.md#successor-view-guidance-verification)
also passes with reviewed screenshots and unchanged application inputs.

The configured qualifier completes all 47 source cases. All 94 source screenshots
are reviewed across six records, including supplemental sidebar, deletion,
multiwindow and terminal-output evidence. The source checkpoint is
`.artifacts/terminal-pane-space/configured-source-evidence-review.json`.
The managed-profile stage also completes all 38 cases in 41.1 minutes. All 77
screenshots are reviewed across nine records, covering source review/discovery,
plugin status in both themes, PowerShell, actual versioned profile upgrades,
remote recovery, terminal layout/output and native multiwindow transactions.
The minimum measured status-text contrast is 4.983:1. All 96 referenced image
and supporting-evidence hashes match; the published Skill's PNG is identified
as a package asset and excluded from screenshot counts. Nine external window
evidence directories contain no additional screenshots outside dependencies
and browser trees. The completion record is
`.artifacts/terminal-pane-space/configured-managed-evidence-review.json`.

Native-window cases assert the independently installed desktop entry. The
original package-manager case uses the frozen source desktop with an installed
managed Host/profile; its screenshots do not establish independent desktop-entry
execution. The updater-environment case simulates inherited restart markers;
actual automatic AppImage replacement remains a separate required stage.
The portable stage passed 21 of 45 cases before its supervisor exited with
SIGTERM. AppImage, automatic replacements, the manual-download qualifier and
installed/package sustained workloads did not run in that attempt; the prepared
default stays dev.20.

The first two portable visual reviews cover nineteen screenshots from completed
sidebar, preset authoring, crash-draft, nested-history, Client-contract, deletion
and event-search scenarios. Actual preset and history receipts identify the
relocated packaged application. The parent-recovery error pixels match source
and installed output, retaining 6.191:1 contrast. These are partial portable
results, not a completed release.

Six portable review records now cover all 60 screenshots from the 21 completed
cases, including local installation, legacy data, failure recovery, original
plugin statuses, PowerShell, the actual dev.20 to dev.39 profile upgrade and
remote desktop crash recovery. The partial completion record is
`configured-portable-interrupted-evidence-review.json`; its status is incomplete
because the remaining portable cases did not finish.

Both the qualifier and its queued sustained helper returned exit 143, and their
verified process IDs no longer exist. The signal origin is unknown. The queue
started no workloads. `delivery-interruption-review.json` records the completed
stage proofs and retained live-record snapshots; the original execution records
now explicitly say interrupted. No failing test assertion is inferred from the
signal, and the partial run is not treated as a completed release.

The unchanged complete retry runs under transient user service
`rove-dev39-delivery-retry-01.service`, with no automatic restart or permanent
enablement. Its driver verifies the same frozen application, SDK and predecessor
inputs and retains both complete qualifiers, PowerShell, Wayland/X11 and actual
multiwindow replacement requirements. The original qualifier has no stage-resume
checkpoint, so this retry executes its full command into separate
`qualification-{configured,manual}-retry-01` directories. Progress and terminal
signals are recorded in `complete-delivery-retry-01-execution.json`.

`retry-01-source-remote-review.json` reviews twenty complete screenshots from
the retry's six completed remote-client, management, deletion and recovery
cases. Their original scenario sources and completed-case log lines support
the visible independent drafts, retained modules, fresh-shell notices, failed
configuration feedback and transaction completion. The deletion confirmation
defaults to Cancel and distinguishes dependent children from retained branches.
The additional `retry-01-source-status-review.json` covers all twenty-two status
screenshots through six unscaled panel/card sheets and two complete images.
Recomputed status-text contrast is at least 4.983:1; failed activation remains
failed after reconnection. `retry-01-source-discovery-history-review.json` reviews
nine complete preset, Host/Event discovery, child-history and crash-draft images.
`retry-01-source-plugin-repair-review.json` reviews nine further remote-package
installation, rejected replacement and startup-repair images. Their source
assertions, launch receipts where recorded, image hashes and supporting records
are checked. `retry-01-source-sidebar-review.json` adds seven complete sidebar
images, including the intentional return to the default width after a malformed
preference. `retry-01-source-terminal-workspace-review.json` adds thirty complete
terminal, SSH, deletion, search, package and native-window images. It independently
recomputes all forty-five terminal contrast samples and preserves the mixed-layout
screenshot written outside the qualifier's evidence directory before another run
can overwrite it. The smallest measured stacked output area is 59.328125 pixels.

The retry's source stage passes all forty-seven cases in 31.7 minutes.
`retry-01-configured-source-evidence-review.json` reconciles one hundred distinct
source screenshot files against seven scoped reviews, with matching image and
scenario hashes and no unreviewed source screenshot paths. Twenty-two status
images use exact unscaled panel/card review sheets, with two complete originals
also inspected; the other images have complete-image review. This completes the
configured retry's source stage only. The completed managed-profile stage is
recorded below; neither complete release variant is claimed. The original interrupted attempt's 231
reviewed screenshots remain separate evidence.
`retry-01-managed-workspace-review.json` reviews twenty-two complete images from
the retry's first fifteen managed-profile cases. Eight receipt sets identify the
actual independent desktop for authoring, service/event discovery and history
navigation. Sidebar, initial draft-crash and controlled-update captures retain
their narrower source-desktop/installed-Host provenance. The resulting
[installed-entry acceptance correction](177-installed-desktop-entry.md) is
prepared separately and does not alter the frozen run or strengthen its earlier
claims.
`retry-01-managed-status-review.json` covers twenty-two status images through
six pixel-verified unscaled sheets and two complete originals. All twenty-two
contrast ratios were independently recomputed; the minimum is 4.983. Two actual
launch receipts identify the installed dev.39 desktop. Failure remains visible
after reconnection. `retry-01-managed-powershell-upgrade-review.json` adds fourteen
complete PowerShell, package-management and dev.20-to-dev.39 upgrade images.
The package transaction retains its source-desktop/installed-Host scope;
PowerShell and upgrade provenance are recorded individually. The upgrade case
creates its second window after the version transition and verifies subsequent
restoration, not two-window replacement across that transition. Package images
are preserved separately before later stages can reuse their output paths.
These records cover fifty-eight distinct managed-stage screenshots together
with the preceding workspace review; they do not complete the managed stage.
`retry-01-managed-terminal-recovery-review.json` adds fourteen complete images
for remote-client crash recovery, message search, terminal contrast, focus and
small panes, published plugins, directory recovery and short output workloads.
All forty-five terminal color ratios were independently recomputed, including
the deliberately uncorrected comparison. The smallest measured stacked output
surface is 73.65625 pixels. The directory and throughput results retain their
source-desktop/installed-Host scope; actual installed launch checks or receipts
for the other cases are recorded individually. The four published-package
receipts retain three exact external packages and twenty matching core-provider
files with only the expected metadata/documentation differences. The reviewed
total is now seventy-two distinct managed-stage screenshots; the bundled Skill
image is a package asset and is not counted as a screenshot.
The managed-profile stage subsequently passes all thirty-eight cases in 41.3
minutes. `retry-01-managed-windows-review.json` adds five complete images from
package/core recovery, independent native projects and the Client-survivor case.
The last image follows intentional Stop and correctly shows an unavailable view.
`retry-01-configured-managed-evidence-review.json` reconciles all seventy-seven
distinct screenshot paths across five scoped reviews, including the three
preserved package images counted once and excluding the packaged Skill asset.
All supporting image, measurement and frozen-driver hashes match. The passed
stage includes both X11 and Wayland restoration. Per-case desktop provenance
and the separate pending seven-case correction remain explicit. Portable
qualification is running; later stages and sustained workloads remain open.
`retry-01-portable-sidebar-authoring-review.json` reviews eleven complete images
from the first seven portable cases. Three authoring launch receipts identify
the relocated dev.39 packaged application. The sidebar's default-width image
follows an intentionally invalid preference, and the draft-crash image retains
its completed-case scope.
`retry-01-portable-discovery-recovery-review.json` adds fourteen complete images
from the next nine cases: child/event search, Client/Host/Event discovery,
conversation deletion, relocated package installation, legacy-data recovery
and controlled-update recovery. Actual launch receipts and packaged-path
assertions are distinguished. Three package/data images and supporting records
are preserved before later AppImage path reuse. These two records cover
twenty-five distinct portable screenshots.
`retry-01-portable-status-review.json` adds twenty-two status images through
six pixel-verified unscaled sheets and two complete originals. All twenty-two
contrast ratios were independently recomputed; the minimum is 4.983. Two actual
launch receipts identify the relocated packaged dev.39 application, and failed
activation remains failed after reconnection.
`retry-01-portable-powershell-upgrade-review.json` adds eleven complete images
from actual Linux PowerShell and the dev.20-to-dev.39 portable transition. The
failed PowerShell command exposes a boolean failure, without a numeric exit code.
Source assertions distinguish the supplied portable executable from a separately
installed desktop entry. The second upgrade window is created after the version
transition; actual two-window AppImage replacement remains separately required.
All upgrade evidence was preserved before later path reuse.
`retry-01-portable-remote-clients-review.json` adds fourteen complete images from
client crash recovery, competing SSH management, reviewed deletion and admitted
transaction closure. Independent drafts/modules and local shells are retained;
remote Host restarts explicitly produce new shells. Manager replacement,
workspace closure and application quit preserve admitted transactions until
completion. Packaged/bundled-Host assertions are distinguished from separately
recorded application-path receipts. These five records reconcile seventy-two
distinct screenshots from the first twenty-four completed portable cases, with
matching image and supporting hashes.
`retry-01-portable-remote-management-review.json` adds eleven complete images
from the next two passed cases. Remote package replacement rejects a broken
candidate while preserving the prior package; startup repair remains reachable
through SSH without a running HTTP Host. Removal restores the saved note and
draft, with new remote shells and an unchanged unrelated local shell. The core
editor retains drafts, rejects stale saved configuration, applies exact escaped
source and repairs deliberately invalid startup configuration. Original Settings
shows the applied output cap. These six records cover eighty-three distinct
screenshots through the first twenty-six completed portable cases. Packaged and
bundled-Host assertions remain distinct from application-path receipts.
`retry-01-portable-search-ssh-terminal-review.json` adds ten complete images from
the next five cases: persisted search/cancellation, SSH preparation/cancellation,
terminal contrast and directory recovery. Three search launch receipts identify
the portable application; the separate SSH receipt identifies its relocated
bundled Host. All forty-five rendered contrast measurements recompute correctly.
The isolated SSH fixture retains the original weaker process-tree containment
warning, so it does not qualify escaping-descendant cleanup.
`retry-01-portable-layout-output-review.json` adds six complete images from four
layout/output cases and two actual portable launch receipts. The smallest output
surface is 59.328125 CSS pixels; maximize, reload and restoration preserve shell
owners and keyboard focus. The 14,942,208-byte burst reaches visible completion
in 873 ms; the two-producer case retains the draft and shell environments through
reload and independent interruption. These are individual-run observations,
not sustained performance guarantees. The eight scoped records cover ninety-nine
distinct screenshots through the first thirty-five passed portable cases.
`retry-01-portable-published-plugins-review.json` adds the next completed case and
one complete screenshot. The installed-file receipt verifies the four pinned
published packages, retaining the original core override distinction. Typed
Remote calls, guarded editing, Skill loading, live jobs, reload and removal pass.
The nine scoped reviews now cover one hundred distinct images through case
thirty-six; this does not expand the four-package compatibility claim.
`retry-01-portable-windows-review.json` adds the final nine cases and five
complete screenshots. Shared package/core transactions, X11/Wayland restoration,
missing-project recovery, legacy import, independent window ownership and
renderer crash recovery pass. The inherited-updater case simulates environment
and marker recovery; actual binary replacement remains a separate release stage.
The Client-survivor screenshot follows intentional Stop, so its unavailable
view and zero-running count are expected.
The portable stage passes all 45 cases in 55.1 minutes.
`retry-01-configured-portable-evidence-review.json` reconciles all ten scoped
reviews, 105 distinct screenshot paths and their supporting-file hashes. The
106-file PNG inventory excludes exactly one packaged Skill image asset. All
21 preserved files match their original preservation record; these copies keep
portable evidence independent of later AppImage path reuse. AppImage
qualification passes all 43 cases in 52.8 minutes. Its first eight completed cases and twelve complete
screenshots are reviewed in `retry-01-appimage-sidebar-authoring-review.json`,
including actual extracted application receipts, sidebar retention, all three
authoring presets and local draft recovery after process termination.
`retry-01-appimage-discovery-recovery-review.json` adds seven completed cases
and eleven complete screenshots covering cold child navigation, Client/Host/Event
discovery, deletion cleanup recovery, complete-event search and controlled update
failures. Nine retained launch receipts identify the extracted application; the
controlled update fixture does not establish successful binary replacement.
`retry-01-appimage-status-review.json` adds the next case and twenty-two status
screenshots, reviewed through six unscaled pixel-verified sheets and two complete
originals. All twenty-two measured ratios independently recompute, with minimum
4.983083352162095:1. Failure stays visible after page reconnection, and theme
overrides and terminal ownership retain their original lifecycle.
`retry-01-appimage-powershell-review.json` adds two cases and five complete
screenshots for Linux PowerShell 7.5.4. Boolean failure carries no invented numeric
exit code; restart restores the saved directory without command replay, and a
removed directory falls back to the workspace with an explicit explanation.
These four records cover fifty distinct screenshots through the first eighteen
completed AppImage cases. Later cases and their images remain under qualification.
`retry-01-appimage-remote-clients-review.json` adds four completed remote cases
and fourteen complete screenshots. Actual desktop crash recovery, competing
package changes, stale configuration refusal, rejected replacement, shared
conversation deletion and committed-cleanup recovery preserve the asserted
independent work. Manager replacement, workspace closure and application quit
retain admitted transactions until their original lifecycle completes. The
five records now cover sixty-four distinct screenshots through case twenty-two.
These cases assert packaged execution and bundled-Host provenance without
separate per-case application-path receipts; other remote platforms and wider
concurrency remain unqualified.
`retry-01-appimage-remote-management-review.json` adds two completed cases and
eleven complete screenshots. The wrapper copies the actual AppImage to an
independent path before launch. Failed replacement retains the old package;
startup repair remains available over SSH without a working HTTP Host. Core
configuration retains drafts, refuses stale source, applies exact escaped bytes
and repairs invalid startup through the original installer. Saved notes and
drafts survive, affected remote shells restart and unrelated local shells remain
unchanged. The six scoped reviews cover seventy-five distinct screenshots
through case twenty-four. These cases retain packaged/bundled-Host assertions
without separate application-path receipts.
`retry-01-appimage-search-ssh-terminal-review.json` adds five completed cases
and ten complete screenshots. Search cancellation and index recovery, SSH
preparation and installation cancellation, terminal contrast and directory
restoration pass. Three search launch receipts identify the extracted AppImage;
the SSH receipt identifies its matching bundled Host. All forty-five rendered
color ratios independently recompute. The directory warning's actual error
color has 6.47:1 contrast on white; its visual review does not establish a defect.
The seven records cover eighty-five distinct screenshots through case
twenty-nine. The isolated SSH fixture's original weaker process-tree containment
warning remains explicit, without a claim about escaping-descendant cleanup.
`retry-01-appimage-layout-output-review.json` adds four completed cases and six
complete screenshots. Two actual launch receipts identify the extracted
AppImage. Focus retention, 59.328125-pixel minimum stacked output, complete
default actions, keyboard maximize/restore and original shell ownership pass.
The 14,942,208-byte burst reaches visible completion at 877 ms. Two producers
retain the draft and shell environments through reload and independent
interruption. These single-run observations do not qualify sustained memory.
The eight scoped records cover ninety-one distinct screenshots through case
thirty-three; remaining cases and complete release work stay open.
`retry-01-appimage-published-plugins-review.json` adds the published-package
case and one complete screenshot. The actual installation receipt retains the
original core override distinction; typed calls, guarded editing, packaged
Skills, live jobs, reload and removal pass. Independent review verifies all
four archive integrities and fifty-one retained extracted files. These results
remain limited to the four pinned packages. Nine scoped records now cover
ninety-two distinct screenshots through case thirty-four.
`retry-01-appimage-windows-review.json` adds the final nine cases and five
complete screenshots. Shared package/core transactions, X11/Wayland restoration,
missing-project recovery, legacy import, independent project ownership and
renderer-crash recovery pass. The inherited-updater case simulates startup
environment and marker handling; actual executable replacement is separate.
`retry-01-configured-appimage-evidence-review.json` reconciles all ten scoped
reviews, 43 completed cases, 97 distinct screenshots and 93 supporting-file
hashes. Its 99-file PNG inventory excludes one packaged Skill asset and one
prior portable screenshot, whose bytes match its preserved copy.
`retry-01-appimage-automatic-upgrade-review.json` adds both completed default/custom
profile cases, 5.2 minutes of actual dev.20-to-dev.39 replacement/relaunch, ten
complete screenshots and twenty-five supporting-file hashes. Exact saved model
configuration, source, layouts, drafts, attachments and plugin archive bytes survive;
new shells and reset counters are usable. Original full-download fallback passes
after the fixture refuses multipart ranges. Later sidebar, PTC, deletion and
normal-reopen checks pass. The second window in these cases is created after
automatic replacement. Retained DNS and guarded-close diagnostics are recorded
without a clean-log claim.
`retry-01-appimage-multiwindow-upgrade-review.json` adds the two completed
default/custom-profile cases in 5.8 minutes, ten complete screenshots and
twenty-four supporting-file hashes. Here the second project exists before
replacement; assertions verify its Session, draft, exact module source, layout,
note view and fresh shell in the correct directory after automatic relaunch and
later shared restarts. There is no separate second-window screenshot. Actual
version/path/hash identify the qualified dev.20 predecessor despite the fixture
generic development-candidate label.
`retry-01-configured-evidence-review.json` reconciles all nine completed
configured stages: 177 desktop cases in 196.43 minutes, 399 distinct screenshots,
38 scoped/aggregate review records and 699 checked file hashes. It also reviews
235 package contents, the actual dev.4 remote Host upgrade/rejection/rollback/repair
and independent dev.20-to-dev.39 SDK creation/upgrade. The configured feed is the
reserved example.invalid origin redirected to local HTTPS by the update fixture;
public hosting and signing are not established. The same service has started the
manual variant, whose contents, remote Host, SDK and all 47 source desktop cases
pass. Managed-profile qualification is running. Original interrupted evidence
remains separate.
The first sixteen completed manual-source cases now have scoped review in
`retry-01-manual-source-authoring-review.json`,
`retry-01-manual-source-conversation-discovery-review.json` and
`retry-01-manual-source-status-review.json`. They cover 44 distinct screenshots:
sidebar and draft retention, three authoring presets, child navigation, Client
contracts, deletion recovery, complete-event search, controlled update behavior,
Host/Event discovery and plugin status presentation. Exact Host/Event results
match the configured variant. All 22 status contrast measurements independently
recompute above 4.5:1, with a minimum of 4.98:1. Source launch identities,
scripted-model scope and the distinction between controlled updater behavior
and actual binary replacement remain explicit. These partial reviews do not
complete the manual qualifier or qualify real-model authoring.
`retry-01-manual-source-powershell-review.json` adds cases 17 and 18 with five
complete screenshots, actual Linux PowerShell 7.5.4 observations and retained
scripted requests. Original assertions verify persistent shell state, process
cleanup, truthful boolean command status, attributed directory restoration,
fresh-shell restart without replay and usable missing-directory recovery.
`retry-01-manual-source-remote-clients-review.json` reviews cases 19 through 23
and thirteen complete screenshots: concurrent Agent-created Client plugins,
peer-independent desktop crash recovery, competing SSH package/configuration
transactions, rejected-candidate recovery and shared conversation deletion.
`retry-01-manual-source-remote-configuration-review.json` adds cases 24 and 25
and eight complete images, including original full-height managers. Configuration
draft retention, exact large-source transport, startup repair and completion of
admitted transactions before workspace closure or application quit pass their
unchanged assertions. These six scoped reports cover the first twenty-five
completed source cases and 70 distinct screenshots. Cases without persisted
application launch receipts retain their original source-fixture evidence scope;
none is recast as independent installed-desktop or arbitrary remote-platform
qualification. The complete manual qualifier is still running.
`retry-01-manual-source-plugin-repair-review.json` adds cases 26 and 27 and
nine complete screenshots. Actual SSH package installation, rejected replacement,
later installed-plugin startup failure, removal-based repair and first-connection
repair-window ownership retain their original assertions. Saved notes and drafts
survive, while remote Host restarts correctly create fresh shells. The seven
source review reports now cover 27 completed cases and 79 distinct screenshots.
`retry-01-manual-preflight-evidence-review.json` separately reviews the completed
contents, remote Host upgrade and independent SDK stages. The manual archive has
235 packages, 5,581 non-manifest files, 258 seed files, 836 portable entries and
717 remote Host entries. Actual dev.4 rejection/rollback/repair to dev.39 and
dev.20-to-dev.39 author-workspace consumption pass. Five unchanged scenario and
qualification sources match the reviewed configured run. The manual manifest
has five assets and no update feed; public delivery and dev.40 SDK discovery
remain unqualified. These records do not complete the running manual qualifier.
`retry-01-manual-source-terminal-workspace-review.json` completes source cases
28 through 47 with 21 original screenshots. Search, actual SSH preparation and
cancellation, terminal contrast and directory recovery, bounded output load,
four pinned upstream packages, pane layout and native-window restoration retain
their original assertions. All 45 terminal color samples independently
recompute; default correction meets 4.5:1 and the higher preference meets 7:1.
The deliberately uncorrected original-color sample remains below those
thresholds. The smallest measured terminal output is 59.328125 pixels high,
with complete controls and retained shells through maximize/restore. Five
persisted search/layout launch receipts identify the frozen source dev.39
application. The manual mixed-layout screenshot is preserved separately before
any subsequent qualifier can overwrite its original fixed path. The native
Client-survivor screenshot follows intentional Stop; earlier assertions verify
live interaction and discovery after the peer renderer crash and closure.
`retry-01-manual-source-evidence-review.json` reconciles all 47 passing source
cases in 32.4 minutes, eight scoped reviews, 100 distinct screenshots and 188
file hashes, with no duplicate or unreviewed source image paths. Source
acceptance does not establish independent installed-desktop execution for
other carriers, escaped SSH descendant containment, real-model authoring or
actual AppImage replacement. Managed-profile acceptance is now running; the
remaining manual stages and original sustained workloads are still required.
The manual managed-profile stage now has scoped review for its first fifteen
passing cases in `retry-01-manual-managed-authoring-review.json` and
`retry-01-manual-managed-conversation-discovery-review.json`. All 22 complete
original screenshots were inspected. Actual installed-entry receipts identify
the three authoring presets, Client/Host/Event discovery, child navigation and
complete-event search. Exact discovery outputs match the configured variant;
three complete authoring references differ only in explicitly checked temporary
installation paths, and real file reads retain independent per-run proof. The
saved Host/Client source remains pending review rather than silently installed.
Original sidebar, initial draft-crash and controlled-updater execution retain
their narrower carrier scope. The seven-case installed-entry correction remains
pending and does not retroactively change these results.
`retry-01-manual-managed-package-review.json` adds case 16 and three preserved
screenshots: actual npm install/update, rejection of the broken next version,
retained usable prior package and removal. This transaction intentionally uses
the source desktop with the installed managed Host. The scrolled failure image
partly clips its heading; executed assertions separately verify the error banner.
`retry-01-manual-managed-status-review.json` adds case 17 and 22 screenshots,
with independently recomputed contrast ratios of at least 4.983:1. Actual
installed-entry receipts identify both launches; activation failure remains
visible after reconnect, and theme override/disposal retains the expected status.
`retry-01-manual-managed-powershell-review.json` adds cases 18 and 19 and five
screenshots. Actual Linux PowerShell 7.5.4 preserves Agent shell state, enforces
the original mode fence and cleans up; the visible terminal records failure as
`succeeded: false`, restores the quoted Unicode path without command replay and
explains workspace fallback after that directory is removed. The Agent scenario
asserts the installed entry; its configured `application` field is not a launch
receipt, and its visible pane is Bash.
`retry-01-manual-managed-upgrade-review.json` adds case 20 and six screenshots.
The actual dev.20 predecessor remains usable after deliberate candidate rejection;
author repair permits the dev.39 managed upgrade while preserving exact archives,
saved source, model/preset selection, history, attachments, drafts and layout.
Subsequent package removal, sidebar restoration, PTC use and predecessor-conversation
deletion pass. The second project window is created after the version transition,
then survives deletion and cold restart with its own saved work; this does not
establish two pre-existing windows surviving that transition. Retained stderr
includes the deliberate rejection and guarded close/session operations.
`retry-01-manual-managed-terminal-recovery-review.json` adds cases 21 through 26
and eleven complete screenshots. A crashed remote Client reopens its own saved
project/draft/output, replaces its abandoned shell and leaves the other Client's
shell and shared counter usable. Search receipts identify the two installed
behavior launches after source bootstrap. All 45 terminal contrasts independently
recompute, preserving the intentionally uncorrected original-color preference.
Both layout receipts identify the installed desktop; three stacked panes retain
at least 59.328125 pixels of output and their shells across maximize/reload/restore.
Directory restoration retains its narrower source-desktop/installed-Host scope.
`retry-01-manual-managed-output-plugins-review.json` adds cases 27 through 29
and three screenshots. The 14,942,208-byte burst becomes visible in 876 ms; two
streams retain their shell state and draft through reload and independent
interruption, with zero model requests. These short workloads use the source
desktop with an installed Host and do not establish sustained memory stability.
The four original published archives pass independent SHA-512 checks, and their
installed-file receipt matches the configured run: twenty matching core-reference
files with four expected metadata/documentation differences, plus exact external
jobs/editor/Skill files. Typed calls, guarded edits, Skill loading and the live
jobs Client pass in the independent installed application. The packaged Skill
image remains an asset, excluded from screenshot counts.
`retry-01-manual-managed-windows-review.json` completes cases 30 through 38 and
five screenshots. Real package/core transactions preserve both projects through
incompatible candidates, terminal-only cold restart and restoration of the full
composition. Actual X11/Wayland window restoration, missing-project/conversation
recovery, cancellation/busy/conflicting legacy import and inherited updater
environment restoration pass. The latter simulates the restart environment,
not actual binary replacement. Independent windows retain their own same-name
module source and drafts. Shared deletion restores both selections; the final
concurrent-Agent case retains the original Host run and Client interaction
through the peer renderer crash and window closure. Its final screenshot follows
intentional Stop, so the unavailable view and zero-running count are expected.
`retry-01-manual-managed-evidence-review.json` reconciles all 38 passing cases
in 41.2 minutes, nine scoped records, 77 distinct screenshots and 166 file hashes.
The exact final case log, passing runner state, all image/supporting hashes and
the screenshot inventory agree. The packaged Skill asset is excluded and the
three fixed-path package screenshots retain their separately preserved copies.
Per-case desktop provenance remains explicit; the seven-case installed-entry
correction remains separate and unexecuted. The unchanged supervisor is now
running portable acceptance. Complete manual delivery remains open.
`retry-01-manual-portable-sidebar-authoring-review.json` reviews its first seven
completed cases and eleven complete original screenshots. Sidebar resizing,
hiding, narrow controls, retained text/attachments/capture and two-window
presentation pass. The restored sidebar image follows deliberately corrupted
preferences and shows the 360-pixel default; separate assertions verify the
selected 550.203125-pixel width across reload and restart. Questions and original
Client approval yield counter two. Workspace/Creator/PTC each record the actual
relocated dev.39 app.asar; nine discovery/source fields match the configured
variant exactly. Their restored views show independent file proofs and counter
three after frame/integration withdrawal. The black overlay controls are test
fixtures. Local drafts survive process termination, and already submitted text
stays retired after another crash. This is scripted-model packaged integration;
later portable/AppImage cases and real-model quality are not inferred complete.
`retry-01-manual-portable-conversation-client-review.json` adds cases eight
through eleven and eight complete original screenshots. Child navigation,
read-only original modes, parent/child drafts and six unchanged model requests
survive reload/restart; the restarted shell has a fresh identity. Client
discovery's six exact results and three catalog results match the configured
variant. Six actual portable launch receipts are checked across child search,
Client discovery and complete-event search. Native deletion defaults to Cancel,
retains the independent branch and unrelated bytes, and successfully retries
the intentional committed-cleanup failure. The conversation-actions screenshot
follows cancellation; the confirmation is captured programmatically. Complete
event search pages all thirty-five results and verifies failure retention,
cancellation and unchanged terminal/model state. Both scoped reviews reconcile
the first eleven cases and nineteen distinct screenshots; all image, supporting,
source and configured-comparison hashes are independently rechecked.
`retry-01-manual-portable-package-discovery-review.json` adds cases twelve
through sixteen and six complete original screenshots. Local archive installation
takes 31,080 ms; the original relocated-app assertions verify bundled-runtime
use, retained history/draft/output, working counter and removal. Legacy migration
retains original data, follows canonical project selection and recovers from
reviewed conflicts. Event discovery's three results and Host discovery's eleven
results exactly match the configured variant, as do the recorded workspace
Slot, Tool schema and module guide. Both actual launch receipts identify the
relocated dev.39 app.asar. The event observer withdraws on stop; the file reader
refreshes without another model request and saving yields a pending review draft.
Manual-update guidance preserves the live terminal and draft with zero model
requests; its native message is programmatically captured, not shown in the
screenshot. The seven package/data files retain separate immutable copies under
`portable-additional/`, with `package-data-preservation.json` recording their
hashes before AppImage reuse. The three scoped records now cover sixteen cases
and twenty-five distinct screenshots; complete portable delivery remains open.
`retry-01-manual-portable-status-review.json` adds case 17 and 22 status
screenshots, viewed through six unscaled pixel-verified sheets and two complete
originals. All 22 contrast ratios independently recompute above 4.5:1, with a
minimum of 4.983083352162095. Failure survives reconnection and healthy stop
returns to Ready; the original theme-disposal and terminal-retention assertions
pass. Both launch receipts identify the relocated portable dev.39 app.asar.
`retry-01-manual-portable-powershell-review.json` adds cases 18–19 and five
complete screenshots. Actual Linux PowerShell 7.5.4 retains Agent shell state
across turns/reload, enforces the mode fence and cleans up on exit. Visible
PowerShell reports boolean failure without inventing an exit code, handles
multiline paste, and restores directory/output in a fresh shell without replay.
The monitor is deliberately stopped before restart; its unavailable view is
expected. The missing-directory fallback remains usable.
`retry-01-manual-portable-upgrade-review.json` adds case 20 and six complete
screenshots. Actual dev.20-to-dev.39 portable upgrade rejects the broken
candidate, retains original profile/archive/source bytes and succeeds after
explicit fixture repair. Saved modules, model/preset settings, drafts and exact
attachment bytes remain usable. Sidebar width restores to 442 pixels, PTC
creates and cleans up a real capability, and predecessor deletion remains
committed. The second window is created after the version transition; later
launches named installed still use the supplied portable executable. Fourteen
upgrade files join the earlier seven preserved package/data files under
`portable-additional/`; `preservation.json` reconciles all 21 while retaining
the immutable group records. Original diagnostics remain retained.
`retry-01-manual-portable-first-20-review.json` reconciles the first twenty
passing cases, six scoped records, 58 distinct screenshots and 132 file hashes.
It is a partial aggregate, not a completed portable-stage report.
`retry-01-manual-portable-remote-crash-review.json` adds case 21 and two complete
screenshots. Reconnecting the killed Client retires its orphaned terminal and
restores its own output/directory in a fresh shell. The other Client retains its
live process, environment and independent draft; the shared counter reaches
two with zero model requests. Both desktops use the supplied portable executable;
the companion Host is the installed-runtime fixture, not SSH management.
The seven scoped records now cover twenty-one cases and sixty screenshots.
`retry-01-manual-portable-remote-shared-review.json` adds cases 22–24 and twelve
complete screenshots. Two independent SSH managers refuse competing operations
and stale revisions without losing editor drafts. Failed replacement retains
the original package on both desktops; shared deletion removes the reviewed
family while preserving the independent branch, each unrelated draft and the
saved note. Remote shell processes restart as disclosed; unrelated local shells
remain unchanged and pending transaction/lock files clear.
Remote deletion defaults to Cancel and rechecks canonical history. A stale
review and a busy Agent each refuse deletion; committed cleanup failure has
distinct recovery guidance and completes after repairing the exact linked target
and reconnecting. Independent file bytes and saved module content remain.
The closure scenario holds an actual candidate in its original plugin apply.
Both full-page manager captures show retained progress while workspace closure
waits; elapsed time advances from five to six seconds. Releasing the candidate
finishes the transaction and closes the workspace and manager. Application quit
also drains its admitted candidate, exits with code zero and reopens with the
committed configuration and saved note. It does not simulate a transaction crash.
The shared fixture asserts the actual packaged application and bundled remote
Host descriptor, with source fallback rejected; no separate app-path receipts
are emitted. Actual local OpenSSH servers establish the transport scope. Two
manager captures in the multi-client case are viewport images; assertions
establish the installed-version/control state beyond their visible area.
Eight scoped records now cover twenty-four cases and seventy-two screenshots.
`retry-01-manual-portable-remote-management-review.json` adds cases 25–26 and
eleven complete original screenshots. Actual local archives install 1.0.0,
reject broken 2.0.0, accept repaired 2.0.0 and recover deliberate startup failure
through the original SSH installer. A rejected 3.0.0 retains 2.0.0; removing
the broken installed plugin restores the Host. The native manager remains usable
without a working HTTP Host. The final note and draft remain, pending state
clears, remote shells restart and the unrelated local shell is unchanged.
Core configuration retains malformed drafts through manager replacement and
reconnect, refuses stale revisions and invalid output caps, and verifies the
96 KiB escaped source byte-for-byte. Startup repair requires explicit stale
editor reload and uses the original SSH installer. Package-manager captures
are viewport images; core rejection/repair captures are full-page. Diagnostics
remain retained, and the original bundled-Host assertions define launch scope.
`retry-01-manual-portable-search-ssh-terminal-review.json` adds cases 27–31 and
ten complete screenshots. Three actual portable search receipts are checked;
ordinary Remote search verifies corrupt-index refusal/recovery, literal result
text, cancellation and retry without starting an Agent. Real SSH installation,
disconnect/reconnect, saved-project reopening and cancellation of native waiting
retain local work. The admitted remote installation completes before retry
reuses its Host. The original weaker process-tree warning remains explicit.
All 45 terminal color ratios independently recompute: the default light minimum
is 4.560872057429283 and selected minimum 7 is satisfied in both themes, after
reload, in another pane and after restart. Original-color mode deliberately
selects minimum 1. Directory recovery, independent output/directory preferences,
storage retry, removed-tab pruning and malformed-record backup also pass.
`retry-01-manual-portable-layout-output-review.json` adds cases 32–35 and six
complete screenshots. Two actual layout receipts identify the portable app.asar
and executable. At 1100 by 760, three stacked panes retain at least 59.328125
CSS pixels of output and complete default controls. Keyboard maximize/restore,
inert covered panes and reload retain all four shell owner values. The unchanged
14,942,208-byte bulk producer completes after 856 ms and is visibly complete
after 877 ms. Two output streams retain their processes and unsent draft through
161 ms of measured UI interaction and 899 ms reload; independent interruptions
take 73/75 ms. These are single-run observations, not sustained-memory evidence.
`retry-01-manual-portable-published-plugins-review.json` adds case 36 and its
complete screenshot. Original typed calls, guarded editing, packaged Skill and
jobs Client activation/reload/cancellation/removal pass. The installed receipt
matches the configured baseline: twenty reference-provider runtime/license files
match under the core override, with only four publication/documentation
differences; external jobs/editor/Skill files match exactly. All four retained
archive SHA-512 integrities and all 51 extracted published files are independently
checked. The Skill PNG is package content, not an application screenshot.
Twelve scoped records now cover thirty-six cases and 100 distinct screenshots.
`retry-01-manual-portable-windows-review.json` adds the final nine cases and five
complete original screenshots. Package/core transactions retain both projects,
sessions, drafts and notes, refuse a busy peer and stale editor, reject a broken
replacement and recover after terminal-only restart. Recorded install, replace,
rejection and removal times are 45,626/22,476/30,596/22,846 ms; original installer
warnings remain retained. Native X11 and Wayland restoration pass, with X11
coordinates and Wayland sizes checked. Missing-project/conversation recovery,
default-Cancel legacy import, busy refusal and conflict recovery retain other
windows and original bytes. Inherited updater-environment restoration is a
simulation, not executable replacement. Independent module/draft/shell ownership,
shared deletion and concurrent Agent/Client recovery after renderer SIGKILL and
closure also pass. The peer counter reaches three with the same active run;
its final screenshot follows intentional Stop and correctly shows unavailable
view guidance and zero running plugins.
The completed portable reporter records all 45 cases passing in 52.7 minutes.
`retry-01-manual-portable-evidence-review.json` reconciles all thirteen scoped
reviews, 105 distinct screenshots and 291 exact hashes, including supporting
records, unchanged scenarios and preserved shared files. No screenshot is
omitted or reviewed twice. The original aggregation helper passes its complete
case, runner-result and inventory checks. This closes the manual portable stage,
not the complete manual release or product objective.
The same service has begun actual manual AppImage acceptance. Its prepared
`review-manual-appimage-retry-01.py` helper passes syntax compilation and checks
the configured case/image inventory, but has not been executed. It requires
43 completed cases, ten actual scoped reviews and 97 distinct screenshots,
with the preserved portable-only counter excluded and checked against its
immutable preservation record. Preparation is recorded in
`manual-appimage-review-preparation.json`; no competing GUI suite or build runs.
The first four manual AppImage scoped reviews now cover cases 1–18 and fifty
distinct screenshots. `retry-01-manual-appimage-sidebar-authoring-review.json`
records twelve complete images, actual extracted-app startup, sidebar controls,
draft crash recovery and all three authoring presets. Their nine discovery/source
fields match the configured variant, and frame restoration retains the original
active run and shell. Scripted model choices remain distinct from actual-model
authoring quality.
`retry-01-manual-appimage-discovery-recovery-review.json` adds cases 9–15 and
eleven complete images. Eight receipts identify the extracted manual AppImage.
Client/Event/Host results match the configured variant; three Skill reference
contents differ only in the first isolated-profile path line. Deletion preserves
the independent branch and external bytes through committed-cleanup recovery.
Event searches cancel their original reads and retain drafts. The file view
refreshes without a model request and saves exact source as a pending review.
The manual-update scenario intercepts the native dialog and checks its retained
options; its screenshot shows the unchanged draft and usable terminal. This case
does not exercise binary replacement.
`retry-01-manual-appimage-status-review.json` records all twenty-two measured
Light/Dark surfaces through six unscaled, pixel-verified sheets and two complete
application images. Independent contrast calculation matches every measurement,
with a minimum of 4.983083352162095. Failed activation remains failed after
page reconnection; theme overrides and owned cleanup pass the original assertions.
`retry-01-manual-appimage-powershell-review.json` adds cases 17–18 and five
complete images. Actual PowerShell 7.5.4 retains process, directory and environment
across calls/reload, enforces the existing mode fence and cleans up on exit.
Visible failure has `succeeded:false` without an invented numeric exit code.
Special-character directories restore in fresh shells without command replay;
removed directories fall back to the workspace with explicit guidance. The
monitor is intentionally stopped before full restart and remains unavailable.
These cases assert packaged operation without separate app-path receipts.

`retry-01-manual-appimage-remote-clients-review.json` adds cases 19–22 and
fourteen original screenshots, including two complete management captures.
Crash recovery retires the crashed owner's orphan while preserving the peer's
live process, environment and draft. Two SSH desktops refuse competing/stale
transactions, retain the old package after a broken replacement and preserve
independent work through shared deletion. Changed-history review and busy-Agent
refusal precede mutation; committed cleanup recovers through the original SSH
carrier. Manager replacement, workspace closure and application quit retain and
drain admitted transactions, then reopen the committed configuration.
`retry-01-manual-appimage-remote-management-review.json` adds cases 23–24 and
eleven original screenshots, including complete configuration rejection and
repair pages. Broken replacements retain the installed version. The original
SSH installer remains usable when plugin/configuration startup prevents the
HTTP Host from running. Malformed drafts survive manager reload/reconnect;
stale-source refusal and explicit reload precede successful replacement. The
96 KiB escaped configuration is preserved exactly and the Settings consumer
shows its output cap of 73. Repair retains notes and exact drafts, creates fresh
remote shells and leaves independent local shells unchanged. Refused YAML
parsing does not replace the Host, but the management Client remount creates
a fresh terminal. These cases use relocated AppImages with packaged/bundled-Host
assertions, without separate actual app-path receipts. The six scoped reviews
now cover twenty-four cases and seventy-five distinct screenshots. Local SSH
does not qualify multi-machine networking; later AppImage scopes, complete
aggregation and the original sustained workloads remain required.

`retry-01-manual-appimage-search-ssh-terminal-review.json` adds cases 25–29 and
ten original screenshots. Three search receipts identify the extracted manual
AppImage. Original assertions cover corrupt-index refusal/recovery, literal
markup, failed-query retry and provider cancellation after query changes and
dialog closure. SSH preparation handles quoted/Unicode/literal directory text,
retains the Host and shell through plain reconnection and restores a saved
project after restart. Cancelling preparation while the admitted installer is
held leaves the local shell usable; after release, retry reuses its completed
Host. The bundled matching Host receipt is retained. Its diagnostic explicitly
reports weaker process-tree containment, without an escaped-descendant guarantee.
All forty-five rendered contrast ratios independently recompute. Default light
minimum is 4.560872057429283; explicit original colors intentionally permit
1.067633558802284. Selected 7 survives theme/reload/new-pane/restart operations,
and both default-reset panes exceed 4.5. Live changes/reload retain the shell;
restart creates a new one. Directory restoration retains independent paths and
preferences, recovers save failures, backs up invalid records and visibly falls
back when a saved directory disappears. The warning's original pixels have
6.4700447145121895:1 contrast on white. Seven scoped reviews now cover twenty-nine
cases and eighty-five distinct screenshots; later scopes and full aggregation
remain pending.

`retry-01-manual-appimage-layout-output-review.json` adds cases 30–33 and six
original screenshots. Two launch receipts identify the exact manual AppImage,
its extracted dev.39 application and distinct main PIDs. Focus survives a later
terminal startup. Three stacked panes retain at least 59.328125 CSS pixels of
output and full default controls; keyboard maximize/reload/restore keeps all
four original shells and their exported owner values. The burst produces
14,942,208 bulk bytes plus thirty-two Unicode tail markers and completion text;
this run observes production at 856 ms and visible completion at 873 ms before
the next keyboard command succeeds. Two producers retain their live PIDs and
the unsent draft through Settings and reload, then interrupt independently and
accept commands with retained environments. Recorded interaction/reload times
are 134/983 ms and interruptions are 76/87 ms, with zero model requests. These
observations do not establish performance guarantees or sustained-memory
stability. Eight scoped reviews now cover thirty-three cases and ninety-one
distinct screenshots. Published-plugin and multiwindow scopes, final aggregates
and the original sustained workloads remain required.

`retry-01-manual-appimage-published-plugins-review.json` adds case 34 and its
complete jobs screenshot. The popup fits within the viewport and the original
background-task Stop control remains visible. Typed calls, observation-guarded
editing, packaged Skill loading, job reload/stop and bundle removal pass. The
run-time receipt records twenty matching reference-service files under the core
pin, with four metadata/documentation differences; Jobs, editor and Skill have
eleven, seven and nine matches without differences. All four archive SHA-512
integrities and all fifty-one retained extracted files independently match their
published bytes. The temporary actual installation was compared before cleanup;
no later inspection of that removed installation is claimed. The scenario asserts
packaged operation without a separate app-path receipt. Nine scoped reviews now
cover thirty-four cases and ninety-two distinct screenshots. Multiwindow cases,
full aggregation and the original sustained workloads remain required.

`retry-01-manual-appimage-windows-review.json` completes cases 35–43 and five
original screenshots. Two-project package/core transactions retain durable work
through incompatible candidates and terminal-only restart. Actual X11/Wayland
restoration, missing-project retry, default-Cancel import and conflict recovery,
independent module/draft/shell ownership and shared deletion pass. A held Agent
survives renderer SIGKILL; the peer counter advances to three with the same active
run through crash recovery and window closure. Its final screenshot follows
intentional Stop, explaining the unavailable view and zero-running count. The
original updater-environment simulation does not replace the executable. These
nine cases assert packaged operation without separate app-path receipts.

The complete manual AppImage reporter records 43 passes in 52.1 minutes.
`review-manual-appimage-retry-01.py` has executed successfully, reconciling all
ten scoped reviews, 97 distinct screenshots and 273 hashes without omissions or
duplicates in `retry-01-manual-appimage-evidence-review.json`. The protected
portable-only screenshot and packaged Skill asset remain excluded from this
stage's screenshot count and checked against their original bytes.
`review-manual-retry-01.py` has also executed successfully. All seven manual
stages and 173 desktop cases pass in 182.86 minutes;
`retry-01-manual-evidence-review.json` reconciles 45 review files, 379 screenshots
and 818 hashes. The final `review-complete-delivery-retry-01.py` execution
reconciles both complete variants, all sixteen stages, 350 desktop cases,
778 distinct screenshots and 1,429 hashes in
`complete-delivery-retry-01-review.json`. Matching SDK metadata, original driver
identities and each review's provenance remain checked. Large archive byte
validation belongs to the completed staging/content commands; aggregation checks
their retained metadata and sizes. Configured updates retain full-download
fallback after multipart HTTP 416, not successful differential delivery.

The unchanged supervisor completes the original managed workload and automatically
starts AppImage afterward, as recorded in `sustained-retry-01-execution.json`.
The independent dev.39 installed desktop runs for 1,800,512 ms, with sixty samples
and 1,540,684,800 cumulative output bytes. Every sample retains the four original
producers, increasing output sequences and bytes, fresh Host/rendered output,
and zero model requests. Five page reloads take 1,069, 1,017, 1,048, 623 and
1,035 ms; maximum recorded settings/draft/window interaction is 395 ms.
Independent interruptions take 145, 151 and 144 ms, retain each shell's variable
and leave the fourth producer advancing until its explicit closure. All owned
process cleanup checks pass, and all nine recorded desktop/shell/producer PIDs
are absent at review time.

`soak-managed-30m/review.json` records the completed measurement checks and actual
inspection of all three screenshots. The final 1100 by 760 view retains readable
output, complete controls and the checkpoint-59 draft; the interrupted view shows
three shell-ready panes with their own retained values and the fourth removed.
The unchanged driver rechecks all 7,053 frozen inventory entries. Its identity,
original workload inputs, terminal reporter and eight evidence hashes are retained.
Summed RSS rises from 1,491,384 to 1,830,564 KiB and peaks at 1,843,584 KiB. It
counts shared pages repeatedly and lacks kernel start identities, so neither a
leak nor stabilization is established.

The original configured AppImage workload also completes: 1,800,487 ms, sixty
samples and 1,540,339,200 cumulative bytes. The actual extracted app.asar reports
dev.39 and packaged execution. Every sample retains the four original producers,
increasing output sequences/bytes and fresh Host/rendered output. Five reloads
take 1,103, 626, 1,042, 1,039 and 1,008 ms; maximum recorded interaction is 425 ms.
Independent interruptions take 148, 166 and 157 ms. Retained shell variables,
continued fourth-producer progress, explicit fourth-pane closure and all owned
cleanup checks pass. All nine recorded desktop/shell/producer PIDs are absent
at review time.

`soak-packaged-30m/review.json` records complete measurement checks and inspection
of all three original screenshots. The final small-window output, controls and
checkpoint-59 draft remain visible; the interrupted view shows all three retained
shell values and the fourth pane removed. Summed RSS rises from 1,557,708 to
1,804,940 KiB, with peak 1,846,580 KiB. Its shared-page and process-identity limits
remain explicit, with no memory-stability conclusion. The unchanged driver
rechecks all frozen inventory entries; its pre-launch byte verification of the
953,898,271-byte AppImage, actual launch, original inputs and eight evidence
hashes are retained.

`sustained-retry-01-review.json` reconciles both completed workload reviews and
six original screenshots. The original supervisor finishes both steps with exit
zero, and its service is inactive with main PID zero. Public delivery, real-model
quality, dev.40 SDK delivery, corrected installed-entry coverage and the full
product objective remain open. The prepared default stays dev.20; original
interrupted evidence and drivers remain retained.

[Fixed-setting terminal memory investigation](178-terminal-memory-investigation.md)
now completes separate PSS/private-memory observations after the original
workloads. The unchanged managed case records 61 complete measured samples over
30.14 minutes; numerical, screenshot and cleanup reviews complete, including all
eighteen identities observed across warm-up and measurement. The final aggregate
window is largely level, while the main process retains a small positive private
memory slope. This scoped result does not explain the earlier varied-setting
RSS increase or prove universal memory stability. The frozen delivery and
workload inputs are unchanged.

The separate [installed-entry follow-up](177-installed-desktop-entry.md) now
passes all seven unchanged workflows through the independent dev.39 desktop.
Fourteen actual launch receipts and eleven complete screenshots are reviewed
in `.artifacts/installed-desktop-entry/native-review.json`. Its 14,942,208-byte
burst displays in 874 ms; dual streams retain their original processes and
shell variables through reload and independent interruption. The supervisor
exits successfully. This closes the identified installed-entry coverage gap
without retroactively changing earlier reports or qualifying dev.40 delivery.
