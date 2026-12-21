# Readable plugin status text

**Status:** Integrated in dev.18 source and imported artifacts. Two fresh independent upstream builds reproduce all 5,058 records; final dev.18 imports agree. Seventy-two source/emitted/bundled status measurements pass, with minimum contrast 4.98:1. The independent production build, types, import/API checks, matching 235-package runtime, SDK creation and actual dev.17-to-dev.18 author upgrade pass. Native execution completes fifteen passing contrast measurements and the custom-theme/override disposal checks, then fails because an activation-error card says Ready. Installed and packaged status acceptance did not run. [Failed activation status](154-plugin-failure-status.md) owns the dev.19 correction and matching verification. The recurrent event-search cancellation failure in the frozen dev.17 qualifier also remains unresolved; this style correction does not address it. Frozen dev.17 and the alpha.9 prepared default are unchanged.

## Observed behavior

The dev.17 configured qualifier's visible-PowerShell screenshot shows the original Cordis Run card's 12 px **Running** text in `rgb(34, 197, 94)` on white. Its foreground/background contrast is 2.28:1, below the 4.5:1 target for normal enabled text. `CordisRunRow.module.css` uses the original `--dsw-alias-state-success-primary` token for this label.

A static browser reproduction using the exact frozen theme and card styles also measures **Awaiting approval** at 2.79:1, **Idle** and **Stopped** at 2.13:1, and **Failed** at 4.4976:1 on the light base background. Rounding the last value to 4.5 must not turn it into a pass. These labels convey operational state; they are not disabled controls.

Evidence is retained in `.artifacts/status-text-contrast/`. The originating native screenshot is `qualification-configured/evidence/source-results/powershell-visible-desktop-16e48--without-replaying-commands/evidence/monitor.png` under `.artifacts/child-conversation-controls/`. `preview.json` records computed colors, actual font size and unrounded ratios from the original CSS. The sample page is not a native runtime test.

## Correction and acceptance

Use Harness's existing semantic theme tokens and component styles. Any imported-style adaptation must be reproducible through the checked importer, with provenance and artifact hashes. Preserve the original theme preference, custom-theme/token overrides and their disposal. Do not add a separate theme service or change plugin execution, authorization or lifecycle.

The importer darkens the light success, warning-label and error aliases, lightens the dark error alias, and uses the existing secondary-text alias for ordinary card and panel statuses. The existing theme service and override precedence remain original. The initial source/emitted/bundled style check measured six states in both components and both modes. It identified a further failure: the dark Failed badge measured 3.11:1 against its actual translucent danger fill over the original menu background. The original failing measurements and screenshots are retained separately. The new dark error color passes that check; native acceptance remains required. Arbitrary synthetic overlay backgrounds do not establish a component defect.

Independent import comparison also exposed 33 Client bundles whose checked-in artifacts retained absolute CSS build paths. Thirty-two differ only in CSS identities and source-region paths; the sidebar additionally embeds upstream version metadata absent from the older retained library-only builds. The rebuild command now obtains that metadata through the original upstream helper before applying the existing relative-path transformation. It also collects all checked importer helpers. The fresh two-build run establishes reproducibility, and the final main import equals a second import from the independent upstream build. Thirty-nine inventory records change: 33 Client bundles, five source/emitted CSS files and the generated build-helper package version. This includes the intended style changes and normalized CSS identities. The main checkout retains all 224 preceding desktop build files; it has not been built or launched.

Required acceptance:

- Inspect actual running, approval-pending, failed, idle and stopped plugin presentations, including tool cards and the plugin panel, in light and dark modes.
- Require at least 4.5:1 for normal enabled status text against its actual rendered background. Verify text and color together; status must remain understandable without color alone.
- Retain user/plugin theme overrides, removal of override layers, mode switching and page reload through the original ThemeRuntime and presenter.
- Reproduce imported artifacts, build a separate candidate, and verify matching native source, independently installed and packaged workflows. Static samples alone cannot qualify the application.
- Preserve the frozen dev.17 inputs and every [product completion requirement](09-product-completion.md). Completing its existing release tests does not erase this observed presentation defect.
