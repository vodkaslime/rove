# Rove visual direction research

Research date: 2026-12-08. This document proposes a direction; it does not change
the application theme preference or implement the proposed palette.

The repository-wide [UI overhaul plan](../specs/183-ui-overhaul-plan.md) develops
this direction into implementation slices, source ownership and acceptance
criteria. It includes a complete current surface inventory and validation matrix.

## Recommendation

Use a dark default for a new profile and develop the identity of a precise,
programmable instrument: neutral near-black surfaces, clear typography, compact
geometry and a small, distinctive signal accent. Preserve readable working
content and user-selected appearance. The terminal, Agent and user-created
modules should feel like parts of one adaptable workspace.

This direction is an editorial synthesis of the references below, not a named
industry standard or evidence that all contemporary products follow one style.

## Current implementation

Harness's theme settings currently use `DEFAULT_PREFERENCE = 'system'` in
`vendor/harness-client-ui-theme/src/theme-settings.ts`. The native base styles
in `apps/desktop/renderer/src/workbench.css` are light until the original theme
presenter applies `body[data-ds-dark-theme]`. The native startup screenshot also
shows that light base before Client initialization.

A dark default needs consistent initial paint, native loading, Client loading,
workspace, terminal and dialogs. Reuse the original theme/settings ownership.
Use dark when no preference has been saved; preserve explicit Light, Dark and
System choices. A pre-Host appearance hint must reconcile with the durable
preference and must not create another competing settings authority.

The current dark workbench is orderly and compact. Its principal remaining
weakness is identity: similar graphite surfaces, a familiar pale-blue accent,
and largely uniform text treatment give it the character of a general-purpose
IDE. The existing 40/30/32/24px chrome rhythm and accessible focus treatment are
useful foundations. Further shrinking working text is unnecessary.

## References and evidence

| Reference | What the source establishes | Application to Rove |
| --- | --- | --- |
| [Linear UI redesign](https://linear.app/now/how-we-redesigned-the-linear-ui), March 2024 | The team explicitly reduced visual noise, aligned sidebar/tab/header geometry, increased navigation hierarchy/density, reduced blue in neutral surfaces and improved text/icon contrast. The article includes actual before/after application screens. | Treat the complete frame as one composition. Separate navigation, content and contextual controls. Preserve readable contrast. This is a documented design process, not a claim about the latest Linear release. |
| [Geist colors](https://vercel.com/geist/colors) | Backgrounds, component states, borders and text have distinct roles. Solid gray is the default for edges; the guidance says to draw each border once. | Use semantic surface and state tokens. Give pane boundaries one owner. Use quiet neutral controls and intentional emphasis. |
| [Geist typography](https://vercel.com/geist/typography) | Labels, prose, controls and monospace have separate scales; tabular numerals support numerical alignment. | Pair a compact UI sans with a legible mono for code, paths and measurements. Keep Agent prose comfortable to read. |
| [Zed](https://zed.dev/) | The current public page shows compact editor and Agent product demonstrations, with code, tabs, side panels and contextual tools. | Keep working content dominant and tools near their context. The site's fine grids and editorial headings are brand presentation, not evidence that the installed editor uses those decorations. |
| [Raycast](https://www.raycast.com/) | The product explicitly emphasizes speed, keyboard operation and extension-based tools. Its public presentation also uses expressive lighting and color. | Borrow keyboard-accessible actions and progressive disclosure. Treat marketing effects separately from the ergonomics of a persistent work surface. |
| [Teenage Engineering OP-XY](https://teenage.engineering/products/op-xy) | The product description explicitly specifies an all-black exterior, grayscale display graphics and bright red for recording/parameter locks. | Borrow a clear instrument identity: deliberate grouping and scarce color with actual meaning. This is an industrial-design analogy, not a desktop UI usability study. |

The Warp homepage was also fetched. Its current emphasis is software factories;
that positioning should not narrow Rove's general-purpose module vision. Ghostty
timed out and is not used as evidence in these conclusions.

## Useful aesthetic directions

These are descriptive groupings for this review, not formal historical movements.

- **Technical minimalism:** grayscale structure, sharp type hierarchy, compact
  controls and restrained emphasis. Linear and Geist provide practical evidence.
- **Instrument design:** disciplined grouping, small purposeful labels, clear
  operating states and a distinctive signal color. OP-XY is a useful analogy.
- **Expressive digital branding:** grids, pixel forms, lighting and strong
  typography can establish identity in a wordmark, onboarding or a website.
  Their use on persistent working surfaces needs an ergonomic justification.

Rove should combine technical minimalism with instrument design. Keep the
expressive signature concentrated enough that a user can recognize Rove while
still reading terminal output, reviewing a diff or operating an arbitrary module.

## Proposed visual decisions

| Element | Direction |
| --- | --- |
| Default appearance | Dark for new profiles; saved choices persist across restart, with coherent first paint. |
| Surfaces | Neutral near-black canvas, slightly raised panels, clearly separated temporary overlays. Establish three levels before adding more. |
| Accent | Explore a small acid yellow-green accent as an alternative to the current pale blue. Apply it to selected-work context and deliberate primary action. |
| State | Keep success, warning, failure and approval semantics separate from the brand accent. Pair color with text or shape. |
| Typography | Evaluate Geist Sans or Inter with a compatible mono; prefer an existing family if it renders better on the target OS. Use tabular numerals for live values. Preserve terminal font preferences. |
| Geometry | Continue compact 4–6px control radii and single separators. Use spacing and surface contrast to establish pane boundaries. |
| Active context | A precise edge/marker plus stronger label identifies the active pane; hover remains quieter. Retain visible keyboard focus without an expanding colored input ring. |
| Agent | Show work state close to the affected content and keep the companion subordinate to the main task. Keep original approvals visible and actionable. |
| Generated modules | Share pane headers, semantic tokens, text hierarchy and control vocabulary. A file browser, scratchpad, dev server or dashboard may have different content without looking like a separate application. |
| Motion | Short feedback for state changes; honor reduced motion and immediate keyboard operation. Measure actual responsiveness. |

Candidate palette for exploration, not approved implementation tokens:

| Role | Candidate |
| --- | --- |
| Canvas | `#0B0D10` |
| Panel | `#12151A` |
| Overlay | `#1B2027` |
| Primary text | `#E9EDF2` |
| Supporting text | `#A3ADB9` |
| Decorative separator | `#2A313B` |
| Brand signal | `#D7F064` |

The decorative separator is not a sufficient focus indicator. Interactive edges
and focus states need separately verified contrast. The suggested accent also
needs review beside existing terminal syntax colors and semantic status colors.

## Next design pass

The shared treatment is now implemented in source. See the
[implementation checkpoint](../specs/184-ui-overhaul-foundation.md) for selected
tokens, reviewed states and outstanding acceptance; the proposal below records
the original research sequence.

First compare the current dark workbench with the proposed treatment using the
same realistic workspace content. Review a terminal, a file/diff view, a small
user-created module and the Agent together. Then validate search, Settings,
approval, error and narrow-window states. Dark startup must be checked from the
first native frame. Keep Light and System usable and retain all runtime ownership.

Source HTML, extracted text, public-site captures and a reference board are under
`.artifacts/design-research/`. Public pages were inspected rather than logging in
to or running those products. The reference board labels source types so a
marketing demonstration is not mistaken for installed-product verification.
