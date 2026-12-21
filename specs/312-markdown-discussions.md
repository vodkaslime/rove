# Discussions in ordinary Markdown files

Status: scoped Linux qualification complete on final build 05. The three-layer
program and all forty original requirements remain active and incomplete.

Markdown discussions belong to the original source controller. Published threads
use one versioned, standard HTML comment in the `.md` file. The maintained
Markdown parser distinguishes this record from examples in fences and inline
code. Existing body bytes, BOM and mixed line endings are preserved. Invalid,
duplicate or unsupported records remain visible in source and refuse annotation
mutations; they are never silently replaced. HTML-significant characters inside
the JSON are escaped, so comment text cannot terminate the containing comment.

The original CodeMirror transaction, exact raw-source effects, autosave, file
version checks, recovery, history, move, synchronization and conflict owners apply.
Posting, editing, deleting and resolving are isolated undoable source operations.
Ordinary file copies and original-format exports include posted discussions;
reading HTML hides them. Templates and fragments omit valid discussion records
and refuse partially selected records. Private rich composers remain in the
original per-file/per-pane recovery draft and never reach the file before posting.

Passages capture normalized source text and surrounding context. Unique intact
context permits relocation after distant edits; changed or ambiguous passages keep
their quoted text and become visibly unattached. Retargeting a private draft
requires a new explicit selection. Local authors are attribution, not secure
identity. Competing file changes use existing reviewed source merges.

Both source and live/reading Markdown expose the discussion panel. Live/reading
views compact the metadata without consuming adjacent body-line boundaries;
source mode retains the ordinary bytes. Rich comments share the maintained
BlockNote paragraph/inline schema and existing publication limits. Private drafts
remain editable during file failures; posting requires an editable, current pane.
Read-only presentation does not authorize mutations. Closing a file with private
drafts uses the original explicit discard confirmation; module/window recovery
and storage-failure close protection include them. A visible peer retains ownership
of its composer; only a withdrawn peer draft can move into an empty composer, in
one original Store update.

Qualification covers actual local save/restart, private/public separation, source
fidelity and undo, replies/edits/resolution, stale targets and file changes,
independent panes, denied storage, malformed metadata, reusable content,
EN/ZH and narrow layouts. This increment does not complete A09: Markdown
suggestions, authenticated permissions and distributed simultaneous editing remain
open alongside the wider original program.


## Qualification record

The first domain run passes 48 of 49 cases; its new summary assertion used the
nonexistent `text` property instead of the original `excerpt` field. Run 02 passes
84 of 85 cases; the HTML-container fixture incorrectly assumes that CommonMark
requires a closing `div` before the next block. A blank line ends that block, so
the corrected fixture uses unfinished script content. Runs 03 and 04 pass all 85
cases. These fixture failures remain preserved.

Renderer types initially identify the missing Add comment message and a dictionary
build boundary. Scenario-only type configurations initially omit existing renderer
asset declarations and contain two fixture typing mistakes. The corrected original
renderer/Host/scenario configuration and shared locales pass. No replacement
runtime, storage owner or daily-profile settings are introduced.

Desktop run 01 passes the initial complete Markdown discussion workflow on build
01. Build 02 prevents discussion JSON appearing as HTML code in reading exports
and adds explicit native-conversion warnings. Its expanded run 02 qualifies the
independent HTML consumer and original Markdown package, then fails to produce
write denial by making only the file read-only: the original file owner uses an
atomic rename in its writable parent directory. That failed fixture and exported
files remain preserved. Build 03 removes unintended rich-body background styling;
run 03 denies the actual parent directory and passes the expanded workflow,
including recovery-storage denial and private composing during file failure.

Build 04 clarifies private-draft file closing and adds a direct Return to comments
action. The broad regression keeps its own compiled boundary. Subsequent source
review finds that continuing another pane's draft needs the same visible-peer
ownership guard as native comments; the final change reuses the original pane
inventory and moves the draft in one Store update. A dedicated desktop journey
covers independent same-file private drafts, restart, refusing visible-peer takeover,
closing the peer and continuing its captured passage.

The first build-helper adaptation misses a literal previous-increment filename;
exclusive file creation refuses it before any build or evidence mutation. Its
preflight record remains preserved. An additional fixed-name Markdown-selection
artifact directory is moved aside before its regression starts and restored after
that run; both its exact original hashes and new evidence are retained separately.
Final source, compiled output, test and launcher records are collected in the final
validation checkpoint. This record does not complete any of the original layers.


The twelve-workflow build-04 regression passes eleven workflows. The original
Markdown-reuse fixture still expects a reusable title from compacted frontmatter
in the visible body; the body is correctly showing the established Document
properties control. Its corrected assertion checks the selected file tab, real
body content and the ordinary file's metadata. The failure remains retained.
Final source also keeps an empty unnamed buffer when it still owns a private
comment, preventing ordinary file navigation from discarding that draft after
body undo. The final targeted rerun includes both new Markdown discussion
journeys, source panes and the corrected reuse workflow.


The unnamed-buffer regression initially reuses the current Settings revision, so
the original Settings owner correctly ignores its language change. Its corrected
fixture supplies a newer revision; it does not alter product settings behavior.
The failed domain run 06 remains retained separately from final qualification.


On final build 05, both new Markdown discussion journeys and the original source
pane workflow pass. The reuse fixture then reaches a second outdated assumption:
compact-library selection dismisses its overlay, so filters must be revealed
again before resetting them. It reports no page or console errors. The corrected
fixture follows the visible library and filter controls; only this workflow needs
a further desktop run on the same compiled build.


All 87 affected final-source logic/Host cases pass in domain run 07. Final renderer
and Host types, the corrected scenario types, original Harness/shell/API/Slot gates
and all 2,835 EN/ZH messages pass. The final build-05 targeted run records three
passes and the second outdated reuse-fixture assumption; the corrected reuse run
06 passes on that same build. All four distinct final-build workflows therefore
have passing evidence across runs 05/06. Together with the eleven build-04
regression passes, thirteen distinct affected desktop workflows have passing
evidence. They were not all rerun on build 05.

Four final-build screenshots are visually inspected and hashed in
`.artifacts/markdown-discussions-reviewed-screenshots.json`. Final validation is
`.artifacts/markdown-discussions-final-validation.json`: 262 matching build inputs,
840 matching compiled outputs, unchanged final domain inputs, all forty original
requirements, six terminal private launchers and no owned desktop/browser processes.
The complete failure history and precise source/build boundaries remain retained.
Original runtime and daily desktop/model configuration are unchanged. These
journeys run no model inference.

This increment does not complete A09 or any program layer. Markdown suggested
edits, structural/cross-format proposals, secure distributed collaboration and
access control remain open. Wider writing/input/accessibility, interoperability,
retention, scale, synchronization, publication and platform requirements remain
in the original three-layer program.
