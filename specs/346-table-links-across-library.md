# Table links across the document library

Status: scoped implementation verified on Linux. The complete three-layer goal
and all forty requirements remain active and incomplete.

## User contract

A link that works inside a visual Markdown table must also participate in the
ordinary library: backlinks, reviewed file/folder relocation, linked collections,
and portable import/export. Escaped Wiki alias separators belong to table syntax,
not to the destination. Rich aliases, reference definitions, linked thumbnails,
heading/block fragments, media dimensions and original source bytes must survive.

Reuse the existing maintained Markdown parsers, library index, destination-token
rewriter, original guarded file operations and bundle owners. Code, authored HTML,
frontmatter, escaped literal syntax and unrelated text must not acquire references
or be rewritten. Malformed/ambiguous destinations remain visible failures rather
than being redirected. A collection that adds a visible Wiki label must escape its
new separator in a table, keeping the original row and column structure.

## Reproduced gap

After spec 345, the visual-cell parser uses GFM but the default shared link index
and relocation scanner still use CommonMark. On a BOM/mixed-ending file,
`[[target\|**Alias**]]` is clickable as `target` in the visual table but indexes as
`target\`. The same source is consumed by backlinks, graph collection and exact
destination rewrites. This is a knowledge-library integrity gap beyond link UI.

## Acceptance

Domain and original Host tests must prove exact ranges, no false links from
literal content, stable row/cell counts, real backlinks, reviewed moves and
portable collection relocation. A real desktop journey must follow the table
link, return through its backlink, rename the target, retain source/attachments,
export the linked collection and open its relocated links in another workspace.
Original source, ordinary navigation, local saving, history and publication/bundle
regressions remain required. Qualification must preserve previous immutable
records and distinguish source/build/test boundaries. This increment does not
declare full dialect, independent-application or three-layer acceptance.

## Implementation

The default shared reference parser now uses GFM. A shared Wiki destination span
excludes the table alias separator's escape, preserving the exact authored label,
surrounding whitespace and fragment. The original destination rewriter uses GFM
for both structural recognition and exact URL-token ranges. Reviewed file/folder
moves, backlinks, linked bundles and collection intake retain their existing
owners. Newly introduced Wiki label separators are escaped inside a table so a
collection import cannot accidentally create an additional cell.

Desktop screenshot review exposed a second problem: each table backlink repeated
the complete raw cell, including long imported paths, Wiki delimiters and HTML
line breaks. Each table reference now presents its individual plain label,
including emphasized aliases, reference labels and linked-image descriptions.
Unaliased Wiki paths are abbreviated only in that displayed excerpt. Ordinary
prose backlinks retain their surrounding passage. Exact navigation ranges,
destinations, source bytes and original history owners remain unchanged.

## Retained failures and qualification boundaries

The initial domain fixture used invalid YAML escaping and omitted a required
relocation argument; those failures remain in `table-library-links-logic-01.log`.
The corrected fixture in logic 02 reproduces four actual index, relocation,
collection and Host failures. Logic 04 passes the first 101 affected cases.

Build 29 passes six existing desktop workflows in run 52. The new journey passes
navigation, five backlinks, reviewed rename, local autosave/undo, real bundle
download and another workspace's import. Its restart fixture then races a
transient Enable button even though the module has restored Open view. Enabling
only fresh profiles fixes that fixture; the complete journey passes in run 53
without executable changes. Screenshot review of that pass then motivates the
readable excerpt improvement in build 30.

Logic 05 retains an unsupported code/HTML-inside-Wiki fixture failure. The final
fixture uses supported emphasis/entities and separately protected literal code;
this does not claim universal Wiki-alias syntax. Logic 06 retains 25 filesystem
failures caused by exhausted `/tmp` inodes. New test files use the isolated
`/home/jiachen/.cache/rove-test346` directory; old evidence is not removed. The
original desktop launcher keeps its small `/tmp` runtime directory. Logic 07
passes all 104 affected cases after this environment correction.

## Verified checkpoint and remaining scope

The final build 30 has seven distinct passing real Electron workflows across
runs 54 and 55: the strengthened table/library journey, primary/private table
navigation, ordinary native/Markdown backlinks, mixed library relocation, linked
bundle migration and Markdown/HTML/PDF export. The new journey verifies keyboard
section navigation, individual readable backlinks, reviewed target relocation,
exact BOM/mixed-ending files, continued autosave/undo, a real ZIP download,
another workspace's import, exact media, app restart and EN/ZH dark/light layouts.
Four final-build screenshots have been inspected.

Run 54 passes five workflows; the two original table-navigation fixtures fail at
the same transient Enable control on restart. Their only post-build change now
enables fresh profiles and waits for restored Open view. Both complete workflows
pass in run 55 without executable changes or removed product assertions.

All 104 affected logic/Host cases in `table-library-links-logic-07.log` and all ten
engineering checks in gates 25 pass. The final fixture types also pass in
`table-library-links-types-03.log`. The immutable scoped record is
`.artifacts/table-library-links-progress.json`, created by its qualification
script. It verifies 615 of 616 captured inputs, the one documented test-only
change, all 918 compiled outputs, actual file/media bytes and the preserved prior
evidence chain. No private test process remains running.

This changes shared reference indexing and destination rewriting, not every
anchor, transclusion or conversion parser. HTML/code inside Wiki aliases remain
outside this qualified syntax. Full independent-application/dialect fidelity,
accessibility/input/platform coverage and sustained-use acceptance remain open.
The entire three-layer program is not complete, and this checkpoint does not
establish full Notion or Obsidian parity.
