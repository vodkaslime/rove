# Native media fixtures

`motion.webm` is an original 12-second, 320×180 VP9 test pattern. It contains no
third-party content. It is checked in so tests need no external media software.
`motion.mp4` contains the same pattern encoded as H.264. `tone.mp3` and `tone.m4a`
are original eight-second 220 Hz sine waves encoded as MP3 and AAC.

The fixture was generated once with:

```sh
ffmpeg -f lavfi -i 'testsrc2=size=320x180:rate=15:duration=12' -an \
  -c:v libvpx-vp9 -b:v 120k motion.webm
ffmpeg -i motion.webm -c:v libopenh264 -b:v 120k -movflags +faststart motion.mp4
ffmpeg -f lavfi -i 'sine=frequency=220:duration=8' -c:a libmp3lame -b:a 48k tone.mp3
ffmpeg -f lavfi -i 'sine=frequency=220:duration=8' -c:a aac -b:a 48k tone.m4a
```

PCM audio is synthesized in `tests/media-fixtures.ts`. FFmpeg is neither a test
execution dependency nor a product runtime dependency.
