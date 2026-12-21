# UI overhaul validation and completion

Companion to [the plan](183-ui-overhaul-plan.md) and
[surface inventory](183-ui-overhaul-inventory.md). This remains the full acceptance
plan. The [implementation checkpoint](184-ui-overhaul-foundation.md#verification)
records the focused tests already run, evidence correction and outstanding matrix.
The [content/dialog checkpoint](185-ui-content-and-dialogs.md) adds the next pass.
Items below are requirements, not an assertion that every check has passed.

## Evidence ledger

For each S01–S30 surface, retain: source owner, trigger, implementation slice,
build/source identity, carrier/platform, appearance, window dimensions and scale,
fixture data, applicable states, test result, screenshot paths, visual review,
remaining issues and final disposition. Store new evidence under a new
`.artifacts/ui-overhaul/` run directory; never overwrite the retained redesign,
visual-language, startup or release evidence.

Use `planned → implemented → verified` for actual progress. `Blocked` requires
a concrete dependency; `not applicable` requires a reason. A missing screenshot
or untested platform must remain visible in the ledger. The source inventory
counts and Slot count are a baseline to reconcile, not a permanent hardcoded
assertion that prevents adding features.

## Reusable regression groups

Paths in this table are existing entry tests under `tests/`. Shared `*-scenarios.ts`
fixtures are the preferred place for behavior reused across carriers. This table
selects relevant coverage; it does not require running all historical suites
after each cosmetic edit.

| Group | Surfaces | Existing tests to reuse | Additional acceptance needed |
| --- | --- | --- | --- |
| V01 — Appearance and startup | S01–S03/S21/S29 | `slots-theme-desktop.spec.ts`, `startup-feedback-desktop.spec.ts`, `startup-feedback-managed.spec.ts`, `client-packages-desktop.spec.ts` | New-profile dark on a light OS; explicit Light/Dark/System before first paint; Appearance selection during boot; retained custom theme/override precedence; same contract in secondary windows. |
| V02 — Workbench, layouts, windows | S04–S06 | `workbench-desktop.spec.ts`, `workspace-layout-desktop.spec.ts`, `workspace-navigation-desktop.spec.ts`, `workspace-windows-desktop.spec.ts`, `workspace-window-restoration-desktop.spec.ts`, `layout-composition-desktop.spec.ts`, `terminal-startup-desktop.spec.ts` | Same realistic workspace in both themes; narrow/low-height/zoom; keyboard docking; active-pane focus; original frame replacement; Agent hidden with work pending. |
| V03 — Terminal | S07/S08/S21 | `terminal-preferences-desktop.spec.ts`, `terminal-contrast-desktop.spec.ts`, `terminal-output-desktop.spec.ts`, `terminal-directory-desktop.spec.ts`, `terminal-reconnection-desktop.spec.ts`, `terminal-context-desktop.spec.ts`, `terminal-commands-desktop.spec.ts`, `terminal-throughput-desktop.spec.ts` | Selection/search/cursor against new palette; no PTY recreation on theme/font change; font fallback, CJK/IME and narrow panes; output throughput comparison. |
| V04 — Agent and decisions | S09/S10/S12 | `agent-sidebar-desktop.spec.ts`, `permissions-desktop.spec.ts`, `user-questions-desktop.spec.ts`, `agent-presets-desktop.spec.ts`, `queued-input-desktop.spec.ts`, `planning-desktop.spec.ts` | Streaming/error/queue states at narrow widths; keyboard/focus through original approvals; required decisions visible with Agent collapsed; no accidental consent from Enter/Escape changes. |
| V05 — Rich conversation and tools | S10/S11/S13 | `chat-composition-desktop.spec.ts`, `attachments-desktop.spec.ts`, `terminal-input-desktop.spec.ts`, `skills-live-desktop.spec.ts`, `compaction-desktop.spec.ts`, `schedule-desktop.spec.ts`, `workflows-desktop.spec.ts` | Long Markdown/tables/code/math, tool diffs and generic errors; image lightbox/drop overlay; menu portals and tooltips; labels and semantic colors on new surfaces. |
| V06 — Child/history/search | S14/S15 | `subagents-desktop.spec.ts`, `subagent-images-desktop.spec.ts`, `subagent-files-desktop.spec.ts`, `subagent-terminal-desktop.spec.ts`, `session-search-desktop.spec.ts`, `conversation-events-desktop.spec.ts`, `child-conversation-search-desktop.spec.ts`, `conversation-deletion-desktop.spec.ts` | Theme/focus retained across parent/child and event-detail dialogs; long/empty/error results; deletion scope and pending drafts remain clear. |
| V07 — Modules and authoring | S16–S18/S30 | `module-manager-desktop.spec.ts`, `module-recovery-desktop.spec.ts`, `module-startup-desktop.spec.ts`, `module-export-desktop.spec.ts`, `plugin-hmr-desktop.spec.ts`, `plugin-status-desktop.spec.ts`, `plugin-authoring-desktop.spec.ts`, `cordis-ui-composition-desktop.spec.ts` | Complete author/use/save/restart journey; equal theme quality in built-in and generated views; scoped custom styles; old view withdrawal, failed HMR and recovery; lifecycle actions remain distinct. |
| V08 — Files and content | S19/S20 | `file-workflows-desktop.spec.ts`, `remote-file-download-desktop.spec.ts`, `remote-module-export-desktop.spec.ts` | Every preview format, unavailable/large/changed content, viewer controls, local/remote download failure; opaque preview remains isolated and document colors remain authentic. |
| V09 — Settings and diagnostics | S21–S24 | `provider-settings-desktop.spec.ts`, `models-desktop.spec.ts`, `model-migration-desktop.spec.ts`, `plugin-settings-desktop.spec.ts`, `diagnostics-desktop.spec.ts`, `terminal-preferences-desktop.spec.ts` | General/Terminal/Models/Plugins/Diagnostics in both themes; deep schema fields; custom endpoint/protocol/env credential states; errors, reset/migration and focus return. |
| V10 — Management and startup recovery | S02/S03/S25/S27/S28 | `package-progress-managed.spec.ts`, `local-archives-managed.spec.ts`, `core-profile-desktop.spec.ts`, `application-data-desktop.spec.ts`, `renderer-recovery-initial-desktop.spec.ts`, `renderer-recovery-desktop.spec.ts`, `desktop-updates-desktop.spec.ts` | Theme in the independently loaded manager; invalid YAML/conflict/discard; busy/quit; recovery before Client initialization; early renderer crash; update/installation failures remain actionable. |
| V11 — Remote ownership | S05/S19/S25/S26/S28 | `remote-workspaces-desktop.spec.ts`, `ssh-connections-desktop.spec.ts`, `ssh-project-desktop.spec.ts`, `remote-saved-connections-desktop.spec.ts`, `remote-plugin-management-desktop.spec.ts`, `remote-plugin-startup-repair-desktop.spec.ts`, `remote-core-configuration-desktop.spec.ts`, `remote-management-closure-desktop.spec.ts`, `remote-client-crash-desktop.spec.ts` | Local and remote windows with different preferences; original remote ownership; sign-in/password prompts; reconnect/Host stop; management when Host is unavailable; no appearance cross-talk or lost drafts. |
| V12 — Accessibility and native delivery | All, especially S06–S08/S12/S28/S29 | `terminal-accessibility-desktop.spec.ts`, `screen-reader/terminal.spec.ts`; relevant `*-managed.spec.ts` and `*-packaged.spec.ts` counterparts | Manual keyboard/focus audit beyond terminal, sampled application screen-reader workflows, contrast/targets/forced colors, actual installed launch receipts when a matching candidate exists. |

Some suites explicitly begin in Light or use an initial screenshot named
`01-light.png`. Update their setup to select the intended appearance. Preserve
the real assertion; do not merely relabel screenshots or weaken it to accept
either theme. Change old action selectors only when the designed entry point
actually changes, retaining equivalent behavior coverage.

Before running a historical test, inspect its artifact paths. Several tests use
fixed `.artifacts/` destinations. Route new evidence to a fresh directory rather
than overwriting prior evaluations. Do not use commands such as
`test:desktop:managed` if they implicitly prepare/replace the frozen runtime;
invoke the existing test configuration against a deliberate temporary fixture.

## Appearance matrix

| Case | Expected result |
| --- | --- |
| New local profile, OS Light or Dark | Rove starts Dark from the first painted application content, including native loading and the original Client loader. |
| Saved Light / saved Dark | The explicit choice appears during startup and persists through theme settings, recovery and restart. |
| Saved System | Initial mode follows OS; OS changes propagate without recreating terminals or losing drafts. |
| Missing/invalid theme section | Original settings validation/recovery applies; the fallback is legible and uses the documented product default. No silent overwrite of unrelated settings. |
| Custom registered theme | Original theme semantics and token overrides work; stopping an override restores the prior theme; stopping a theme follows the original fallback lifecycle with Rove's default. |
| Local multiwindow | Shared local preference updates all applicable windows; panes and conversations retain independent state. |
| Remote windows | Each renderer adopts its original Host-backed preference. Connecting fallback and any one-time adoption are recorded. A disconnected Host cannot block local appearance or recovery controls. |
| Desktop Plugins | Local/remote target appearance updates through the existing native ownership; fallback remains usable before target theme availability. Reopening the manager reproduces the result. |
| Native chrome | Uses the documented process-wide local preference policy. Verify actual supported behavior on each platform; do not infer it from a renderer screenshot. |

Measure first content paint and the transition sequence, not just the final
`body[data-ds-dark-theme]` value. Reuse the native startup paint fixture and
capture intermediate native-loading/Client-loading/workbench states.

## States and interaction matrix

Every surface needs a normal and applicable failure/empty/loading state in both
Light and Dark. Every interactive control family needs default, hover, pressed,
keyboard-focus, selected and disabled examples. Forms also need invalid,
submitting, saved and conflict/error examples. Destructive/review flows need
cancel and completion. Mark genuinely inapplicable states explicitly.

Use full coverage for high-risk combinations: first paint × preference;
approval/question × hidden Agent × keyboard; theme switch × retained PTY/draft;
manager operation × failure/retry/close; remote disconnection × pending action.
Use representative pairwise coverage for ordinary content/size variants rather
than multiplying every state into an impractical full Cartesian product.

| Dimension | Required examples |
| --- | --- |
| Window geometry | Default 1440×900-class window; supported 980×620 minimum; restored window on a smaller work area; maximized/fullscreen; narrow Agent and terminal splits. Use actual content bounds in evidence. |
| Scaling and content size | 100%, 125%, 150% and 200% effective scale/zoom samples; configured conversation/terminal font bounds; mixed DPI when native hardware is available. Zoom and OS scaling are separate cases. |
| Content stress | Long project/plugin/model names, paths, messages, code, stack traces, Markdown tables, large lists and empty results. No essential control becomes unreachable. |
| Inputs | Pointer; keyboard only; CJK IME composition; paste/drop; text selection; shortcuts while a shell owns focus. Escape must respect IME composition. |
| Focus | Enter/Tab/Shift+Tab/arrow navigation, modal containment, nested menu/dialog dismissal, return to the correct trigger, divider focus, pane selection after asynchronous startup. |
| Lifecycle | Reload/reconnect/restart; provider withdrawal; original frame replacement; HMR failure/recovery; tab hide/move/close; Agent collapse; window close during admitted package work. |
| Accessibility preferences | Reduced motion; forced colors/high contrast where supported; screen-reader mode; enlarged text; distinguish state without color alone. |

## Visual and accessibility thresholds

- Ordinary UI text: at least 4.5:1 contrast; qualifying large text: 3:1. Retain
  the terminal's existing 4.5 default minimum text contrast and user override.
  Measure rendered foreground/background composites, including translucent
  selection and highlighted code, rather than comparing token strings alone.
- Essential control boundaries and state/focus indicators: 3:1 where required.
  Decorative separators may be quieter. Focus must be visible and never entirely
  hidden by sticky bars, overlays or clipping.
- Pointer targets: aim for at least 24×24 CSS px, or document an applicable WCAG
  spacing/equivalent/inline exception. Compact icon drawings can sit inside a
  larger hit area. Do not claim every 16px icon must be rendered at 24px.
- Modals have accessible names, initial focus, contained tab order and correct
  focus return. Busy operations retain their intentional cancellation guards;
  styling must not turn Escape into transaction cancellation.
- Status/alert announcements report meaningful changes without reading every
  terminal output chunk or repeated stream update. Sample settings, module
  review, required approval and recovery with a screen reader in addition to
  the existing terminal scenario.
- No unintended page-level horizontal scrolling. Code/terminal/data regions
  may scroll intentionally; modal headers, close actions and required decisions
  remain reachable with large text and short windows.
- User-authored documents, custom themes and arbitrary plugin content have
  stated boundaries. Sampled checks do not establish whole-application WCAG
  certification or universal third-party accessibility.

## Runtime and performance acceptance

Theme and layout changes must retain the same real PTY identity, shell state,
terminal output, module state and relevant drafts. Check retained data through
the existing shell/Client fixtures, not by mounting an unrelated replacement.
Provider/Slot withdrawal must retain original disposal and recovery behavior.

Reuse spec 182's uninstrumented source-launch procedure and keep native/Host/
Client/terminal phases separate. Compare multiple equivalent baseline/candidate
runs, record all observations and note system load. Investigate a repeatable
median regression above 10%; this is a review trigger, not a universal timing
guarantee on this shared machine. Keep diagnostic tracing results separate.

Reuse the terminal-throughput scenario for a substantial live output stream;
check render responsiveness, output integrity and input latency. Watch retained
subscriptions/observers after repeated theme changes and window/Slot teardown.
Do not add high-frequency JS animations, network font dependencies or whole-app
remounts to achieve the appearance. No full memory soak is required for a CSS-only
change unless new behavior or a measured regression justifies it.

## Build and provenance gates

For relevant implementation slices, run the existing desktop build/typecheck and
the integrity checks affected by the change:

```sh
pnpm desktop:build
pnpm --filter @rove/desktop typecheck
pnpm verify:harness
pnpm verify:slots
pnpm verify:api
pnpm verify:shell
```

Use focused behavioral tests and real Electron rendering for each slice. Add new
tests where behavior lacks coverage, especially first-paint appearance and
independent management windows. Do not add unit tests that only mirror CSS
declarations. Inspect selected rendered states even when behavioral tests pass.
Run broader integration once the slices are combined; repeat only for new changes,
failures or unresolved concerns.

Changed imported UI must be reproducible from the pinned source through the
existing import adapters. Verify consumed artifacts as well as source. A copied
hash without an actual reproducible adaptation is not sufficient. Check custom
theme override/disposal after changing any specificity or stylesheet order.

For P7 template/guidance changes, also run the affected module-authoring tests
and SDK/template tests (`pnpm test:sdk`) as applicable. Review the plain-JavaScript
focus-timer example and Host-published workspace-clock card in addition to TSX
examples. Retain the legacy SDK fixture and prove compatibility; do not update
historical author inputs to conceal a rendering or API regression.

## Carrier and release ledger

| Carrier | Acceptance boundary |
| --- | --- |
| Source Electron | Primary implementation acceptance; identify the built source and test fixtures. |
| Source shell with retained managed seed | Can validate the changed shell's installation/recovery paths in temporary profiles. Does not prove the seed contains new UI/theme/Host bytes. |
| Matching independently installed desktop | Required in a subsequent delivery task to validate secondary assets, early theme, package management and restart using the actual installed entry. |
| Matching portable and AppImage | Required before claiming release delivery: same UI/Host/SDK inputs, actual launch, upgrade/restart, recovery and multiwindow checks. |
| macOS / Windows | Native rendering, window chrome, keyboard conventions, dialogs, scale and package behavior require actual platform runs. Until then, list these checks as unqualified. |

Keep frozen runtimes, release candidates and historical evidence unchanged.
Use the existing release process for a later matching candidate when authorized;
do not promote an old candidate because source screenshots look correct.

## Definition of done

1. Every source file/package/Slot in the refreshed inventory has an assigned
   surface or a documented non-rendering/boundary disposition.
2. All first-party surface rows S01–S30 have implementation and applicable
   state/evidence records; none is silently left at its old visual treatment.
3. Dark default, saved preferences, native/Client handoff, xterm and secondary
   documents agree under the documented ownership policy.
4. Critical behavior and accessibility checks pass, with actual captures
   reviewed and remaining platform/content boundaries stated.
5. Generated module guidance/templates demonstrate the same design through
   existing APIs and preserve original authoring and approval instructions.
6. Source builds, provenance and affected regression suites pass without
   sacrificing startup/terminal behavior.
7. DESIGN.md, usage/setup guidance and screenshots match implemented entry points.
   Source completion and release/platform qualification are reported separately.
