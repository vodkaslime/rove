# Startup failure recovery presentation

**Status:** Implemented in `0.1.0-alpha.10-dev.10`. Nine actual source desktop cases pass, including compact-window configuration repair through native Retry, keyboard diagnostics, terminal contrast, PowerShell and concurrent-window recovery. All ten distinct installed cases now pass across the original core-profile pass and the nine-case continuation. Portable/AppImage and complete matching delivery are in progress. The frozen dev.8 release qualification and dev.9 terminal contrast candidate retain their exact inputs. The prepared default remains alpha.9.

## Successor delivery

Current dev.10 contains the full dev.8 remote-client, crash-recovery, published-plugin, PowerShell and corrected SDK scope, the dev.9 terminal contrast change, and this startup recovery presentation. It is the next complete delivery target after the [dev.8 approval-observation failure](144-powershell-sdk-delivery.md#complete-qualifier-failure-and-approval-observation). The failed configured report, unexecuted manual variant and all earlier candidate bytes remain retained. No dev.8 or dev.9 promotion is planned.

Both complete configured-update and manual-download commands must qualify this same final application, runtime, SDK and remote Host. They retain the actual alpha.9 application/SDK predecessor, alpha.9 default/custom-profile multiwindow AppImage predecessor, remote Host predecessor, real Wayland/X11, PowerShell, third-party plugin provenance and all original failure/recovery cases. Terminal contrast must be measured in source, installed, portable and AppImage execution; real startup recovery supplements the release journeys. This combines delivery of the accumulated changes without dropping requirements or presenting earlier focused passes as complete qualification.

The unchanged application snapshot is tested through `qualification-driver/`, with an independently recorded test overlay correcting only the concurrent-window approval observation. `qualification-tests.json` retains all test hashes and exact script copies. Scripts must resolve this driver as their repository so the complete qualifier uses those recorded tests; application, package, vendor and example inputs still resolve to the frozen candidate. The independent SDK passes actual dev.9-to-dev.10 author upgrade, creation, migration, failed-build repair, cancellation/retry, relocation and export in 81.1 seconds. Its 234-package runtime passes offline installation and executable verification. Both manual-download and configured-update packaging, exact contents and release-bundle verification pass. Each variant matches 234 package manifests, 5,548 non-manifest files, 257 seed entries and 712 remote Host entries; the portable archives contain 831 manual and 832 configured files. The configured update origin is qualification-only. No native package is promoted from preparation alone.

## User outcome

An application that cannot start must leave its recovery actions easy to find. The independently installed dev.8 upgrade screenshot shows the full Loader error and stack occupying half the viewport before Retry and workspace navigation. On smaller windows this can place recovery controls below the visible area.

The local startup failure page now shows the first error line, with the existing native error formatter removing Electron's IPC wrapper. **Error details** retains the complete error text, including nested causes and the original Loader diagnostics, in a collapsed disclosure. Users can open and close it with the keyboard. Error text remains selectable. Recovery actions precede optional installer output and wrap within the window.

Retry, Retry with a new conversation, workspace navigation, legacy-data review and Host connection retain their existing operations. Installer output and its existing copy/redaction behavior remain available through Startup details. Remote startup retains its existing connection recovery page. This change introduces no new retry, plugin loading, authorization or persistence mechanism.

## Verification

Extend existing configuration-recovery and installer-failure workflows rather than substituting a static mock for application startup:

- Trigger an actual invalid Host configuration. At the supported 980 × 620 window size, verify that Retry and workspace navigation are fully visible before scrolling.
- Verify that the complete diagnostic is initially collapsed, opens and closes through keyboard activation, and retains the original cause. Review compact and expanded screenshots.
- Correct the configuration and retry through the existing native operation into a usable terminal.
- Trigger an actual first-install failure, retain redacted installer output, inspect the full error, then retry into the independently installed application.
- Exercise the real rejected-release candidate in installed, portable and AppImage carriers, retaining user work and archive provenance.
- Run affected renderer/scenario type programs and an independent production build. Preserve every frozen predecessor and complete matching release qualification before promotion.

Evidence belongs under `.artifacts/startup-recovery/`. Source changes, typechecking and test discovery alone do not establish a working recovery page. The full [product completion plan](09-product-completion.md) remains active, including real-model quality, public distribution and native platform delivery.

## Preparation evidence

The independent snapshot contains 6,567 inputs and 6,876 files after compilation. Frozen offline installation, production build, renderer types and affected scenario types pass, along with 5,058 Harness import records, eight shell integration records and the generated API check. The expanded scenario type program exposed pre-existing environment typing errors in the core-profile fixtures. Their launch environments now explicitly omit unset values and satisfy Playwright's string map; both earlier failed type logs remain retained. Discovery lists three source cases and launches no application.

A headless Chrome preview loads the actual dev.9 and dev.10 production renderers with the same simulated native error. At 980 × 620, the old renderer places all five recovery actions at y=621, outside the viewport. The new renderer places them at y=279, fully visible without scrolling or horizontal overflow. The complete diagnostic text is unchanged, keyboard disclosure opens and closes it, and both retry buttons dispatch their original arguments through the simulated bridge. Compact, expanded and full-size screenshots are reviewed and retained with numeric observations in `presentation-preview.json`.

This preview exercises rendering and interaction only. It does not establish real Host repair, Electron IPC behavior or release delivery. Actual desktop results are recorded below. The source snapshot retains its preparation-time documentation; this later evidence record does not modify its application inputs. Both preceding candidate inventories still match exactly: dev.8 has 6,859 built files and dev.9 has 6,865.

## Actual desktop verification

The source command passes all nine cases without skips in 2.5 minutes. Actual configuration failure retains visible recovery actions and the full diagnostic behind keyboard-operated Error details; correcting the configuration and pressing the original Retry recovers a usable terminal in 6,447 ms. The test requests an outer window of 980 × 620; the compositor and application constraints produce an actual captured content area of 1000 × 574. Both compact and expanded screenshots were reviewed. Recovery actions remain visible in the expanded state; lower installer output controls can require scrolling. Evidence is `source-focused.log` and `source-focused-results/` under `.artifacts/startup-recovery/`.

The first installed command passes its complete core-profile editing, failure and repair case, then fails before the PowerShell application launches because the separate test driver lacks `examples/plugin-packages/format-duration`. Eight later cases do not run. `managed-fixture-failure.json` retains that setup failure. Linking the frozen examples restores the original fixture input without changing application bytes or assertions. The nine uncompleted cases subsequently pass without skips in 7.2 minutes under `managed-remaining-execution.json`; the passed core-profile case is retained rather than repeated. Actual first-install failure/retry, both shutdown gestures, terminal contrast/preferences, visible PowerShell and all three window cases pass. Installed startup and light/dark screenshots were reviewed; numeric contrast and retained-shell observations also pass. This focused evidence does not replace portable/AppImage recovery or either complete release qualifier.

The first relocated-portable focused command passes visible PowerShell, then fails the original five-second startup-visibility observation after Retry; the other three cases and AppImage stage do not run. The original failure is retained in `portable-focused.log` and `packaged-focused-execution.json`. An isolated navigation-timing run passes the unchanged assertions against unchanged application bytes in 49.1 seconds, but that retry alone does not resolve the failure. It observes the Retry click returning before the new document reaches DOMContentLoaded and a later visibility response after synchronous native seed work. Renderer-side paint observations are being collected to distinguish application presentation from the automation observation. Complete release qualification has not started.

Renderer-side observations subsequently confirm delayed first contentful paint, rather than merely a locator race. [Startup page painting](147-startup-first-paint.md) carries the correction and all complete-delivery requirements into dev.11. Dev.10 and its original focused failure remain frozen; its prepared complete runner is not executed or promoted.
