# People and selections in live documents

Status: implemented with scoped Linux acceptance; A09 and the full three-layer
program remain incomplete. Continue spec 323 through the existing
authenticated workspace connection, module RPC and native/Markdown buffer owners.

Show current participants and their selected text/carets in both document formats.
Names are optional, user-chosen display labels retained through the original Client
Store; they do not establish authenticated personal identities or document access.
Each room assigns a distinct session number, including when names are identical.
The current user's row and read/write mode remain understandable in EN/ZH.

Presence is ephemeral room state, never document content, a history entry or a
recovery draft. Existing participant credentials bind updates to their owner. Peers
are removed on leave/Disable and hidden after fifteen seconds without contact,
while the original five-minute membership window still permits an explicit retry.
Connection errors clear stale visible peers. A focused local pane owns the outgoing
selection; inactive panes do not steal it. Names are bounded plain text and no
participant tokens are included in visible peer snapshots.

Selection coordinates refer to a specific confirmed wire version. ProseMirror
step maps and CodeMirror change descriptions project pending local positions back
to that version and map accepted peer edits forward. The server validates positions
before publication and advances stored peers only after a durable content save.
Clients map the confirmed snapshot through their unacknowledged local edits. A
selection inside unconfirmed inserted text may collapse to its confirmed boundary
until acknowledgment; it must never target unrelated content or modify text.
Native opaque blocks, source BOM/mixed endings, original per-pane undo and local
autosave retain their existing owners. Drawing uses native editor decorations.

Acceptance requires mapping/expiry/ownership tests, no-save presence-only updates,
concurrent edits and lost responses, both formats in independent authenticated
desktop processes, live locale/read-only/leave behavior, and original type,
Harness, shell, API, Slot and locale gates. Private profiles only. Final evidence
must state exact boundaries; this does not complete authenticated invitations,
personal identities, revocation, broader recovery or the full three-layer goal.

## Implementation and acceptance

The existing Live editing drawer now contains a shared display-name field and a
participant list. The original Client Store retains the name for its browser
profile/origin. Room-assigned numbers distinguish sessions and duplicate labels;
read/write mode and the current user's row are localized. Name changes propagate
through ordinary exchanges. Joining includes the initial roster so unchanged
polls retain the original native buffer snapshot identity.

The original native editor plugin and CodeMirror state field draw caret labels and
selected text. Labels use decorative CSS content so they do not become copied
prose. The focused pane supplies positions; source offsets are projected through
original raw BOM/CRLF conversion. Existing maintained step maps/change descriptions
own pending/confirmed projection and accepted-edit mapping. Presence-only exchanges
do not save files, change document revisions or enter undo. Continuous typing now
retains an already scheduled exchange deadline instead of postponing it on every
keystroke. All scheduling remains with the existing buffer session owner.

The checkpoint is `.artifacts/live-presence-validation.json`. Final build 02 has
308 matching recorded inputs and 886 matching compiled outputs. All 78 selected
logic/Host cases pass on final source, including new coverage for reverse ranges,
raw CRLF positions, partial outgoing batches, lost responses, malformed coordinates,
expiry/rejoining, disposal, absence of credentials in rosters and non-starving
exchange deadlines. The original clean-poll snapshot assertion remains unchanged
and passes. Final renderer/Host/scenario types and Harness, shell, API, Slot and
locale gates pass: 73 Slot contracts and 2,993 EN/ZH messages.

Four distinct final-build Linux desktop workflows pass. Run 02 covers native and
Markdown independent networked desktops, original shared panes and rich-image
controls. Run 04 repeats the two collaboration workflows with stronger acceptance:
actual native/Markdown remote selections, Markdown source/live mode switching,
plain-text clipboard without labels, read-only following, renamed participants,
leave cleanup, Chinese/light narrow presentation and persisted name after a native
renderer reload. It also retains the original concurrent typing, exact file saving,
media/metadata/discussions, independent undo and outside-file recovery checks.
These tests use two separate Electron processes through the original authenticated
Host. No renderer page errors were recorded.

Five run-04 screenshots were inspected: native peer selection, settled native
Chinese/light roster, Markdown source selection, Markdown live selection and
Markdown read-only roster. The native corpus intentionally includes missing media
and an unavailable provider; its fallback notices are expected, not media-playback
qualification. This checkpoint does not replace the actual-media evidence in 323.
All private desktop launchers are terminal and no owned private desktop remains.
No inference or daily-profile changes occurred.

Failed runs remain available. The first combined run caught missing initial-roster
state that unnecessarily changed a clean native snapshot; build 02 returns it on
join. Run 01's new native selection fixture hit annotated text and opened the
comment panel; the corrected fixture selects an unannotated passage and verifies
the real local DOM selection first. Run 03's clipboard check omitted the await
required by the installed Electron clipboard API; the corrected fixture passes
scenario types before run 04. An initial locale insertion syntax error was caught
by the runtime build before desktop acceptance and corrected in the dictionary.
No failed run is counted as complete acceptance.

Remaining A09 work includes authenticated personal identities and document-scoped
invitations/roles/revocation, structural/cross-format proposals during live editing,
and wider offline/restart, embedded-content cursor, accessibility, network and scale
qualification. No complete Notion/Obsidian or three-layer parity is claimed.
