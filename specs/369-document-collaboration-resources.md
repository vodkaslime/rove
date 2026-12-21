# Authorized collaboration resources

Status: scoped Host/carrier implementation verified; recipient delivery remains
open. Continues spec 368 and A09 without changing the three-layer program or its
forty requirements.

## Required behavior

Invited readers and writers can load the document's authorized local images,
audio, video, PDF and other attached files. An invited writer can submit actual
file bytes through the original AttachmentStore and import them through the
original local asset publisher. The existing collaboration protocol still owns
inserting the resulting reference and saving/undoing document changes.

Authored paths are not authorization. Owner-only preview enumerates references
from an exact document version and captures original filesystem versions/sizes.
Creating an invitation or replacing its attachment permissions accepts only
reviewed entries that still match that document and those files. Old invitations
without resource permissions retain document-only access. Resource permissions
live in the existing bounded Credentials grant record; no new content store or
permission database is introduced.

Each resource has an opaque ID bound to its path and exact filesystem version.
Guest downloads use IDs, retain original bounded-range reading and check current
invitation/document/resource authority before and after reading. Symlinks,
replacement files, another invitation's resource and arbitrary paths fail closed.
Moves and changed files require owner review. Removing a reference does not erase
an already granted resource (undo can still need it); replacing the reviewed
resource list or revoking an invitation withdraws access.

Only actual verified uploads can extend resource authority from a guest. Such an
upload is available to active invitations for the same path/native identity, so
other collaborators can render the subsequently inserted media. It grants no
access to unrelated files with a guest-authored path or claimed attachment ID.
Intake is bounded and cancellable, uses original streamed AttachmentStore storage,
and does not occupy the document write queue while waiting for network bytes.
Role, identity and lifecycle are checked again before original asset publication
and before returning a receipt. Uploaded but not yet referenced files remain
subject to original attachment inventory/cleanup, not a new automatic deletion
mechanism.

## Delivery and qualification

Implement owner preview/replacement and durable permissions, guarded guest
resources and upload lifetime, then restricted HTTP routes. Verify real files,
reference forgery, role/revocation/replacement/symlink boundaries, stopped intake,
permission persistence and original collaboration/saving regressions.

This does not substitute for the remaining owner/recipient interfaces, shared
editor/resource adapters, private draft recovery, personal identities or actual
independent recipient media playback/editing acceptance. Keep the guest listener
unmounted until a working recipient path exists.

## Qualification checkpoint

Build 118 captures 709 matching inputs and 942 outputs. All 36 final domain and
real HTTP cases pass, including 17 new resource cases; all 32 original Host
regressions and ten engineering gates pass. Desktop run 154 passes four existing
trusted-workspace workflows: native local media, native live editing, Markdown
live editing and Markdown attachment management. These are not recipient-browser
acceptance. Real CredentialProvider restart preserves and withdraws permissions;
actual streamed bytes, parallel reads, changed files, symlinks, forged references,
role/revocation changes during intake and stopped HTTP uploads are covered.

The media fixture asserts actual playback, advancing time and decoded video
pixels, including after restart. Its final screenshots follow additional pane,
locale and theme transitions without waiting again for media readiness; loading
indicators in those captures do not establish settled playback after those later
transitions. That visual qualification remains open. Other captured images show
existing document/attachment and collaboration controls. No product failure was
established by those transient captures.

`.artifacts/collaboration-resources-progress.json` records source/output hashes,
final test logs, six inspected screenshots, preserved collaboration results and
zero remaining owned processes. All 34 preceding receipts and the immediately
preceding receipt's evidence remain unchanged. No observed failing run occurred
in this increment; domain runs 01–03 retain their earlier scope and timing, with
run 04 used for frozen-build qualification. The receipt records limits rather
than accepting A09 or any program layer.
