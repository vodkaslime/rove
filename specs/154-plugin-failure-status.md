# Failed plugin activation status

**Status:** The dev.19 correction passes an independent production build, matching runtime/SDK preparation and an actual dev.18-to-dev.19 author upgrade. Source, independently installed, relocated portable and actual AppImage journeys pass, each with 22 contrast measurements, failed-state reload, theme disposal and live-terminal retention. Both packaging variants pass exact contents and local release-bundle verification. Complete matching release qualification remains required; the independent event-search cancellation failure is still unresolved. The alpha.9 prepared default and all frozen candidates remain unchanged.

## User outcome

A failed plugin activation must display a failure status on its tool card, alongside the original error details. Reloading the page must retain that result. Users must not infer successful readiness from a failed activation. The original panel, tool result, version identities and activation controls remain authoritative.

## Cause and correction

The original `CordisRunRow` correlates an attempt through `card.pluginRunId`. A Host activation error has an error tool result but no successful run metadata, so that correlation is absent. The status expression then falls through to the package's idle state, rendered as Ready, despite `data-state="error"` and the visible activation error.

The checked status adapter also recognizes the original card's error state in the existing failure branch. It changes the original component source, emitted JavaScript and Client bundle together. It does not fabricate a run identity or change the runner, approval, registry, lifecycle, Remote or persistence mechanisms. Existing removed, superseded and approval precedence remains unchanged.

## Evidence and acceptance

The original failure, screenshot, actual dev.18 application receipt and measurements are retained in `.artifacts/status-text-contrast/native-source-results/`. Fifteen completed native status measurements pass before the failure, with minimum contrast 4.98:1. Those partial results do not qualify the entire scenario. Custom theme selection, mode-dependent overrides, explicit override removal and plugin-owned theme/override disposal also complete before the failed-card assertion.

The maintained `tests/plugin-status-scenarios.ts` uses actual Agent tools and activation approval. It checks the panel and tool cards in light and dark modes for idle, approval-pending, running, stopped and failed states. It checks custom theme and token ownership, reload without another Agent request, retained shell state and exact application version. Independent managed acceptance starts the installed application before assertions. Source, managed, portable and AppImage release stages include this scenario.

The independent dev.19 build and checks are recorded in `.artifacts/plugin-failure-status/preparation.json`; matching runtime preparation, SDK consumption and the adjacent author upgrade are in `delivery-preparation.json`. `native-review.json` records passing source and independently installed journeys, their actual application paths/version and reviewed screenshots. Each journey measures 22 enabled-text states with a minimum contrast of 4.983:1. Failure remains visible after page reload; custom themes and overrides dispose correctly, no extra Agent request occurs and the same shell remains alive. The original installed driver first toggled an automatically opening approval panel closed; its corrected separate driver then lacked example fixtures before launch. Both failures remain retained. Restoring those fixtures and synchronizing with the existing approval state passes against unchanged application bytes and deadlines.

The manual-download and configured-update packaging commands, exact contents comparison and local staging/verification all pass in `packaging-execution.json`. `packaged-execution.json` records the relocated manual portable and configured AppImage journeys; `packaged-review.json` retains their actual executable/application receipts and reviewed light/dark screenshots. Both applications run dev.19, each with 22 passing measurements and the same 4.983:1 minimum contrast. The complete failure/reload, theme/override disposal, unchanged Agent-request and retained-shell assertions pass. These focused journeys do not resolve event-search cancellation, qualify the entire release or publish either artifact.

Acceptance requirements:

- Preserve the original failing dev.18 application, driver and results.
- Reproduce the imported correction independently from both retained upstream builds.
- Build an independent dev.19 candidate and verify the maintained test types and release wiring.
- Pass the complete source, installed and packaged status journeys, including failure after reload and actual rendered contrast of at least 4.5:1.
- Retain the unresolved cancellation investigation and every [product completion requirement](09-product-completion.md). A passing status journey is not complete release qualification.
