# Compact workbench visual language

## Direction

Rove is a working terminal application for sustained development sessions.
Its visual character should come from precise proportions, typography, aligned
controls and legible state changes. The terminal output and live module content
remain the strongest elements in the workspace.

Use graphite surfaces with a restrained cool-blue selection accent in dark mode,
and the same hierarchy in a cool, low-glare light mode. Keep the user's appearance
preference. Set a 40px main header, 30px workspace toolbar, 32px tabs and 24px status
bar. Controls follow a 4/6/8px radius scale and a 4px spacing rhythm. Body text
remains readable; compactness comes primarily from reducing container padding.

Text fields use one border whose contrast increases on focus. Keyboard-operated
buttons and tabs keep an inset, high-contrast focus indicator. Ordinary actions
are neutral; only primary actions, selection and meaningful status earn color.
Menus, dialogs, source review, module management and the Agent composer share
these rules. High-frequency keyboard actions remain immediate.

## Research applied

Reviewed online on 2026-12-08:

- [Emil Kowalski: design engineering](https://github.com/emilkowalski/skill/blob/main/skills/emil-design-eng/SKILL.md):
  consistent small details, clear press/hover feedback, frequency-based motion,
  and reviewing rendered interactions. This is the primary interaction reference.
- [Impeccable](https://github.com/pbakaus/impeccable/blob/main/.agents/skills/impeccable/SKILL.md),
  especially Operate mode: familiar controls, dense but readable hierarchy,
  complete states, and explicit theme and spacing decisions.
- [Anthropic frontend-design](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md):
  one coherent visual point of view, purposeful structure, restrained decoration,
  deliberate typography, and review against the actual brief.
- [Taste Skill](https://github.com/Leonxlnx/taste-skill/blob/main/skills/taste-skill/SKILL.md):
  consistency of tokens, control families and rendered verification. The current
  skill targets marketing sites; its full-screen sections, promotional assets and
  mandatory visual effects are outside this application's scope.
- [Vercel interface guidelines](https://github.com/vercel-labs/web-interface-guidelines/blob/main/command.md):
  accessible labels, visible keyboard focus, overflow handling and reduced motion.

## Review decisions

| Before | After | Why |
| --- | --- | --- |
| Colored 2px outline separated from text fields by 3px | One neutral focused field edge | Avoid doubled borders and visual expansion |
| Ordinary buttons inherit a filled accent background | Neutral default, explicit primary actions | Make action hierarchy intentional |
| 48px headers and several independently padded rows | Shared 40/30/32/24px workbench rhythm | Return space to terminal output |
| Teal tint on many unrelated surfaces | Graphite surfaces, cool selection color, semantic status colors | Separate navigation from health and action state |
| Large rounded menus beside compact native controls | One small radius and density family | Make the application feel coherent |
| Welcome copy and onboarding compete for attention | One concise introduction near the Agent composer | Keep the empty workspace task-oriented |
| Settings, plugin cards and approvals use unrelated large radii | Shared compact dialog, disclosure and approval geometry | Carry the same visual language into secondary workflows |

## Boundaries and verification

Preserve Harness execution, providers, plugin lifecycle and approval semantics.
Preserve live PTYs, drafts, keyboard navigation, explicit saves and pane ownership.
Use real Electron views to review both themes, focused fields, menus, dialogs,
module states, narrow windows and Agent interaction. Keep new evidence under
`.artifacts/ui-taste/`; earlier release and UI evidence remain separate.

## Implemented

`workbench.css` owns the semantic palette and compact native presentation.
`styles.css` supplies neutral base controls and consistent focus defaults.
The Modules panel has a search icon, stable module count, visible creation-field
labels and one primary create action. Opening the form removes the duplicate
empty-state invitation. The Agent introduction is placed near its original
composer, with a plain provider-setup hint.

Original Harness Settings, plugin disclosures, menus and approval cards retain
their components, state and actions. Scoped presentation hooks adapt their
geometry. These hooks depend on the pinned imported version; review them when
updating Harness. No new dependency, execution layer or provider is introduced.

## Verification — 2026-12-08

Desktop build and desktop typecheck pass. Slot verification passes for 71
contracts; Harness provenance verification passes for 5,097 source/artifact
files. No imported runtime source was changed.

Six distinct source Electron scenarios pass across this refinement's runs:

- Contextual actions, keyboard menu dismissal, pane-specific split/rename,
  module creation/source review, independent view close/reopen, saved layouts,
  retained PTYs, light/dark themes and narrow layouts.
- Sidebar resize/collapse/restart with retained drafts, attachments and shell.
- Original questions and Client-plugin approvals with hidden conversations.
- Independent sidebar controls and drafts in separate native windows.
- Original operation approval/rejection/cancellation, conversation switching,
  reload and restart; a pending approval remains usable across theme changes.
- Failed terminal startup retry without restarting the application.

The final integration run passes all five workbench/sidebar/permission scenarios
(`regressions-final.log`). Terminal retry passed separately
(`permissions-final.log`). After the final primary-button focus refinement, the
desktop was rebuilt and the rendered style audit repeated. All Agent tests use
deterministic HTTP fixtures, without real model calls or local inference.

Rendered review covers both themes, module search focus and creation, pane menus,
the Add dialog, narrow windows, General/Terminal/Models/Plugins settings, custom
provider fields, expanded plugin settings, and both approval themes.
`computed-style-audit.json` records actual Electron styles in both themes:

- Header/toolbar/tab/footer heights: 40/30/32/24px.
- Sampled supporting text contrast: at least 5.56:1; search placeholder: at least
  6.02:1. These are sampled native surfaces, not an application-wide accessibility
  certification or a claim about arbitrary generated modules.
- Focused search boundary: at least 4.17:1 against its adjacent surfaces. The
  input has no separate outline or shadow; its shared container has one border.
- Keyboard focus remains visible on neutral and primary actions; filled primary
  buttons use an inset contrasting edge. No page-level horizontal overflow was
  observed in the audited default windows; the narrow layout was also reviewed.

Evidence and its manifest are in `.artifacts/ui-taste/`. Previous UI and release
evidence are preserved. This is a source-desktop refinement; installed packages
and frozen release inputs have not been rebuilt or requalified.
