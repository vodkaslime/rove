# Mixed document moves

Status: scoped Linux acceptance complete; the complete editor program remains open.

Users must be able to select native documents and Markdown together and move them
to a document folder. The review shows destinations and link updates; occupied
destinations, duplicate names, stale content, pending imports and unsaved manual
drafts must not be silently overridden. The final reference map is computed from
the original catalog, including links between documents moving together.

Retain the existing filesystem, native policy checks, guarded writes, history,
editor buffers, Settings and Cordis lifetime. Original reviewed text and actual
captured inodes are separate recovery artifacts. Destination publication is
no-replace. Interrupted publication, backlink updates or capture remain visible
and resumable; the operation is recoverable, not a cross-file atomic transaction.
Markdown source bytes outside rewritten URL tokens remain unchanged. Native IDs
and workspace-relative assets retain their owners. History is frozen before any
source retirement, so a replacement at an old path cannot contaminate recovery.

Open source/native views must follow successful relocations and refresh linked
content before shutdown can flush. Manual drafts in hidden tabs and native source
drafts remain protected. Preferences and navigation retain their original owners.

This batch document operation is a required part of directory organization. It
does not yet move arbitrary folder trees, non-document files or managed asset
directories. Entire-folder relocation remains an explicit program requirement,
alongside cross-workspace libraries, retention, sync, publication, collaboration
and broader writing/input/performance qualification.

Acceptance requires mixed native/Markdown actual files, exact source and assets,
inter-document references, collision and stale-preview refusal, interrupted and
restarted operations, preserved history and originals, hidden drafts, actual
desktop selection/navigation, module/app restart and narrow EN/ZH presentation.
Use private desktop profiles; no daily settings or model inference is required.

## Implementation and validation

`LibraryMoves` owns bounded operation records under
`.rove/documents/library-moves/<key>`. The existing repository serializes writes.
Original guarded text writes stage reviewed before/after content; native
no-replace links publish destinations and native capture retains source inodes.
Immutable reviewed snapshots are separate from staged destinations and captured
files. Source history is archived before publication and restored from that
archive. The attachment inventory includes reviewed and readable captured
references, even when a captured file later becomes unreadable.

All selected destinations and affected references are reviewed together. Each
file can finish separately after interruption; occupied destinations are never
adopted merely because their bytes happen to match. Explicit continuation can
accept a restored source with the exact reviewed text and refreshed inode/mtime.
Ambiguous Wiki references are listed and retained unchanged.

The existing document session owns pending operations, native view guards and
shutdown drainage. The source controller keeps its original CodeMirror state,
undo and position mapping. Successful path changes update current buffer owners
before any final flush. Manual drafts and pending imports block affected changes.

- `library-moves-domain-01.log`: six initial focused workflows pass.
- `library-moves-editor-tests-01.log`: all 356 tests pass before the final source
  buffer ownership and recovery-inventory improvements.
- `library-moves-domain-02.log`: all seven final focused cases pass, adding actual
  killed-Host continuation, reviewed-source restoration, multi-buffer relocation
  and captured-attachment inventory.
- `library-moves-desktop-01.log`: the build-02 journey reached actual moves,
  exact files, images, editable tabs, captured downloads and module/app restart,
  then failed on an exact tab name that omitted its dirty marker. Screenshot
  inspection also found a real old-path error. Refreshing a sibling replaces the
  active buffer map entry; relocation had mutated a captured stale object. The
  fix updates the current owner and is shared with single-file moves. The new
  desktop assertions require the moved tab's actual path and no error banner.
- The first renderer type check identified an optional buffer base record in the
  new relocation patch. It now falls back to the current record; subsequent
  renderer, Host and scenario checks pass.

- `library-moves-editor-tests-02.log`: all 357 editor tests pass on build-03 source.
- `library-moves-desktop-02.log`: the complete build-03 Linux desktop journey
  passes (41.0 seconds). Actual native identity, exact Markdown and media bytes,
  peer/incoming links, stale-review refusal, current tab paths, editing/undo,
  late captured downloads, hidden manual drafts and module/app restart pass.
  Dark review/recovery and 520px Chinese/light screenshots were inspected.
- `library-moves-regressions-01.log`: all 19 affected Linux desktop cases pass on
  build 03 in one serial run (7.1 minutes), including attachments/repair, file
  organization, native/source history, library roots/search/navigation, same-note
  panes, retained views, built-in settings, module composition, Markdown links,
  original single-file moves and mixed Trash.
- Final presentation review consolidated the existing single-file and new batch
  recovery entries into one **File move recovery** interface. Existing operation
  records, downloads and continuation still use their original owners; no data
  migration or second source-editor menu entry is introduced.
- `library-moves-final-desktop-01.log`: all four directly affected final build-04
  journeys pass in one serial run (1.5 minutes): mixed moves, configurable roots,
  original single-file moves and mixed Trash. The expanded mixed journey verifies
  both types of operation in the same recovery list. The original single-file
  journey verifies reviewed/captured downloads and continued interrupted moves.
  All three final mixed-move screenshots were inspected.
- Final Host, renderer and scenario types pass. Original Harness (5099 files),
  shell, API, 73 Slot contracts, all three Slot tests and EN/ZH (2322 messages)
  pass within their recorded source boundaries. Build 04 changes only recovery
  presentation/wiring and removes the redundant translation key; the 357-test
  domain/core evidence remains build 03.
- `library-moves-validation.json` records source/evidence hashes, exact build
  boundaries and private launcher exits. No owned test processes remain. Test
  profiles are temporary; no daily settings or models are used.

Recovery storage remains retained, not automatically cleaned. Full editor
usability and all three program layers remain unaccepted.
