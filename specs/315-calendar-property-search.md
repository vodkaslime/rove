# Calendar properties in mixed-library search

Status: implemented with scoped final-build Linux qualification. This increment belongs to
K01/K05; all forty original requirements and the three-layer program remain open.

Native properties and Markdown frontmatter already support calendar dates, but
library search only offers substring matching. Add an inclusive date range on a
named property through the original LibraryQuery, saved-content indexes and
Inspect discovery. Reuse the existing per-editor property definitions to suggest
names and calendar controls. Undeclared properties can also use a calendar filter.

Only valid `YYYY-MM-DD` string values match. Missing, empty, malformed, timestamp,
array and number values do not become dates. Bounds are optional, inclusive and
validated before filesystem traversal; reversed ranges fail explicitly. Text
matching remains backward compatible. Filtering never writes source files.

The filesystem's original stat API does not expose Markdown modification times.
Property dates must remain separate from native document modification filters;
neither discovery time nor an arbitrary frontmatter field invents that metadata.

Qualification covers native/Markdown values, leap days, bounds, combined filters,
pagination, invalid queries before traversal, outside changes and exact source
preservation. Actual desktop checks cover shared settings, undeclared properties,
calendar/text switching, keyboard access, narrowed mixed results, restart and
EN/ZH dark/light/narrow layouts. Existing library, frontmatter and property-definition
workflows remain regressions. No model inference or daily profile changes apply.

## Qualification findings

Initial renderer checks caught a misplaced preference reference and stale compiled
locale types. The library now receives definitions from its owning source
controller's subscribed settings; rebuilding restores current locale declarations.
The original 37-case domain run passes before the final request fix. The strengthened
bridge case initially had a test-only unresolved dependency import; it now imports
the original JSON validator through the existing vendored source path.

Desktop runs 01/02 reproduce a real transport defect: clearing optional filters
leaves own properties with `undefined`, which the original Harness Client correctly
rejects because calls carry JSON only. Native and mixed library requests now omit
undefined optional keys, including optional date bounds. No runtime or transport
rule changes. An independent fixture module calls the original EditorService and
verifies the actual Client/Host path; domain coverage uses the original JSON
validator, DocumentSession and Host handlers.

Run 03 passes mixed results, inclusive bounds, malformed-range errors, text/calendar
switching, exact source preservation, outside changes and restart. Its final
narrow-layout step races the original responsive library dismissal. The fixture
now waits for that observed dismissal before reopening navigation. Run 04's
preflight used an incorrect historical test filename; it launched no desktop and
changed no prior evidence. Corrected complete qualification is recorded below.

## Accepted checkpoint and remaining scope

Final build 02 retains 265 matching source inputs and 842 matching compiled outputs.
All 37 affected domain cases pass on unchanged final source, including the original
Client JSON boundary and Host request chain. Renderer, Host and all affected scenario
types pass, as do the original Harness, shell, API, Slot and i18n gates (2,852 EN/ZH
messages in 289 owned sources).

Run 05 passes all six desktop journeys on that same build: calendar search,
independent library access, library layout, Markdown metadata, Markdown reuse and
property definitions. The new journey verifies independent module queries with
omitted optional fields, shared-definition calendar controls, undeclared dates,
inclusive bounds, invalid-range errors, exact source preservation, outside changes,
restart, keyboard dismissal and Chinese/light/narrow controls. Two screenshots
have been visually inspected and retained with hashes.

The outer run-05 launcher exited 143 while its original isolated test continued.
The inner run subsequently finished all six cases with exit 0. Recovery restored
all 160 prior evidence file hashes; the final checkpoint has no owned processes.
The outer exit is not rewritten as success. These boundaries, prior failures,
types, source/build hashes and all forty retained requirements are recorded in
`.artifacts/calendar-search-final-validation.json`.

This closes the scoped calendar-property increment. Markdown file modification
timestamps, wider library scale/discovery, cross-platform and sustained-use quality,
and complete acceptance of all three layers remain open. No document data is
coerced, no alternative search/runtime is introduced and no daily profile or model
configuration was changed.
