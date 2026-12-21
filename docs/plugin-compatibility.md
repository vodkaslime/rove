# Choose a plugin SDK and target application

Use the SDK archive supplied with the Rove build you intend to run. Rove is
pre-stable: a package name or a successful TypeScript build does not establish
compatibility with another application version. The current locally verified
builds and remaining release work are recorded in [Capability status](../specs/101-capability-status.md).
Public application and SDK downloads are not available yet.

The local dev.40 SDK archive supports explicit release-manifest checks and
verified downloads. Its independent download, installation, dev.39 author
upgrade, relocated offline build and export pass; see [SDK release
discovery](../specs/176-sdk-release-discovery.md) for the evidence and remaining
application-release work. These commands are absent from the dev.39 archive.
The retained dev.40 archive's README predates its distribution qualification;
the command reference remains applicable. See the [initializer
reference](../packages/create-plugin/README.md#check-and-download-an-sdk-release)
for the workflow. Select the downloaded SDK explicitly when upgrading and test
the result against the matching application.

## Select the matching SDK

For a source checkout, the root `package.json` contains the Rove version and
`vendor/harness-import.json` identifies the pinned Harness revision. A prepared
desktop runtime records its application version in `seed/desktop-release.json`.
Use the SDK from that build's release bundle; do not infer the installed version
from a different source checkout or an older command example.

The initializer verifies its distribution metadata, SDK files and lockfile
before creating a project. The resulting `.rove-sdk/release.json` records
`roveVersion`, `harnessRevision`, `packageManager` and the supplied packages.
Keep the complete `.rove-sdk` directory and `pnpm-lock.yaml` with your project.

Replace the archive path below with the matching SDK you have received or built:

```sh
rove_sdk=/absolute/path/to/matching-rove-sdk.tgz
pnpm --package "$rove_sdk" dlx rove-create-plugin /absolute/path/my-plugins
cd /absolute/path/my-plugins
pnpm build
```

The SDK filename can vary; the metadata inside identifies the release. Initial
installation may need registry access. `--offline` requires previously cached
dependencies and does not provide an offline bootstrap. See the
[initializer reference](../packages/create-plugin/README.md) for retry and
integrity behavior and [plugin authoring](../packages/plugin-tools/README.md)
for development and export.

## What compatibility means

From `0.1.0-alpha.10-dev.35`, Host `Tool.listTools` returns a directory of at most
20 visible Tool names. Follow `nextOffset` using `input.offset`, then select
`input.name` for one complete original Tool description and parameter schema.
Omit `offset` when selecting a name. Callers that read all schemas from the
no-input result must make these additional queries. The original
`ctx.tools.schemas(agent)` API, model Tool definitions, Agent scope and dispatch
are unchanged. See [Complete Tool schema discovery](../specs/171-tool-schema-discovery.md).

From `0.1.0-alpha.10-dev.34`, `module_api` returns a compact, complete Rove
source-review and save guide. Its input and `{ guide }` result are unchanged.
Use the bundled plugin-development Skill and actual inspection tools for
Host/Client service APIs; the guide no longer duplicates their signatures.
See [Complete module authoring guidance](../specs/170-module-authoring-guide.md).

From `0.1.0-alpha.10-dev.33`, the bundled plugin-development Skill keeps its
original workflow and execution rules in a compact entry and links five
reference files. Resolve their paths against the base directory supplied by
the Skill tool and use the ordinary `read` tool for the relevant file. Every
complete reference fits the original per-result budget. The guide retains all
original sections; normal conversation compaction still applies. See
[Complete authoring Skill resources](../specs/169-authoring-skill-resources.md).

From `0.1.0-alpha.10-dev.31`, the bundled plugin-development Skill describes
the actual paginated discovery and exact-member contracts below. Its initial
workflow supplies a nested `input` example. This corrects authoring
instructions without changing tool interfaces or plugin execution; see
[Authoring Skill discovery](../specs/166-authoring-skill-discovery.md). In dev.31
and dev.32, the full Skill can exceed the model result budget. Its `resourceBase` identifies the
installed directory; use the original `read` tool on its `SKILL.md` with
1-based `offset` and bounded `limit` to read relevant sections. Twenty-line
windows preserve all current guide lines through the original result pruner.

From `0.1.0-alpha.10-dev.30`, the original Host `Service.listService` and
`Event.listEvents` providers return paginated reference directories. Follow
`nextOffset` as `input.offset`. Select a service for member signatures, then
add an exact `member` for full documentation and `typeNames`; add `type` for
complete declarations. Select an event for its full listener documentation
and `typeNames`, then add `type` for declarations. Exact member/event/type
queries do not accept offsets. Callers that read all contracts from a single
response must perform these additional queries. The original generated
catalogs, programmatic helpers and live-provider semantics are unchanged.
See [Host reference discovery](../specs/165-host-reference-discovery.md).

From `0.1.0-alpha.10-dev.29`, `cordis_inspect_list` returns a paginated directory
of provider/method names. Follow `nextOffset` using `offset`, and supply
`platform`, `provider` and `method` to read that method's complete description
and input/output schemas. Callers that read schemas from the no-argument tool
result must make this exact lookup. The original registry's programmatic
`list()` result and query routing are unchanged. See [inspection
catalog](../specs/164-inspection-catalog.md).

From `0.1.0-alpha.10-dev.23`, `Slots.listSubTree` returns one live topology level
per query. Query a returned child name as `root` to descend; `childCount` reports
its unexpanded direct children. Existing exact-root queries retain the selected
slot's full contract and occupants. Code that recursively walked a single
complete-tree result must use further queries. See [progressive Slot
discovery](../specs/158-progressive-slot-discovery.md).

From `0.1.0-alpha.10-dev.24`, `RoveRuntime.services` returns a member-signature
directory for `input:{service:"exactName"}`. To receive a member's complete
documentation and referenced `typeNames`, query the same service with `member`
set to its exact returned signature. Add `type` to read one complete declaration.
Service member directories contain at most 20 signatures; follow `nextOffset`
by passing it as `offset` to discover further members. This distinguishes overloads and properties
without guessing method names. Callers that previously read full documentation
or type declarations from a service-only response must make that member query.
The original `Service` reference catalog is unchanged. See [service member
discovery](../specs/159-service-member-discovery.md).

From `0.1.0-alpha.10-dev.25`, an exact `RoveRuntime.events` query returns
listener documentation and referenced `typeNames` for each publishing package.
Add `type` to the same event query to read all declarations with that name.
Callers that previously read `types` from an event-only result must make this
further query. The original Event reference catalog and dispatch are unchanged.
See [Event payload discovery](../specs/160-event-payload-discovery.md).

From `0.1.0-alpha.10-dev.26`, the original Client `Service.listService` provider
returns member signatures for `input:{service:"exactName"}`. Add `member` with
the exact returned signature to obtain full member documentation and `typeNames`;
add `type` to read all declarations with that name. The no-input directory and
original Client Event queries are unchanged. Missing or incomplete selectors
return navigation notes. This reference catalog does not establish that a
service is running, and the published-package `RoveClient` API is unchanged.
See [Client service discovery](../specs/161-client-service-discovery.md).

| Package or workflow | Current support boundary |
| --- | --- |
| A package built with the matching SDK | The supported authoring path. Its declared services, Client dependencies and UI contributions must still exist in the receiving application composition. |
| An existing Harness plugin | Canonical `@deepseek-ai/*` identities are retained. The pinned `0.1.5-alpha.2` baseline covers four unchanged published packages: a reference service, jobs Client, guarded file editor and packaged Skill, exercised in source, independently installed, portable and AppImage Linux applications. These focused results do not establish complete candidate delivery, arbitrary-package compatibility or support for other versions; see the recorded [qualification scope](../specs/60-harness-package-compatibility.md#published-package-qualification). |
| A plugin from another Rove alpha | Test it against the target application. Adjacent application/SDK upgrade checks cover their recorded workflows, not every third-party dependency or API usage. |
| An older `@rove/harness-*` author project | Use the initializer's `migrate` command on the source project. Compiled artifacts without source cannot be migrated by renaming their package references. |
| A custom provider replacing a built-in service | Composition is supported, but individual native operations can require particular providers. Native conversation deletion currently requires the original persistence, storage and query configuration. |

Your plugin's version is independent of the Rove version. Keep its own release
history, while recording which application/SDK pair you tested. Retain the
dependencies and bundle patch needed to reproduce that composition. The
[compatibility specification](../specs/60-harness-package-compatibility.md)
identifies the actual published-package fixtures and optional upstream packages.

## Upgrade an author project

Choose the new application and its SDK together. The SDK's upgrade command
creates and builds a separate copy; its destination must not already exist:

```sh
rove_sdk=/absolute/path/to/target-rove-sdk.tgz
pnpm --package "$rove_sdk" dlx rove-create-plugin upgrade /absolute/path/my-plugins /absolute/path/upgraded-plugins
```

Review `.rove-sdk/upgrade.json`, changed dependency declarations and the new
lockfile. Custom source and dependencies are retained; the command does not
rewrite arbitrary changed APIs. A failed build leaves the copied project and
its report for repair. Keep the original until the upgraded package works in
the target application.

Build and export the new package, then install it in a separate test profile.
Exercise its actual service calls and visible behavior, stop and restart it,
reload the page for Client contributions, and verify removal. For stateful
plugins, check the data that must survive application restart. Declare a target
version tested only after those workflows pass. Dev.40 supports an explicit
release-manifest update check and verified download; it does not select a public
channel or upgrade projects automatically. A passing upgrade does not guarantee
arbitrary-version compatibility or establish supported downgrade behavior.

## Development and installation lifetimes

Implementation hot reload replaces the affected plugin and resets its local
state. Changed Host API metadata requires an application restart because the
original Loader caches it. Managed package installation and updates also
restart the Host, ending terminal processes and background jobs; save useful
temporary modules and layouts first.

Saved source can reopen a module after restart. Arbitrary live JavaScript state
is not restored. A Client plugin needs a connected page. These are the original
Harness execution and lifecycle mechanisms described in
[current capability limits](../specs/101-capability-status.md#inherited-constraints-and-current-product-limits).

When reporting a compatibility failure, include the application version,
`.rove-sdk/release.json`, plugin version, relevant dependency declarations and
composition, and the exact failed operation. Use the author terminal's build
output and **Settings → Diagnostics** for runtime details. Remove credentials
and private project contents before sharing a report.

From `0.1.0-alpha.10-dev.32`, the original Slot catalog generator reads the Rove application and imported sources. Exact Client Slot queries include registration requirements and owner/framework props for the native workspace, toolbar, settings, status and frame contributions. The original live-availability check still controls whether a Slot can be used. See [Rove Slot contracts](../specs/167-rove-slot-contracts.md) for verification and delivery scope.
