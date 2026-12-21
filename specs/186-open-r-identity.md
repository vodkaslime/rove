# Open R identity adoption

Status: approved by the project owner and adopted in source on 2026-12-08.
The design reference is the [Open R concept board](../docs/brand/rove-logo-concept.svg).
The source application remains `0.1.0-alpha.10-dev.40`; frozen release inputs
and `.desktop-build/runtime` retain their earlier artwork.

## Result

Rove now uses the open geometric R and custom lowercase wordmark throughout its
desktop identity. The symbol has a stable upright, an open right shoulder and a
separate diagonal leg. Signal yellow-green on graphite is the desktop icon;
application chrome uses existing semantic brand/text colors in both themes.

| Surface | Adoption |
| --- | --- |
| Workbench | Inline SVG symbol and wordmark in the project header; narrow work areas retain the symbol alone. One accessible Rove label covers the complete lockup. |
| Native startup and setup | The same vector paths, with a compact static identity above the original status/progress controls. |
| Original Client boot | The existing framework-free BootPage renders fixed application SVG through its checked importer. Its loading, failure, spinner and disposal behavior is unchanged. |
| Native window icons | Local workspace, remote workspace and Desktop Plugins windows use the shipped PNG. Source macOS runs also set the development Dock icon. |
| Desktop packaging | The 1024 px PNG supplies the existing common packaging icon option and Linux icon option; original signing and delivery rules remain intact. |
| Favicon and README | A shipped SVG favicon and separate dark/light vector documentation lockups. |

## Ownership

`docs/brand/rove-open-r.svg` and `rove-wordmark.svg` are the geometry masters.
`scripts/import-harness-brand.mjs` reads them for the asset generator and original
browser importer. `pnpm brand:generate` updates committed renderer geometry,
desktop assets and documentation lockups. Only asset regeneration requires
ImageMagick; ordinary desktop builds use the committed outputs.

`Brand.tsx` renders the generated paths without fonts or image loading. The
framework-free boot page embeds the same fixed artwork, with no user-provided
markup. The browser's original source hashes remain intact; only the adapted
boot page and CSS change. The isolated Harness rebuild copies and hashes both
masters as application inputs.

The native PNG lives under the renderer's static assets so the normal `dist`
package includes it. Local, remote and manager windows reference the same path
relative to the compiled Electron module. No new runtime dependency is added.

## Verification

Evidence: `.artifacts/brand-adoption/`.

- Desktop build and typecheck passed (`build-final.log`, `typecheck.log`).
- All 5,099 imported Harness files passed integrity verification (`integrity.log`).
- The browser import reproduced from the pinned upstream. The generated renderer
  geometry matches the masters; build/public/dist PNG copies are identical,
  1024×1024 and 8-bit (`asset-checks.json`).
- Eight existing packaging/platform configuration tests passed
  (`packaging-config.log`). These do not qualify native macOS/Windows appearance
  or create a new installer.
- Both source startup and workbench regression scenarios passed (`desktop.log`),
  with captures under `startup/` and `workbench/`. Review includes the two startup
  phases, Dark/Light headers and a narrow work area.

No real model was used. Matching installed/portable/AppImage delivery and native
macOS/Windows visual qualification remain part of the existing release work.

## Startup handoff correction

The initial adoption used separate symbol and wordmark viewports for native
startup, but scaled the combined documentation lockup in the original Client
boot page. This enlarged the wordmark and shifted the artwork during handoff.
Both phases now use the native viewports and shared `.startup-brand` sizing,
preserving the proportions shown during “Opening workspace…”.

Evidence: `.artifacts/startup-brand-handoff/`. The Electron regression reproduced
the mismatch before the fix and now passes for fresh Dark and saved Light
profiles. It compares painted SVG path bounds across initial startup and reload;
the symbol and wordmark have identical positions and dimensions in both phases
(24 px symbol height and approximately 17.42 px wordmark height). Desktop build,
typecheck and integrity verification of all 5,099 Harness files also passed.

## One ordinary startup page

Matching two layouts still left an unnecessary view handoff. Ordinary startup
now constructs Harness's original `AppWebEntry` before the first native status
request. Its constructor paints the BootPage without starting the kernel;
`run()` still starts only after native preparation and bootstrap delivery.
The same page, artwork and spinner remain mounted with “Opening workspace…”
until the original UI renderer mounts the workbench.

The duplicate React loading view and its compact/spinner styles are removed.
Native React controls remain for actual installation/update operations and
failure recovery. Context creation, plugin loading, mounting and disposal still
belong to the original Harness kernel.

Evidence: `.artifacts/single-startup-view/`. The Dark/Light startup regression
checks DOM identity as well as painted geometry across delayed Host and Client
loading, responsiveness while the native process is busy, reload and retained
PTY ownership. Both scenarios and four Client package/recovery scenarios pass.
Three managed installation scenarios also pass: failure/retry, Quit and window
close while installation is active. Their fixtures use temporary runtime
wrappers and profiles; the bundled runtime is unchanged.
Desktop build, application/test typechecks and Harness integrity verification
also pass. Original `boot.ts` and boot CSS remain byte-identical to their previous
imports; the checked BootPage adaptation supplies the common status and
accessible startup label.
