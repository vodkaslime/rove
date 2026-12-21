# Continuing document discussions

Status: scoped Linux qualification complete on build 02. The full three-layer editor program remains incomplete.

This increment advances D12, D17 and A09 in
[the original program](199-document-editor-program.md). All forty requirements
remain in scope, including broader writing, local ownership and collaboration.

## User behavior

An edited comment may change or disappear while its private draft remains.
The composer now identifies that condition before submission. **Continue as reply**
keeps the current rich body and changes its destination to a new reply in the same
available discussion. It never rebases the draft's edit version and overwrites the
newer original. A deleted original comment stays deleted.

**Start a new discussion from selection** carries a reply or edit draft into a
new discussion at explicitly selected text. It is also available when the former
discussion has disappeared. The original quote/anchor checks still apply, and
unavailable, changed or deleted targets cannot receive a stale replacement.
No action publishes automatically; **Post comment** remains an explicit step.

Private input can continue while the document has a file error or conflict.
Publishing and changing the draft's destination still require the original
writable-document guard. Reading/source views and stopped panes cannot start new
typing. Input already delivered before a readonly render or module drain remains
owned by the existing private recovery snapshot. A superseded composer cannot
replace its newer owner, and a fully stopped session refuses new writes.

The maintained rich editor admits more links than native comment publication.
Its advertised HTTP, HTTPS, FTP, FTPS, email, telephone, call, SMS, CID and XMPP
links are retained in private recovery. Native posted comments keep their original
HTTP(S)/email restriction. The composer explains unsupported links and size limits
before posting. **Keep unsupported links as text** explicitly removes those link
wrappers, retaining labels, formatting and supported links. It uses the original
editor transaction and undo history. Unsafe executable protocols remain invalid.
No draft is shortened or flattened silently, and no new external-link handler is
introduced by retaining an address.

## Ownership

The existing `DocumentSession`, `DocumentCommentDraft`, original Store/readback,
module shutdown fallback, BlockNote comment editor and Host file queue remain the
owners. Private body updates compare the exact retained draft snapshot, rather
than depending on a writable file that may change between a key event and React's
next render. Retargeting and starting new drafts still use the original document
editing permission checks. Common pane identity/read-only checks are factored
without relaxing public document or module-block mutations.

The native file format is unchanged. Publication still validates original comment
bodies, sizes, document versions and discussion lifetimes. All labels, hints and
errors use complete shared EN/ZH dictionaries. There is no replacement editor,
filesystem, draft store, runtime or distributed authorization system.

## Qualification

The initial build failed because the explicit link
conversion returned `unknown[]` where the native format requires JSON values.
The type was corrected to the validated JSON representation. All 58 affected
logic/Host cases then pass, with source/test hashes retained for the final domain
run. Desktop run 01 exposed an obsolete Electron clipboard call in the new test;
the installed Electron uses `ClipboardItem[]`, and the fixture was corrected.
Desktop run 02 timed out after a center click activated a preserved HTTP link and
opened Firefox in the private desktop. Only processes carrying that launcher's
private environment were retired; its failure and cleanup records remain. The
fixture now places the caret in the plain-text prefix and asserts actual focus
before exercising undo/redo. It does not bypass link handling or weaken history
assertions.

The complete new workflow passes in run 03 on unchanged product build 02. It
qualifies real rich clipboard links and restart, explicit conversion with original
undo/redo, changed/deleted original comments, a deleted discussion with explicit
new text selection, and actual directory write denial. Private writing continues
through that denial and restart; restoring directory permissions and retrying
the original pending save permits exactly one posted reply. Chinese/light narrow
presentation, page errors and absence of model requests are checked. Four actual
screenshots have been visually reviewed in
`.artifacts/comment-continuation-reviewed-screenshots.json`.

Renderer, Host and updated scenario types pass. Original Harness/shell integrity,
API and Slot gates pass; complete shared EN/ZH dictionaries contain 2,808 messages.
Historical failures and build records remain retained without overwriting.

All eleven affected Linux desktop workflows pass together in run 04 on the same
build 02: continuation, private draft recovery, original comments, independent
desktop clients, independent document panes, same-document panes, reading and
four writing workflows covering blocks, clipboard/images, prose/tables and
find/replace. Every scenario retains its pre-run source hash and reports no
changes while running. No product rebuild occurred while these desktops were live.

Final evidence is `.artifacts/comment-continuation-final-validation.json`:
58 unchanged-source logic/Host cases, all eleven final-build desktop workflows,
matching 258 input files and 838 compiled outputs, the unchanged forty-requirement
inventory and four terminal private launchers with no owned desktop/browser
processes remaining. The earlier run-03 screenshots correspond to that same
unchanged build. Daily desktop/model settings and the approved model route are
unchanged; these workflows run no model inference. This accepts the scoped
increment, not any whole program layer or overall Notion/Obsidian equivalence.

## Remaining boundaries

These are native discussions and local private drafts. Markdown annotations,
cross-format comments, suggested edits, real-time distributed editing,
authenticated participants and secure access control remain open. Private drafts
stay in the local profile and are not a synchronized or published artifact.
Unmatched or malformed recovery data is preserved but has no general draft-browser
UI. Broader input, accessibility, scale, codec, interoperability, platform,
retention, synchronization and publication qualification remains part of the full
program. Scoped passing journeys do not establish complete Notion/Obsidian parity.
