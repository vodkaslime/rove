# Client readiness during update checks

An ordinary desktop update check must leave committed conversation-deletion
records readable. Client bootstrap reads those records before restoring saved
drafts; refusing that read can prevent a reloaded page from becoming ready even
though its Host and terminals remain available.

## Reproduction and behavior

The complete dev.36 configured qualifier failed in AppImage conversation
deletion. After a page reload, terminal readiness and successful history reads,
`rove:sessions:deleted` returned "Another desktop operation is in progress."
The original failure did not record which guard flag was active. Its report is
retained under `.artifacts/workspace-agent-guidance/appimage-deletion-failure/`.

The existing native update-coordination scenario now holds the original
coordinator's network check, requires deletion mutations to remain refused,
reads committed deletion records from both windows and reloads one Client. It
requires the original terminal identity, independent drafts and no model
request, then continues its existing download, active-Agent refusal and installer
failure recovery assertions. Cleanup releases the held fixture check before
closing the application.

Against unchanged compiled dev.36, the first deletion-record read reproduces the
refusal. This establishes the update-check/readiness defect, without claiming
exclusive causation for the earlier AppImage race. The exact executed test,
original log and review are retained in `reproduction-before/`.

Development source `0.1.0-alpha.10-dev.37` changes only the read handler's admission:
the native sender must still be valid, the Host must exist, and workspace changes,
data mutations, shutdown and Host startup still reject the read. An update check
or sibling-window creation alone no longer rejects it. Deletion mutations and
installer coordination retain their existing guards and ownership.

## Verification

Production build, renderer and release-scenario type programs, 5,097 Harness
import records, the API gate, eight shell records and 71 Slot contracts pass.
All 7,043 retained dev.36 source/build files remain unchanged. No new upstream
compilation or complete successor release is implied.

The corrected native update-coordination scenario passes, including the held
check, reload, terminal/draft retention and existing installer recovery. The
existing local deletion journey and both workspace-layout cases also pass.
Their terminal reports, source/build identities, original logs, fixture receipts
and reviewed screenshots are recorded in `.artifacts/update-check-readiness/`.
These are source-desktop results; the model decisions are scripted. Existing
terminal color-environment warnings and accessibility-bus diagnostics remain in
the original evidence.

Matching runtime and SDK preparation also pass, producing 235 runtime packages
and the 106-package author SDK. The independent SDK case creates and builds an
author workspace and upgrades a retained dev.36 project. All application inputs
remain unchanged by preparation; `delivery-preparation.json` retains the three
commands and terminal results.

A separately copied source tree passes all ten installation, production-build,
type and integration-check steps. Its 6,305 non-cache application files match
the main build; all 7,048 frozen source/build files retain their recorded bytes.
Every member of the 235 runtime and 106 SDK archives matches that independent
build, retaining all 15 original foundation declaration maps in each carrier
and excluding only the three verified unshipped compiler caches.
`source-comparison-review.json` and `package-comparison.json` record the exact
comparison. Packaging runs from this frozen source, leaving the prepared default
and previous candidates unchanged.

Three managed cases pass: deletion/recovery and manual-update guidance relaunch
the independently installed desktop entry; the controlled update-coordination
scenario uses the source bootstrap with the matching installed Host. Its held
check, Client reload and unchanged mutation refusal pass, followed by the
existing two-window/installer recovery assertions. Four screenshots and the
original update receipts are reviewed in `managed-review.json`. This does not
claim an independently installed shell entry for the controlled bootstrap or
actual executable replacement by its fixture installer.

The existing packaged HTTPS-update scenario now holds the real metadata response
and requires committed-record reads, Client reload, retained terminal/draft and
no model request while mutations remain refused. It then continues the existing
checksum and installer-failure recovery checks. Its type program passes; actual
packaged execution remains required.

The build also includes the earlier conversation error formatting and
module-view guidance corrections described in
[Workspace Agent working guidance](172-workspace-agent-guidance.md). The local
layout checks exercise docking and provider recovery. Separate native visual
inspection now verifies the full empty-view dialog and its working module-control
action, plus terminal-only guidance without an unavailable Agent/module action.
The terminal stays available and the terminal-only profile creates no canonical
history. Three screenshots and actual launch identities are reviewed in
`view-guidance-review.json`. The initial exploratory driver incorrectly called a
session-scoped state API without a conversation; its original failure remains
retained, and the corrected observation uses the existing history-file method.
No production behavior was changed for that driver correction. Remote refusal
formatting and packaged guidance still require review.

## Remaining work

Both dev.37 Linux packaging variants pass exact contents and local release
staging/verification; all 7,048 frozen source/build files remain unchanged.
Focused actual AppImage local deletion/recovery, the held HTTPS update check and
remote deletion/reconnect now pass, with launch receipts and screenshots reviewed
in `.artifacts/update-check-readiness/packaged-review.json`. The remote refusal
shows its concise message without an RPC wrapper.

The first packaged command passes deletion but fails update-test preparation:
the actual AppImage launcher restores `APPIMAGE` in its child process. An
independent driver changes only that test to prepare the portable-refusal branch
in the running main process and record launch/events. The corrected update and
unchanged remote cases pass without changing application bytes, assertions or
deadlines. The original failed command and unexecuted remote stage remain retained.

Full and terminal-only empty-view guidance also passes in the actual dev.37
AppImage, with all three screenshots and the working module-panel action reviewed
in `packaged-view-guidance-review.json`. Terminal-only startup creates no history
and offers no absent Agent/module controls. Portable affected scenarios,
unavailable-provider guidance and complete successor qualification remain required. The first short
four-terminal smoke fails after delayed terminal focus produces the wrong split
arrangement and small panes lose visible output. Original process cleanup passes;
no sustained-load qualification is claimed.
[Terminal focus during startup](174-terminal-focus-retention.md) owns that
separate reproduction and dev.38 correction. The dev.37 package inputs remain
unchanged while their delivery continues.
Complete release qualification, successful real-model creation/use/repair/save/
restart, public delivery and every broader requirement in
[Product completion](09-product-completion.md) remain open. The prepared default
stays dev.20; the failed dev.36 candidate and its original evidence remain retained.

## Successor view guidance verification

The unchanged dev.39 application now passes supplemental guidance acceptance in
source, relocated portable and actual configured AppImage launches. Empty Views
opens the real module controls in the full composition. Disabling a saved note
retains its pane and offers a working enable/reload action; re-enabling the note
preserves the original shell and variable. Terminal-only startup retains that
saved pane with configuration and Browse guidance, without absent Agent/module
actions. Page reload retains its terminal, and restoring the full composition
reopens the saved note and layout. Terminal-only use adds no history paths,
including compressed JSONL; all three carriers make zero model requests.

All fifteen screenshots, actual launch identities, test-owned main-process exit
and unchanged frozen inputs are reviewed in
`.artifacts/terminal-pane-space/view-guidance-review.json`. The first supplemental
driver failed before launch because it resolved Electron from the root package;
the second expected an incomplete guidance string. Both failures remain retained.
The passing driver uses the desktop package's Electron dependency and exact
product copy. Application files are unchanged. This supplemental driver is not
part of the frozen maintained release suite; complete successor qualification
remains separate.
