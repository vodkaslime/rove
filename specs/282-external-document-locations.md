# External document locations

Date: 2026-12-14. Status at this checkpoint: partial; scoped Linux journeys pass, historical media restoration defect remains open.
Part of the active, incomplete [document editor program](199-document-editor-program.md).

Subsequent qualification: [historical links after outside moves](283-historical-links-after-outside-moves.md)
repairs the historical-media defect recorded at this checkpoint. Its final-build
desktop journey, original-history preservation and return-path regression
supersede that specific gap; the remaining external move/link boundaries below
still apply. Earlier failures and source/build boundaries are retained here.

## User behavior

Renaming or moving an open document outside Rove should keep its existing editor,
current writing, selection, undo and recovery. An unchanged saved file at its new
location becomes the same buffer's save destination. A manual Markdown draft
stays manual. When the outside application also changes the content, Rove retains
the local and external versions at the new location for the original comparison
and merge workflow. It never recreates the missing old file to bypass a conflict.

Native notes follow their existing unique document ID and creation identity in
the configured library. Retained raw-source drafts follow the document location;
their saved baseline advances only when its content matches the observed file.
Ordinary Markdown follows a captured local file identity through the existing
bounded Markdown catalog. Its original immutable version history remains available
at the destination. Library navigation, recents and favorites use the new path.
Moving a whole folder retains current authored relative links to resources moved
with it. Older history restoration does not yet reliably retain those resources;
the reproduced defect below remains open.

External observation does not rewrite other documents, repair authored links or
move attachments itself. Moving only a Markdown file can still break its relative
links. The existing reviewed library move is the explicit operation that maintains
links and resources. A source import keeps its captured destination until its
receipt settles; ordinary outside content changes still map its insertion anchor.

## Ownership and boundaries

All reads, versions, guarded writes, history and recovery retain their original
Harness filesystem, module and editor owners. Filesystem version tokens remain
opaque. The optional native identity uses `DocumentFiles.local` containment and
symlink/provider checks, native device/inode/birth identity and version rechecks.
It is scoped to the workspace and excluded for hard links or unavailable birth
identity. A same-named or byte-identical copy is not evidence of a file move.
Only a unique match with the old path still absent may be followed.

The existing source buffer changes its location and presentation compartments
without replacing CodeMirror or its native history. Native notes preserve their
BlockNote/ProseMirror editing tree when saved content is unchanged. Existing
revision checks invalidate stale actions. A moved source destination already
open in another buffer is refused while retaining both drafts. Original Host
responses omit unavailable optional fields so their lossless-data validation
remains intact.

This does not yet follow ordinary non-Markdown source files, cross-filesystem
copy/delete moves, or Markdown moves followed by an inode-replacing outside edit.
Native notes must remain discoverable in the configured library. Broader external
link repair, cross-workspace library selection, provider/platform qualification
and large-library cost remain requirements.

## Acceptance

- Rename native notes with local typing, retained raw-source drafts and two live
  panes; retain editor identity, actual-file saving and original undo/redo.
- Rename Markdown, retain its CodeMirror view and saved history, then move its
  folder with an unsaved manual draft and a real relative image.
- Disable/re-enable the module, close the application, move the folder again and
  recover the draft at its new location without saving it implicitly.
- Rename and externally edit a recovered Markdown file; compare both versions,
  merge and explicitly save through the original Chinese/light desktop controls.
- Exercise the original Host runner, including absent optional identities and
  history warnings; test lookalike copies, duplicate document IDs, symlinks and
  hard links without bypassing original serialization or filesystem guards.
- Regress external edits during pending attachment uploads, native/source
  conflicts, source drafts, panes, history, library moves and recovery.
- Inspect desktop screenshots and record matching product/build inputs, types,
  locales, original boundaries and terminal owned test processes.

## Verification and retained failures

The domain cases are in `packages/editor/test/file-locations.test.ts`; the desktop
journey is `tests/document-external-location-desktop.spec.ts`. All private evidence
uses `.artifacts/external-location-*`. Failed desktop workspaces are retained.

The first pre-build full-suite attempt consumed a new Host template with an older
compiled editor. An isolated original-runner diagnostic proves
`documents.fileIdentity is not a function`. Its failed selection fixture retained
timers; the owned worker was stopped after diagnosis. The fixture now registers
cleanup before its first Host read. That run also exposed a real pending-upload
regression: move following must be deferred without suppressing ordinary external
content observation. The existing attachment regression now passes.

Build 01 passes 28 affected domain/Host cases and initial types/locales/original
checks. The desktop journey passes the native rename/source/pane sequence, then
exposes an undefined optional history warning rejected by the original Host's
lossless-data contract. Run 01 retains its error screenshot, HTML and workspace.
The owned build-01 full suite was stopped after that confirmed product failure;
its partial output is not passing evidence. Build 02 omits unavailable optional
return fields and adds an actual original-runner transport regression.

Run 02 then exposes a mounted-view defect: retaining CodeMirror's viewport replaces
its persisted buffer, so following must re-read that current buffer before creating
the presentation transaction. Otherwise the next undo can enter a false outside
conflict. Build 03 corrects that state boundary. Run 03 passes the file undo/save
sequence and fails a scenario assumption: the source path is on its tab tooltip,
not a native document footer. Run 04 corrects the locator and passes the complete
new journey, including source history, manual drafts, real relative images,
module/application restart and Chinese/light conflict merging. Its three final
screenshots have been inspected. At that checkpoint, the source and compiled
manifests match all 233 and 818 captured files.

Build-03 regression run 05 also exposes an outgoing optional-field defect after
reviewed folder moves: a buffer without captured identity must omit that field
from the original Client request. The failed screenshot is copied into run 05's
evidence before any later use of the legacy fixed screenshot directory. The full
523-case editor suite passes on build 03 before this final one-line request fix.
All 48 affected final-source cases then pass, including an identity-unavailable
Client observation checked by the original lossless JSON validator, actual Host
reads, folder moves, Markdown moves and pending uploads.
Run 05 finishes with 18 passing desktop cases and two failures. The second failure
is an obsolete scenario assumption: compact source panes expose cursor details in
the existing action menu. The Markdown move scenario now reads that visible menu
when the footer detail is hidden, retaining its exact before/after caret check.
Its failed screenshot and HTML remain copied into run 05's evidence.

Final build 04 omits the absent outgoing identity field. Run 06 passes the complete
new external-location journey, whole-folder move journey and reviewed Markdown
move journey. Together with the 18 passing build-03 cases, all 21 distinct affected
desktop workflows have passing evidence. The only production change after those
18 cases is the conditional omission of an unavailable request field; no broader
final-build desktop rerun is claimed.

Final Host/renderer/scenario types, 2,636 English/Chinese messages, four original
Host/authoring cases and original Harness/shell/API/Slot checks pass. The three
new-journey build-04 screenshots are inspected. All 233 product inputs and 818
compiled artifacts match their captured hashes. The twelve changed product/test
inputs matched at capture; the later test-only history fixture strengthening
intentionally changes one input in that earlier manifest. That manifest remains
historical evidence and is not a claim that the strengthened test was in build 04.
All six private desktop launchers are terminal and have no owned process-group
or private-profile processes. Exact records are retained in:

- `.artifacts/external-location-build-04.log`
- `.artifacts/external-location-domain-targeted-04.log`
- `.artifacts/external-location-domain-full-03.log`
- `.artifacts/external-location-domain-full-04.log`
- `.artifacts/external-location-domain-targeted-06.log`
- `.artifacts/external-location-desktop-05.log`
- `.artifacts/external-location-desktop-06.log`
- `.artifacts/external-location-checks-04.json`
- `.artifacts/external-location-source-inputs-04.json`
- `.artifacts/external-location-compiled-04.json`
- `.artifacts/external-location-changed-inputs-04.json`
- `.artifacts/external-location-process-audit-04.json`

The final full editor domain suite finished with 523/523 passing cases. A later
review found that the location fixture did not supply the original sandbox policy,
so its history comparison could pass with no snapshots. The corrected fixture
now supplies that policy, explicitly creates a history checkpoint and requires
nonempty history and no save warning. All five strengthened cases pass in targeted
run 06; the earlier failed strengthening attempt remains in targeted run 05.
These are test-only changes after the full suite and build 04.

### Unresolved historical media restoration

`.artifacts/external-location-history-probe-03.json` records a separate successful
reproduction, not a passing correctness check. After moving `Notes/Original` to
`Notes/Renamed`, the current file still contains `![Picture](image.svg)` and the
image exists in the new folder. Reading the earlier revision returns
`![Picture](../Original/image.svg)`, although the old image no longer exists.
`SourceHistory.revision` rebases the immutable snapshot from its original path
without a recorded resource relocation for that external move.

The fix must retain immutable originals and guarded restoration, distinguish
observed external moves from reviewed resource moves, and exercise actual history
restoration with media and restart. Matching filenames or current text alone is
not evidence of resource identity. Current-image rendering and copied history
entries do not close this requirement. The probe script and its earlier failed
attempts remain retained. This increment stays incomplete.

Wider external move/link handling, local-library switching, format fidelity, sustained performance,
retention, synchronization, publication, collaboration and the complete
three-layer program remain incomplete. This increment does not establish overall
Notion/Obsidian parity. Daily profiles and frozen release inputs are unchanged;
the tests use private workspaces and no model inference.
