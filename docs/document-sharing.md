# Share a document

Open a native or Markdown note, then choose **Share document** from its document
actions. Create a named invitation, choose read or write access, and review which
attachments it includes. Copy the new link before closing the dialog; Rove does
not retain the invitation secret for later retrieval. Keep Rove and the text
editor module running while others use the invitation.

Markdown files opened through **Browse files** can be shared from the workspace
root or another portable workspace folder, even when that folder is not in the
document library. Changing library discovery does not revoke those invitations;
use **Revoke invitation** to remove access. New recipient attachments use the
document's containing folder under `assets/<content hash>/<filename>`. A root-level
Markdown file uses `Notes/assets` for compatibility with existing private files.
Online uploads and reviewed offline publication use the same paths.

**This computer** uses a loopback address by default. Browsers on the same device
can edit through ordinary localhost HTTP. Sharing starts only when you explicitly
start it or create an invitation. The chosen port is retained across app launches.

## Share on your network

In the sharing dialog, expand the connection settings and select **Local network**.
This requires HTTPS because the browser editor needs secure-context APIs.

1. Obtain a PEM certificate chain and its unencrypted PEM private key for a
   hostname or IPv4 address that recipient devices can reach. Those devices must
   trust its issuer. Use your existing certificate provider or a local CA already
   configured on the recipient devices.
2. Enter **Certificate hostname**, without `https://`, a port or a path. This must
   match a subject alternative name in the certificate and resolve to the device
   running Rove. This listener binds IPv4; a hostname must resolve to its IPv4
   address. DNS configuration belongs to your network; Rove does not create
   a hostname or make the device reachable through a firewall.
3. Enter absolute **Certificate file** and **Private key file** paths on the device
   running Rove. Rove retains these paths in its existing settings; it does not
   copy the private key into settings, invitations or documents.
4. Leave the port at `0` to select and retain a free port, or choose an available
   port. Start sharing, then create and copy the invitation's HTTPS link.

Rove checks the certificate's current validity and hostname before starting.
Missing, invalid or mismatched certificate/key files leave sharing stopped with
a retryable error. There is no automatic HTTP fallback. A browser may still reject
an issuer it does not trust; configure trust on that device using your certificate
provider's instructions. The app does not install a CA or bypass browser checks.

After certificate renewal, stop and start sharing to load the new files. Keep
the same hostname and port to retain working links and the browser origin used
for local recovery. Changing origin does not migrate browser-local copies.

## Stop, revoke and recover

**Stop document sharing** closes the listener and live guest sessions. It remains
available if certificate files disappear or the unsaved connection form is
invalid. App or module shutdown also closes the listener, including clients that
have not completed a TLS handshake. App/module restart follows the saved settings.

Revoke individual invitations in **Existing invitations**. Names identify grants;
they are not verified personal accounts. Downloaded copies remain with recipients.

A recipient can use **Close document** to safely return to invitation intake.
The same invitation cannot open two independent editors in one browser profile
and overwrite its local draft. Failed recovery storage keeps the current editor
open with downloads available.

After online preparation, the same secure origin and browser profile can reopen
the page offline to preview and download original local recovery copies. A private retained draft
must still be reviewed before reconnecting it to the owner's current document.

## Keep a reading copy offline

While a shared document is open, expand **Offline reading** in its toolbar and
choose **Save reading copy offline**. Rove saves the displayed native document or
exact Markdown source and the invitation's currently shared attachments. Wait for
the saved confirmation before closing the page. **Update offline copy** replaces
the previous snapshot only after every file is ready and local storage commits.
Cancellation, an unavailable attachment or full browser storage leaves the last
complete copy intact; retry from the same menu.

After closing the document, choose **Read offline copy** under **Offline reading
copies**. The dated copy can display images, PDF pages and supported audio/video
after a browser restart with the owner offline or the invitation revoked. Download
the original document and individual files from this view to keep independent
copies. The browser's supported media formats still apply.

Only shared files are included, up to 256 files / 256 MiB combined. External media,
unshared attachments and linked documents are not fetched by this reading view.
It is a snapshot, not live editing or an automatically updated private draft.
Original writing recovery remains separate under **Copies on this device**.
Removing an offline reading copy deletes only that snapshot and its files after
confirmation, without deleting recovery records or changing the owner's document.

Keep the same address and browser profile. Clearing or eviction of browser data
removes these copies; downloading files provides independent retention. Recovery packages can retain the original writing and available files independently;
unused private files can be reviewed in local attachment storage.


## Continue writing privately offline

Choose **Edit private copy** while reading a saved copy, or expand a document
under **Copies on this device** and choose **Continue private writing**. This
works after restarting a prepared browser with the owner offline. The original
native and Markdown editors support formatting, undo and media insertion. Text
is saved automatically in the original browser recovery store. New attachments
commit to local binary storage before they appear in the document. The status
explicitly identifies this as a private draft on this device.

Newer retained writing takes precedence over an older reading snapshot. Legacy
native recovery remains supported; unsupported or damaged recovery is kept for
original-record download instead of being overwritten. Removing a reading
snapshot preserves original files retained for private writing as well as newly
added private files. Browser storage failure is visible; undurable writing or
unfinished attachment imports prevent a misleading successful close. Retry
saving with Ctrl+S (Cmd+S on macOS), or reselect a failed attachment.

To publish, close the private editor and reopen the same invitation. Choose
**Review retained draft**, compare the current owner version and accept the
reviewed result. Only then are referenced new private files uploaded and changes
sent through the existing collaboration service. Separate owner changes can be
merged; old copies without a known common version require a complete-version
choice. Read-only or revoked access cannot publish. Private writing stays
available, without creating new owner access or storing an invitation secret.

This is browser-local retention, not a backup or a personal account. Keep the
same origin/profile and download independent copies. Export a recovery package before clearing browser data, which removes both
writing and local media. Review unused private files in local attachment storage. These browser flows have scoped Linux verification,
not complete physical-device, platform or interrupted-media qualification.


## Remove old local writing

Close the document in every tab. Under **Copies on this device**, expand its entry
and choose **Remove local recovery**. Review the documents and confirm removal.
The action removes that entire recovery record, including its retained version
bases and unapplied source/discussion drafts. Other records, offline reading
copies, attachments and the owner's document are kept. Earlier native recovery
is labelled separately so it can be reviewed independently of current writing.

Download a recovery package first if you may need the writing again. The original
JSON download also preserves damaged or unsupported records, although it cannot
be automatically restored without identity. If another tab is editing, close its
document first. If the record changed after review, cancel, inspect its current
contents and start a new removal review. A failed storage operation can be retried.
Use local attachment storage separately to review files no longer used by any
remaining writing or reading copy.

## Move or restore a private draft

Close the editor, expand its entry under **Copies on this device**, and choose
**Download recovery package**. The ZIP contains that exact recovery record and
all attachment files available locally for its invitation, including private
files. It preserves original version information, unapplied source/discussion
drafts and pending upload receipts. It contains no invitation secret. Treat it
as a copy of your private writing.

Open the same sharing address in the destination browser. Choose **Import
recovery package**, select the ZIP, review the content and attachment inventory,
and choose **Restore private writing**. Expand the restored local entry and
choose **Continue private writing**. The page needs online preparation before it
can reopen offline in a new browser; a prepared browser can import while offline.

Import cannot replace a different local draft or attachment. Keep both packages
and use another browser profile at the same address if you need to inspect a
conflicting copy independently. Close an editor in another same-profile tab
before restoring its invitation. If browser storage is full, free space and retry;
text is admitted only after the binary companions have been retained.

Packages support 64 MiB including files. Uncached references and uploads whose
bytes never reached local storage remain unavailable. The original sharing
origin is required; changing protocol, hostname or port does not transfer owner
identity. **Download recovery record** still exports the exact original JSON,
including unsupported records, but that older format has no invitation identity
or binary files and cannot be imported automatically. Importing a recovery package
does not publish anything; reopening a valid invitation and accepting the
original version review is still required.


## Review local attachment storage

Close the document, then expand **Local attachment storage** under **Copies on
this device**. Choose **Review local files** for a document. Files used by retained
writing, original version bases, source/discussion drafts or an offline reading
copy are marked as kept. A reading copy can retain an attachment even after you
remove it from current writing. Remove that separate reading copy first if you
no longer need it, then refresh the file review.

Select unused files and choose **Remove selected files**. Review the count and
confirm **Remove** to permanently delete those local binaries. Text recovery,
reading snapshots and the owner's files remain untouched. Unfinished uploads,
unreadable recovery or another open editor prevent deletion. If writing or files
change after the review, refresh it before choosing again. A storage failure
rolls back the entire selected batch so you can retry.

This inventory also shows files left by a recovery import whose text could not
be saved. They can be removed when no retained writing or snapshot uses them.
Cleanup is explicit; there is no automatic deletion policy. Files referenced by
older recovery records remain protected. Browser storage can still be cleared
or evicted independently, so retain recovery packages for an independent copy.
