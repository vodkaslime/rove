# Host release

**Status:** Implemented in `0.1.0-alpha.10-dev.16` source. The independent candidate passes the complete build, renderer/release-scenario and event types, import/API/shell checks, 43 behavior cases and concurrent large-history measurements. The matching 235-package runtime and exact SDK consumption/dev.15 upgrade pass; native application and release delivery remain required. The prepared alpha.9 default and frozen dev.11 through dev.15 candidates remain unchanged. Every requirement in [Product completion](09-product-completion.md) remains active.

## Observed failures

Five rounds of three Clients searching a 65,536-event Session leave repeated heap use stable, but disposing the final embedded Host retains about 269 MiB after garbage collection. Heap analysis identifies the original preset module's `mounts` registry retaining a disposed subtree and its cold history cache. Harness prunes that registry on observation or another mount, so this is bounded lazy retention rather than evidence of unlimited growth. The final Host has no later operation to trigger it.

After pruning, the history and query implementations collect, but the first desktop Context remains referenced. The original Workspace module's private `unchangedSentinel` Error captures its importing Loader in V8 call-site objects. That sentinel never exposes its stack: the original transaction recognizes it by identity to suppress unchanged writes and notifications.

A separate regression reproduces an error when the protocol closes the Cordis root before the application calls `dispose()`: the native shutdown path tries to append a Session status after its provider has been removed.

## Changes

Rove invokes the original public `livePresetMounts()` after awaiting Cordis root teardown, including failed startup. That original function removes only records whose fiber has a null UID; live presets belonging to another Host remain registered. It is imported through the package's public entry so it observes the same registry as the Loader. Preset composition, authorization, teardown ordering and the registry implementation are unchanged.

The checked Workspace import clears only the private sentinel's unused stack in source, emitted ESM and package bundle. The same Error object, message, equality check, transaction and no-op behavior remain. Native shutdown reads its optional Session adapter through the original Context lookup after protocol/provider withdrawal.

## Evidence and remaining acceptance

Evidence lives in `.artifacts/host-preset-release`. The unchanged dev.15 runtime fails the GC regression. The isolated prototype releases the runtime, Context, query and persistence WeakRefs after concurrent search; repeated and disposed heap growth meet the existing 64 MiB diagnostic targets. Search results, cancellation, leases, Agent identities and history bytes remain checked by the maintained diagnostic. Initial failures are retained, including a fixture that incorrectly expected desktop execution without a configured model; its correction uses the existing deterministic streaming model fixture.

The maintained subprocess regressions cover first-Host collection, two simultaneous Hosts, prior protocol-root disposal, failed shutdown and failed startup after preset mounting. They require collection before any subsequent preset observation could hide retention, and exercise an independent Host's terminal and actual Agent request. These are Linux Host checks, not native UI, live-model quality or cross-platform release evidence.

Broader long-running workloads, active operations during shutdown, native application/remote restart, complete application release qualification remain required. The original active-Host history cache still retains whole prepared Sessions by count; this change makes no arbitrary-history memory-bound promise.

## Independent candidate

The frozen dev.16 candidate contains 6,605 source inputs and 6,933 built files. Its 43 passing behavior cases cover nine event/Gateway/HTTP cases, eighteen original history cases and sixteen Host release/preset/workspace cases. Three concurrent Clients return all 830 matches in 28 pages each; the cold measurement has a 54 ms maximum Host heartbeat gap and cancellation settles 109 ms after scheduling a 100 ms timer. Five repeated Client rounds grow post-GC heap by about 0.42 MiB. After Host disposal, heap use is about 3.70 MiB below the initial sample and all four WeakRefs are cleared. The report does not imply a universal latency or memory bound.

The matching 235-package runtime passes offline preparation and executable checks. Its exact SDK archive passes independent consumption and a dev.15-to-dev.16 author upgrade in 78.9 seconds. Both preceding dev.15 packaging variants and the two corrected actual dev.11 AppImage crash cases pass. The corrected model-route search fixture then reaches a real native navigation gap in unchanged dev.15: the child pane has no Conversations control, so the nested search cannot reopen its dialog. That failed source command and the unexecuted remainder remain recorded in `search-execution.json`; no native search pass is claimed. The maintained scenario keeps a separate no-model search preflight before configuring a model for draft checks. Matching native delivery and the full product scope remain open.
