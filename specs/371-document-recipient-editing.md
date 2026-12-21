# Original editors for document recipients

Status: scoped implementation verified; product invitation entry points and full
acceptance remain open. Continues A09 and spec 370 without changing the three-layer
program or its forty requirements.

Render the actual native and Markdown editors for a document invitation. Reuse
EditorService, DocumentSession, DocumentEditors and EditorController; original
live sessions own collaborative saving and undo, and original recovery stores
retain drafts under an invitation-specific identity. Do not expose workspace
RPC or create replacement edit, autosave or recovery engines.

The restricted client bridge provides only the invited document, its live
protocol and authorized attachments. Uploads return genuine original stored-file
receipts, and import resolves only currently authorized matching resources.
Workspace navigation, unrelated documents, Agent execution, retention and file
management are unavailable from the recipient surface. Local writing controls
and document media remain first-class.

Keep the bearer out of persistent browser state and remove invitation fragments
from the visible URL after intake. Opening the invitation again must recover
private pending content without replacing it with the current shared file or
silently publishing an uncertain draft. Distinguish writes saved to the owner's
device from a draft retained on the recipient's device.

Qualify actual browser typing, format controls, concurrent readers/writers, undo,
local files, image/file insertion and reopening under the original owners.
Verify disconnected drafts, lost replies, revocation and recovery explicitly.
Do not publish an owner invitation button or listener until the recipient path
is usable. All remaining sharing, personal identity and wider editor acceptance
requirements remain active.

## Implemented composition

The recipient uses the original EditorService, DocumentSession, DocumentEditors,
EditorController, DocumentCanvas and embedded EditorPanel. Its capability adapter
has one authorized document and the existing live/resource protocols. It rejects
workspace operations and ordinary whole-file save requests. Workspace navigation,
Agent actions, cross-document movement and fragment management are absent from
the guest surface. Shared-document search, original writing controls, local file
intake, downloads, language/theme controls and a compact people disclosure remain.

Original native and Markdown recovery stores use an origin/invitation identity,
without storing the bearer. A dirty reopened draft does not join or publish by
itself. Explicit comparison uses the existing native merger or source comparison.
After confirmation, a fresh, version-checked original live session seeds its
original ProseMirror/CodeMirror queue with the reviewed changes. It never clears
the retained draft to replace it with a clean remote buffer. Exact newline data,
native metadata and opaque fields remain under the original owners. Lost replies
reuse the original request sequence and acknowledgment logic.

The original PDF worker/rendering functions are composed with the original
resource leases. PDF.js 6.3.289, the exact original version, supplies local worker,
font, character-map and decoder assets; its notices remain bundled. Original image,
audio, video and file controls use authorized uploaded resources. A conversion fix
removes only inherited schema defaults absent from a block's new type, preventing
paragraph-to-image conversion from remaining falsely dirty. Authored nondefault
values and unknown provider data are retained.

`pnpm desktop:build` now builds recipient artifacts as well as the original app;
`pnpm recipient:build` builds this presentation independently. The optional original
WebServer route captures only trusted build assets, excludes metadata and source
maps, refuses symlinks and supplies a restrictive CSP. Wasm execution is allowed
for bundled PDF decoders; inline JavaScript and general eval remain unavailable.
The default desktop still does not start this listener or expose an invitation
button. Building the page does not make a workspace accessible over the network.

## Remaining scope

Owner invitation creation/management and listener lifecycle in the product are
still required. An invitation must currently authenticate before the retained
editor opens; reopening while the owner is unreachable, after revocation, or
without the invitation needs a local recovery/export experience. This increment
does not complete all pending-attachment interruption combinations, conflicting
recovery choices across multiple sessions, all media codecs/platforms, deployment
over TLS/the Internet or verified personal identity. Display names and named
bearer grants remain distinct from personal accounts. These are continuing A09
and program requirements, not removed acceptance criteria.

## Verification boundary

Final evidence is retained in `.artifacts/document-recipient-progress.json`.
Earlier failing attempts remain there as qualification history. In particular,
the initial browser recovery fixture changed only the URL fragment, which kept
the existing editor alive. Its successful runs qualify in-memory recovery only;
the corrected fixture requires a full browser reload before reviewing the draft.
No earlier run is retroactively treated as persistent recovery acceptance.

Final build 122 matches 719 base inputs and 1,182 outputs. A separate 3,683-entry
inventory captures standalone presentation dependencies, nested build inputs,
PDF data and the corrected browser fixture; it overlaps the base inventory and
must not be added to that count. Build 121 and the earlier build-122 fixture
inventory remain preserved as preceding boundaries.

- All 138 affected domain/HTTP cases and 32 original Host cases pass. Ten original
  engineering gates and comprehensive recipient types pass.
- Browser run 17 passes both native and Markdown workflows, each with three
  independent Chrome contexts: two writers and a reader. Actual typing reaches
  the owner's file, readers cannot edit, and undo/redo remains local to the writer.
  Offline writing survives a real page reload after network reconnection; explicit
  original comparison/merge retains both the recovered draft and peer changes.
- The original media intake publishes five exact files in each browser workflow.
  SHA256 checks cover image, text attachment, PDF, audio and video. Both writer
  and reader decode the image, render a PDF page and play audio/video; collected
  playback has readyState 4 and advancing time, with video pixel assertions.
  Revocation blocks publication while new private typing remains durable and
  downloadable. No bearer reaches browser storage or request URLs, no request
  carries cookies/referrers, and no page errors occur. Expected offline/403 console
  errors remain separately recorded.
- Desktop run 156 passes five original workflows on build 122: native and Markdown
  live editing, native and Markdown Client/Host crash recovery, and local media/PDF.
  Tests remain unchanged during the run. The wrapper restores previous evidence
  and leaves no owned desktop processes. Private-desktop portal/accessibility
  warnings remain in the log and are not described as application failures.
- Four final screenshots were inspected: recipient native recovery, recipient
  Markdown PDF, and desktop media in English/dark and Chinese/light presentations.
  Thirty-six preceding receipts and all 45 files referenced by spec 370's receipt
  remain intact. No local model or real inference was used.

This accepts only the described increment. In particular, the successful browser
reload uses a reachable owner and valid invitation; offline page loading,
unauthenticated local recovery and product invitation management remain open.
