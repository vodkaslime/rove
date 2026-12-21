# Workspace Agent working guidance

The dev.35 real-model attempt loads the complete plugin-development Skill, then
asks where the task's named file is located without reading or searching for it.
The original question interface waits for an answer, and creation reaches the
unchanged four-minute deadline with no plugin. The reviewed failure is retained
in `.artifacts/qwen35-model-evaluation/attempt-09/review.json`. This is a failed
authoring journey, not an observed plugin-runner or question-interface defect.

The actual request also includes the outdated instruction that `module_api`
provides service signatures. Since dev.34, that tool supplies Rove source-review
and saving guidance and directs API discovery to the existing inspection tools.
This separate instruction discrepancy did not cause the observed question.

## Behavior

Development source `0.1.0-alpha.10-dev.36` uses the following original Harness
Cordis preset paragraph in ordinary Workspace, Cordis and PTC Agent guidance:

> Resolve discoverable facts by inspection. Use ask_user_question only for user-owned choices or material ambiguity that inspection cannot answer. Do not ask the user where code lives or how current behavior works when you can find out.

The upstream paragraph belongs to Plan guidance. Reusing its general working
principle during Rove execution is an application adaptation; it does not mean
upstream ordinary execution already provides that paragraph. The original Plan
state, review flow, question tools, operation permissions and plugin runners
remain their existing owners.

The three bundled prompts also describe `module_api` as the source-review and
save guide and direct service-signature discovery to inspection tools. Existing
user-copied prompts remain user-owned files; updating bundled presets does not
rewrite custom prompts.

## Verification and remaining work

The existing preset integration case now checks the actual ordinary model
request for the working principle and rejects the stale `module_api` claim.
Its existing preset switching, tool visibility, copying and restart assertions
remain intact. This verifies delivered instructions, not model obedience.

Production build, 12 existing preset/question/authoring cases and the
import/API/shell/Slot gates pass. The ordinary model request contains the
working principle and corrected `module_api` guidance; original question
choices, cancellation, dismissal and child refusal still pass. Both retained
independent upstream builds reproduce all 5,097 import records. Only the SDK
build manifest's application version differs from dev.35; no upstream source
or execution implementation changes, and no new upstream compilation is claimed.
Evidence is in `.artifacts/workspace-agent-guidance/`.

The matching runtime and SDK are prepared. Independent SDK consumption creates
and builds an author project and upgrades a dev.35 project. All ten independent
application build/check steps pass; 6,305 non-cache application files match the
main build. All 235 runtime packages and 106 SDK packages match the independently
built source, including 5,581 runtime and 2,024 SDK non-manifest files. Both retain
all 15 original foundation declaration maps; the three explicitly identified
incremental compiler caches are absent from the archives.

Source and independently installed desktop journeys pass complete Skill and
reference loading, discovery of all 63 tools, exact schema retention, activation
approval, real file refresh without a model request, exact pending source saving
and Stop cleanup. The installed journey relaunches the actual installed desktop
entry. Launch identities and both screenshots are reviewed in `source-review.json`
and `managed-review.json`; the existing terminal color-environment warning remains
visible. These journeys use scripted model decisions.

Both manual-download and configured-update Linux AppImage/portable builds pass
exact contents verification and local application/SDK release staging and
verification. All 235 packages and both complete portable inventories match;
the 7,043 frozen source/build files remain unchanged. The configured update
origin is a local-qualification fixture. Relocated portable and actual AppImage
journeys also pass the complete authoring/discovery, approval, file refresh,
source-saving and cleanup workflow. Both actual launch identities and screenshots
are reviewed in `packaged-review.json`; the terminal warning remains visible.

Complete configured-update release qualification failed. It retained the dev.20
application/SDK predecessor, dev.4 remote
Host predecessor, PowerShell, X11/Wayland and actual multiwindow AppImage
replacement requirements. The manual-download qualifier did not start. These
artifacts are not published or promoted as the default.

The configured run passes exact contents, the dev.4-to-dev.36 remote Host
upgrade/recovery, SDK consumption, all 43 source desktop cases and all 36
independently installed desktop cases. All 43 relocated portable cases also pass
in 50.6 minutes, with a passed terminal result and no failed tests. During the
AppImage stage, its actual extracted executable was observed under the qualifier
and its application archive matched the configured portable package.
Twelve selected source screenshots, ten installed screenshots and nine portable
screenshots are reviewed with their associated discovery, upgrade, package and
recovery receipts. Terminal color-environment
warnings and native accessibility-bus diagnostics remain in the original evidence.
`complete-configured-source-review.json`, `complete-configured-managed-review.json`
and `complete-configured-portable-review.json`
record these completed stages without claiming the remaining configured stages,
manual qualification or broad accessibility.

The AppImage stage subsequently records a failure in conversation deletion.
After page reload, terminal readiness and successful history/state reads, the
scenario's `rove:sessions:deleted` call receives "Another desktop operation is in
progress." The original error context and stage-log snapshot are retained in
`appimage-deletion-failure/review.json`. After this failure, the Playwright CLI
received a deliberate SIGINT to prioritize controlled reproduction. Normal
qualifier and coordinator reports record failure: 16 AppImage cases passed,
one failed, one was interrupted and 22 did not run. The interrupted remote-client
crash-recovery case is not a second demonstrated product defect. Automatic
single-/two-window upgrades and the manual variant did not run.
`complete-configured-failure-review.json` records the terminal result. The
candidate is not qualified by the earlier passing stages.

The deleted-record handler uses a guard that also refuses while an update check
or prompt is pending. Original Client bootstrap needs that read before restoring
drafts. An extension to the existing update-coordination scenario holds its
network check, reads the committed deletion records and reloads one of two
windows while requiring retained terminals/drafts and no model request. Native
execution against unchanged compiled dev.36 reproduces refusal at the first
deletion-record read. This confirms the update-check/readiness defect, while the
original AppImage failure still does not identify its active guard flag.
[Client readiness during update checks](173-update-check-readiness.md) records
the narrow dev.37 correction and successful source desktop regression; it does
not change the failed frozen dev.36 candidate.

The completed installed stage also passes the actual dev.20-to-dev.36 managed
application upgrade. It rejects an incompatible plugin, restores the predecessor
and completes the repaired upgrade while retaining source, installed archives,
conversation, attachment drafts and a second workspace. All seven model requests
belong to the scripted fixture. The rejection, retained-work and second-window
screenshots are reviewed in
`current-release-visual-review/managed-upgrade-review.json`; restored shells still
show the color-environment warnings. This completed journey does not establish
the remaining release stages, automatic AppImage replacement or real-model quality.

The portable stage also passes the independent SSH desktop
management journey, including competing package changes, configuration conflicts,
failed-candidate recovery and shared conversation deletion. Review confirms the
retained module, terminal history and independent unsent draft after recovery.
Its terminal contrast journey passes all 45 recorded observations, including
the explicit original-colors choice; the five default light samples reach at
least 4.56:1 and the five higher-contrast light samples at least 7.00:1.
Four screenshots and the measurement receipt are reviewed in
`current-release-visual-review/portable-remote-contrast-review.json`.
These focused reviews do not establish arbitrary plugin compatibility, actual
screen-reader usability or real-model quality. The complete portable stage result
is recorded separately above; remaining AppImage, automatic-upgrade and manual
qualification stages stay open.

Screenshot review also confirms two presentation issues for follow-up:
conversation failures expose the native IPC wrapper, and unavailable-view guidance
does not distinguish a frame without module controls. The existing native error
formatter and optional module-management action provide the corresponding
integration points. The findings are retained in
`native-error-presentation-finding.json` and `unavailable-view-guidance-finding.json`;
neither application correction is included in the frozen dev.36 candidate.

After verifying that the main checkout's source and compiled files are independent
from the frozen copy, the main checkout now applies both presentation corrections.
`SessionsPane` uses the existing `errorText` formatter for its failure messages.
Unavailable views direct users to module controls only when the frame supplies
that action; otherwise they explain configuration and alternative-view recovery.
At that checkpoint these were unbuilt source changes. The complete renderer
type program passed and all 7,043 frozen source/build inputs remained exact;
only those two application source files differed in the main checkout, as
recorded in `presentation-followup-review.json`. That historical review does not
claim application execution. The frozen qualifier retains its original source,
compiled application, SDK and packages. The separate sustained-terminal
test and its preflight are documented in [Terminal output under load](118-terminal-output-load.md).

The same source-only follow-up now covers the empty Workspace views dialog and
terminal shortcut help. Empty views expose the existing module-management action
when supplied; otherwise the copy explains workspace plugin configuration without
directing users to an absent Agent or module panel. The helper text describes
stopping the owning plugin without assuming a control surface. Renderer types
pass again, all 7,043 frozen inputs remain exact, and the application inventory
still differs only in the same two source files. The separate record is
`presentation-dialog-followup-review.json`. Both presentation changes are now
compiled in the separately identified dev.37 build. Local deletion and layout
journeys pass; full and terminal-only native dialog review and remote-error
presentation remain required as recorded in the successor specification.

The main checkout separately corrects [release CI remote upgrade coverage](116-release-delivery.md#github-workflows).
It prepares the selected published predecessor's bundled Host for the existing
SSH upgrade regression. Release-tool tests, workflow checks and local extraction
have separate evidence in this checkpoint directory; these changes do not alter
the frozen application or its qualifier and do not establish hosted execution.
The original SSH upgrade scenario now also passes with the workflow-extracted
dev.20 Host and frozen dev.36 bundle. It verifies predecessor installation,
health-check rejection, activation rollback, retained profile/source/assets and
successful repair with the original six-minute deadline. The single case passes
in 168 seconds without skips; `extracted-predecessor-ssh-upgrade/review.json`
records its log, exact inputs, versioned receipt and normal cleanup. This separate
non-graphical check leaves the original qualifier's dev.4 predecessor unchanged.

Real-model attempt-10 uses the same Qwen3.5-9B provider command as attempt-09,
the unchanged frozen task driver and original deadlines. It passes the adapter
probe and reads the task file without asking its location. All completed Skill,
file and discovery results remain exact through the definition request, including the
workspace registration contract and filesystem member signatures. The model
does not load the linked reference files or exact member/type documentation.

Creation still fails: six Agent model requests, one compaction request and ten
tool calls include one
`cordis_define` whose Host source starts with an anonymous `async function`
declaration instead of a function body. The original parser rejects it before
registration and returns its original function-body diagnostic. Compaction
starts, then creation reaches the unchanged four-minute deadline before repair.
There are no plugins, drafts or views. Refresh, repair, save/restart and the
second task do not run. The failure screenshot, exact retained tool results,
rejected source, unchanged application/task inputs and inference cleanup are
reviewed in `.artifacts/qwen35-model-evaluation/attempt-10/review.json`. This
does not establish reliable authoring or a new plugin execution defect.

Package delivery, complete release qualification, reliable real-model
creation/use/repair/save/restart and the full scope in
[Product completion](09-product-completion.md) remain required. The frozen dev.35
inputs and their failed real-model attempt remain retained. The prepared default
stays dev.20.
