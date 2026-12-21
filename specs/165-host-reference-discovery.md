# Host reference discovery

The dev.29 real-model attempt exposes a second oversized discovery path: the
original Host `Service.listService` reference directory contains 64,443
characters, while the original pruner retains 5,159 and removes the `fs` entry.
The exact filesystem response loses `readText` in the same way. The original
Host Event directory occupies 18,135 characters; some exact event responses
exceed 25,000. The earlier RoveRuntime and Client adaptations do not cover
these original Host reference providers.

The failed model attempt remains failed. These observations establish missing
documentation in actual requests, not a single explanation for generation
quality. Evidence is retained in [inspection catalog](164-inspection-catalog.md#real-model-follow-up).

## Query behavior

From `0.1.0-alpha.10-dev.30`, the existing Host reference providers expose their
original generated documentation in separately selectable results:

| Provider and input | Result |
| --- | --- |
| `Service.listService`, no selectors | Service keys, at most 20 per page. |
| `service` | Original service description and access expressions, with at most 20 member signatures per page. |
| `service`, `member` | Complete documentation for every member matching the exact returned signature, with referenced `typeNames`. |
| `service`, `member`, `type` | All complete referenced declarations with that name, identified by service and member. |
| `Event.listEvents`, no selectors | Event names and modes, at most 20 per page. |
| `event` | Complete original listener documentation, with referenced `typeNames`. |
| `event`, `type` | All complete referenced declarations with that name, identified by event. |

Directory responses include `total`, `offset` and, when needed, `nextOffset`.
Pass `nextOffset` as `input.offset` with the same service selector when paging
members. Omit offsets on exact member, event and type queries. Invalid or
ambiguous selectors fail through the original Host query error path; callers
can correct their inputs and query again. An empty page at or after `total`
has no `nextOffset`.

These are reference catalogs. A documented service or event need not be
mounted or published in the current composition. Use `RoveRuntime` to inspect
live services, and retain original Cordis dependency and ownership rules.

## Ownership and compatibility

The generated Service, Event and Type catalogs and their programmatic
`queryServiceApi`/`queryEventApi` helpers remain unchanged. The adaptation lives
in the existing Host provider, with checked source, emitted JavaScript and
runtime-bundle transformations in `scripts/import-harness-host-reference-inspection.mjs`.
Original registration, scopes, Gateway, validation, pruning, runners and
authorization remain in use. No replacement registry, transport or evaluator
is added. Type queries avoid repeating previously returned member/listener
documentation; the complete original declarations remain available.

Consumers of the former complete directory or exact-service response must
follow pagination and request members and types explicitly. Individual
third-party declarations are still subject to the original output budget;
this does not promise arbitrary-size documentation or arbitrary-package
compatibility.

## Verification and delivery

The unchanged dev.29 application reproduces the loss in a focused regression.
Both retained independent upstream builds reproduce all 5,058 import records
with this adaptation. This is import reproducibility, not a new upstream
compilation. The original Host and Client evaluators remain unchanged.

Focused checks traverse original services, members, events and referenced
types, compare full documentation, apply the actual result pruner, reject
invalid selectors and inspect subsequent model requests. A native journey
uses the discovered filesystem contracts in an approved Host/Client module,
reads changing independent file data without another model request and checks
stop cleanup and terminal identity. Its decisions are scripted; it does not
qualify real-model creation or repair.

Production build, separate strict Host/source and desktop scenario types,
API/import/shell checks and 17 focused regressions pass. The exhaustive
traversal performs 6,625 original Host reference queries; the largest result
is 5,483 characters and no queried documentation is pruned. Both retained
independent builds reproduce all 5,058 import records.

Six source Linux desktop journeys pass: the new Host file reader, Client
reference discovery, Event listening and Workspace/Creator/PTC view restoration.
Actual application receipts and screenshots are reviewed. In the Host journey,
all four Service pages and complete filesystem/listener/type responses survive
actual model requests. The file reader refreshes independently changed data
without another model call, then stops while preserving terminal identity.

Current execution evidence is retained under `.artifacts/host-reference-discovery/`.
Matching runtime/SDK preparation, independent SDK consumption and the dev.29
author workspace upgrade pass. Three independently installed desktop
journeys also pass Host/Client reference discovery, real file refresh, Event
listening, approval and cleanup. Each closes the source bootstrap and launches
the actual installed dev.30 desktop entry; receipts and screenshots are reviewed.
Both manual-download and configured-update Linux packaging variants now pass
exact contents comparison and local release staging/verification. They use an
independent dev.30 source/driver build whose executable application bytes match
the qualified checkout; retained source maps are recorded separately, and the
initial transient-file inventory failure is preserved. `preparation-review.json`
and `packaging-review.json` record this scope. Complete graphical release
qualification and successful real-model journeys require their own results. The prepared default remains
dev.20. The complete scope in [Product completion](09-product-completion.md)
stays active.

The configured complete qualifier has finished all 43 source desktop cases.
The six discovery/view-restoration journeys retain reviewed launch receipts.
The plugin-status review covers 22 Light/Dark measurements and screenshots,
including failed activation after page reconnection; the minimum measured
contrast ratio is 4.98. A separate review covers 14 screenshots from remote
package installation, rejected replacement, startup repair, independent-client
recovery and unchanged published-plugin workflows. These four scenarios have
passing assertions and verified frozen driver inputs, but no persisted
per-launch source identity receipts. Their screenshots do not supply that
missing evidence. The scoped reviews are retained in
`configured-source-discovery-review`, `configured-source-status-review` and
`configured-source-plugin-management-review` under the evidence directory.
Later installed/package stages and the complete release outcome remain
separate; this source-stage result does not promote the default runtime.

The dev.30 coordinator was subsequently stopped intentionally to prioritize
the frozen dev.32 Skill/Slot corrections and real-model follow-up. Its original
reports remain failed: the managed runner exits 130 after SIGINT, with 19
passed cases, one interrupted release-upgrade case and 16 unexecuted cases.
Contents, remote Host upgrade, SDK and all 43 source cases pass. The six
completed managed discovery/view-restoration journeys also have reviewed
screenshots and actual independent-installation receipts. Portable, AppImage,
automatic replacement and the manual variant did not run. All recorded owned
processes exited and frozen inputs remain unchanged. The separate
`complete-delivery-review.json` records this intentional supersession; it is
neither a successful release nor a newly observed product regression. The
final candidate still requires complete release qualification.

## Real-model follow-up

The dev.30 Qwen3.5-9B precise-coding attempt passes its actual adapter probe
but fails the unchanged four-minute creation phase. Ten model requests and
thirteen tools produce no plugin, draft or view. Refresh, repair, saving/restart
and the second task do not run.

Both provider directories and every returned Host reference, Client Slot and
Builtin result remain exact in subsequent requests carrying those results.
The first Host Service page contains 20 of 71 keys in 1,361 characters, with
`nextOffset: 20`. The model does not request another page, an exact method
schema or a filesystem member. The `fs` key is on a later page; it is not lost
to pruning. The model reads actual task data but issues seven identical Slot
queries without `input`. Workspace-root and schema/pagination guidance remain
in all ten requests.

This verifies the corrected directory output in a real model conversation,
not successful authoring. The selected model/configuration still fails to use
the available discovery workflow. The failed screenshot, requests and original
acceptance are retained under `.artifacts/qwen35-model-evaluation/attempt-05/`;
`review.json` records the outcome. Request comparisons are in
`.artifacts/host-reference-discovery/real-model-request-observation.json`.
Application and frozen-driver inputs remain unchanged, and inference and owned
step processes have exited. No retries or deadline changes were made.
