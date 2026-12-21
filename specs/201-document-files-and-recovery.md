# Local document files and recovery

Date: 2026-12-10. Part of the [full editor program](199-document-editor-program.md).
This specifies the current structured-document file lifecycle, not completion of
the editor program or Markdown interoperability.

## User behavior

The document library includes a folder selector and a compact New folder action.
Empty folders remain selectable. Creating a note in a selected folder writes it
there immediately. All folders selects the complete library; a selected folder
also searches its descendants.

Document actions include Duplicate, Move or rename document, Move to Trash and
Document Trash. Moving changes the physical filename and/or folder. Editing the
title changes the title inside the document; these are distinct fields. A copy
is created in the current document's directory with a new document ID.

Trash is reversible. Its entries display the title, original path and removal
time. Restore proposes the original location and permits another Notes path if
that location is occupied. Existing files are never replaced by restoration.
Attachments, history and favorites remain associated with the stable document ID.

The UI suspends editing while a different document is being created/opened and
while a file operation changes the active location. This avoids directing fast
typing into the previous document. Controller-level competing edits are still
retained: edits during a move follow the new path; edits during a trash operation
remain available as a draft that can be saved separately.

## Local layout

| Path | Content |
| --- | --- |
| `Notes/**/*.rove.json` | Canonical UTF-8 structured documents |
| `Notes/assets/<sha256>/<filename>` | Local attachment bytes, shared by document references |
| `.rove/documents/history/<document-id>/<revision-key>.json` | Earlier complete document records |
| `.rove/documents/trash/<entry-id>/entry.json` | Recovery metadata: original path, time, operation and optional move destination |
| `.rove/documents/trash/<entry-id>/document.rove.json` | Captured document awaiting restoration or interrupted-operation recovery |

Document schema version 1 contains `format: "rove-document"`, `schemaVersion: 1`,
UUID `id`, `title`, `createdAt`, `updatedAt`, `blocks`, `tags` and `properties`.
Each block has a stable `id`, a `type`, and optional `props`, `content` and
`children`. Unknown block data is preserved. The extension and schema are not
Markdown; export/import fidelity remains a separate requirement.

Asset references use workspace-relative `rove-asset:` URLs, so moving a note
inside Notes does not rewrite image data or break its references. History is
keyed by document identity, not its current filename. No attachment is deleted
when a document enters Trash.

## Ownership and mutation

Original Cordis module registration, Host/Client runners and private RPC continue
to own the module. `DocumentRepository` is document-domain storage over the
original filesystem; it does not replace the filesystem or module runtime.
Text saves and history snapshots use the original guarded write operations.

The original filesystem service has no move/delete methods. The built-in local
domain implementation uses native rename and no-replace hard-link publication
for those effects, after checking the original canonical targets and Host-path
mapping. It uses the existing Harness sandbox-policy resolver and `writableRoots`
definition. It does not invent a policy, widen a mode or fall back to unconfined
execution. Policy reads use the same agentless resolution as existing document
writes. Original service identities are captured at module activation.

The source must still match the observed file version. A prior content snapshot
and a recovery manifest are written before native capture. A changed source or
occupied destination cannot be silently overwritten. Captured bytes remain
recoverable if rollback cannot reclaim the original path.

An interrupted publication can leave two links to the captured file. Recovery
recognizes an already-published destination and finishes that operation instead
of introducing a second active document identity. Restart tests cover both
interruption before and after destination publication. These fixtures are not
power-loss durability certification.

Completed mutations invalidate in-flight library scans. A scan started before a
move or trash operation must repeat before publishing its result to any waiting
caller; shared refresh promises cannot leak the older file list.

## Current bounds

- Organization is local and confined to Notes. Symbolic-link paths are rejected
  for native file operations, including intermediate directories.
- Native capture/publication currently requires the same filesystem and native
  hard-link support. Failure retains the original or recoverable captured file;
  there is no unguarded copy/delete fallback.
- Folder creation and document relocation are supported. Bulk operations,
  folder rename/removal and configurable document roots remain future work.
- Trash does not yet offer permanent deletion or retention limits. History and
  attachment cleanup must later account for all recoverable references.
- Portable export, Markdown-native editing, sync and live external-file
  observation remain open in the full program.
