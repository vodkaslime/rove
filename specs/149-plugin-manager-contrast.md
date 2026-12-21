# Plugin manager text contrast

**Status:** Implemented in `0.1.0-alpha.10-dev.13`. The independent build, renderer/release-scenario types, import/API checks, 234-package offline runtime and matching SDK creation/dev.12 upgrade pass. Import reproduction and static browser presentation also pass. Matching native local/remote manager behavior and complete release delivery remain unqualified. The prepared default remains alpha.9; frozen dev.11 and dev.12 candidates retain their separate evidence.

## Behavior

The plugin manager uses readable secondary text for recovery guidance, status, package versions, paths and installation/configuration help. An actual dev.11 remote-startup recovery screenshot exposed the original `GrayText` styling on enabled body text. A browser reproduction measured 3.95:1 against the light background, below the 4.5:1 body-text target.

The desktop importer maps `color: GrayText` in `plugin-manager.css` to `color: color-mix(in srgb, CanvasText 70%, Canvas)`. This preserves system light/dark colors and the existing manager layout. Harness continues to own package transactions, core configuration, execution, authorization and plugin lifetimes. The imported CSS, provenance and hash inventory record the adaptation.

## Evidence and limits

Evidence is retained in `.artifacts/plugin-manager-contrast/`:

- The isolated desktop import reproduces all 54 imported artifacts; only the stylesheet differs from the preceding imported artifacts. All 5,058 main Harness inventory records pass verification.
- `preview-final.json` serves the exact manager HTML and CSS under the original CSP in Chrome 157. Nine enabled text selectors measure at least 8.45:1 in light mode and 9.44:1 in dark mode after the correction. The original light-mode measurement is 3.95:1.
- `final-after-light-none.png` and `final-after-dark-none.png` have been visually reviewed. The preview fills representative recovery and installation text; management JavaScript is intentionally empty. It does not exercise native bridges or package operations.
- Forced-colors emulation is recorded separately. Computed color values do not establish native raster contrast or assistive-technology usability; no native forced-colors acceptance is claimed.
- The initial CSP-blocked inline preview and the isolated import's missing-dependency failure remain retained and are not counted as passing evidence.

The frozen candidate contains 6,578 source inputs and 6,889 built files. Offline dependency installation, production build, renderer and release-scenario types, 5,058 Harness records, eight shell records and generated API verification pass. The copied Electron 44.11.6 matches all 73 recorded files and modes. Its independently prepared 234-package runtime passes offline installation and executable verification. The exact SDK archive passes the independent author creation, failure/repair, relocation/export and actual dev.12-to-dev.13 upgrade workflow in 69.9 seconds. Preparation and SDK logs remain beside `source-status.json`. Main desktop output and the preceding frozen candidates remain unchanged.

The existing native workflow selections discover twelve cases: three source, two managed, four portable and three AppImage. Discovery does not execute their acceptance. `desktop-dispatch.json` waits on the confirmed packaging process before verifying relocated inputs; `run-desktop.py` then waits for the confirmed dev.12 desktop coordinator and requires its passing report and both complete dev.11 release variants. Each carrier runs sequentially and stops on its first failure. These commands preserve the existing package/core transactions and startup-repair scenarios.

Actual local and remote plugin-manager checks must verify readable text while retaining installation, startup repair and core editing. The successor must also retain [child-conversation search acceptance](148-child-conversation-search.md), complete matching delivery and every remaining [product completion requirement](09-product-completion.md). No current candidate is promoted by this presentation check.

Both manual-download and configured-update dev.13 packages now pass exact contents, local release staging and bundle verification. The six packaged manager CSS/HTML/JavaScript assets match the frozen source byte-for-byte (`packaged-manager-assets.json`). Relocated portable/AppImage input verification also passes. Native manager execution remains queued behind the confirmed dev.12 coordinator; packaging and static asset equality do not qualify rendering or transactions.
