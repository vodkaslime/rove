# Markdown collection import

Date: 2026-12-15. Status: implemented with scoped Linux desktop acceptance; the full program remains incomplete.

This increment advances K10 and related D06/D11/K01/K03 interoperability. The
complete D01–D19, K01–K12 and A01–A09 program remains active and incomplete.

## Product behavior

**Document actions / Editor actions → Import document** now accepts a Markdown
folder, multiple Markdown files with attachments, or a raw multi-note ZIP. A
folder may contain one note. Original Rove linked bundles and native/Markdown
export packages keep their existing routes. A single document selected through
Choose files retains the existing convert-to-native import behavior.

The preview shows note and attachment counts, an expandable file list, the
existing destination library, and explicit excluded/missing/ambiguous/outside
references. Review items remain visible; format explanations are expandable.
The first 200 review rows appear in the panel and the complete list can be
downloaded as JSON. Both English and Simplified Chinese use original dictionaries.

Imported notes remain ordinary Markdown. Their internal folders and binary
attachments are retained in a fresh `Imported-<uuid>` directory. Existing files
are never overwritten. The initial note is an index/README when present, otherwise
the first note in stable path order. Import opens that note in the original
CodeMirror editor with normal local autosave, source mode, undo and recovery.

## Source and reference rules

- UTF-8 is required. BOM, mixed line endings, frontmatter, code and other authored
  text remain exact outside rewritten Wiki destinations and necessary display
  aliases. NUL-containing text is refused through the original text-file boundary.
- A shared visible folder wrapper is removed once. Excluded ZIP metadata beside
  that wrapper does not change its root. Internal directories remain intact.
- Wiki lookup checks the containing directory, collection root, then a unique
  basename. Explicit `./` and `../` paths use only the containing directory.
  Known destinations become explicit relative paths. Authored rich aliases,
  image sizes and anchors stay intact; unaliased links retain their original
  visible text through an added alias.
- Uncreated or ambiguous basename Wiki links remain unresolved through explicitly
  relative paths. They cannot fall back to an unrelated workspace title/basename.
  Two matching Markdown extensions at the same path remain ambiguous.
- Ordinary relative links retain their source text. References outside the
  collection remain unchanged and are reported for review; no outside file is
  fetched or guessed. Remote references are not downloaded.
- Wiki file links now share original file previews, attachment inventory and
  source-file opening. They are not mistaken for note identities. A hover preview
  anchors to the visible hovered text so hidden Wiki syntax cannot place it over
  the link and intercept its click.
- Frontmatter masking in the shared Markdown parser now recognizes empty headers,
  whitespace around delimiters and `...`, matching property presentation. Source
  rewriting scans complete Wiki passages so emphasis inside an alias cannot hide
  an authored destination. Code, HTML nodes and actual Markdown links are excluded.

Hidden files/directories, generated directories and native `.rove.json` documents
are explicitly skipped in collection mode. This includes external app settings,
plugins, caches and Git metadata. Other files, including `.canvas`, remain ordinary
attachments. Canvas layouts, plugin-specific syntax, arbitrary raw HTML paths and
metadata resource semantics are not converted or executed. This is Markdown
collection migration, not a complete Obsidian/Notion application-state importer.

## Original owners and limits

A distinct `rove-markdown-collection` manifest uses the existing bounded ZIP,
checksums, upload service, `notes.importBundle`, Host policy, guarded new-file
publication and durable bundle journal. No second importer runtime or writer is
introduced. Native linked bundles remain strict: missing links/resources still
prevent their export, and their 256-document limit is unchanged.

Collections allow up to 2,047 files within the existing archive limit, 64 MiB
including the manifest and attachments, and 1 MiB per Markdown file, checked again as destinations expand. Duplicate
case-insensitive paths, file/ancestor collisions, unsafe portable paths, corrupt
checksums and duplicate ZIP member names are refused before publication. The
archive reader checks declared sizes before decompression; duplicate entries
cannot silently replace earlier members.

The verified source package is journaled before publication. Assets precede notes,
the initial note is published last, and each destination is checked after writing.
Interrupted imports resume through the existing panel after module/app restart.
Changed destination files are preserved and require conflict resolution. Repeated
imports receive separate directories. The journal archive retains the original
included Markdown bytes before link adjustment; excluded source files stay in the
user's original folder/archive.

## Qualification

All 78 affected logic/Host cases pass on final build-06 source. They cover
source bytes, rich aliases, relative document/media references, missing/ambiguous
links beside competing notes, folder/ZIP intake, original-package routing,
duplicate names and archive entries, encoding and expanded-source limits,
300-note archive round-trips, partial publication, conflict preservation and repeat
imports. Original bundle tests also retain actual killed-Host recovery coverage.

All seven actual Linux desktop workflows pass together on final build 06. The new
journey selects a real directory through the file chooser, downloads its review,
imports local notes/media, follows document and Wiki file links, verifies exact
local autosave and the original separate typing/Enter undo steps, restarts the app,
imports ZIP/multiple files, resumes a genuine partial Host publication and checks
Chinese/light presentation at 620px. Original linked bundles, native portability,
Markdown/HTML/PDF export, links/backlinks, properties and attachment lifecycle
workflows pass alongside it. Three final-build screenshots were inspected.

Qualification exposed and repaired a real hover-position defect: hidden Wiki
syntax placed the preview over its link. The unchanged hover-then-Control-click
interaction now passes. It also corrected new test setup errors: root-level
`fflate` resolution, a shadowed window name, the wrong import menu, download
polling before a file existed, Chromium multiline insertion assumptions and
ordinary undo grouping. The direct Host recovery fixture now has an explicit
private data home; writing Host state into the workspace's legacy data directory
had correctly triggered migration protection. The original linked-bundle desktop
fixture receives the same directory-ownership correction. No migration guard is
bypassed. A domain expectation about an absent versus undefined optional property
was also corrected. Earlier failures remain retained.

The final run's outer orchestration process ended with code 143 while the private
desktop continued independently. Its original inside-runner `result.json` and
seven passing case records establish native test completion. Pre-run scenario
hashes were already durable and match after completion. The historical fixed
artifact directories were manually restored only after confirming no private
desktop processes remained. The private temporary runtime directory was cleaned
up. The recovery record explicitly preserves the missing outer `launcher.json`;
no unavailable launcher timing or exit value was reconstructed. A live-process
observation attempt made after the group exited is recorded as unavailable.

| Evidence in `.artifacts` | Result and boundary |
| --- | --- |
| `markdown-collection-inputs-06.json`, `markdown-collection-compiled-06.json` | Final build captures 253 product inputs and 834 compiled outputs, using spec 305's `markdown-properties-inputs-04.json` as the baseline. |
| `markdown-collection-domain-08.log` | All 78 affected final-source logic/Host cases pass. Earlier domain logs retain their own source boundaries and the failed optional-field expectation. |
| `markdown-collection-regression-08.log` | New collection and original linked-bundle workflows both pass on build 05 after the private data-home fixture correction. |
| `markdown-collection-regression-09.log` | All seven final-build Linux desktop workflows pass together. |
| `markdown-collection-regression-start-09.json`, `markdown-collection-regression-provenance-09.json` | Original pre-run scenario hashes match after the independently completed run; post-run provenance is explicitly recovered. |
| `markdown-collection-regression-recovery-09.json` | Outer interruption, original native result, restored historical directories, absent outer launcher record and completed cleanup. |
| `markdown-collection-{host,renderer,scenario}-types-06.log` | Final Host, renderer and all seven scenario types pass. |
| `markdown-collection-{verify-harness,verify-shell,verify-api,verify-slots,test-slots,verify-i18n}-06.log` | Original gates pass: 5,099 Harness files, 73 Client Slot contracts and 2,751 complete EN/ZH messages. |
| `markdown-collection-reviewed-screenshots.json` | Inspected compact preview, imported writing surface and Chinese/light narrow dialog, with exact screenshot hashes. |
| `markdown-collection-final-validation.json` | Matching inputs/outputs, all forty retained requirements, eight original terminal launcher records, the independently completed final desktop and no owned live processes. |

Builds refuse to run while a private desktop is live. New build/evidence paths
refuse overwrites. These records establish the scoped implementation, not full
Notion/Obsidian parity or macOS, Windows, native Wayland and screen-reader coverage.

## Remaining scope

Whole-application state, settings and installed Obsidian plugins are not migrated.
The actual desktop fixture represents nested Markdown, SVG and an opaque Canvas
file; it is not proof for all real-world Obsidian dialects, media codecs or vault
sizes. The 300-note logic fixture is archive round-trip evidence, not a large-vault
desktop performance result. Notion databases/relations, Word layout fidelity,
complete metadata interchange, cross-platform input/accessibility, wider writing
quality, sustained retention, synchronization, publication and collaboration
remain open in the full program.

## Later artifact provenance correction

During spec 307, an incorrectly adapted build helper overwrote
`markdown-collection-inputs-01.json` before its exclusive build-log open stopped
execution. That historical build-01 input manifest is no longer valid evidence.
The final build-06 input/output records and the scoped final acceptance above
remain intact. The incident and prevention changes are recorded in
[spec 307](307-linked-note-creation.md); unavailable old hashes were not invented.
