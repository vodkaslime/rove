# Document editor lifetime and attachment recovery

Date: 2026-12-11. Part of the [complete editor program](199-document-editor-program.md).
This addresses the asynchronous attachment gap recorded in
[independent document panes](204-independent-document-panes.md). It does not
complete D17, the multimedia program or any of the three layers.

## Ownership and navigation

A document's retained BlockNote editor and mutation subscription now belong to
its DocumentSession. React canvases only mount the editor and manage visible
selection, scrolling and controls. Switching to another note, opening the separate
source editor, or unmounting the document panel does not remove its save listener.
Closed documents and replaced generations release their retained editors; module
disposal releases the owner through the existing Cordis lifecycle.

Uploads identify their original document and editing generation. Completing one
cannot edit the currently selected unrelated note. The completed block update is
committed before a graceful disposal can flush and release the editor. A deleted
or replaced block does not receive an obsolete result. A later upload selection
for the same block supersedes an earlier operation, including out-of-order import
responses. Caption, alternative text and unknown block metadata are retained.

The active note shows Uploading while work is pending. Closing a pane is allowed
and retains its note. Closing, copying, relocating, reloading or restoring the
document while its upload is running is refused with an explanatory message.
Before-unload protection includes uploads hidden behind a clean selected note.
Upload failure is distinct from text-save failure, so ordinary text continues
saving and selecting the attachment again can retry it.

Navigation locks only the destination pane until its new document is ready. This
prevents immediate typing after New document from changing the previous note.
Transient loading/remount events do not replace saved caret and scroll positions.
The desktop journeys wait for the destination title and editable state before
sending further keyboard input; they retain their actual-file and undo checks.

## Original Host lifetime and recovery

Harness may withdraw the module's private Host RPC before Client effects finish
disposing. A successful upload alone therefore cannot guarantee a subsequent
module-owned import or save will succeed. This change keeps the original stop
order, authorization, attachment transport and filesystem guards.

After the original upload provider acknowledges durable bytes, the placeholder
block retains a `rovePendingAttachment` receipt in its extensible properties:
block identity, immutable FileAttachmentRef, media type and the previous URL.
The reference contains the content digest, display filename and byte length;
it contains no file bytes, temporary browser URL or credential. The record uses
the existing canonical document and Client recovery storage. If private RPC has
already stopped, the dirty document and receipt remain recoverable.

On reopening the document or re-enabling the module, its new authorized Host
imports the retained bytes, checks their digest/length through the existing
repository, and updates the matching block. Successful completion removes the
receipt. An outside file change still yields a conflicting draft rather than an
unconditional overwrite. A different block URL or a different pending receipt
cannot be replaced by an old completion. Invalid receipt data is retained and
reported; failed imports expose Retry attachment import.

Graceful disposal waits for operations already admitted and refuses new uploads.
This is not recovery of bytes that were never acknowledged by the original
upload provider, nor qualification of forced process termination or power loss.
Image-detail replacements remain previews until Apply image details is selected.

## Verification

Domain tests cover independent text saves, blocked close/reload/copy/move during
upload, pending uploads behind another selected note, teardown ordering, failed
upload retry, revoked Host RPC followed by recovery, nested receipt preservation,
malformed data and out-of-order uploads to the same image.

The Linux desktop journey delays an actual upload at the original Worker's send
entry, then lets the unmodified carrier transfer its real image bytes. It checks
the original note's actual local JSON and exact asset bytes after switching notes,
after opening the source editor, and after module disable/re-enable. It restarts
the app and checks all three images load. This uses a handler-level File drop;
it is not an OS file-manager drag/drop qualification.

The first desktop attempt could not intercept Electron's custom-protocol worker
request through Playwright routing. The second attempt exposed actual loss at
Host revocation. Neither failing record is treated as passing evidence. The
receipt-recovery change passes the revised journey without changing the original
Host lifecycle or dropping the attachment-persistence assertion.

Final run records are listed in the implementation program. Same-document
synchronized views, full PDF/audio/video and attachment management, import/export,
linked notes, Agent composition, synchronization/collaboration and remaining
quality requirements stay open. No cloud inference, frozen runtime preparation
or daily desktop-profile change is required by this increment.
