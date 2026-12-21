# Creating notes from links

Date: 2026-12-15. Status: implemented with scoped Linux desktop acceptance; the complete program remains open.

This increment advances K03 and the D01/D09/D10 daily writing chain. All forty
D01–D19, K01–K12 and A01–A09 requirements remain in the original program.

## Product behavior

In Markdown, hover a missing local document link to see its exact destination and
**Create and open note**. Control/Command-click or Control/Command-Enter provides
the same action in a compact, keyboard-accessible notice. Type `[[` and a new
name to create and open it from completion. The inserted Wiki link remains in the
originating note with normal source undo. Existing authored aliases and source
bytes remain unchanged when following a link.

Creation publishes an empty ordinary Markdown file at the exact linked path,
including nested directories. It never silently suffixes a filename. A missing
Wiki extension becomes `.md`; an ordinary Markdown URL must name `.md` or
`.markdown`. URL-encoded paths are decoded once. New relative Wiki destinations
belong beside the originating note, including notes imported as a collection.
Existing local/root/basename/title resolution retains its original behavior.

The new note opens through the original source buffer and defaults to local
autosave. Manual-save preferences remain in effect. Earlier drafts, source bytes,
caret, undo and recovery retain their original owners. A link to a section may
create its missing document but does not invent that section; later section
navigation keeps the original missing-passage message.

In native rich documents, type `[[` and a new title, then choose **Create note**.
The original document repository immediately saves a local `.rove.json` note in
the source document's configured library folder. The original BlockNote insertion
adds its canonical link without navigating away. Open it with the existing link
controls. Undoing the link does not delete the independently saved note. Pending
creation participates in original module shutdown, and a late result never
inserts into changed text, a moved selection or a different pane/document.

## Creation boundaries

A Host preview distinguishes an existing document from a confirmed absent local
Markdown destination. Ambiguous names, canonical missing identities, malformed
paths, non-note files, excluded locations and fragment-only links do not become
new-file offers. Incomplete library discovery or unreadable Trash prevents a
creation offer; existing readable links continue to open. A matching deleted note
must be restored from the original Trash UI.

Publication rechecks the preview through the original serialized repository,
configured discovery policy, local path/symlink checks and module lifetime guard.
The original Markdown reuse writer performs `createIfAbsent` at that exact path.
A competing writer wins without being overwritten or receiving an unlinked
suffixed substitute. A changed origin requires opening the link again. Source
buffer capacity is checked before publication. Typing during a pending request
remains intact; if publication finished, the notice identifies the saved note as
available in the library.

The UI uses the original EN/ZH dictionaries and contextual completion/preview
controls. No new persistence store, runtime, global workspace concept or model
call is introduced.

## Writing geometry correction

Desktop qualification reproduced a link hover failure below compact frontmatter.
The properties replacement consumed the terminating newline, combining its block
widget and first body heading in CodeMirror's height map. The measured map then
underestimated the styled heading; pointer coordinates selected a later passage.
An explicit measurement request did not repair that combined structure.

The original properties decoration now leaves its final newline outside the
replacement, keeping the first body line independent. Widget spacing uses padding
instead of an unmeasured vertical margin. Source, search, selection and metadata
controls retain their original ownership.

## Qualification

All 57 affected final-source domain/Host cases pass. They cover exact destinations,
ambiguous names, incomplete catalogs, Trash, canonical missing identities,
fragment-only links, nested Unicode paths, existing files/directories, policy,
symlinks, publication races, module withdrawal, later typing, retained manual drafts,
original undo/autosave/recovery, native creation shutdown and the existing creation,
links, properties, file and collection-import behavior.

All nine final-build actual Linux desktop workflows pass together: new linked
creation, existing native links, Markdown links/backlinks, collection import, both
file/autosave/conflict cases, properties, reading and independent source panes.
The new journey verifies native creation/insertion, opening, undo without deleting
the destination, Markdown hover and keyboard creation, nested filenames, completion,
exact originating bytes, local autosave/undo, app restart, and Chinese/light creation
at 620px. Three final screenshots were inspected. No model requests were made.

Earlier failures remain retained. Runs 01–04 reproduce and diagnose the metadata
height-map defect, including an unchanged result after an explicit measurement
request. Run 05 reaches restart before a test locator still referring to the closed
window fails; run 06 retains seven passing workflows and two test failures. Those
were a read before asynchronous file publication and the original missing-link
assertion that still expected an error instead of the new creation offer. The
corrected existing scenario also verifies that simply opening the notice does not
create a file. Final run 07 passes all nine. Initial domain expectations about a
fragment resolving its existing document and validation-error precedence were
corrected; a teardown warning was repaired by disposing the restored controller
before removing its test storage. Initial renderer types used stale built locale
declarations; final types pass after the normal build.

| Evidence in `.artifacts` | Result and boundary |
| --- | --- |
| `linked-note-creation-inputs-03.json`, `linked-note-creation-compiled-03.json` | Final build: 253 product inputs and 834 compiled outputs, based on spec 306's final build-06 input manifest. |
| `linked-note-creation-domain-04.log` | All 57 affected final-source domain/Host cases pass. |
| `linked-note-creation-desktop-07.log`, `linked-note-creation-result-07.json` | All nine final-build Linux desktop workflows pass; pre-run scenario hashes match after completion. |
| `linked-note-creation-{host,renderer,scenario}-types-04.log` | Final Host, renderer and all affected scenario types pass. |
| `linked-note-creation-{verify-harness,verify-shell,verify-api,verify-slots,test-slots,verify-i18n}-04.log` | Original gates pass: 5,099 Harness files, 73 Client Slot contracts and 2,761 complete EN/ZH messages. |
| `linked-note-creation-reviewed-screenshots.json` | Inspected English/dark native completion and keyboard notice, plus Chinese/light narrow creation, with exact image hashes. |
| `linked-note-creation-final-validation.json` | Matching inputs/outputs, all forty requirements, seven terminal private desktop launchers, changed product files and no owned live desktops. |

The complete desktop orchestrators run in detached process sessions with durable
supervisor, start, inside-runner and final result records. Historical fixed artifact
directories are restored after each native run. Builds refuse to run while a
private desktop is live. Completion search and preview run concurrently so they
share the original Host catalog scan.

An initial build-helper adaptation accidentally retained its old input-manifest
output prefix. It overwrote historical `markdown-collection-inputs-01.json` before
exclusive opening of the old build log stopped the command; no build ran. Its old
input hashes are unavailable and are not reconstructed. The misdirected payload
is retained under `linked-note-creation-misdirected-inputs-01.json`; the old
manifest path is absent so consumers cannot silently accept unrelated hashes. Spec 306's final build-06
input/output manifests remain intact and are this increment's baseline. All new
prefixes now match the overwrite checks, and new input manifests use exclusive
creation. `.artifacts/linked-note-creation-artifact-incident.json` records this
limitation. Previous build logs, compiled outputs and final acceptance records are
retained; historical build-01 input provenance can no longer be asserted.

## Remaining program

Missing canonical identities continue to use recovery/Trash rather than creating
replacement identities. Creation does not synthesize requested sections. Native
links and source-preserving Markdown keep their distinct insertion workflows.
Broader writing/input quality, real-world interoperability, large libraries,
retention, synchronization, publication and collaboration remain in the complete
three-layer program. This increment does not establish Notion/Obsidian parity or
cross-platform acceptance.
