# Document web cards

Date: 2026-12-11. Status: native implementation with scoped Linux evidence;
expanded acceptance and the three-layer editor program remain incomplete.

## User workflow

A native document accepts **Web bookmark** and **Embedded media** through its
slash menu. Paste a lone HTTP(S) URL into an empty paragraph to keep the original
link, convert it to a bookmark, or embed a supported media URL. The maintained
editor still owns clipboard parsing, selection, block identity and history.
Conversion checks that the pasted paragraph has not changed. Its transient
choices appear next to that paragraph, remain within the window and disappear
when the paragraph changes or the user clicks elsewhere. Tab enters the choices;
Escape returns to writing without disrupting IME composition or an open dialog.
Independent pending metadata requests do not prevent another paste conversion.

Bookmarks retain their address, title, description and site name in the ordinary
local document. Metadata is fetched only after an explicit action or bookmark
conversion. Opening a saved card does not fetch the page. Refresh and edit
controls sit at the card's upper right; failed retrieval preserves the saved
content, and the editor permits manual title/description entry. Changes participate
in the existing autosave, search, source editor, undo and document history.

Native embeds recognize validated YouTube and Vimeo addresses and construct the
provider URL from the parsed identity. **Load embedded content** is explicit;
saved documents never automatically open a remote player. A player must announce
readiness through a message from its own window and expected origin. Frame load
alone is insufficient. Errors and a 15-second readiness timeout provide retry,
unload and the retained original link. Hidden views and document/module shutdown
release the frame. Reading mode permits explicit loading; switching between
editing and reading remounts the node views and releases an existing player.
History and proposal previews show static cards.

This increment does not prove successful playback from the actual third-party
services. Live service requests were blocked by connection resets/timeouts in
this environment. The custom desktop origin's eligibility, YouTube referrer/client
identity requirements, available videos, codecs and provider behavior still need
real-service qualification. The deterministic cross-origin test proves the local
loading, message validation and lifecycle behavior only. K07 remains partial.

## Ownership and data

`webLink` is a native block with `href`, `title`, `description`, `siteName` and
`display` properties. Unknown properties and nested blocks retain their original
data through the existing block archive and canonical JSON representation.

The original `ctx.web.fetch` owns provider selection and network transport. Its
existing HTTP provider continues to own public-address restrictions, redirects,
anonymous requests, response limits and transport cancellation. No substitute
HTTP client or module execution mechanism is introduced. Web availability is an
optional Cordis injection; local writing remains available without the service.

Each enabled editor module owns a request scope through the original Host runner
and private RPC. It allows at most eight in-flight metadata requests, bounds
request identities, supplies abort signals, cancels after 30 seconds and disposes
with the module. Cancellation settles the editor request even if a provider
ignores its signal. Late results cannot overwrite a changed, closed, read-only or
otherwise unavailable document. Dialogs retain their opening version rather than
recapturing a new version during a render.

Unmodified `parse5` parses inert HTML, limited to 200,000 source characters. An
iterative traversal extracts title and description metadata without executing
page markup or overflowing a recursive traversal on deeply nested input. Script,
style, template and SVG subtrees are skipped. Result fields have independent
length limits. Non-2xx responses report a retrieval failure.

The desktop frame policy admits only the two declared player origins in addition
to existing local blob frames. Player frames have no app bridge, top navigation
or popup permission. This is a web-content integration, not a plugin isolation
runtime. It uses no local or cloud model requests.

## Interchange

HTML retains editable card metadata and readable titles, descriptions and links;
standalone HTML imports back into native cards. Markdown emits descriptive links.
The ZIP retains the complete original document. PDF uses the static HTML reading
representation. Conversion notices explicitly state that live players are absent.
No export or historical preview starts a player or refreshes page metadata.

## Evidence

All paths below are relative to `.artifacts/` and refer to temporary profiles and
workspaces, not the daily desktop configuration or a managed/frozen release.

| Record | Result and boundary |
| --- | --- |
| `document-web-domain-02.log` | 259/259 editor tests pass, including URL validation, inert metadata extraction, original provider selection, cancellation with an uncooperative provider, disposal/admission bounds, search and data-preserving conversion |
| `document-web-host-types-04.log` | Explicit editor Host source and web-test type check passes; this does not rely on the root Host config's unrelated project references |
| `document-web-types-08.log` | Final renderer types pass |
| `document-web-scenario-types-07.log` | Final desktop scenario types pass |
| `document-web-build-06.log` | Final desktop source build passes, with the existing bundle-size warning |
| `document-web-desktop-09.log` | Complete final-build Linux journey passes: actual clipboard and files, contextual choice geometry, Tab/Escape/focus, slow metadata alongside further paste conversion, refresh/undo/manual edits, stale result refusal, cancellation, cross-origin player failure/readiness/retry/unload/timeout, read mode, hidden-view release, search, source undo, static history, HTML/Markdown/PDF output, independent HTML, reimport, module/app restart and actual 520px Chinese/light cards and dialog geometry |
| `document-web-gates-03.log` | 2,114 EN/ZH messages, 219 owned UI sources, original Harness/shell integrity, API/73 Slots and all three Slot-scanner tests pass; this precedes the final concurrent-paste request adjustment |
| `document-web-i18n-final.log` | Final source locale/copy verification passes with the same 2,114-message and 219-source inventory |
| `document-web-service-references.json` | Google API/requirements requests time out; the original Vimeo player source is retrieved and confirms `ready`/`ping`, origin and source-window checks. This is not a playback result |
| `document-web-regressions-01.log` | 15/15 build-04 serial Linux desktop regressions pass: columns, history, media, module blocks, PDF (two), portability, references, shared panes, source, writing/clipboard/tables/search (four) and built-in editor configuration |
| `document-web-writing-regressions-03.log` | 4/4 final build-06 writing, clipboard/images, prose/tables and find/replace desktop regressions pass |

Dark, narrow Chinese/light, independent HTML, narrow-dialog and rendered PDF
screenshots have been inspected. Build 06 adds contextual paste positioning,
keyboard focus, concurrent-paste retrieval and neutral icon focus indicators to
the build-04 regression baseline. The final complete journey covers these changes;
the separate affected writing regression is recorded above.

Earlier records remain available. Domain run 01 caught an incorrect test cleanup
call and the existing empty-properties normalization in its assertion; both were
corrected without weakening data-preservation checks. Desktop runs 01/02 caught
fixture manifest/syntax errors. Run 03 used a single text insertion instead of
actual slash-trigger typing. Run 04 exposed the existing view-remount behavior at
the read/edit transition; the test now explicitly loads and unloads in reading
mode. Run 05 caught an unsupported Electron test-window API, and run 06 caught a
stale previous download in the test evidence directory. The final journey uses a
separate native consumer window and fresh per-run download paths.
Run 08 caught an assertion that inspected the unchanged paragraph type before its
400ms autosave had completed; the final check waits for the actual saved link.
The strengthened final workflow also exercises creating another card while an
earlier metadata request remains in flight.

## Remaining acceptance

- Real third-party playback, desktop-origin/referrer qualification and broader
  provider/input/accessibility coverage.
- Source-preserving Markdown web-card authoring, broader embed forms and optional
  preview images; ordinary Markdown links retain their existing behavior.
- The remaining daily-writing, knowledge, Agent/module and expanded-delivery
  requirements in [the full program](199-document-editor-program.md).
