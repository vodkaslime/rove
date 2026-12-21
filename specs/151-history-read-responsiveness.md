# Cold-history responsiveness

**Status:** The scheduling correction is implemented in `0.1.0-alpha.10-dev.15` source. The independent complete build, renderer/release-scenario and separate event types, import/API/shell checks, nine event/Remote/HTTP cases and eighteen original history cases pass. Its matching large-history diagnostic also passes the measured responsiveness targets; native behavior and delivery remain unqualified. The prepared alpha.9 default and frozen dev.11 through dev.14 candidates remain unchanged. This work retains every requirement in [Product completion](09-product-completion.md).

## Observed behavior

Complete event search pages through the original query provider. A cold observation first prepares a complete original Session; the page size does not bound that preparation's memory or synchronous work. The retained dev.14 application searches 24,000 synthetic events across six Sessions, about 51.4 MiB of logical JSON, with all 306 matches returned once in 11 pages. The measured complete cold search takes 314 ms and its largest Host heartbeat gap is 39 ms. These data use independent random hexadecimal payloads rather than a repeated compressible string.

A single 65,536-event Session contains about 268.6 MiB of logical JSON. Against the same frozen application, complete cold search takes 1.42 seconds and has a 658 ms Host heartbeat gap. Repeating the search takes 616 ms with a 23 ms maximum gap. The original Zstandard reader yields between frames on a 500 ms interval; cold preparation accounts for the long pause. The benchmark's target is a maximum 250 ms Host heartbeat gap, so this candidate fails the large-history responsiveness target despite returning all 830 matches correctly.

The original observation cache retains complete prepared Sessions by count, not bytes. The measured large cold read retains roughly 273 MiB of additional JavaScript heap after collection. Peak whole-process RSS is also recorded; it includes the complete desktop Host and is not a per-feature allocation claim. This work does not establish bounded memory for arbitrary histories or concurrent clients.

## Correction

The original decoder, scanner, Session preparation, query provider and ownership remain in use. The checked import changes only the existing frame-boundary scheduling interval from 500 ms to 16 ms in the source, emitted ESM and bundle. The same original `scheduler.yield()` and cancellation checks run more frequently. There is no new persistence format, search index, reader, worker or plugin evaluator. Individual frames, individual JSON values and complete-event serialization still contain synchronous work.

The isolated prototype runs the same large workload with a 39 ms maximum cold-search heartbeat gap and a 1.38-second complete search. Exact results, cancellation, retry, released observation leases, unchanged Agent ownership and original history byte checks pass. A 64 MiB scalar and complete-event read also pass the measured 250 ms target, but the latter is close to it at 245 ms. These are measurements on one Linux machine while other qualification work runs, not universal latency guarantees or native UI acceptance.

## Reproduce and inspect

Run the maintained diagnostic against an already built checkout. It does not build or launch Electron, requires a new output directory and retains its synthetic histories and JSON report:

```sh
node --expose-gc scripts/measure-conversation-event-search.mjs /absolute/path/built-checkout /absolute/path/new-evidence
node --expose-gc scripts/measure-conversation-event-search.mjs /absolute/path/built-checkout /absolute/path/new-large-evidence --long-session
```

Fixture allocation runs in a child process. Measurements sample Host heartbeats and process memory, time every page and original observation, and check exact known event addresses rather than trusting the search output. Cancellation targets the actual fixture Session, not the new empty Session created at boot. Exact-event validation occurs after timing because the Client displays returned text without parsing it. Cold means a fresh Host observation cache; the OS file cache is not dropped.

Evidence is in `.artifacts/raw-event-search/performance-varied`, `performance-targeted-long` and `performance-scheduling-prototype`. Earlier attempts remain retained: the first driver rejected the original query provider's correctly wrapped cancellation error; an intermediate large-read measurement included diagnostic JSON parsing; initial cancellation measurements could target the fresh empty Session. Those attempts do not replace the corrected observations. The prototype modifies only the separate integration workspace; frozen release bytes are unchanged.

## Remaining acceptance

The independent dev.15 candidate contains 6,602 source inputs and 6,930 built files. Its own large-log run returns all 830 matches in 28 pages, with a 48 ms maximum cold-search heartbeat gap. Cold cancellation settles 129 ms after scheduling a 100 ms timer; prepared-scan cancellation settles within 1 ms of scheduling. The 64 MiB complete-event read takes 233 ms. All observation leases release and original history bytes and Agent identities remain unchanged. These measurements and the 27 passing behavior cases are retained in `.artifacts/history-read-scheduling`; they do not qualify native UI or all workloads. The matching 235-package runtime passes offline preparation and executable checks. The exact dev.15 SDK archive passes independent consumption and an actual dev.14-to-dev.15 author upgrade. Source, installed, portable, AppImage and remote desktop acceptance and complete release delivery remain required; both packaging variants are being prepared and source/managed native checks are queued behind the corrected AppImage crash fixture. Broader concurrent histories, sustained memory, large individual frames and values, network serialization, rendered event text and other platforms remain open.

The dev.11 full configured qualifier also exposes two actual-AppImage crash-test failures: the fixture kills the AppImage launcher rather than the Electron child. The corrected fixture obtains the main PID from Electron, records both identities, sends SIGKILL and verifies process exit. Types pass; focused native verification is queued behind the still-running qualifier in `.artifacts/appimage-crash-target`. Original failures, application bytes and the full release requirements remain retained.

## Subsequent concurrent and delivery evidence

Three real original-Gateway Client transports complete concurrent searches, cancel one Client independently and retry it. Five rounds of three new Client transports retain stable post-GC heap use (about 0.39 MiB growth in the scoped diagnostic), but dev.15 retains about 269 MiB after Host disposal. Heap analysis identifies the original preset module's lazy registry pruning. The successor [Host release](152-host-release.md) addresses this with the existing public operation; frozen dev.15 remains unchanged. Reports are in `performance-repeated-clients`, `performance-disposal-scope` and `performance-disposal-heap` under `.artifacts/history-read-scheduling`.

Both dev.15 packaging variants now pass exact content, local release staging and bundle verification. The corrected AppImage fixture passes both actual local-draft and remote-client crash journeys against unchanged dev.11 bytes. The original full dev.11 qualifier remains failed; these supplemental passes do not turn it green. The queued dev.15 source run fails before searching: the seeded parent uses a model that the desktop fixture has not configured, leaving its message input disabled. The other three source cases and managed stage did not execute. That failure requires repair and matching native requalification; packaging does not establish desktop acceptance.
