# Markdown frontmatter properties

Date: 2026-12-11. Status: scoped Linux verification complete; full editor program incomplete.

This increment advances K01/K05/K12 in the complete three-layer editor program.
The built-in editor reads ordinary YAML frontmatter into the common tag/property
filters and provides contextual property controls for Markdown files. It retains
original Cordis/Harness filesystem, authorization, Settings, lifecycle and source
buffer ownership. No model invocation is required.

## User workflow

Editor actions → Document properties opens a contextual drawer. Text, finite
numbers, booleans, null-to-text values and string lists can be edited; properties
can be added, renamed and removed. List items have individual editing, insertion
and removal controls. Add tags creates an ordinary `tags` list. The source remains
visible and editable; Edit YAML source navigates to the header without replacing
the CodeMirror instance. Property and body edits share undo/redo, autosave,
recovery, outside observation and conflict handling. Continuous property typing
groups into undo steps; structural actions are separate steps. Controls reject
stale document identities and revisions.

A scalar `tags` value counts as one tag; string-list members count individually.
Tag matching trims surrounding whitespace and a leading `#`, without rewriting
source on read. Numbers, booleans and nested JSON-compatible values are searchable
through existing property filters. Frontmatter `title` does not override the
first-H1/filename title policy. Modification dates are not invented: date/reuse
filters remain native-only, as do templates/fragments.

## Source preservation and bounded parsing

The maintained `yaml` 2.9.1 dependency supplies core-schema AST/CST and raw source
ranges. The reader accepts frontmatter only at the start, optionally after a BOM,
with `---` or `...` closing delimiters. Parsing is bounded to 64 KiB, 256 top-level
fields, 4,096 visited values and depth 16. No alias expansion, custom-tag execution
or object prototype mutation occurs. Anchored/tagged/aliased and complex values
retain a source presentation; unsupported metadata is never silently flattened.
Invalid headers and duplicate keys produce a warning without excluding the file
from ordinary discovery, text search or source editing.

Edits change targeted key/value/item ranges. They preserve untouched header bytes,
comments, BOM, mixed line endings and every body byte. Changed scalars can gain
quotes; editing multiline strings may convert them to escaped quoted text while
retaining their header comment. Deleting a field/item retains its comments and
whitespace, possibly leaving blank lines. Whole-header serialization is not used.
Every existing-header mutation is reparsed and checked for the expected property
values and unchanged advanced fields before entering the CodeMirror transaction.
Raw-source inverse effects preserve exact bytes through undo. The document
filesystem's original read-version guard remains authoritative for disk writes.

The client caches parsed metadata by header bytes, not caret/body revisions. The
Host index reuses parsed metadata for summaries and property filtering, caches
warnings by file version, and refreshes after outside changes. No new metadata
store, runtime, authorization route or shutdown owner is introduced.

## Verification ledger

- Parser, source-buffer and real Host-index verification passes 125 editor tests.
  Coverage includes mixed endings/BOM, comments, multiline text, block/flow lists,
  invalid/large/complex YAML, semantic retention, autosave, grouped exact-byte undo,
  stale identities, concurrent writers and saved-content filters.
- Desktop verification uses serial source-build journeys and temporary profiles.
  Build 04 passes the complete property journey and seven related regressions.
  A final keyboard adjustment adds Ctrl/Command+Y and ignores composing/Alt events;
  its strengthened property journey, plus shorthand flow-map null editing, passes
  on final build 06. Synthetic composition checks do not qualify actual Fcitx/IBus candidate-window behavior.
- Initial desktop run passed edits/autosave/search/undo/restart, then failed when
  the fixture toggled an already-open property pane off after file navigation.
  This is retained as a failing run; the fixture now checks pane visibility.
- The strengthened second journey exposed missing accessible names on property
  rename buttons; explicit action labels now accompany their visible field names.
- Visual review of that run found default borders on property-name buttons.
  The product styles now use subdued text controls and explicit keyboard focus.
- Final source review added proper editing/removal for shorthand flow-map null
  properties. Explicit YAML key notation is presented as source-only so its
  surrounding syntax cannot be accidentally removed by ordinary controls.
- Initial type checking ran before rebuilding the runtime locale declarations;
  the later source build refreshes them. The initial locale scan also caught an
  unregistered Add label; the icon button now uses its existing descriptive label.

## Recorded evidence

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/document-frontmatter-build-06.log` | Final source desktop build passes; existing upstream/bundle warnings remain |
| `.artifacts/document-frontmatter-desktop-final.log` | Final build-06 property journey passes with keyboard undo/redo, composition-event guard, shorthand null editing/removal and the complete earlier workflow |
| `.artifacts/document-frontmatter-tests-final-02.log` | 125/125 editor tests pass on final product source, including shorthand flow nulls and explicit-key source fallback |
| `.artifacts/document-frontmatter-parser-final.log` | Nine targeted parser workflows, including the cross-product of scalar representations and replacement types |
| `.artifacts/document-frontmatter-desktop-03.log` | Full Linux property journey passes on build 04: actual file bytes, controls/search, rename, undo, source access, invalid headers, outside writes, manual conflicting drafts across restart, reviewed disk choice and new frontmatter |
| `.artifacts/document-frontmatter-regressions-01.log` | 7/7 serial Linux journeys pass on build 04, before the final property-keyboard and shorthand-null adjustments: mixed library, native metadata/reuse, built-in editor, module composition, two Markdown file workflows and mixed links |
| `.artifacts/document-frontmatter-types-final-03.log`, `document-frontmatter-host-types-final-02.log`, `document-frontmatter-test-types-final-02.log`, `document-frontmatter-scenario-types-final-03.log` | Renderer, Host, changed domain-test and desktop-scenario types pass |
| `.artifacts/document-frontmatter-i18n-final-02.log` | 1,803 EN/ZH messages and 189 owned sources pass |
| `.artifacts/document-frontmatter-harness-final.log`, `document-frontmatter-shell-final.log`, `document-frontmatter-api-final.log` | Original Harness/shell and API integrity checks pass |
| `.artifacts/document-frontmatter-slots-final.log`, `document-frontmatter-slot-tests-final.log` | 73 Slot contracts and 3 scanner tests pass |

The dark/wide and Chinese/light narrow screenshots in
`.artifacts/document-frontmatter-desktop/` were visually inspected again on final build 06. The narrow
property drawer intentionally overlays the source surface and has its own scroll;
its close button remains in view and horizontal overflow is checked. Native
frontmatter hiding, overall editor polish and performance remain separate work.
The build-04 editor client bundle is 9,483,829 bytes; no startup or sustained-use
performance improvement is claimed by this increment. Existing upstream peer and
bundle-size warnings remain. These source-build results do not establish which
version is loaded in an already-open daily application.

## Remaining full-program work

This is not complete Markdown/native parity or acceptance of a whole program
layer. Markdown media/attachment management, rename maintenance, transclusion,
independent source panes, templates, history and broader interoperability remain.
Structured Agent operations, independently supplied module blocks/actions, terminal
snapshots/live content, sharing/sync/collaboration, performance, crash durability,
real OS clipboard/IME/accessibility and final program-wide acceptance remain open.
Prepared/frozen runtimes and daily desktop settings are not modified.
