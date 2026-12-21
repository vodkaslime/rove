# Event payload discovery

## Observed problem

The dev.24 `RoveRuntime.events` directory fits the original tool-result budget,
but all 25 exact event responses exceed it. Each exact response includes every
Rove type or every service/object type from the publishing package. For example,
`module/views` renders 18,374 characters. The original renderer and pruner
reproduce the loss of complete information before this change. The original
response and failing regression remain in `.artifacts/event-inspection/`.

## Query behavior

Development source `0.1.0-alpha.10-dev.25` extends the existing
`RoveRuntime.events` method with the following navigation:

- Omit input to list declared events, their signatures, modes and packages.
- Supply `event`, copied from that directory, for complete listener documentation
  and transitive `typeNames` for each matching publishing package.
- Add `type`, copied from those names, for all complete declarations with that
  name in the matching event contracts. Each returned contract retains its
  publishing package; contracts that do not reference that type are omitted.

Exact listener queries retain signatures, modes and published documentation,
including full JSDoc. Type names are unique within each contract. Multiple
declarations sharing a name remain available, and each declaration contributes
its dependencies to the closure. The shared package/Rove closure also preserves
these dependencies for service member queries. Original reference catalogs keep
their own closure implementation.

An unknown event, a type query without an event, or a type absent from the
selected event produces an explicit navigation error. Package withdrawal
removes its declarations and referenced types. A declaration still does not
assert that a producer is running. Event-only consumers that previously read
`types` must query the needed names separately.

This changes the application inspection result, using the existing Harness
registry, tools, Gateway and pruning policies. It does not alter event dispatch,
Host/Client execution, approvals or plugin effects. An individually enormous
documentation block or type declaration can still exceed the result budget;
the implementation does not promise a universal size bound for future packages.

## Verification and delivery

The original failing regression and read-only projection remain retained. The
implemented path now passes all 370 current directory/event/type queries through
the original tool renderer and pruner. Its largest result is the unchanged
5,575-character directory; the `module/views` listener contract is 576 characters
and its exact `ModuleView` declaration response is 651. A later actual model
request retains that complete declaration after original session pruning.

All 24 relevant runtime cases pass, including published-package event use and
withdrawal, full JSDoc, cyclic dependencies and multiple declarations with the
same name. The 11,828 current service/member/type queries still pass, with their
previous largest result of 7,907 characters. Production build, separate
inspection/native scenario types and API/import/shell gates pass. Both retained
independent upstream builds reproduce all 5,058 import records; only the build
package version manifest changes. No new upstream compilation is claimed.
The first expanded desktop scenario exceeds its unchanged 90-second total
deadline after completing event discovery, all 66 Slot keys and plugin
activation; its screenshot, receipt and original driver are retained. Event
acceptance is then separated from the existing full Slot/lifecycle scenario.
No application bytes, existing assertions or deadlines change for that split.

All four resulting source desktop scenarios pass. Workspace, Creator and PTC
retain their original filesystem, Slot, frame-restoration, terminal and stop
checks, and each receives the updated event guidance. The independent event
scenario discovers the listener and payload, retains the exact declaration in
a later model request, runs a real Host listener, renders another plugin's
updated data, and proves that further publication cannot restore a stopped
listener. All four screenshots and application receipts are reviewed. The
6,290 recorded application inputs remain unchanged through the final run.
These use scripted model decisions, not actual model-generated programs.

The prepared default remains dev.20. Dev.24 delivery evidence is retained
separately. Matching successor delivery, complete release qualification and the
full requirements in [Product completion](09-product-completion.md) remain open.
No successful real-model authoring or repair outcome is claimed by scripted
inspection and lifecycle checks.

## Client follow-up

A separate read-only dev.24 desktop audit retrieves both `RoveClient` directories
and the original Client `Service`/`Event` directories. The default composition
has no published Client contributions in `RoveClient`; this is not a measurement
of third-party package APIs. All four native directory responses fit the
original budget, and the screenshot and application receipt are reviewed.

The original pure Client reference catalog reproduces both native directory
responses exactly. Among its 14 directory/exact queries, three service contracts
are oversized: `locale` at 8,706 characters, `sessions` at 17,378 and `slots` at
16,769. `.artifacts/event-inspection/client-catalog-sizes.json` retains these
measurements. Progressive access to those Client contracts remains required;
the Host event correction does not fix them. The existing Client providers and
original reference catalogs are unchanged by this implementation.
