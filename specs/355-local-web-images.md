# Explicit web image intake

Status: implemented and qualified within the boundaries below. The
three-layer program and all forty requirements remain active and incomplete.

## User contract

Import a direct PNG, JPEG, WebP or GIF URL as an ordinary local image. Reading a
document never silently downloads remote media. Markdown offers a preview and
explicit insertion; its existing image-details form can select a downloaded
replacement. The native image file panel uses its existing upload interaction
with a URL tab; primary native image details can also replace from a URL.
Private suggestions share Markdown insertion/details and native image-file-panel
intake through their original isolated attachment/draft ownership. A native
private image-details form is not added by this increment.

Markdown downloading does not rewrite the document. Preview cancellation keeps
the original content; applying hands a File to the original upload/import queue.
The resulting source references a managed local asset and retains the existing
autosave, history, retry, restart and reviewed-acceptance behavior. Native image
file panels apply an imported image using their original block upload callback.

## Existing owners

The original WebRuntime is explicitly text-only. Keep its configured provider
selection for page metadata; do not represent binary image bytes as fetched text
or replace the runtime. Binary intake reuses unchanged original HTTP provider
URL policy, address validation/pinning, request disposal and installed proxy
dispatcher. Same-origin redirects are bounded; cross-origin redirects require
the final URL. Requests carry no browser cookies or ambient authorization.

Extend the existing module-owned DocumentWebScope for admission, timeout,
cancellation and disposal. Verify complete downloaded bytes with the original
attachment provider's decoder and configured image limits. Publish nothing until
the editor's existing attachment path accepts the file. No new storage, cache,
provider registry, document history or Agent runtime is introduced.

The explicit intake cap is 8 MiB or the deployment's smaller image limit. Unlike
text retrieval, excess streamed bytes are refused, never truncated into a usable
result. HTML pages, partial responses and corrupt or unsupported images are
refused. The original proxy policy retains responsibility for proxied DNS.

The first desktop run exposed a missing application bootstrap step: Rove had not
installed the original process-wide proxy policy. The desktop Host now follows
Harness `apps/cli/src/profile-boot.ts`: snapshot the process launch environment,
install the original dispatcher before mounting plugins, and release it after
the Host drains or when startup fails. No proxy implementation is copied or
replaced. A real-HTTP Host test verifies routing and restoration on both paths.

The original HTTP package exposes source subpaths. The existing Host build now
compiles those unchanged policy/network files into its bundle and keeps Undici
as an installed dependency. Packaged Electron never needs to evaluate those
TypeScript imports. The original local upload tab retains BlockNote's loading
and tab components.

Desktop replacement of a newly imported Markdown image exposed an existing
receipt-validation defect: note-location validation intentionally excludes managed
attachment directories. Image receipts now accept both ordinary local image paths
and paths validated by the existing managed-asset owner. The note-location rules
and captured document, selection, source and receipt checks remain unchanged.
Regression cases include default/custom library assets, persisted and detached
receipts, nested image syntax, and refused reserved or malformed paths.

## Recorded qualification

The immutable record is `.artifacts/web-image-progress.json`, produced by
`.artifacts/qualify-web-images.py`. Final build 66 retains all 654 captured inputs
and 922 matching compiled outputs. All 56 affected source cases and ten engineering
checks pass. The source cases exercise actual HTTP bytes, original proxy routing,
startup/failed-startup restoration, decoding, redirects, partial/oversized/corrupt
responses, cancellation and managed-image receipts. Renderer/fixture types,
complete locales, dependency patches, original Harness/API/Slots and shell checks
pass; the Host test is typechecked separately. The existing image-control fixture
logs a teardown-only localStorage warning; all source assertions pass, and the
four final desktop image journeys report no renderer page errors.

Desktop run 90 passes all ten workflows on the final build: four native/Markdown
primary/private URL imports, two local Markdown replacements, native rich-image
actions, native and Markdown web cards, and native block suggestions. URL journeys
verify real local bytes/pixels, original-file retention, source undo, private
isolation and reviewed acceptance, offline restart and EN/ZH narrow presentation.
Primary native and primary/private Markdown journeys also replace the imported
image from another URL. Markdown URL edits discard stale previews; unfinished
native URL input does not block applying unrelated image details.

Six final screenshots were inspected. Four final local documents were checked
byte-for-byte, and seven managed PNG files have independently verified dimensions,
pixels, checksums and content-addressed directories. Native and Markdown HTML
packages open in independent offline windows without the Rove bridge and retain
the exact imported images. All twenty prior immutable records remain unchanged;
no owned desktop test processes remain. The original 5,099 Harness files remain
unchanged. Failed evidence is retained separately.

## Retained failures and remaining boundaries

The first transport-test attempts had fixture setup and proxy-forwarding errors;
the corrected fixture sends actual image bytes and preserves cancellation.
Builds 58/59 expose source-import and bundler-option errors; later builds resolve
them. Desktop run 85 exposes the absent proxy bootstrap and a fixture selector
error. Run 86 passes all four native/Markdown primary/private import workflows,
including exact local bytes, private acceptance, source undo and offline restart.
Gate batch 40 exposes a Host/Client type-context mix in the fixture configuration;
the Host test is checked separately. These failed runs remain recorded and are
not counted as passing qualification.

Run 87 passes the preceding ten import and regression workflows. Run 88 retains
six passing cases but exposes a Markdown test locator error; run 89 fixes that
locator and exposes the managed-image replacement defect above. Both native
workflows pass in run 89. None of those partial runs substitutes for final-source
qualification of Markdown replacement.

This increment does not automatically localize pre-existing remote image syntax,
fetch authenticated URLs, import SVG/AVIF, crop images, or establish complete
media or cross-platform parity. Interrupted downloads before Apply must be
retried; durable recovery begins at the original attachment receipt. Imported
unused assets retain the original reviewed cleanup behavior. The full 8 MiB
boundary has source transport coverage, not a desktop-sized-image journey.
Native private image-details/replacement, wider formats, real-provider networks,
input/accessibility/platform and sustained-use qualification remain open. None
of the forty program requirements or the three-layer goal is closed by this
scoped checkpoint.
