# Native document discussions

Status: scoped native discussion implementation qualified on Linux. The three-layer editor program remains incomplete.

This increment advances A09 in [the full program](199-document-editor-program.md).
It does not complete distributed collaboration or any of the forty requirements.

## User behavior

Select native document text and choose **Add comment** in the selection toolbar,
or press Ctrl/Command+Alt+M. The document-heading comment button opens discussions
without adding another permanent toolbar. A pane-local panel offers rich paragraph
comments, replies, comment editing/deletion, resolution/reopening, open/resolved/all
filters and navigation to the referenced passage. The original comment stays first
when another device's clock is earlier. EN/ZH controls use the shared dictionaries.

Posted discussions save inside the ordinary `.rove.json` file through its original
autosave, recovery, version checks and history. There is no second comment-file
writer. Closing and reopening the document restores its marks. Ordinary text edits
update block-local anchors; deleting it leaves the discussion and its original
quote accessible. Body undo can restore those anchors. An outside source change
that no longer matches the saved block/text does not silently attach a discussion
to unrelated words.

A changed passage must be reselected before posting its draft. **Use current
selection** retargets that draft explicitly. Editing an existing comment compares
its captured body and timestamp again before submission. A changed or deleted
comment refuses the stale replacement and leaves the composer's text intact.

## Original ownership and data

- BlockNote 0.57.1 `CommentsExtension`, `ThreadStore` and its exposed Mantine comment
  editor component provide the native mark, selection and rich editing machinery.
  Rove supplies failure handling, pane guards and the local-file adapter. No
  replacement editor, runtime, filesystem or distributed authorization system is
  introduced.
- The upstream comment mark intentionally does not serialize to BlockNote blocks.
  Native files therefore retain validated thread/reply dictionaries and block-local
  text spans. The public upstream position index is initialized from restored marks
  after mount; initializing it must not create a synthetic content edit.
- Stable thread/reply identities let the existing three-way document merge combine
  independent replies. A thread deletion concurrent with a reply, or a comment
  deletion concurrent with its edit, requires a whole-record choice. It must not
  hide the other writer's content or construct an invalid deleted/live record.
- Original `DocumentSession`, `DocumentBuffer`, transaction journals, pane forwarding,
  source comparison, recovery, Store and Host writes remain authoritative. Comment
  composer editors are created only when requested; hiding a used panel retains
  its in-progress composer. Reading,
  stale panes, conflicts and unavailable views cannot post comments. Actual file
  write denial leaves the original saved file and pending draft intact.
- The local author identifier uses the existing persisted Store. It is attribution,
  not an authenticated identity. The person who can edit this local document can
  edit its comments; this is not a server-enforced user role.
- Whole native files and their original-format packages retain comments. Templates
  and fragments start fresh discussions rather than inheriting former participants'
  comments. Markdown/HTML/PDF reading-copy warnings explicitly state that comments
  remain in the original native file.

## Qualification

Final build **07** has the following evidence:

- **43** affected domain/Host cases pass in
  `.artifacts/document-comments-domain-07.log`. The durable pre-run hash record
  and completion record cover **263** unchanged source/test inputs. These checks
  include anchor serialization and undo, overlapping marks, validation, templates,
  local author restart, clock skew, concurrent reply merging, deletion conflicts,
  actual Host version checks and actual filesystem write denial.
- **13** Linux desktop workflows pass together in
  `.artifacts/document-comments-desktop-08.log`: both new discussion journeys,
  native media, independent/shared panes, reading, all four writing/clipboard/
  table/search journeys, linked-note creation and both Markdown file workflows.
  The two-client journey launches separate Electron/Host processes and profiles,
  denies their actual file writes, retains both replies, reviews their merge and
  refuses a stale comment replacement while keeping its draft. This is file-based
  coordination, not simultaneous distributed editing.
- Type checks pass in `document-comments-renderer-types-05.log`,
  `document-comments-host-types-03.log` and
  `document-comments-scenario-types-03.log` under `.artifacts`. Renderer/Host
  TypeScript is unchanged by the final composer-border-only build. Original
  Harness, shell, API, Slot and locale gates pass in
  `.artifacts/document-comments-{verify-harness,verify-shell,verify-api,verify-slots,test-slots,verify-i18n}-02.log`:
  **5,099** Harness files, **73** Slot contracts and **2,793** EN/ZH messages.
- Four final screenshots were inspected: English rich discussions, the Chinese
  narrow/light reply composer, both merged clients with valid reference navigation,
  and a refused stale edit with its retained draft. Paths, hashes and observations
  are in `.artifacts/document-comments-reviewed-screenshots.json`.
- `.artifacts/document-comments-final-validation.json` verifies matching
  **257 inputs / 836 compiled outputs**, all **40** original requirements,
  **eight** terminal private desktop launchers and **no live owned desktops**.
  The next build baseline is `.artifacts/document-comments-inputs-07.json`.

Earlier evidence remains retained. The initial test parse error and locale-import
build failure were corrected before acceptance. An incorrectly adapted helper
attempted an existing old input-manifest path; exclusive creation refused it before
any write or build, so no historical manifest was replaced.

Desktop runs 01–03 did not select the intended text using the initial rapid
Home/Ctrl+Home sequence. The first run correctly refused an empty selection; the
next two asserted a different selected passage. Their cause is not established.
The final journey double-clicks the intended word and asserts the actual selected
text before the comment shortcut; it does not qualify Home/Ctrl+Home behavior.
Run 04 exposed the real filter accessible-name defect. Run 05 passed both original
new scenarios, but screenshot inspection exposed the initial-position and
clock-ordering defects; later qualification fixes them and checks stale edits.
Run 06 retains eleven passing build-04 regressions. Run 07 passes the strengthened
independent-client case and fails a test that assumed an upstream placeholder DOM
attribute; its screenshot already shows localized text. Run 08 checks the actual
maintained CSS pseudo-element and passes all thirteen workflows on final build 07.
No failed evidence or previous accepted checkpoint is overwritten.

## Remaining boundaries

- These are native-document discussions. Markdown annotations and portable
  cross-format comment interchange remain open.
- At this checkpoint, an unsubmitted composer is retained when the panel is hidden. Durable recovery
  of unsubmitted composer text across document-view disposal or restart is not yet
  implemented. Posted comments already use the original durable document recovery.
  [The next increment](309-durable-comment-drafts.md) supersedes this private-draft
  boundary; the qualification above remains unchanged.
- Rich comment paragraphs support text styles and ordinary HTTP(S)/mail links.
  Attachments, mentions, notifications, comment search and reaction controls remain
  outside this increment.
- Copying or moving selected blocks to another document does not transfer their
  discussions. The source discussion remains available; broader comment-aware
  transfers, table/block-conversion anchor coverage and independent-consumer fidelity
  require additional work.
- Suggested edits, simultaneous distributed editing, authenticated participants and
  server-enforced access control remain unimplemented. Two desktop processes using
  guarded local files and reviewed merges do not establish real-time collaboration.
- Broader input methods, platforms, accessibility, many-thread performance, retention,
  synchronization and publication remain part of the original program. A passing
  scoped Linux workflow is not Notion/Obsidian parity.
