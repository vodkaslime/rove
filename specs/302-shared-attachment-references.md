# Shared attachment references

Date: 2026-12-15. Status: scoped implementation verified; full program incomplete.

## User-visible behavior

When two editor modules use different document folders, renaming their shared
attachment now includes references in both folders. The preview lists affected
native documents and Markdown files, including explicitly configured hidden
Markdown roots. Ordinary document discovery and each editor's creation folder
remain independent.

Changes to the shared discovery roots or the discovered files after review
require a fresh preview. This includes a newly created referencing document.
The comparison is conservative: an unrelated discovered-file change also requires
refreshing the preview. A manual source draft in an affected document in another
module on the same page prevents publication and remains editable. After a successful rename, original
native and source buffer owners adopt the changed links.

## Original owners and recovery

- `DocumentService` already shares workspace write serialization and configured
  library roots. Attachment inventory and attachment renaming now use the same
  union. Existing native and Markdown scanners deduplicate overlapping roots and
  retain their filesystem/policy checks.
- Each editor keeps its existing 1–16-root settings contract. The shared operation
  can include more than sixteen roots without changing any editor's settings.
- The existing library-move journal captures optional `referenceFolders` and a
  discovered-file version fingerprint for attachment operations. Ordinary file
  and folder organization retains its original scope. Existing journals without
  these fields remain readable.
- Before publication, original guarded writes check reviewed versions. Recovery
  uses the captured, validated roots, so an interrupted operation can resume even
  when the other module is not active after restart.
- `EditorService` coordinates other modules on the same page through their
  existing native/source move guards. These retain draft ownership, input locks,
  refresh, exact source and undo; no replacement runtime or buffer is introduced.
- Original asset readers, immutable snapshots, history interpretation and original
  downloads remain responsible for former filenames.

## Qualification

The pre-fix domain run, `attachment-scopes-baseline-01.log`, fails three of four
cases. It demonstrates omitted native/hidden-Markdown references, accepted stale
scope configuration and a skipped peer write. The overlapping-root case already
passed; it is retained as regression coverage.

The new domain scenarios cover independent scopes, hidden roots, overlap, a union
larger than one editor's setting limit, changed settings/files, newly created
references, original bytes/history after restart, interrupted publication without
the peer, and another module's unsaved Markdown draft and original live buffers.

The new real Linux desktop scenario creates a second editor module through the
module UI, configures a hidden library, edits a native note, renames a shared image,
checks exact Markdown and both native files, and revisits the peer. It also creates
a manual source draft in the peer, attempts another rename, verifies refusal and
unchanged disk content, saves the retained draft and restarts the app.

The first desktop run reached correct peer content but stopped on an ambiguous
test locator matching both BlockNote wrappers. The second run passed the draft
refusal and restart but incorrectly assumed unchanged default settings had a
persisted namespace. Both failed logs and screenshots are retained. Their fixes
only correct test selectors/default-setting assertions. The initial scenario
type check also omitted existing style and Host augmentation declarations; those
declarations are included in the corrected checking configuration.

Final product build 01 has 247 recorded inputs and 830 compiled outputs. Only
`host/documents.ts`, `host/library-moves.ts` and `client/service.ts` differ from
attachment-rename build 05. No product edits followed this build.

| Evidence in `.artifacts` | Result and boundary |
| --- | --- |
| `attachment-scopes-domain-03.log` | All 42 affected cases pass: new scope scenarios plus original rename, library-root, folder-move, mixed-move and Markdown relocation cases. |
| `attachment-scopes-domain-04.log` | All six new cases pass again after adding the missing type-only Host augmentation import to the test. Runtime assertions are unchanged. |
| `attachment-scopes-regression-03.log` | All nine actual Linux desktop cases pass on build 01: both rename journeys, three attachment repair/library journeys, library roots, folder moves, mixed moves and Markdown moves. |
| `attachment-scopes-{host,renderer}-types-01.log`, `attachment-scopes-scenario-types-03.log` | Host, renderer and final new scenario types pass. |
| `attachment-scopes-{verify-harness,verify-shell,verify-api,verify-slots,test-slots,verify-i18n}-01.log` | Original gates pass: 5,099 Harness files, 73 Client Slot contracts and 2,713 EN/ZH messages. |
| `attachment-scopes-regression-provenance-03.json` | Scenario inputs remain unchanged during the run. Fixed evidence directories are retained separately and previous evidence restored. |
| `attachment-scopes-final-validation.json` | Matching product inputs/outputs, all forty requirement IDs, inspected screenshots and terminal private launchers are recorded. |

Four inspected final screenshots are in `attachment-scopes-desktop-Ta2gtm/`:
`01-shared-reference-review.png`, `02-peer-document-updated.png`,
`03-peer-draft-protected.png` and `04-restarted-peer.png`. They show the shared
review, retained peer writing/media, refusal over a peer draft, and the restarted
peer beside Terminal. The unchanged single-editor rename journey also retains
its real 780px Chinese/light check. These are scoped interaction and visual
checks, not complete accessibility, platform or writing-quality acceptance.

## Remaining scope

This increment covers roots known to the workspace's original `DocumentService`
and buffers owned by the same page's `EditorService`. It does not establish
distributed transactions across independent Host processes, concurrent windows,
or rewriting references introduced only in drafts, or coordination of closed
recovery drafts. Unconfigured hidden folders and other
workspaces are outside the scan. Arbitrary outside writes can still occur during
publication; original version guards and recoverable partial operations remain
the protection, not an atomic multi-file filesystem transaction.

Exports and synchronization of restored former references still need independent
end-to-end qualification. Automatic retention of move originals, wider platform
and media support, writing quality, migration, publication and collaboration remain
open. All D01–D19, K01–K12 and A01–A09 requirements remain in the original program.
