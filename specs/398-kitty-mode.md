# Kitty mode

Kitty mode is a small, optional companion that demonstrates a module changing
the feel of the workspace without adding a permanent toolbar or view. It ships
as `@rove/kitty-mode`, an ordinary installed Host/Client module. A new workspace
leaves it off. **Modules → Kitty mode → Enable** starts it and remembers
automatic startup for that workspace. **Configure** opens its Settings section;
**Disable** stops it through the existing module owner.

One original pixel cat occasionally crosses the top or bottom window edge,
alternating direction between visits. The first visit starts shortly after
activation; the pause after each crossing defaults to 30 seconds. Users can
choose three cat types, three sizes and a 10–180 second pause. Preferences save
automatically, and external changes use the same settings contract.

The cat never intercepts pointer or keyboard input. This is a periodic companion,
not an animation triggered by reading typed characters. Reduced motion shows a
stationary resting cat. Hidden or unfocused windows and inactive workspaces stop visits.
The artwork is original to Rove; no Google imagery or scripts are included.

## Ownership

The package registers its reviewable `module/` directory with the existing module
service, as the editor package does. The original Harness Host/Client runners
execute it. Its Host registers a schema under `rove-kitty-<workspace-id>` and
exposes that namespace and workspace root to its Client half. The original
Settings mirror owns validation, persistence, revisions and external updates.
Agent tools and other modules can discover and configure it through those APIs.

The Client contributes through the existing `rove.status` and `settings.section`
slots. The status slot supplies the active workspace identity. Timers use the
original Client Timer service, with React cleanup on visibility, preferences and
workspace changes. Cordis owns the stylesheet and slot registration lifetimes.
Disabling the module removes its presentation and resources while retaining
saved preferences. Source review, editable copies and package export use the
existing module controls. No new execution or permission mechanism is introduced.

See [usage and settings](../packages/kitty-mode/README.md). The editable source
keeps its namespace convention; a second independent companion in the same
workspace needs its own namespace convention.

## Verification

The Host test checks manual startup, exact source export, schema defaults and
rejection, external changes, revision conflicts and namespace cleanup. The
isolated Electron workflow exercises visible activation, actual animation,
input preservation, settings, reduced motion, visibility and restart behavior.
These checks use no model and do not modify the daily desktop profile.

### Completed local checks — 2026-12-17

Desktop build, desktop and test TypeScript checks, English/Chinese message
verification, Harness integrity and all 73 slot contracts pass. The Host test
passes, including exact module export and original settings revision checks.
The final Linux Electron journey passes with visible movement, click-through,
terminal typing, all four preferences, external updates, reduced motion without
animations, actual native hide/show, workspace switching, two application
restarts, disable/re-enable and retained configuration. Renderer errors are empty.
Dark, light/Chinese and a 600 px window were inspected from the final screenshots.

The npm archive includes the exact final Host/Client source, manifest, package
entry and usage guide. The desktop dependency closure includes the new package.
This verifies the module archive and source desktop; it is not a new macOS or
Linux installer qualification.

Evidence: `.artifacts/kitty-mode-desktop-final.log`,
`.artifacts/kitty-mode-desktop-final/`, `.artifacts/kitty-mode-host.log`,
`.artifacts/kitty-mode-build.log`, `.artifacts/kitty-mode-desktop-types.log`,
`.artifacts/kitty-mode-test-types.log`, `.artifacts/kitty-mode-i18n.log`,
`.artifacts/kitty-mode-harness.log`, `.artifacts/kitty-mode-slots.log` and
`.artifacts/kitty-mode-package/`.

## Cyberpunk artwork revision — 2026-12-17

The original geometric SVG cat is replaced with original 64 × 40 pixel PNG
sprites: eight walking frames and a separate seated pose for each of three
palettes. Neon noir is the default; Neon amber and Ghost chrome remain available.
The existing `coat` identifiers are retained so explicit saved choices still work.
The [editable artwork source and previews](../packages/kitty-mode/artwork/README.md)
ship with the package; its module source embeds the same PNG bytes for export.

Five drawing/refinement passes addressed silhouette and material lighting,
shorter feline muzzle and slimmer tail, correct contact phases, a distinct
seated pose, dark-background leg contrast and a one-pixel foot boundary issue.
The final sprites use hard transparency and at most sixteen opaque colors per
palette. Each walking cell retains transparent margins on all four sides.
The Client uses nearest-neighbor sampling, eight discrete frame steps and integer
screen travel. Travel speed follows planted-foot displacement. Reduced motion,
visibility, settings and module lifetimes keep their original owners.

The desktop workflow now captures all eight actual Chromium frames at the
shipping size and checks image loading and pixelated sampling, alongside the
original activation/configuration/restart coverage. Artwork inspection
covers dark and light backgrounds, all three sizes, all palettes and the seated
pose. Evidence and iteration boards are under `.artifacts/kitty-cyber/`.
The final Linux Electron workflow passes, as do the Host/export test, desktop
build, test TypeScript and English/Chinese verification. The six embedded PNGs
match their editable package masters byte for byte; all eight frames per palette
are distinct, unclipped and limited to hard alpha. The package archive includes
the pixel source, masters and static/animated previews.

## Neon lighting — 2026-12-18

Kitty mode adds a separate emission pass for the eye, circuitry, collar/ears and
tail tip. Six aligned emission PNGs are derived only from the electronic-color
pixels in the original masters. The core sprites remain byte-identical and are
rendered without a blur filter. A close corona and wider bloom light nearby
surfaces, while a small colored floor pool and fading pixel trail add depth.

The original Settings schema adds `glow: off | soft | vivid`, defaulting to
`vivid`. The existing module Configure section offers Vivid, Soft and Off in
English and Chinese. Vivid breathes over 2.8 seconds and carries a short trail;
Soft stays steady, and Off does not mount any lighting layers. Reduced motion
uses the seated pose with static illumination. The original window visibility,
workspace, timer and module lifecycle continue to own the presentation.

All lighting is confined to the cat's local region. Frame strips remain
synchronized through CSS, and the new masks travel with the existing exportable
Client source. There are no network assets or per-frame JavaScript loops.
Evidence and actual-render comparisons are under `.artifacts/kitty-neon/`.

### Verified neon revision

The first lighting pass placed all illumination behind the core. Actual desktop
comparisons showed a visible floor pool but weak eye/circuit lighting. The final
pass puts the emission corona and bloom above the unfiltered pixel core while
keeping the floor pool and trail behind it. The resulting
[Electron preview](../packages/kitty-mode/artwork/neon-preview.png) compares Off,
Soft and Vivid and shows all three palettes; it is not a simulated drawing.

Desktop build, test TypeScript, English/Chinese validation and the Host/export
test pass. The final Linux Electron journey passes with synchronized emission
frames, breathing light, a crisp unfiltered core, preserved terminal input,
all three light modes, external configuration, restart persistence, static
reduced motion, native hide/show, workspace switching and module cleanup.
Native visibility is checked with focus emulation disabled; the remaining steps
use Playwright's default focus emulation to avoid other desktop windows stealing
focus. Renderer errors are empty. Actual dark/light and 600 px Chinese Settings
screenshots were visually reviewed.

The six core PNGs remain byte-identical to the previous artwork package. All six
emission masks align with their core images, light only existing electronic
pixels, and match the embedded Client payload. The ordinary module export test
checks the exact final Client source, including the masks. The final npm archive
contains all 22 package source/artwork/documentation files byte for byte,
including the actual-render preview and all twelve embedded sprite PNGs.

Evidence: `.artifacts/kitty-neon/desktop-reviewed.log`,
`.artifacts/kitty-neon/desktop-reviewed/`, `.artifacts/kitty-neon/build.log`,
`.artifacts/kitty-neon/types-final.log`, `.artifacts/kitty-neon/i18n.log`,
`.artifacts/kitty-neon/host-final.log`, `.artifacts/kitty-neon/assets.log` and
`.artifacts/kitty-neon/package-verified.log`.
These are local Linux checks; no macOS installer qualification was performed.

### Walking eye placement — 2026-12-18

The walking profile's brow and eye socket move two source pixels toward the
nose. The two visible cyan highlights are drawn independently: the forward
highlight's leading edge moves an additional two pixels toward the nose. Its
width is two source pixels, compared with the near eye's three-pixel base. It
widens inward from that fixed leading edge, retaining a two-pixel dark gap.
The walking visor extends two pixels beyond its previous front boundary and
adds a continuous dark upper/front rim around the repositioned far eye, keeping
both cyan clusters inside the same dark region.
The near highlight retains its position. The amber accent is a separate feature;
its final walking position is three source pixels farther forward, leaving space
between the accent and the cyan eyes.

Emission masks follow the corrected cyan pixels across all eight frames and
three palettes; leftward travel mirrors the same artwork. Seated sprites and
their light masks remain byte-identical to the neon revision. Embedded Client
assets and core artwork previews are regenerated together.

The spacing revision passed the Linux desktop workflow and its rendered walking
frames were visually reviewed. Evidence: `.artifacts/kitty-eye-corrected/desktop.log`,
`.artifacts/kitty-eye-corrected/desktop/`, `.artifacts/kitty-eye-corrected/assets.log`
and `.artifacts/kitty-eye-corrected/comparison.png`.

The width refinement was checked in an isolated desktop profile at 24, 32 and
40 px with Vivid lighting, plus all three palettes at 32 px. The renderer loaded
the exact current embedded assets and reported no errors. Pixel comparisons
verify that only one extra column is added to the far highlight across all
eight frames and emission masks; its forward edge, near eye, amber accent and
seated assets are unchanged. Evidence: `.artifacts/kitty-eye-width/render.log`,
`.artifacts/kitty-eye-width/assets.log`, `.artifacts/kitty-eye-width/comparison.png`
and `.artifacts/kitty-eye-width/desktop-comparison.png`.

The amber accent and its lower dark pixel are moved together, independently of
the completed eye proportions. Exact three-pixel displacement is verified across
all walking frames and emission masks; both cyan eye clusters and seated assets
are unchanged. Focused desktop rendering passes at 24/32/40 px with Vivid light
and all palettes at 32 px, with no renderer errors. Evidence:
`.artifacts/kitty-amber-forward/assets.log`, `.artifacts/kitty-amber-forward/render.log`
and `.artifacts/kitty-amber-forward/comparison.png`.

The visor refinement changes only dark socket pixels. Both eyes, the amber
accent, silhouette, seated sprites and all emission masks remain unchanged.
Focused desktop rendering passes at 24/32/40 px with Vivid lighting and all
palettes at 32 px; the screenshots were visually reviewed. Evidence:
`.artifacts/kitty-visor/assets.log`, `.artifacts/kitty-visor/render.log`,
`.artifacts/kitty-visor/comparison.png` and `.artifacts/kitty-visor/desktop-comparison.png`.

Installed packages snapshot their source at Host registration. Editing the
artwork does not hot-replace an already running Client; restart the desktop and
enable the changed module through its normal review/activation controls.

### Settings control theme — 2026-12-18

The Kitty settings inputs referenced the nonexistent `--dsw-alias-background-l1`
token. Their background became transparent while text retained the theme's
foreground; the expanded native menu could therefore show a white surface with
nearly white text in dark mode. Controls now use `--dsw-alias-bg-base`, and option
background/text colors are explicit. The shipping Chromium native customizable
select picker uses the existing border, elevation, hover, selection and brand
tokens. The `appearance: base-select` enhancement is feature-gated; unsupported
carriers retain a native select with legible themed options. No custom selection
state, keyboard handler or application-wide module style override is introduced.

An isolated desktop run reproduces the original open-menu failure and verifies
the corrected open/closed controls in dark and light themes, each with the
opposite emulated system preference. Computed colors follow the app theme,
arrow-key/Enter selection persists through the original Settings provider,
and renderer errors are empty. Open-menu screenshots were visually reviewed.
Evidence: `.artifacts/kitty-settings-theme/before-styles.json`,
`.artifacts/kitty-settings-theme/after-styles.json`,
`.artifacts/kitty-settings-theme/after.log`,
`.artifacts/kitty-settings-theme/after-dark-open.png` and
`.artifacts/kitty-settings-theme/after-light-open.png`.

## Additional companions — 2026-12-18

**Cat style** now offers Cartoon cute (`cute`) and Big orange (`big-orange`)
alongside the three existing cyber coats. The stored `coat` field and all old
identifiers remain compatible; the default remains Neon noir. Both additions
use original 64 × 40 artwork with eight distinct walking frames, a separate
resting pose and aligned lighting masks. Cartoon cute has pink fur, bright eyes,
a cream chest and curled tail. Big orange has a low rounded belly, short legs,
tabby stripes and sleepy eyes. Both share the existing size, glow, edge,
reduced-motion and lifecycle controls.

The ordinary Host schema, Settings mirror and embedded Client sprites own the
new choices. No new runtime, network asset or preference store is involved.
English and Chinese labels are in the shared dictionaries. The deterministic
artwork source and [five-coat showcase](../packages/kitty-mode/artwork/kitty-showcase.png)
ship with the package.

Desktop build, test TypeScript, English/Chinese verification and the Host/export
test pass. The Linux Electron journey passes with all five choices, persisted
new settings, external legacy settings, restart recovery, eight actual rendered
frames per new cat, reduced motion, visibility, workspace switching and module
cleanup. Renderer errors are empty. Dark/light previews and the 600 px Chinese
Settings page were visually reviewed. Each embedded PNG matches its master;
all walk cycles contain eight distinct frames with hard alpha and transparent
margins. This revision does not qualify new OS installers.

Evidence: `.artifacts/kitty-variants-build.log`,
`.artifacts/kitty-variants-host.log`, `.artifacts/kitty-variants-desktop.log`,
`.artifacts/kitty-variants-desktop/` and `.artifacts/kitty-variants-review.png`.

## Three peer cat types — 2026-12-18

This supersedes the previous five-coat selector. **Cat type** now selects
`cyber`, `cute` or `big-orange`. Each owns a complete independently persisted
profile: `cyber`, `cute` and `orange`. Changing the active type does not reset or
copy settings between them. Each profile contains its own size, edge and visit
interval. Cyber cat keeps its three existing palettes and neon modes; Cartoon
cute owns fur, accessory and pace; Big orange owns fur, expression and pace.
Configuration shows only the selected type's controls, without section dividers.

The Host schema remains discoverable through ordinary settings APIs. Client
writes use nested path mutations with the existing revision/persistence owner.
Activation atomically migrates old flat choices and removes their legacy keys.
Explicit nested values win during migration. Read-only legacy preferences are
rendered without requiring a migration write. No alternate runtime or settings
store is introduced.

The two new characters were redrawn after reviewing Pusheen, Neko Atsume,
mofusand and a historical Garfield illustration. Sources and design decisions
are recorded in [artwork research](../packages/kitty-mode/artwork/RESEARCH.md).
The small kitten and heavy orange tabby now differ in head/body ratio, face,
legs, gait, resting pose and tail. Both use lowered tails and thin warm outlines.
The original cybercat pixels and lights remain intact.

New artwork uses editable curves and 3x indexed PNGs with antialiased alpha;
the renderer uses normal interpolation for organic cats and nearest-neighbor
sampling only for cybercat. Lighting is exclusive to cybercat. All thirteen
appearance combinations are embedded within the existing 256 KiB source limit.
No external image requests or runtime image tools are required. Superseded
pixel versions of the two organic cats have been removed.

Validation: desktop build, English/Chinese verification, desktop-test TypeScript
and the Host/export/migration test pass. The Host test covers all five old coat
values, nested validation, independent profiles, revision conflicts and persisted
migration. The final Linux Electron journey passes with all thirteen appearance
combinations loaded, actual eight-frame captures, isolated preferences, external
nested updates, rest mode, native blur/hide/show, workspace switching, restart
restoration and module cleanup. Native blur is explicitly requested before
hiding to avoid an attached-DevTools focus artifact; no document state is mocked.
Renderer errors are empty. Dark/light and 600 px Chinese Settings were visually
reviewed. This is source-desktop validation, not an OS installer qualification.

Evidence: `.artifacts/kitty-types-build.log`, `.artifacts/kitty-types-host.log`,
`.artifacts/kitty-types-desktop.log`, `.artifacts/kitty-types-desktop/`,
`.artifacts/kitty-types-frames.png` and `.artifacts/kitty-redesign-research/`.

## Native pixel companions — 2026-12-18

This supersedes the smooth-curve artwork and rendering direction above. Cartoon
cute and Big orange are redrawn directly on a 64 × 40 pixel grid. Their rejected
SVG masters and smooth sampling path are removed. All three peer types now use
hard-alpha PNGs and nearest-neighbor rendering in both Settings and the walking
overlay. The approved cybercat sprites and lighting masks remain byte-identical.

Research reviewed animated cat packs from ToffeeCraft, Last tick and Elthen,
plus Pixel Joint and Lospec's pixel-cluster guidance. References and specific
design decisions are recorded in the package's
[research notes](../packages/kitty-mode/artwork/RESEARCH.md). Downloaded reference
images remain local research evidence; no third-party art ships with the module.

The kitten has a short muzzle, large glossy eyes, cool pale shadows, a compact
body and a slender low tail. Big orange has independent head/body drawings,
a broad low belly, short stepping paws, warm tabby clusters and a thick trailing
tail. The seated kitten and tucked orange resting poses are separately drawn.
Three review passes refined silhouettes, shortened the kitten's muzzle, enlarged
the orange torso and corrected the eye and mouth clusters. Each appearance has
eight distinct walking frames, at most sixteen opaque colors, one-pixel contours
and transparent margins. Python/Pillow are development tools only.

The three independent Settings profiles, migration, Host/Client ownership,
reduced-motion behavior and thirteen appearance combinations are retained.
The desktop journey captures the moving companions outside Settings so the
dialog's dimming layer cannot conceal their actual colors. Source, exported
module payload and artwork masters use the same pixels.

Validation passed: desktop build, English/Chinese completeness (3,784 messages),
desktop-test TypeScript, Host/export/settings migration, and the Linux Electron
journey. All thirteen appearances match their embedded PNGs; all eight frames
are distinct; alpha, palette and margin checks pass. The Client source is 82,234
bytes against the existing 262,144-byte limit. The desktop journey verifies
independent settings, actual walking frames, reduced motion, native visibility,
workspace changes, restart restoration and cleanup, with no renderer errors.
Dark/light previews and the narrow Chinese Settings screen were visually reviewed.
The first desktop attempt was blocked by `/tmp` inode exhaustion; rerunning with
an isolated disk-backed `TMPDIR` passed in 41.8 seconds. This validates the source
desktop, not separately built OS installers.

Validation evidence: `.artifacts/kitty-pixel-build.log`,
`.artifacts/kitty-pixel-host.log`, `.artifacts/kitty-pixel-assets.log`,
`.artifacts/kitty-pixel-desktop.log`, `.artifacts/kitty-pixel-desktop/` and
`.artifacts/kitty-pixel-review.png`.

## Level-backed orange and Little Siamese — 2026-12-18

The round orange silhouette was rejected for looking like a pebble. Its new
torso follows the unchanged cybercat's level back, upright rump and shoulder
placement. Extra volume sits below the spine: a wider, deeper belly, with short
near legs drawn in front of the body so their stepping remains visible. Two
silhouette passes refined the back, belly and head separation. The low tail,
tabby palettes and sleepy/curious expressions remain.

The user selected **Little Siamese** to replace Cartoon cute. Original pixel
art now depicts broad pointed ears, a tapered dark mask, blue eyes, a pale body
and dark feet/tail. Its palettes are seal, chocolate and blue point. The old
generic kitten images and visible labels are removed. All three peer types
remain native pixel sprites with eight walk frames and a separate rest pose.
The cybercat masters and lighting are unchanged.

The current contract is `type: cyber | siamese | big-orange` with independent
`cyber`, `siamese` and `orange` profiles. The ordinary Host accepts the retired
`cute` identifier only for compatibility. Activation migrates its profile to
`siamese`, mapping milk/blush/mist to seal/chocolate/blue and preserving size,
edge, interval, pace and accessory. Existing explicit Siamese fields win;
removing a retired profile never changes a different active cat. The same
atomic Settings mutation removes old saved keys. Read-only settings use the
existing mirror's user fields to resolve legacy values without writing them.
No new persistence or execution mechanism is introduced.

Evidence is in `.artifacts/kitty-shape-revision/` and
`.artifacts/kitty-shape-desktop/`. The package showcase and artwork research
notes describe the current silhouettes and the Siamese reference.

Validation: desktop build, EN/ZH completeness, desktop-test TypeScript, the
Host/export/migration test and the Linux Electron journey pass. Migration
coverage includes all five flat legacy coats, all three retired nested palettes,
retained movement/accessory choices, explicit replacement-field precedence and
an independently active orange cat. The desktop journey checks all thirteen
appearances, independent profiles, eight captured walk frames per new cat,
restart, reduced motion, visibility and cleanup, with no renderer errors.
Settings and actual desktop frames were visually reviewed. Embedded PNGs match
their masters; the twelve cyber PNGs remain byte-identical. All core sprites
retain hard alpha, at most sixteen inks, transparent margins and eight distinct
walking frames. This is source-desktop validation, not installer qualification.

## Far-cheek contrast and pixel weight — 2026-12-18

The Siamese far edge gains a connected pale rim from upper cheek to jaw. The
dark mask no longer depends on the background for its outline; the rim is part
of every frame and palette, so walking, rest and leftward mirroring agree.

Both new cats keep their approved silhouettes. Their fine contours, mouth marks
and highlights use larger, predominantly two-pixel clusters to match the
cybercat's visual weight. The source pixel pitch was already shared: all three
types retain 64 x 40 cells and the same rendering path. No resampling filter,
lower-resolution sprite or separate per-type scale is introduced. The original
cybercat PNGs remain byte-identical.

The desktop comparison now temporarily uses a 32 px height for all three
types, verifies equal source and rendered frame dimensions, and restores each
independent size preference after capturing eight frames. Evidence is in
`.artifacts/kitty-pixel-alignment/` and
`.artifacts/kitty-pixel-alignment-desktop/`.

Validation passed: desktop build, desktop-test TypeScript, asset integrity and
the Linux Electron journey (41.5 seconds, no renderer errors). The three moving
cats have matching 64 x 40 source cells and 51 x 32 rendered frames at the same
size setting. Actual eight-frame captures and Siamese previews in dark/light
themes were reviewed. Every core PNG retains hard alpha, at most sixteen inks,
transparent margins and eight distinct walk frames. All twelve cyber PNGs are
unchanged; the embedded module source remains below the existing size limit.

## Round-faced orange rebuild — 2026-12-19

The orange cat's diagonal, elongated face, slit eyes and forward-looking tail
attachment were rejected. A fresh photo study reviewed an orange tabby portrait,
a full-body orange tabby, round-cheeked golden and ginger shorthairs, and a
seated side profile for tail anatomy. Exact sources and observations are in
[artwork research](../packages/kitty-mode/artwork/RESEARCH.md). Reference images
remain local study material, never shipped module assets.

The orange head, torso, tail and legs are rebuilt together. Its cheek mass is
roughly circular, with level cheeks, small ears, round 6 x 6 px eye clusters,
catchlights and a short muzzle contained within the face. The heavy body stays
low on short legs. The tail root overlaps the rear pelvis above the haunch and
curves down behind the rump. Eight walking poses and the separate tucked-paw
rest pose use the new anatomy, both fur palettes and both directions.

The default expression is now `bright` (Round eyes); `curious` keeps the same
outer eye but restores the earlier vertical pupil and adds raised-brow pixels.
The retired `sleepy` value is accepted only for compatibility and is
migrated atomically through the original Settings service. Other preferences
and companion profiles remain intact. The Client also resolves a read-only
legacy expression to the new art. Old slit-eye PNGs and visible labels are
removed. Cybercat and Siamese artwork, including the Siamese's pale face rim,
remain byte-identical.

Evidence: `.artifacts/orange-round-redesign/` and
`.artifacts/orange-round-desktop/`.

Validation passes: desktop build, English/Chinese completeness, desktop-test
TypeScript, Host/export/settings migration, and the Linux Electron journey
(40.9 seconds, no renderer errors). The retired expression migration preserves
all other configuration. Dark/light previews, both directions, 24/32/40 px
studies and eight actual 32 px desktop frames were visually reviewed. All
thirteen appearances match their embedded masters, retain native 64 x 40 cells,
hard alpha, at most sixteen inks, transparent margins and eight distinct walk
frames. All twenty-four cybercat/Siamese PNGs match the pre-edit hashes. The
82,434-byte Client source remains within the existing 262,144-byte limit.

## Supplied walking references and grounded sitting — 2026-12-19

The user rejected the front-facing oversized orange head and supplied three
walking-tabby photographs. The new orange artwork follows their head/body
proportions, direction of travel, shoulder/neck connection and leg articulation,
while keeping a heavy belly and shorter legs. The head is smaller and shown in
three-quarter view, with rounded cheeks, a short muzzle and open round eyes.
The tail trails from the back of the pelvis. The photos are reference-only and
are not distributed as module assets.

The previous rest pose looked like a crouching cat with its rear raised. It is
replaced with an independent seated drawing based on the accepted cybercat and
Siamese posture. Folded hind legs and a broad haunch settle onto the same ground
line as the two forepaws; the shoulders stay above the hips and the tail rests
along the floor. Both palettes and expressions use the new sitting anatomy.
The existing cybercat and Siamese PNGs remain unchanged.

The desktop journey now captures actual reduced-motion rest sprites for both
organic types in addition to their eight walking frames. Configuration,
migration, lifecycle and runtime rendering are unchanged. Evidence is in
`.artifacts/orange-natural-redesign/` and `.artifacts/orange-natural-desktop/`.

Validation passed: desktop build, English/Chinese completeness, desktop-test
TypeScript, Host/export/settings migration and the Linux Electron journey
(42.2 seconds, no renderer errors). The journey captures all eight natural
walking frames and reduced-motion rest sprites for the new orange cat, both
palettes and both expressions, and verifies the normal lifecycle, persistence,
workspace switching and cleanup. The desktop check uses native visibility for
the host hide/show step; Chromium may retain renderer focus while hidden, so
that implementation detail is not asserted. All core assets match embedded
masters, preserve native 64 x 40 cells, hard alpha, <=16 inks, margins and eight
distinct frames. Cybercat and Siamese assets remain unchanged.

## Orange gait and muzzle correction — 2026-12-19

The supplied side-view references exposed two remaining problems in the orange
walk: the rear leg sat directly under an oversized haunch, and the muzzle read
as an external pale object. The body is now narrower at the rear and the hind
paw travels behind the torso through its stride. Its heavy belly remains, but
the rump no longer dominates the silhouette.

The head was redrawn again as a compact three-quarter face. The outer cheek
contour is shorter; the muzzle pads sit inside it, with one dark nose pixel and
a short split mouth line. The light muzzle no longer projects beyond the face,
so it reads as nose and mouth rather than a mask or pacifier. The rest pose and
Siamese/cybercat art are unchanged from the previous grounded-sitting revision.

Evidence: `.artifacts/orange-natural-redesign/pass5.png`,
`.artifacts/orange-natural-redesign/walk-4x.png`,
`.artifacts/orange-natural-redesign/assets-final.log` and the latest
`.artifacts/orange-natural-desktop/` captures.

Validation passed: desktop build, i18n verification, Kitty TypeScript, Host
settings/migration and the Linux Electron journey (44.5 seconds, no renderer
errors). The final asset audit confirms exact embedded PNGs, native 64 x 40
cells, hard alpha, at most sixteen inks, margins and eight distinct frames for
all thirteen appearances. The twenty-four cybercat/Siamese PNGs remain
byte-identical; the Client source is 83,834 bytes against the 262,144-byte limit.

## Orange anatomy correction — 2026-12-19

The previous change moved the rear paw itself too far back and reduced the
body's volume. This pass corrects the anatomy: the torso is broad and deep
again, while the rear hip/leg attachment is placed farther back inside the
haunch. The paw remains under the body rather than stretching behind it. Front
legs now begin lower under the chest and use a shorter knee-to-paw segment,
which keeps the orange silhouette heavy and compact.

The eyes use matching compact 5 × 5 round clusters: a warm outer iris, a
single centered round dark pupil and one catchlight. The
face now uses an orange-tabby forehead M and layered cheek bars. The nose is one
small dark pixel cluster inside the cheek, followed by a short split mouth line;
the pale muzzle pads do not project beyond the face. The seated rest drawing is
kept from the grounded-sitting revision.

Validation passed again: desktop build, i18n verification, Kitty TypeScript,
Host settings/migration and the Linux Electron journey (44.0 seconds, no
renderer errors). The final asset audit covers all thirteen appearances with
exact embedded/master PNGs, native 64 x 40 cells, hard alpha, at most sixteen
inks, transparent margins and eight distinct walking frames. The 24 cybercat
and Siamese PNGs remain byte-identical; the Client source is below 262,144 bytes.

## Orange leg, gait and face-marking review — 2026-12-19

The supplied `大橘1.jpg`, `大橘2.jpg` and `大橘3.jpg` references were placed above
the current eight walking frames for a final native-pixel review. The orange
torso remains broad and horizontal, while the rear hip is moved back inside the
haunch without moving the paw behind the body. Front and rear legs now use
matching visual weight: a five-pixel near contour with a three-pixel fill and a
four/two-pixel far leg. Their short knee-to-paw paths alternate in a two-pixel
lift while the hips stay fixed, giving the cat a compact continuous gait.

The forehead M and cheek tabby bars remain, and the eye-side bars now start one
pixel above the eye clusters and extend only outward. The inner bridge that
looked like a single eyebrow was removed. Small round eyes, the internal muzzle
pads and the contained nose/mouth are retained. The final comparison board is
`.artifacts/orange-natural-redesign/orange-review-final.png`.

The artwork masters and embedded Client payload were regenerated together.
All thirteen appearances still use 64 × 40 cells, hard alpha, at most sixteen
opaque colors, transparent margins and eight distinct walking frames. The 24
cybercat/Siamese PNGs remain byte-identical.

## Orange shoulder transition — 2026-12-19

The full dark contour that previously ran from the lower cheek into the torso
made the head look detached in the 32 px render. It is replaced by a single
pixel warm shadow transition along the lower cheek. The outer jaw and body
silhouette remain outlined, while the shoulder now blends into the head as a
continuous fur mass. All orange appearances and the embedded Client payload
were regenerated from the same source.

## Orange eye spacing and front-leg direction — 2026-12-19

The far eye moved one source pixel toward the near eye, leaving a compact
center gap while keeping both eye clusters distinct. The eye-side horizontal
tabby bars now use a stepped inner pixel that touches the upper eye edge. The
front-leg walk sequence was reordered so the paw begins behind the hip, sweeps
forward through the lifted/contact frames, and recovers; the mirrored leftward
walk retains the same forward motion. The updated PNG masters and embedded
Client payload match exactly.

## Orange eye-cluster cleanup — 2026-12-19

Both eyes now use matching, closed 5 × 5 round clusters: a warm outer iris,
one centered round dark pupil and one catchlight in `bright`; `curious` keeps
the earlier vertical pupil with the same outer cluster. The eye-side bars connect through
stepped warm pixels outside the eye clusters, keeping the round eye boundary
clean. The updated masters and embedded Client payload
match exactly.

## Orange round-face rebuild — 2026-12-19

The previous orange head still tapered into a long forward wedge at display
size. It was rebuilt as a broader, shorter three-quarter head with round cheek
volume, closer eyes and a compact muzzle contained inside the face. The
forehead M, connected eye-side bars and one-pixel shoulder transition were
repositioned with the new contour; the corrected body and forward front-leg
cycle remain unchanged. The refreshed masters and embedded Client payload match
exactly.

## Orange cheek-to-shoulder overlap — 2026-12-19

The final native-pixel review found that the head polygon's full outline was
still creating a dark neck seam where it met the torso. The head now keeps its
ink contour along the ears, forehead and outer cheek, while the lower-left
contour remains open. Warm shadow and fur clusters overlap the body's upper
outline at the join, preserving the rounded cheek and making the head and
torso read as one continuous mass at 24–40 px.
