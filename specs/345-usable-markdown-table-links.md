# Usable links and media flow in Markdown tables

Status: scoped implementation verified on Linux. All forty requirements and the
complete three-layer goal remain active and incomplete.

## User contract

Visual cells must make ordinary, reference-style and Wiki links usable by pointer
and keyboard, including rich labels, local files, document sections and web links.
Primary and private suggestions share the original navigation, resource preview,
local file, history and draft owners. Private writing never modifies the primary
file merely because a link is opened. Stale private requests cannot navigate or
create a note using a superseded draft. Literal code and authored HTML do not
become active navigation or acquire resources.

Images inside link labels keep the original media owner and source controls.
Outside definition changes and source movement must update destinations without
silently retaining stale positions. Appearance updates retain the existing input,
media and link controls. Mixed-media cells avoid anonymous whitespace-only lines;
explicit breaks and inline code spacing stay readable, and source remains exact.

## Reproduced gap

Desktop 41 runs on the unchanged build-22 executable. Both primary and private
workflows fail to find an accessible web link in the rendered cell. The original
cell preview removes link URLs without connecting an activation handler, and
reference/Wiki labels do not receive the original document navigation. The prior
native-table intake screenshots also show excess space between stacked media.

## Implementation and acceptance

Extend the original bounded Markdown fragment cache with parsed link/label ranges,
including document-level reference definitions and escaped table Wiki aliases.
Only these ranges receive navigation. Sanitize ordinary HTML through the original
Markdown renderer, retain the original media mounts, and route activation through
the original controller. Reuse that navigation for captured private drafts and
retain draft identity while asynchronous library queries or note creation are
pending. Keep the source as the authoritative representation.

Qualification covers actual desktop pointer/keyboard opening, local-file and
section destinations, independent original PDF preview, private drafts and app
restart, exact source/undo, invalid destinations, changes to reference definitions,
linked media, localization, reading mode and narrow layouts. Shared parser/index
and controller tests supplement actual desktop workflows; existing media, link
authoring and suggestion regressions remain required. This increment does not
declare complete external-consumer, accessibility or cross-platform acceptance.

## Reliability corrections found in the complete journey

The retained desktop failures identify three additional product defects rather
than reducing the acceptance journey to rendering a link:

- Runs 42–45 expose pointer activation in private cells. Focusing a link opened
  the table formatting toolbar and shifted its hit target by 30 pixels between
  pointer-down and pointer-up. The toolbar now appears for cell editing or its own
  controls, keeping links and media stable while they receive focus.
- Run 46 reproduces LF-only native input being treated as a single logical line
  in a CRLF file, including actual system-clipboard paste. The source controller
  no longer applies the file's separator to CodeMirror's input parser. Its
  original raw-source field keeps existing BOM/mixed endings, converts new logical
  lines and restores exact bytes through ordinary undo. Multiple copied selections
  derive their separator from that raw source.
- Run 46 also exposes valid private-only attachments as unavailable. The original
  inventory now collects session/peer paths before requesting Host inspection.
  The existing filesystem reader checks these paths, byte sizes and versions,
  including every symlink component; missing and unavailable remain distinct.
  Only paths are sent in this request, and original client owners merge uses and
  review warnings. This does not publish private content or make an unverified
  file present.

Run 47 passes the primary journey and reaches private navigation, PDF preview and
source editing, then exposes lost private undo after navigating away and back.
The original controller now retains the private CodeMirror state under its
current draft, stripped of view callbacks, portals and resources. Remounting
reconfigures that state with the new view's original extensions. Draft metadata
updates and pane continuation preserve this association; discarded/replaced draft
identities cannot reuse it. Retained undo/redo attachments remain visible to the
original storage review even while the private editor is unmounted. This history
is session-local; persisted draft content survives app restart independently.

Build 26 passes both complete link journeys in run 48. Build 27 additionally binds
unmount retention to the last rendered draft identity, so a stale component cannot
attach its history to a replacement draft.

Run 49 passes eleven regressions and exposes two remaining failures. Alt+F10 moves
focus out of a cell before the formatting button receives focus; hiding the toolbar
on that blur prevents the transfer. Build 28 retains formatting visibility during
internal focus transfers after cell editing, and resets it when focus leaves the
table. Link/media focus by itself still does not expand it. Both link journeys now
also activate a link directly after focusing an editable header cell.

The private native-drop regression passes imports, local bytes and per-file
undo/redo, then waits for a transient Enable button during app restart even though
the module has already restored its enabled state. The fixture now enables only
on first launch and waits for the original Open view action on restart. Run 50
passes both strengthened link journeys and all table-writing operations, including
Alt+F10, but its last localized screenshot step incorrectly expects an active
retained input to become a preview button. That fixture now checks retained input
identity and focus instead. These corrections preserve the earlier failures and
do not weaken writing, source, undo, saving or restart assertions.

## Verified checkpoint and limits

Build 28 passes all 118 affected logic/Host cases in
`.artifacts/table-links-logic-07.log`. Thirteen distinct real Electron workflows
have passing evidence across desktop runs 50 and 51: the two strengthened link
journeys, link authoring, attachment handling, private structural suggestions,
table media, actual primary/private Nautilus file drops, table writing, private
PDFs, source panes, reading restoration and split media. Run 50 retains its final
fixture-only localization failure; the corrected complete writing journey passes
in run 51 alongside the other ten regressions. No product assertion is removed.

All ten engineering checks in gates 23 pass, covering renderer/scenario types,
complete shared locales, installed editor patches, original Harness, API, Slots
and shell integrity. Supplementary source/Host test types pass in
`table-links-types-04.log`; the final writing fixture passes its dedicated types
in `table-links-types-06.log`.

`.artifacts/markdown-table-links-progress.json` is the immutable scoped record.
It verifies 610 of 611 captured build inputs, the one documented writing-test
correction, all 918 compiled outputs, four inspected final-build screenshots,
exact primary file bytes, retained private replacement bytes and the previous
evidence chain. The original native-table intake record remains unchanged. Both
new journeys measure zero extra gap between adjacent media wrappers in their
three sampled states; this is not a universal layout/performance result.

External web activation is captured at the original Electron `shell.openExternal`
boundary, while local file and PDF routing use the actual application. Private
undo/redo survives navigation within the controller session; app restart preserves
draft content independently, without claiming persisted private undo history.
Complete GFM parity for every backlink consumer, independent conversion/export
fidelity, broader accessibility/OS input/platform/provider coverage and sustained
use remain open. This checkpoint does not establish full Notion/Obsidian parity
or complete any of the three program layers.
