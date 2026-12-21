# Client service member discovery

## Problem and behavior

The original Client reference catalog returns exact `locale`, `sessions` and
`slots` contracts of 8,706, 17,378 and 16,769 rendered characters. The original
tool-result pruner truncates all three. A retained regression reproduces this
through the original Client registry, Host routing and tool renderer.

Development source `0.1.0-alpha.10-dev.26` extends the existing Client `Service`
provider's `listService` method:

- Omit input to obtain the unchanged original service/signature directory.
- Supply `service` for its original description and access rules plus member
  signatures.
- Add `member`, copied verbatim from a returned signature, for complete original
  member documentation and unique referenced `typeNames`.
- Add `type`, copied from those names, for every matching complete declaration.

Properties and overloads use exact signatures. Selected member responses retain
parameter, return and failure documentation. Unknown selectors return
`mode: "missing"` with navigation instructions; incomplete selector combinations
return `mode: "invalid"`. These are valid query responses so the original routing
can settle instead of waiting for another Client. Input schema validation and
provider exception handling retain their original owners.

The checked importer adaptation covers source, emitted ESM and the Client bundle.
The generated catalog, `queryServiceApi`, Event queries, published-package
`RoveClient` API, evaluator, Gateway, approvals and Cordis effects are unchanged.
All three presets and module-authoring guidance explain the new navigation.
The current catalog has eight services with at most nine members per service;
this change does not introduce pagination or promise a size bound for future
catalogs or individual declarations.

## Verification

Four focused runtime cases pass, covering all 211 current service/member/type
queries, original Event results, missing and invalid selectors, and retention
of the exact registration declaration in a later model request after session
pruning. The largest result is the unchanged 6,796-character directory. The
`slots` directory is 803 characters, its registration member is 2,932 and the
selected `SlotCore` response is 3,284. Full member documentation and declarations
are compared with the original catalog rather than abbreviated expectations.

Production build, direct Client-source typechecking, separate runtime/native
test types and API/import/shell gates pass. Two retained independently built
upstream trees reproduce all 5,058 import records. Only the three reviewed
Client provider forms and the build-package version manifest change; no new
upstream compilation is claimed.

The original desktop approval/update/repair/disposal scenario passes. A separate
source desktop scenario queries the three formerly oversized services, retains
the selected declaration in later model requests, registers an interactive
workspace view, requires the original user approval, increments its counter and
removes the view on stop while retaining the terminal. Its screenshot and actual
application receipt are reviewed. The first two attempts fail because the new
test supplies an overlong plugin ID prefix and then duplicates the containing
pane's accessible name. Both failures and drivers are retained. Only the test
inputs/selectors change; application bytes, assertions and deadlines remain
unchanged for the passing retry.

Evidence is retained in `.artifacts/client-members/`, including the original
pruning failure, import review, runtime results and native receipts. These
scenarios use scripted model decisions and do not qualify real-model authoring.

## Remaining delivery

The prepared default remains dev.20. The matching dev.26 235-package runtime and
SDK pass preparation, independent consumption and an actual dev.24 author
upgrade. The expanded source delivery run fails its original post-approval
busy-state assertion; [desktop state refresh](162-desktop-state-refresh.md)
records the diagnostics and successor correction. Installed/portable/AppImage
journeys and complete successor release qualification remain required. The
release command now includes this Client discovery scenario and dev.25's
event-listener scenario in all four application carriers. The full product
scope, real-model creation/repair, public delivery and cross-platform work remain
open in [Product completion](09-product-completion.md).
