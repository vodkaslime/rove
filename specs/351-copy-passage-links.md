# Copy stable passage links

Status: scoped implementation verified on Linux. The three-layer program and
all forty requirements remain active and incomplete.

## Contract

Use the original Markdown actions menu and native block menu to copy a link to
the current passage. A primary Markdown paragraph without an identity receives
an ordinary `^rove-<uuid>` marker through one undoable source transaction.
Unambiguous headings and existing paragraph markers are reused. Native blocks
reuse their persisted IDs, including nested blocks. No chooser writes another
file and unpublished suggestion drafts do not expose this command.

The explicit copy action saves the current document through its original owner
before publishing the link to the clipboard, including when automatic saving is
disabled. It does not change that preference. Save failures retain the draft and
do not claim that a link was copied. Clipboard failures retain the saved identity
and offer a repeatable action; they do not roll back unrelated writing. Existing
identities can be copied from Markdown reading view, but new IDs require editing.

Clipboard plain text is the canonical workspace-local URL. Rich clipboard HTML
is a named link, preserving normal paste through the existing Markdown/native
paste owners. Links remain usable across folders in the same workspace; this is
not a public URL or a cross-workspace publication feature.

## Ownership and limits

Reuse shared Markdown parsers, anchor enumeration, canonical document links,
source bytes/history, file verification, autosave, native sessions, clipboard
sanitization and navigation. No alternate storage, runtime or global clipboard
listener. Only explicitly selected paragraphs/headings receive new IDs. Refuse
multi-passage selections, metadata, literal blocks, table cells, ambiguous IDs,
missing paths and stale/disposed/changed panes before copying. Preserve BOM,
mixed line endings and every unrelated byte. Hide valid trailing marker syntax
in inactive live prose; source view and active passages expose authored syntax.

## Verification

Check exact source/history, nested paragraphs, duplicate headings and markers,
ID collisions, read-only, file limits, delayed reads/saves, save/clipboard failure
and manual saving. In isolated Electron, create/copy/paste links across Markdown
and native surfaces, navigate to the actual target, undo/redo, restart and embed
the new paragraph through the existing chooser. Check localized narrow controls
and final disk bytes. Preserve previous evidence and report the exact scope.

## Implementation

`markdown-passage-link.ts` finds a single prose paragraph or heading with the
maintained GFM parser, then reuses the original navigation anchor enumerator.
Existing ambiguous identities are refused, rather than silently targeting the
first occurrence. New UUID markers avoid existing IDs, validate canonical URL
limits, preserve exact raw source and use the original isolated undo transaction.
A paragraph ending with a literal backslash receives a standalone marker in its
original container, preserving the backslash's meaning. Literal blocks, metadata,
table cells and block formulas do not become paragraph-link targets.

`EditorController.copyMarkdownPassageLink` verifies the captured source, cursor,
view, pane, revision and disk version before dispatch. It saves through the
existing file owner and only hands the named URL to the clipboard after the exact
source is persisted. Clipboard completion does not restore focus or notices into
a different pane. The original live marker presentation is reused unchanged.

`DocumentSession.copyPassageLink` flushes the original native buffer, reviews disk
changes and rechecks the captured document and available surface. It uses the
real block ID and requires a unique nested match. The original block menu exposes
the command without another permanent toolbar. Source copying is available in
the existing actions menu, including existing anchors in Markdown reading view.

`passage-clipboard.ts` supplies plain canonical URLs and escaped named HTML links.
Markdown uses its existing rich-paste import. Native HTML passes only validated
application links through inert HTTPS tokens while the original sanitizer/parser
runs; a synchronous restoration before the original history boundary closes
retains their actual destinations. Unrelated metadata and arbitrary protocols
are not restored. Normal text/code and upstream clipboard MIME priorities remain
with their original owners. Both shared locale dictionaries include the command,
success feedback and failure messages.

## Retained verification findings

The first build attempt exposed an incorrectly placed Chinese dictionary entry;
build 41 and its log remain retained. The initial desktop fixture used obsolete
Electron clipboard backup APIs (run 71). The corrected fixture then exposed a
real integration error: wrapping upstream `pasteHTML` in another transaction
violated BlockNote's state access contract (run 72). Native paste now retains its
original transaction and groups subsequent URL restoration at the original
history boundary. Run 73 verified that fix and both existing rich-clipboard
regressions, but the new workflow stopped at an overlapping link preview. The
fixture now leaves the preview through normal focus movement before using the
block menu. Run 74 additionally verifies complete native undo to the original
blocks; its later source chooser step needed to wait for asynchronous results
before pressing Enter. Earlier snapshots taken during menu opening are not
qualified as visible-menu evidence.


## Verified checkpoint and remaining boundaries

All 69 affected logic/client cases pass in `passage-anchor-logic-04.log`. They
cover exact raw bytes, normal and nested paragraphs, literal-backslash endings,
existing and ambiguous identities, collisions, protected content, URL/file limits,
reading view, manual/automatic saving, full undo/redo, failed writes/clipboard,
changed cursors, external edits, stopped owners and native nested block identity.

Seven distinct Linux desktop workflows pass in runs 75/76. All seven pass on
build 46: the new copy/paste/navigation/embed/restart journey, native links,
guided passage linking, guided embeds, Markdown link authoring and two original
rich-clipboard workflows. The final build 47 only moves the Markdown copy command
next to Add comment; its strengthened new journey passes again in run 76 and
requires the Chinese command to be visible inside the 520-pixel menu without
scrolling. Ten engineering checks in gates 35 and final renderer/fixture type
checks pass. The build still has its existing non-fatal dependency/chunk warnings.

All 631 final captured inputs are unchanged and all 918 compiled outputs match.
Four final screenshots are inspected: inactive live marker presentation, visible
native block menu, the new paragraph's rich embed, and the visible Chinese copy
command. Actual cross-format clipboard contents, exact original native blocks
after undo, navigation cursor, one saved Markdown ID, restart and final source,
receiving Markdown and native file bytes are independently checked. Temporary
clipboard tokens do not remain in either saved format. Previous evidence and
qualification records remain intact, and no private test process remains.

`.artifacts/passage-anchor-progress.json` is the immutable qualification record.
No daily profile or model inference was used. The resulting URLs address this
workspace; they are not publication URLs. New Markdown IDs are limited to ordinary
prose paragraphs, with existing headings/markers reused. This increment does not
qualify arbitrary block/dialect identities, copying unpublished private passages,
cross-workspace interoperability, large-library/sustained-use performance, broader
input/accessibility/platform coverage, or completion of any program layer.
