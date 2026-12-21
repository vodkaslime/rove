# Lightweight workspace direction

Status: supersedes the previous developer-workspace delivery plan, following the
user's explicit rejection of built-in Project and Tasks modules on 2026-12-09.
Implementation continues under this lighter direction; the rejected built-in
modules are outside its scope.

Rove opens into a terminal. The Agent helps users work and create the particular
tools they want. Useful tools can be saved, shared, customized, enabled and
removed through Modules. The default application stays compact.

## Product decisions

- Remove the built-in Project and Tasks modules, their default views, settings
  editors, task catalogs, import/export formats, dedicated Agent tools and
  runtime services. They are not hidden, renamed or repackaged as defaults.
- Keep Terminal as the default module. Keep Modules as its own destination for
  user-created and installed tools, separate from workspace tabs.
- Serve a concrete need through existing capabilities or an optional module.
  A dashboard, shortcut or personal tool does not need a permanent app-wide
  task/project management layer.
- Keep original Cordis/Harness composition, Settings, Jobs, subprocess,
  authorization and lifecycle capabilities available to modules and the Agent.
- Opening folders, retaining terminal layouts and connecting to remote Hosts
  remain practical workspace operations. They do not create a Project module.
- Remove only the retired built-in view IDs from old layouts. Preserve terminal
  identities, user-authored modules and all other layout entries. Old stored
  preferences may remain inert; do not erase unrelated user data.

## Verification

Use the existing terminal, workspace layout, module library/navigation and remote
file tests for these capabilities. The temporary removal-specific tests were
removed after verification; they are not a new maintained test suite.

The prior source build, type checks, runtime/native regression results and
rendered screenshots remain historical evidence under `.artifacts/`. Prepared
release inputs remain unchanged.

## Module library refinement

The library now prioritizes finding, opening and creating tools. Its header
keeps New module and a Library actions menu; source import, package installation
and refresh use that menu through the original Harness menu primitive. Empty
view navigation and irrelevant filters do not take up space. Reviews, failures
and waiting states remain visible in module rows.

New module has a short description and a focused input. Continue with Agent
preserves the existing draft and prepares an editable message without sending
it. Templates remain an optional disclosure. Source review, installation,
configuration ownership and module lifecycle still use the existing providers.

Below 680px, the existing Workspace and Agent panels stack vertically. This
fixes a reproduced case where the two fixed minimum widths prevented the Agent
from opening. Panels stay mounted and vertical sizing keeps the saved desktop
width. A short Agent panel hides the welcome copy and bounds its existing
composer scroll area, leaving room for the input controls.

Source verification passed: desktop build and types, the module-library and
Agent-sidebar scenario types, Harness/shell integrity, API freshness and all 73
Slot contracts with the three existing catalog tests. Seven distinct existing
desktop journeys passed across the focused runs: library lifecycle, contribution
navigation, local/remote source reuse, module management, sidebar retention,
hidden questions/approvals and independent native windows. The final four-case
run covers the responsive layout and Agent interactions after the styling fix.
No new test files were added.

Evidence is in `.artifacts/module-library-simplify-*`. The final desktop run is
`module-library-simplify-render-final.log`; navigation and reuse passed in
`module-library-simplify-desktop-01.log`, and module management passed in
`module-library-simplify-desktop-02.log`. Earlier failures remain recorded: the
narrow Agent could not open, and an older sidebar journey still used the retired
module-panel navigation. Both were corrected and their affected journeys passed.
Actual wide/narrow library, menu, creation and Agent screenshots under
`.artifacts/module-library/` were inspected. Prepared release inputs were not
changed or requalified by this source UI pass.

## Terminal appearance through existing Settings

The existing `rove-terminal` Settings namespace now accepts opaque hex overrides
for the background, text, cursor, selection and ANSI palette. Unset colors follow
the application theme or xterm defaults. Changes apply live to terminals on the
same Host and persist across application restarts without replacing running
shells. Per-workspace and per-view appearance remain outside this increment.

Terminal settings expose a Colors disclosure with six basic fields and a nested
ANSI palette. Longer explanations are collapsed. The embedded module settings
omit the duplicate heading; color swatches sit beside inputs so they do not
overlap text at narrow widths.

A real Agent attempt exposed an original Harness Settings boundary: ordinary
object literals from the original code runner failed a realm-local prototype
check. A recorded import adaptation reuses Harness's existing cross-realm plain
object helper. The original Settings validation, authorization, revision checks,
persistence and execution owners remain in place. An existing runtime test file
now exercises real runner literals, nested values, updates and replacement,
while checking that invalid objects and stale revisions still fail.

Source build, desktop and scenario types, Harness/shell integrity, API freshness,
all 73 Slot contracts and the three catalog tests passed. Focused existing
runtime and desktop journeys passed for terminal preferences, Settings transport,
plugin settings, terminal contrast and module lifecycle. Final wide/narrow color
settings and live/restored terminal screenshots were inspected; swatches and
input text no longer overlap.

The approved cloud Responses evaluation in
`.artifacts/terminal-colors-agent-02/result.json` passed with 30 model requests:
the requested background, text, ANSI red and font size were saved, the live shell
identity was retained, and a cold restart restored appearance without another
model request. No saved module was added. This establishes one successful
end-to-end journey, not efficient discovery or repeatability; 30 requests for
this small change remains a usability concern.

Earlier evidence remains recorded. The first cloud attempt encountered the
Settings boundary and recovered, but its driver then failed an overly strict
assertion that disallowed original temporary Cordis operations. It did not
complete restart verification and is not counted as a pass. The second driver
checks that saved modules remain unchanged while allowing those operations.
Prepared release inputs and the packaged application remain unchanged.

## Discover existing preferences before generating code

The previous cloud trajectory found Settings method signatures but then searched
application source and edited the settings document. Rove's existing
`RoveRuntime` Inspect provider now has a read-only `settings` method. It lists
live namespace names, or returns one namespace's current values, user/base
layers, revision, effect timing and original serialized Schemastery schema.
Reads use the original Settings service's declared-secret redaction. `schemaJson`
preserves the schema as compact JSON so the terminal's complete color contract
fits the original tool-result budget.

Workspace, Creator and PTC preset guidance now directs preference requests to
this live directory. Writes remain ordinary temporary Cordis Host operations
using `settings.mutate` with the inspected revision. The Agent verifies the
result and stops its temporary plugin; persisted preferences remain. No new
write tool, configuration store, permanent module or UI control was added.
Other modules participate by registering their own Settings schemas. This does
not make arbitrary internal state configurable or infer a module's configuration
scope beyond its owner-provided contract.

Verification passed: runtime and desktop source builds, desktop and inspection
scenario types, Harness/shell integrity, API freshness and all 73 Slot contracts
with the three catalog tests. Nine existing discovery/Settings cases passed,
including 11,840 service/member/type queries through original result pruning.
One additional case in the existing inspection suite passed for live namespace
registration/disposal, declared-secret redaction, schema preservation through
pruning, revision changes, stale-write rejection and invalid query rejection.
Earlier failures remain in `settings-discovery-runtime-01.log` and `-02.log`:
the test fixture initially omitted a Cordis injection; the subsequent check
exposed schema truncation. The corrected case passes in `-03.log`.

The same approved cloud prompt now passes in
`.artifacts/settings-discovery-agent-01/result.json` with 14 model requests and
73.7 seconds for the Agent phase, compared with 30 requests in the previous
journey. The trajectory uses live Settings discovery, original Cordis execution,
verification and stop. It reads the original Skill references, but does not
search application source, invoke a shell or edit a settings file. The requested
font and colors render live, the existing shell identity is retained, no saved
module is added, and cold restart restores the result without new model calls.
Wide/narrow settings and before/after-restart screenshots were inspected.

This is one successful source-desktop evaluation, not a latency guarantee or
cross-model qualification. Fourteen requests for a small preference change
still leaves room to improve the user experience. Frozen release inputs and
the packaged application remain unchanged.

## Module configuration entry and live availability

Modules now exposes Configure for dynamic contributions to the original keyed
`settings.plugin.item` slot, opening the original Plugins settings page. The
action requires both a live winning contribution owned by that module and a
Host-served settings namespace. It follows the same shared Settings mirror as
the original configuration tab. That tab now dispatches each namespace's current
winner once, correcting duplicate cards when one module shadows another.

The original mirror previously refreshed on document changes and reconnects,
but namespace registration itself emitted no invalidation. A checked import
adaptation now sends `settings/namespaces-updated` on registration and disposal
through the existing contained event fan-out, Remote event stream and mirror
reload queue. Existing settings values, revisions, persistence and validation
remain authoritative. No polling, alternate registry or configuration editor
was added. See [module navigation](191-module-navigation.md#keyed-configuration-cards).

Customize with Agent now checks existing preferences before requesting a source
change or editable copy. The action still preserves the current draft and never
sends it. Actual screenshot inspection also exposed an offscreen selected item
in the narrow Settings navigation. The original shell now reveals its selected
item on navigation and resize without moving keyboard focus.

Verification passed: source build, desktop and module-scenario types,
Harness/API/Slot/shell checks, three Slot catalog cases and ten runtime
Settings/discovery cases. Five existing desktop journeys passed across the
focused runs: module navigation, library lifecycle, local/remote source reuse,
original plugin settings and generated configuration cards. The final three-case
run is `.artifacts/module-settings-entry-desktop-final.log`. The navigation
journey now covers late Host registration after the first settings read, actual
persisted editing, key shadowing/restoration, namespace withdrawal/reactivation,
focus return and narrow navigation visibility. It sends zero model requests.
No new test file or built-in feature module was introduced.

The final wide/narrow screenshots are
`.artifacts/module-library/05-keyed-module-settings.png` and
`06-keyed-module-settings-narrow.png`; both were inspected. Earlier failures
remain recorded: the import matcher needed to accept the original bundle's
omitted `void`, and the test initially sent an out-of-range fixture argument.
Both were corrected before the successful verification. This is source-desktop
evidence; packaged applications and frozen release inputs remain unchanged.

## Source review and saving

The three source dialogs now keep their title and actions outside the source
scroller. Exact Host and Client text remains readable and keyboard-scrollable;
the manifest and lifecycle explanations use native disclosures. Updates show
current and proposed files side by side, stacking at narrow widths. Conflicts
and activation failures remain visible beside the actions.

Source and save places the module name before the code and opens with that
input focused. Escape returns to its source button; saving holds the dialog
until the original operation finishes. Saving, applying a draft, authorizing
execution and choosing startup retain their original owners and exact digests.
The shared source component is presentation only.

Module save/import/export copy now says Module, Saved or Folder as appropriate.
The live-source draft summary follows the same vocabulary. The library's saved
module accessible label also says Saved. Existing carrier scenarios recognize
both accessible labels because frozen packages retain the earlier wording.
This does not rename storage keys, original Harness APIs or user-authored source.

An existing recovery journey exposed a library identity bug: saving a draft
selected its new module by remounting the detail component. A Client activation
failure could disappear with the review. The library now resolves the saved
identity within the same selected detail component. Direct source proposals
are associated with their saved module by name; plugin-origin drafts retain
their original plugin/session ownership. Failed activation stays visible and
a repaired proposal remains reviewable from the same module.

An applied draft with failed activation now says Saved · activation failed and
shows its saved source once. It cannot be applied again from that dialog. The
original failure remains visible, and its files remain available for repair.

Verification passed: source runtime/desktop builds, desktop and scenario types,
Harness/shell integrity, generated API and all 73 Slot contracts with the three
catalog cases. Three existing runtime source/promotion cases pass. Five existing
desktop journeys pass in `.artifacts/module-review-desktop-final.log`: module
library, module management, contribution navigation, local/remote source reuse
and live plugin saving with recovery. The last journey passes again after the
final failed-activation presentation change in `module-review-client-final.log`.

The extended saving journey checks long exact source, manifest disclosure,
1100px/620px windows, title/action visibility while scrolling, name focus and
Escape return, current/proposed versions, retained Host state, cold restart,
visible activation failure and subsequent repair. No test file was added.
Actual saved-source, saving, update and failure screenshots under
`.artifacts/module-review/` were inspected. Earlier failed evidence remains:
the long-source dialog initially focused its scroller, the narrow-window driver
needed to lower the native minimum width, and the recovery case exposed the
library remount described above. These were resolved before the passing runs.
The checks use deterministic fixtures and no model inference. Frozen release
inputs and packaged applications remain unchanged.

## Model setup entry

An unconfigured Agent now offers Model settings directly. The same action stays
in Agent options after setup and in remote windows. It opens the original
Settings shell on Models through the existing navigation callback. Closing the
shell restores focus and retains unsent input, attachments and running terminals.
Saved profiles remains the local-only legacy entry.

The original Models section uses compact provider rows, fields and buttons.
A checked import adapter adds only a styling marker to the section and its
error view in source and both emitted forms. Provider fields, discovery,
protocol adapters, validations, credential operations and persistence retain
their original Harness owners. Long forms use the original Settings scroller.
Remote configuration belongs to the connected Host.

Verification passed: source desktop build and types, scenario types,
Harness/API/Slot/shell gates, and the three existing Slot catalog cases. The
final desktop run in `.artifacts/model-entry-desktop-final.log` passes four
existing journeys: sidebar retention, hidden questions and approvals,
independent windows, and original provider configuration. The provider journey
retains Chat Completions, Responses and Anthropic Messages execution, discovery
failure/retry, file-tool results, restart and selected-provider removal. Its
new checks cover direct keyboard entry, focus return, preserved unsent input,
620px forms, and remote provider persistence without changing local settings.
Opening configuration sends no model requests. Execution uses deterministic
fixtures; no real-model inference or new test file was introduced.

First-use, wide/narrow provider and remote Settings screenshots under
`.artifacts/model-entry/` were inspected. Scenario typechecking initially found
an implicit window assignment and an older standard-library declaration than
the original Responses fixture requires. Explicit launch results and ES2024
scenario declarations resolve those failures; the passing check is
`model-entry-scenario-types-02.log`. Import/build evidence is in
`model-entry-import-final.log` and `model-entry-build-01.log`.
Frozen release inputs and packaged applications remain unchanged.

## Import source without losing the actions

The source import/editable-copy dialog now uses the same fixed title and action
areas as source review. Destination name and folder come first. Transfer details
and exact source are expandable; renaming consequences and name conflicts remain
visible. The existing ModuleSource component provides keyboard-accessible code
blocks, horizontal scrolling and manifest inspection. Preparation errors stay
beside the submit action. The original source snapshot, draft proposal, Host
validation and subsequent save/activation owners are unchanged.

The existing reuse journey reproduced the old layout failure: expanding long
source pushed Create review draft completely outside the viewport and widened
the dialog's content. `.artifacts/module-transfer-before.log` and
`.artifacts/module-transfer/import-before.png` retain that evidence. The same
journey passes after the change in `module-transfer-desktop-01.log`, including
keyboard source scrolling, 620px presentation, exact Host/Client bytes and
manifest inspection. It retains local/remote destination checks, conflict and
cancellation behavior, focus return, independent installed copies, no eager
execution, retained terminals and enabled use after restart. No new test file
was introduced and this journey makes no model requests.

Desktop build and types, module scenario types, Harness/API/Slot/shell checks
and the three existing Slot catalog cases pass. Wide/narrow expanded-source
and compact-copy screenshots under `.artifacts/module-reuse/` were inspected.
README and the first-session guide now identify the current template, Models,
draft selection and per-module Disable entries; the guide also explains direct
source reuse. Frozen release inputs and packaged applications remain unchanged.

## Module actions and Host view ownership

Module details now put Open, Configure, Customize and the existing management
controls in one wrapping action row. The library heading owns the name, purpose
and execution status. Startup is described once, and live values stay in the
workspace view. Versions, source saving, errors and pending reviews remain
accessible. Successful template creation clears the previous search and filter
so the new selected module is visible in the list.

A temporary Host module could publish a card under an arbitrary key and have
no Open action. Navigation now reads exact live ownership from ModuleViews'
existing Fiber map and original Harness run snapshots. It includes child Fibers,
filters by workspace and follows competing publishers and disposal. The existing
module inventory exposes those view keys; no new registry or lifecycle owner
was added. Ownership changes invalidate the original native inventory channel,
while ordinary value updates keep the lightweight view stream.

Verification passes the source build, desktop/scenario types and
Harness/API/Slot/shell gates with three Slot catalog tests. Fifteen runtime cases
pass in `.artifacts/module-details-runtime-final-02.log`, including a new case
in the existing dynamic-plugin suite for ownership, child scopes, foreign
directories and selective invalidation. Five distinct existing desktop journeys
pass across `module-details-desktop-final.log` and
`module-details-ownership-final.log`: management, contribution navigation,
temporary versions, live-source saving/recovery, and local/remote reuse.
Wide/narrow saved and temporary module screenshots were inspected.

Earlier failures remain in the associated logs. The old temporary-plugin
journey still assumed the removed bottom panel and bulk-stop button; it now
selects modules and exercises independent disablement, original version controls,
exact-source saving, Open and restart. The original bulk-stop runtime case is
retained. A stale summary-text assertion now checks canonical draft provenance.
The ownership fixture uses native child Fibers and JSON-valued handlers within
the unchanged original Host guard. No new test file, real-model request, frozen
release update or packaged-application qualification is included.

## Navigating a saved collection

The module index now keeps search, creation, filters and Available views visible
while the collection scrolls independently. Rows retain their size, and keyboard
focus has enough space to show the complete row at the scroll boundaries. The
existing library journey reproduces the previous offscreen-search failure and
now covers Terminal plus 28 saved modules at 1100×720 and 560×480, search after
scrolling, Enter to details, and narrow return navigation. Discovering and
browsing these modules does not activate them or call a model.

Source build, desktop/scenario types, Harness/API/Slot/shell checks and three
Slot catalog cases pass. Library lifecycle and contribution navigation pass in
`.artifacts/module-collection-desktop-01.log`; the stricter complete-row check
passes in `module-collection-desktop-final.log`. The reproduced failure is in
`module-collection-baseline-02.log`. Actual before/after wide and narrow captures
under `.artifacts/module-collection/` were inspected, including a final correction
to the bottom row's clipped focus border.

The existing actual Orca journey now also checks native-key entry to Modules,
search, the spoken enabled/saved/available states, focused detail headings,
Open terminal and Escape focus return. AT-SPI snapshots and actual speech
records confirm the navigation; the original real PTY output and page-recovery
checks remain. A subsequent run caught duplicate deferred focus when Open
terminal both restored the workspace and focused the target pane. Explicit Open
actions now reveal Workspace without restoring focus first; the existing pane
owner focuses their target once. Ordinary Workspace navigation still restores
the last pane. `module-collection/reader-focus/run-c4bikkjg` records a passing
source case with zero model calls after this fix. The first run's failure was the probe's
incorrect AT-SPI role name (`push button` instead of `button`), not missing
status speech. The current Workspace menu replaces the test's obsolete direct
shortcut button. This qualifies the exercised Linux Orca path, not all dialogs,
audible usability, other screen readers or packaged releases. No test file,
default module or runtime mechanism was added; frozen release inputs are kept.
The reader receipt also retains the original subprocess warning: this private
D-Bus session cannot use the normal user-systemd scope. This environment limit
does not indicate a module load failure and was not suppressed.
Both desktop journeys pass again after the focus change in
`module-collection-focus-desktop.log`, alongside the final build, desktop and
reader scenario typechecks and Slot freshness check.

## Export and first-session guidance

Export uses the existing source-dialog layout: package name/version first,
expandable sharing details, independently scrolling content and fixed title and
actions. A successful export reveals its destination without moving keyboard
focus; errors remain beside the action. Closing or Escape restores focus to the
module's Manage control. The original inspected digest, native file picker,
archive creation and module execution owners are unchanged.

The existing export journey reproduced a clipped Close/Export row after saving
to a long path, even at 1100×720. It now passes with the complete controls visible
at both 1100×720 and 560×480, expanded transfer details, Enter submission,
picker cancellation, Escape focus return, exact exported Host bytes and an
unchanged live run. Its original package removal/re-registration checks remain.
Evidence is in `.artifacts/module-export-ui-before.log` and
`module-export-ui-final.log`; before/after screenshots under `module-export-ui/`
were inspected. The final source build, desktop/scenario types and
Harness/API/Slot/shell checks pass with the three Slot catalog cases.

The first-session guide now uses Workspace menu and Manage labels and directs
users to Source and save for an existing tool. Saving and reviewing it does not
require another model call or stopping the live instance first. The usage guide
describes the current Open view action. Two existing terminal-context journeys
also pass in `first-use-terminal-context.log`, including conversation ownership,
actual selected cells, deterministic model input, a live build-status module and
history after restart. This is source development; no real model, new default
module, new test file or frozen-release replacement is included.

The existing managed export journey also passes in
`module-export-ui-managed.log`. It exports both source halves through the current
source UI, deletes the source workspace, and installs the archives through the
original package manager in an independent workspace. It retains direct Open,
interaction, disable/restart, version replacement and removal checks. The run
uses the existing separate `.artifacts/module-navigation-runtime` as its target
seed; it does not refresh `.desktop-build/runtime` or qualify a new packaged app.
The normal-path export screenshot in `.artifacts/rove-module-export.png` was
also inspected.

## Cloud verification through the current library

The approved cloud provider completes six fresh source-desktop journeys: a
test-results panel and a log-summary panel, each repeated three times with
randomized input files. The current library selects and opens the generated
module. Each journey refreshes data without a model call, exposes a missing-file
error, repairs that same plugin, saves its exact Host/Client source, reviews and
installs it while preserving the live run, and retains the terminal's shell.
Cold restart reads newly changed data without another request; Disable removes
the view. All six pass in 27.5 minutes with 209 requests, zero retries and the
unchanged four-minute limit for each create/repair/save phase.

`.artifacts/workspace-cloud-02/review.json` records provider/model observations,
ordinary Responses/xhigh settings, exact generated-source hashes, preserved
runs, request counts, and temporary profile/process cleanup. All 6,358 recorded
application, build and evaluation inputs remained unchanged through the run.
The twelve actual restoration/disable screenshots were inspected. No credential
bytes occur in the retained case evidence. The saved workspace Session files
are Rove display/request observations, not full original Harness canonical
storage; they do not establish individual wire reasoning fields.

The preceding `workspace-cloud-01` attempt remains recorded as failed. Its
driver compared an object returned across processes by reference after a
successful installation. The corrected deep-equality assertion preserves the
same application inputs and deadlines. That earlier attempt did not verify
restart or disablement. The current pass covers these two synthetic developer
workflows and the selected provider on the Linux source desktop; it is not a
new packaged release or a claim about arbitrary models and workflows.

## Native controls in generated views

The cloud screenshots exposed browser-gray buttons inside otherwise themed
module views. Unclassed native buttons, text inputs, selects and textareas now
use the existing semantic colors and compact geometry in a low-priority CSS
layer scoped to workspace module panes. Native choice controls use the current
accent. Controls with authored classes, including original Harness primitives,
keep their styling. Inline overrides remain effective. No minimum dimension is
imposed on module controls, and no new component or runtime dependency is needed.

The existing theme journey now exercises a real Host-backed button, editable
input and select, disabled control and explicitly styled button. Light/dark
changes retain field values, interaction state and the live terminal. Authored
colors, radius and height remain intact. Baseline and final actual desktop
captures in `.artifacts/module-controls/` were inspected. The final run in
`module-controls-desktop-final.log` passes the theme, module-library lifecycle
and live navigation journeys. Build, desktop/scenario types, Harness/API/Slot/
shell checks and the three existing Slot catalog tests also pass.

An intermediate library run exposed a test sequencing error: after returning
from narrow details, it moved focus before the existing animation-frame callback
restored search focus. The journey now explicitly verifies that return before
testing subsequent Tab navigation. The failed log and screenshot remain in
`module-controls-desktop.log` and `module-controls/navigation-before.png`.
No new test file or default module was added. This styling change follows the
completed cloud run and is verified separately; frozen release inputs and
`.desktop-build/runtime` remain unchanged.

The existing library journey also verifies a saved background-only capability
using the original filesystem and scoped timer services. It writes a real
heartbeat file, appears as active in Modules without an Open action or new view,
stops writing when disabled, and remains disabled after restart. It makes no
model requests. `module-background-desktop.log` and its scenario typecheck pass;
the actual narrow library capture `module-library/10-background-module.png` was
inspected. This closes the background presentation item from the accepted
module-experience criteria; the capability is a test fixture, not a new default.

## Acceptance against the lightweight direction

The current development source meets the accepted workspace requirements. This
audit follows the product decisions above and the acceptance criteria in
[Module product experience](189-module-product-experience.md); it does not restore
the superseded built-in Task/Project plan. Evidence paths below are under
`.artifacts/`. The relevant scenario assertions and actual rendered captures
were inspected, rather than treating pass counts alone as product acceptance.

| Requirement | Evidence and outcome |
| --- | --- |
| Compact defaults and independent Terminal | Source/configuration and built-output inspection find no retired Task/Project implementation or dedicated tests. Only old-layout cleanup remains. `workspace-acceptance-runtime.log` passes Terminal scope, pending/ready process shutdown and persistence. The current library journey passes empty-workspace recovery and non-terminal view retention. |
| Useful optional capabilities without a model | The same nine-case runtime run verifies editable Note source and real, updating machine metrics, cleanup and disabled restart. Templates remain secondary in New module. |
| A first-class module destination | `module-controls-desktop-final.log` and `module-background-desktop.log` verify the full library, 29-row collection, narrow navigation, direct Open/Configure, retained views and shells, and background-only operation. |
| Application model setup and the original Agent | `model-entry-desktop-final.log` covers provider setup, protocol persistence, sidebar state, independent windows and hidden approvals/questions. Actual cloud runs use the approved Responses/xhigh configuration. |
| Natural-language customization and owner-defined settings | `settings-discovery-agent-01/result.json` verifies terminal colors/font through live Settings in 14 requests, retained shell and restart without another request. The current navigation journey verifies live module Settings, keyed editors, shadowing and withdrawal. |
| Create, use, repair and retain real tools | `workspace-cloud-02/review.json` verifies six complete cloud journeys, exact Host/Client bytes, preserved live runs, changed data after restart and independent disablement. |
| Save, copy and share through original owners | `module-details-ownership-final.log`, `module-transfer-desktop-01.log` and `module-export-ui-managed.log` cover source review, local/remote copies, independent package installation, updates and removal. No new package manager or runtime was introduced. |
| Temporary, saved, failing and background modules | `module-details-runtime-final-02.log` covers ownership and failure/recovery; `module-details-ownership-final.log` covers versions and saved Client failure/recovery. `module-background-desktop.log` verifies real background effects stop and stay stopped across restart without creating a view. |
| Clear controls, accessibility and small-window use | Actual library, model, source/import/export and light/dark control captures were reviewed throughout the increments above. The current desktop journeys pass. `module-collection/reader-focus/run-c4bikkjg/rove-reader-result.json` retains passing actual Orca speech and native-key navigation. |
| First use and maintainable integration | The getting-started and usage guides describe the current entries and source workflow. Current source build, desktop/scenario types, original Harness/shell integrity, API/Slot freshness and three Slot catalog cases pass. |

This acceptance applies to the current Linux development desktop. Frozen release
inputs are unchanged. Personal/global distribution, arbitrary-module portability,
configuration/auxiliary-file migration, generic multiple instances and other
platforms retain the boundaries already stated in the accepted designs. No new
default module or separate task/project management system is part of delivery.
