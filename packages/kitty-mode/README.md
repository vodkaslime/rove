# Kitty mode

An optional companion for Rove. **Modules → Kitty mode → Enable** starts a cat
walking along the window edge. New workspaces leave it off. The module needs no
model, network connection or external artwork and never captures user input.

**Configure → Cat type** selects one of three peers:

| Type | Appearance | Own controls |
| --- | --- | --- |
| Cyber cat | Original pixel cat with circuitry and an articulated stride | Neon noir / Neon amber / Ghost chrome; Vivid / Soft / Off lighting |
| Little Siamese | Large ears, blue eyes, tapered dark mask and dark paws/tail | Seal point / Chocolate point / Blue point; optional ribbon; Playful / Gentle pace |
| Big orange | Natural side-view proportions, rounded cheeks, heavy belly, short legs and a grounded sitting pose | Warm honey / Deep marmalade; Round eyes / Curious raised brows; Amble / Stroll pace |

Each type independently remembers its size (24/32/40 px), top or bottom edge and
10–180 second pause between visits. Switching types restores its saved choices
without changing the other two. Changes save automatically through the existing
Settings service. Neon illumination belongs only to Cyber cat.

[Compare the three characters](artwork/kitty-showcase.png) ·
[Animated artwork study](artwork/kitty-showcase.gif) ·
[Design references and decisions](artwork/RESEARCH.md)

Only one cat visits at a time, alternating direction. The first visit starts
shortly after activation. Hidden/unfocused windows and inactive workspaces stop
visits; reduced motion shows a resting pose. **Disable** removes the cat,
Settings section, stylesheet and timers while retaining preferences. Controls
use the shared application theme and keyboard navigation.

## Module contract

This is an ordinary installed Host/Client module. It uses the existing Harness
runners, Settings mirror, Slots and Cordis lifecycle. Source review, export and
editable copies work through the normal module controls. The Client embeds every
sprite so exporting the module does not require separate network assets.

The Host registers `rove-kitty-<workspace-id>`. The schema exposes:

- `type`: `cyber`, `siamese` or `big-orange` (default: `cyber`).
- `cyber`: `coat`, `glow`, `size`, `edge`, `intervalSeconds`.
- `siamese`: `coat`, `accessory`, `pace`, `size`, `edge`, `intervalSeconds`.
- `orange`: `coat`, `expression`, `pace`, `size`, `edge`, `intervalSeconds`.

The Agent and other modules can discover and change these nested fields through
the normal settings APIs, for example `['siamese', 'accessory'] = 'ribbon'`.
UI edits are path mutations, preserving unrelated fields and revision checks.

Earlier flat `coat`, `size`, `edge`, `intervalSeconds` and `glow` preferences are
migrated atomically at activation. The selected cat and explicit choices are
retained; shared placement preferences initialize the independent profiles.
The retired Cartoon cute type migrates to Little Siamese. Its `cute` profile maps
to `siamese`, retaining placement, pace and accessory; `milk`/`blush`/`mist` map to
`seal`/`chocolate`/`blue`. Explicit Siamese fields take precedence. Migration
removes the retired keys after saving. Read-only legacy settings remain viewable
without a write. The retired artwork and selector label are no longer shipped. Orange cats with
the old `sleepy` expression migrate to `bright`; both current expressions have
open round eyes. Fur, pace, placement and the other cats’ profiles are retained.

The ambient presentation uses `rove.status` and configuration uses
`settings.section`. A copied module retains its workspace namespace convention;
change it when creating a second independent companion in the same workspace.

## Artwork

[Editable sources and masters](artwork/README.md) are original Rove artwork under
the repository license. All three cat types use native 64 × 40 pixel art,
one- and two-pixel contour clusters, limited palettes and nearest-neighbor sampling. The two
organic cats have their own eight-frame walk cycles and resting silhouettes.
Python and Pillow are only needed to regenerate assets during development,
never to run the module. The original cybercat pixels and lighting are retained.
