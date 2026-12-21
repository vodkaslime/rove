# Local document media

Date: 2026-12-11. Part of the [complete editor program](199-document-editor-program.md).
This extends the existing document attachment transport and retained editor
lifetime. It does not introduce a new runtime, filesystem, PDF engine or storage
database.

## User behavior

Audio and video blocks render ordinary playback controls with the attachment name
and optional caption. Their contextual details dialog edits the name, caption,
player visibility and video width. Replacement uploads remain staged until Apply;
closing the dialog preserves the original block. Applied changes use ordinary
editor transactions and undo/redo. A stale dialog refuses to replace a block that
has changed since it opened. File-type checks fall back to known extensions when
the operating system supplies no useful MIME type.

The PDF slash suggestion inserts the existing file block. Its Add file action
uses BlockNote's original file panel and Rove's existing upload handler. Local
file cards open the original Harness resource reader through sidebarRight and a
canonical session/root file address. PDFs therefore open in the existing reader,
not a second inline PDF engine. The optional service injection is removed with
its original Cordis scope. The editor module does not call a native window API.

Save attachment copy uses the resolved attachment bytes and the visible filename.
The ordinary download flow remains independent of the document's canonical local
asset. Missing, unreadable or unsupported media exposes an error and retry.
Restoring a missing local file and retrying obtains new bytes rather than reusing
a failed resource.

## Persistence and resource ownership

Canonical blocks retain the upstream audio/video/file schemas, file acceptance,
parsing and external serialization. Presentation controls and temporary Blob URLs
are not document data. Document references remain `rove-asset:` URLs pointing at
content-addressed files under `Notes/assets`. Captions and media presentation
preferences participate in ordinary autosave, copy, move and restart behavior.

DocumentResources leases local Blob URLs to mounted media views. Concurrent users
of the same reference share a read and URL. Offscreen players release their lease
unless playing; the final release revokes the URL. The media element retains its
height and known video aspect ratio after clearing the source and unloading the
decoder, so releasing bytes does not collapse the page. Refresh can coexist with an
older leased player. Closing a view during an unfinished read cancels publication.
Changing or hiding the player clears its playback-retention state. Existing image
resolvers pin URLs until the document session is disposed.

Original private RPC carries chunks of at most 512 KiB, with the existing 256 MiB
attachment limit. Host reads check the file version before/after each read;
Client assembly checks matching versions and total byte counts across chunks.
An attachment changed during reading cannot silently become a mixed Blob. MIME
fallback covers common local formats; support for actual codecs still depends on
the bundled browser.

The owned renderer CSP explicitly allows `media-src 'self' blob:`. The prior
fallback to `default-src 'self'` rejected local playback. Other source directives
are unchanged; this does not add a network embedding policy.

## Qualification

The Linux desktop journey uses a temporary profile/workspace and no inference.
It uploads actual WAV, VP8 WebM, PDF and text bytes through the original handler,
including PDF slash insertion and the real editor upload input. It checks finite
media durations, advancing playback time, decoded video pixels, two rendered PDF
page colors and the exact bytes of an Electron download.

It also exercises captions, video width and hiding/restoring a player, staged
replacement cancellation, applied replacement and keyboard undo/redo. It compares
asset bytes after note movement/duplication, restarts and replays, removes an audio
asset, restores it and retries successfully. EN/dark and ZH/light/narrow screenshots
are captured, with page/console errors and unexpected model requests rejected.
The final long-document journey also scrolls both players offscreen, verifies
source removal and retained dimensions, reloads them, and checks that playing
audio continues offscreen until paused, then releases its source.

The four new resource tests cover sharing, exact assembled bytes, final release,
refresh alongside an old lease, cancellation during reading, cross-chunk changes,
image pinning, session disposal, URL validation and MIME fallback. Run records
and broader regression results belong to the program ledger.

Initial failures remain recorded: desktop attempt 01 found the CSP defect;
attempt 02 reached real playback but waited for an offscreen download link whose
resource had correctly been released. The test now scrolls to its file card before
using the loaded link. Attempts 03 and 04 pass; 04 includes the additional insertion,
replacement and presentation interactions. Explicit renderer/schema return types
also resolve the declaration-portability errors from the first implementation.
Attempt 05 runs the additional offscreen assertions against the preceding build
and fails because an offscreen player retains its source. Attempt 06 passes after
preserving media geometry and explicitly unloading the decoder when releasing
the source. This qualifies local visibility/reload behavior; it does not resolve
general D18 restart/layout restoration.

## Remaining program work

- OS default-application open/reveal, an attachment browser, safe history-aware
  cleanup, missing-file relinking and portable exports remain incomplete.
- This journey does not qualify native file-manager drag/drop, every codec,
  remote-workspace multimedia or external URL embeds.
- Media assembles a complete in-memory Blob before playback. Long media and
  media-heavy notes need performance/memory qualification and further delivery
  work; chunked RPC is not streaming playback.
- Reading-position restoration across late media layout changes remains D18 work.
- Shared local resource leases do not implement cross-device sync or collaboration.

The full three-layer goal remains active. No daily desktop settings, frozen release
inputs, managed runtime preparation or model-provider selection changed.
