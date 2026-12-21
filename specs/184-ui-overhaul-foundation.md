# Dark instrument UI: implementation checkpoint

Status: implemented in source on 2026-12-08, with focused Linux Electron
verification. This is the shared foundation and principal workflow pass of
[the overhaul plan](183-ui-overhaul-plan.md). The complete state matrix, matching
release delivery and macOS/Windows qualification remain open.

Follow-up: [content and dialog refinement](185-ui-content-and-dialogs.md) records
the next implementation pass, including original Modal/Settings focus scopes.
The results and open items below retain this foundation checkpoint's history.

## Result

Rove now defaults new profiles to Dark: neutral near-black work surfaces,
readable neutral text, compact controls and a restrained yellow-green signal.
Light remains a deliberately designed warm-neutral counterpart. Saved Light,
Dark and System preferences remain authoritative. The terminal and mounted
modules retain the main canvas; Agent conversations remain a companion.

The shared treatment reaches native workbench controls, original Harness
conversations and Settings, semantic tool/message roles, startup/recovery and
the independent Desktop Plugins document. It also reaches new module examples
and authoring guidance. It does not impose layout on user-created views or
rewrite shell colors, PDF pages, images or opaque HTML documents.

## Implementation and ownership

| Area | Implementation |
| --- | --- |
| Foundation | `scripts/import-harness-ui-foundation.css` is the canonical palette, typography and semantic-role input. The workbench consumes the same asset as `vendor/harness-desktop/renderer/rove-foundation.css`. Inline original ThemePresenter overrides retain precedence. |
| Dark default | The checked appearance import adapter updates the original shared preference and Appearance store, including source and consumed artifacts. No frame unconditionally sets Dark after a saved choice. |
| Early local appearance | `apps/desktop/electron/appearance.ts` registers the original ThemeSettingsSchema on the already-loaded FileSettingsProvider. Authenticated preload IPC reads memory before content paints. The original Client presenter then takes over. |
| Native and remote policy | Native chrome follows the local durable preference. Each renderer follows its own Host. A connecting remote window uses local appearance until the remote bootstrap is known. Desktop Plugins receives its target Client's theme snapshot, with local fallback. Snapshots are validated and released with their WebContents. |
| Cross-process settings | The original chokidar watcher now observes the canonical parent directory at depth zero, filtered to the settings file. Repeated atomic inode replacement otherwise stopped later updates. Validation, locking, debounce, refresh, persistence and disposal remain original. |
| Controls and content | Original Button/Input/Menu/Modal/Tooltip/HoverCard/Toast CSS receives compact geometry and neutral focus. Message bubbles use small corners; working text is steady. Composer action glyphs use a theme-aware foreground. Native dialogs, state labels and search controls share semantic roles. |
| Settings sizing | Original navigation and sections remain mounted. Narrow or zoomed windows use a horizontally scrollable navigation row; content retains its own scroll. |
| Composer menu | The compact empty composer lets the original @/slash menu extend above its outer scrollport. Draft text keeps its own scroller; active transcript scrolling is unchanged. |
| Terminal | Selection uses resolved opaque semantic colors accepted by xterm's canvas parser. Existing contrast, ANSI colors, fonts, search, cursor and PTY lifecycle remain original. |
| Modules | Runtime authoring guidance, the independent TSX/CSS Module template and plain-JavaScript focus-timer example describe/inherit the same tokens and scoped styles. Existing source review, approvals, save and lifecycle instructions remain intact. |

There is no additional model runtime, settings database, isolation engine,
component framework or network font dependency. System UI/mono stacks include
local CJK fallbacks; choosing and distributing another font is deferred until
actual target rendering warrants it. Existing wordmark and line icons remain.

The narrow upstream changes live in checked import adapters, with source,
emitted ESM/CSS, bundles, declarations when required, UPSTREAM notes and manifest
hashes updated together. The independent manager loads its bootstrap asset
through its unchanged self-only script CSP.

## Verification

Evidence root: `.artifacts/ui-overhaul/`. The build remains the source development
version `0.1.0-alpha.10-dev.40`; that number does not identify the older frozen
release as containing this UI. The pinned Harness source is
`b2e3b2a0125854567a4a5fcba75782e42fe84901`. Evidence is local and Git-ignored.
`source-receipt.json` records hashes for the changed integration inputs and
built desktop outputs.

| Check | Result and evidence |
| --- | --- |
| Desktop build and typecheck | Passed; `build.log`, `typecheck.log`. |
| Harness / Slot / API / shell integrity | Passed; `integrity-*.log`. 5,099 imported files, 71 Slot contracts and 8 shell integration source/license files verified. |
| Reproduction of new adapters | 38 adapted source/artifact paths reproduced from the retained pinned upstream build; `provenance.log`, `provenance.json`, `verify-adaptations.mjs`. Chat/composer stylesheet payloads are compared separately from earlier behavioral adapters. This is not a new whole-release rebuild claim. |
| Native appearance and handoff | Four new-profile/saved preference cases passed. A gated real Host exposes native loading, then reload frame samples check local appearance before Client takeover. `completed-appearance.log`, `completed/appearance/`; the earliest launch frame itself was not instrumented. |
| Independent remote appearance | Passed with two real Hosts and deterministic HTTP model configuration; local/remote themes, native local policy, retained drafts and PTY checked. `completed-appearance.log`. |
| Independent manager | Passed Light/Dark/System updates, retained YAML draft and reload in a temporary profile. `completed-manager.log`, `completed/manager/`. This uses the changed source shell with the retained managed seed, explicitly configured Dark; it does not qualify a matching new installed release. |
| Principal desktop workflows | 14 cases passed after correcting the actual menu bug and stale test entry points: workbench, theme/override disposal, approvals, questions, provider settings, diagnostics, files/previews, module management/recovery, startup, terminal preferences/contrast and two throughput scenarios. `acceptance-regression.log`, `final-regression.log`, `completed-regression.log`. Earlier failed runs remain visible; these logs must be read together. |
| Agent retention and ownership | Three scenarios passed: sidebar/editor/attachment/shell retention, hidden decisions, independent window drafts. `verified-regression.log`, `verified/agent-sidebar/`. The larger invocation was interrupted later; only its completed cases count. |
| Original settings / authoring unit coverage | Four tests passed, including alternating native/Host atomic writes. `unit.log`. |
| Independent SDK | Portable create, upgrade, build and legacy-fixture compatibility passed. `sdk.log`. Historical author input was retained. |
| Sizing and visual inspection | Workbench, module search/create/review, Settings, approvals, file picker and manager captures reviewed. Settings sampled at 100/125/150/200% Electron zoom with navigation, close and focus return. `controls/`, `controls-probe.mjs`. Native `capturePage` avoids Playwright cropping zoomed captures. These samples do not establish full application accessibility. |
| Palette contrast | 42 canonical opaque role pairs pass their 4.5:1 text / 3:1 control-edge thresholds; `palette-contrast.json`. This is a palette check, not the outstanding rendered-composite/control-state audit. |

The unique completed desktop coverage is 22 source scenarios plus one
source-shell/managed-seed manager scenario. No model inference or model download
was used. Fixture endpoint configuration does not change the approved cloud
provider for future real-model work.

Old test selectors were updated to the existing contextual entry points.
Disabled modules still expose a direct Enable action. The recovery fixture now
uses independent workspaces for its two crash points: rewriting an already
migrated legacy source correctly triggers data review and is not a valid setup
for an unrelated second crash. Application migration guards remain intact.

### Startup and throughput

Three sequential launches used a temporary workspace/profile, the actual source
entry, no preload instrumentation, no model requests and no simultaneous test
suite. Browser phase observation starts after Playwright obtains the window.
It is not an exact measurement of process-level first paint or Host readiness.

| Profile | Window observed | Native ready observed | Terminal ready observed |
| --- | ---: | ---: | ---: |
| Fresh | 512 ms | 3,313 ms | 4,518 ms |
| Existing | 518 ms | 3,338 ms | 4,534 ms |
| Existing, repeated | 517 ms | 3,277 ms | 4,429 ms |

See `startup-timing/timings.json` and `startup-probe.mjs`. These observations are
consistent with the prior startup checkpoint's approximate range, but there is
no same-session equivalent baseline to establish a percentage improvement or
regression. The terminal burst and simultaneous-stream scenarios passed under
the new palette; their data is in `acceptance/throughput/source/`.

## Surface disposition

All S01–S30 owners retain the original plan's assignment. “Applied” below means
the shared presentation or scoped rule exists, not that every combination of
state, theme, platform and scaling is verified. “Sampled” refers only to the
listed workflow; remaining acceptance is explicit.

| ID | Applied treatment and completed sample | Remaining acceptance |
| --- | --- | --- |
| S01 | Early Dark/saved appearance; native and Client loading sampled | OS-driven live transitions and earliest launch-frame instrumentation |
| S02 | Semantic installation/progress/recovery colors | Full install/update failure/retry/quit matrix |
| S03 | Semantic errors and recovery controls; slow Host handoff sampled | Dependency/renderer-crash recovery combinations |
| S04 | Shared frame, neutral navigation, semantic Agent attention; collapse/multiwindow sampled | Optional frame replacement and all global contributions |
| S05 | Shared workspace controls; local switching sampled by diagnostics | Long recents, restoration, smaller display and busy variants |
| S06 | Compact tabs/menus and 24px close targets; split/rename/save/add/close/reload sampled | Drag/keyboard docking and layout recovery combinations |
| S07 | Opaque xterm selection and shared foreground; contrast/preferences/throughput sampled | CJK/IME, font fallbacks and all selection/cursor combinations |
| S08 | Neutral terminal menus/search; buffer/shell retention sampled | Full history/evidence error and selection matrix |
| S09 | Compact original composer, semantic action glyphs, fixed @ menu; drafts sampled | Queue/steering/model-error/preset variants at narrow widths |
| S10 | Shared message/code roles, small bubbles and steady working text; approval transcripts sampled | Rich Markdown/table/math/image/streaming stress |
| S11 | Original tool views inherit semantic roles | Every specialized tool result/diff/error/trajectory state |
| S12 | Distinct attention/error roles; approval/question/hidden-Agent scenarios sampled | Full keyboard/IME/focus and refusal/cancellation combinations |
| S13 | Shared original primitives/tokens | Plans/goals/schedules/workflow state pass |
| S14 | Shared original conversation primitives/tokens | Child navigation, attachments, nested ownership states |
| S15 | Shared list/dialog/search roles; history references sampled | Event-detail, deletion, paging and cancellation states |
| S16 | Compact discovery/create/active/disabled views; management sampled | All templates, empty/filter/failed HMR variants |
| S17 | Shared review/code/dialog roles; source/recovery/save/restart sampled | Version/export/conflict/overwrite and long source variants |
| S18 | Original Cordis panel inherits shared roles; hidden approval and panel bounds sampled | All run/package failure and HMR states |
| S19 | Shared file/list/download controls; original file workflow sampled | Remote transfer/progress/cancel/retry variants |
| S20 | Shared viewer controls; code/Markdown/image/PDF/opaque HTML workflow sampled | Large/changed/deleted/unavailable documents; all Light variants |
| S21 | Dark default, responsive Settings and retained terminal preferences sampled | All reset/invalid/font bounds and OS transitions |
| S22 | Original provider/protocol/model forms sampled | Migration/error/credential variants and all geometry combinations |
| S23 | Original plugin/schema controls inherit tokens and compact primitives | Deep schemas, withdrawal and validation variants |
| S24 | Shared severity/log styles; live errors and recovery sampled | Full long/truncated/read-error/filter matrix |
| S25 | Shared independent manager assets and appearance; YAML draft/reload sampled | Remote-target manager, install/conflict/failure/close matrix |
| S26 | Connecting fallback and per-Host theme tested | SSH/sign-in/credential/cleanup/reconnect variants |
| S27 | Shared migration/review dialog styling | New visual pass over application-data decisions |
| S28 | Local native appearance projection; existing icon retained | Actual OS dialogs, native updates, mixed DPI, macOS/Windows |
| S29 | Original primitives and scoped native rules applied; menus/focus/zoom sampled | Full modal containment, keyboard, screen reader, forced colors and contrast audit |
| S30 | Authoring guidance, template and JS example updated; SDK/owned-theme lifecycle passed | Representative independently installed/generated view visual matrix |

## Remaining implementation passes

1. Complete the feature/state passes for rich Agent content, specialized tools,
   history/child conversations, deep plugin Settings and long module/file content.
2. Complete the recovery/remote/package-management matrix against the new assets.
3. Audit accessibility beyond the retained original behavior: original Modal and
   Settings currently do not provide a complete Tab containment implementation.
   Focus return in sampled menus/Settings passed; that is not a focus-trap claim.
   Also complete control-state composites, forced colors and screen-reader work.
4. Qualify matching installed/portable/AppImage builds through the existing
   release process, then supported native platforms. Frozen releases are not
   updated by this source checkpoint.

These items remain open in the plan's P2/P4–P8 gates. Shared CSS inheritance is
not evidence that the complete overhaul is finished.

## Evidence correction

An early invocation used historical fixed output paths. It overwrote the source
sidebar receipts under `.artifacts/agent-sidebar/source/`,
`.artifacts/rove-diagnostics.png`, and historical file-workflow failure output.
The exact earlier receipts at those paths could not be recovered. A copy of the
new sidebar results is retained under `interrupted/agent-sidebar/`, and
`artifact-routing-note.md` identifies the scope. Those paths must not be cited as
prior-build evidence. Subsequent scenarios use `test.info().outputPath()` or an
explicit overhaul output directory. Other retained visual evidence, managed and
packaged release evidence, frozen inputs and `.desktop-build/runtime` were not
changed.
