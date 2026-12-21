# Mixed document Trash and library selection

Status: scoped Linux acceptance complete; the complete editor program remains open.

The shared document library must organize native documents and ordinary Markdown
without requiring a separate application or losing content ownership. This
increment adds Markdown to the existing Trash experience and supports selecting
multiple library entries for recoverable removal. Folder/bulk moves remain a
separate part of the full organization requirement; a successful Trash workflow
does not close that requirement.

Use the original filesystem, policy, history, editor buffers and module lifetime.
Native Trash keeps its existing format and behavior. Markdown capture keeps exact
UTF-8 bytes, including BOM and line endings, in workspace-local recovery storage.
The reviewed snapshot is separate from the captured inode: an outside application
holding the original file descriptor cannot mutate the reviewed version. Later
captured changes are reported and independently downloadable, including raw bytes.
Its local assets remain in place. Default restoration returns the original file;
restoring elsewhere rewrites only its authored relative references and retains
history. History is frozen at removal so that a later file occupying the old path
does not contribute unrelated snapshots to an alternate restore. Incoming links
still address the original location, which may now belong
to another file; never silently redirect them to a restored copy.

Every mutation checks current file versions and original writable-root/symlink
policy. Publication refuses occupied paths. A restoration receipt is durable
before publication, so interrupted publication/history completion can resume
without overwriting another file. Successful restoration removes the item from
the visible Trash, while immutable recovery originals remain retained until a
separate history-aware retention policy is implemented.

Library selection must be temporary and visible, support individual toggles and
the displayed result set, and never silently include filtered-out selections.
Bulk removal is a sequence of individually recoverable operations with explicit
per-file outcomes, not a claim of a cross-file atomic transaction. Pending uploads,
manual unsaved drafts and conflicts must block affected removal. Completed files
leave their tabs; failures retain their buffers. Module shutdown drains admitted
work. Restoring a file opens the correct editing surface.

Acceptance requires real files, mixed native/Markdown selection, exact source and
asset bytes, occupied destinations, failure/restart continuation, stale versions,
history and attachment inventory, retained drafts, module/app restart, dark and
narrow Chinese UI, relevant regressions, types and original integration gates.
No daily profile or local model is used.

## Implementation and remaining boundaries

`MarkdownTrash` owns local custody records under
`.rove/documents/markdown-trash/<key>`. It uses original guarded writes for
snapshots/receipts and the existing native path/policy owner for capture and
no-replace publication. Native document Trash remains unchanged. Markdown history
is copied into the operation's archive before capture, then copied to the restored
destination; records retain their original source paths for reference rewriting.
Attachment inventory includes reviewed originals and changed captured content.

The original editor service coordinates native/source buffer guards. Only affected
buffers are required to be saved; manual hidden drafts and pending imports refuse
removal. Successful paths leave their buffers before shutdown can flush them.
Failed paths retain their buffers. Current library Settings continue to determine
eligible Markdown paths, while restoration retains captured hidden-root context.

Completed Markdown restoration retains its recovery files on disk; automatic
retention/cleanup remains a separate requirement. This is a local, workspace-scoped
workflow. Directory/bulk moves, cross-workspace vaults, synchronization, publication,
collaboration, large-library performance, real OS IME/accessibility and additional
desktop platforms remain open. No full editor parity is claimed.

## Validation evidence

- `mixed-trash-domain-01.log`: first five domain workflows passed.
- `mixed-trash-domain-02.log`: six workflows passed, adding a partially failed
  mixed batch with durable successful removal and intact failed source.
- `mixed-trash-editor-tests-01.log`: all 348 tests passed on initial source.
- `mixed-trash-editor-tests-02.log`: all 350 tests pass on build-03 source,
  including a real open file descriptor writing after native capture.
- `mixed-trash-desktop-02.log`: complete build-02 desktop journey passed exact
  files/media, mixed selection, filter reset, stale review, occupied restoration,
  hidden manual drafts, module/app restart and actual 520px Chinese/light UI.
- `mixed-trash-build-03.log`: final product build passed. Explicit final Host,
  renderer and scenario types pass; original Harness/shell/API/Slot/i18n gates
  pass.
- `mixed-trash-regressions-01.log`: all 17 affected Linux desktop cases pass on
  build 03 in one serial run (6.4 minutes). This includes native/source files,
  the mixed library and configurable roots, attachments and repair, history,
  shared panes, retained views, built-in settings/module composition, reviewed
  Markdown moves and the expanded mixed Trash journey.
- `mixed-document-trash-desktop/verified.json`: exact native/source and media
  bytes, stale selection refusal, manual draft retention, module/app restart and
  `capturedLateWriteDownloaded: true`. The last assertion uses an actual held
  file descriptor and verifies the separately downloaded late-written bytes.
- All three final journey screenshots were inspected, including dark selection
  and source Trash plus 520px Chinese/light restoration. This is scoped workflow
  evidence, not acceptance of the editor's overall usability or visual design.
- `mixed-trash-validation.json` records source/evidence hashes and private
  launcher exit codes. The final launcher and test exit with code 0; no owned
  processes remain. Earlier failed attempts remain recorded below.

Failures are retained: the first renderer check ran before the runtime's updated
locale declarations existed, then passed after the dependency build. Scenario
types found a missing sandbox type augmentation, a test using private controller
fields and an extra PNG fixture argument; the fixture now uses the public edit
API and correct types. Desktop 01 stopped because its polling callback threw on
the not-yet-created restore destination; it now retries absence while requiring
the exact expected bytes. Source review also restored the native menu's Trash
entry after discovering that its menu does not reuse the source-action fragment.
