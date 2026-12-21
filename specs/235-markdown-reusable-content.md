# Markdown reusable content and rich previews

Date: 2026-12-11. Status: scoped Linux source workflow and affected desktop regressions verified.
The full three-layer document-editor program remains incomplete.

This increment extends K05 to ordinary Markdown and improves the native and
Markdown reusable-content pickers. It retains the original Cordis lifecycle,
Harness private RPC, filesystem policy, Settings and editor save/undo ownership.

## User behavior

- **Save as template** creates an ordinary file under `Notes/Templates`. The
  original file stays in place. Frontmatter identifies the reusable file with
  `rove-reuse` and `rove-reuse-title`; unrelated properties and body bytes remain.
- **New from template** searches saved Markdown templates, previews rich content
  and creates an independent `.md` file under `Notes`. The entered name controls
  its filename; headings and properties are retained. Changes to a template affect
  future instances only.
- **Save as fragment** captures the selected Markdown body, or the whole body
  when the selection is empty. The reusable file lives in `Notes/Fragments`.
  Partial links/reference definitions and frontmatter selections are refused.
- **Insert fragment** replaces the captured selection, with block separation
  where needed. Referenced definitions outside the selection travel with it.
  Fresh labels prevent destination definitions from changing inserted links.
  Insertion uses the original source buffer and one complete undo transaction.
- Relative links point to the same ordinary workspace files after copying.
  Whole-template self-links follow the independent copy. Fragment self/section
  links retain their original source targets. Assets are referenced, not duplicated;
  this workflow is not a self-contained export package.
- Reusable files are searchable and editable in the common document library.
  Its template/fragment filter covers both native documents and Markdown.
  **Remove from reusable content** removes only the identifying properties and
  supports ordinary undo. Modification-date filtering remains native-only.
- Native and Markdown pickers show rich read-only previews through the existing
  document renderer. Markdown source remains available in a disclosure. Preview
  conversion never writes the reusable file or the insertion destination.

Automatic saves retain actual original Host file ownership. Disabling workspace
file autosave keeps insertions as manual drafts. Capturing a manual draft does
not implicitly save its source. Changed template previews, destination revisions,
outside writes, pending attachment imports and stopped module lifetimes are
guarded. All new file writes use the original create-if-absent operation.

## Implementation and qualification boundaries

The original strict JSON RPC omits absent optional fields. Source reads retain
versions and are checked again before file creation or source insertion. Reusable
paths use existing workspace, symlink and writable-policy checks. The existing
1 MiB Markdown source bound applies. No new runtime or content database is added.

The bounded Markdown display reader resolves local media and references without
serializing the original text. Its block importer previously omitted images
inside text paragraphs. Display-only DOM splitting now retains those images and
their surrounding inline emphasis; this also applies to document references.
Inline images become separate display blocks in these previews. Source editing
retains the authored inline layout. Raw HTML is displayed as code and remote
media is not fetched implicitly by the Markdown preview.

Native and Markdown insertion pickers remain format-specific. Cross-format
fragment conversion, cross-workspace linked bundles, template variables, folder
selection for new template instances, custom insertion shortcuts and general
large-library/accessibility/OS-input qualification remain work. Reuse does not
complete the wider writing, history, attachment, extension or delivery program.
Unresolved or ambiguous Wiki targets currently refuse copying rather than
choosing a different target after relocation. More flexible unresolved-link
authoring remains an interoperability requirement.

## Investigation record

- The first Host typecheck found a widened reuse-kind return type; an explicit
  shared return type fixes it. Scenario types also required an explicit string
  test identity and the original sandbox-policy Context augmentation.
- Desktop run 02 reproduced selection failure: `files.openReuse` included an
  undefined version, rejected by the original strict JSON bridge. Optional
  fields are now omitted. The domain fixture checks the actual request shape.
- Run 03 reached the template preview but exposed an inaccessible short label:
  the filename help text was included in the input's accessible name. The input
  now has an explicit translated accessible label.
- Rich preview run 04 reproduced the importer dropping inline images. The shared
  display parser now separates them while retaining text formatting. The expanded
  journey includes two inline images, including one inside bold text.
- Run 05 passed rich previews and created the independent file, then inspected a
  CodeMirror `cm-widgetBuffer` image (`aria-hidden=true`). The assertion now
  targets the actual CodeMirror media.
- Run 06 passed creation, future-only updates and stale-template refusal, then
  used visual-line End for a wrapped source paragraph. The driver now selects the
  complete passage with actual Shift/Arrow input and asserts the selected text.

Failures retain timestamped screenshots, text and JSON under
`.artifacts/markdown-reuse-desktop/`; later attempts also retain HTML. Shared
success screenshots are regenerated and are not archives of individual runs.

## Evidence

Desktop run 07 passes the complete build-05 Markdown workflow. All 236 editor
tests pass in `markdown-reuse-domain-03.log`, including manual draft capture
without implicitly saving the original file. All 15 affected serial Linux desktop
journeys pass on build 05. No full program layer is accepted by this increment. Testing uses
temporary profiles/workspaces. The reuse journey makes no model requests; the
selection regression uses its deterministic HTTP fixture, not model inference.
No real-model evaluation is run. Daily settings and frozen/managed release inputs
remain unchanged.

| Evidence | Result |
| --- | --- |
| `.artifacts/markdown-reuse-build-05.log` | Current source desktop build passes; existing bundle-size and upstream directive warnings remain. |
| `.artifacts/markdown-reuse-domain-03.log` | All 236 editor tests pass, including six reuse tests covering exact body bytes, BOM/mixed newlines, references/definitions, shared discovery, independent instances, stale previews, policy/symlink checks, manual draft capture, insertion undo and async navigation guards. |
| `.artifacts/markdown-reuse-desktop-07.log` | Complete build-05 Linux Markdown reuse journey passes, including rich images/formatting, source disclosure, independent instances, future-only updates, selected fragments, reference-label collisions, automatic and manual saving, exact undo/redo, stale-source/destination refusal, removal/undo, library filters, EN/ZH, module restart and app restart. |
| `.artifacts/markdown-reuse-regressions-01.log` | All 15 serial build-05 Linux journeys pass: mixed library, native references/reuse and rich previews, built-in settings, Markdown media, both files/conflicts scenarios, links, properties, moves, references, attachment repair, selection Agent, tables and technical content. |
| `.artifacts/markdown-reuse-types-04.log`, `markdown-reuse-host-types-02.log`, `markdown-reuse-scenario-types-05.log` | Renderer, Host and scenario/domain TypeScript pass. The Host result predates only display changes and type-only shared annotation changes. |
| `.artifacts/markdown-reuse-gates-02.log` | 2,027 EN/ZH messages and 214 owned sources; 5,099 original Harness files; eight original shell files; API freshness; 73 Slot contracts; three Slot scanner tests all pass. |

The final Markdown dark/wide and Chinese/light 520px screenshots were inspected
under `.artifacts/markdown-reuse-desktop/`. The native rich-preview screenshot
from the passing affected reuse journey was inspected under
`.artifacts/document-reuse-desktop/02-template-picker-dark.png`. These establish
the shown layout, media and overflow boundaries, not general accessibility or
real cross-application clipboard qualification.

No runtime product changes follow the complete build-05 journey and affected
regressions. The later changes strengthen test assertions and update documentation.
