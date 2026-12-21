# Markdown link authoring

Date: 2026-12-14. Status: scoped Linux acceptance complete; the full three-layer editor program remains incomplete.

Continue D02/K03/K04 through the existing source editor, library references,
CodeMirror transactions, actual-file writers, recovery and original pane owners.
All forty requirements in the three-layer program remain intact and incomplete.

## Behavior

- A selection toolbar action, Mod-K and the existing editor menu open a compact
  link dialog. A caret inside an authored link edits that link; a prose selection
  creates a link. Reading surfaces do not admit the command.
- Link text and destination can be edited directly. A searchable keyboard picker
  uses the original mixed library to choose native or Markdown notes, retaining
  canonical identities and relative paths through the existing link constructor.
- Unchanged rich labels stay in place, preserving their formatting and original
  line endings. Inline URL edits retain authored titles and surrounding syntax.
  Reference-style edits materialize only the selected occurrence; shared
  definitions and other uses retain their destinations. Wiki authoring retains
  its original resolver or explicitly converts a picked destination to a normal
  link. Existing Wiki parsing also recognizes emphasis-split aliases.
- Removal retains the label. Cancel leaves source unchanged. All mutations use
  one original undo boundary and respect autosave/manual preferences.
  Empty-label insertion uses the destination as visible text. Unlinking a
  URL-shaped label escapes only the necessary punctuation to prevent an immediate
  implicit GFM link, retaining rich styles and original source undo.
- Captures retain the actual document, pane, selection and revision. Before
  applying, the original saved-source check rejects outside changes. Navigation,
  changed selections, reading and withdrawn owners cannot redirect the edit.
- Metadata, media, code, technical syntax, block identities, nested links and
  cross-passage or partial-format boundaries are protected. Unsupported choices
  receive a localized explanation. URL policy remains the original editor policy.

## Qualification

Verify actual insertion, edit, removal, cancellation and keyboard focus; inline,
reference and Wiki semantics; actual native/Markdown navigation; exact disk
autosave and undo; source/live/reading; same-file and different-file panes;
outside changes; retained manual drafts and module/application restart; Chinese,
light and narrow presentation. Preserve existing writing, link, formatting and
file-owner workflows. Original integration and locale gates remain required.

## Retained findings

- Domain run 01: seven passes and three failures. The Wiki case exposes an actual
  parser gap: emphasis splits an alias across text nodes. The original reference
  parser now scans passage ranges while protecting code, HTML and existing
  link/media nodes. Two fixture expectations are corrected: literal ampersands
  are escaped in edited label text, and withdrawn owners use the original
  `no longer enabled` error. These failures remain recorded.
- Renderer type run 01 uses pre-build runtime locale declarations and rejects
  newly added messages. After the normal build refreshes those declarations,
  renderer run 02 and scenario run 01 pass.
- Desktop run 01 reaches link insertion, rich URL editing, removal, reference
  navigation and the local-note picker. Its fixture incorrectly assumes that
  `Destination` matches one note; both native and Markdown titles match. The
  corrected query selects the explicit Markdown file path. The failed run is
  retained and does not count as a complete passing journey.
- Build 01 desktop run 02 passes the complete journey. Subsequent review finds
  that HTTP(S) links fall through to local-library resolution. Build 02 routes
  keyboard and hover opening through the existing desktop window policy; its
  strengthened desktop run 03 passes the complete journey. The test intercepts
  only the final OS browser-launch boundary, so it verifies original policy
  dispatch rather than the user's external browser itself.
- Separate probes 01/02 reproduce three remaining authoring defects after that
  journey: caret insertion with an empty label creates an invisible link; a
  selected fragment beginning with a heading marker gets the wrong dialog label;
  unlinking URL-shaped text is refused because GFM immediately creates an
  implicit link. A surrounding-bracket case also exposes newly interpreted link
  syntax outside the replacement range. Build 03 repairs these cases and adds
  actual caret insertion, URL-label removal and toolbar keyboard entry to the
  complete desktop journey. Domain checks also retain linked-image resource
  syntax and refuse newly interpreted links crossing the captured boundary.
  The original failing probes remain retained.
- Final screenshot inspection finds a browser-default border on the secondary
  unlink button. Build 04 changes only the dialog button border reset. The
  complete strengthened journey passes again and both final screenshots are
  inspected.

## Scoped acceptance and final boundaries

- `.artifacts/markdown-link-edit-domain-07.log`: all **132 affected cases pass**
  on the final functional source, including authoring, reference parsing,
  formatting, relocation, embeds, resources, media, tables, moves, metadata,
  reading, actual-file ownership and peer panes.
- Build **03**, `.artifacts/markdown-link-edit-desktop-04.log`: all **four**
  desktop cases pass: the strengthened new journey, both original source-file
  journeys and the original native/Markdown linking and backlinks journey.
- Build **04**, `.artifacts/markdown-link-edit-desktop-05.log`: the complete
  strengthened journey passes again after the CSS-only button correction. It
  verifies pointer/keyboard entry, caret insertion, styled links, removal,
  references, local-note selection, native/Markdown navigation, HTTP(S) browser
  dispatch, exact autosave/undo, source/live/reading, outside-change refusal,
  same-file/different-file panes, manual drafts, module/app restart and actual
  Chinese clipboard input in a narrow light window.
- Build **02**, `.artifacts/markdown-link-edit-regression-01.log`: all **eleven**
  original native-writing/clipboard/table/search, source-file, formatting,
  linking, reading and mixed/source-pane journeys pass. Twelve distinct actual
  desktop workflows have passing evidence across builds **02–04**; this does
  not claim that all twelve ran on build 04.
- Renderer types (`markdown-link-edit-types-04.log`), scenario types
  (`markdown-link-edit-scenario-03.log`) and original Harness/shell/API/Slots/Slot
  tests (`markdown-link-edit-*-02.log`) pass. The locale gate verifies **2,702**
  English/Chinese messages across **278** owned source files.
- Final run-05 `01-edit-link.png` and `02-chinese-link.png` are inspected.
  `markdown-link-edit-inputs-04.json` and `markdown-link-edit-compiled-04.json`
  match **247 product inputs** and **830 compiled files**. The validator records
  **six terminal private launchers**, no owned live processes and all **40**
  requirements retained in the program and capability audit. The record is
  `.artifacts/markdown-link-edit-final-validation.json`; the earlier build-03
  validation remains separately retained.

Browser-opening acceptance observes the original desktop policy at its OS launch
boundary. It does not claim independent browser, non-HTTP protocol, macOS,
Windows, native Wayland or screen-reader qualification. Arbitrary Markdown
dialects and complex delimiter boundaries remain broader writing work.

This increment does not establish full Notion/Obsidian parity or complete the
three-layer program. Wider writing and input quality, interoperability,
performance, retention, synchronization, publication and collaboration remain.
