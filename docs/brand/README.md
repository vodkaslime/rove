# Rove identity: Open R

Status: approved by the project owner and adopted on 2026-12-08. The application
and documentation now use this identity. The original concept board is retained
as the design reference.

## Direction

A compact geometric R with an open right shoulder and a separate diagonal leg.
The upright gives the mark a stable, precise structure; the diagonal suggests
movement beyond that structure. The intended associations are precision,
exploration and freedom to extend a workspace.

The silhouette carries the identity. It works in one color and uses two solid
paths without gradients, lighting or fine internal decoration. A custom lowercase
`rove` wordmark pairs open spacing and a geometric construction with softer curves.
Both the symbol and wordmark are vector paths, independent of installed fonts.

## Color and usage

| Use | Treatment |
| --- | --- |
| Dark brand lockup | Signal `#d7f064` symbol and off-white `#e7ebe8` wordmark on graphite `#0d0f10` |
| Light or monochrome | Solid ink `#242620` on warm white `#fafaf8`; white on dark also works |
| Desktop icon | Signal symbol on a graphite rounded tile |
| Compact application identity | Symbol alone, with optical sizing for the available space |
| Documentation or website | Symbol and lowercase wordmark, or wordmark alone where space is limited |

The symbol uses a 64-unit drawing grid with an 8-unit internal margin. The stem
is 12 units wide. The break between the shoulder and leg stays visible in the
16, 24 and 32 px concept samples. Inspect actual platform rendering before
selecting final small-size masters. The outer tile is a usage container, not part
of the standalone symbol.

## Files

- [Concept board](rove-logo-concept.svg) and [PNG preview](rove-logo-concept.png).
- [Standalone symbol](rove-open-r.svg), using `currentColor` when embedded inline.
- [Custom wordmark](rove-wordmark.svg), also using `currentColor`.
- [Dark lockup](rove-logo-dark.svg) and [Light lockup](rove-logo-light.svg).

The board labels use the system Noto Sans fallback; the logo artwork itself
does not use a font.

## Integration and regeneration

`rove-open-r.svg` and `rove-wordmark.svg` are the geometry masters. Run
`pnpm brand:generate` after editing them (Node.js and ImageMagick 7 are required
only to regenerate assets). The command writes the renderer path data, the
1024 px desktop PNG and SVG, the static native-window/favicon assets and the
documentation lockups. Generated assets are committed; ordinary application
builds do not require ImageMagick.

The original Harness boot importer reads these same masters through
`scripts/import-harness-brand.mjs`. Reimport the browser boot files and refresh
their imported hashes when changing the masters. The isolated Harness rebuild
copies and hashes both artwork inputs alongside its existing importer inputs.

Workbench and installation controls render inline SVG through `Brand.tsx`; no
font or image request is needed to show the logo. Ordinary startup uses the
original framework-free BootPage from the first native wait through Client
loading, with fixed SVG supplied by its checked import adapter. All
three native window constructors use the shipped PNG, and the existing packaging
configuration uses the same icon for supported platform targets.

The startup page retains separate symbol/wordmark viewports and `.startup-brand`
sizing, with a larger symbol and smaller wordmark. Keep this application layout
independent of the combined documentation lockup's scaling.

Source desktop validation is recorded in
[the adoption checkpoint](../../specs/186-open-r-identity.md). Matching release
packaging and native macOS/Windows appearance require their normal qualification.
