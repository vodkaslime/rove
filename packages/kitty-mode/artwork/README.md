# Kitty pixel artwork

![Three pixel companions](kitty-showcase.png)

[Animated comparison](kitty-showcase.gif) · [Pixel-art research](RESEARCH.md) ·
[Original cybercat light modes in Electron](neon-preview.png)

Original Rove artwork, covered by the repository's MIT license. The reference
previews informed proportions, pixel clusters and animation; none are shipped.
The showcase omits runtime lighting and uses a common study frame rate. In the
app, each type's pace controls both the frame cycle and the crossing speed.

## Three characters

**Cyber cat** keeps the approved pixel source in `draw.py`. Neon noir (`tuxedo`),
Neon amber (`ginger`) and Ghost chrome (`cream`) retain their original outlines,
eye placement and separate electronic emission masks. The core stays unfiltered;
optional lighting adds the original corona/bloom, floor pool and trail.

**Little Siamese**, drawn in `companions.py`, replaces the generic kitten. A
large-eared tapered face, dark point mask, bright blue eyes, cream body and dark
paws/tail distinguish it from both other cats. Seal, chocolate and blue point
palettes each include an optional teal ribbon and their own resting sprite.

**Big orange**, also in `companions.py`, follows the user-supplied walking
photographs: a compact round three-quarter head aligned with the shoulder, a
short internal muzzle, rounded cheeks, a long heavy torso and articulated short legs. A trailing
tail connects at the rear of the pelvis. Its rest pose is a separate seated
construction, with folded hind legs, a broad haunch on the ground, two planted
forepaws and a tail relaxed along the floor. It does not reuse a standing body
with its feet hidden. The walk cycle keeps the rear hip tucked under the back
quarter, uses filled weight-bearing legs and alternates small lifted contacts
across eight frames. Forehead M bars, cheek bars and eye-side stripes are placed
as distinct tabby clusters; the eye-side stripes begin above the eyes and point
outward. The lower cheek now transitions into the shoulder with a one-pixel
warm shadow instead of a full dark neck seam. Both fur palettes and round-eye
expressions share this anatomy. The `bright` expression is the clean round-eye
mode: matching 5 × 5 clusters with a warm outer iris, a centered round dark pupil
and one catchlight. `curious` keeps the same outer eye but restores the earlier
vertical pupil and adds short outward raised-brow pixels. The far eye
sits one pixel closer to the near eye, and each eye-side bar steps toward the
upper eye edge without entering its pixels. The front-leg cycle
starts tucked back and sweeps forward before recovery, including when the
sprite is mirrored. The lower-left head contour stays open and warm fur
clusters overlap the shoulder, so the cheek and torso read as one mass. The
cybercat and Siamese artwork remain unchanged.

All thirteen appearances use a 64 × 40 native cell, eight horizontal walking
frames (512 × 40 PNG), and one resting PNG (64 × 40). Core images have no more
than sixteen opaque colors, hard alpha and transparent margins. Contours are
placed at integer coordinates with one- and two-pixel colored edge clusters. No antialiased
curves, SVG masters, dithering, interpolation or blur are used in the core art.
The Client uses `image-rendering: pixelated` for every type.

CSS steps advance the strip without per-frame JavaScript timers. Reduced motion
stops animation. Visibility and module disposal keep their original ownership.

## Regeneration

Only Python 3 and Pillow are needed during development. Neither is a runtime
dependency. From the repository root:

```sh
python3 packages/kitty-mode/artwork/draw.py --write
python3 packages/kitty-mode/artwork/draw.py --preview .artifacts/kitty-review.png
python3 packages/kitty-mode/artwork/draw.py --showcase packages/kitty-mode/artwork/kitty-showcase.png
```

`--write` regenerates PNG masters and the embedded Client payload. The ordinary
module export retains every runtime image inside its reviewed source. Review
all eight frames, leftward mirroring, 24/32/40 px rendering, both themes and rest
poses in Electron. The desktop test captures moving cats in the workspace,
without the Settings dialog's dimming layer, as well as Settings previews.
