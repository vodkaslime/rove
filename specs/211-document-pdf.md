# Document PDF reading copies

Date: 2026-12-11. Scope: the Linux source desktop and the built-in editor.
The full [document editor program](199-document-editor-program.md) remains active.

## Product behavior

Document actions → Export document offers PDF alongside the existing Markdown
and HTML packages. PDF options are A4 or Letter paper, portrait or landscape,
standard or narrow margins, and page numbers. Settings appear in the existing
export dialog, with English and Simplified Chinese labels. No separate permanent
toolbar, model configuration or cloud service is required.

The export captures the open document revision and produces a reading copy.
The source document is unchanged. Local images are embedded after their original
bytes pass the attachment digest check. Text, Chinese glyphs, headings, tables,
code, captions and nested content use Chromium's print layout. Table cell
paragraphs avoid duplicated spacing; long code wraps; headings avoid an isolated
page-ending position. Images are bounded by the selected page's usable height.

Audio, video and ordinary file attachments become named text references, with
captions. Remote media becomes links and is not fetched for printing. Unknown
module blocks retain their readable fallback; the PDF does not contain their
original structured data. Internal note links still require the original
workspace and do not bundle linked notes. The dialog describes these limitations
before export. The existing Markdown/HTML ZIP retains the canonical structured
document and original attachments when an exact portable copy is required.

Busy PDF exports can be cancelled with the footer button or Escape. Closing the
editor view or disposing the module cancels the pending export. A changed
document revision is rejected before download. Missing, changed or undecodable
local images fail visibly rather than quietly producing a document without the
expected image. The existing native download workflow selects the destination.
Cancellation also races local attachment reads, byte conversion, digest checks
and native rendering. It does not wait for an already pending attachment response
or byte read; late results are discarded and active FileReaders are aborted.

## Native rendering and ownership

The desktop bridge delegates static HTML to Electron's existing `printToPDF`.
This introduces no alternative document layout engine, model runtime, Cordis
owner, filesystem provider, authorization model or global app lifecycle hook.
The original `connectionOwner` check admits IPC requests from trusted local or
remote workspace windows; rendering happens locally in the desktop process.

Each job owns a temporary hidden BrowserWindow. It has no app preload, Node
integration or Host access. A transient session serves only active document
HTML through its private custom protocol, with a fixed response CSP. Scripts,
external network resources, frames, objects, connections, forms and non-data
images/fonts are blocked. Permissions, popups and downloads are denied. The
application's own CSP remains unchanged.

Printing waits for fonts and successful image decoding. Tagged PDF and document
outline generation are requested from Chromium; this is not PDF/UA certification.
The original settings store and upload/resource leases retain their existing
ownership. Original local image Blobs are read directly; no CSP-blocked
`fetch(blob:)` is introduced. Shared HTML serialization uses inert placeholders
before substituting the final data URLs, preserving the interchange behavior.

Cancellation is scoped to the sender WebContents and request UUID. A job also
ends on owner destruction, main-frame navigation or the 45-second deadline.
The HTML entry, event listeners, timer, job slot and native window are removed
on success or failure. Admission is limited to one job per owner and two jobs
globally. The document transfer limit remains 64 MiB; the native HTML limit is
96 MiB to accommodate base64 images, and the resulting PDF is limited to 64 MiB.

## Verification

`tests/document-pdf-desktop.spec.ts` starts the real source Electron app with
temporary settings and a temporary workspace. It checks actual downloaded PDF
bytes with Poppler, rather than treating an export-success message as proof.

- A4 portrait and Letter landscape physical dimensions, page numbering on/off,
  multiple pages, the last paragraph, Chinese text, all table rows, wrapped code,
  file/media references and the remote-image link.
- Local image pixels after independently rasterizing the first PDF page.
- The canonical document bytes remain unchanged, and a corrupt image is rejected.
- Explicit cancellation and retry, module stop and owner navigation release the
  native print windows. Cancellation during a held image-byte read returns before
  that read is released and never creates a print window.
- Supplied scripts do not execute; HTTP resources and local-file frames cannot
  load; the print renderer exposes neither `window.rove` nor Node `require`.
- Malformed requests and competing requests from the same owner are rejected;
  cancellation with a different UUID leaves the active export intact. Invalid
  image bytes fail decoding without leaving a window. EN/dark and
  ZH/light/narrow export presentation is captured for visual inspection.

The remote-image fixture deliberately retains a network image reference. The
original editor CSP denies displaying those pixels. The journey records and
asserts that exact denial separately, and verifies that PDF export still produces
the readable link without remote pixels. It does not qualify remote embeds or
claim that the existing remote-image display limitation is fixed.

Initial desktop attempt 01 produced a real PDF but exposed a test tolerance
smaller than Chromium's named-paper rounding and a missing `await` on state
inspection. Attempt 02 passed the PDF-content journey and exposed a test lookup
using the translated display name instead of package identity. Attempt 03 passed
all PDF-content assertions and the lifecycle/isolation journey; its final console
check exposed the expected remote-image CSP denial, now explicitly recorded.
These failures remain in the evidence rather than being overwritten.

The 23-journey regression on build 04 passed. A later preparation-cancellation
test initially tried to gate a WebSocket in attempt 04; the desktop uses the
original native transport, so that test did not reach its gate. Attempt 05 instead
held the actual local image Blob's byte read and reproduced the application bug:
Cancel remained busy until the held read completed. The client now races its
asynchronous preparation against cancellation and releases its resource lease
immediately. This change affects only PDF preparation; the original Host read
continues under its existing owner and its late result is discarded.

| Record | Scope |
| --- | --- |
| `.artifacts/document-pdf-regressions-01.log` | 23/23 Linux desktop journeys pass on build 04 across writing, media, links, PDF, interchange, panes, source editing, module composition and terminal/layout behavior |
| `.artifacts/document-pdf-desktop-05.log` | Reproduces cancellation waiting for the held image-byte read on build 04 |
| `.artifacts/document-pdf-desktop-06.log` | Both PDF journeys pass on final build 05, including immediate preparation cancellation, actual paper/content/pixel checks, native cancellation/retry, module stop, navigation, isolation, invalid image bytes and request guards |
| `.artifacts/document-pdf-tests-01.log` | 59 editor domain/Host tests pass |
| `.artifacts/document-pdf-build-05.log` | Final source desktop build passes, including native TypeScript; existing upstream directive and bundle-size warnings remain |
| `.artifacts/document-pdf-types-04.log`, `.artifacts/document-pdf-scenario-types-06.log`, `.artifacts/document-pdf-host-types-01.log` | Final renderer/scenario and unchanged Host TypeScript pass |
| `.artifacts/document-pdf-i18n-03.log` | 1,574 EN/ZH messages and 172 owned sources pass |
| `.artifacts/document-pdf-harness-01.log`, `.artifacts/document-pdf-shell-01.log` | Original Harness and shell integrity pass |
| `.artifacts/document-pdf-api-01.log`, `.artifacts/document-pdf-slots-01.log`, `.artifacts/document-pdf-slot-tests-01.log` | API freshness, 73 Slot contracts and 3 Slot scanner tests pass |

The broad regression predates the final PDF-only preparation cancellation fix;
both PDF journeys, including the new reproducer, pass on the final source build.
The first PDF page and dark/light export dialogs were visually inspected. Actual
PDFs, extracted text, paper metadata, rasterized image evidence, screenshots and
the explicit remote-image policy denial remain under
`.artifacts/document-pdf-desktop/`. No claim relies solely on a success toast or
an installed library feature.

## Remaining requirements

This is PDF output for reading. Editing imported PDF pages, original attachment
embedding, custom print templates, PDF/UA certification, every script/font,
all-platform printing and packaged-release delivery are not established by this
checkpoint. Source app build evidence does not identify the version in a user's
already-open desktop window.

Direct Markdown editing and source fidelity, external watching/merge, multi-note
migration, attachment management, reference authoring/embeds, metadata/templates,
technical content, semantic Agent edits, independently supplied blocks, sharing,
synchronization, collaboration and the broader quality gates remain required by
the full program. No daily profile, frozen release, managed runtime or model
provider configuration is changed; no model inference is used.
