# Links across Markdown and structured documents

Date: 2026-12-11. Status: scoped Linux verification complete; full editor program incomplete.

This increment continues [the complete document program](199-document-editor-program.md).
The same library supplies document-link completion, previews, navigation and
saved-content backlinks across ordinary Markdown files and structured documents.
It retains the original Cordis/Harness services, existing document and source
controllers, filesystem guards, Settings and lifecycle. No model call is needed.

## User workflow

- Type `[[` in either editor to find documents by title or workspace-relative
  path. Identical titles retain path labels. Completion uses title/path matching;
  an incidental body mention is not a document-name suggestion.
- In Markdown, completing a file inserts an ordinary relative Markdown link.
  Completing a structured document inserts its existing stable `rove-note:` link.
  Authored wiki links remain wiki links; opening or indexing never converts them.
- Structured documents can link to Markdown through a canonical `rove-file:` URI
  containing the exact workspace-relative path. Their existing UUID links and
  rename/move behavior remain unchanged.
- Markdown supports ordinary inline links, reference-style links and wiki links
  with aliases. Relative links resolve from the containing document. Wiki links
  consider local/root paths, then unique filenames, then unique document titles.
  An ambiguous or missing target produces an error instead of an arbitrary open.
- Hover for a local saved-content preview. Follow a Markdown link with Ctrl/Command
  plus pointer activation, Ctrl/Command+Enter, the contextual action or the preview
  button. Native links retain their existing click and preview controls.
- Markdown heading fragments support normalized Unicode slugs, duplicate heading
  suffixes and authored heading text. Explicit paragraph block IDs support `#^id`.
  A missing passage is reported; navigation never fabricates or rewrites an anchor.
- Backlinks are available from the common contextual actions for either format.
  Results include native source blocks and actual Markdown source passages. Opening
  a Markdown result reveals its original link; an exact unique match can follow
  a shifted passage, while an unavailable/ambiguous passage is refused.
- Navigation retains the original source buffer, pending saves, undo and recovery.
  Shared library navigation is guarded while a link open is in progress. A delayed
  source-link resolution cannot redirect a different buffer or newer typing.

## Ownership and fidelity

The Markdown index derives references from saved source using the existing
Markdown parser. Code, inline code, HTML, image links, embedded wiki syntax and
frontmatter are excluded from this document-link inventory. Reference definitions
supply destinations but are not themselves counted as incoming passages. BOM and
mixed line endings remain authoritative; parser offsets are mapped to original
source coordinates before passage navigation.

Backlinks reflect saved content. They requery after completed visible saves and
provide Refresh for outside changes. They do not claim global unsaved-draft
indexing. Discovery uses the bounded workspace policy of
[the mixed library](220-mixed-document-library.md); excluded or unindexed documents
are not silently treated as valid library targets. Ordinary file browsing remains
available separately.

Markdown identities and canonical file links are path-based. External rename
following and automatic rewriting of references after a Markdown rename are not
implemented by this increment. Stable UUID behavior applies to native documents.
The `rove-note:`/`rove-file:` schemes are local Rove contracts, not a claim that
another Markdown app resolves them. Markdown-to-Markdown completion uses portable
relative links precisely to avoid requiring those schemes for ordinary files.

Source panes retain their existing single-controller presentation. A link to a
Markdown file opens that surface; this does not implement independent Markdown
split views. Native links retain their existing other-pane behavior. Document or
block transclusion, broad wiki dialect compatibility, create-on-missing-note,
metadata integration and multi-workspace link migration remain open program work.

## Verification and observed failures

The initial domain run exposed an actual offset defect: mdast drops an initial
BOM from its coordinate system, causing malformed source slices and missed wiki
references. The parser now strips the BOM explicitly and shifts node positions
back into the original file. Fixtures cover metadata, mixed newlines, Unicode,
reference definitions, escaped wiki syntax, code, HTML, ambiguous targets, missing
files, containment, source retention and stale asynchronous navigation.

The first desktop journey completed native-to-Markdown insertion, preview and
mixed backlinks, then exposed a modified-click defect. Default editor selection
expanded hidden Markdown syntax before the click handler resolved the pointer
position. Modified activation now handles pointer down before that selection
change. Existing source snapshot tests also needed to distinguish normalized
CodeMirror text from exact file bytes; the new test explicitly checks the bytes
passed to the original save boundary.

The build-03 mixed-link journey and twelve related regressions pass. The first
build-04 final run passes the four existing link/library/Markdown journeys but
fails the strengthened BOM presentation assertion: ordinary decorations cannot
hide the upstream special-character widget. Build 05 uses the public character
rendering callback to identify that widget; live Markdown hides its marker while
source mode retains it. The final journey verifies both modes and exact original
bytes, as well as separate dismissible link errors without a retry-save action.
Reference-style destination labels are hidden outside the active editing line.

Other failed attempts exposed test-fixture mistakes rather than product success:
the controller fixture used the wrong method/cleanup contract, the desktop test
assumed LF for newly inserted lines in a mixed-ending file, and it looked for the
source actions label after navigating to a native document. These failed runs
remain evidence; the corrected tests check the original byte prefix, completion
undo/redo and the actual contextual actions.

## Final evidence

Desktop journeys run serially against source builds using temporary profiles and
workspaces. No model requests, daily-profile changes, prepared-runtime mutations
or frozen-release changes are part of this verification.

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/document-markdown-links-build-05.log` | Final desktop source build passes; existing upstream and bundle-size warnings remain |
| `.artifacts/document-markdown-links-tests-final-03.log` | 113/113 editor tests pass on final product source, including six new link/parser/navigation workflows |
| `.artifacts/document-markdown-links-desktop-final-02.log` | 4/4 Linux desktop journeys pass on build 05: mixed links, built-in editor, Markdown fidelity/autosave, outside changes/conflicts/module recovery |
| `.artifacts/document-markdown-links-regressions-01.log` | 12/12 related journeys pass on build 03: native links, mixed library, interchange, views, writing/clipboard/tables/search, built-in editor, module composition and Markdown; this precedes the final error/presentation adjustments |
| `.artifacts/document-markdown-links-desktop-04.log` | Earlier mixed-link journey passes on build 03 before strengthened error and BOM assertions |
| `.artifacts/document-markdown-links-desktop-final.log` | Build-04 run: four existing journeys pass; the new BOM assertion fails and is corrected in the final build-05 run |
| `.artifacts/document-markdown-links-types-final-03.log`, `document-markdown-links-host-types-final-02.log`, `document-markdown-links-test-types-final-02.log` | Final renderer, Host and new domain-test types pass |
| `.artifacts/document-markdown-links-scenario-types-final-03.log`, `document-markdown-links-i18n-final-03.log` | Final desktop-scenario types and locale checks; 1,786 EN/ZH messages in 188 owned sources |
| `.artifacts/document-markdown-links-harness-final.log`, `document-markdown-links-shell-final.log`, `document-markdown-links-api-final-02.log` | Original Harness/shell and API integrity checks pass |
| `.artifacts/document-markdown-links-slots-final.log`, `document-markdown-links-slot-tests-final.log` | 73 Slot contracts and 3/3 scanner tests pass |
| `.artifacts/document-markdown-links-desktop/01-native-backlinks-dark.png`, `02-markdown-preview-dark.png`, `03-markdown-links-chinese-light.png` | Native backlinks and Markdown preview reviewed; final source preview and Chinese/light/narrow backlinks screenshots visually inspected |

These records do not identify the build loaded in an already-open daily window.
Passing this increment does not complete any whole layer of the editor program,
general crash/performance/accessibility acceptance or Notion/Obsidian parity.
