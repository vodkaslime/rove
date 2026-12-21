# Structured suggestions in document discussions

Status: scoped native Linux qualification complete on build 10. Advances A09 and retains the full forty
requirements and all three layers of the document editor program.

The later [live suggestion increment](327-live-document-suggestions.md) removes
the leave-live-editing restriction described in this historical checkpoint.
Its acceptance and qualification boundaries are recorded separately.

## Product behavior

A suggestion can replace complete blocks, including headings, nested lists,
tables, images and preserved module content. It must have an ordinary rich
editing surface, durable private drafts and rich before/after review. Posting a
suggestion leaves the document body unchanged. Accepting replaces the captured
blocks and records the decision in one original document operation; rejection
changes only the decision. Original undo restores both body and decision.

The initial native integration uses existing block menus and discussion panels.
Contiguous sibling roots are captured with their full original payloads and
parent identity. Whole subtrees can be rearranged or replaced, and an explicit
delete action can propose removing all captured blocks. Images and other
nontext blocks are valid targets. Changed or relocated targets require a new
capture; unrelated document changes need not invalidate the suggestion.

Private and posted suggestions use the original comment draft and document
storage. Attachment references in both old and proposed blocks participate in
original inventory, recovery, retention and portable copies. A proposal editor
must not operate a module-owned live block or mutate the actual document through
controls intended for the primary editor. Existing text suggestions keep their
format and behavior.

The broader program also requires source-preserving Markdown authoring and
reviewed cross-format intake. Native integration does not declare those complete.
Likewise, original guarded proposal acceptance currently requires leaving live
editing before whole-document replacement; that limit must remain visible until
qualified transaction-based acceptance is implemented through the same owners.

## Acceptance

- Edit and post lists/tables/media without changing the original body; private
  and posted forms survive actual restart.
- Review and accept from an independent Client; verify original full undo/redo
  and rejection, actual file bytes and preserved provider data.
- Refuse changed targets, ID collisions, invalid shapes, read-only access and
  stale draft owners. Preserve typing through file/recovery failures.
- Retain existing media and newly imported media through private/posting/undo,
  module shutdown, attachment inventory and original-format portability.
- Test nontext targets, nested groups, deletion, selection/focus, keyboard access,
  English/Chinese and dark/light narrow presentation.
- Keep exact build/source evidence and original Harness/API/Slot/locale gates.

No new editor runtime, file writer, undo owner or sandbox is introduced. This
increment is not personal authentication or document-scoped access control.

## Implementation boundaries

`DocumentBlockSuggestion` is an optional field alongside the unchanged text
suggestion field. Captures contain full adjacent sibling subtrees and their
parent identity; domain validation and the original incoming editor schema check
both publication and acceptance. Posting creates ordinary discussion metadata
without modifying the body or requiring a text mark. The block menu opens a
private maintained BlockNote editor; nested writing, tables and local media use
the existing schema/conversion and explanatory comments retain their original
composer. Provider payloads remain intact and use non-operating fallbacks in the
private editor. Read-only previews use the existing saved-content reader.

The original comment recovery map owns proposed blocks. The existing upload
method now accepts a private comment slot, stages durable attachment receipts in
that draft, and imports through the original attachment service. A captured
owner prevents late uploads from crossing into replacement drafts, even when
both drafts and the body contain the same block ID. Original retry restores
private receipts; persisted drafts and the proposal editor's existing block
archive participate in attachment review. Posted suggestions travel in native
metadata and therefore retain their media in original-format packages.

Whole-document acceptance remains with `applyDocumentProposal`. The original
buffer now retains the inverse after an explicit proposal undo, exposes a guarded
redo through the same session operation, and includes its resources in original
retention. Redo restores both body and decision; later writing invalidates it.
These in-session controls do not promise persisted undo stacks across process
restart. Live acceptance still requires leaving live editing; it is disabled
with a visible explanation in structured review.

The complete program remains active. This native increment does not provide
Markdown/cross-format structural authoring, personal authentication, document
invitations or access roles. Wider input/platform, provider and interruption
qualification remain distinct from the scoped evidence below.

## Qualification and retained failures

All 82 affected logic/Host cases pass, including structural capture/validation,
private and published attachments, stale upload owners, original bundle retention,
acceptance and complete body/decision undo/redo. These logic inputs are unchanged
after build 06; subsequent changes concern presentation and scenario fixtures.
Renderer, Host, scenario, original Harness/shell/API/Slot and locale gates pass
within the exact boundaries retained in the checkpoint. Renderer and both affected
scenario type configurations pass again for build 10. There are 3,009 EN/ZH keys.

Five distinct Linux desktop workflows have passing evidence. Final build 10/run 09
passes structural suggestions and primary image actions. The structural journey
checks actual restart, independent-profile review, nested list/table editing,
private media, preserved provider payloads, acceptance/undo/redo, stale nontext
targets, deletion and Chinese/light/narrow presentation. Run 06/build 08 passes
the original text suggestion journey. Private comment drafts and independent
module proposals pass in run 04/build 06. These earlier runs retain their original
source boundaries; they are not described as five final-build passes.

Actual visual inspection finds and fixes three defects: a 500px upload popup
overflowing the private panel, an opaque selection overlay hiding fallback text,
and an image selection overlay escaping its `display: contents` refresh wrapper.
Run 08 measures the latter as an 802 by 1666px overlay on a zero-size element.
Build 10 anchors it to the actual image/caption container; run 09 measures exactly
320 by 160px for both image and overlay and still passes image details, resizing,
remount and writing after nontext content. All six final-build screenshots are
inspected. The narrow panel measures 471px for both width and scroll width.
Missing remote media in the rich-image fixture deliberately remains a readable
failure state; that fixture does not qualify general media-provider support.

Retained failed attempts include locale insertion/type errors, invalid managed
asset and duplicate-child fixtures, parent/table selection assumptions, malformed
PNG fixture bytes, a fresh Chinese-profile module selector and the saved-module
Enable/Open-view race. Corrected reruns retain the failures. Earlier popup and
selection visuals remain available. A checkpoint initially expected five images
although there were six. A later checkpoint incorrectly expected the rich-image
scenario in the build-input manifest; that scenario is separately hashed before
and after each desktop run, and its final hash is checked against current source.
Neither correction rewrites earlier evidence.

Final evidence: `.artifacts/structured-suggestions-final-validation.json`, extending
the unchanged `.artifacts/structured-suggestions-validation.json`. It records
319 matching build inputs, 890 matching outputs, exact run/test hashes, the 82
unchanged logic cases, six inspected images and nine terminal private launchers.
No owned desktop processes remain. No model inference or daily-profile mutation
is involved. Native structured suggestions are accepted within this scope; all
forty requirements and the complete three-layer objective remain active and
incomplete, including Markdown/cross-format structural suggestions, live
transaction-based acceptance and authenticated document access.
