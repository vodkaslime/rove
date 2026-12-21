# Watched plugin APIs

## Author workflow

Run `pnpm dev` in an independent plugin workspace and launch the source desktop with `ROVE_PLUGIN_DEV=1` and its explicit `ROVE_PLUGIN_CONFIG`. The command first performs the complete ordered Host/Typert/Client build. It then watches both TypeScript compiler faces and runs Harness's original continuous bundler over the existing grouped packages.

After a face finishes compiling without TypeScript errors, its emitted changes trigger a fresh invocation of Harness's original Typert workspace hook. Host service/event metadata and Remote descriptors update on disk; Client service/event reflection updates in its bundle. Removing a declaration removes it from the next generated artifacts. A changed Remote declaration also participates in the Client compiler's normal dependency checks.

Client API edits use the existing Client HMR path. The replaced plugin retracts its previous services, reflection, listeners and views, then registers the replacement. Agent inspection observes the current published declarations, including additions and removals, and generated plugins can consume the new methods and events. Component and plugin-local state resets. The unrelated Host, conversation and terminal retain their owners.

Host API edits still require restarting Rove to load the new contracts. The original Typert Loader caches imported declarations for the process lifetime; generation does not invalidate that cache. The development terminal reports this restart requirement after Host generation. Unchanged-API Host implementation edits continue to use original Cordis HMR. Adding packages, changing manifests or changing build configuration requires restarting development so its initial complete build and package discovery run again.

## Implementation and failure behavior

`@rove/plugin-tools` uses the generator's TypeScript through its public solution-builder watch API. The completion callback uses TypeScript diagnostic codes and reported errors, not localized console messages or the solution callback's absent error-count argument. Reflection runs only after a successful compiler cycle that processed a program, plus the initial watch pass. Unchanged generated declarations do not cause repeated reflection.

Every generation uses a fresh original `typertPlugin` instance because the original hook caches its workspace analysis. During the bundler watch process, the SDK's `@rove/plugin-tools/typert` helper keeps that original hook's decorator transform and delegates artifact emission to the compiler watcher. This prevents the long-lived bundler hook from overwriting current metadata with its cached first result. Ordinary builds retain the original hook's emission. Plugin configs must use the SDK helper, as the starter does.

The original analyzer, emitter, artifact format, TypeScript compiler, bundler, HMR and runtime metadata ownership are unchanged. Rove adds build orchestration, not another generator or runtime invalidation mechanism. Both compiler watchers and the bundler remain children of the development command; interruption stops them and an unexpected child exit stops the other stages.

Keep the starter's `noEmitOnError` setting. A TypeScript failure prevents that project's new implementation output and suppresses reflection for the face until compilation succeeds. Typert contract errors are reported separately and leave the watcher running so a subsequent source repair can retry. TypeScript emission, metadata generation and bundling are separate stages: a Typert failure does not roll back already emitted JavaScript, and a valid edit can produce intermediate bundles before its updated metadata is bundled. Repair generation errors before relying on changed APIs or exporting the package. Do not run a full build concurrently with development watchers.

## Verification

The independent authoring Electron scenario exercises the packed SDK outside the checkout. It adds and removes a Client method/event during development, changes a type-only declaration, inspects their live contracts through actual Agent tools, and uses a generated plugin to call the added method and observe its event without page navigation. It checks Client type-error retention, Host generation failure/repair, changed Host Remote artifacts, the original pre-restart metadata cache, successful typed consumption after restart, and Client compilation failure after the Remote method is removed. Existing Host-only provider, dependency reactivation, activation failure/repair, terminal retention, tarball installation and Client composition checks remain in the same scenario.

The final source Electron scenario passed on Linux, including the type-only edit and all API addition/removal, generation recovery, Remote restart and retained-owner checks. The managed Client API scenario also passed: it builds with the current packed SDK, installs the archive into the independently prepared runtime through the original registry transaction, composes it through Agent tools, reloads the page and removes the package. Source and installed screenshots were reviewed. Node syntax checks, the generated runtime API gate, all 4,012 Harness hashes, both shell hashes and affected documentation links passed. The test-owned compiler and bundler processes exited.

These scenarios use scripted model responses. Public SDK distribution, arbitrary upstream package compatibility, cross-platform watching and real-model authoring quality remain in [Product completion](09-product-completion.md).
