# Application and SDK release delivery

## User outcome

A release delivers the application and its matching independent plugin SDK together. Staging and integrity verification accept Linux x64/arm64, macOS x64/arm64 and Windows x64 layouts. Full executable qualification remains Linux x64; tag publication now includes native signed macOS arm64/x64 installer jobs with packaged startup/terminal/restart checks. Contributors can reproduce qualification locally; maintainers can publish verified artifacts from a matching version tag. Public hosting and execution on GitHub remain unqualified until this repository has a configured remote and the workflows actually run.

The implementation follows Harness's separate pack/verify and manual publication jobs and its desktop upload-plan checks. Rove retains the original package builder, SDK packer, installer, updater, authorization and plugin runners. No new execution or isolation mechanism is introduced.

## Artifact contract

`pnpm release:stage <packaging> <SDK.tgz> <new-directory>` checks the completed packaging record, consistent source versions, exact target application filenames and sidecars, sizes and SHA-256 hashes, SDK checksum and internal template inventory. Configured update metadata must name the target's updater file and agree on its version, size and SHA-512. The existing updater owns the feed path. [Native desktop platforms](117-desktop-platforms.md#target-artifact-delivery) documents the required files, macOS ZIP blockmap and Windows embedded differential metadata.

The command copies the completed bytes into a new directory and writes `release-manifest.json` and combined `SHA256SUMS`. It refuses an existing destination. The manifest records the application version, platform and architecture, pinned Harness revision, source commit when available, packaged update configuration and complete file inventory. Keep one target per directory; generic manifests, checksums and SDK names are not suitable for merging different target bundles. Staging neither builds nor publishes anything.

`pnpm release:verify <directory>` rechecks a downloaded target bundle, including its SDK template. Extra files, changed bytes, symlink assets, mismatched versions and inconsistent metadata fail verification. Checksums establish integrity, not publisher authenticity; native signing supplies the macOS publisher identity.

Publication additionally requires `--tag v<version> --publication`, matching source revision and the packaged update origin. An absent origin requires a build without an update feed. A qualification-only `.invalid` origin is refused. Locally retained predecessors may be staged with an explicit earlier version through the script API; they carry no current source revision and cannot be published as the selected source.

## Repeatable qualification

The current Linux qualifier includes actual OpenSSH project preparation in source, relocated portable and AppImage applications. Install the system OpenSSH client and server before running it. Packaged journeys consume `resources/remote-host`; source journeys use that same candidate archive through the explicit development setting. [Remote Host desktop delivery](131-remote-host-desktop-delivery.md) records archive ownership and current qualification. The GitHub environment installs `openssh-server`; hosted execution remains unqualified until it actually runs.

Build before preparing the runtime. Do not rebuild or run another Electron suite while qualification is running:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test
pnpm test:packaging
pnpm test:release
pnpm exec tsc -p tests/tsconfig.release.json
node scripts/prepare-desktop-runtime.mjs .desktop-build/runtime-release
pnpm sdk:pack .artifacts/release-sdk
rove_version="$(node -p 'require("./package.json").version')"
env -u ROVE_DESKTOP_UPDATE_ORIGIN node scripts/package-desktop.mjs \
  .desktop-build/runtime-release .desktop-build/packaging-release
pnpm release:qualify .desktop-build/runtime-release .desktop-build/packaging-release \
  ".artifacts/release-sdk/rove-create-plugin-${rove_version}.tgz" \
  .artifacts/release-qualification --powershell /absolute/path/to/pwsh
```

The SDK filename follows the version in the same checkout's `package.json`. Select fresh output paths and replace the PowerShell placeholder with the installed interpreter's absolute path. The qualification command needs Linux x64 and an X11 or Xwayland display. For complete headless qualification, use `dbus-run-session -- mutter --headless --virtual-monitor 1440x900 --wayland --wayland-display rove-release --` before the command and pass `--require-wayland`. Mutter supplies native window management and both display protocols; Xvfb alone does not cover those behaviors. `XDG_RUNTIME_DIR` must name a private directory owned by the current user. The CI workflow creates it and supplies Mesa software rendering. `--previous <release-directory>` selects an explicitly downloaded and verified predecessor bundle.

`--require-wayland` refuses a missing Wayland environment before staging or creating the output directory. Actual window-restoration journeys then connect to the compositor and verify native behavior. Reports record both display names and whether Wayland was required. An environment variable alone is not proof that the compositor or those journeys worked.

`--powershell <executable-path>` probes an explicitly installed PowerShell 7 interpreter before creating the qualification output. Missing or unusable interpreters fail instead of silently skipping coverage. It adds both visible-terminal and Agent-owned PowerShell journeys to all four application stages and records the resolved executable, version and executable SHA-256 in the qualification report. Omitting the option records no PowerShell qualification. The Linux release workflow requires its runner-provided interpreter and passes this option. The interpreter is test tooling, not an application dependency.

The runner stages the artifacts, compares packed source/manifests, prepared/packaged seeds and complete portable archive contents/modes, then exercises the actual SDK archive. It runs source deletion, installed package transactions and deletion, relocated portable startup/plugin/data workflows, actual AppImage startup and deletion, and the appropriate updater scenario. [Terminal output under load](118-terminal-output-load.md) runs in each application stage with separate evidence directories. Suites run sequentially. With a predecessor it also verifies managed/portable release migration and exact SDK author upgrades. Actual automatic AppImage replacement runs only when both releases have update feeds; the qualification report makes this boundary explicit.

[Concurrent workspace windows](119-workspace-windows.md) now adds window ownership, restart/restoration and recovery journeys to each application stage. Source and managed stages exercise the original update coordinator with two windows, including active-work refusal, installer-error recovery and shutdown. The managed, portable and AppImage stages also check package install/update/rejection/removal and terminal-only core restoration with both projects open. Window and update screenshots use stage-specific evidence directories. The release workflow requires an actual Wayland session. Explicit local X11-only runs without `--require-wayland` still skip Wayland restoration and do not establish complete display coverage. The coordinator fixture replaces external updater responses and does not establish a versioned executable upgrade.

`--window-predecessor <AppImage>` additionally selects an explicitly retained predecessor with multiwindow support and an update feed. The candidate must also have an update feed. This adds actual two-window replacement/relaunch journeys with default/custom profiles and records the selected image as `multiwindowPredecessor`, separately from the `--previous` bundle. A released predecessor that already supports multiple windows can supply this image. [The alpha.8 release](120-workspace-windows-release.md) instead used a separately identified development predecessor because its qualified alpha.7 default lacked that support; its original report retains the historical `multiwindowDevelopmentPredecessor` field.

Manual-download builds verify in both the extracted portable application and actual AppImage that **Check for Updates** explains manual installation while preserving the terminal and draft. Each carrier writes its update evidence to a separate directory. Configured builds exercise the original damaged-download and installer-error recovery path. Native dialogs are intercepted to verify their options and choose responses; the underlying application operations remain real. Model behavior comes from deterministic fixtures; these tests do not qualify live-model creation or repair quality.

Each command's log and applicable screenshots/receipts go under `evidence/`. `qualification.json` records successful/failed steps, predecessor coverage and automatic-update coverage. `release/` contains only downloadable assets. A failed run retains diagnostics and never promotes its artifacts or changes the prepared default.

[Agent sidebar controls](121-agent-sidebar.md) and [terminal directory restoration](76-terminal-directory-restoration.md) now participate in each source, managed, portable and AppImage stage, with separate screenshot and failure directories for every carrier. The three sidebar cases cover retained work, original questions/Client approval and independent windows; the directory case checks actual execution after restart, unavailable paths and independent retention settings. This expanded command requires its own completed run; preceding alpha.8 reports do not qualify the added cases.

[Desktop crash recovery delivery](141-crash-recovery-delivery.md) adds actual local and remote process-loss journeys to every source, installed, portable and AppImage stage. Managed and packaged remote checks run both desktops and the separate Host from independently installed packages. These checks preserve the original browser store and remote ownership; no test-only storage flush is inserted.

The maintained command also includes [published Harness plugin compatibility](60-harness-package-compatibility.md) in all four stages. Installed workflows record the actual dependency graph, preserve original core overrides and compare published package files before exercising service calls, editing, Skill resources, live Client jobs, reload and removal. This later test extension requires its own execution evidence; frozen release candidates retain their original command and report supplemental runs separately.

## GitHub workflows

`desktop-release.yml` builds and qualifies without publication credentials on pull requests, main/master pushes, manual dispatch and reusable calls. It uses pinned Node/pnpm versions, the frozen lockfile and an Ubuntu 22.04 graphical environment with headless Mutter, Xwayland and a private D-Bus session. Both X11 and Wayland restoration are required; the command cannot silently qualify an X11-only environment. Optional `previous_tag` downloads an earlier release from the same repository with read-only access and must match that bundle's manifest. Optional `update_origin` selects a configured build for qualification. Successful runs retain application/SDK assets; failure evidence is uploaded separately.

When `previous_tag` is selected, the workflow also extracts that release's bundled remote Host through `prepareRemoteHostPredecessor` in the existing release-delivery script. The existing release verifier checks the tag and complete downloaded assets first. Extraction verifies the embedded Host version, target, archive size/hash and installer identity, preserves executable modes and prepares the `payload` directory required by the existing SSH regression. It never rebuilds or runs the predecessor during extraction. Missing or mismatched Host contents fail preparation; the selected published predecessor must include its remote Host bundle. Earlier local releases without that bundle can still use the local qualifier's separate `--previous-remote-host` input.

The workflow passes this directory to `--previous-remote-host`, adding the existing real-SSH incompatible-plugin rejection, rollback and repaired-upgrade journey. Its extraction receipt is retained separately from the actual upgrade evidence. The preceding workflow selected only desktop and SDK upgrades and omitted this remote upgrade stage. All 24 release/extraction regressions pass, including damaged downloads, tag/version/target mismatches, missing Host contents and executable-mode preservation. Actionlint, all twelve current shell syntax checks, unchanged workflow-program execution against the actual retained dev.20 release and four qualifier argument combinations pass. Evidence is under `.artifacts/workspace-agent-guidance/release-workflow-programs/` and `release-workflow-review.json`. Hosted execution remains unqualified. Current frozen dev.36 qualification continues with its explicit dev.4 Host predecessor and unchanged driver; the workflow correction and separate upgrade check do not alter those inputs. Later source-only presentation changes are tracked in [Workspace Agent working guidance](172-workspace-agent-guidance.md).

Both actual dev.20 Host extractions retain all 713 payload files, links and permission modes, including six executable files. The original offline-seed integrity verifier passes and the extracted Node starts as v24.19.0. `remote-predecessor-readiness.json` and `remote-predecessor-payload-comparison.json` record this additional preparation evidence; they do not establish Host startup or the subsequent SSH upgrade.

The original actual-SSH upgrade scenario now passes against the dev.20 Host extracted by the workflow program and the frozen dev.36 Host bundle. It installs the predecessor, rejects an incompatible candidate without changing seven reviewed profile files, rolls back a candidate activation failure, then upgrades after source repair while retaining the saved module, local plugin and profile asset. The single selected case passes in 168 seconds with no skips, the original six-minute deadline and normal shutdown/cleanup. Evidence is `.artifacts/workspace-agent-guidance/extracted-predecessor-ssh-upgrade/review.json`. This closes local execution coverage for the extracted predecessor; hosted CI, other platforms and complete candidate delivery remain open.

An empty `update_origin` leaves `ROVE_DESKTOP_UPDATE_ORIGIN` unset during packaging; an explicit nonempty value is exported for the existing feed validator. The workflow clears any inherited value first. Both branches pass local execution checks against that validator. The current workflow passes actionlint and all twelve shell syntax checks. Hosted execution remains unqualified.

The optional `window_previous_tag` selects a published predecessor for the actual two-window automatic-upgrade journeys. It requires `update_origin` before setup begins. If it equals `previous_tag`, the workflow reuses that downloaded release; otherwise it downloads a separate bundle. The existing release verifier checks the exact tag and asset integrity, and the workflow requires Linux x64 plus an update feed. It copies the verified AppImage into an owned execution directory, restores executable permissions and passes that copy to `--window-predecessor`, preserving the received bundle. Choosing a tag does not establish that it supports multiple windows; the actual upgrade journeys must pass. Omitting this input leaves the report without that additional coverage. The publication workflow does not select this automatic-update path.

The multiwindow workflow change passes actionlint, all eleven current Linux-job shell syntax checks and local execution of the configuration branches, the actual retained alpha.8 bundle verifier, wrong-tag and missing-feed refusal, shared/separate download selection and all four predecessor argument combinations. Download/launcher branch checks use local command recorders and make no network calls. Evidence is `.artifacts/agent-sidebar-release/workflow-multiwindow/checks.json`; this qualifies the workflow programs locally, not hosted execution or a new executable-upgrade run.

The subsequent executable-copy check reproduces `EACCES` with the actual alpha.8 AppImage received as mode `0644`. The final workflow validates that bundle, creates a `0755` copy with the same SHA-256 and successfully reads its AppImage runtime version through `--appimage-version`; the original remains `0644` with unchanged bytes. Invalid tag/feed branches produce no executable or output path. Final actionlint, shell syntax and all selection/argument checks pass again. Evidence is under `workflow-multiwindow/executable-copy/`. This native runtime-entry check does not launch Electron or qualify the later replacement/relaunch journey.

`release-publish.yml` runs on `v*` tag pushes or manual dispatch from the exact
`v<version>` tag. An identity job rejects mismatches before starting Linux
qualification and native macOS arm64/x64 packaging in parallel. The macOS jobs
use the `release-macos` environment's Developer ID and notarization secrets and
retain the original signing hooks. They smoke-test the delivered ZIP application
with a real terminal and profile restart. A separate `release-publish` environment
job downloads all three targets and the Linux-qualified SDK, rechecks
source/tag/integrity and publishes a GitHub Release without rebuilding. Target
metadata is prefixed, identical shared SDK files are deduplicated, and a global
`SHA256SUMS` covers every asset. A combined `release-manifest.json` retains the
existing SDK discovery format and URL. Conflicting bytes or incomplete targets fail.
Each flattened bundle is reconstructed through the original verifier before
upload. The predecessor downloader also reconstructs Linux inventories and
retains compatibility with earlier single-target releases. Asset upload completes
while the release is a draft; only then does the job make it public. Existing
releases are not overwritten. A failed upload leaves a draft for maintainer
review. [GitHub Releases](../docs/github-releases.md) records setup, secrets,
commands and verification scope.

Configure the GitHub environment's tag restrictions and reviewer policy in the selected repository. The workflow grants write access only to the publication job. A downloaded workflow artifact does not preserve AppImage executable permissions; end users run `chmod +x`, and qualification uses an executable copy of a downloaded predecessor without modifying its bundle.

The initial publication workflow deliberately produces manual-download builds. GitHub Release assets do not supply the original generic updater's `/rove/desktop/linux-x64/` feed. A production update origin and its deployment need their own configured destination and qualification; no placeholder domain is shipped through this publication workflow.

For a first public release, leave `previous_tag` empty; its report explicitly has no predecessor upgrade coverage. Subsequent releases should name the supported predecessor. Release manifests and all their assets must remain available together. Authors obtain the matching `rove-create-plugin-<version>.tgz` from the same release; npm publication and automatic SDK discovery remain separate work.

## Local qualification status

Public delivery is blocked on the publisher repository and environment. The
root checkout has no remote or commit, and the qualified local manual-release
manifest has `sourceRevision: null`. The actual publication identity command
refuses this checkout because it is not an exact version-tag dispatch. The
existing bundle must not acquire an invented source revision or a claimed public
URL. After selecting the destination, prepare the public source/tag and use the
existing hosted qualification/publication workflow with real provenance.
`.artifacts/product-completion-audit-dev40/delivery-blocker-review.json` retains
the current-state check and links the completed local evidence. Native platform
jobs, signing and upgrades additionally require the publisher's native environment.

The prepared default is dev.40; dev.20 is retained for local rollback. Both complete dev.40 release variants, twelve selected-cloud source/AppImage journeys, a normal independent Git clone build and four matching Orca terminal checks pass. See [dev.40 readiness and promotion](176-sdk-release-discovery.md#independent-git-build-accessibility-and-local-default). The following dev.20 result remains historical. Both complete Linux commands pass in [Native Request lifetime](155-native-request-lifetime.md): 142 desktop cases for configured updates and 139 for manual downloads, with matching SDK and remote Host upgrades and actual automatic replacement. Frozen dev.39 also passes both complete local variants, totaling 350 desktop cases and 778 reviewed screenshots, plus the three original thirty-minute workloads. Its separate [installed-entry follow-up](177-installed-desktop-entry.md) passes seven corrected cases with fourteen launch receipts and eleven reviewed screenshots. [SDK release discovery](176-sdk-release-discovery.md) qualifies the dev.40 build/runtime/SDK and independent downloaded-archive author upgrade. Its independent source build and exact runtime/SDK archive comparison also pass. Both matching packaging variants and complete native release reviews now pass; the original supervisor and observer have exited. The selected cloud model passes twelve source/AppImage module journeys. Public delivery and broader model/task quality remain open.

The earlier alpha.9 checkpoint passed both complete Linux commands in [Agent sidebar and directory correction release](122-agent-sidebar-release.md): 75 desktop cases for manual downloads and 78 for configured updates, together with exact archive contents and independent SDK creation/alpha.8-to-alpha.9 upgrades. Actual configured AppImage replacement/relaunch covers default/custom profiles and one/two windows. The original failures and alpha.8 predecessor remain retained. Its reports are `.artifacts/agent-sidebar-release/manual-qualification-corrected/qualification.json` and `qualification-resize-corrected/qualification.json`.

The following paragraphs retain earlier qualification checkpoints and their original failures. They do not change the current prepared default or successor status above.

The earlier alpha.8 manual-download run passes content comparison, SDK consumption/upgrades, 13 source and 16 managed Electron cases. Its portable stage fails the actual release-upgrade case: after a package transaction and restart, the shell's `pwd` is the installed profile instead of the project. The complete command exits with one portable failure and 15 passes; its actual AppImage stage is not reached. [Terminal directory restoration](76-terminal-directory-restoration.md#exec-transition-correction-in-progress) records the reproduced observation race, source correction and subsequent successor evidence. Original artifacts and the failure profile remain retained. That earlier manual-download candidate remains unqualified.

The complete configured `alpha.8` Linux qualifier passes in [Workspace windows release](120-workspace-windows-release.md): content comparison, exact SDK consumption/upgrade, 13 source, 16 managed, 16 portable, 13 AppImage and four actual AppImage replacement/relaunch cases. Both the qualified alpha.7 predecessor and separate two-window development predecessor pass default/custom-profile upgrades. That run promoted alpha.8 at its historical checkpoint; the subsequently qualified alpha.9 default above includes the directory correction, and all predecessors remain retained. Public delivery, signing, hosted CI and native macOS/Windows remain unqualified.

The earlier alpha.7 manual-download package and its failures below remain historical evidence. It contains 232 packages, 5,468 packed non-manifest files and 255 seed entries. Its complete 802-file portable archive matches its unpacked application; its configured counterpart had one additional update configuration file. The matching retained SDK archive is unchanged.

Ten release-integrity cases, release test compilation, actionlint 1.7.11, workflow shell syntax and API/import/shell gates pass. The first complete command passes the exact SDK upgrade, one source and three managed Electron scenarios. Portable deletion, legacy-data migration and the manual-update message also pass. A separate sequential run passes actual AppImage startup and deletion. Native screenshots and dialog receipts were inspected.

The first command correctly reports failure: cold local-package installation and the portable upgrade's predecessor installation exceeded their 180-second test assertions. One had already advanced to the original workspace health check. A focused retry with 300 seconds also failed; retained diagnostics show the original 753-entry lockfile policy check, repeated 10–45-second npm metadata requests and network retries, with dependency resolution still progressing. No successful installation is inferred from progress alone.

The two cold-install assertions now allow 600 seconds, with enclosing scenario budgets adjusted accordingly. Tests record successful install duration/output and capture package output/windows on failure. Application installer commands, network retries, authorization, policy checks and transaction ownership are unchanged. The subsequent complete command used the explicit predecessor tag. The earlier failed command and focused retry remain retained. The manual-download release is **not yet fully qualified**; workflow syntax validation is not a hosted CI run or a public release.

The subsequent run passes the exact SDK, source deletion and all three managed scenarios, including a 12.1-minute actual release-upgrade/recovery journey. Its relocated portable cold installation still exceeds 600 seconds: retained output records successful completion of the 753-entry policy check, repeated metadata timeouts, a 191-second registry request and resolution still progressing at the deadline. Portable deletion, legacy-data migration and the manual-update workflow pass. The portable upgrade installs its predecessor plugin in 445.4 seconds, then exceeds a separate 120-second assertion while the candidate is still checking its runtime after a 108.1-second registry policy check; the expected fixture rejection is not observed. The command finishes with three portable passes and two failures, so its AppImage stage is not reached. The run cannot qualify the complete release, and the cold-install deadline has not been increased again. Read-only live observation and failure diagnostics are retained under `manual-qualification-final/evidence/`.

Evidence is under `.artifacts/release-delivery/`, including `checkpoint.json`, the first `manual-qualification/qualification.json`, `package-retry/` diagnostics, the independent `appimage.log`, and the subsequent `manual-qualification-final/` run. The two application archive hashes are `786c55149eb217f5b80dc750e30fa28e17f0b78140f28d811dbc2d2da18040b8` (AppImage) and `a45e7b201ee4a6b7e411c162d5aee163b16eae2d1b3301788082d65a667b4bd9` (portable). The SDK hash remains `6749d1f4076f8ea5b7f1bef6454ff4fc70887e0aafd004b2362efff5bd905a11`.

A focused retry of the relocated portable scenario passes with no competing package or network jobs and unchanged installer commands, policy and 600-second installation / 180-second removal assertions. Installation takes 493,682 ms; the complete startup, retained-work, plugin interaction and removal scenario takes approximately 10.8 minutes. Its npm output still contains slow requests and retries, so this success does not establish acceptable installation performance. Evidence and a scoped result are retained under `cold-install-isolated/`. The earlier full-command failure remains authoritative for that run.

The separate isolated upgrade retry fails during the predecessor's local-package installation at the unchanged 600-second deadline. Its 753-entry policy check completes in 4m 22.7s, followed by continuing metadata retries and dependency resolution. The candidate never starts, so this run provides no new candidate rejection or recovery evidence. Its terminal result and diagnostics are retained under `candidate-startup-isolated/`; no qualification process remains running.

### Registry timing investigation

A sequential public `scheduler` metadata probe receives HTTP 200 headers in 3.4 seconds but times out while reading the full metadata body at 60 seconds. The abbreviated representation completes in 20.9 seconds. This is evidence of slow body transfer for a package in the failed installations, not evidence that abbreviated metadata can replace the full representation required by the original supply-chain policy.

The bundled pnpm 11.7.0 reproduces retry error code `23` against a local server that deliberately withholds either response headers or the end of the JSON body. Both cases issue a retry and terminate with an explicit timeout; the latter surfaces as `ERR_PNPM_BROKEN_METADATA_JSON`. Code `23` alone does not establish a disk-write failure. The successful diagnostic uses typed `install`/`add` options; the earlier `view` option and private-npmrc attempts did not exercise the intended timeout and remain retained as failed diagnostics. These test-only short deadlines do not change the application installer. Scripts, raw logs and results are under `network-diagnostics/`.

Four sequential cold metadata-resolution runs compare the bundled pnpm's default network concurrency with `--network-concurrency=8` in default/8/8/default order. They resolve the same pinned React/Lexical package subset with independent private stores and caches, retaining default metadata, supply-chain, timeout and retry policies. All four succeed and produce the same lockfile digest. Default runs take 120.2 and 168.1 seconds with one retry each; the lower-concurrency runs take 326.5 seconds with four retries and 70.5 seconds without retries. This sample shows substantial variability and no dependable improvement from lowering concurrency, so the application default remains unchanged. It does not exercise the complete desktop transaction or its 753-entry lockfile check; that check also has an independent original pnpm concurrency limit. Evidence is `network-diagnostics/concurrency/`.

The subsequent [workspace-window release](120-workspace-windows-release.md) passes the complete expanded command, including package/core scenarios in both packaged stages. Its portable cold-profile plugin installation takes 32,106 ms and its candidate-startup recovery passes, with unchanged installer policies and deadlines. Earlier timing failures remain retained. This one successful configured Linux run does not guarantee performance across network conditions or qualify the separate manual-download publication workflow.

The full [product completion plan](09-product-completion.md) remains active, including public delivery, signing, real-model quality, broader plugin compatibility and other-platform support.
