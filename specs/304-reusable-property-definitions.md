# Reusable property definitions

Date: 2026-12-15. Status: scoped implementation verified; full program incomplete.

## User-facing behavior

The built-in editor now shares named property definitions between its native
documents and ordinary Markdown files. Supported types are text, number,
checkbox, calendar date, text list and choice. Adding a property remembers its
type; entering the same name in another note suggests and reuses that definition.
The add form explains that definitions are shared and existing values stay intact.

Calendar dates use date controls and ordinary `YYYY-MM-DD` strings. Clearing a
date keeps its date control; no timezone conversion or inferred timestamp occurs.
Choice controls keep an existing value readable even when it is absent from the
current choices. Native text lists now have item editing, insertion and removal.
Markdown lists retain their original targeted YAML operations.

Editor settings include a property-definition editor for adding, renaming,
changing and removing definitions. Apply uses the original revision check.
External modules can configure the same `propertyDefinitions` field through the
existing Settings/Client contract, and open views follow the original mirror.
Configuration never rewrites a note. A stored value that is incompatible with its
definition keeps its original control or source representation and shows a hint.

## Original owners and data contract

`propertyDefinitions` belongs to the existing per-editor settings namespace:

```json
{
  "propertyDefinitions": {
    "recorded": { "type": "date" },
    "kind": { "type": "select", "options": ["Article", "Snippet"] },
    "references": { "type": "list" }
  }
}
```

Up to 128 definitions are accepted. Names are trimmed, nonempty, at most 128
characters, contain no control characters and exclude prototype-related reserved
names. Choices contain 1–128 unique nonempty strings of at most 256 characters,
without control characters. Non-choice definitions have no `options` field.
The original Host validates settings, including external updates, through the
same shared validator.

Supplying `propertyDefinitions` to `configure` replaces that complete map. The
original Settings mutation API applies all supplied fields with one checked
revision, allowing removed definitions and removed choice options to disappear.
Other editor configuration calls retain their existing behavior. The original
Inspect guide documents the field and replacement semantics.

Native values remain in the original document metadata buffer, autosave, recovery
and metadata undo. Markdown values remain in the original CodeMirror buffer and
targeted frontmatter edits; comments, BOM, mixed line endings, advanced YAML and
body bytes retain their original owners. No document format version, second
metadata database, settings runtime or save queue is introduced.

Remembering a definition and inserting a property are separate operations: the
definition is an editor preference, while the property is an undoable note edit.
Undoing a property insertion does not delete its reusable definition. If a note
changes while the preference is being saved, its original edit guards refuse
stale content changes. Unmounting the add form prevents late note insertion.
The form captures its settings revision and refuses to overwrite a later outside
configuration; closing and reopening refreshes the form. Read-only settings can
reuse existing definitions and still allow ordinary inferred property types.

## Qualification

The first actual Host and desktop runs exposed the original schema library's
implicit empty-array default: date definitions acquired an unwanted `options`
array and were refused. The field now explicitly has no default. A second Host
run exposed deep merging of the definition map: removal did not remove prior
definitions. Original checked Settings mutations now replace the supplied map.
Both failures remain recorded; the final Host test checks removal and a choice
definition changing to text without retaining its former options.

The new Linux desktop journey creates native date, choice and list properties;
checks autosaved bytes and metadata undo; reuses the names in a Markdown file;
checks exact comments, BOM and body; changes/removes definitions through settings;
applies external type and choice changes without rewriting the file; refuses a
stale add form; and preserves a manual date draft through application restart.
It then saves through the original shortcut and checks Chinese/light controls
and narrow-pane overflow. No model requests are made.

The original cross-format reuse and appearance journeys passed in the first
regression run. Native/Markdown metadata tests stopped at their property-name
locator: adding a datalist gives the input its standard combobox role rather than
textbox. Their selectors now use the unchanged accessible label. Both complete
original journeys pass in the isolated rerun, including metadata editing, local
files, templates, fragments, search, outside changes and draft/restart recovery.
The earlier failures, screenshots and unchanged-during-run source hashes remain
retained. No product changes followed build 03.

| Evidence in `.artifacts` | Result and boundary |
| --- | --- |
| `property-definitions-domain-04.log` | All 21 final-build affected cases pass: calendar/type/limit checks, native metadata undo, exact YAML, original reuse and Host/file guards, plus actual original-Host settings behavior. |
| `property-definitions-desktop-03.log` | The strengthened full Linux desktop journey passes on build 03, including definition deletion and choice-to-text conversion. Build 02's earlier journey also passed, before those assertions and the map-replacement fix. |
| `property-definitions-regression-01.log`, `property-definitions-regression-02.log` | All four original desktop workflows have passing build-03 evidence across the broad run and corrected-label rerun. Together with the new journey, all five distinct affected desktop workflows pass. |
| `property-definitions-regression-provenance-{01,02}.json` | Both runs record unchanged scenario inputs. Fixed evidence directories are preserved separately and historical directories restored. |
| `property-definitions-host-types-02.log`, `property-definitions-renderer-types-04.log`, `property-definitions-scenario-types-03.log` | Final Host, renderer, new scenarios and corrected original scenario types pass. Earlier renderer checks retain the wrong-path and stale compiled-locale failures. |
| `property-definitions-{verify-harness,verify-shell,verify-api,verify-slots,test-slots,verify-i18n}-02.log` | Original gates pass: 5,099 Harness files, 73 Client Slot contracts and 2,730 EN/ZH messages. |
| `property-definitions-final-validation.json` | Matching final inputs/outputs, all forty requirements, inspected screenshots, source hashes and five terminal private launchers are recorded, with no owned desktop processes. |

Build 03 records 250 product inputs and 832 compiled outputs. Final validation
confirms those hashes still match the current product and the tested build.

Three inspected screenshots from `property-definitions-desktop-3OU1ON/` show
native property controls, source-preserving Markdown properties and Chinese/light
properties at 780px window width. Their interaction scope is Linux Xwayland,
not cross-platform native calendar-popup or complete screen-reader acceptance.

## Evidence preservation correction

A copied build runner accidentally retained the previous increment's output
prefix, overwriting three historical build records. The misplaced current
build-01/build-02 records have been moved under this increment's prefix. The runner
now refuses existing output destinations. The original spec-303 build log and
compiled manifest are unavailable; its original final validation and all test,
type, gate, failed-run, screenshot and launcher evidence remain unchanged.

`property-definitions-artifact-correction.json` records the affected names and
the explicitly labelled reconstruction of spec 303's input manifest. That
reconstruction is not presented as an original captured record. Spec 303 also
records the resulting limit on repeating its historical manifest validation.

## Remaining scope

Definitions are per-editor preferences. They are not automatically embedded in
exported notes, carried with templates or synchronized by document WebDAV. Values
remain ordinary JSON/YAML data and readable without those definitions. A renamed
note property resolves its type by its new name; changing a definition's name
does not rename fields across existing notes.

This adds reusable type definitions and calendar controls, not database views,
relations, computed properties, date-time/timezone editing or automatic schema
migration. Wider metadata interoperability, long-library and long-session quality,
accessible/native input across platforms, complete synchronization, publication
and collaboration remain open. All forty requirements in the original three-layer
program remain intact and the full goal is incomplete.
