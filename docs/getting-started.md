# Get started with Rove

Open a project, keep working in your shell, and add capabilities beside it. You can use the terminal and built-in module templates before configuring a model.

Linux x64 is the currently verified desktop platform. Public downloads are not available yet; the instructions below run Rove from a source checkout. See [current capabilities](../specs/101-capability-status.md) for platform and release status.

## Open your project

Use Node.js 24 and pnpm 10.33.0. From the Rove repository:

```sh
pnpm install --frozen-lockfile
pnpm desktop:build
pnpm desktop:start
```

`desktop:start` launches the existing build. Run `pnpm desktop:build` again after
source changes, or use `pnpm desktop:dev` to rebuild and launch together.

New profiles use Dark. **Settings → General → Appearance** offers Light, Dark
and System; your saved choice applies on later launches.

Choose **Workspace menu → Open workspace…** from the project name in the topbar, or **Rove → Open Workspace…** in the native menu, to open your project. **Open in new window…** keeps a second project visible, with its own terminals, conversation and drafts. An already-open project returns to its existing window.

You can also select a project when launching from the Rove repository:

```sh
ROVE_WORKSPACE=/absolute/path/to/project pnpm desktop:start
```

Use **＋ → New terminal** in a pane’s tab bar to open a shell. Each pane’s **…** menu contains **Split right**, **Split down** and **Rename**. Drag tabs to move them. **Workspace menu → Save layout** remembers the arrangement for this project. Page reload reconnects live shells; quitting Rove ends them. Reopening a saved layout starts fresh shells and can restore their output and local working directories.

Use **Agent** in the topbar to hide or show the conversation. Hiding it keeps its draft, Agent work and modules running. Drag the divider to resize the sidebar, or focus the divider with Tab and use the arrow keys. Rove remembers your chosen width and visibility. Attaching terminal output opens the sidebar for your message.

## Try another module without a model

1. Open **Modules → New module** in the topbar.
2. Expand **Start from a template**, enter `laptop-stats` as the module name and choose **System metrics**.
3. Choose **Create module**. Memory, load average and uptime appear beside your terminal.
4. Open the module’s **…** menu and choose **Disable** to stop the module. Choose the row's **Enable** action to start it again.

Returning to **Workspace** leaves the module running. Closing a view also leaves its plugin running; use **＋** in a pane’s tab bar to reopen it. **Disable** stops the module and retains its files. The module’s **Manage (…) → Review source** shows the code that implements it.

Use **Modules → Library actions (…)** to import saved module source, install a
package or refresh modules edited outside Rove. Importing source prepares a
review draft; you choose when to save and enable it.

The built-in **Note** template provides a simple note. All templates save ordinary editable files under `.rove/modules/` in your workspace.

## Save terminal preferences as a module

1. Choose **Modules → New module → Start from a template → Terminal presets**.
2. Create a module such as `my-presets` and choose **Open view**.
3. Name a preset, select the font, cursor or color fields it should change, then choose **Save preset**.
4. Choose **Apply preset** to write those selected preferences. Saving alone does not apply them.

Presets affect all terminals connected to the same Host. Unselected preferences
and running shells stay intact. An included empty color restores the theme's
color. If another writer has changed the settings, **Reload**, inspect the current
values, and apply again. Disabling the module retains both saved presets and
applied preferences; enabling it or reopening the app makes presets usable again.
These actions require no model.

## Combine modules around command output

1. Create an **Output filter** module from the same template menu. Set literal
   include/exclude text, case sensitivity and the result limit, then **Save filter**.
   **Try saved filter** previews the behavior on sample text.
2. Run a command in your terminal, then create an **Output inspector** module.
3. Choose **Reload sources**, select the terminal, its recorded command and your
   filter, then **Read output**. Expand **Original output** to inspect the capture.

The filter is a shared capability: multiple inspectors can use it, or each can
select a different enabled filter. Disabling a filter leaves terminals and
inspectors running; dependent reads explain what is unavailable. Re-enable it
and read again to recover. Source lists and captures refresh on demand. Command
records require supported shell integration; reads are bounded snapshots and
show truncation, rather than providing a continuous log stream.

Saved filters restore after restart; select a fresh terminal and command in the
inspector. Presets and filter values use the current profile's original Settings
store, scoped by workspace and module name. Source export transfers the code,
not these saved values or live terminal bindings.

## Use the built-in text editor

Open **Modules → Text editor → Enable → Open view**. The editor ships with Rove;
you do not need to create a module or configure a model. Enabling this built-in
module also remembers its reviewed version for workspace startup. **Disable**
stops it; the usual source review is required if its shipped source changes.

The default view is a local block document library. Choose **New document** and
write immediately. Paragraphs, headings, lists, tables and media save automatically
to ordinary `Notes/*.rove.json` files by default; local attachments live in `Notes/assets`.
Use `/` to insert content and the block handle to move, duplicate or save blocks.
Document titles wrap to show their complete text; press Enter to continue in the
document body. Pasted title line breaks become spaces.
Drag images, PDFs or other files from your file manager into the document body.
Rove keeps its own local copies and saves the document automatically. A native
document inserts multiple dropped files in their original order; Undo removes
that batch together. Reading mode and document titles do not accept file drops.
Saved Markdown files also accept files at the drop position, with an individual
undo step for each imported attachment.

Named Markdown files also accept rich clipboard content from a browser or a
native Rove document. Headings, emphasis, links, nested lists, checkboxes and
tables become editable Markdown; embedded and supported local clipboard images
become managed attachments with links relative to the destination. The complete
paste has one Undo/Redo step and follows the file's automatic/manual saving
preference. Single-paragraph formatting can be pasted in the middle of a line.
Use **Ctrl+Shift+V** to paste plain text; code clipboard metadata and code blocks
keep their plain-source behavior. The existing footer indicates preparation.
If you change the document or insertion point while it prepares, paste again
at the new position. An unavailable attachment retains your existing text and
offers plain paste or copying again. Remote images remain links.

In native writing, the first **Ctrl+A** selects the current text block and the
next selects the complete document, including a final image. Copy can then be
pasted into Markdown while portable clipboard preparation is still in progress.
Table cells retain their own selection behavior. See
[rich Markdown clipboard](../specs/275-markdown-rich-clipboard.md) for the tested
content/platform boundaries and remaining interoperability work.

The document library keeps search and **All documents / Recent documents /
Favorites** visible. Use **Search filters** beside the search field for folders,
tags, properties, reusable content and dates. Collapsed filters still show their
active values; **Clear filters** resets the search and scope. Ordinary rows show
titles and local paths; full-text searches also show matching excerpts.
Search includes saved native notes and ordinary Markdown. Files changed, added,
renamed or deleted outside Rove are checked on the next search; unsaved drafts
stay in their existing editors. Two-line excerpts keep matched body text near
the beginning; hover for the complete snippet. Large-library measurements and
remaining performance limits are recorded in [mixed-library response](../specs/319-mixed-library-response.md).
**Document library actions (…)** contains folder creation and batch selection.
In compact editor panes, the library opens over the writing surface. Choose a
document to return to writing, or dismiss it with its close button, Escape or an
outside click. Escape first closes an open menu, selection or filter panel.

For calendar properties, enter **Property name** and choose **Calendar date**
under **Property filter**. Shared date definitions select this mode automatically.
**Property date from / through** include both endpoints; leave either empty for
an open range. Native notes and Markdown frontmatter use the same valid
`YYYY-MM-DD` values. Missing or malformed values stay unchanged and do not match.
Switch to **Property contains** for ordinary text matching. The separate
**Modified after / before** filters apply to native document timestamps; Markdown
file modification times are unavailable through the current filesystem interface.

Document tabs expose the complete title and local path on hover. Native documents
with the same title also show a distinguishing location, including in their close
action. Arrow keys, Home and End keep navigation in the tab strip; Ctrl/Cmd+P
opens the searchable document switcher with full titles and paths.

Use **Document actions → Editor settings → Library folders** to choose other
workspace-relative directories, one per line. The first directory receives new
documents and attachments; other listed directories remain available for native
document search and navigation. For example, `Writing/Personal` followed by `Notes`
starts new writing in `Writing/Personal` while keeping earlier notes visible.
Adding, reordering or removing entries never moves or deletes existing files.
Removing an entry hides its native documents from discovery; retained tabs and
their attachments still reopen. Include the directory again to discover its notes
and resolve their links. Ordinary Markdown discovery continues across the workspace.
Explicitly listing a directory such as `Writing/.drafts` also includes its
Markdown files when that directory would normally be hidden. Reviewed Markdown
moves support these directories and retain their recovery records if you later
remove the directory from settings.
Each editor module has its own configuration; the optional **Editor preferences**
module and the existing settings API expose the same `libraryFolders` array.
See [document library folders](../specs/251-document-library-folders.md).

Use **Document library actions (…) → Select documents** to select native notes and Markdown files
together, then choose **Move selected to Trash**. Ctrl/Cmd-click toggles a row;
Shift-click extends the selection. The selection follows the displayed results
and clears when you change filters. Each batch contains up to 100 documents.
The review lists the files; unsaved manual drafts, unfinished uploads or changed
files must be resolved before removal. A partially failed batch reports which
files remain, and completed removals stay recoverable.

**Document Trash** is available from both document and source-editor action menus.
Restore a file to its original location or choose another name if that location
is occupied. Markdown restoration elsewhere updates its own relative references;
links from other documents keep addressing the original location. Attachments stay
in place and the removed file's history follows its restored copy. Markdown Trash
keeps a reviewed snapshot separate from the captured file: if another application
continues writing through an open file handle, **Download captured original**
retrieves those later bytes while restoration uses the reviewed version. Retained
recovery originals have no automatic cleanup policy yet. See
[mixed document Trash](../specs/252-mixed-document-trash.md).

Use **Document Trash → Manage document Trash** to reclaim storage from deleted
notes. Choose an age, review the copies, then select individual notes or the
reviewed batch. Nothing is selected or deleted automatically. Permanent deletion
requires confirmation and removes only those Trash copies; current documents,
attachments and version history remain. Each review includes at most 100 entries
and 256 MiB, so larger collections need another review after the current batch.
Changes made outside Rove invalidate the review before deletion.
Copies containing later outside writes are marked in the review. Return to
**Document Trash**, select that Markdown entry and use **Download captured
original** to keep those changes before deleting its copies.

If deletion stops midway, reopen **Manage document Trash → Interrupted document
Trash cleanup**. Remaining copies and the recorded selection survive restart;
review them and explicitly choose whether to continue. An entry with unfinished
deletion cannot also be restored. This controls copies still in document Trash;
it does not introduce scheduled deletion or prune recovery originals retained
after completed restoration. See
[document Trash retention](../specs/316-document-trash-retention.md).

To move several documents together, use **Document library actions (…) → Select documents**,
choose native notes and/or Markdown, then **Move selected…**. Enter a destination
folder and choose **Preview move**. The review shows each new path and the files
whose links change. **Move and update links** keeps native identities, Markdown
source formatting and version history. Attachments remain at their existing
locations; relative references in moved Markdown follow them. Native notes must
remain inside a configured library folder. Duplicate names and occupied paths
are refused; files already in the destination stay in place.

Save or resolve affected drafts first, including hidden tabs. An interrupted move
may have published some destinations. Use **File move recovery** from either
action menu to continue the reviewed operation or download its originals.
**Download original** returns the reviewed text; **Download captured original**
also preserves later writes made by an outside application holding the old file
open. This moves selected documents, not an entire folder tree or its non-document
files. See [mixed document moves](../specs/253-mixed-document-moves.md).

To move an entire directory, select it under **Search filters → Folder**, then
choose **Document library actions (…) → Move folder…**. **New folder location** is the complete destination path,
including its final folder name. The preview includes subfolders, empty folders,
attachments and other regular files, document link updates, and this editor's
resulting library folders. Moving a configured root updates the original editor
Settings, so discovery and new-document creation follow the new location.

Native documents keep their identities; Markdown keeps its authored source apart
from changed link destinations. File bytes and ordinary permission bits are
retained. Saved native and Markdown history follows relocated references without
rewriting its immutable originals. In **File move recovery**, choose a
**Preserved file** to download the reviewed bytes or the captured source, including
later writes from an application holding the original file open.

Folder moves stay within the same local workspace/filesystem and refuse occupied
destinations, symbolic links, special files, application/version-control internals,
stale previews and unresolved drafts. Limits are 10000 entries, 64 nested levels,
256 MiB per file and 2 GiB per tree. Interrupted operations can be continued;
they are not atomic across files. Source directories are removed only when empty,
so files added by another application remain intact. Settings belong to the
current editor instance; independently configured editor modules retain their
own settings. See [document folder relocation](../specs/254-document-folder-relocation.md)
for acceptance evidence and remaining limits.

The block menu also offers **Copy to document…** and **Move to document…**. In a
Markdown note, select content and use the same commands under **Editor actions**.
Both formats share a destination picker. Use **Start of document** or **End of document**
for quick placement, or choose **Before a block** / **After a block**, then search
and select a passage in the destination. Native passages include existing nested
groups and column contents. Arrow keys, Home and End navigate the visible choices;
Enter selects one. Longer lists have **Next results** and **Previous results**.
Changing the destination clears the passage choice so it cannot address the wrong
document. The insertion preview appears after a complete position is selected.
Review the actual destination and any conversion details before applying.
Markdown selections expand to complete content blocks; document properties stay
in their original file. **Preview selected content** shows the exact scope.
Markdown insertion positions also use complete blocks: a list, code fence, table,
formula or attached block marker stays intact. Insertion inside an individual
Markdown list item is not offered. Destination changes after the reviewed version
require selecting the destination again before applying.

The default **Insertion preview** shows the content being added between its
preceding and following passages. Nested native destinations identify the containing
passage or column. **Show full document** switches to the complete destination view;
**Show insertion** returns to the local context. Neither action changes files.
Very long Markdown overviews report when their rendered preview is shortened;
expand **Markdown source** to inspect the complete text. Late insertions remain
available in the contextual preview without scrolling through earlier passages.
See [transfer context previews](../specs/278-transfer-context-preview.md).

When two native documents are visible, drag a block's existing handle into the
other pane. The insertion line shows its destination, including nested groups,
columns and empty notes. Dragging moves; hold Ctrl, Meta or Alt to copy. Escape
cancels. Read-only panes and changed or unavailable documents refuse the drop.
Successful drops focus the inserted passage. Cross-document results offer Undo
in the existing status bar. In native editing, Ctrl/Cmd+Z first undoes later
typing, then the transfer; Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y redoes the transfer and
then the typing. Dismissing the transfer notice keeps keyboard history. New
writing clears that document's transfer redo branch. Two views of the same note
use the existing native undo control and autosave. Restarted cross-file operations
remain available in **Document actions → Block transfers**, including **Redo transfer**.
To target an unopened document, drag a native block handle or a Markdown text
selection onto its row in the visible document library. Both document formats
accept either source. The row highlights the move/copy destination; dropping opens
the existing conversion review with that destination selected. Inspect the actual
inserted content, choose its position, then confirm. **Change destination** restores
the searchable picker. Cancel leaves the original files unchanged. Markdown
selections expand to complete blocks, shown in the preview; manual-save drafts
must be saved or resolved first. Hold Ctrl, Meta or Alt to copy.

The library route is scoped to the same editor module and window. Direct inline
dragging between native and Markdown content, cross-window drops and automatic
opening of a collapsed library are not supported. Ordinary dragging within one
source editor and the existing keyboard/menu transfer controls stay available.
See [library content drops](../specs/285-library-content-drops.md).
See [native block dragging](../specs/279-native-block-dragging.md).
See [continuous transfer history](../specs/280-continuous-transfer-history.md)
for surviving-view, native-history and changed-file boundaries.

Split panes place their close button beside the editable document title. When
that title is out of view, use **Document actions → Close editor pane** to close
the active pane without scrolling back. The remaining editor keeps keyboard focus,
its reading position and undo history. Closing a pane keeps its document tab and
unfinished source draft. Pending uploads, saves and drafts remain visible through
heading indicators, document tabs and the active document's footer.
See [writing pane headings](../specs/281-writing-pane-headings.md).

Native-to-native transfers preserve nested blocks and module data. Cross-format
transfers keep local attachments and passage links, with readable fallbacks where
the destination cannot represent an interactive block or layout. Markdown shows
columns as nested quotes, retaining a separate link target for each group, column
and child. Source files retain block markers; reading previews and unselected live
Markdown hide them. Remote media becomes links when converted to native blocks.
Copies are independent; moves update native and Markdown links to the moved
passages. Save or resolve any affected manual drafts before transferring.

The result offers **Open destination** and **Undo transfer**, followed by
**Redo transfer** after undo. Later, use **Document actions → Block transfers** to
undo or redo a transfer, download its original files, or continue an interrupted
operation. Undo/redo requires the corresponding saved content to match; native
automatic-save timestamps may differ, while Markdown must match exactly. Newer
writing is preserved instead of overwritten.
Interrupted moves retain the source until the destination and link updates are
written. Recovery uses local files and survives a restart, but is not an atomic
multi-file transaction. See [block transfers](../specs/241-document-block-transfers.md)
and [cross-format content transfers](../specs/276-cross-format-content-transfers.md).
See [transfer insertion positions](../specs/277-document-transfer-positions.md)
for passage selection, native nesting and Markdown boundary behavior.

Use **/math formula**, **/inline formula** or **/mermaid** for technical writing.
Formulas use LaTeX; diagrams use Mermaid. Edit their source in the block or inline
formula editor; changes use the document's normal local autosave and undo history.
Invalid source remains editable with an error preview. Reading mode hides the
editing controls. Markdown exports retain formula and diagram source, while HTML
and PDF include static reading output; HTML also retains source for reimport.
Ordinary Markdown files also render `$inline math$`, `$$` display formulas and
fenced `math`/`mermaid` blocks in **Live Markdown**. Click a formula or its **Edit**
action to reveal the original source; move the caret outside the passage to restore
the preview. **Source** view always shows the complete file. Rendering preserves
the original text and does not save changes by itself. Invalid content remains
editable; a parser failure keeps the source visible and can be retried by switching
Source/Live Markdown. Parsing and rendering run locally without a model. See
[Markdown formulas and diagrams](../specs/232-markdown-formulas-and-diagrams.md).

Choose **Document actions → Document attachments** to search local attachments,
filter to the current document or missing files, preview/download a file, and see
its references in saved documents, history and Trash. Active-document references
open the note at its block. **Restore original file** repairs a missing resource
only when the selected file's contents match the original; the original filename
and all document/history references remain intact. Already-open image and media
blocks refresh after repair without reopening the document. The file path is
available in the selected attachment's details. **Open with default app** and
**Show in file manager** use the existing desktop file bridge. These local actions
cannot open remote Host paths on this computer.

For a file that still exists but appears damaged, choose **Check file integrity**.
If its bytes differ from the original reference, **Repair attachment** lets you
choose the original file. Rove preserves the displaced file separately; expand
**Preserved file** to download it, including after restarting. A newer outside
edit invalidates the previous check. **Continue attachment repair** finishes an
interrupted operation from its retained replacement when the location is free.

An attachment with no saved Rove references may still be used by another app or
an unsaved document. **Unused attachments** performs a guarded review before
moving selected managed files into recoverable **Attachment Trash**. Disconnected
windows retain their known references and prevent cleanup until reconciled.
Moving files to Trash does not free disk space. To remove retained copies, open
**Attachment Trash → Manage retained copies**, review all ages or copies older
than 7, 30 or 90 days, then select entries. **Delete selected copies…** previews
the irreversible action; **Cancel** keeps the files. Nothing is automatically
selected or deleted. Documents, history, drafts, undo and other recovery keep
their referenced content protected. Changed files or disconnected editor windows
require a new successful review before deletion.

Interrupted deletion stays visible in Trash with downloads for remaining copies.
Restarting never continues deletion automatically; review and select it again to
proceed. Restored workspace files and shared attachment storage stay intact.
Removed byte totals describe retained copies, while open files and other hard
links may keep physical disk space allocated. History, document-Trash and other
recovery retention remain unfinished work. See
[attachment Trash retention](../specs/263-attachment-trash-retention.md).

The compact header contains library/switcher controls, document tabs and **＋**.
Saving status and the local file location appear below the document. Document
actions include favorites, previous/next navigation, search, reading mode, outline, backlinks, history,
import/export and editor preferences. Structured documents support up to 24 open
documents, including two local panes, with a 16 MiB limit per document.

Expand **Document properties** below the title to edit tags and property values.
**Add property** opens a small form for text, number or checkbox values; it closes
after adding the field. Values save automatically. Rename a property and press Enter
or leave its field. **Undo properties** and **Redo properties** retain body edits.
Existing structured property values remain intact and can be edited through
**Document actions → Edit document source**.

Choose **Document actions → Save as template** to keep a reusable starting point.
**New from template** searches and previews templates before creating an independent
document. To reuse a passage, choose **Save as fragment** in its block menu, then
**Insert fragment** from another document's actions or slash menu. Selecting several
blocks captures their complete root blocks and nested content. Insertions retain
formatting and local attachments and can be undone normally. Templates and fragments
are ordinary editable documents: changes affect future uses, and existing copies
stay independent. Library filters find them by content type, tags or properties.

Structured documents observe outside file changes and retain conflicting drafts
for reviewed merging. Markdown/HTML import/export, attachment packages and PDF
reading copies are available through document actions. The canonical format is
Rove JSON. Ordinary Markdown files use a source-preserving editor,
described below. Both formats support tags, properties, templates and reusable fragments.
These controls require no model.

Ordinary Markdown also has **Editor actions → Export document**. Choose Markdown
for a ZIP containing the exact current source and its local attachments, HTML for
an additional independent reading page, or PDF for a desktop reading copy.
Extract a ZIP before opening it: `files/` retains the original relative folder
structure, so local resource links keep working. HTML includes audio/video
players; PDF contains readable references instead of embedding those files.
The preview explains unsupported content and missing embedded notes. Source or
attachment changes after the preview require a fresh export. Exporting a manual
draft does not save it to the original file or clear its undo history.

**Import document** is available in both editor surfaces. Importing a Markdown
package as a new native document uses its declared source, converts supported
formatting, frontmatter and local media, and retains attachment links. Referenced
notes outside the package remain readable references, with a conversion warning.
Open the extracted `.md` directly when you want its original source format.

To import Word writing, choose **Import document → Choose files** and select an
ordinary, unencrypted `.docx`. The read-only preview shows headings, formatting,
lists, tables, embedded images and footnotes before any note or attachment is
written. Scroll through the content and **Conversion details**, then choose
**Import as new document**. Cancel or choose another file to discard the preview.
The resulting native document uses normal local autosave; the Word source stays
unchanged. Supported bookmarks and footnote links become native block links.

Word import preserves editable content rather than the printed page. Headers,
footers, comments, revision history, floating positions and unsupported objects
are not retained. **Word converter messages** exposes additional upstream
diagnostics. Legacy `.doc`, encrypted files and macro-enabled formats require an
ordinary `.docx` copy; embed linked external files in Word or LibreOffice first.
The preview never downloads remote media. Existing HTML, Markdown and original
Rove imports use the same rich preview. See [Word import](../specs/318-word-document-import.md)
for qualification and compatibility limits.

To bring a Markdown or Obsidian-style folder into Rove, open **Document actions → Import document**
or **Editor actions → Import document**, then choose **Choose Markdown folder**.
**Choose files** also accepts multiple Markdown notes with attachments, or a raw
ZIP containing multiple notes. Review the counts, expand the file list if needed,
and check missing/ambiguous links and skipped files before choosing
**Import Markdown collection**. The complete review can be downloaded.

Rove creates a fresh folder in the selected library and opens its index/README or
first note. Files remain Markdown with normal local autosave and undo. Relative
Wiki links keep their visible labels; local attachments travel with the notes.
Hidden files, generated folders, external app settings/plugins and native Rove
notes are explicitly skipped in this mode. Other files such as Canvas JSON remain
attachments, with no conversion of their layouts or plugin behavior. Limits are
2,047 files, 64 MiB total and 1 MiB per Markdown file. A single document selected
through **Choose files** retains the existing native-document conversion flow.

To move a connected collection, choose **Export document → Linked documents**
from either a native document or a named Markdown file. Review the included notes
and attachment count, then choose **Download bundle**. The current note includes
the captured edit; linked notes use their saved versions. Local links are followed
recursively, cycles are deduplicated and missing or ambiguous targets stop the
export. Remote media is not downloaded. Paths inside raw HTML, frontmatter and
opaque module data are not interpreted as document links.

In another workspace, choose **Import document**, select the bundle ZIP, review
its contents and choose **Import linked documents**. Rove creates a separate
`Imported-…` folder, assigns new native document identities and updates links and
attachment locations. Markdown retains its original bytes outside changed link
destinations. Existing files stay untouched. **Interrupted bundle imports → Resume
import** continues an interrupted publication; conflicting outside changes are
retained and must be resolved first. An unfinished import prevents attachment
cleanup from treating its resources as unused. Bundles contain up to 256 documents
and 64 MiB including attachments. See [linked document bundles](../specs/268-linked-document-bundles.md).

To share a linked collection with someone who does not use Rove, choose
**Export document → Reading website**, review the included notes and attachments,
then choose **Download reading website**. Extract the ZIP and open `index.html`
in a browser. The complete folder can also be uploaded to a static website host,
including under a subdirectory. Keep its pages, scripts and assets together.

The website includes document navigation, visible-text search, passage links,
local media and static technical content. Press `/` to search, use the arrow keys
and Enter to open a result, or Escape to clear search and close compact navigation.
It follows the reader's light/dark preference and uses the export interface's
language. The current note uses its captured edit; other notes use saved versions.
Exporting does not save an unsaved root or change the original files.

This is a reading copy. Source documents, properties, frontmatter, discussions and
private drafts are excluded; only attachments used in the rendered pages are
included. Remote media stays an explicit link and custom blocks use static
fallbacks. Anyone holding the exported files can read them. Downloading a website
does not create a hosted account, password protection or remote revocation.
Changed sources, attachments or unavailable local targets stop the export.
See [reading websites](../specs/317-document-reading-websites.md) for qualification
and remaining publication scope.

Enabled companion modules can propose changes to a structured document's blocks,
title, tags and properties. **Review changes** appears in the document footer only
when suggestions exist. Compare readable before/after versions, then **Accept
changes** or **Reject proposal**. Acceptance uses ordinary local autosave;
**Undo accepted changes** restores the whole document before further editing.
Changed documents require fresh suggestions. Pending proposals are local to the
live module and disappear on stop/restart; accepted saved content remains.
Module authors can discover the block API through original **RoveEditor** Inspect
contract v8. See
[structured document proposals](../specs/226-structured-document-proposals.md).

Companion modules and Agent can also discover saved documents before you open
them. Original **RoveEditor** Inspect exposes `listEditors` for enabled editors
and their library folders, `searchDocuments` for the existing native/Markdown
library, and `readSavedDocument` for saved content. These read-only queries do not
switch tabs or save drafts. Markdown reads retain the original source, including
its byte-order mark and line endings. Search errors indicate files that could not
be included; results describe saved content rather than unsaved writing.

A trusted Client module can call `roveEditor.openDocument(editorId, path)` to
select the appropriate native or Markdown editor and receive a live editing
target. Existing drafts and undo history remain with their document. Saved reads
are not live editing targets: open a document and use its current identity and
revision before proposing changes. These APIs use the current workspace and the
existing filesystem policy. See [document library access](../specs/264-document-library-module-access.md)
for the contract and verification boundaries.

Independent modules can add interactive content blocks to the document's `/`
menu. Their controls use ordinary local autosave and undo; stopping a provider
keeps a readable saved summary and the complete original data. Re-enabling
restores the control. Read/review surfaces cannot change a block. An older pane's
undo keeps a newer value from another pane when both edited the same custom block.

The [local chart example](../examples/modules/document-chart/README.md) includes
inline settings and English/Chinese controls. Copy it into your workspace's
`.rove/modules/`, enable it in **Modules**, and insert `/rove-example.chart` in a
structured document. Markdown/HTML exports show static text; canonical packages
retain the original block data. See [module-defined document blocks](../specs/228-document-module-blocks.md)
for the public contract and qualification boundaries.

Modules can also contribute selection actions, complete-document transforms and
export formats. The [writing tools example](../examples/modules/writing-tools/README.md)
works with native documents and ordinary Markdown. Copy it into
`.rove/modules/writing-tools` and enable it in **Modules**.

Select text to use **Extensions** in the native formatting toolbar or Markdown
selection controls. **Document extensions** is available in the document/editor
actions menu. Search the available tools and choose one; text changes show a
before/after review with **Accept changes**, **Reject proposal**, and complete
undo. Native changes save locally, and Markdown respects its automatic/manual
saving preference. Original styles, attachments and unselected content remain
with the original document unless the reviewed transform deliberately changes them.

Custom exporters also appear in **Export document** beside the built-in formats.
Review the filename, type, size and available text preview, then choose
**Download export**. Downloads are separate files. Stopping a provider cancels
pending results; accepted document content remains. Changed content requires a
new invocation. The example uses no model. See
[editor extension actions](../specs/243-editor-extension-actions.md) for the
contract and current verification boundaries.

The writing-tools module also has its own view. Select text in the editor,
open **writing-tools → Open view**, and choose **Capture selection**. The companion
shows the selected passages and their file; **Uppercase selection** and
**Selection length** open the same editor-owned review here. No model is needed.
Changed documents, changed selections before opening review, or unavailable
providers require a fresh capture. Moving the caret after review opens does not
retarget the pending edit. Accepted changes keep the editor's saving and undo
behavior; closing the review or disabling its provider cancels pending work.

Module authors can use `roveEditor.readSelection(editorId)` to read selected text
and its current document/range identity. It returns `null` without a supported
text selection and never opens a view, changes selection, saves or runs a tool.
Original **RoveEditor** Inspect exposes the same read-only query. The Client-only
`SelectionAction` component takes `{ selection, actionId, close }` and uses an
existing registered selection action. Capture the component function once during
activation, mount it for one captured selection/action, and unmount on close.
See [editor selection access](../specs/265-editor-selection-module-access.md)
for native/Markdown differences and verification boundaries.

Type `/reference` in a structured document to insert a link or embed a whole
document, a heading and its section, or a single block. Embedded content is
read-only and follows the source; click its title to edit the original. The
reference menu can **Update saved copy** or **Make independent copy**, with normal
autosave and undo. If the source becomes unavailable, the saved rich copy remains
readable. Exports use that saved copy and include its local attachments. See
[document references](../specs/229-document-references.md). Ordinary Markdown also
supports [live document/section/paragraph embeds](../specs/230-markdown-document-references.md)
with authored reference syntax preserved. Its last displayed content is temporary;
it is not a durable saved native reference copy.

Select text in a structured document and choose **Ask Agent** in the floating
formatting toolbar. Choose improve writing, shorten, summarize, translate,
explain or a custom instruction. Translation needs a target language; custom
actions need instructions. Requests use the selected original Agent conversation
in the same workspace and its configured model. The dialog shows what text is
sent. Ordinary document editing and saving still work without a model.

Editable results appear under **Review changes**. Read the before/after versions,
then accept or reject; accepted changes autosave and support complete undo.
Explanations and unchanged results appear under **Read Agent response**. Typing
while the Agent works invalidates an old edit result. **Dismiss selection request**
withdraws that suggestion; **Stop generating** in the conversation stops Agent work.
See [native selection behavior and validation](../specs/227-document-selection-agent.md).

In an ordinary Markdown file, select text in live or source view, then choose
**Ask Agent about selection** in the footer or **Editor actions**. The same actions
return literal Markdown with a source before/after review. Only accepting applies
the replacement; content outside the selection retains its original bytes.
Acceptance respects the file's automatic/manual saving preference and supports
undo. A file change while waiting or reviewing invalidates an old edit; select the
text again. Review proposed syntax and links inside the selection before accepting.
See [Markdown selection Agent](../specs/231-markdown-selection-agent.md).


In **Live Markdown**, GFM tables have directly editable cells. Click a cell to
edit its inline Markdown; inactive cells display formatting. **Table actions**
adds, removes and moves rows or columns, and the alignment control updates the
selected column. Tab moves between cells and adds a row at the end; Enter moves
vertically. Paste tab-separated cells or a simple HTML table to fill a rectangle,
growing rows/columns when needed. The whole paste is one undoable operation.
**Insert table** in editor actions creates a new two-column table.

**Edit table source** exposes the original text, and **Edit table visually**
returns to cells. Find/replace can reveal and edit that source. Existing local
autosave, its manual-save preference, outside-change handling and undo still
apply. Table operations preserve surrounding text, existing line endings and
quoted/list container prefixes. Merged cells and custom column widths are not
supported. See [Markdown visual tables](../specs/234-markdown-visual-tables.md)
for the source-build verification boundary and remaining work.

Markdown files in this workspace appear alongside structured notes in the document
library. Search their saved content, filter by folder, or use Ctrl/Cmd+P to find a
title or relative path. Both kinds share favorites, recents and back/forward
navigation. Clicking a Markdown result opens its original file, retaining the
library and a shared tab strip. File paths distinguish identical titles, and
duplicate filename tabs include their parent folders. Discovery skips hidden,
dependency and build folders and reports unreadable files or scan limits; see
[Markdown in the document library](../specs/220-mixed-document-library.md).
Tag, property and template/fragment filters cover both formats. Modification-date
filters remain native-only: the original filesystem API does not supply file dates.

In a Markdown file, **Editor actions → Save as template** keeps an editable `.md`
starting point in `Templates` under the first library folder (`Notes/Templates`
by default). **New from template** shows rich previews and creates an independent
file in that library folder; its new filename does not replace headings
or properties. **Save as fragment** captures the selected passage, or the whole
body when nothing is selected, in its `Fragments` directory. **Insert fragment** searches
those passages and inserts one at the captured selection, with complete undo.

Relative images and links continue to reference their original workspace files.
Reference definitions outside a selection travel with it without colliding with
existing labels. Templates and fragments share the ordinary library's filters;
**Edit reusable content** opens their source. **Remove from reusable content**
removes the reusable marker without deleting the file. Changing reusable content
affects future uses only. Autosave remains automatic unless explicitly disabled
in editor settings. The built-in editor searches native and Markdown templates or
fragments in one picker, with a format label beside each result. Staying in the
same format keeps the original reuse behavior.

Choosing the other format shows the converted destination and its conversion
details before use. Native copies import local media into managed attachments;
Markdown copies keep relative links to the workspace files. Templates carry
supported tags and properties; fragments insert body content only and undo as
one edit. Links keep their original targets and embedded passages become
snapshots. Layout, custom blocks, raw HTML and remote media have explicit
conversion limits. Changed source content, attachments or insertion targets
require a fresh preview. **Edit reusable content** always opens the original.
These local copies are not self-contained attachment exports. See
[Markdown reusable content](../specs/235-markdown-reusable-content.md) and
[cross-format reusable content](../specs/267-cross-format-reusable-content.md).

In a Markdown file, choose **Editor actions → Document properties** to edit YAML
frontmatter. Text, finite numbers, checkboxes and string lists have compact controls;
add `tags` as a list to use the shared tag filter. A scalar `tags` value is one tag,
not a whitespace-separated list. An initial `#` and outer whitespace are removed
only for tag matching; reading never rewrites the stored value. The first H1 (or
filename) remains the document title, independently of a `title` property.

Property changes use the same file buffer, autosave preference, undo, recovery and
external-change comparison as source edits. They preserve the body, BOM, unrelated
fields, existing line endings and YAML comments; only edited values/keys may gain
quotes. Removed fields/list items leave their comments in place. Undo/Redo in this
pane operates on the file's shared history, including body edits. **Edit YAML
source** returns to the header. Complex values, anchors, aliases and explicit tags
remain source-editable; aliases are not expanded or executed. Invalid/duplicate-key,
non-map or oversized headers show a warning while their documents remain searchable.
Metadata parsing is limited to 64 KiB, 256 top-level fields and bounded nesting;
there is no second metadata store. See [Markdown properties](../specs/222-markdown-frontmatter.md).

To create a note while writing, type `[[` and a new title. In a native document,
**Create note** saves it locally and inserts its link. In Markdown, **Create and
open note** saves the exact linked file and opens it. Existing missing Markdown
links offer the same action on hover or Control/Command-Enter. The preview shows
the destination; deleted notes should be restored from Trash. Earlier drafts and
undo remain available.

Type `[[` in either format to find a document by title or path. Markdown completion
inserts a relative Markdown link for another Markdown file, or a local `rove-note:`
link for a structured document. Press Enter to accept the selected candidate as
soon as it appears, or Escape to keep the literal text. Native link previews open
when the pointer rests on a link; Escape dismisses them until the pointer leaves
and re-enters, without moving focus from another input.
Existing wiki links and reference-style links are
also recognized. Hover for a preview, use Ctrl/Cmd-click or Ctrl/Cmd+Enter to follow
a Markdown link, or choose **Follow document link** from its actions. Heading
fragments and explicit paragraph block IDs can navigate within Markdown files.
Choose **Backlinks** from document/editor actions to find saved incoming passages
from either format. Refresh updates results after outside changes. Ambiguous or
unavailable identities report an error; a new local Markdown target offers creation. Markdown links remain path-based: the editor's
reviewed rename/move operation can update incoming links and relative resources.
Open local Markdown can follow an outside rename when its file identity survives;
this does not rewrite incoming links or relocate relative resources. See
[links across formats](../specs/221-markdown-links-and-backlinks.md) and
[Markdown file moves](../specs/225-markdown-file-moves.md).

In a native document, type `/Two columns` or `/Three columns` to compose text,
images, tables and other blocks side by side. A block menu's **Arrange in columns**
wraps adjacent selected blocks. Hover or focus the layout to reveal **Columns**:
add up to four columns, equalize widths or stack everything back into normal blocks.
Each column's menu moves it left or right. Drag blocks between columns using their
ordinary handles. Drag a separator to resize, or focus it and use Left/Right/Home/End.
All changes use ordinary local autosave and undo. Narrow panes stack for readability
without changing the saved layout. HTML/PDF preserve columns; Markdown exports in
reading order and the accompanying ZIP retains the original layout and attachments.
See [Document columns](../specs/238-document-columns.md) for verification boundaries.

In a native document, paste a single web URL into an empty paragraph to keep it as
a link or create a bookmark. `/Web bookmark` also inserts a card. Use the upper-right
controls to refresh page details or edit the address, title and description.
Saved metadata stays in the local document; reopening a card makes no network
request. If retrieval fails, enter the details manually and keep writing.

`/Embedded media` and recognized YouTube/Vimeo links provide an explicit **Load
embedded content** action. The original link remains available when loading fails;
retry or unload from the card. Hidden views and read/edit transitions release the
player. Exports and historical previews remain static. Live-service playback and
the desktop origin's provider requirements still need qualification; the current
desktop tests cover the frame lifecycle with controlled cross-origin fixtures.
See [Document web cards](../specs/239-document-web-cards.md) for the exact limits.

Native documents and named files with autosave enabled finish pending saves before
the desktop window closes. If a write fails, keep writing and use **Retry save**
or **Retry file save** after fixing the reported issue. **Error details** retains
the original provider message. If both file saving and local draft recovery fail,
the editor keeps the window open rather than losing the only live copy. A disabled
source-autosave preference remains disabled after restart; use Ctrl/⌘+S to write
that recovered draft. See [Save and crash recovery](../specs/240-document-save-and-crash-recovery.md)
for verified Linux scenarios and limits, including in-flight input and power loss.

In a native document, **Document actions → Version history** opens rich saved and
current previews. Choose a changed block to navigate both sides; on narrow windows,
switch between **Saved version** and **Current document**. The preview retains
captured references and does not follow today's linked content. Expand **Document
details changed** for title, tags, properties and reuse changes, or **View saved
document data** for the original data.

**Restore this version** saves through the original file-version checks and keeps
the displaced content in history. **Undo restoration** restores body and metadata
together and is also available in the editor footer after closing history. Another
edit invalidates that complete undo receipt; keyboard body undo follows the
ordinary editor history. An outside write requires a fresh comparison. See
[Native document history](../specs/237-native-document-history.md).

In a named Markdown file, **Editor actions → Version history** compares local
saved versions with the current editor content. Wide windows use two columns;
narrow windows show inline changes. **Keep current content** can checkpoint an
unsaved draft without saving its source when automatic saving is off.
**Restore this version** preserves current content in history and remains undoable.
It follows your automatic-save preference. Reviewed file moves retain history and
adjust old relative links for the new location; **Download saved source** returns
the exact original version. Snapshots live under `.rove/documents/file-history`.
See [Markdown version history](../specs/236-markdown-version-history.md).

Both history dialogs offer **Manage version history**. Choose an age and the
number of latest versions to keep, then **Review old versions**. Select only the
versions you want to remove and confirm **Delete versions permanently**. Recent
versions remain protected; your document, attachments, drafts and undo are not
removed. There is no automatic background deletion. History-file sizes describe
removed copies, not guaranteed released disk space.

An interrupted cleanup appears in history management and at the top of **Editor
settings**, even if its original document has moved or disappeared. Expand the
original selection, choose **Resume history cleanup…**, then explicitly confirm
continuation. The app never resumes deletion on startup. Changed or damaged
records remain visible and stop further removal. See
[Document history retention](../specs/284-document-history-retention.md).

For other ordinary workspace text files, choose **Document actions → Open source
editor**. Use its folder button or Ctrl/Cmd+O to browse workspace files. The browser
also accepts a path followed by **Open**. Switch back to a structured document
through its tab, the library or Ctrl/Cmd+P. **＋** creates an untitled file. Write
first, then Ctrl/Cmd+S or **Editor actions → Save** opens the destination dialog.
Named workspace files save automatically. Opening another file keeps pending
writes and each file's undo history. The status shows pending, saving and saved
states; failures retain the draft and offer recovery. **Editor settings →
Automatically save workspace files** can disable this behavior. Closing flushes
enabled autosave first; remaining unsaved content requires an explicit choice.
**Editor actions → Discard changes…** exposes the deliberate discard/reload
controls. Ordinary autosave status stays in the footer without resizing the
writing area; save and recovery failures remain visible.

Automatic saving does not mean every document size is equally responsive.
The [long-writing corpus](../specs/271-long-document-writing.md) and
[incremental block measurements](../specs/272-incremental-document-blocks.md)
record actual desktop timings and current scale limits. Larger native documents
still miss their response target; many-note and media-heavy libraries need
separate qualification.

Markdown files offer **Live Markdown** and **Markdown source** in the status bar,
using the same buffer.
In a saved Markdown file, paste a screenshot, drop files, or choose **Editor
actions → Insert attachments**. Originals are stored in `assets` under the first
library folder (`Notes/assets` by default);
relative links are inserted and saved automatically. Images, audio and video use
embed syntax so Live Markdown can display them directly. Uploads stay with their
original file when you switch documents. **Attachment imports** lets you retry a
retained upload, reselect a file that was not acknowledged, choose a new caret
position, or cancel. Undo removes an inserted link without uploading again.

**Document attachments** lists resources used by Markdown and structured documents,
with previews, downloads and **Used in** navigation. Ctrl/Cmd-click a media link
to open its details; known source/code files open in the editor. Local audio/video
can also play in attachment details and PDFs use the existing reader. Missing images offer
**Retry image**; managed originals can be restored from their original bytes.
Expand **Storage details** to see the observed local file count and size. Use
**Attachment usage → No recorded uses** to inspect files without discovered
references, or **Recovery records** to find assets retained by file moves, block
transfers and attachment repair. The inventory includes registered editor library
folders, history, Trash, drafts in this page's editors and saved recovery drafts
from inactive editor modules. **Editing session** identifies resources retained
by open content, conflict copies or undo/redo. Native blocks conservatively retain
their earlier resources until the document's editing owner closes. Reviewing
storage does not consume undo, save manual drafts or change their selection.
Repeated references to the same location appear once in the list.
Pending uploads and unreadable or bounded scans keep the review incomplete.
Other connected editor windows on the same Host and workspace are asked for fresh
references during review. **Another editor window** labels their locations without
opening an unrelated local saved copy. Storage details show how many registered
windows responded. A disconnect or timeout retains the latest known references and
marks the review incomplete; refreshing after reconnection requests them again.
Native reconnect keeps the window identity through its page reload. Stopping an
editor module still allows that window's saved recovery drafts to be reviewed.
The Host saves acknowledged references through its original local storage. After
a Host restart, previously open windows remain disconnected and incomplete until
they reconnect. Normal window close removes an empty owner or retains its saved
recovery references as **Closed editor window**, counted separately from responding
windows. Reopening the same desktop profile and Host connection, then completing
a fresh review, replaces its cleanly closed recovery records. Failed scans or storage writes retain the
previous references. When the same browser profile reopens after an actual Client
termination, Rove can reconcile the unavailable window after verifying that its
browser lock is free and inspecting the original saved recovery. A live editor
page retains its lock when a Remote provider withdraws or its editor module is
disabled. Native connection recovery reloads the page and releases its lock;
the Host retains the references until a complete recovery scan. Different profiles, unavailable lock support and
older owner records without lock provenance cannot be automatically reconciled.
Ordinary review remains a snapshot. Choose **Unused attachments → Review unused
files** for a guarded cleanup preview. Rove briefly pauses editing across connected
editor windows, retains drafts and undo, and includes saved documents, history,
Trash and recovery. Unavailable windows, pending work or incomplete scans prevent
cleanup. A brief in-flight editor operation may finish before the review proceeds;
a window that remains busy cannot be cleaned around. This does not save manual
files or cover references in external apps.

Select the reviewed managed files and choose **Move selected files to attachment
Trash**. Rove checks their current uses and exact contents again. Ordinary linked
files are not candidates. Each batch contains at most 100 files and 512 MiB.
Additional candidates can be reviewed in another batch. A stale selection is
rejected; interrupted work remains visible in **Attachment Trash**.

Attachment Trash retains both the reviewed copy and the captured original file.
The latter can contain later changes from another application that still had the
file open. Download either copy or restore the one you need; restoration never
replaces an occupied destination. Restoring the reviewed copy keeps its retained
snapshot independent from later edits. These records survive restart in the
workspace's `.rove/documents/attachment-trash` directory. Both copies consume
storage: moving to Trash does not free disk space. Permanent deletion, retention
policies and crashed-window retirement are still in development. See
[Editing attachment ownership](../specs/256-editing-attachment-ownership.md),
[Cross-window attachment review](../specs/257-cross-window-attachment-review.md)
[Durable attachment owners](../specs/258-durable-editor-attachment-owners.md)
and [Guarded attachment cleanup](../specs/261-guarded-attachment-cleanup.md).
Choose **Editor actions → Move or rename Markdown** to move a file while updating
relative attachment links and incoming document links. Preview the affected files,
then choose **Move and update links**. Unsaved affected documents and pending
imports need attention first. Ambiguous Wiki links stay unchanged and are listed
in the preview. **File move recovery** keeps downloadable originals and can resume
an interrupted operation after outside edits have been resolved. Moving a file
outside this editor does not yet update its links automatically. See
[Markdown file moves](../specs/225-markdown-file-moves.md).

Live mode renders local inline/reference images and explicit-path Wiki embeds.
For example, `![[media/photo.png|320x200]]` sets an image size, and
`![[media/recording.wav|Voice note]]` supplies a local audio player. Paths resolve
relative to the Markdown file. Audio/video embed rendering depends on the consuming
Markdown application; ordinary source is retained. Playing media continues while
you scroll away, and stops when you edit its source, switch documents or select
source mode. PDF/file embeds open attachment details and the existing reader;
inline PDF pages and multi-line embed syntax remain unsupported. See
[Markdown inline media](../specs/224-markdown-inline-media.md).

Live mode also styles text and lets you toggle Markdown checkboxes;
editing a line reveals its syntax. Ctrl/Cmd-click follows relative workspace file
links. **Editor actions** includes bold, italic, inline code and heading commands.
Switching modes preserves the original file without conversion. Tables currently
remain styled source; remote images and arbitrary HTML are not rendered.

To display another note inside Markdown, type `![[` and select a document, or
write `![[note#Heading]]` for a section and `![[note#^paragraph-id]]` for an
explicitly marked paragraph. Standard syntax such as `![Details](note.md#details)`
also works, including reference-style destinations. The read-only preview follows
source changes; click its title to open the source, or **Edit embed source** to
edit the reference using normal undo and autosave. The `.md` file stores the
reference syntax, not a hidden copy. If the source disappears, the mounted view
keeps its last displayed content with a warning; reopening without the source
shows an unavailable message. See [Markdown document references](../specs/230-markdown-document-references.md).

The source editor toolbar offers **Find and replace** and **Editor settings**. The latter
contains font, size, background/text colors, line numbers, current-line
highlighting, wrapping, indentation, syntax language, folding and file autosave. Empty colors
follow the app theme. Settings apply to this editor module and all its documents.
Updates from external modules or the original Settings service apply live; a
stale settings form must reload before saving.

Appearance comes first in the settings panel. Choose **System font**, **Sans
serif**, **Serif** or **Monospace**, or use **Custom** for an installed font family
and its fallbacks. Existing custom values from another module remain editable.
The sample previews typography and colors immediately; **Apply editor preferences**
saves through the same settings API. Closing the panel discards unapplied changes.
Each color has a swatch/picker, an optional exact hex value and **Follow theme**.
Following the theme clears that override, so later theme changes still apply.

Native documents and live Markdown share document typography. Opening settings
in live Markdown edits that typography; source mode edits its separate code/text
font. File autosave and editing controls remain available in both Markdown
presentations. Colors affect every surface of the selected editor module.
All three surfaces use the same right-side settings drawer, with a fixed header
and a scrolling form. Escape closes it and returns focus to its entry control;
when a narrow pane hides that control, focus returns to the actions menu.
An external settings update changes the editor but leaves a local preference
draft intact; **Reload** adopts the latest values before another save. See
[editor appearance controls](../specs/266-editor-appearance-controls.md) for the
scope and verification boundaries.

In narrow panes, **Browse files**, **Find and replace** and **Editor settings**
move into **Editor actions (…)** so document tabs stay usable. **Switch document**
is available in the native or source action menu and through Ctrl/Cmd+P. Narrow
Markdown tables keep alignment and source editing inside **Table actions**;
larger tables scroll horizontally without moving the whole document.

Choose **New Markdown note** from either document action menu to start an ordinary
local `.md` note without choosing a path. While editing Markdown, the toolbar
**+** creates another Markdown note. The selected mixed-library folder receives
it, including ordinary Markdown directories outside native document roots and
**Workspace root**. With no folder selected, the first configured library folder
receives it. Creation tooltips show the destination. Native documents continue to
use configured library folders; creating one from a Markdown-only folder filter
selects its native destination so the new document stays discoverable. Rove
uses `Untitled.md` (localized when created) and numbers occupied names without
replacing existing content. Typing uses normal automatic local saving; an explicit
autosave opt-out still applies. **New file** creates an unnamed text/code draft,
which needs **Save as…** when you want to give it a file destination.

**Editor actions (…)** contains New file, Save, Save as, Reload from disk, Undo/Redo,
Go to line, indentation and comment actions. **Save as…** opens the destination
dialog: enter a new path and save. It refuses to overwrite an existing file that this
buffer has not read. The status bar shows cursor position, syntax, UTF-8, line
endings and size; clicking the position opens Go to line. Compact panes show these
details in **Editor actions** and keep saving state and Markdown view choice in
the footer.

For Markdown, choose **Reading mode** in that existing view selector or in
**Editor actions**. Text remains selectable, searchable and copyable. Reading
hides source gutters, YAML frontmatter and editing controls; use **Document
properties** to inspect properties. **Edit document** returns to your previous
source/live presentation without consuming undo or saving a manual draft.
Already admitted attachment imports and automatic saves still finish normally.
Each open file retains its reading preference through module/application restart.

**Editor actions → Document outline** lists authored headings, including repeated
titles and Setext headings. Selecting one reveals its section and returns to the
document. **Document statistics** counts body text, headings, code, table cells
and image descriptions, excluding Markdown syntax, destinations, properties,
HTML and formulas. Both panels support Escape and compact panes. See
[Markdown reading and navigation](../specs/286-markdown-reading-and-navigation.md)
for qualification boundaries. Markdown/mixed-format split panes remain open.

| Shortcut | Action |
| --- | --- |
| Ctrl/Cmd+S | Save the active document |
| Ctrl/Cmd+Shift+S | Open the Save As destination dialog |
| Ctrl/Cmd+O | Open workspace-file browsing |
| Ctrl/Cmd+Z | Undo |
| Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y | Redo in the editor |
| Ctrl/Cmd+B / Ctrl/Cmd+I | Bold / italic in Markdown |
| Ctrl/Cmd+Enter | Follow the Markdown link at the caret |
| Ctrl/Cmd+F | Find and replace |
| Alt+G | Go to line |
| Tab / Shift+Tab | Indent / outdent |

The source editor supports up to 12 open files, each up to 1 MiB of UTF-8 text.
Syntax highlighting includes Markdown, JavaScript/TypeScript, JSON, HTML, CSS,
Python, YAML and SQL, with plain text for other files. CRLF and UTF-8 BOM are
preserved. Unchanged mixed line endings stay intact; new line breaks use the
detected style.

If another program changes an open source file, a clean buffer updates automatically.
When both sides changed, automatic writing stops and **Compare file versions**
offers a merge of non-overlapping edits or a choice of local/disk content. The
result is undoable; a stale comparison must be reopened before applying it.
You can also save to another path to preserve a separate copy. Missing or unreadable
files retain your text. Open local Markdown follows an outside rename or folder
move when its captured file identity survives. Its tab, original editor history
and manual draft follow the new location, including after restarting. Images
with relative links still work when moved with their folder. Version history
remains available at the destination; an unavailable history association is
reported while retaining the originals.

Native notes follow their unique document identity within the configured library,
including retained source drafts and multiple panes. If outside content changes
at the same time, the original comparison workflow retains both versions at the
new location. Ordinary non-Markdown source files, unidentifiable copies and
inode-replacing Markdown moves are not followed automatically; existing content
remains recoverable. External following never rewrites authored links. Use the
reviewed library move when links and resources need relocation. See
[external document locations](../specs/282-external-document-locations.md).

Earlier Markdown versions retain their relative links when following an outside
move. Moving a complete folder with its images therefore keeps those images
available when restoring an earlier version. Moving just the note can still
break its relative links; use **Move and update links** when Rove should maintain
them. History retains the original downloadable source, respects the automatic-
saving preference, and supports ordinary undo after restoring. See
[historical links after outside moves](../specs/283-historical-links-after-outside-moves.md).

Closing the module view retains all documents and undo histories while it runs.
The original Client Store also keeps documents in this device's desktop profile.
Disable/re-enable and restart recover them with fresh undo histories. Recovery
is local convenience, not backup or sync. If storage is unavailable or full, a
warning asks you to save; ordinary module stop/start retains the drafts in page
memory, but quitting after a storage failure can lose them.

The **Text editor** template remains available for additional independently
configured editor modules. A same-named template does not share the built-in
editor's settings, views or drafts. Two optional companion templates remain:

- **Editor preferences** configures an enabled editor externally using the same
  settings as its internal panel. It is not needed for normal editor use.
- **Terminal to editor** selects a terminal command, an optional **Output filter**
  and an editor. **Source files** inserts into the captured selection and respects
  the editor's autosave preference. **Documents** offers an **Editable snapshot**
  or **Connected output** in a loaded native document. Both insertions are
  undoable and require a fresh preview if the destination changed. The module
  only reads existing output; it never runs a command.

An editable snapshot is an ordinary code block with its original capture retained
as provenance. Connected output is also available through the document's `/`
menu while its companion module is enabled. Choose a terminal and retained
command, preview the output, then connect. It follows that exact source while
visible; multiple views share observation. Use **Pause output** to stop following,
or the block's **…** menu to reconnect or convert it into editable text.

Live terminal observations do not continuously rewrite a note. **Save latest
output** deliberately retains the current capture through normal document
autosave and undo. History and static exports use that saved copy. Stopping the
companion module leaves readable saved content; after an app restart an expired
shell remains unavailable until you explicitly reconnect. A new shell is never
silently substituted for the recorded one.

See the [editor capability audit](../specs/200-document-editor-capability-audit.md)
and [terminal output increment](../specs/242-document-terminal-output.md) for
implementation evidence and current limits. Native block documents and direct
Markdown have distinct fidelity boundaries. DOCX editing and multiplayer editing
are not yet included.

**Editor settings → Automatic cleanup** offers optional local retention policies.
All are off by default. History cleanup combines an age with a minimum number of
recent versions, for notes currently discovered by this editor. Document Trash
cleanup removes verified copies older than its selected age. Apply the policy to
start a check, or use **Run cleanup now**; enabled policies also check shortly after
module activation and daily. Large selections continue in bounded passes. A separate
**Automatically remove completed restoration copies** policy covers unchanged
Markdown copies left after a successful restoration. Its age starts when restoration
finishes, independently of the original deletion date. Existing Trash policies do
not enable this new policy.

Current note files, attachments, drafts and undo remain intact. Changed captured
writing, interrupted moves/restorations and older native Trash entries without an
original-byte receipt stay available under **Review retained copies**. Interrupted
deletion still requires its original explicit continuation. In **Review retained
copies**, choose **Completed restorations** to see their original and restored
locations, download exact original/captured/restored copies, or delete a selection.
Choose **All ages** to include legacy copies without recorded restoration dates.
These legacy copies and copies containing later outside writes are never removed
automatically. Removing retained copies leaves the restored note, its history and
attachments intact, including when the restored file shares a hard link with a
copy. Reported sizes describe retained copies, not guaranteed physical disk savings.

Deleted history and retained copies cannot be recovered through cleanup. Histories
outside the current discovered notes, archive-history namespaces and remote/provider
storage are not compacted by these policies. External modules can inspect and configure the same policy through
`retentionConfiguration`, `configureRetention`, `retentionStatus` and `runRetention`
on the original editor controller; configuration uses a checked Settings revision.
The original document controller also exposes
`previewTrashRetention(days, 'restored')` and
`retainedTrashFile(key, variant, reviewedVersion)` for the same guarded review and
downloads. Variants are `original`, `captured` and `restored`. Selected deletion and
interrupted continuation use the existing `cleanTrash` and `resumeTrashCleanup`
methods. See [restored document copies](../specs/322-restored-document-copies.md).

### Live Markdown editing

Open a saved Markdown file, open its document actions, and choose **Live editing**.
Clients connected to the same workspace Host can **Join live editing** or **Follow
live changes**. Changes save to the Host's local workspace while joined; each writer
keeps independent undo. The follower remains read-only. This uses existing workspace
access and does not invite guests or publish a link.

The status link reopens connection controls. **Retry connection** retains queued
changes after a connection error. **Leave live editing** preserves uncertain writing
and opens the existing comparison path when the saved file differs. Review that
comparison before rejoining. Leave before moving, replacing or closing the file.
Native block collaboration, peer cursors and document-scoped sharing permissions are
still in development; see [live document collaboration](../specs/323-live-document-collaboration.md).


Experimental cross-device synchronization is available in **Editor settings →
Sync across devices**. Enter a WebDAV folder URL and account, then enable the
connection. Each device must use the same workspace-relative library folders;
saved notes and their referenced local attachments are exchanged. Writing and
local autosave remain available offline. The footer opens synchronization status
and puts conflicts before connection settings. **Compare versions** opens saved
native/Markdown content, metadata and media from each device. Native block changes
are highlighted; complete saved source and attachment details remain expandable.
A narrow window lets you switch sides. **Refresh comparison** reloads the versions
if a file or its attachments change; stale choices are refused. Unsaved drafts and
uncaptured linked notes are not substituted into the comparison.
**Keep both versions** leaves the
local file in place and saves the other version as a separate copy, including
new identities for native documents and adjusted links between copied files.
Saved passwords are not returned to the editor form.

Unresolved conflicts leave independent saved changes free to synchronize in both
directions. The panel shows transferred counts and an expandable list of related
files that still need a choice. Changing attachments stay with their referring
notes; linked keep-both copies wait until their related choices are available.
An identical shared attachment does not hold unrelated writing. The status stays
**Review sync conflicts**, and the last fully synchronized time does not advance
until every conflict is resolved. Pending versions remain discoverable after
restarting the app; choices waiting on other conflicts may need review again.

The WebDAV server must enforce conditional writes and exclusive file locks, return
strong ETags, and grant finite lock lifetimes of at most five minutes. Rove renews
the lock during a slow commit. If renewal fails, local changes remain available
and can synchronize again after the connection recovers.

Open **Preserved attachments** in the synchronization panel to download an earlier
attachment or **Restore a copy**. The restored file has its own name and does not
replace the current attachment. Files remain local when synchronization is paused.

The [synchronization increment](../specs/270-document-synchronization.md) records
the tested Linux workflow and outstanding work: broader comparison/provider
fidelity, additional interruption/concurrency cases, network behavior, large-library
performance and retention. Synchronization remains in progress and
does not provide simultaneous editing or publication.

The [native input acceptance record](../specs/259-native-editor-input.md) covers
Chinese composition in prose, titles, lists, tables, properties and document
switching on Linux Xwayland with libpinyin. Other input methods and operating
systems still need qualification.

## Connect an agent

Choose **Model settings** in the Agent to open **Settings → Models**, add a cloud provider, select its API protocol and
add a model. Then choose the model from the conversation input menu. The
[cloud model guide](cloud-models.md) includes a Responses configuration with
explicit reasoning and an environment credential. This route uses Harness's
local credential file for keys entered in the form; environment references keep
the value in the launching process.

For a single Chat Completions endpoint, **Agent options (…) → Saved profiles** in the sidebar also
offers connection testing and OS-encrypted credentials. Enter the profile name,
provider label, model ID, API root and credential, then **Test connection** and
**Save and use**. **Use for this session** retains a connection for the current
app run. [Model configuration](usage.md#desktop-setup) explains both storage choices.

For a model running on your computer, follow [Use a local model](local-models.md) for an example server configuration, matching context limits and a first tool-use check.

Keep **Workspace** as the Agent preset for your first module. You can keep using the terminal while the Agent works. Use the terminal’s bottom-right **…** menu for **Attach selection** or **Attach screen**, or expand **Commands → Attach command** to include relevant terminal output with a message.

## Create your first agent-built module

Open a scratch project and create `test-results.json` in its root with your
usual editor:

```json
{
  "tests": [
    { "name": "parser", "status": "passed" },
    { "name": "formatter", "status": "passed" },
    { "name": "connection", "status": "failed" },
    { "name": "integration", "status": "skipped" }
  ]
}
```

Ask the Agent:

> Create and run a temporary plugin named test-results-panel for this workspace.
> Inspect the available APIs. Read test-results.json and open a Test results
> panel beside my terminals. Show Passed, Failed and Skipped counts and a Refresh
> button that rereads the file without another model call. Show a visible error
> if the file cannot be read or parsed. Read the actual data without changing it.
> Leave the plugin running; do not save it yet.

If activation requests approval, review the generated version in **Cordis Plugin**
and choose **Allow this version only**. The panel should show two passed tests,
one failed test and one skipped test. Change a status in the file, save it and
click **Refresh** to update the counts while your terminal stays available.

To try a repair, rename the data file to `relocated-test-results.json` and click
**Refresh**. After the panel reports the missing file, ask:

> Fix the existing test-results-panel plugin to read relocated-test-results.json.
> Update the same plugin and keep its panel and Refresh control. Leave the old
> path absent, keep the data unchanged, and leave the corrected version running.

To keep the result, open **Modules**, select **test-results-panel**, then choose
**Source and save → Save draft**. Open **Review draft**, inspect the source, and
choose **Install and run**. The existing module can remain running while you save
and review it; saving its source does not need another model call. The next
section explains automatic startup and export.

This is a request for a generated capability, not a built-in panel. The matching
create/refresh/repair/save/restart workflow passes three repetitions on each of
the qualified Linux source desktop and actual AppImage with the selected cloud
configuration; a log-summary workflow passes the same repetitions.
[Cloud qualification](../specs/179-cloud-model-qualification.md)
records the exact scope. Results with another model or task can differ.

Once familiar with that flow, try a capability for your own work: summarize a
project log, track failed terminal commands or add a small service control. Use
**Attach command**, **Attach screen** or **Attach selection** to supply relevant
terminal context. Command records depend on the supported shell integration;
[Shell integration](../specs/77-shell-integration.md) and
[Visible PowerShell](../specs/143-visible-powershell.md) describe those boundaries.

## Keep and share a capability

In a saved module’s **…** menu, choose **Review source → Run and start with workspace** to reopen that exact source with the project. Changed source requires a new review. **Use manual startup** changes future startup; **Disable** stops the module and prevents automatic activation. A restarted app creates fresh plugin execution state.

Choose **Workspace menu → Save layout** to retain the panel's placement. Reopen the project to use
the saved panel with current file data; restored terminals start fresh shells.

To reuse saved source in another folder, open **Modules → Library actions (…) →
Import module source…** and select its `module.json`. Name the copy, create a
review draft, and choose **Save without running** or **Install and run** after
review. **Manage → Make editable copy…** uses the same flow for an installed
module. Settings and extra files stay with the original. See [source reuse](../specs/192-module-source-reuse.md).

Choose **Manage → Export plugin** on the module to save a module as an npm `.tgz` archive. In a managed Rove installation, **Desktop Plugins… → Install from file…** installs it, and **Replace from file…** accepts a later version. You can share the archive directly. Installation and updates restart the Host, ending live shells and background jobs; save useful temporary modules and your layout first. [Sharing modules](usage.md#share-a-saved-module) explains the retained source and controls.

For a TypeScript/React package with generated APIs and development reload, first [choose the matching SDK](./plugin-compatibility.md), then follow [Plugin authoring](../packages/plugin-tools/README.md). Human-written packages and generated modules use the same underlying Harness services and Cordis lifecycle.

## Find help and stop work

| What you need | Where to go |
| --- | --- |
| Stop an Agent turn | **Stop generating** in its conversation. Running modules have their own Stop/Disable controls. |
| Stop a foreground terminal command | **Interrupt**, or Ctrl+C in that terminal. |
| Stop a module | Select it in **Modules**, then choose **Manage → Disable**. Temporary plugins also have Stop controls in **Cordis Plugin**. |
| Inspect a failed module | Its status and source in **Modules**; ask the Agent to inspect the failure before revising it. |
| Inspect startup or plugin errors | **Settings → Diagnostics**; failed startup also exposes details and retry controls. |
| Search terminal output | Terminal **… → Find**, or Ctrl/Command+F. Use Ctrl/Command+Shift+F for [application search](application-search.md). |
| Configure appearance and terminal behavior | **Settings → General → Appearance** and **Settings → Terminal**. |
| Reopen an earlier discussion | **Conversations** in the sidebar. |
| Make more room for terminals or the conversation | **Agent** in the topbar toggles the sidebar; drag its divider or use the focused divider's arrow keys to resize it. |
| See keyboard shortcuts | **Workspace menu → Terminal shortcuts**. |

For detailed workflows, see the [usage reference](usage.md), [plugin authoring guide](../packages/plugin-tools/README.md) and [current capability limits](../specs/101-capability-status.md).


### Comments in native documents

Select text in a native document and choose **Add comment** from the selection
controls, or press Ctrl/Command+Alt+M. The comment button beside the document title
opens the discussion panel. You can reply, edit or delete a comment, resolve or
reopen a discussion, filter its status and return to its passage. Rich text remains
available inside the comment composer. Post with **Post comment** or Ctrl/Command+Enter.

Posted comments save automatically with the local `.rove.json` document. They
remain after restart; deleting their referenced text keeps the discussion available.
Body undo restores its marks. If the passage changes while composing, reselect it
and choose **Use current selection**. If another client changes a comment you are
editing, submission preserves your draft and refuses to overwrite the newer comment.
The composer identifies changed or deleted originals. **Continue as reply** keeps
your rich draft as a new reply in the surviving discussion. **Start a new discussion
from selection** keeps the draft at explicitly selected text, including when the
old discussion is unavailable. Neither action posts automatically.

Reading mode disables comment changes. A failed file write retains the original
saved document and pending changes. Use the existing retry or disk-comparison
controls when storage becomes available. Independent replies can combine through
that reviewed file merge. Local author labels are attribution, not authentication.
You can continue writing an existing private comment draft during a file error or
conflict. Posting and changing its destination remain unavailable until the file
is writable again.

Comments are currently native-document features. Original-format files/packages
retain them; Markdown, HTML and PDF reading copies do not. Templates start new
discussions. Unsubmitted rich comments, replies and edits save privately in this
local desktop profile. A small mark on the comment button identifies a retained
draft. Reopening the panel shows it after navigation, tab close/reopen, module stop
or restart. They are not shared or exported until posted.

Each pane keeps its own draft. After closing one pane, **Continue draft from other
pane** can bring that draft into the current empty composer. It never replaces a
visible peer's draft. Discard removes only the current draft. Saved new-comment
drafts display their original quote; changed text or formatting requires an
explicit **Use current selection** before posting. Edited-comment drafts keep the
original version check across restart.

Private drafts preserve the rich editor's supported links, including telephone
and FTP links. Posted comments currently accept HTTP, HTTPS and email links, up
to 100 paragraphs and 65,536 text characters. The composer explains any limit.
**Keep unsupported links as text** removes only unsupported link wrappers, keeping
their labels, formatting and supported links; ordinary undo restores the wrappers.
Alternatively, edit those links before posting. Nothing is silently truncated.

The composer reports whether local recovery storage holds the latest input. If
storage fails, keep the window open; closing is refused while it contains the only
copy. A same-page module stop/restart retains that copy in memory. Browser-profile
recovery is not a power-loss guarantee, and deleting the profile deletes private
drafts. Drafts for unavailable document identities remain retained until the
original document is available again; there is no separate draft browser.
To suggest wording, start a comment on selected native text and choose **Suggest
changes to this passage**. Edit each **Replacement text** field and optionally add
a rich explanation. Leaving a replacement empty suggests deleting that text.
Private replacements save with the existing local draft. **Post suggestion**
saves the proposal with the discussion without changing the document body.

Readers of the native file can compare **Before** and **After**, choose **Apply
suggested edit**, or **Reject suggestion**. The original **Undo accepted changes**
action restores both the complete previous document and the undecided suggestion;
ordinary body-edit undo remains available separately. Changed or unavailable
original passages refuse application. An independent local profile can review the
same file; author labels are not authentication or permission enforcement.

Replacements retain formatting shared by the entire selected passage and leave
surrounding text, block structure and nontext content intact. Formatting present
on only part of the replaced text is not extended to the new wording. Up to 100
selected text passages and 65,536 replacement characters are supported. Structural
suggestions, real-time distributed collaboration and authenticated sharing remain
open. Markdown source suggestions are described below.


## Discussions in Markdown files

Select Markdown text and choose **Add comment** from **Editor actions**, or press
Ctrl/Command+Alt+M. **Document comments** opens the same panel without starting a
new draft. Rich comments support replies, guarded edits, deletion, resolution and
status filtering. **Go to commented passage** returns to its original context.
Source, Live Markdown and reading views can display discussions; reading mode does
not permit posting or modifying them.

Posted discussions live in a versioned HTML comment inside the ordinary `.md`
file. Named-file autosave applies, including the existing manual-save preference.
The original CodeMirror Undo/Redo restores the complete prior source, preserving
BOM and mixed line endings. Live/reading views compact the metadata to a discussion
button. Markdown source shows it verbatim. Invalid or unsupported records are kept
and refuse new discussion writes until explicitly repaired in source. A fenced
example is ordinary code, not a discussion record.

Unposted rich input stays in the original per-file/per-pane local recovery store.
It survives navigation and restart without becoming file content. Private typing
remains available during a file-save failure; posting waits for that failure or
conflict to be resolved. A file with private drafts cannot close silently: choose
**Return to comments**, keep editing, or explicitly discard and close. Closing a
pane retains its draft; **Continue draft from other pane** moves it into an empty
composer. If recovery storage is unavailable, keep the window open until the
latest input is recovered or explicitly discarded.

Passages retain their quoted text and source context. Distant edits can relocate
a unique intact passage. Changed or ambiguous context leaves the discussion
visibly unattached. A private draft can use a new explicit selection through
**Use current selection**; an edited comment whose original changed can continue
as a reply. No automatic retargeting overwrites a different passage or comment.

Original-format exports, file moves and synchronization retain posted discussions.
HTML/PDF reading copies omit the metadata, and conversion into native blocks
explains that the discussions remain in the source. Templates/fragments omit valid
discussion records; partially selected or unsupported records refuse reuse.
Private drafts are never exported. HTML packages include the ordinary Markdown
source alongside the reading copy, including its posted discussions.

This is local file-based review. Author labels are local attribution, not secure
identity. Simultaneous clients use the existing reviewed source conflict flow;
authenticated permissions and distributed collaboration remain open. Full three-layer acceptance remains tracked in the capability audit.


## Suggested edits in Markdown

Start a comment on selected Markdown text, then choose **Suggest changes to this
passage**. Edit **Markdown replacement** and optionally add a rich explanation.
The replacement is Markdown source and can span paragraphs. Leave it empty to
suggest deleting the selected text. **Keep as comment only** removes the proposed
replacement while retaining the explanation. Private replacements recover with
the original comment draft; **Post suggestion** publishes them without changing
the selected body. Up to 65,536 replacement characters are supported.

Another reader of the ordinary file can compare **Before** and **After**, then
**Apply suggested edit** or **Reject suggestion**. A single source-editor Undo
restores both the previous body and undecided suggestion; Redo reapplies both.
Named-file autosave and the manual-save preference continue to apply. If file
saving fails, the original recovery draft retains the applied source and decision,
and **Retry file save** retries the existing file write.

Application requires the original passage and its surrounding context to remain
unique and intact. A changed or ambiguous passage refuses application; rejecting
it is still possible. Nearby suggestions may become unattached after a change,
while distant intact passages remain usable. Post a new suggestion on the current
selection to review a changed passage. Replacements that would hide, introduce or
change the discussion record are refused. This is guarded local-file review, not
authenticated simultaneous collaboration.


## Web cards in Markdown

Place the cursor in a standalone HTTP(S) link, an empty paragraph or an existing
card, then choose **Insert or edit web card** from **Editor actions**. Enter a
web address, title, description and site name. **Fetch page details** optionally
retrieves metadata through the configured web provider; you can enter the details
manually when offline or when retrieval fails. Closing the dialog cancels its
request. **Apply link card** uses the original file saving and undo controls.
If the source, file version or owning pane changes, reopen the dialog before
applying; it never silently overwrites the newer source.

Cards are ordinary HTML figures with readable anchors and descriptions inside the
`.md` file. Live Markdown and reading views display recognized cards without
fetching their pages. **Edit link card** opens the existing details; **Edit embed
source** reveals the exact HTML. Unrecognized, malformed or altered card HTML
stays source. Source mode always exposes the original file bytes. The **Embedded
media** presentation supports the existing YouTube/Vimeo URLs; **Load embedded
content** explicitly starts the original player, and **Unload embedded content**
releases it. Reading mode permits explicit playback and prevents card edits.
Provider errors, unavailable videos and desktop-origin restrictions can prevent
actual third-party playback; the original link remains available.

Original-format packages retain the exact Markdown, including card metadata.
HTML/PDF reading copies include saved titles, descriptions and ordinary links,
without live player frames. Native conversion can preserve recognized card blocks;
it is not a lossless conversion of arbitrary HTML or every Markdown dialect.
The checkpoint records the current interaction and independent-consumer evidence.
