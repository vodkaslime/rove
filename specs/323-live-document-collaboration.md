# Live document collaboration

Status: implementation in progress. Advance the original A09 requirement without
declaring the Markdown path, a transport test or trusted workspace access to be
complete collaboration. Native block editing now has an implemented path alongside
Markdown. Independently authenticated sharing roles, presence, reconnect/recovery
and complete acceptance remain part of this increment and the full three-layer
program.

Baseline multi-pane editing shared one Client's transactions. Separate Clients
exchanged saved files and reviewed competing changes. Add concurrent editing
through the original Host, module RPC, authenticated connection, filesystem,
history and Client buffer owners. Use mature CodeMirror/ProseMirror collaboration
primitives, not a custom transformation algorithm or replacement runtime.

The first implementation path uses CodeMirror's central-authority protocol for
ordinary Markdown. The authoritative collaborative text preserves exact file
characters, including BOM and mixed line endings; UI offsets remain with the
existing source editor. Confirm changes only after original guarded file saving
succeeds. Preserve independent undo, concurrent inserts/deletes, lost-response
retries and unsent writing. Outside file mutations stop stale publication and
remain available through original comparison/recovery.

Module-owned participant handles must stop admitting work on Disable, drain
accepted writes and release membership. Room epochs prevent stale updates after
retirement/restart. Bound document, message, participant and replay-history memory;
expired history requires explicit resumption with the local draft retained.
Read-only participants cannot submit changes. Original filesystem policy remains
authoritative. Existing authenticated workspace connections are trusted full
workspace access, not document-scoped invitation/access control.

Complete delivery requires actual independent networked desktop Clients, clear
join/leave and connection state, native and Markdown authoring, mapped selections
and undo, media/metadata behavior, presence, private recovery, authenticated
read/write sharing and revocation, restart/offline/error paths, and the existing
terminal/module, locale, API and Slot gates. No UI or parity claim follows from
an isolated authority implementation. Private profiles only; no model inference.


## Implemented Markdown slice

The editor's existing document actions expose **Live editing** for saved Markdown
files. Each independent Client explicitly joins as a writer or chooses **Follow
live changes**. The compact existing drawer shows connection state, retry and leave;
a status link opens it again. This uses existing workspace access and does not
create a guest invitation or public link. Source and live Markdown presentation
continue to use the original CodeMirror editor, source offsets, panes and recovery.

The original workspace write queue now owns one ephemeral authority across module
instances. Module-owned participant handles use the original JSON RPC. Stock
`@codemirror/collab` 6.1.1 owns central rebasing and duplicate-update handling.
Durable acknowledgement follows the original versioned filesystem/history save.
Polling does not invalidate document indexes. Participant identifiers and tokens
are ephemeral; neither is a document-level access policy.

The wire replica preserves raw BOM, Unicode and mixed line endings; the original
visible editor remains LF-normalized. Position-aware projections retain ordinary
selection/history mappings. Exact-source undo additionally rebases stored raw
restoration using CodeMirror's diff/change primitives after peer edits, accepting
it only when it agrees with the original undo owner's visible result. Independent
undo preserves peer writing. Boundary insertion order remains CodeMirror's policy.

There is one exchange in flight per source buffer. Local typing keeps its original
private draft while updates await confirmation. An error pauses automatic exchange;
explicit retry preserves sequence identity, including a lost acknowledgment. Leaving
an uncertain session retains the draft and uses the original file comparison before
ordinary whole-file saving. Outside edits retire the old room epoch; after explicit
review, a new session can start without waiting for stale peers. A Host restart or
expired replay window requires review/rejoining, not silent draft replacement.

Limits are 1 MiB UTF-8 source, 2 MiB submitted update batches, 64 updates per request,
256 updates per response, 4,096 retained updates/8 MiB per room, 64 rooms and 32
participants per room. Inactive membership expires after five minutes when another
operation runs. Disable stops new admission, drains a publication already started
and releases its participant handles. Read-only followers cannot send updates and
remain read-only through view switches. The filesystem policy still governs writes.

Moves, destructive transfers, Save As and tab replacement/closure require leaving
an active session. Collaboration currently saves while joined even if ordinary
manual saving is selected; leaving restores that ordinary preference. Attachments
continue through existing imports and source transactions. This slice does not
claim simultaneous structural native-block or arbitrary cross-format operations.

## Markdown acceptance boundary

Evidence uses the `live-editing-*` prefix. Build 02 is the recorded Markdown
checkpoint boundary; its validation record enumerates exact checks,
source hashes, outputs and desktop runs. All testing uses private profiles and
workspaces and performs no model inference or daily-configuration changes.

The Markdown checkpoint is `.artifacts/live-editing-markdown-validation.json`:
62 distinct logic/Host cases pass across the final-source regression and expanded
collaboration suite. Final Host/renderer/scenario types and original Harness,
shell, API, Slot and locale gates pass; the locale gate covers 2,982 messages.
All four build-02 desktop workflows pass in run 03: the independent authenticated
two-desktop journey, editor appearance, Markdown autosave/restart, and outside-file
changes/conflict/copy/module-stop recovery. The new journey verifies concurrent
writing, automatic exact-file saving, independent undo/redo, read-only following
and explicit outside-file review followed by a fresh room epoch. Dark reader and
reviewed-writer screenshots were inspected. All 286 recorded inputs and 862 outputs
match build 02; three desktop launchers are terminal and no owned process remains.
The Markdown checkpoint does not qualify disconnected collaborative drafts across
a Host restart or add document-scoped access control.

Retained failures include the deleted-LF undo regression before its source fix;
an initial desktop fixture using the obsolete top-level connection entry; and a
second fixture incorrectly expecting an outside edit to bypass the required file
comparison. The corrected journey performs that comparison through visible controls.
The expanded whole-range undo fixture also retains its initial incorrect assumption
about concurrent boundary order; the corrected assertion preserves both peer passages
and exact original bytes while respecting CodeMirror's ordering.

## Still required for this increment and A09

- Structural and cross-format proposals during live editing. Existing whole-document
  replacement operations require leaving the live session first.
- Online identities, mapped peer selections/cursors and understandable presence.
- Document-scoped authenticated invitation, read/write roles and revocation. Existing
  trusted workspace credentials and a self-selected read-only participant are not this.
- Further native/Markdown mixed-content, reconnect, process-restart and lifecycle
  desktop qualification, including disconnected edits across restart and large histories.

This specification, A09 and the complete three-layer program remain incomplete.

## Native schema prerequisites

Installed BlockNote 0.57.1 can create its default editor headlessly in Node and
exposes the maintained ProseMirror schema. A local read-only probe confirmed that
default paragraphs, tables, media, containers and marks load without a browser.
That initial probe alone did not qualify Rove's custom schema or native collaboration.

Native integration shares the existing declarative block/inline configurations
between React presentation and a headless schema factory. Columns, file preview,
image alt text, callouts, formulas, web cards and preserved-provider payloads must
not acquire divergent Host definitions. Canonical block conversion/archive and
comment-anchor owners remain shared without pulling React/CSS into the Host.
Schema parity and round-trip tests precede ProseMirror step acceptance. Native
title/properties/discussion metadata have an explicit versioned path alongside
steps rather than silent whole-file replacement.

## Native block continuation

The original native document actions now offer the same explicit live editing and
read-only following controls. One session belongs to each original document buffer,
not a mounted canvas. Native title, properties, discussion metadata and maintained
ProseMirror steps use the original authenticated module RPC and workspace write
queue. Durable acknowledgement follows the existing guarded document save and
history. There is no new document format, synchronization service or runtime.

Shared declarative block and inline configurations now serve both the original
React presentation and a lazy headless BlockNote schema. Original block conversion,
opaque-field archives and comment anchors also have shared owners. Native rooms
load that schema only when native collaboration is requested. Unavailable provider
blocks retain their original payloads; image alt text, file preview settings,
columns, formulas, inline formulas, web cards and comments remain representable.

The maintained `prosemirror-collab` 1.3.1 plugin owns pending steps and rebasing in
a wire replica. Original visible editors retain selection and undo. Delivery copies
ProseMirror mirror maps and rebase counts, including across independently created
schemas in another pane. Local pane transactions enter the same wire participant;
remote delivery does not rebuild editors or their histories. Opening an already
joined document must not replace its state with a whole-file snapshot.

An immutable metadata batch and receipt survive a lost response. When that receipt
is accepted, its exact value becomes the local merge baseline, preserving edits
made while the response was uncertain. Independent metadata changes use the
original document merge; ambiguous changes retain the local draft and pause for
review. Thread anchors are derived from collaborative marks rather than merged as
independently edited numeric properties. Newly posted discussions and their marks
are published together. Original local comment attribution is not an authenticated
remote identity.

The confirmed canonical archive is separate from the current draft archive.
Pending upload receipts must remain private and dirty while peer steps arrive;
they cannot make a draft appear durably saved. The original upload owner continues
to import actual media and retain recoverable receipts. Existing source/proposal,
restore, move, transfer, copy and close operations that replace canonical content
require leaving live editing first. They keep their ordinary owners and behavior
after leaving. Ordinary metadata controls and native block editing stay available
to writers. Followers retain original read-only presentation and mutation guards.

Native authority bounds are sixteen rooms, thirty-two participants per room,
five-minute idle membership expiry, sixty-four submitted steps and two MiB per
request, up to 256 returned steps per page, and 4,096 retained steps/eight MiB of
replay history. Original native documents remain subject to the sixteen MiB
canonical limit. Responses carry the current document metadata in addition to
steps. Step versions and metadata receipts are distinct: a metadata-only save does
not pretend to add a ProseMirror step. Outside file changes retire the room epoch;
leaving an uncertain session retains the draft for the original comparison flow.

## Native acceptance boundary

The native checkpoint is `.artifacts/live-blocks-native-validation.json`.
Build 16 is the final recorded product boundary: all 301 input hashes and 881
compiled outputs match. All seventy selected logic/Host cases pass in the build-15
run on unchanged logic/Host source. The only product-source change between builds
15 and 16 is the native canvas banner: a read-only follower sees **Following live
changes** without a misleading **Edit document** button. Final renderer, Host and
scenario types and original Harness, shell, API, Slot and locale gates pass; the
locale gate covers 2,987 messages and the Slot gate covers 73 contracts.

Eleven distinct Linux desktop workflows have passing evidence. Run 56 on build 15
passes ten workflows covering rich-image actions/remounts, actual media, ordinary
reading, discussions, shared panes, four writing workflows and independent
Markdown collaboration. Run 57 on final build 16 passes the native collaboration,
rich-image and ordinary-reading workflows. These are separate build boundaries;
the broad ten-workflow run was not repeated after the banner-only change.

The native journey uses two independently launched Electron processes connected
through the original authenticated workspace Host. It compares actual mounted and
headless schemas; verifies concurrent typing, original local-file publication,
independent undo/redo, opaque block preservation, image replacement and exact asset
bytes, title changes, new anchored discussions, second-pane edits, per-pane undo
and read-only following. A follower has neither an Edit document button nor active
image resize handles. No renderer page errors were recorded. Ordinary reading
still supports returning to editing. The rich-image journey verifies actual pointer
resizing, persisted alt text and width, unrelated-block preservation, remounting,
hover exit and new autosaved writing after the last rich block.

Three final-build screenshots were inspected: native writer, native reader and
writing after rich blocks. Native formulas and Mermaid SVGs are awaited before
capture. The rich corpus intentionally includes missing audio/video/PDF resources
and an unavailable custom provider; their visible fallbacks are expected. Actual
playback and file bytes have separate passing media-workflow evidence. Screenshots
are supplemental; they do not establish complete visual or accessibility parity.
All accepted desktop launchers are terminal and no owned private desktop remains.
Private profiles/workspaces only; no inference or daily-configuration changes.

Qualification reproduced two independent upstream lifecycle defects. A retained
editor mounted read-only and remounted editable could lose its trailing insertion
decoration. The existing Core patch refreshes that extension's transient metadata
on mount, without changing content, selection or history. Image resize-handle DOM
mutations on hover could invalidate Chromium node selection between non-text
blocks, even with a default schema and a plain external button. CSS hover/active
visibility now avoids those mutations; the original resize owner retains actual
gestures, guarded width publication and listener disposal. The patch and its
upstream-source changes are documented in `THIRD_PARTY_NOTICES.md`.

Failed and diagnostic runs are retained. Run 54 on build 13 passes six ordinary
media/reading/writing workflows but fails rich-image actions and native collaboration.
Build 14's local-variable shadowing was caught in review before desktop acceptance;
build 15 corrects it. Run 55 then passes native collaboration but catches an obsolete
rich-image fixture name for the maximize toggle. The corrected fixture uses its
actual accessible name and pressed state; runs 56/57 pass without injected DOM or
selection workarounds. Earlier ProseMirror downgrade and native-selection experiments
remain diagnostic artifacts only. This checkpoint is partial A09 delivery; online
presence, authenticated document permissions, structural/cross-format proposals and
broader recovery/scale acceptance remain open. It does not complete A09 or any
program layer.


## Presence continuation

[People and selections in live documents](324-live-document-presence.md) subsequently
adds session rosters, persistent display names and mapped native/Markdown selections.
Its independent acceptance boundary is recorded there. Authenticated personal
identities, document-scoped access, structural/cross-format proposals and broader
recovery/scale acceptance remain open; display labels are not authentication.
