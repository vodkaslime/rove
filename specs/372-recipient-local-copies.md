# Recover recipient copies without an invitation

Status: scoped implementation verified; full A09 and program acceptance remain
open. Continues A09 without changing the three layers or their forty requirements.

The invitation page must let a person retrieve drafts already retained in this
browser even when an invitation expires, is revoked or is no longer available.
Read the original native and source recovery records for this exact origin and
recipient identity. Do not instantiate an editor, authenticate, publish, clear
storage or create a second recovery store to offer a download.

Present local copies beside invitation intake. Offer a text preview and ordinary
document/source downloads, plus the exact original recovery record so unknown
metadata, merge bases and unfinished drafts remain recoverable. Malformed data
must remain downloadable without being interpreted as a valid document. Use the
original validators and keep Markdown source bytes, including BOM/newlines.
Changes made by another tab require refreshing the displayed copy before download.

Explain that these are browser-local copies and contain attachment references,
not attachment files. They neither grant access to the owner nor imply successful
publication. Read-only preview must not execute authored HTML or fetch resources.
Keep EN/ZH, dark/light and keyboard/narrow layouts usable.

Qualify actual revoked and invitation-free page reopening, exact document and raw
recovery downloads, local-only use after the loaded page loses its connection,
unchanged browser recovery records and unchanged owner files. Offline loading of
the page itself remains separate work: its shell is currently served by the owner
without an offline cache. Owner invitation management, listener lifecycle and the
rest of A09 remain required.

## Implemented behavior

The invitation intake shows local copies using read-only inspection of the
original native/source Store keys for this exact origin and recipient identity.
The original native and source validators provide document-copy validation.
Native copies retain authored metadata and opaque blocks; Markdown copies retain
the source string, BOM and mixed newlines. Unrecognized or malformed records and
unapplied source/discussion drafts keep an exact original-record download.

Inspection never constructs the original editor or writes/removes Store records.
Before downloading, a fresh read must still match the displayed record. Storage
and focus events refresh the list, and a manual refresh remains available.
Previews are inert, bounded text; authored HTML and attachment references cannot
initiate requests. Existing original editors still own all saving and recovery.

The EN/ZH page supports narrow layouts and both themes. It explains that the
copies are browser-local and unpublished and that attachment files are absent.
The reader does not add authentication, an offline cache, another persistence
format or an automatic importer for recovery records.

## Verification boundary

The immutable receipt is `.artifacts/recipient-local-copies-progress.json`.
Build 123 matches all 722 base inputs and 1,182 outputs. A separate overlapping
3,685-entry inventory captures standalone/dependency inputs and the final browser
fixture. Thirty-seven preceding receipts and all 288 files referenced by spec
371's receipt remain intact.

Seven final-source recovery cases pass, covering exact native/opaque data,
Markdown BOM/mixed newlines, origin/identity scope, malformed records, unapplied
draft data, stale-download refusal and unavailable storage. Ten original gates
and comprehensive recipient types pass. The first type attempt saw the previous
generated locale declarations; the normal build regenerated them, and final
checking passes without suppressions.

Browser run 19 passes the complete native and Markdown invitation workflows,
each with three independent Chrome contexts. It retains spec 371's real editing,
owner-file autosave, roles, undo/redo, full-page persistent recovery, exact media
and playback checks. The extended journeys then reopen after revocation, reload
without any invitation, preview private writing and download exact documents and
original recovery records with the page offline. They assert no HTTP(S) request
from the recovery page, unchanged stored data, unchanged owner files and zero page
errors. Both final Chinese/light 420-pixel screenshots were inspected. Run 18 also
passed but observed only collaboration API requests during downloads; its earlier
fixture inventory remains distinct. Product outputs did not change.

Desktop run 158 passes both original native and Markdown Client/Host crash
recovery workflows on build 123. The wrapper exits zero, restores earlier evidence
and leaves no owned processes. In preceding run 157, the isolated tests completed
with exit zero but the outer launcher received SIGTERM from an unknown source.
Its recovery record preserves that supervision boundary, original log/results and
verified restoration of earlier evidence; it is not substituted for run 158.

These results do not qualify offline cold loading, offline attachment binaries,
an offline writing/import experience, invitation management, verified personal
identity or the rest of the forty-requirement program. Browser-local recovery also
depends on retaining the original origin/profile and accessible browser storage.
No local model or real inference was used.
