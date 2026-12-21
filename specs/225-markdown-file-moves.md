# Markdown file moves and link maintenance

Date: 2026-12-11. Status: scoped implementation verified; full program remains incomplete.

This increment advances D11, D12, D13, K03 and K11 in
[the document program](199-document-editor-program.md). It does not complete any
of the three layers or establish Notion/Obsidian parity.

## User experience

For a saved Markdown file, choose **Editor actions → Move or rename Markdown**,
enter its new workspace-relative location and choose **Preview move**. The preview
lists the affected files, link counts and unresolved Wiki links. **Move and update
links** performs the reviewed operation. Cancelling the preview changes no files.
New destination folders are created within the existing filesystem policy.

Ordinary links, images, reference definitions and resolved Wiki links keep their
targets when a file changes folders. Incoming links in discovered Markdown files
and actual inline `rove-file:` links in structured documents are updated. Titles,
labels, fragments, image dimensions and surrounding source remain intact. Only
destination tokens change; BOMs and mixed line endings remain intact. Code,
HTML, frontmatter, opaque provider data and historical content are not rewritten.
Ambiguous or unresolved Wiki links remain unchanged and appear in the preview.

The existing source buffer keeps its identity, selection and mapped edit history.
Clean affected source buffers refresh after the operation, and the existing
document observer refreshes native backlinks. Favorites, recents and navigation
history follow the moved Markdown path. Source media presentation is rebuilt for
the new relative base, so ongoing playback stops when its document moves.

Automatic saves finish for the current source before preview. Unsaved affected
buffers, conflicts, canonical source drafts or pending imports require attention
before execution; unrelated manual drafts are not implicitly saved. User editing
is temporarily locked while applying a move. Background attachment imports in
unrelated source buffers continue normally. The existing module stop lifecycle
drains the operation before disposing the editor; no global shutdown hook changes.

## Original-provider storage and recovery

Private original Harness routes delegate to `DocumentRepository` and the
module-owned `MarkdownMoves` domain service. Original guarded filesystem writes
own text replacements. Existing `DocumentFiles.local` containment, symlink,
native-provider and sandbox-policy checks own native organization. No replacement
runtime, filesystem provider or Settings storage is introduced.

After revalidating the preview's exact versions and contents, the service stores
before/after snapshots and an operation journal under
`.rove/documents/file-moves/<operation-id>/`. SHA-256 hashes verify the snapshots;
recovery validates paths, schema and source identity. Preview and resume enforce
the same 128 MiB combined snapshot limit; a preview affects at most 10,000 files.
Serialized preview data is limited to 1 MiB and the journal to 4 MiB before staging.
Reviewed link spans are retained and validated to map source selections and undo
without replacing the unrelated content between two links.

Publication uses a no-replace hard link from a staged destination. Incoming files
use their original provider's version-guarded writes. Native backlinks retain
their previous history. Destination identity/content and incoming replacements
are rechecked before the source is captured into recovery. Capture retires the
source name only after the reviewed destination and replacements exist. It keeps
the source inode reachable, including bytes written by a racing outside process.

This is a recoverable multi-file operation, not an atomic filesystem transaction.
An interrupted operation may have published its destination and changed some
backlinks. Resume accepts only the reviewed before/after contents and refuses
unrelated outside changes. It never treats an unrelated file at the destination
as its own publication. Unexpected captured bytes remain separately accessible.

**Editor actions → File move recovery** lists interrupted and completed operations.
Users can continue an interrupted move or download each reviewed original.
**Download captured original** separately preserves the actual captured file,
including binary/outsize outside changes, using bounded version-checked reads.
Files remain available after restart and after a successful move. Recovery
automatically selects an interrupted operation when one exists.

## Verification ledger

- `document-markdown-relocation-tests-01.log`: nine parser/domain tests, including
  destination-token fidelity, escaped and reference URLs, Wiki ambiguity, native
  inline links, excluded syntax and portable destination validation.
- `document-markdown-moves-tests-02.log`: five real original-filesystem tests pass.
  The first run failed because the fixture passed a string to `fs.stat`, whose
  original API requires a resolved target. The fixture was corrected.
- `document-markdown-moves-tests-04.log`: eight Host/controller tests pass,
  including dirty native/source drafts, undo/navigation, shutdown draining and a
  real child Host killed after source capture. A fresh repository resumes that
  actual on-disk operation. This qualifies that kill boundary, not power loss or
  every possible crash timing.
- `document-markdown-moves-upload-race-02.log` reproduces an unrelated upload
  completion blocked by the new input lock. The initial reproduction hung in
  fixture teardown because its injected gate was not released; that exact test
  child was terminated, and teardown was corrected before reproducing the defect.
  `document-markdown-moves-final-targeted-01.log` passes all 31 move, rewrite and
  source-attachment tests after allowing owned attachment completion through the
  input lock. The later bounded sequential snapshot-read change follows this run.
- `document-markdown-moves-desktop-03.log` passes the actual Linux desktop move,
  stale-preview refusal, decoded image, native/Markdown backlinks, source undo,
  navigation/favorites, original/captured downloads, restart, and EN/dark versus
  ZH/light/narrow preview. The first two runs had fixture locator failures:
  source tabs use filenames, and locators must belong to the restarted window.
- The subsequent serial regression additionally seeds an actually interrupted
  Host operation and continues it through the desktop recovery interface.
  The initial build-01 regression passes all ten journeys in
  `document-markdown-moves-regressions-01.log` before the later fixes.
- `document-markdown-moves-history-01.log` reproduces a real caret/undo defect
  between multiple rewritten destinations. Using the reviewed individual spans
  fixes it; all 19 move/rewrite tests pass in `document-markdown-moves-history-02.log`.
  The desktop scenario now also edits between two image links and verifies the
  unchanged caret and retained undo after relocation.
- `document-markdown-moves-desktop-final.log` records the build-03 six-journey run:
  four pass and two fail. Media playback was invoked after resizing before the
  new audio source was ready; the fixture now waits for that same audio element's
  ready state before calling play. Separately, native backlink preview entries
  contained an undefined optional `edits` property, which the original Harness
  lossless-JSON boundary correctly rejected. The response now omits absent
  properties. The original Host-route test now includes a native backlink to
  cover this boundary directly.
- Build 04 includes those fixes and a selected-row CSS token correction. Final
  build-04 evidence:

| Evidence under `.artifacts/` | Result and scope |
| --- | --- |
| `document-markdown-moves-build-04.log` | Final source desktop build succeeds; existing bundle-size warnings remain |
| `document-markdown-moves-domain-final-04.log` | All 163 editor domain tests pass, including original-provider races, real Host kill/resume, upload ownership and exact multi-link caret/undo |
| `document-markdown-moves-desktop-final-04.log` | Both strengthened Linux move and media journeys pass on build 04, including actual original downloads, interrupted-operation UI continuation and restart |
| `document-markdown-moves-desktop-final.log` | Four other affected journeys pass on build 03; the two failures are described above and pass again on build 04 |
| `document-markdown-moves-regressions-01.log` | All ten broader editor/source/module desktop journeys pass on build 01 before the later fixes |
| `document-markdown-moves-host-routes-final-04.log` | Original Harness Host route test passes, now including mixed native/Markdown preview and recovery |
| `document-markdown-moves-host-types-final-04.log` | Host types pass on final source |
| `document-markdown-moves-renderer-types-final.log`, `document-markdown-moves-domain-types-final.log`, `document-markdown-moves-scenario-types-final.log` | Renderer, targeted domain/kill-fixture and desktop-scenario types pass before the final Host omission/CSS/fixture adjustments |
| `document-markdown-moves-locale-final.log` | All 1,868 EN/ZH messages and 194 owned source files pass locale validation |
| `document-markdown-moves-slots-01.log` | All three Slot catalog tests pass |

Original integrity checks also pass: 5,099 Harness files at
`b2e3b2a0125854567a4a5fcba75782e42fe84901`, eight shell-integration files at
`c4453f8ea430795f941c1b2ff6c9321135a74a02`, generated API freshness and all 73
Slot contracts. The final build-04 dark preview, recovery selection and
Chinese/light/narrow preview screenshots were visually inspected. Desktop
processes exited normally; only the deliberately killed Host fixtures and the
one hung domain-test reproduction described above were terminated.

Screenshots are in `.artifacts/markdown-moves-desktop/`. The dark preview and
Chinese/light 520-pixel preview have been inspected: destinations and actions fit
without horizontal overflow. Evidence uses temporary workspaces/profiles and
source builds; daily settings, frozen releases and prepared runtime are unchanged.
No model request is made.

## Remaining boundaries

- Only files in the existing bounded discovery roots participate. Unreadable or
  incomplete discovery blocks the move; valid Markdown with metadata warnings
  still participates. External apps, excluded folders, frontmatter/HTML/code
  references and future links are outside this scan.
- Folder/bulk moves, externally initiated rename following, historical link
  migration, linked-note packages and cross-workspace moves remain additional work.
- Recovery currently provides resume and manual restoration from downloads. It
  has no automatic multi-file rollback or automatic snapshot cleanup. Original
  retention is intentional until a history/draft-aware retention policy exists.
- New references or new files created by another process after preview cannot be
  globally locked by this operation. Guarded writes protect observed files;
  workspace-wide serializability is not claimed.
- Hard-link publication requires the existing native local filesystem and a
  compatible filesystem boundary. Other platforms/providers remain unqualified.
- Broader OS IME, accessibility, large-library performance, general crash recovery,
  Markdown feature parity, Agent/block APIs and the remaining full-program work
  are still incomplete.
