# Publish scoped reading links

Status: scoped Linux implementation and qualification complete. Advances A08, while all
forty requirements and complete three-layer acceptance remain open. It does not
replace A09's authenticated editing roles with a read-only sharing requirement.

Users can publish the existing reviewed reading website directly from Rove,
update the snapshot behind its link, set an expiry and revoke it. Only the
included reading pages and their rendered attachments are available. Original
source, private discussions/drafts, other workspace files, module operations and
Agent capabilities are never reachable through this listener. A link grants
reading access to its snapshot; it does not identify a person or permit editing.

Reuse the original linked-bundle capture/checks, website encoder, upload service,
immutable attachments, guarded filesystem/policy, Settings and Cordis lifetime.
Serve through the original Harness WebServer in a Cordis-isolated service scope;
do not create another runtime, API gateway, filesystem or HTTP implementation.
Only that scope's reading route is registered. The workspace connection token is
never included in a publication URL and guest requests cannot invoke host APIs.

Publishing is explicit. The listener defaults to this computer, with an explicit
local-network choice and a retained port. It runs only while its enabled module
and Host run. Local-network HTTP is not an Internet hosting service or TLS
termination; an external HTTPS host remains deployment work. Published copies
are immutable by revision and bounded by the original 64 MiB archive limits.
Updating commits the new snapshot before its current pointer changes. Revocation
and expiry deny subsequent page and asset requests, including ranges; already
read or downloaded copies cannot be recalled. No original document is saved by
publication. Failure, cancellation, Disable and restart retain clear ownership.

The existing export review remains the content review. Publication management
must be discoverable from the editor, with current status, included counts,
copy/open links, update, expiry and revoke actions. Maintain EN/ZH, keyboard
focus, narrow layout and document writing state. Avoid another permanent toolbar.

Qualification must include real independent-browser navigation/search/media,
actual HTTP response bodies and denied methods/paths/APIs, update/revoke/expiry,
source/draft exclusion, immutable resource hashes, original upload/Host behavior,
shutdown/restart and stale-write refusal. Test private workspaces/profiles only,
without model inference, external messages or daily configuration changes.

## Implemented behavior

The existing reading-website review now has an expandable **Publish reading link**
section. The document actions menu opens **Reading links** for existing copies,
review/update, copying/opening, revocation and removal of revoked snapshots.
There is no permanent sharing toolbar. Expiry choices are one hour, one day,
seven days, thirty days and no expiry. Updating keeps the same capability link.
The current root uses its captured edit, including unsaved Markdown; linked notes
use saved versions. Original capture verification runs again after the original
upload and immediately before the Host publication request.

The module registers a separate Settings namespace. Serving is off by default;
the user explicitly starts it on loopback or all interfaces. A selected free port
is saved through the original writable Settings provider. Restart and module
Disable/Enable retain the link, snapshot and port; stopping the service removes
network access without deleting the copy. A port collision remains a visible
failure, never a silent port change. Local-network mode lists the machine's IPv4
addresses as well as its loopback address.

The Host uses the original attachment upload/verification, DocumentFiles
containment/policy/symlink checks, repository write queue and guarded filesystem
writes. Each editor namespace has its own publication directory and Cordis
WebServer service scope. The WebServer is obtained through an injected child
fiber, not an undeclared service read from the editor's parent. Only the reading
route is registered there. Original Connection/Gateway routes stay outside this
scope; no workspace credential appears in the URL. Module disposal fences and
drains in-flight domain work as well as closing the original listener.

Snapshots are verified ZIPs, not extracted directories. Admission checks the
original bounded archive, canonical scripts/styles/search data, static page
vocabulary and resource references. Scripts, event handlers, executable links,
frames/forms, redirects, unrelated paths and unavailable resources are refused.
HTTP serving permits GET/HEAD and bounded single ranges, sets no-store,
no-referrer, nosniff and CSP headers, and uses the original attachment MIME map.
Attachments opened directly receive a sandbox policy. No HTTP request resolves
an arbitrary workspace filename.

The stable link redirects to the current content-hashed revision. Every resource
request rechecks metadata, expiry and revocation; the decoded archive cache is
bounded to one current snapshot per owner and is fenced by filesystem versions
and content hashes. Updates stage and verify before the guarded metadata switch.
Old hash-verified snapshots are cleaned after commit; changed files are retained.
An old revision's resources are unavailable after update, so readers must reopen
the stable link rather than mix attachments from different revisions.

Admission limits are 64 MiB per archive, 256 pages, 32 publication records and
512 MiB of referenced snapshots plus the incoming staged copy. Revoked copies
can be explicitly removed. These are publication-store limits, not a claim of
complete original attachment-provider garbage collection. Unexpected, changed
or interrupted local files are retained for manual folder review. A hard kill
before a new metadata record is committed can leave such an uncommitted folder;
a complete in-app recovery workflow and physical-storage accounting for those
exceptional copies remain open.

## Qualification and observed corrections

- Initial archive and Host tests exposed an incorrect fixture upload field and
  an overly narrow symlink-error assertion. Both fixtures were corrected without
  weakening admission: the original containment policy already rejected the link.
- Desktop run 01 caught an undeclared WebServer read in a real plugin scope.
  The listener now obtains it through original Cordis injection; a plugin-scope
  regression also covers that boundary.
- Run 02 caught ambiguous select labels. Explicit translated accessible labels
  now identify the expiry, link and reach controls.
- Run 03 passed the full initial desktop journey on build 03. Run 04 stopped at
  a test-helper import error before either desktop workflow executed. The import
  was corrected and the strengthened test passed in run 05 on build 06.
- Screenshot inspection of run 05 caught a fixed footer covering the focused
  Copy link button at the actual 620px window width. Scoped scroll padding fixes
  it; the final workflow asserts that the focused control is above the footer.

Final build **07**, desktop run **06**:

1. The new Linux desktop journey publishes actual native/Markdown review output
   through the shipped module Host and original upload. Independent Chrome reads
   linked pages, search, exact image/audio bytes, formulas and diagrams. Private
   properties/discussions/frontmatter and unrelated workspace data stay absent.
   Actual HTTP requests deny workspace/API paths and writes; range bytes match.
2. Real native typing autosaves independently while the existing publication stays
   unchanged. Changed export dependencies refuse update. A reviewed update keeps
   the link and replaces its snapshot. Actual application restart and module
   Disable/Enable retain the port/link; revoked pages, assets, HEAD and ranges
   are denied. The original Markdown file stays exact when an unsaved edit is
   published. Chinese/light 620px controls remain reachable by keyboard and
   unobscured by the footer. No model requests occur.
3. The original reading-website desktop regression passes on the same final build,
   including native/Markdown downloads, an independent Chrome consumer after Rove
   and original sources are unavailable, file URLs, prefixed HTTP URLs, passage
   targets, local search, media and compact Chinese navigation.

All **20** affected final-source logic/Host cases pass, including cancellation,
stale versions, failed metadata commits, preserved current revisions, verified
retry cleanup, cache corruption, expiry, namespace separation, port failure and
in-flight disposal. Those tests ran in logic run 05; their Host/shared/domain
inputs are unchanged in the final build. Host and renderer/test types, original
Harness/shell/API/Slot checks and **3,080** EN/ZH entries pass. Both final desktop
workflows and the private desktop launcher exit successfully. Earlier failures
and screenshots remain retained rather than being overwritten.

Evidence: `.artifacts/reading-publication-validation.json`, final input/compiled
manifests `reading-publication-*-07.json`, logic run 05, gates 03 and desktop run
06. The final checkpoint checks 362 unchanged inputs and 904 matching compiled
outputs, and records inspected screenshots and the exact original launcher.

This qualifies a scoped Linux reading-publication increment. It does not provide
Internet deployment, HTTPS termination, authenticated personal invitations or
editing roles, cross-platform/real-network load acceptance, or complete storage
recovery/retention. Already downloaded copies cannot be recalled. All forty
requirements and complete three-layer acceptance remain active and incomplete.
