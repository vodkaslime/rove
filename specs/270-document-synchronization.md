# Local-first document synchronization

Follow-up: [Continue synchronization during conflicts](320-continuous-document-sync.md)
lets independent saved writing, additions and deletions exchange while connected
notes, changing resources and linked keep-both choices wait. It retains the
original synchronization owners and records its own source/build qualification;
the historical checkpoints below remain unchanged.

Status: implementation in progress, with scoped Linux desktop evidence. A07 and
the complete three-layer program remain open.

## Outcome

Connect the editor's configured document library folders to a user-selected WebDAV
collection. Each device keeps ordinary local native documents, Markdown and their
referenced attachments. Writing and automatic local saving work without a network.
Reconnect exchanges changes without timestamps deciding which user's work survives.
The editor owns connection settings, status and conflict review; the original
Settings service also exposes configuration to other modules.

Synchronization is opt-in and independent of application startup. Pause and module
withdrawal cancel outstanding work. Credentials use the original secret-marked
Settings fields and never appear in status, logs, manifests or document exports.
The configured folders and their relative names must match across devices so
native asset references and ordinary Markdown paths keep their meaning. Files
outside those folders are not silently uploaded; a referenced resource outside
the selection produces an actionable error before publication.

## Ownership and protocol

The original filesystem, document repository, histories, Trash, attachment store,
Settings and module lifecycle retain ownership. This is a document synchronization
service, not a second agent runtime, editor or general workspace backup system.

A dedicated `rove-notes-sync-v1` collection contains content-addressed immutable
objects and a bounded, versioned manifest. Renewable exclusive locks on the
manifest, strong ETags and conditional publication protect concurrent writers. Object
bytes are verified before use. Credentials never follow redirects. HTTPS is used
except for explicit loopback development endpoints.

Each local connection retains its last acknowledged per-file baseline. Compare
local content, baseline and remote content: unchanged sides can receive changes;
independent additions merge; simultaneous edits and delete/edit races become
visible conflicts. An explicit resolution is conditional on the exact versions
the user reviewed. Existing local revisions are retained before replacement;
document removal uses recoverable original Trash. Assets needed by local history
are not deleted just because another device stopped referencing them.

Network work must not hold the local document write queue. Local publication uses
the original serialization and version guards. A later local edit remains pending
for the next exchange. A lost response or process interruption must converge on
retry without accepting unrelated new work as already synchronized.

**Keep both versions** retains the local file and publishes a separate remote
copy with an available sibling name. Native copies receive new document IDs;
the existing authored-link and resource relocation rules connect copied native,
Markdown and binary versions. Existing unrelated names are never overwritten.
Copies enter the local checkpoint only after local publication, so a lost remote
acknowledgement cannot turn a still-missing local copy into a requested deletion.
Delete/edit conflicts retain the explicit existing-version versus deletion choices.

The footer opens status and conflict review first. Connection settings are
collapsed after configuration. **Preserved attachments** exposes captured
originals, exact downloads and **Restore a copy** through the existing resource
leases, immutable attachment store and guarded filesystem. Restoring creates a
separate file and preserves the current attachment. Reads and restores require
the displayed original's version. Pausing or stopping drains admitted preview
and recovery work before its owner is released.

Interrupted asset publication validates staged bytes before resuming. If the
captured original has newer contents, recovery republishes those actual bytes
without replacing an occupied path; the next exchange exposes the divergence.
Conflict review now uses rich native/Markdown content and version-bound media.
The legacy text-preview API still discloses omitted content and truncation; new
callers should use comparison receipts and dispose them after review.

## Acceptance

- Two independent local stores connected through actual HTTP/WebDAV exchange
  native documents, exact Markdown bytes and local images/files in both directions.
- Offline writing, divergent edits, deletion/edit conflicts, stale resolutions,
  simultaneous publishers, failed authentication, interrupted publication and
  reconnect preserve all versions and produce understandable status.
- Existing open views observe remote changes through their original conflict
  handling. Manual-save drafts, undo, disabled modules and app restart retain
  their existing behavior.
- Verify with an independent WebDAV server as well as deterministic concurrency
  tests. Exercise the actual desktop connection and conflict UI, including EN/dark
  and ZH/light/narrow presentation, original gates and private process cleanup.

Synchronization does not establish collaborative simultaneous editing, comments,
publication, complete retention or overall editor parity. Those approved program
requirements remain open throughout this increment.

## Foundation evidence and defects

Evidence is under `.artifacts/`. Build 04 was the foundation desktop carrier; its
215 scoped product-input hashes are in `library-sync-build-04-inputs.json`.
It differs from build 03 only in the source editor's drawer rendering condition.
All test desktops used private profiles and workspaces. No model inference or
daily-profile changes were involved.

- `library-sync-webdav-05.log`: six passing integration cases against WsgiDAV
  4.3.3/cheroot 10.0.1, using independent original local stores. These cover exact
  native/Markdown/media exchange, retained document history, offline divergence,
  stale choices, deletion through Trash, simultaneous publishers, authentication,
  local changes during a remote download and retained replaced binary originals.
  This run precedes the subsequent Settings-patch helper; the helper is exercised
  by the original Host configuration test below.
- `library-sync-host-test-04.log`: the original dynamic Host passes bounded file
  reads/writes plus paused synchronization configuration, secret redaction,
  origin-change credential clearing and stale Settings-revision refusal.
- Renderer types pass in `library-sync-renderer-types-05.log`, Host types in
  `library-sync-host-types-04.log`, and scenario types in
  `library-sync-scenario-types-06.log`. Earlier scenario types failed because the
  new test files omitted the original sandbox-policy type augmentation; the
  type-only imports were added without changing product policy.
- `library-sync-authoring-04.log`: four original authoring/Skill-result tests
  pass, including the unchanged pruning budget. Original i18n, Harness, shell,
  API and Slot freshness checks and all three Slot tests also pass in this turn's
  recorded tool output.
- `library-sync-desktop-01.log`: the first fixture incorrectly assumed a source
  editor was active when the library initially opened a native note. It now opens
  the Markdown note through the actual library row.
- `library-sync-desktop-02.log`: the real source-editor synchronization drawer
  was obscured by an unintended attachment-import drawer. The old negative
  condition admitted the newly added panel value. Build 04 renders the shared
  drawer only for its three explicit owners. The synchronization journey now
  asserts that only the intended drawer exists.
- `library-sync-desktop-03.log`: all three build-04 Linux desktop cases pass:
  synchronization, native source/recovery, and editor appearance. The sync journey
  configures the real Host through the UI, exchanges native/Markdown/media with
  an independent store, receives a change into the open editor, writes offline,
  compares and resolves divergent versions, restarts, and retains redacted
  credentials and Chinese/light/narrow controls. It records zero page/console
  errors and no model requests. The server is actually stopped and restarted.
- The three final sync screenshots in `library-sync-desktop-TygyQ1/` were visually
  inspected. They establish the recorded presentation only. In particular, the
  conflict comparison remains below a long connection form and needs scrolling;
  passing interaction assertions do not establish a polished conflict experience.
- `library-sync-process-audit.json`: all three private desktop launchers are
  terminal and no owned desktop/server processes remain at the recorded audit.

Retain earlier transport failures: `library-sync-webdav-02.log` exposed the
concurrent publisher failure, and `library-sync-webdav-race-04.log` exposed actual
MKCOL contention and the server's bare lock-token URI. The final implementation
retries the idempotent collection creation, normalizes standard lock tokens,
waits on lock contention and rechecks the manifest while holding the lease.

## Conflict copies and recoverable originals

Build 05 adds linked keep-both copies, version-bound original downloads/restoration,
drained auxiliary work and captured-asset interruption recovery. Build 06 changes
only the synchronization panel CSS to stop grid rows stretching into unused
space and to use the application text color for download links. The two scoped
product-input manifests contain 216 paths each. The complete increment and A07
remain in progress.

- `library-sync-webdav-09.log`: all 13 cases pass: three planner cases and ten
  actual WsgiDAV integration cases. The added cases exercise linked native,
  Markdown and binary copies with independent identities and preserved source
  formatting; occupied copy names; exact original downloads and separate restores;
  refusal of changed originals; loss of a real successful manifest response;
  preview cancellation/draining while ordinary repository creation remains usable;
  and actual Host termination between asset capture and publication. Both crash
  variants recover: unchanged captured originals retain incoming bytes, while
  later writes to the captured original reappear as a local conflict. The two
  killed Host PIDs and termination signals are recorded in the log.
- `library-sync-editor-tests-06.log`: all 461 editor cases pass on the final
  product source, with four test workers. The previous full run passed 460/461;
  its folder-move crash fixture used a fixed ten-second readiness poll and failed
  under concurrent load. The unchanged behavior passed an isolated rerun in
  `library-sync-folder-crash-06.log`. That fixture now notifies the parent through
  IPC after writing its capture checkpoint, retains an explicit test timeout,
  and still proves actual SIGKILL and recovery. It does not skip the crash.
- `library-sync-host-authoring-05.log`: all five original Host/configuration and
  authoring cases pass. Final renderer/Host types pass in types-08; final scenario
  types pass in `library-sync-scenario-types-10.log`, including the actual crash
  fixtures and original Host test. `library-sync-gates-06.log` records all original
  i18n/Harness/shell/API/Slot checks and the three Slot cases passing.
- `library-sync-desktop-04.log`: the complete build-05 desktop workflow passes
  actual original download/restoration, retained current attachment bytes,
  visible conflict comparison and keep-both actions, local/remote copy files,
  library navigation, module disable/re-enable, app restart and Chinese/light
  narrow settings. It records zero page/console errors and no model requests.
  Screenshot review then exposed stretched grid rows and a default browser link
  color; build 06 corrects them and adds an explicit compact-height assertion.
- `library-sync-desktop-05.log`: all 17 affected Linux desktop cases pass on
  build 06, covering synchronization, native source, appearance, attachments,
  external changes and recovery. The sync journey passes the compact-height
  assertion, exact original download/restore, keep-both navigation and module/app
  restart. Its four screenshots in `library-sync-desktop-PORjkp` were inspected,
  including Chinese/light/narrow settings; its recorded page/console errors are
  empty. The screenshot inspection also retains broader product gaps: dense
  library/filter controls, clipped narrow tabs and reduced writing space when a
  drawer opens. Functional acceptance does not establish overall usability.
- `library-sync-verification-06.json` records all 216 product inputs still matching
  build 06, final scenario and evidence hashes, and the inspected screenshots.
  `library-sync-process-audit-06.json` records all five private desktop launchers
  terminal and zero live owned desktop/WebDAV processes. Earlier failed runs and
  verification records remain preserved.

Retained new failures:

- `library-sync-webdav-06.log` and `library-sync-run06-stop.json`: the initial
  new keep-both test did not terminate its resolution loop on an error state.
  The identified live runner/server were deliberately stopped. The test now
  bounds choices and fails on any error instead of retrying it indefinitely.
- `library-sync-originals-07.log`: the original attachment provider correctly
  wrapped a stream read error, but that hid the useful stale-original message.
  Restoration now preserves the source-read error while retaining the original
  provider's storage failures.
- `library-sync-webdav-08.log`: transformed conflict copies were requested from
  WebDAV before their upload. They now use the verified bytes already prepared
  in the original attachment store. The lifecycle assertion also needed to
  observe a canceled response body settling even when cancellation rejects.
  Both corrections pass run 09, including the complete native/media graph.
- `library-sync-scenario-types-09.log`: adding IPC made the test subprocess pipe
  types nullable. Explicit assertions reflect its configured pipe descriptors;
  scenario types 10 pass without weakening the compiler configuration.

## Remaining acceptance work

The manifest-lease increment below has scoped independent-server and desktop
evidence. It does not close the remaining synchronization or three-layer requirements.

- Complete rich native/media conflict comparison; current text previews disclose
  omitted formatting, properties and attachment differences. Resolve larger
  batches without making unrelated changes wait for every conflict.
- Expand interruption coverage across staging, partial note/copy publication and
  checkpoint acknowledgement. Captured-asset Host termination and a lost remote
  manifest response now have scoped evidence; they do not cover every boundary.
- Qualify folder/endpoint changes during transfer and cross-process local
  checkpoints. Preview cancellation/disposal now drains admitted operations.
- Qualify renewable manifest leases across supported providers and interruption
  boundaries. The original fixed marker-file lease is replaced below; broader
  transport/provider qualification remains open.
- Test damaged manifests, missing remote objects and path/symlink refusals
  through the actual transport and original filesystem policy.
- Qualify and improve larger-library scan and transfer costs. Current snapshots
  reread local files; keep-both catalog preparation can download unchanged remote
  documents. These costs must not be hidden by the small-fixture evidence.
- Complete history/original retention and remote cleanup. Unreferenced resources
  remain available to existing history and recovery; no remote garbage collection
  or remote-history browser is implemented.

Synchronization still does not provide comments, simultaneous collaboration,
publication, access management or mobile delivery.

## Renewable manifest leases

The publisher now locks `index.json` itself with standard exclusive WebDAV LOCK,
renews that lock while metadata requests are outstanding, and sends both its
current lock token and the observed ETag with the final PUT. This replaces the
separate `commit-lock` marker, which did not let the server enforce that token on
the actual manifest write. Existing marker files are inert and are not deleted.

The server's DAV lock-discovery response supplies the granted lifetime. The Host
uses monotonic time from the beginning of each request, validates an exclusive
write lock on the requested depth with the matching token, and rejects absent,
expired, unbounded or excessive lifetimes. Finite grants up to the requested
300 seconds are supported. Bounded namespace-aware XML parsing uses the existing
workspace dependency version of `@xmldom/xmldom`; malformed/entity-bearing replies
cannot authorize publication. A reply that arrives after its conservative
deadline cannot start or revive a lease.

Renewal, the current commit requests and their deadline share the original sync
operation's cancellation. Failure or expiry stops further writes; pause/disposal
drains renewal before releasing the token. Release has an independent five-second
bound. A late request carrying a released/expired token remains subject to the
server's write precondition even if its complete body arrived before cancellation.
An actually killed owner leaves a finite remote lease rather than a permanent
lock. Ordinary local writing never waits for this remote lock.

An initial LOCK may create an empty manifest resource. New libraries can recover
that unfinished resource with the same guarded publication. An established local
connection still refuses a missing/empty/replaced remote library through its
original library-ID check. No local checkpoint or file is acknowledged merely
because an empty remote resource exists.

Current evidence:

- `library-sync-lease-domain-01.log`: all twelve planner/lock-response cases pass,
  including nine missing/shared/mismatched/infinite/excessive/expired/malformed/
  entity-bearing/oversized responses. Known tokens are released without publishing.
- `library-sync-lease-webdav-01.log`: all eight selected independent-server cases
  pass. WsgiDAV grants short real leases, delays history or manifest processing,
  refuses or stalls renewal, and delays the initial lock reply. Tests verify
  exclusivity past the first grant, exact history, uninterrupted local creation,
  refused late PUTs, retained drafts, retry, empty-initial-manifest recovery and
  pause/disposal drainage. Test-owned files and request events remain available
  at the paths recorded in the log; no credentials appear in request events.
- `library-sync-lease-webdav-02.log`: all eighteen independent-server integration
  cases pass on final product source. This includes the earlier native/Markdown/
  media, conflict-copy, original-restoration and lost-acknowledgement workflows.
  Publishing Host PID 2173263 is actually killed; the finite lease expires,
  another device publishes, and the restarted owner reconciles both sets of files.
  Both captured-asset termination variants still pass with PIDs 2177295/2177535.
- `library-sync-lease-editor-tests-01.log`: all 470 editor cases pass with four
  workers. The original Host integration passes in host-integration-01. Final
  Host/renderer types pass in their types-01 logs, and scenario types pass in
  scenario-types-03, including the new lease cases and desktop fixture changes.
  `library-sync-lease-gates-01.log` records original locale/Harness/shell/API/Slot
  checks and all three Slot tests passing.
- `library-sync-desktop-06.log`: all three affected desktop journeys pass on
  build 07: synchronization, native source and editor appearance. The actual
  desktop now uses a five-second server grant and delayed history publication;
  its keep-both action records a successful renewal before returning Synced.
  Exact copies/downloads/restores, offline handling, module/app restart and
  Chinese/light/narrow presentation still pass, with zero page/console errors.
  Four screenshots in `library-sync-desktop-ft0GCG` were inspected. The previously
  recorded layout-density and narrow-tab limitations remain; no UI redesign is
  claimed from these protocol changes.
- `library-sync-verification-07.json` records all 216 scoped product inputs
  matching build 07, final scenario/evidence hashes, successful compiled-Host
  renewal, retained server-request events, inspected screenshots and the three
  actually terminated Host PIDs. `library-sync-process-audit-07.json` records all
  six private desktop launchers terminal and zero live owned processes. All
  previous failures and evidence remain retained. These runs use disposable
  settings/workspaces, with no model inference or daily-profile changes.

The new lease checks have no failed run. Qualification covers WsgiDAV 4.3.3 and
bounded lock-response fixtures; it does not establish interoperability with every
WebDAV provider, arbitrary network scheduling or every interruption boundary.

## Rich conflict comparison

The conflict action opens a responsive comparison dialog through the existing
read-only document renderer. Native documents retain titles, metadata, formatting,
blocks and saved embedded content; the original history decorations identify
native block/text differences. Markdown uses the maintained display parser and
local media resolver, while complete original source remains available separately.
Markdown display conversion is bounded to 1,000 blocks and reports that limit;
uncaptured linked notes remain references. This is not a Markdown structural merge
or simultaneous editing interface.

Each comparison has a bounded Host receipt containing the exact root identities,
complete source and per-side attachment identities. The original attachment store
owns verified immutable bytes. Local assets are captured; remote assets load on
demand by their captured hashes. Identical relative paths on different devices
never authorize a lookup through the current local workspace. Missing assets are
reported, uncaptured/external resource URLs are refused, and unrenderable content
retains access to its complete source. Original media/PDF components use the
receipt's resource owner; nested native embeds remain in captured review mode.

Range reads are capped at 512 KiB and admitted only for paths in the receipt.
Desktop providers supply their own private content-addressed path; the reader
verifies bytes through that provider, checks file identity around bounded reads,
refuses symlinks and closes each handle. Providers without a private file path use
the original verified stream. That fallback rechecks the complete object for each
range and is not qualified for large-media performance.

Choosing a version passes the receipt identity. The root and related attachment
identities must still match; an earlier decision retains its guards while other
conflicts are reviewed, even after its visible receipt closes. Refreshing compares
the current versions again. Closing, replacing, evicting, pausing or disposing a
receipt revokes Client media leases and aborts/drains admitted Host reads. The
original sync owner retains at most eight active receipts. The legacy text-preview
method remains compatible for existing callers.

The comparison supports side-by-side views on wider windows and explicit side
switching below 760 pixels. Resolution actions remain at the bottom, complete
source and attachment details are expandable, and dismissing returns focus to the
comparison opener. English/Chinese strings and theme come from original services.

Rich comparison verification is recorded separately from the earlier build-07
lease evidence; that earlier green result does not qualify these new changes.

### Rich comparison evidence and limits

- `library-sync-review-domain-01.log`: all 472 editor cases pass, including separate
  Client resource bytes, refusal of uncaptured URLs and cancellation of late media.
- `library-sync-review-webdav-01.log`: all 21 independent-server cases pass. The
  three new cases verify exact native metadata/formatting, complete BOM/CRLF
  Markdown, distinct same-path media, frozen ranges after both sources change,
  receipt/path/range refusal, retained multi-conflict decisions and actual remote
  read cancellation on release, pause and disposal. Earlier lock, publication and
  killed-Host cases remain included; three actual Hosts were terminated/recovered.
- `library-sync-review-integration-01.log`: original Host integration passes.
  Host types (`library-sync-review-host-types-02.log`), final renderer types
  (`library-sync-review-renderer-types-06.log`), final scenario types
  (`library-sync-review-scenarios-types-04.log`) and original gates
  (`library-sync-review-gates-03.log`) pass.
- `library-sync-desktop-09.log`: six shared build-10 desktop regressions pass:
  native history, media, references, inline PDF, Markdown embeds and cross-format
  reuse. Its new sync journey exposed a focus-return defect; it is not a fully
  passing run.
- `library-sync-desktop-10.log`: all three final build-11 journeys pass: sync,
  original native source and appearance. The sync journey verifies rich formatting
  and metadata, actual image colors, exact attachment downloads, stale refusal,
  fresh comparison, read-only content, complete source, Chinese/light/520-pixel
  layout, Escape return focus, retained copies/originals and module/app restart.
  The compiled Host renews a short granted lease once during publication. Page
  errors, console errors and model requests are absent.
- `library-sync-build-11-inputs.json` records 220 product hashes, including all
  four newly introduced review files. `library-sync-verification-11.json` binds
  them to scenarios/evidence and the final source boundary. Build 11 differs from
  build 10 only in the comparison component, its CSS and the sync panel: atomic
  prepared-version presentation, explicit opener focus and read-only selection
  styling. The earlier domain/server runs precede these presentation fixes.
- Four final screenshots under `library-sync-desktop-vngZJ1/` were inspected:
  Markdown conflict, narrow Chinese settings, native media comparison and its
  Chinese/light/narrow version. The latter retains legible metadata, actual media,
  side switching and reachable actions without the editing selection overlay.
  `library-sync-process-audit-11.json` records all ten private launchers terminal
  with zero live owned processes. Temporary profiles/workspaces alone were used.

Failures remain preserved in runs 07–09. Run 07 found that an empty synthetic
Markdown origin violated the original link contract; display conversion now uses
an ordinary valid origin and avoids duplicating the first heading as a title.
Run 08 reached correctly rendered images, but its test tried to fetch their Blob
URLs through the production CSP. The test now checks decoded pixels and original
UI downloads without weakening that policy. Run 09 found lost dismissal focus
after a disabled opener lost active-element ownership; the component now retains
its actual opener. A review also removed stale prepared content during refresh and
the upstream editable-file selection overlay from this read-only comparison.

These results do not qualify all WebDAV providers, arbitrary custom blocks,
large-media fallback performance, every codec/platform, Markdown structural merges
or all interruption timings. Broader writing quality, retention, publication,
collaboration and the complete three-layer program remain required work.
