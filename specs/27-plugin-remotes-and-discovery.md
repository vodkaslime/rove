# Plugin Remotes and live discovery

## Package workflow

An installed Host package can expose its own service namespace through Harness's original Typert Loader and Gateway. Export `./typert` with the Host `TYPERT` contribution, provide the corresponding service, and publish strict invocation descriptors. The Loader discovers the artifact from its owning package tree, registers its schemas, reflection model and invocations, and withdraws them with the entry. Declared malformed artifacts fail startup with the package identity.

The Client mounts the matching `{ package, descriptors }` contribution through `ctx.remote.$mount()`. Consumers declare the resulting `remote.<namespace>` dependency. A package that mounts its own descriptors can then use `ctx.inject(['remote.<namespace>'], ...)` for its consumer. The registration, namespace and consumer effects remain owned by their original Cordis Fibers.

The native carrier forwards registered unary requests and streams to the original Gateway. Connection owns its envelope validation; the Gateway owns endpoint selection, strict argument/result codecs, cancellation, lookup providers and the reserved event protocol. There is no namespace allowlist in Rove. A Client declaration supplies no missing Host implementation. Unknown endpoints, withdrawn definitions and invalid payloads retain the original errors.

## Lifetimes

Caller cancellation closes pending unary and stream requests. Page replacement closes the previous page's subscriptions and a new page can subscribe to the same retained Host service. A service also owns its provider shutdown independently of the Context of each caller: capture its lifetime in the constructor's Context and combine it with each call's cancellation. A pending subscription must wake when either owner stops. The independent counter package exercises this pattern; it does not change Harness's cooperative disposal model.

## Agent discovery

The `RoveRuntime` Inspect Provider reads the live Host Typert package models on every query. Its `services` method lists only mounted service names. An exact lookup returns the installed package's public member signatures, documentation and referenced types when published, followed by the generated Rove catalog or upstream reference for other known services. A service without published metadata is identified explicitly rather than given invented methods.

The directory returns `{ services: [{ key }] }`. Method signatures belong to
`input: { service: 'exactKey' }` queries. This keeps ordinary discovery within
Harness's original result budget; a previous directory expanded every service's
methods and lost names when the result was pruned. See
[Compact service discovery](157-compact-service-discovery.md) for the reproduced
failure, correction and qualification limits.

The `events` method lists the Rove event declarations generated from source and the Host event declarations published by loaded packages. `input: { event: 'exact/name' }` returns the matching declarations and their package type metadata. Event declarations describe listener arguments and dispatch mode; they do not assert that an event producer is currently emitting. Removing a package withdraws its reflected service and event metadata. The original upstream Service and Event Inspect Providers remain reference catalogs.

Temporary plugin code retains Harness's plain JavaScript format and supplied symbols. Installed package discovery does not add ambient imports to temporary source. Independent Host Typert/Remote generation and package builds/export are covered by [Plugin authoring](29-plugin-authoring.md). [Published Client APIs](50-client-plugin-reflection.md) adds Client-face generation, Fiber-owned registration and the `RoveClient` provider for live installed-package service/event discovery. Canonical upstream names and published-package qualification are documented in [Harness package compatibility](60-harness-package-compatibility.md); other versions and missing application services require separate qualification.

## Evidence

`packages/runtime/test/plugin-remotes.test.ts` composes a real external package through Include. It checks strict invocation validation, endpoint matching, cancellation of pending reads and calls, provider shutdown, withdrawal and malformed-artifact refusal. The agent-facing tools discover the package's service and event, run a temporary plugin that calls the service and renders an observed change, and stop seeing the metadata after removal.

`tests/plugin-remotes-desktop.spec.ts` loads the independent Client factory in real Electron, invokes the service, receives live values, pauses and resumes its subscription, and refreshes the page while retaining the Host count. Diagnostics verify that the previous subscription is released. The rendered interface is recorded in `.artifacts/rove-plugin-remotes.png`. These checks use local fixtures and do not establish real-model generation quality or cross-platform qualification.

Milestone verification passed on Linux: `pnpm typecheck`, `pnpm test` (89 runtime tests and four model-profile tests), `pnpm desktop:build`, the generated API gate and all 2,926 pinned source/artifact/manifest hashes. Nine focused Electron scenarios covering independent Remotes, package delivery, dynamic plugins, Client approvals and Settings passed; the Settings failure-injection test was updated to forward the current path-bearing IPC request. The final inventory-retry and generated-settings-card scenarios passed after that fixture correction.
