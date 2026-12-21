# Published Client plugin APIs

## Developer and Agent workflow

An independent source plugin can now publish its Client-owned Cordis services and events through Harness's original Typert artifacts. The starter counter exports `CounterViewState` and `CounterViewSnapshot` from its Client entry, declares `exampleCounterView` and `example/counter-view`, and uses the service to own its displayed heading. Its Host count still belongs to the separate Host service.

The original `cordis_inspect_list` tool exposes the desktop's `RoveClient` provider. Agents query it through `cordis_inspect_query` with `platform: 'client'`:

- `method: 'services', input: {}` returns published services that are currently mounted, with package identity and member signatures.
- `method: 'services', input: { service: 'exampleCounterView' }` returns the exact generated contract, documentation and referenced types, plus `available: true`.
- `method: 'events', input: {}` lists event declarations from loaded Client package contributions.
- `method: 'events', input: { event: 'example/counter-view' }` returns matching declarations and their package type metadata.

An absent exact service returns `available: false`; an absent event returns an empty `events` array and `requestedEvent.available: false`. These are successful observations. Harness accepts the first valid page answer and keeps unsuccessful page responses pending, so ordinary absence must not be represented as a provider exception. Unexpected provider failures retain the original wait/cancellation behavior. Event availability describes a loaded declaration, not evidence that an event is currently emitted.

A generated Client can declare the published service in `inject`, call its methods and subscribe to its events. It retains the original plain JavaScript format, activation approval and guarded Context. Reflection grants no additional access and does not make arbitrary npm imports available in temporary code.

## Build and package contract

The source package declares the original `./client/typert` export pointing to `lib/typert.client.js` and `lib/typert.client.d.ts`, and includes both files in its npm `files` list. Keep public service/event declarations reachable from `src/client/index.ts`; JSX components can remain in adjacent `.tsx` files.

The standalone command compiles and bundles the Host with the existing Host Typert hook, then invokes the unchanged Typert workspace hook for the Client face before Client TypeScript compilation. That ordering lets Client code import its own generated artifact on a clean build. The hook analyzes source without its redundant TypeScript diagnostic pass; the subsequent Client compiler must succeed before the browser bundle is published. Typert's own annotation, export and model checks remain active. A failed build can leave earlier artifacts on disk, as in the existing build workflow; it is not a transaction over every output.

The standalone build uses the short `reflect-client.mjs` orchestration entry; development generation is described in [Watched plugin APIs](53-watched-plugin-apis.md). The analyzer, emitter, manifest validation, artifact representation, TypeScript compiler and browser bundler remain Harness's implementations. The generated declaration intentionally types `TYPERT` as `unknown`; the starter imports `TypertContribution` as a type and registers the generated value through `ctx.typert.register(TYPERT as TypertContribution)`. The registry type augmentation comes from the package's root type entry; that type-only import does not bundle its Host implementation.

The plugin declares the original Typert registry as a Client package dependency and runtime `inject` requirement. It registers the contribution from its own `apply` context, so the original registry owns it as a Fiber effect. No separate metadata registry, schema generator, evaluator or reload protocol is introduced. The Client bundle contains its own generated contribution, and normal package export/installation carries the same bytes.

## Lifetime and development

`RoveClient` reads the page's original Typert registry on every query and filters service contracts through the live Context. It caches neither packages nor service availability. The app installs this provider through Harness's original Client Inspect registry; the existing Host mirror and Remote carrier deliver requests and answers.

The existing Client HMR path disposes the previous plugin before activating its replacement. Its service, metadata and subscriptions retract together. A failed replacement leaves no old contract advertised as current. Repairing the plugin registers one new contribution. Page reload recreates Client state and metadata while the retained Host keeps its own count. Removing an installed package removes its Client contribution through the original managed restart flow.

TSX and CSS edits retain the existing hot-reload workflow. [Watched plugin APIs](53-watched-plugin-apis.md) adds Client service/event regeneration after successful compiler cycles; the existing Client HMR path replaces those declarations with their owning plugin. Host artifacts also regenerate, but changed Host contracts require restarting Rove because its original Loader caches metadata. Package/manifest changes require restarting development. Host implementation reload is covered by [Host plugin development](51-host-plugin-development.md). Public SDK publication, broader compatibility qualification and arbitrary stateful core-provider replacement remain in the product ledger.

## Verification

The independent authoring Electron scenario creates and installs packed SDK copies outside the checkout. It checks the generated Client signatures, event and referenced types; rejects missing Client metadata exports and invalid Client TypeScript; and verifies that a failed compile leaves the preceding browser bundle intact. Existing Host Remote, purity, TSX/CSS, stream and HMR checks remain in place.

Actual AgentLoop turns use the original Inspect tools to discover the live Client service and event. A generated Client calls the installed service, observes its event and updates both views. Stop removes that consumer while retaining the publisher. Development activation failure removes the service and event declarations; exact absent queries complete with explicit unavailability, and repair restores one contribution. Page reload retains the Host count and recreates one Client contract.

`tests/client-reflection-managed.spec.ts` independently builds and packs the source plugin, deletes its author workspace, publishes only the archive to a local registry fixture, and installs it through the original desktop manager. It exercises Agent discovery/composition, page reload and withdrawal after package removal. These fixtures validate behavior with scripted model responses on Linux; they do not qualify real-model authoring quality or other platforms.

The final Linux checkpoint passed 186 application tests, typechecking, the generated API gate, 4,012 Harness source/artifact hashes and two shell source/license hashes. Three source Electron scenarios passed across independent authoring and Client composition, dynamic activation/render recovery, and slots/theme ownership. A fresh 184-package offline seed passed both managed Electron scenarios for published Client APIs and registry installation/update/incompatible-update/removal. Source and installed screenshots were reviewed. The imported Harness implementation and package set are unchanged.

Verification also corrected two delivery problems. A controlled truncate-and-write reproduction showed the original config watcher reading incomplete YAML and coalescing the completed write; the existing composition test now uses complete atomic saves and reports specific failures, as documented in [Core profiles](28-core-profiles.md). Fresh author creation encountered a registry version whose advertised tarball returned 404. Author creation now seeds pnpm resolution from the checkout's locked registry snapshots before pnpm produces the independent project's lockfile. Its complete authoring and installed-package scenarios passed with that baseline. Managed desktop preparation retains Harness's own resolution, package-age policy and offline verification; it does not reuse the development lockfile.
