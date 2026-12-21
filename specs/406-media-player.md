# Native, composable media player

Status: implemented in the source desktop; portable CI qualification remains platform-owned.

## Product contract

Media player is an optional, installed Rove module. Its TypeScript implementation
uses Electron/Chromium audio and video playback. Rove's package is sufficient;
VLC, mpv, an FFmpeg executable, codec downloads and local inference are not
runtime requirements. Unsupported codecs produce a useful error, never an
implicit installation or transcoding job.

One content-first view contains the current media and compact playback controls.
Queue, subtitles, bookmarks and settings are contextual panels, not permanent
application navigation. Dark/light themes, English/Chinese, narrow panes, focus
and keyboard operation belong to the acceptance criteria.

Required behavior:

- Open multiple local audio/video files with the native file chooser or drag and
  drop; accept direct HTTP(S) media URLs. Preserve originals without copying
  ordinary local files into the application profile.
- Play/pause, scrub, skip, previous/next, volume/mute, speed, fit, fullscreen and
  picture-in-picture where the native engine provides it. Keyboard controls are
  scoped to the player and never consume text-entry or another module's keys.
- Persistent queue, reorder/remove/clear, shuffle, repeat off/one/all, playback
  positions and explicit A–B looping. Restart restores selection paused.
- Load SRT/WebVTT subtitles, toggle them, adjust their offset and size, search
  their text and jump to a cue. No generated transcript is claimed without one.
- Add named time/segment bookmarks and reopen them through current/global search.
  Missing files, unsupported media, failed reads and stale references remain
  recoverable without deleting user data.
- Save an explicitly chosen moment/segment to Memos, with a return-to-source
  action. Provide an editor module block with a readable retained fallback and
  a media/time reference. Nothing is saved to Memos merely by typing.
- Publish discoverable playback, queue, bookmark and preference capabilities for
  other modules. Contribute Agent tools only while enabled; return observed
  playback results rather than claiming a queued command completed.
- Show a compact now-playing control when playback continues outside the main
  view. Disabling stops every owned player and withdraws tools, search, blocks,
  controls and streams. Re-enabling preserves saved data but does not auto-play.

## Existing owners

Use original Cordis Host/Client runners, service scopes and disposal; Harness
Tools, Settings, Client Store, Storage Domain, filesystem, attachments, Connection
Fetch routes and the existing native Host carrier. Do not add a transport or
plugin runtime. The thin installed source remains reviewable/customizable and
exportable through Modules.

The Host owns durable source identities, queues, bookmarks, subtitle data and
stream access. A connected Client owns the actual HTMLMediaElement. Commands
carry a player identity and acknowledge their result over original module RPC;
multiple windows must not silently control each other. Preferences use the
original Settings schema and revision guards.

Local media is served through a module-owned route on the existing connection
with bounded range reads, cancellation and active-lease checks. A request contains
an observed media identity, never an arbitrary unvalidated filesystem path.
File/version changes and incomplete reads fail honestly. Large videos must not
be concatenated into a full renderer Blob or sent as base64 RPC messages.

## Verification

Verify range/HEAD/error/cancellation behavior and actual audio/video decoding,
time progression and seeking in the desktop. Exercise restart, disposal,
subtitles, queue ordering, settings, isolated windows and module composition.
Test original Agent registration and at least one approved cloud control journey.
No local model is used. Capture and inspect real dark/light and narrow screenshots.
Track OS/codec qualifications explicitly; a capability probe alone is not proof
of playback. The existing native platform CI should exercise portable contracts.

Linux source desktop evidence is recorded in `.artifacts/media-player-final` and
`.artifacts/media-player-cloud-final`. It includes actual WAV, MP3, AAC, WebM/VP9
and MP4/H.264 decoding, time progression, seeking, subtitles, loops, queue modes,
background audio, picture-in-picture when exposed, restart, direct HTTP playback,
editor and Memos composition, global search, explicit memo submission, error
recovery, module disable/re-enable and two-window isolation. The approved
Responses cloud journey completes `media_state`, `media_list`, `media_configure`,
`media_control` and `media_bookmark`, and observes the native paused/4-second/
1.25x/muted result. The existing macOS/Windows workflow now runs the portable
media scenario; its codec matrix remains subject to CI's native Electron result.
Container extensions alone are never treated as proof of a codec.
