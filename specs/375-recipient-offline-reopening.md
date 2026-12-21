# Reopen recipient recovery offline

Status: scoped implementation and verification recorded. Continues A09 and spec 374; all three layers
and forty requirements retain their original acceptance scope.

After a successful online visit, a supported browser can close and reopen the
invitation page while offline and retrieve original browser-local recovery copies.
Keep the existing recovery readers, validators and downloads. Do not create an
offline editor, replacement persistence store or implicit invitation admission.

Use the browser's standard service worker only for a versioned, integrity-checked
allowlist of the shipped public presentation assets. Cache no invitations, API
responses, document content, attachments or arbitrary navigation. Complete a
build's entire cache before activation; retain the active build if installation
fails. Updates wait for old pages to close rather than replacing a running editor.
Retire older owned shell caches only after the next build activates.

Show whether offline reopening is ready, preparing or unavailable. Explain the
secure-context limitation for ordinary HTTP LAN links and preserve online use.
When disconnected, invitation intake keeps local-copy recovery accessible without
creating a transport. A real owner connection still requires the original token,
access authority and live editor. Browser-local recovery needs the same origin,
profile and retained browser storage. Attachment binaries remain separate work.

Verify both formats with actual browser closure/reopening, offline page loading,
exact recovery downloads, unchanged owner files and recovery records, and zero
cached private data. Exercise failed installation and safe build updates, plus
the original invited editing, media, revocation and desktop workflows. Inspect
EN/ZH narrow screenshots. Preserve all preceding receipts and failed attempts.

## Implementation

The recipient build generates a service worker with the exact public HTML,
JavaScript, CSS and font paths and SHA-256 integrity values for that build.
Its cache identity includes those assets and the worker source. Installation
finishes the complete allowlist before activation. Failed installation removes
only that failed build; normal waiting and activation keep open editor pages on
their current build and remove older owned shell caches when safe.

The worker handles only exact same-origin GET paths and the canonical `/share/`
entry. It ignores queries, credential-bearing and range requests, other origins,
collaboration routes and paths outside the build allowlist. Cached bodies are
public presentation only. Original Host authorization, revocation and all
private document/media access continue through their original network owner.

The recipient page registers this worker in a supported secure context and
reports preparation, readiness, failure or unsupported HTTP origins in the local
copies panel. Existing active registrations remain usable offline. An online
visit checks for updates; a failed preparation can be retried on reopening.
Offline invitation intake leaves original local-copy preview/download available
without creating a transport, storing the token or writing recovery records.

This cache does not turn browser copies into offline collaboration. It does not
cache attachment binaries or install an offline editor/importer. Browser eviction
or clearing site data can remove both the page cache and existing original drafts;
the same browser profile and listener origin must be retained. The module's
existing saved sharing port remains the owner of that origin stability.

## Verification boundary

The retained receipt is `.artifacts/recipient-offline-progress.json`. Final build
132 matches 732 base inputs, a separate overlapping 3,699-entry inventory and
1,185 outputs. All outputs equal build 131. Forty preceding receipts and all 212
files referenced by spec 374's receipt remain intact. No owned test processes
remain. The final browser-fixture-only change is recorded separately from the
build inputs; product sources and outputs are unchanged.

All fifteen affected domain/Host cases, comprehensive recipient and worker types,
ten engineering gates and two desktop invitation/continuation workflows pass.
Desktop run 165 and its outer launcher both exit normally. Six distinct browser
journeys pass within their recorded boundaries: the original native/Markdown
editing, roles, independent contexts, media and recovery flows on build 131;
both shell lifecycle cases on its identical outputs; and both final browser
shutdown/reopening cases on build 132. Four final offline screenshots and two
final desktop screenshots were inspected, including Chinese/light narrow pages.

The final reopening fixtures stop the real listener before private typing, close
the entire browser, and start a fresh browser using its original profile while
offline. Both formats expose original drafts without invitation admission.
Document downloads match the original raw records independently of the product
recovery reader; exact owner, private-document and pre/post-close recovery files
are retained. Owner files remain unchanged and omit private text. Markdown keeps
its BOM and CRLF source. All 233 cache entries match exact public build bytes;
no invitation, collaboration API response, document or attachment is cached.
Failed updates retain the complete previous shell, successful updates wait for
open pages to close, and activation preserves unrelated caches and recovery data.
Initial registration failure, retry and an actual insecure HTTP origin are tested.

Earlier failures remain retained. The first lifecycle fixture imported Cordis
from an unresolved root dependency. Two fixture-only type errors were corrected
without suppressions. Browser run 01 passed four journeys but failed the two cold
cases: DevTools offline emulation could cease during browser shutdown, allowing a
final native send, and original source disposal could persist final viewport
metadata after the early snapshot. Those assertions were strengthened with a
stopped real listener and final-record comparison. Run 02 passes all four new
journeys. Run 03 separately verifies both cold journeys against independent raw
records and retains exact files. The earlier run is not cold-reopening acceptance.

Offline attachment files, offline editing/import, verified personal identity,
Internet/TLS delivery, wider platforms/networks and full accessibility,
performance and concurrency acceptance remain unfinished. Secure-context browser
support, a prior successful online preparation and retained origin/profile/data
are required. This increment does not complete A09, any layer or the forty-item
program. No local model or real inference was used.
