# Sustained mixed-media writing

Status: qualified within the declared Linux corpus and build boundaries.

This is the remaining bounded performance qualification from spec 392. It does
not add features or change the original forty requirements. The Linux desktop
corpus combines native and ordinary Markdown writing with local PNG images,
WAV audio, VP8 video and inline PDF pages. Real file saves, undo/redo, document
switching, restart and module disposal remain part of the measurement.

The test uses at least eight alternating cycles over at least three minutes,
with 120 prose passages and thirty media references per format. It records
keydown-to-two-animation-frame latency, whole-desktop process-tree PSS/private
memory, renderer heap and owned Blob URL/worker counts. Memory sampling and
explicit GC happen outside the input measurement. Generated media is local;
no network service or model is involved. FFmpeg is a test-fixture dependency.

Acceptance for this corpus is input p95 below 100 ms in each format, exact saved
content and attachment hashes, readable/rendered media, and no retained editor
Blob URLs or active players after module disposal. After warmup, process PSS
growth must remain below 192 MiB or 25% of the warmed observation, whichever is
larger; renderer retained-heap growth is bounded at 64 MiB. These are declared
test bounds, not claims of unlimited documents or hours-long leak freedom.

Final measurements, failures, source boundaries and screenshots will be recorded
after execution. Software rendering on this Linux machine cannot qualify every
GPU, operating system, codec, physical input device or assistive technology.

## Investigation so far

The initial fixture used unsupported asset paths; those were corrected to the
existing SHA-256 managed-attachment layout. Two later runs stopped while the test
tried to reveal a virtualized Markdown PDF node. Reacquiring the actual widget
and retrying the whole scroll/readiness operation lets the next run complete all
fifteen alternating cycles in 180.3 seconds. These were test corrections, not
changes to PDF rendering or attachment ownership.

Regression 05 on build 09 records native input p95 of 39.1 ms and Markdown p95 of
35.5 ms, with 620 key samples per format. Exact saves and undo/redo pass throughout
the measured cycles. The warmed whole-process PSS increases by 333,476 KiB,
exceeding its unchanged 294,953.75 KiB bound; retained renderer heap increases by
3,963,608 bytes. This run is **not accepted**. Its subsequent disable action times
out because the test still targets the old standalone button rather than the
existing Manage menu, so it does not establish resource release or restart.

Builds 08–10 produce the same 1,192 compiled outputs as accessibility build 03.
Build 10 corrects that test action and adds optional Chromium memory-infra dumps
for diagnosis. A traced run is diagnostic evidence, not a performance acceptance
run: tracing itself can change memory and timing. The original runtime, PDF
algorithms, attachment owners and acceptance bounds remain unchanged.

Regression 06 reaches disposal with zero tracked URLs/workers and no media nodes,
but its long-lived tracing session fails while exporting. Regression 07 uses
separate completed memory-infra snapshots. It fails the original PSS bound after
182.3 seconds and fifteen cycles: 320,160 KiB growth against 302,833.75 KiB.
Renderer image-raster cache grows from about 102 MiB at cycle 2 to 330 MiB at
cycle 14; its entries are unlocked. Main-renderer scripts and retained JS heap
do not show comparable growth. The compiled product remains unchanged through
build 11. This evidence identifies avoidable repeated image decoding/cache churn,
not a demonstrated leak of PDF workers or JavaScript document objects.

A build-12 attempt retaining only native image requests does not close the gap:
regression 08 still grows by 364,131 KiB against a 293,528.5 KiB bound over sixteen
cycles. The current change therefore addresses leased image requests too, inside
each existing `DocumentResources` owner. It keeps at most 32 idle requests within
32 MiB of estimated decoded pixels plus original bytes. Active players and the
existing pinned native resolver retain their original ownership. Reuse first
checks the original file version through its existing resource request; a changed
file loads fresh bytes. Invalidation, eviction, interrupted checks and module
disposal clear the image request and revoke its URL. No PDF/runtime replacement,
forced memory-pressure command or relaxed measurement threshold is used.

## Measured result

Build 14 fixes leased image reuse and freshness. Regression 09 meets the original
latency/memory/disposal bounds, then fails a restart selector that matches both
the outer block and inner container. Build 15 changes only that test, selecting
the actual inline paragraph and checking media again after restart. Its 1,192
compiled outputs are identical to build 14.

Regression 10 on build 15 passes the complete workflow without memory tracing.
It completes fifteen cycles in 181.0 seconds, with 620 input samples per format.

| Measurement | Observed | Original acceptance bound |
| --- | --- | --- |
| Native input p95 | 39.3 ms | Below 100 ms |
| Markdown input p95 | 35.2 ms | Below 100 ms |
| Whole-desktop PSS growth after cycle-2 warmup | 211.7 MiB | Below 285.0 MiB for this warmed sample |
| Retained renderer heap growth | 3.77 MiB | Below 64 MiB |
| Tracked URLs/workers after module disable | 0 / 0 | 0 / 0 |
| Media/PDF nodes after module disable | 0 | 0 |
| Attachment hashes checked after restart | 15 identical originals | Every distinct asset |

Every measured cycle verifies decoded images, rendered PDF pixels, actual muted
audio/video playback, exact edited-file content and undo/redo. Re-enabling the
module and restarting the application retain the edited native passage and exact
Markdown file; the restarted media renders/plays again. There are no recorded
page/console errors or model requests. The final restart screenshot has been
inspected. The memory bound is **not** proof of a plateau: PSS still grows during
this bounded session, and the browser's discardable caches do not immediately
return to the startup baseline after module disable.

The resource tests cover repeated image reuse, original-file version changes,
pixel-budget eviction, active leases, oversized images, explicit invalidation,
interrupted reuse checks and full disposal. All nine resource cases pass. Final
desktop regression 11 passes all eleven affected workflows across six files:
document writing, media, portability, rich-image interactions, native image
details and Markdown image authoring. Both primary and private-suggestion image
journeys pass. All ten original engineering checks and the additional focused
accessibility/sustained-media type check pass. Actual screenshots include native
media/PDF, independent exported HTML and Chinese/light narrow image settings.
The complete program's remaining logic-suite result is recorded separately in
[396](396-editor-program-acceptance.md).
