# Continue private writing offline

Status: scoped Linux implementation verified. Part of A09; all forty requirements
and complete three-layer acceptance remain open.

Recipients can continue editing a retained recovery record or a saved reading
copy without an invitation or network connection, including after browser
shutdown. The original native/Markdown editor, undo, media controls, Store
recovery and exclusive browser ownership remain authoritative. A private-draft
mode suppresses Host saving in the original native buffer; it never reports
owner persistence or clears dirty recovery. Online recipient buffers save only
through their original live session, preventing a manual Host-save timer from
racing reviewed media publication. Markdown uses its existing manual file-saving
mode while original Store persistence remains automatic.

Opening an existing recovery record preserves its current writing, merge base,
source/comment drafts and pending receipts. An immutable reading copy is a seed
only when no retained writing exists. Unsupported/damaged recovery remains
downloadable and must not be overwritten. New media is persisted as browser
Blobs before the original upload receipt resolves; original attachment intake
then inserts it and retains its usual undo/retry behavior.
Admission retains cached original files alongside the private files under the
exclusive browser owner. Removing the separate reading snapshot cannot remove
those bytes. Only newly created, referenced private files are uploaded during
accepted review; retained original files do not acquire fresh owner permissions.

Reading copies now retain an optional actual merge base. Source capture uses
the original raw draft, preserving BOM and newline bytes instead of the normalized
editor display. Older copies without a base require explicit whole-version
selection before reconnecting; their content must never be treated as an
acknowledged owner version.

Reconnecting requires the same invitation identity and existing server role.
The user reviews current owner content through the original merge interfaces.
Only accepting the review uploads referenced private media and publishes changes
through the original collaboration authority. Failed/revoked/read-only access
leaves the private draft available; no bearer or synthetic permission is stored.
Returning to intake and reopening the invitation is an acceptable transition
provided drafts, media and ownership remain intact.

## Verification boundary

Final product build 146 contains 741 matching base inputs and 1,185 matching
compiled outputs. The separate final inventory records the browser fixtures,
sharing-fixture correction, documentation and overlapping inputs. Product inputs
and outputs did not change after that build.

- 57 affected domain cases pass in `recipient-offline-editing-domain-05.log`:
  original native/source persistence, raw source, legacy recovery, source/comment
  retention, unsupported data, denied writes, unbased review and shared reopening.
- All 13 distinct browser workflows pass together in run 06 on build 145.
  Build 146 subsequently retains original cached media for private writing.
  Four affected cold editing/reading workflows pass in run 07; the two private
  editing workflows pass again in run 08, strengthening native attachment retry
  to reuse the failed block instead of inserting a second block.
- Each final private workflow actually shuts down and restarts Chrome three
  times with the owner listener stopped. It verifies typing, bold formatting,
  undo/redo, storage migration, exact private binaries, original media after
  reading-copy deletion, owner-file isolation, same-profile ownership, denied
  text/binary persistence and retry, reader restrictions, reviewed peer merging,
  slow new-file publication and continued private writing after revocation.
  Markdown snapshot/download bytes are compared to the original owner file,
  including BOM and CRLF; comparisons are not merely snapshot-to-snapshot.
- Recipient and sharing types pass in `recipient-offline-editing-types-07.log`
  and `recipient-offline-editing-sharing-types-01.log`. All ten engineering
  checks pass in `continuous-presentation-gates-97.json`.
- Original desktop media upload/playback/PDF/copy/move/restart passes in run 173.
  Both native/Markdown desktop sharing and module/app lifecycle workflows pass
  in normally completed run 175 on build 146. The sharing fixture now waits for
  asynchronous Disable and bounded listener closure before re-enabling.
- English/dark, Chinese/light narrow, reviewed-publication, offline media and
  desktop screenshots were inspected. Exact selected paths and hashes are in
  `.artifacts/recipient-offline-editing-progress.json`. Forty-four prior receipts
  and 632 preceding artifact files remain unchanged.

Earlier failures remain retained. Unit run 01 exposed unwanted private file
observation plus fixture teardown ordering. Browser runs 01–03 exposed fixture
assumptions and the missing native Ctrl+S retry; run 05 exposed a fixture that
selected a file without first choosing its retry target. Desktop run 173 raced
the asynchronous Disable click. Run 174's inner tests passed but its outer
launcher exited 143; its preserved evidence was restored and its interruption
is recorded separately, not relabeled as a normally completed run.

## Remaining work

Downloaded recovery-file import and private-file cleanup are not implemented.
Cold private image/file intake and retained reading audio/video/PDF are verified;
complete interrupted-media handling, arbitrary source-folder attachment placement,
physical devices, other platforms, accessibility and sustained-use acceptance
remain open. Named invitation grants are not verified personal accounts. Browser
storage can be cleared or evicted. This scoped increment does not complete A09,
any layer, or the full product goal.
