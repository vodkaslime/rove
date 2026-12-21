# Portable recipient recovery

Status: scoped Linux implementation verified. This closes a scoped A09 recovery
gap, not the full three-layer editor program.

The invitation intake offers a portable recovery package beside the original
exact raw-record download. A package contains one original Store record, its
original invitation identity and locally available attachment binaries. Native
and Markdown recovery retain merge bases, source/comment drafts, pending upload
receipts and exact original JSON. No grant, invitation secret, network authority
or replacement editor/runtime is introduced.

Import first previews the writing and attachment inventory. Restoring requires
the same original sharing origin and the existing exclusive invitation lock.
Different local writing or attachment bytes must never be overwritten. Identical
records may be imported again. Unknown/damaged records and future fields are
refused before an editor can normalize them; original raw downloads remain
available. An old raw export lacks identity and cannot be associated with an
invitation by guessing from its document path.

The existing bounded ZIP reader limits expanded recovery transfers to 64 MiB.
Checksums validate the original record and binary files. Files are not extracted
to disk, and archive traversal, duplicate paths, unknown data and missing bytes
are rejected. Import stores binary companions first in the existing private
asset store, then commits one exact localStorage record. Failed binary writes
cannot admit text; failed text writes leave existing writing intact and can be
retried with the already retained binary companions. Abandoned companions remain
subject to the separately pending private-file cleanup work.

The package includes files available in the exporting browser. It cannot recover
uncached files or bytes of an upload that never completed. The UI explains this
limit, the transfer size and private content before import/export. Imported drafts
open in the original private editor and do not publish automatically; reconnecting
still requires a real invitation, current role and original version review.

## Verification boundary

Final product build 148 records 743 matching base inputs and 1,185 matching
compiled outputs. The separate final inventory includes the browser fixture,
its type configuration and updated documentation. Product inputs and compiled
outputs did not change after this build.

- 36 affected domain cases pass in `recipient-recovery-package-domain-02.log`.
  They cover exact Markdown/raw JSON/binary round trips, native v1/v2 records,
  original bases, opaque properties, unapplied source/discussion drafts, changed
  recovery, unsupported companion records, malformed archives, checksums,
  original-origin binding, limits, cancellation and original offline admission.
- Thirteen existing browser workflows pass on build 148 in browser run 03.
  Both strengthened recovery-package workflows pass on that same build in run
  05. They use separate persistent Chrome profiles, export through the real UI,
  compare exact original raw recovery and image/private-file bytes, cancel review,
  simulate binary/text quota failure, retry, refuse another tab's ownership and
  protect newer writing. Actual browser shutdown and offline restart retain the
  imported draft and image. Reopening the real invitation keeps the owner file
  unchanged until review; accepting it publishes both new writing and the exact
  private file through the original service.
- Final recipient/package source and fixture types pass in
  `recipient-recovery-package-types-05.log`. All ten engineering checks pass in
  `continuous-presentation-gates-98.json`, including complete EN/ZH resources.
- Eight final screenshots from browser run 05 were inspected: EN/dark review,
  restored image/file editing and reviewed publication, plus ZH/light narrow
  conflict review for both formats. Inspection of earlier screenshots exposed
  errors below the viewport; the final UI places them beside restore controls
  and brings them into view with keyboard focus.
- Original desktop code paths were not changed in this increment. Prior desktop
  evidence remains preserved; this checkpoint does not claim a new desktop run.

Failed runs remain retained. Domain run 01 used invalid non-UUID native fixture
identities. Initial type checking preceded rebuilding the generated locale types;
run 02 also caught an incorrect fixture teardown method. Browser run 01 completed
its workflow but failed teardown on that method. Browser run 03 passed all thirteen
original flows, while the new fixtures incorrectly expected an absolute Markdown
reference and assumed same-page fragment navigation reopened the invitation.
Browser run 04 passed Markdown and exposed a native fixture assumption that
reviewed recovery was editable before accepting review. Those fixture assumptions
were corrected; final run 05 completes normally with both workflows passing.

## Remaining work

An old raw JSON record lacks invitation identity and binaries and cannot be
imported automatically. Packages require the same origin and include only
locally available files, up to 64 MiB. A valid record containing only unapplied
source/discussion data is retained, but does not gain a new standalone document
preview/editor; reopening its invitation uses the original recovery owners.
Private-file cleanup, arbitrary source-folder publication placement, wider
interrupted/concurrent media, verified identities, physical-device deployment,
other platforms, accessibility and sustained-use acceptance remain open. The
complete forty-requirement editor goal remains active and unfinished.
