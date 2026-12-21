# Service member discovery

## Observed problem

The dev.23 real-model attempt receives a 14,950-character exact filesystem
contract. Harness's original result pruning retains 5,159 characters and removes
`readText`, even though service and Slot navigation remain complete. The model
also emits invalid JavaScript and later supplies nonexistent plugin IDs. API
pruning is a separately reproduced issue, not the sole established cause of
the failed creation.

## Query behavior

The `0.1.0-alpha.10-dev.24` source checkpoint extends the existing
`RoveRuntime.services` inspection method:

- Omit input to discover mounted service keys.
- Pass `service` to list up to 20 exact public member signatures. Follow a
  returned `nextOffset` by passing it as `offset` for the next live page.
- Pass that service and `member`, copied from one returned signature, to read
  the selected member's complete documentation and transitive `typeNames`.
- Add `type`, copied from those names, to retrieve all published declarations for that one type name.
- A missing service, missing member, or member query without a service remains
  an explicit error with navigation guidance.

The selector is an exact signature, including parameters and return type. This
works for overloads and properties without parsing or inventing method names.
Published package metadata retains precedence over Rove and reference metadata;
withdrawn packages cease to be discoverable. Published member documentation
prefers the complete JSDoc over its summary. Service-only responses retain
package identity and descriptions but no longer include every method's full
documentation or all type declarations. Existing callers needing those details
must issue a member query and select the needed types. Type names are strings
so a large dependency graph does not spend the result budget on repeated
object wrappers. Type queries retain complete declarations, including multiple published
declarations sharing a name.

Original catalog services retain their access rules, parameter documentation,
return and failure contracts. Selection uses the original `queryServiceApi`
with the chosen member; that implementation computes its referenced types.
For Rove and published package metadata, the same transitive-closure traversal
selects their available declarations. It does not synthesize missing metadata.
The original Service/Event catalogs, Client APIs, execution, Gateway, activation,
approvals and pruning/compaction policies are unchanged.

This separates unrelated methods and type declarations. It is not a universal
output size bound: an unusually large individual signature, documentation block
or type declaration can still exceed the original result budget. Current live
services are checked through the original renderer and pruner.

## Verification and delivery

Evidence is retained in `.artifacts/service-members/`. The regression first
fails against dev.23 through the original tool renderer and pruner. The first member-only implementation reduces the filesystem directory to
2,875 characters and the selected read contract to 1,747 characters. A wider
audit then identifies 109 oversized results among 562 queries, including the
`modules` directory and methods with large transitive type closures. Member
pages and individual type queries address those cases. A second audit covers
11,846 queries and leaves one oversized `commands.execute` member; compact
`typeNames` replaces repeated name-object wrappers to address that result. A later actual model request retains the complete
selected result after the original session pruner runs.

The initial expanded runtime run passes nine cases and fails one incorrect
fixture assertion: `ModuleView` does not refer to a `ModuleAction` type. That
assertion is corrected to exercise the actual `TerminalInfo` dependencies;
the original failed run remains retained. An initial native run passes Workspace, Creator and PTC lifecycles with actual
filesystem reads, before the subsequent type and member-page changes. A schema
validation failure is retained: the original inspection schema subset rejects
`minimum`; offset bounds now use explicit query validation. The failed test
fixture left its model HTTP server open because cleanup was registered after
runtime startup. Its process evidence is retained, that failed run was explicitly
stopped, and fixture cleanup now registers before startup. The final 20 related runtime cases pass. The complete mounted-service traversal
executes 11,828 original tool queries with no pruned result; the largest rendered
response is 7,907 characters. The final filesystem member directory is 2,915
characters, the `readText` member with type names is 1,498, and its exact
`FsTarget` declaration response is 1,604. It preserves multiple `ApprovalRequestId`
declarations published by the original runner. Production build, separate
scenario types, 5,058-file import, API and shell gates and four release-preflight
cases pass. All three final source desktop preset journeys pass with actual filesystem
reads, preserved Host counters and terminal state through two frame
withdrawal/restoration cycles, and no stopped-plugin resurrection. The complete
selected read declaration also remains in a later model request. Final
screenshots are reviewed. The matching SDK archive passes independent creation, build, relocation, export,
migration, failure recovery and an actual dev.23 author-workspace upgrade.
A matching 235-package runtime is prepared separately at
`.desktop-build/runtime-service-members-alpha10-dev24`, retaining the default
dev.20 runtime. All three independently installed, three relocated-portable and three actual
AppImage preset journeys now pass, with application receipts and all six new
packaged screenshots reviewed. Both packaging variants pass exact contents and
local release-bundle verification. All 6,290 recorded application inputs remain
unchanged through that acceptance. `packaged-review.json` records these focused
results. Complete release qualification remains open; the real-model outcome is
recorded below. The
prepared default remains dev.20; the complete product requirements in
[Product completion](09-product-completion.md) remain active.

## Real-model follow-up

The dev.24 Qwen3-4B-Instruct-2507 attempt passes the original provider tool/result
probe but fails the unchanged four-minute creation deadline. Eight model
requests and eight tool calls inspect Slot roots, the live service directory
and the `moduleViews` member directory, then read the input file. All those
inspection results remain intact in subsequent requests. The model does not
query `fs`, an exact member or a type declaration. This attempt therefore does
not establish adoption of the new exact lookup path.

The Host source again puts `await` inside a non-async `apply`, so parsing fails
before activation. Its unexecuted code also invents `fs.read(path)` and turns
read errors into zero counts. A subsequent run invents plugin/package IDs and
is correctly rejected. No plugin or draft exists; refresh, repair, save,
restart and the second task do not run. The reviewed native screenshot shows
the original failure cards and retained terminal. Provider cleanup exits zero,
all recorded evaluation PIDs are absent, and all 6,290 application files remain
unchanged. Evidence is `live-attempt-01/review.json` under this checkpoint.

The original frozen task driver, inference settings, model/quantization,
deadline and stop-on-first-failure behavior remain unchanged. No packaging or
other native jobs run concurrently with inference. This is failed model
qualification, separate from the passing scripted source workflows.

## Remaining event inspection issue

A read-only follow-up checks the unchanged `RoveRuntime.events` path with the
same original renderer and pruner. Its directory fits at 5,575 characters, but
all 25 exact event responses exceed the budget; `module/views` is 18,374
characters. That path still attaches all Rove types or all contributing-package
service/object types. `.artifacts/service-members/event-sizes.json` retains the
26 measured queries. Passing service/member/type discovery does not cover event
contracts. The successor [Event payload discovery](160-event-payload-discovery.md) implements
progressive event/type lookup. It also records separate Client measurements;
those Client reference-service gaps remain open.
