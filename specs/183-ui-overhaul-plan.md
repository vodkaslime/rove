# Systematic UI overhaul

Status: implementation in progress. Repository research and the shared
foundation/principal workflow pass were completed on 2026-12-08. See the
[implementation checkpoint](184-ui-overhaul-foundation.md) for changes,
completed checks and remaining gates. The [content/dialog pass](185-ui-content-and-dialogs.md)
continues implementation; the full plan is not yet complete.

## Outcome

Give Rove a coherent, recognizable interface for a terminal-first, extensible
workspace. New profiles default to dark. Terminals, Agent conversations,
user-created tools, Settings, recovery and secondary windows share the same
visual rules. Keep the existing freedom to create, arrange, save, replace and
remove modules for any developer task.

The direction is technical minimalism with the precision of an instrument:
neutral near-black surfaces, readable typography, compact controls and a scarce
signal accent. The yellow-green accent from the
[visual research](../docs/visual-direction-research.md) is now implemented and
reviewed in workbench, approval and Settings samples. Dark default and coherent
presentation are requirements; an exact accent hex is not.

This plan extends [workbench design](180-workbench-design.md),
[visual language](181-visual-language.md) and [startup cost](182-startup-cost.md).
Their historical results remain unchanged. `DESIGN.md` describes the implemented
interface until the corresponding changes have shipped in source.

## Coverage and evidence

The static inventory contains 36 Rove-owned TSX/CSS/HTML files, 39 imported
Harness UI package directories containing 315 TSX/CSS source files, and 71
generated Slot contracts. These are implementation inventories, not counts of
screens or claims that every state has been visually checked.

Use three linked deliverables:

1. This plan: scope, architecture, sequence, dependencies and completion gates.
2. [Surface inventory](183-ui-overhaul-inventory.md): entry points, source owners,
   feature states and explicit treatment of every discovered presentation file
   and original UI package.
3. [Validation plan](183-ui-overhaul-validation.md): existing regression suites,
   new coverage, interaction/theme matrix and evidence requirements.

Research artifacts are in `.artifacts/ui-overhaul-research/`, including the
complete source and Slot inventories. Prior visual references remain in
`.artifacts/design-research/`; prior product evidence is preserved.

Completeness means that every discovered first-party surface, imported feature
surface and native window has a disposition, a state checklist and an acceptance
record. New or conditionally loaded contributions must enter that inventory.
Arbitrary third-party content cannot be exhaustively enumerated in advance.

## Repository findings that shape the work

| Finding | Consequence |
| --- | --- |
| `styles.css` has 457 lines and `workbench.css` has 361; the latter includes 15 class-fragment selectors and two `!important` uses. | Separate foundation tokens, shared controls and scoped compatibility rules. Review each brittle selector against the pinned upstream markup. Do not add another blanket override sheet. |
| Theme preference defaults to `system`; native base CSS is light until the original presenter runs. | Change the product default and native first paint together. Changing only the Settings default leaves a light flash. |
| `createDesktopModels()` initializes the original FileSettingsProvider before local windows/Host startup. | Reuse that provider and the original theme schema for early local appearance. Avoid a second file parser or competing theme store. |
| Terminal background/foreground/cursor use semantic tokens, but selection uses fixed blue RGBA values. | Include the live xterm surface, search decorations, ANSI output and user preferences in theme acceptance. |
| Desktop Plugins loads a separate HTML/CSS document using system colors and its own controls. | It needs explicit theme delivery and shared styling assets. Main-window CSS cannot reach it. |
| Settings, conversations, questions, approvals and file previews are original Harness contributions. | Retain their components and stores. Prefer semantic tokens, existing props/slots and narrow adapters. |
| Local and remote workspace windows share renderer code but have different Host ownership; Electron native theme is process-wide. | Define native chrome policy explicitly and verify multiple Hosts with different saved appearances. Avoid windows competing to set global appearance. |
| HTML document previews use an opaque script-enabled iframe; other documents include code, Markdown, images and PDF. | Style the application viewer and controls; preserve document rendering and sandbox boundaries. |
| Module authoring exists as runtime guidance and an independent plugin template/SDK. | Carry the design contract into generated tools and author examples, not only built-in screens. |

Literal-color counts are review leads, not automatic defects: palette declarations,
terminal ANSI colors, document content and third-party examples need different
treatment. The full audit is recorded in `source-inventory.json`.

## Product and interaction contract

- Main content is a freely arranged set of terminals and module views. The
  Agent remains a resizable/collapsible companion. Remote or cluster work is one
  supported use case, not the defining navigation model.
- Keep the existing hierarchy: workspace actions in the header; pane actions on
  their own pane; low-frequency module details in their existing disclosures;
  model/provider setup in the original Settings surface.
- Preserve the distinction between closing a view, stopping a plugin, disabling
  startup and uninstalling a package. Destructive actions keep clear scope and
  original confirmation/review behavior.
- State changes remain honest: waiting for a provider, approval required,
  disconnected, running, cancelling, failed and completed are distinguishable.
  Quiet presentation must not hide required input or failed activation.
- Preserve PTYs, drafts, selected conversations, tab identities, explicit layout
  saving and pending requests through theme changes and layout changes.
- Keep the terminal font, cursor, contrast and scrollback preferences functional.
  A palette refresh does not rewrite shell-generated content or user settings.
- Reuse Harness providers, Cordis ownership, original approval, questions,
  execution, HMR, package transactions and lifecycle. This work adds no agent
  runtime, isolation scheme or replacement component framework.

## Theme and styling architecture

### One appearance authority

Use the original `ui-theme` schema, ThemeRuntime, bootstrap injection and
ThemePresenter. Implement Rove's dark default through a checked import adaptation
covering original source and consumed build artifacts. Audit hardcoded initial
selection values, including the appearance row store, as well as the shared
default. Existing explicit Light, Dark or System preferences remain intact.
Do not call `setTheme('dark')` unconditionally when a frame mounts.

For local startup, obtain the preference from the already initialized original
native settings provider before first content paint, register/read the original
theme schema, and deliver an allowlisted appearance snapshot through existing
native boot/preload ownership. Verify the original provider's cross-process
notification behavior before relying on live updates. The Client then adopts
the original Host bootstrap and becomes the existing presenter owner. Early
appearance is a projection of the durable preference, not another preference.

For a remote window, use a previously observed window appearance only if the
existing window/connection state can provide it without duplicating preference
ownership; otherwise use the local application appearance while connecting.
Adopt the remote Host's original theme as soon as its bootstrap is available.
Keep the remote theme scope unchanged. Label and test the expected one-time
transition when the remote preference is not knowable before connection.

Electron `nativeTheme.themeSource` is process-wide: native chrome follows the
local application's durable preference, while each renderer retains its Host's
theme. Desktop Plugins follows its target Host once known and falls back to local
appearance during failure/recovery. Verify OS-specific behavior rather than
assuming CSS controls native dialogs. All subscriptions end with their existing
window/plugin owners. Theme recovery must not wait on model discovery or a
network request before showing useful feedback.

### One visual vocabulary, multiple presentation documents

Extract the existing palette into a small static foundation stylesheet consumed
by the native renderer and Desktop Plugins. Map it to existing `--dsw-*` aliases;
keep original custom-theme/override precedence. Separate semantic roles for
canvas, panel, overlay, primary/supporting text, control edges, focus, selection,
brand, success, warning, failure and required attention. A decorative divider
must not double as the only focus indicator.

Keep feature layout styles close to their existing owners. A shared control
layer may standardize native buttons, fields, disclosures, tables and dialogs,
but must not replace the original Menu or settings/conversation mechanisms.
Scope broad element selectors so a third-party view or document is not forcibly
restyled. Portals require an owner marker or supported primitive styling, since
they can leave the workbench subtree.

For upstream adaptations: prefer aliases and supported component/slot contracts;
use checked, narrow source changes when a stable presentation hook is needed.
Keep source, emitted ESM, Client bundles, declarations when relevant, import
scripts, `UPSTREAM.md` and `vendor/harness-import.json` consistent. Regenerate the
Slot catalog when declared input locations change; do not hand-edit catalog data.

### Typography, controls and identity

Evaluate the existing system stack against a locally bundled UI sans/mono pair
using actual Linux rendering, CJK input, symbols and fallback fonts. Bundle only
fonts that materially improve the result, with their licenses; startup must work
offline and without remote font fetches. Keep 12–13px chrome and readable
conversation/terminal content as the starting point, with existing user scaling.

Retain the current compact chrome rhythm unless rendered content demonstrates a
problem. Use single separators, small consistent radii, clear neutral focus,
tabular numerals and a restrained active-context marker. Distinguish brand accent
from semantic status using text/shape as well as color. Review the wordmark,
window icon and empty states together; retain the existing icon vocabulary where
it fits. New branding assets, if adopted, must update source and derived assets.

## Implementation sequence

Each slice produces reviewable application screens and targeted verification.
Use existing components and tests; this is not a new design-system product.

| Slice | Work and dependencies | Concrete deliverable / exit gate |
| --- | --- | --- |
| P0 — Baseline and direction | Start with the inventory in this research. Capture realistic workbench, Settings, review, remote and recovery states. Compare neutral-dark/current-accent and neutral-dark/signal-accent treatments on the same content. | A selected visual treatment, state/evidence ledger, source/Slot ownership reconciliation, and reproducible baseline. Static discovery is done; full rendered baseline remains. |
| P1 — Appearance foundation | Depends on P0. Implement default-dark, early local settings projection, Client handoff, secondary-window propagation, semantic tokens and terminal selection. Set the native/remote policy above. | Fresh and saved Light/Dark/System startup passes; no unintended light flash locally; theme overrides and disposal still work; actual startup timing recorded. |
| P2 — Shared controls and state | Depends on P1. Unify fields, menus, dialogs, buttons, labels, disclosures, status/error/loading presentation, typography and icons. Document every retained compatibility selector. | A rendered control/state fixture plus real menus/dialogs, with focus containment/return, contrast, hit targets and reduced motion checked. |
| P3 — Workbench and terminals | Depends on P2. Apply to frame, project identity, tabs, layout actions, splitters, empty panes, search, command history and live terminal controls. | Terminal-only and full compositions work; pane actions target correctly; layouts and live shells survive theme changes, resize, docking, collapse and page reconnection. |
| P4 — Agent and conversation tools | Depends on P2/P3. Cover parent/child conversations, rich messages, tool results, composer, attachments, model/preset/permission menus, approvals/questions, plans/goals/schedules/workflows, history and event search. | Long and streaming content, pending decisions with Agent hidden, model errors, queue/cancel, child navigation and deletion review remain usable. |
| P5 — Modules, files and Settings | Depends on P2/P3; review alongside P4. Cover creation, source/draft review, save/startup/version/export flows, live views, files/previews, General/Terminal/Models/Plugins/Diagnostics and saved-profile migration. | A complete create → review → use → arrange → save → restart workflow, theme-aware file/Settings surfaces, and readable errors/empty states. |
| P6 — Secondary and recovery surfaces | Depends on P1/P2. Cover Desktop Plugins, core YAML editor, managed install/update, remote HTTP/SSH/sign-in, reconnection, downloads, data migration, crash recovery, native menus/dialogs and multiwindow behavior. | Source shell and temporary managed profiles exercise success/failure/retry/closure; two Hosts cannot corrupt one another's appearance or drafts. OS-owned surfaces have recorded platform limits. |
| P7 — Module author experience | Depends on P2/P5. Update template/example CSS, runtime authoring guidance and SDK design references using existing slots, styles and Theme APIs. | Representative terminal-adjacent tools inherit the design, preserve scoped custom styling, and cleanly withdraw/recover; full existing authoring instructions remain intact. |
| P8 — Integrated acceptance and delivery handoff | Depends on P3–P7. Reconcile every inventory row, execute the validation matrix, inspect actual captures and compare performance. Update DESIGN, usage and screenshots. | No unassigned/incomplete first-party surface; evidence identifies the exact build and carrier. Source completion is separate from a future matching release qualification. |

P4–P7 may be separate change sets after their prerequisites. Shared theme/control
changes must land first so feature passes do not independently invent tokens.
Implement the native shell and Client handoff together when they share appearance
requirements; avoid a temporary product state with conflicting defaults.

## Review and acceptance policy

For every surface record: source owner, user entry point, applicable states,
changed files, targeted test result, screenshot evidence, reviewer notes and
status (`planned`, `implemented`, `verified`, `blocked`, or `not applicable` with
reason). Track source, managed, portable/AppImage and other native platforms
separately. No row becomes verified from a stylesheet inspection alone.

Required cross-cutting checks:

- Light, Dark, System and user/plugin override precedence, including first paint.
- Keyboard, pointer, IME, focus visibility/return, screen-reader semantics,
  content scaling, narrow windows and multiple windows.
- Empty, loading, normal, long/overflow, hover, focus, selected, disabled, pending,
  failed/retry and destructive-review states where applicable.
- Preserved shell/process/draft/plugin state and no new activation/network work
  introduced to display the UI.
- No regression in the startup improvement from spec 182 or terminal throughput;
  compare equivalent uninstrumented runs and retain timing variation honestly.

The [validation plan](183-ui-overhaul-validation.md) sets concrete checks and
names reusable test suites. Use deterministic Agent fixtures for UI work. Any
future real-model authoring evaluation must use the selected cloud configuration
in AGENTS.md; no local inference or implicit new model evaluation is part of this
UI plan.

## Delivery and boundaries

This checkpoint performs research and creates the plan only. It does not rebuild,
requalify or promote a release. Subsequent source work must keep frozen release
inputs and historical evaluation artifacts intact.

After source acceptance, a separately authorized delivery task can produce a
matching runtime/desktop/SDK candidate through the existing release workflow and
verify installed, portable and actual AppImage entry points. Do not package a new
renderer with an old theme/Host bundle. Native macOS/Windows support claims require
actual native execution; current Linux evidence does not establish them.

OS file dialogs, title bars, external sign-in browsers, arbitrary third-party
views and document contents have explicit boundaries in the inventory. Preserve
their behavior and integration; do not claim pixel control or universal visual
conformance. CLI/SDK/ACP behavior and backend architecture are outside visual
redesign, while their user-visible desktop affordances remain in scope.

## Additional research used for this plan

- [Electron dark mode](https://www.electronjs.org/docs/latest/tutorial/dark-mode):
  native theme ownership, renderer media-query propagation and platform behavior.
- [VS Code extension UX](https://code.visualstudio.com/api/ux-guidelines/overview):
  consistent containers, contributed items and contextual actions.
- [WAI modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/):
  initial focus, modal tab containment, dismissal and focus return.
- [WCAG focus not obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)
  and [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html):
  visible keyboard navigation and usable compact hit areas.
- [xterm terminal options](https://xtermjs.org/docs/api/terminal/interfaces/iterminaloptions/):
  theme, text contrast, font/cursor options and screen-reader behavior.

These sources supplement the visual references already recorded in the research;
they do not require another runtime or UI library.
