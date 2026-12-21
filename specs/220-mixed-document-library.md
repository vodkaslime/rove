# Markdown in the document library

Date: 2026-12-11. Status: scoped Linux verification complete; full editor program incomplete.

This increment belongs to the full program in [199](199-document-editor-program.md).
It unifies discovery, saved-content search and navigation for ordinary Markdown
and structured documents. It does not convert a Markdown file into a structured
document or replace its CodeMirror buffer, original filesystem, guarded saves,
conflict handling or recovery. Structured document APIs and stable IDs retain
their existing meaning.

## User workflow

- Ordinary `.md` and `.markdown` files inside the current workspace appear in
  the document library, alongside local structured notes. Extension matching is
  case insensitive. A first level-one heading supplies the title; otherwise the
  filename does. Relative paths distinguish documents with identical titles.
- Library full-text search and the title/path switcher cover both kinds. Search
  ranks and paginates the combined result, including filters for recent or
  favorite documents and workspace folders. The existing structured-only search
  remains available to templates, fragments and internal link completion.
- Opening Markdown uses its original file editor in the same shell. The library
  and its search state remain mounted, and a single tab strip contains both file
  and structured-document tabs. Native file commands remain contextual actions.
- Mixed recent documents, favorites, the selected editing surface and back/forward navigation persist through
  the original Client Store. File identities encode workspace-relative paths;
  structured identities remain UUIDs. Failed opens do not advance the cursor.
- Returning to an open file reuses its buffer, including a manual-save draft and
  undo history. View reopening and restart retain the original file controller's
  active buffer, including Save As, plain text and unnamed drafts. A library path
  is only a legacy fallback when there is no retained buffer or explicit surface.
  Outside file changes continue to use its guarded observation
  and reviewed conflict workflow.

## Storage and discovery contract

`MarkdownIndex` is derived, in-memory data over the existing Host filesystem.
The structured repository includes Markdown summaries in the private list RPC,
and a separate `library.search` RPC combines the two indexes. There is no new
runtime, registry, model call, document conversion or filesystem write on discovery.

Discovery starts at the workspace root. It excludes dot-prefixed entries,
`node_modules`, `vendor`, `dist`, `build`, `coverage`, `target`, `__pycache__`, and
`Notes/assets`. File and directory symlinks are not traversed. Canonical provider
containment checks remain required. This is a fixed initial discovery policy;
configurable roots/exclusions and ignore-file interpretation remain program work.

Per scan, bounds are 50,000 directory entries, 10,000 Markdown files, 2,000
directories, 32 directory levels and 32 MiB of source. Each file has the existing
1 MiB editor limit. Limits and unreadable/invalid files produce visible partial
results; they do not silently claim an exhaustive library. Files remain directly
openable through the existing file browser. Original provider directory listings
are whole-directory operations; these consumer bounds do not qualify arbitrary
directory sizes or provider memory usage.

Version checks surround bounded UTF-8 reads. Cached text is replaced when the
provider version changes and forgotten when its path disappears. Search includes
complete saved Markdown source; headings and snippets are derived presentation.
Opening, indexing and switching modes never serialize that source. BOM, mixed
line endings, frontmatter, unsupported syntax and exact bytes remain authoritative.

Tags, typed properties, template/fragment filters and modification-date filters
currently apply to structured documents. The original filesystem metadata API
does not expose modification dates: the index does not parse opaque versions or
invent timestamps. A contextual filter explanation makes this boundary visible.
Frontmatter remains preserved and searchable as text, not interpreted metadata.

## Acceptance

Required evidence for this increment:

1. Mixed full-text search, rank/pagination, duplicate titles, path filters and
   favorites/recents; files excluded by policy, symlinks, corrupt/oversize input,
   outside edits and deleted files; exact original source bytes after discovery.
2. Actual desktop discovery/opening with a persistent library and one tab strip;
   background autosave, switch-away/back undo, manual drafts, native documents
   unchanged, restart, saved favorites and outside updates.
3. Chinese/light/narrow geometry and screenshots; original Markdown, structured
   writing, library navigation, media/upload lifetime and module-composition
   regressions; types, translations, original integrity, API and Slot gates.

The first extracted search implementation validated query parameters after the
scan. An existing test using an unconstrained target adapter and a temporary
directory symlink exposed traversal on an invalid query and stalled the test.
That test-owned worker was terminated; its run is failed evidence. Validation
now precedes scans, and the structured index independently checks Notes-directory
containment. The corrected editor suite passes 105 tests before the final UI
qualification. Test cleanup was subsequently adjusted to dispose document
sessions before removing fixture storage.

The build-03 broad desktop run passes 30 of 34 journeys. Its four failures remain
recorded in `document-mixed-library-regressions-01.log` and the copied
`document-mixed-library-*-failure-01` artifacts. Two scenarios needed correct UI
synchronization/selectors: waiting for the move dialog to close before a shortcut,
and matching a pinned tab's accessible name. The other two exposed a product
regression: restoring a library-history path could select the old Markdown file
instead of the controller's current Save As/plain-text buffer. The draft remained
retained, but the wrong content was presented. The current implementation persists
the editing surface and gives the retained buffer precedence; it also preserves
an explicitly selected empty source buffer. All four affected workflows pass in
the final-build focused run, and all 34 journeys pass in the final broad regression.

A further guarded navigation test covers newly discovered search results before
the background list refreshes, immediate favorite eligibility, cross-format read
competition, and source draft/undo retention. Opening dispatches by storage format,
not by membership in an older list. The current 107-test editor suite passes on
the product source used by build 04.

## Verification evidence

All final desktop journeys use build 04, run serially with temporary profiles and
workspaces, and make no model requests. The final broad run completes with 34/34
passes in 12 minutes. These checks qualify the recorded workflows, not general
Notion/Obsidian usability, crash durability or every platform.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-mixed-library-build-04.log` | Source desktop build passes; existing upstream and large-bundle warnings remain |
| `.artifacts/document-mixed-library-tests-05.log` | 107/107 editor tests pass, including combined search, source fidelity, containment, query validation and guarded navigation |
| `.artifacts/document-mixed-library-desktop-02.log` | 6/6 focused Linux desktop journeys pass, including all four previously failing workflows |
| `.artifacts/document-mixed-library-regressions-final.log` | 34/34 Linux desktop journeys pass: documents, attachments, links, reading, reuse, media, technical content, interchange, Markdown, editor modules and terminal/workspace layout |
| `.artifacts/document-mixed-library-types-final.log`, `document-mixed-library-scenario-types-final.log`, `document-mixed-library-host-test-types-final.log` | Renderer, desktop-scenario and Host-test types pass |
| `.artifacts/document-mixed-library-i18n-final-02.log` | 1,783 EN/ZH messages and 187 owned sources pass locale checks |
| `.artifacts/document-mixed-library-harness-final.log`, `document-mixed-library-shell-final.log`, `document-mixed-library-api-final.log` | Original Harness, shell and API checks pass |
| `.artifacts/document-mixed-library-slots-final.log`, `document-mixed-library-slot-tests-final.log` | 73 Slot contracts and 3/3 scanner tests pass |
| `.artifacts/document-mixed-library-desktop/01-mixed-library-dark.png`, `02-mixed-library-chinese-light.png` | Dark/wide and Chinese/light/narrow screenshots visually reviewed; the journey checks selected-tab bounds |

No daily profile, frozen release or prepared desktop runtime is changed by this
verification. Source-build evidence does not identify the build in a user's
already-open desktop window. The failed initial unit run and build-03 desktop
regression remain retained evidence; they are not counted as passing runs.

## Remaining scope

Remaining full-program work includes Markdown links/backlinks and resource
inventory, metadata interpretation, source split views, external rename following,
configurable discovery and larger-workspace performance, alongside all open Agent,
extension, delivery and quality requirements. This increment does not establish
Notion/Obsidian parity or completion of any whole layer.

The subsequent [mixed-link increment](221-markdown-links-and-backlinks.md) supplies
scoped authored-link, preview and backlink workflows. Markdown rename maintenance,
transclusion and the other remaining requirements above are still separate work.
