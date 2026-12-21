# Complete module authoring guidance

Rove's `module_api` returned a 15,558-character JSON result. The original
pruner retained 5,159 characters and removed the middle of the JSON and guide,
including service instructions, private RPC, Tool examples and `module_propose`.
The baseline reproduces this through the actual tool, and the new regression
fails against the previous implementation.

## Application guidance and original discovery

Development source `0.1.0-alpha.10-dev.34` keeps `module_api` focused on:

- Source format, required ownership and the original execution boundary.
- Actual service and Builtin discovery through the existing inspection tools.
- Rove workspace views, view identity and visible-terminal observations.
- Draft proposal, review, conflict checks, installation and updates.
- Saving exact temporary-plugin source and child-Agent draft handoff.
- The existing complete Host clock example with owned view/timer cleanup.

The guide directs generic Host/Client programming to the original
`cordis-plugin-development` Skill and its selectively read references. It
removes the second handwritten service-signature catalog: installed services
and their current member/type documentation remain discoverable through the
original inspection mechanisms. Private RPC and dynamic Tools use the Skill
references and original Builtin contracts.

The tool name, no-argument input and `{ guide }` result remain unchanged. The
complete result is 6,012 characters, below the original 8,192-character pruning
threshold. Neither the pruner nor the runners, service ownership, permissions,
source transactions or review flow change.

## Verification and remaining work

Evidence lives in `.artifacts/module-authoring-guide/`:

- The retained baseline full/pruned output and failing regression demonstrate
  the missing result before the change.
- `runtime-tests.log` passes 12 cases covering the compact module guide,
  original Skill references and existing draft recovery/ownership behavior.
  The new Agent case extracts the actual received example, proposes its exact
  source, observes the pending state without execution, and retains the complete
  guide in the next request. Explicit review runs the clock; stopping removes
  its view through the existing lifecycle.
- Production build and focused runtime/desktop-scenario types pass. API, import,
  shell and Slot gates pass. Both retained independent upstream builds reproduce
  all 5,097 imported records; only the versioned build manifest differs from
  dev.33. No new upstream compilation is claimed.
- The shared desktop file-reader scenario now loads the complete `module_api`,
  saves the running Host/Client source through `module_save_plugin`, inspects
  both exact source halves and verifies that a pending draft is not installed.
  Its original approval, data refresh, cleanup and terminal checks remain. The
  modified scenario is typechecked; its graphical execution remains pending.
- `delivery-preparation.json` records matching runtime/SDK preparation,
  independent author creation/build and the dev.33-to-dev.34 author upgrade
  passing without application-file changes.
- All ten independent source installation, build, type and gate steps pass.
  The original final comparison failed on two unshipped incremental build
  caches and remains retained in `preparation.json` and
  `candidate-application-comparison.json`. `source-comparison-review.json`
  verifies the package manifests and actual archives exclude those caches,
  preserves all source maps, and records 6,304 matching non-cache application
  inputs with all 6,711 selected source files and executable modes unchanged.
- `package-comparison.json` verifies every member of all 235 runtime and 106
  SDK package archives against the independently built source. All 5,581
  runtime and 2,024 SDK non-manifest files match exactly; manifests differ only
  through original workspace resolution and pnpm development-metadata removal.
  Both distributions retain all 15 original foundation declaration maps.
- `native-input-review.json` confirms that all 6,711 frozen source inputs,
  their executable modes and 7,039 frozen built files remain unchanged.
  `native-queue.json` retains the queue's terminal failure after the older
  dev.32 qualifier was intentionally superseded. Neither dev.34 native journey
  started. The same authoring/save assertions remain in dev.35's native
  acceptance; that successor owns the current delivery work. No dev.34
  graphical pass is inferred from a prepared queue or a later version.

Native and installed/package journeys and real-model
creation/use/repair/save/restart remain required. Matching dev.34 runtime and
SDK archives are prepared separately; dev.33's archives remain retained.
The frozen dev.32 qualifier retains its original interrupted reports. Current
native and complete release work is consolidated on dev.35, which includes
these module instructions and the original Skill-resource correction.
The prepared default remains dev.20, and all requirements of the full product
plan remain active.
