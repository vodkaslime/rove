# Complete document folder relocation

Status: implementation in progress; not accepted or exposed as a finished workflow.

Extend the existing reviewed library move owner to a whole directory tree. The
operation includes nested and empty directories, native documents, Markdown,
managed assets, and ordinary non-document files. It retains the original
filesystem, policy, Settings, buffer, history and Cordis lifecycle owners.

Required before acceptance:

- Preview every relocated path and incoming/outgoing link update from one original
  catalog. Include the proposed library root changes when a configured root moves.
- Preserve exact non-document bytes, executable permission bits, native identity,
  and Markdown bytes outside actual reference spans. Refuse occupied destinations,
  stale reviews, symlinks, unsupported special files, overlapping trees and paths
  outside the original filesystem policy.
- Preserve independent reviewed snapshots and captured source inodes. Publish
  without replacing another writer's files. Interrupted work remains recoverable
  after Host termination; never describe the multi-file operation as atomic.
- Follow successful moves in all open native and source buffers, including hidden
  tabs, and guard pending imports, manual drafts and concurrent changes.
- Keep previous versions, referenced attachments and recovery originals readable.
  History restoration must resolve moved references without modifying immutable
  original history. Retention must account for these files.
- Persist affected library configuration through the original Settings service;
  refresh discovery, navigation and source identities through their existing owners.
- Provide one contextual folder action, a review, and the existing shared move
  recovery interface. Verify English/dark and Chinese/light narrow presentation.
- Verify real mixed trees, binaries and empty folders, incoming and peer links,
  history, drafts, outside changes, actual interrupted Host recovery, desktop
  editing and module/application restart. Run affected existing regressions and
  original integrity, type, locale, API and Slot gates.

Cross-workspace libraries, retention policy, synchronization, publication,
collaboration and broader writing/input/accessibility/performance qualification
remain part of the full editor program.

## Implementation

`LibraryMoves` remains the operation owner. `FolderMoveTree` supplies bounded
enumeration, exact binary snapshots, no-replace file publication, captured source
inodes, directory identity checks, nonrecursive empty-directory removal and
permission restoration. Text content still uses the original guarded filesystem
writes. Tree entries are part of the existing operation journal and shared recovery
interface; no second document storage or execution runtime is introduced.

The preview resolves every reference against one original catalog and complete
path map. Native managed-resource values and authored file links follow the move;
ordinary strings and source formatting are retained. Both reviewed and captured
bytes remain separately downloadable. A held source descriptor cannot modify the
independent destination snapshot. An added source child prevents directory removal.

Source history retains exact immutable snapshots. Reading/restoring history
composes folder operations that occurred after the snapshot was captured, including
incoming references and successive relocations. A reused original path does not
redirect an earlier document's history to the unrelated new document. Native
history presentation similarly resolves moved links/assets without modifying
stored history. Attachment inventory retains moved historical resource ownership.

The original Settings service validates and commits this editor's root change;
changed/read-only settings are refused. Source buffers, including ordinary text
files and hidden manual drafts, use the existing move guard and shutdown drainage.
The guard skips a redundant settings reload when module shutdown is already
draining an admitted move. Independently configured editor instances retain their
own Settings and existing outside-change handling; this is not a cross-instance
or cross-workspace synchronization protocol.

The contextual folder action appears only for a selected folder. Review and
recovery reuse the existing dialogs. Folder recovery uses one preserved-file
selector and download actions instead of rendering a pair of buttons per file.

## Verification in progress

- `folder-moves-domain-01.log`: four initial real-filesystem cases pass.
- `folder-moves-domain-02.log` and `-03.log`: 25 affected domain/history cases
  pass, including existing mixed moves and history restoration.
- `folder-moves-domain-04.log`: six folder cases pass, including an actually
  killed Host and composed history after successive moves and path reuse.
- `folder-moves-editor-tests-01.log`: all 364 editor tests pass. This includes
  the seventh folder case: hidden manual text drafts and source-buffer relocation
  while module shutdown waits for an admitted move.
- `folder-moves-domain-05.log`: all fourteen folder/mixed-move cases pass after
  the final internal-destination/duplicate-identity guards and directory permission
  preservation. The 364-test run precedes these small final guards, the compact
  recovery selector and folder-action styling; their boundaries are retained.
- `folder-moves-desktop-01.log`: the build-01 journey verifies actual tree moves,
  exact files, media, permissions and empty directories, then fails because the
  fixture looked for the custom-module settings prefix instead of the built-in
  editor's namespace. The fixture is corrected without a product change.
- `folder-moves-desktop-02.log`: the complete build-01 Linux journey passes
  root settings, editable views/undo, held-descriptor downloads, actual module/app
  restart, a second nested move, and 520px Chinese/light presentation (17.9 seconds).
- Build 02 rejects a duplicated locale key introduced while simplifying recovery.
  The existing shared key is reused; builds 03 and 04 pass. Build 04 includes the
  final directory/identity guards, compact recovery and scoped action styling.
- `folder-moves-regressions-01.log`: the initial 20-journey build-04 run has 19
  passes and one retained failure. The folder journey exposed a real
  accessible-name defect in the new recovery selector: an implicit label included
  its option text, so its name was not exactly the visible label.
- `folder-moves-desktop-03.log`: the rebuilt folder journey passes after the
  product supplies an explicit translated accessible name. It covers actual tree
  files, settings, editing/undo, held-descriptor downloads, restart, nested move
  and Chinese/light narrow review.
- `folder-moves-regressions-02.log`: final build-05 affected desktop run has all
  20 journeys passing. The retained build-04 failure remains evidence of the
  defect and its correction; it is not silently replaced.

The first type checks exposed optional filesystem size metadata and an incomplete
read-only policy fixture. Both are corrected; failed logs remain retained.
Final type/integration gates, screenshots and process audit are recorded when the
desktop regression completes. No daily profile or model configuration is changed;
no model inference is used.

## Limits

This implementation handles regular local trees within one workspace/filesystem.
It refuses symlinks, special files, internal application/version-control paths and
overlapping trees. Limits are 10000 entries, 64 levels, 256 MiB per file and 2 GiB
per tree; these bounds are not a maximum-size performance qualification. It does
not preserve arbitrary extended attributes or provide cross-file atomicity.

A process killed between creating a destination directory and durably recording
its identity can leave an empty unconfirmed destination. Recovery refuses to adopt
it; the user must move/remove that empty destination before continuing. Originals
remain intact. Outside additions/replacements are retained and can require manual
resolution. Recovery originals remain retained without automatic cleanup.

Final Linux acceptance is still pending below. Other platforms, cross-workspace
libraries, shared-instance coordination, retention and the full program remain open.
