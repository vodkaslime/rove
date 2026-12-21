# Offline reading copies with shared media

Status: implemented with scoped Linux verification. Part of A09; the three-layer
program remains incomplete.

Recipients can save a reading copy of their currently displayed document and
all currently authorized attachments in this browser, then reopen it after a
browser restart with the owner offline. Native document data and exact Markdown
source remain downloadable. The existing BlockNote preview, Markdown conversion,
PDF/media presenters and resource leases render the copy; no new editor or save
runtime is introduced.

The copy is an explicit, dated reading snapshot. Original localStorage recovery
continues to own private writing. An IndexedDB transaction stores the snapshot
and Blobs together, following the browser binary-persistence pattern already used
by the original Conversation controller. Bearer credentials, live sessions and
permission grants are never stored. The public service-worker cache remains
public-only. A saved copy grants no further access to the owner and survives
invitation revocation like an ordinary downloaded file.

Preparation uses the original bounded authorized carrier and DocumentResources.
Each response must match the chosen resource version and length, and the carrier
revalidates current access before publication. Downloads are sequential, at most
256 attachments / 256 MiB combined. Failure, cancellation, quota exhaustion or
interrupted replacement preserves the previous complete copy. Progress, retry,
cancellation and confirmed removal are visible. Removing a reading copy never
removes original recovery or owner files. No persistence claim precedes the
IndexedDB transaction's completion.

Offline previews never fetch remote content or follow workspace links. Missing
or external media remains unavailable; only owner-authorized shared files are
included. Files can be downloaded individually. Browser storage can be cleared
or evicted; ordinary downloads remain available for independent retention.

Acceptance: both formats, exact media bytes, decoded images/PDF, audio/video
playback, real browser restart with listener stopped, update/cancel/failure/retry,
quota failure preserving the previous copy, revocation, deletion, original
recovery intact, no private public-cache entries, English/Chinese and narrow
screenshots. Cold offline editing, verified identity and full A09 acceptance
remain separate outstanding work.

## Verified boundary

Final product build 143 retains 739 base inputs and 1,185 compiled outputs. An
additional overlapping 3,700-entry inventory covers the recipient bundle's actual
sources/dependencies and affected fixtures. One post-build unit-fixture-only
change supplies an explicit Promise generic; final domain cases and types use
that correction. Product sources and all compiled bytes are unchanged.

- Thirty affected logic cases pass, including original resource leases, recovery,
  browser ownership and public-cache policy. New cases cover exact chunked bytes,
  version mismatch, final access revalidation, aggregate limits, cancellation and
  damaged binary lengths. A stalled original request cannot delay cancellation;
  its bounded in-flight response may finish without admitting later chunks or
  snapshot publication.
- All eleven final browser workflows pass: two complete offline-media journeys
  and nine original editor/recovery/ownership/cache regressions. The new journeys
  preserve exact PNG/PDF/WAV/WebM/text files, decode the image and PDF, advance both
  media players, and download exact document/source bytes after full browser
  shutdown and reopening with the actual owner listener stopped. Revocation does
  not erase an already saved copy. Private writing and owner files remain intact.
- Injected quota failure preserves the previous complete snapshot; retry replaces
  it. Cancellation returns within 1.5 seconds while a resource response is stalled
  for four seconds. Confirmed removal deletes the reading snapshot without
  changing original recovery. No private API requests occur during offline
  reading; original regressions also compare every public cached asset's bytes.
- Comprehensive recipient/fixture types and ten engineering gates pass. Both
  original desktop invitation/media/role/module-lifetime workflows pass in run
  172 with normal inner and outer exit codes.
- Eight final browser screenshots were inspected: the toolbar disclosure, decoded
  image/PDF, played audio/video and Chinese/light narrow reading, for each format.
  Scrolled media screenshots are not full-document layout acceptance.

The first browser run passed native reading but exposed Markdown PDFs presented
as file links. Canonical local URLs now adapt only the preview, preserving the
stored/downloaded Markdown. Runs 02 and 03 passed on earlier product boundaries;
final run 04 includes responsive stalled-request cancellation and settled PDF
checks after theme/language changes. Initial type errors came from stale generated
locale dependencies and then a unit-fixture Promise annotation; both are resolved
in the final checks. Earlier logs and screenshots remain retained.

The immutable receipt is `.artifacts/recipient-offline-media-progress.json`, with
verification in `.artifacts/verify-recipient-offline-media.py`. All 43 preceding
receipts and the preceding checkpoint's 309 evidence files remain unchanged.
This does not qualify independent physical devices, other platforms/codecs,
sustained large-media use, verified personal identities, cold offline editing or
the complete forty-requirement program.
