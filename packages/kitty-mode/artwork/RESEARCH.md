# Pixel companion research

Reviewed 2026-12-18. The previous smooth-curve direction was rejected. All three
companions now use native pixel artwork. Reference previews were downloaded for
local study only; no third-party artwork is included in Rove.

## Pixel references reviewed

- [ToffeeCraft — Cat Pack: Mochi](https://toffeecraft.itch.io/cat-pack): reviewed
  the animated pose preview. Compact heads, short muzzles, economical face marks
  and separately designed resting poses carry personality at low resolution.
- [Last tick — 64x64 Pixel Cats](https://last-tick.itch.io/animated-pixel-cats-64x64):
  reviewed the animation montage, three-pose still and animated orange cat.
  Colored shadows describe the body; ear, cheek and tail silhouettes remain
  readable even before facial details. Different poses change the whole body.
- [Elthen — 2D Pixel Art Cat Sprites](https://elthen.itch.io/2d-pixel-art-cat-sprites):
  reviewed the eight-frame animation preview. Foot contact, lifted return steps
  and a stable head matter more than simply translating a static character.
- [Pixel Joint — The Pixel Art Tutorial](https://pixeljoint.com/forum/forum_posts.asp?TID=11299):
  pixel placement and clusters define the medium. The sections on jaggies,
  hugging/banding, noisy isolated pixels, pillow shading and hue-shifted palettes
  informed contour and shadow corrections.
- [Lospec — Cluster tutorials](https://lospec.com/pixel-art-tutorials/tags/clusters):
  its cluster/shape references reinforce choosing readable masses before adding
  decorative single pixels.

## Current direction

**Little Siamese** replaces the generic kitten. The [Siamese cat reference](https://en.wikipedia.org/wiki/Siamese_cat)
and its Vaillante photograph were reviewed for the broad pointed ears, tapering
face, blue eyes and dark points on the mask, feet and tail. The three palettes
are seal, chocolate and blue point; markings are redrawn original pixel clusters.

**Big orange** uses the supplied photographs' side-view body proportions,
shoulder/neck connection and leg articulation, with a heavier belly and shorter
legs. Its head is a smaller three-quarter view with rounded cheeks, open eyes
and a short muzzle. The independently drawn rest pose is seated, not crouching:
the folded rear, haunch and front paws share the ground plane, while the tail
rests behind it. This supersedes the earlier large front-facing head and raised
rear rest pose.

Contours are placed at integer coordinates, with one- and two-pixel clusters and
colored light-side edges. Shadows form solid clusters under an upper-left light
source rather than concentric bands. Each appearance uses at most sixteen inks,
hard transparency and a 64 x 40 cell. No SVG rasterization, antialiased curve
resampling, blur or procedural texture is used for the core sprites.

## Review passes

1. Rebuilt both characters directly on the pixel grid, with separate walk and
   rest anatomy, and inspected the three families side by side.
2. Shortened the kitten's protruding muzzle, moved the nose/mouth into its face,
   and enlarged the orange cat's torso and belly.
3. Corrected the kitten's eye clusters to remove diamond-shaped corners, refined
   the small mouth and checked the eight walking poses plus 24/32/40 px sizes.

The original cybercat art and its emission masks remain byte-identical. Existing
independent type settings, migration and module ownership are preserved. The two
organic cats no longer ship the rejected smooth SVG masters or rendering path.

## Silhouette correction and Siamese replacement

The orange revision was compared side by side against the unchanged cybercat.
Two passes flattened and widened the back, lowered the belly, raised the head
slightly and brought the near legs in front of the torso. The former generic
kitten was then replaced with the user-selected Siamese, including new point
palettes and face/ear clusters. All three still use the same native pixel grid.

## Screen readability and pixel clusters

The Siamese mask now has a continuous pale far-cheek rim, covering the upper
face as well as the jaw. It stays legible on dark surfaces and mirrors with
the character. Both companions retain their approved silhouettes, but their
one-pixel hairline contours, mouth marks and small highlights are consolidated
into larger, mainly two-pixel clusters, following the cybercat's contour weight.

The source grid was already identical for all three cats: 64 x 40. No resolution
reduction, blur or enlargement of the companion is used to simulate larger
pixels. The desktop comparison now captures every type at the same 32 px height
and checks identical source-cell dimensions, rendered frame dimensions and
nearest-neighbor sampling. This separates pixel pitch from the visual weight
of the artwork's clusters.

## Round orange redesign — 2026-12-19

Actual photographs were downloaded and visually reviewed before redrawing:

- [Orange tabby, full body](https://commons.wikimedia.org/wiki/File:Cat,_Standard_Orange_Tabby.jpg):
  the tail attaches behind the pelvis; a heavy torso does not move its root
  forward underneath the abdomen.
- [Golden British shorthair](https://commons.wikimedia.org/wiki/File:BRI_Golden_Garry_v._Wahrberg_(4488833650)_(cropped).jpg):
  full cheeks and a short muzzle form a rounded face even in three-quarter view.
- [Ginger exotic shorthair](https://commons.wikimedia.org/wiki/File:Ginger_Exotic_Shorthair.jpg):
  round cheeks, open eyes and small ears were studied as proportion references;
  the pixel character does not copy the breed's flattened nose.
- [Tabby side profile](https://commons.wikimedia.org/wiki/File:Mackerel_tabby_profile.jpg):
  the tail's origin and the separate hindquarter mass remain readable when seated.
- [Orange cat portrait](https://commons.wikimedia.org/wiki/File:Cat03.jpg):
  level eyes, a small nose and paired muzzle pads sit within the cheek silhouette.

These are proportion/anatomy references, not assets included in the module.
The local reference board and source URLs are under
`.artifacts/orange-round-redesign/research/`.

The new head uses a roughly 26 x 23 px cheek mass with no diagonal face axis.
Both eyes occupy round 6 x 6 clusters with a catchlight. The tail starts near
(16, 22) behind the haunch and curves rearward/downward; it is drawn behind the
body in every walking frame and the rest pose. The head, torso, feet and tail
were rebuilt together. Cybercat and Siamese sources and PNGs are unchanged.

## User-reference proportions and grounded sitting — 2026-12-19

Three user-supplied photographs of walking orange tabbies replace the previous
head-proportion direction. They show a head aligned with the direction of travel,
a visible shoulder/neck transition, a horizontal torso and articulated legs.
The original photos are read-only references; their paths and hashes are recorded
locally in `.artifacts/orange-natural-redesign/references.json`. No photo pixels
or third-party artwork are copied into the module.

The large front-facing disk head was replaced with a smaller three-quarter face.
Three drawing passes adjusted head size, shortened the muzzle and retained round
eye clusters. The rest pose was redrawn independently after comparing its
ground contact with the cybercat and Siamese sprites. Walking now has separate upper legs, knees/hocks and foot contacts.
The body stays heavy, with a low belly and a tail attached behind the pelvis.

Resting is rebuilt using the approved cybercat/Siamese seated structure: shoulders
above a folded rear, a broad haunch reaching the ground, separately planted front
paws and a low resting tail. The hips and paws share the same baseline. No walking
torso or raised rear is reused. The desktop check captures the actual resting
sprite under reduced-motion settings as well as all eight walking frames.

## Orange leg weight, gait and eye-side markings — 2026-12-19

The supplied walking photographs were reviewed again beside an eight-frame,
nearest-neighbor board before the next asset write. The torso remains a long,
heavy horizontal mass; the rear hip is attached inside the back quarter and the
rear paw stays beneath the body rather than being thrown behind it. Both legs
use a five-pixel dark contour with a three-pixel near fill (four/two for the far
leg), keeping the paws short but visibly weight-bearing at 24–40 px display
sizes. Hips stay fixed while the knee and foot positions alternate in a small
two-pixel lift, so the stride reads as a compact walk instead of a stretched
body or a sliding paw.

The orange face was checked at native pixels against the reference tabby
markings. The forehead keeps the M-shaped vertical bars, cheek bars remain
below the eyes, and the two eye-side bars now begin one pixel above the eye
clusters and extend only outward. The former inner bridge was removed because
it read as a continuous eyebrow. Small open eyes, the internal muzzle pads and
the one-pixel nose remain unchanged. The review board is
`.artifacts/orange-natural-redesign/orange-review-final.png`.

## Orange shoulder transition — 2026-12-19

The first version of the supplied-reference redraw carried the head's full
dark contour down into the shoulder. In the 32 px Electron render that made
the head and torso look assembled from separate pieces. The seam now uses one
pixel of warm shadow along the lower cheek, while the outer jaw, ears and back
silhouette keep their readable contour. This preserves a clear feline profile
without drawing a hard neck boundary. The updated masters and embedded Client
payload were regenerated together.

## Orange eye-cluster cleanup — 2026-12-19

The eye pixels were separated from the eyebrow connectors. Both eyes are now
matching, closed 5 × 5 round clusters: a warm outer iris, one centered round
dark pupil and one catchlight in `bright`; `curious` keeps the earlier vertical
pupil with the same outer cluster. The side bars meet them through stepped warm pixels
outside the cluster, so no deep eyebrow pixel enlarges or breaks the eye
silhouette.

## Orange eye spacing and front-leg direction — 2026-12-19

The far eye moved one more source pixel toward the near eye, leaving a compact
two-pixel center gap at the main eye row. Each outer tabby bar now has a stepped
inner pixel that meets the upper eye edge, so the marking reads as an eyebrow
and cheek stripe rather than a detached horizontal dash. The near front paw's
cycle was also reordered to start tucked back, sweep forward through the lifted
and contact frames, then recover; mirroring preserves that forward sweep for
the opposite travel direction.

## Orange round-face rebuild — 2026-12-19

The previous head still tapered into a long forward wedge at display size. It
was rebuilt as a broader, shorter three-quarter head: the cheeks carry the
silhouette, the eyes sit inside the round face, and the nose/mouth pads stay
inside the cheek mass. The forehead M, connected eye-side bars and one-pixel
warm shoulder transition were repositioned with the new contour. This keeps the
heavy body and corrected gait while removing the shoehorn-shaped profile.

## Orange cheek-to-shoulder overlap — 2026-12-19

The final native-pixel review found that the head polygon's full outline was
still creating a dark neck seam where it met the torso. The head now keeps its
ink contour along the ears, forehead and outer cheek, while the lower-left
contour remains open. Warm shadow and fur clusters overlap the body's upper
outline at the join, preserving the rounded cheek and making the head and
torso read as one continuous mass at 24–40 px.
