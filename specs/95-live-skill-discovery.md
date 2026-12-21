# Live Skill discovery

**Status:** Qualified in source, independently installed and packaged Linux x64 applications. Its qualified runtime is retained; [Images in child conversations](96-child-image-input.md) records the latest prepared default. The full [product completion plan](09-product-completion.md) remains active.

## User behavior

Creating, editing or deleting a Skill refreshes the original `/` menu in an open conversation. An already-open menu updates its descriptions and user/model invocation markers without another keystroke. Changes while the menu is closed invalidate its settled catalog for the next lookup. A Skill changed to `user-invocable: false` disappears from user suggestions; explicit invocation reads the current file through the original Skill tool.

Page reload and application restart retain the original connection reset and durable conversation behavior. Reloaded menus discover the current files. Previously submitted Skill instructions remain in canonical history; updating a catalog does not rewrite past model input or replay submitted work.

## Original ownership

The original filesystem provider already watches its roots and invalidates the original Skill registry. The registry already emits `skills/change` for filesystem/provider changes and runtime registrations. The application Remote assembly now forwards this existing, payload-free event through its original Gateway stream. Its type signature is imported only as a type from the owning Skill package. The assembly declares that package dependency.

The original Skill UI subscribes through `ctx.remote.$on` and calls its existing cache invalidation. This removes cached Session entries, aborts their owned requests and notifies original lexicon subscribers. Consumers re-read the original `skills/list` Remote with their own Session identity; preset and workspace filtering stay Host-owned. No catalog contents travel in the unfiltered change event. The existing input-trigger invalidation updates an open menu. A shared read still outlives one menu interaction, while an invalidated read cannot repopulate the current catalog entry. Existing preset-specific invalidation, connection reset and Fiber disposal remain active.

`scripts/import-harness-skills.mjs` checks each original integration point and adapts source, emitted JavaScript, declarations and Host/Client bundles together. Eight imported files change; the recorded import still contains 4,946 files. The filesystem watcher, registry, cache, transport and Skill invocation algorithms remain original.

## Verification

The pre-change source Electron scenario reproduced the missing live suggestion after creating a Skill while the menu remained open. The new shared source/installed/packaged scenario covers create, description changes, invocation policy, removal, closed-menu updates, completion, actual model-request instructions, page reload, application restart, retained text drafts and history without resubmission. Its screenshot explicitly scrolls the changed suggestion into view.

Source qualification passes this scenario, the original Skills/commands/dynamic-input scenario and Agent preset selection/recovery. The preset fixture now waits for the existing native startup signal before asserting the composer; its initial startup-readiness failure is retained. The runtime event scenario verifies the original Remote stream, private Session catalog filtering, registration/removal, provider invalidation and disposal, and stream shutdown. The existing runtime filesystem/invocation/recovery scenario passes. Two tests execute the actual shipped Client factory with delayed service responses and verify shared reads, stale completion, caller cancellation, Session-specific preset invalidation, child refusal, retry, reset and disposal. Original source compilation passes for both Remote faces and the Skill UI with the added Skill project dependency. Desktop build/typecheck and import/API/shell gates pass. Both retained independently built pinned upstream trees reproduce all 4,946 imports; no new upstream compilation is claimed.

Three independently installed Linux scenarios pass: live Skill discovery, preset selection/recovery, and the complete original registry installation/update/incompatible-update/removal/restart workflow. The packaged Skill workflow also passes with Chromium sandboxing enabled. Prepared and packaged seeds contain the same 225 packages, 5,365 non-manifest files and 225 normalized manifests as the current build. Source, installed and packaged menu screenshots are reviewed. The actual AppImage extraction-mode launch also passes with Chromium sandboxing. The portable archive's 795 files match the unpacked application. At this checkpoint the qualified runtime was promoted to the prepared default. Evidence is retained under `.artifacts/live-skills/`.

## Prepared runtime and local artifacts

The qualified Skill runtime is retained at `.desktop-build/runtime-before-child-images` and `.desktop-build/runtime-live-skills`. Its seed inventory SHA-256 is `5d09f082dafb04bdc1a63562c01b91a5936f9db7654260d7d1e3417be9a2a060`. The preceding queued-attachment runtime remains at `.desktop-build/runtime-before-live-skills`, with seed SHA-256 `967a0148fef50a1749b3e28df12bb585d3f438b8a2610f24fa25d59eca838dff`.

Matching local artifacts are in `.desktop-build/packaging-live-skills`: `linux-unpacked/rove`, `rove-0.1.0-alpha.2-linux-x86_64.AppImage`, `rove-0.1.0-alpha.2-linux-x64.tar.gz`, `release.json` and `SHA256SUMS`. Build commands remain in [Desktop packaging](92-linux-desktop-packaging.md). Exact evidence and source hashes are recorded in `.artifacts/live-skills/checkpoint.json`.

The original installer reuses current same-version profiles. This local prepared-runtime promotion does not upgrade those installations or publish a release.

## Limits

The invalidation event is deliberately unfiltered, matching the original registry contract. It drops cached catalogs for all Sessions; each subsequent read remains scoped. This does not add a new watcher policy or promise instant filesystem delivery. An already loaded Skill body remains durable model context under original rules. Child-owned menus and direct Client activation retain the original Session limitations. These checks use deterministic model responses and do not establish real-provider generation quality, non-Linux behavior or completion of the broader product plan.
