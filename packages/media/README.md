# Media player

An optional built-in Rove module for audio, video and reusable moments. Enable
**Media player** in Modules and choose **Open view**. No model is needed to use it.

Open local files or drop them into the player. The URL action accepts direct
HTTP(S) audio/video resources, not streaming-site pages. Local files remain in
their original location. Queues, positions, bookmarks and subtitles are saved;
restarting or re-enabling restores playback paused.

The player includes seeking, speed, volume, mute, skip, queue ordering, shuffle,
repeat and A–B loops. Video supports fit/fill, fullscreen and native picture in
picture where available. SRT/WebVTT subtitles have track selection, timing offset,
size, search and cue navigation. Space/K toggles playback; arrows/J/L skip; M
mutes and F toggles fullscreen. These keys apply inside the player, excluding
text fields. Ctrl/Cmd+F uses Rove's current-view search; global search also finds
media, bookmarks and subtitle text.

Audio can keep playing while another view is open, with compact status controls.
The module's settings can turn that off. Disabling the module stops playback and
removes its controls, search contributions and Agent tools.

## Composition

- **Memos:** explicitly save a time or segment and a thought. Open its source to
  return to that media. Canceling the form saves nothing.
- **Text editor:** insert a **Media moment** block from the block menu. The block
  keeps a readable summary and stable reference when the player is disabled.
- **Agent:** the enabled module contributes `media_state`, `media_list`,
  `media_open`, `media_control`, `media_queue`, `media_configure`,
  `media_bookmark` and `media_subtitles`. Control tools wait for the native
  player's acknowledgement. They do not claim to understand unheard audio or
  generate transcripts. Multiple connected players require an explicit identity.
- **Other modules:** inspect Host `MediaPlayer.contract` and Client
  `RoveMedia.contract` through the original Cordis inspection service. Consume
  `roveMedia` and `roveMediaUi` through normal injection and owned effects.
  Preferences use the original Settings namespace `rove-media-player`, including
  revision checks. Do not enable disabled dependencies automatically.

References contain `{root, mediaId, title, start, end}`. Times use seconds; `end`
is `null` for a single moment. Removing an item from the queue retains its library
identity, so saved references continue to work. Paths are local to their source
workspace; sharing a reference does not bundle the media file.
The copy action includes a local `rove-media:` URI. It is not an OS-registered
deep link: other applications may display it as text. Use Media moment blocks
for playable references inside the editor, and the source action inside Memos.

## Native implementation

The UI and orchestration are TypeScript/React. Electron's Chromium media engine
performs decoding through `HTMLVideoElement` (also used for audio). Users need
neither VLC/mpv nor an FFmpeg executable, system codec installation, WASM decoder
or local model. This is not a TypeScript reimplementation of codec algorithms.

Supported codecs follow the bundled Electron engine and platform. Container
extensions do not guarantee playback. Unsupported/corrupt files report an error;
there is no hidden codec download or transcoding fallback. HEVC, DRM, optical
media and arbitrary streaming-site integrations are outside this module.

Original Harness Storage Domain, Settings, filesystem, Tools and Connection own
persistence and transport. Local media streams use bounded 256 KiB byte ranges,
HEAD, cancellation and active-lease checks over the existing native Host
carrier. They never load a large file into a renderer Blob or base64 RPC payload.
Remote file selections use the existing upload service when no local Host path
is available, so its existing transfer limits apply.

## Verification

```sh
pnpm desktop:build
pnpm --filter @rove/media test
pnpm --filter @rove/media typecheck
pnpm exec tsc -p tests/tsconfig.media.json
pnpm exec playwright test --config tests/desktop.config.ts tests/media-desktop.spec.ts
```

The desktop test decodes real PCM/MP3/AAC audio and VP9/H.264 video, checks time progression
and frames, and exercises persistence, controls, errors and module composition.
The native platform workflow runs it on macOS and Windows; those CI results must
be reviewed before claiming qualification on those platforms. The approved cloud
journey is `tests/real-model/media.live.ts`; use the existing
[real-model setup](../../tests/real-model/README.md).
