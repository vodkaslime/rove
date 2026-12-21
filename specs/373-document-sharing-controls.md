# Desktop document invitations

Status: scoped implementation verified. Continues A09 and specs 368–372. All
three layers, forty requirements and remaining quality acceptance stay in scope.

Expose the working recipient page through the original editor's document actions.
An owner can create a named read/write invitation, set its lifetime, review its
attachment permissions, copy the resulting link once, update/revoke access and
remove revoked invitations. Existing invitations remain manageable when their
source is unavailable. Do not persist bearer secrets in settings, view recovery,
logs or listings. Named bearer invitations are still not verified personal accounts.

Use original Host RPC, Credentials, Settings, WebServer, live sessions and module
lifecycle. The default remains disabled; explicit creation/start opens an isolated
listener for only the recipient build and document protocol. Default reach is this
computer, with an explicit local-network option and accurate HTTP scope. Retain
the chosen port using original settings so existing links and browser-local drafts
remain usable after restart. Disable/stop must close listeners and guest scopes;
re-enable follows saved settings. Port failures must be visible and retryable.

Share the current saved document under version checks. Existing original editors
own flushing, pending attachment refusal, collaboration and undo. Automatically
join the owner's original live session when creating an invitation, so owner and
guests can keep writing together without treating normal peer input as outside
file changes. Existing unsaved/recovered conflicts must require their original
review instead of being published implicitly.

Keep one compact sharing dialog with EN/ZH and responsive keyboard-accessible
controls. Secondary listener settings and existing grant details are disclosures.
The attachment review shows explicit selected files; replacing permissions must
make withdrawn access clear and refuse stale versions.

Qualify actual desktop-created invitations in independent recipient browsers for
native and Markdown: typing, exact local saves, independent undo, media access,
role changes, revocation/private retention, stable-port restart, module disable /
enable and stopped listeners. Test denied workspace/private resource access and
stale owner updates. Preserve previous receipts and original publication/editor
regressions. Internet/TLS deployment, personal identity, offline cold loading and
remaining A09 quality are separate unfinished requirements, not removed scope.


## Implemented behavior

Both document action menus open the same compact sharing dialog. The current
original buffer owns flushing and joining; stale versions, unresolved conflicts,
unfinished attachments and source drafts refuse invitation creation. The dialog
supports named read/write grants, expiry, selected local attachments, a one-time
copyable link, grant updates, reviewed attachment withdrawal, revoke and removal.
Existing grants remain manageable without an active document target. Bearer links
remain in component memory only and are absent from settings and owner storage.

The existing Settings service owns the listener namespace and retained free port.
The existing isolated WebServer serves only the trusted recipient build and the
original document protocol. It starts on explicit creation/start, stops on explicit
stop or module disposal, and follows saved settings after restart. The default
reach is loopback; local-network HTTP is a separate explicit selection. Start
errors remain visible and retryable. No workspace/file/Host RPC routes are exposed.

## Verification boundary

The immutable receipt is `.artifacts/document-sharing-progress.json`. Final build
127 matches 727 base inputs, a separate overlapping 3,691-entry standalone and
fixture inventory, and 1,184 outputs. Thirty-eight preceding receipts and all
116 files referenced by spec 372's receipt remain unchanged.

All 24 affected domain/Host cases pass on build 125, including listener lifetime,
late-start disposal, retry, retained ports, access and original publication.
Subsequent changes affect sharing presentation, locale and its desktop fixture.
All ten engineering gates and comprehensive sharing types pass on final build 127.

Desktop run 161 passes native invitations, Markdown invitations and the original
reading-publication workflow on final build 127. Each new workflow uses the actual
Electron owner and independent writer/reader Chrome contexts. It verifies desktop
creation and copy, image decoding, owner/guest typing into exact local files,
independent undo/redo, read-only enforcement, denied workspace routes, no stored
bearers, retained ports across app and module restart, permission/resource changes,
revocation/removal and explicit listener stop/start. EN-dark and 520-pixel ZH-light
owner screenshots and both reader screenshots were inspected. Geometry assertions
ensure visible attachment names, small checkboxes and no horizontal overflow.
Reader screenshots record intermediate live states; final typing/reopening and
saved-file assertions establish content propagation. There are no page errors,
model requests or remaining owned private desktop processes.

Run 159 failed before invitation creation because select controls lacked explicit
accessible labels and the native fixture used an ordinary file URL instead of a
managed attachment. Both were corrected. Run 160 passed all three behavioral
workflows, but screenshot inspection found inherited full-width checkboxes that
hid attachment names. That run is not accepted visual evidence. Build 126 records
the CSS and stronger geometry checks. Gate 83 then exposed two untranslated
presentation literals; final source uses a named size message and a constructed
technical URL. The gate was not weakened. All failed/intermediate evidence remains.
The receipt verifier's initial exact-file assumptions were corrected to the actual
original encoded asset URL and append-after-final-newline editor behavior; it
compares the retained full Markdown bytes and native text/image fields.

## Remaining scope

Automatic owner rejoining after restart or reopening an already-shared document
remains unfinished. Restart evidence here qualifies guest access and grant
management, not fresh owner typing. Offline cold recipient page loading, cached
attachment binaries, complete interrupted/concurrent media use, verified personal
identity, cross-machine LAN, Internet/TLS and other platforms remain open. The
implemented LAN option has no independent cross-machine acceptance here. These
results do not complete A09, any layer or the full program. No model inference was
used.
