# Markdown version history

Date: 2026-12-11. Status: scoped Linux implementation and affected regressions
verified. The full three-layer document-editor program remains
active and incomplete.

## User behavior

In a named Markdown file, **Editor actions → Version history** opens its local
versions. Select a version to compare it with the current editor content. Wide
windows show read-only columns with line and character differences; narrow windows
use an inline comparison. The selected revision stays visible when the version
list changes orientation. The interface follows English/Chinese and light/dark
preferences without adding a permanent toolbar row.

- Successful Markdown saves retain the previous disk content and the new content.
  Identical content at the same original path is deduplicated.
- **Keep current content** records a checkpoint. With automatic saving disabled,
  it records an unsaved draft without writing that draft to its source file.
- **Restore this version** retains current disk content and any different draft
  before replacing the editor content. Normal file undo/redo remains available.
  Enabled autosave writes the result; disabled autosave leaves it as a draft.
- Exact BOM and mixed CRLF/LF bytes survive restoration and undo. Changes that
  affect only line endings still advance the editor revision and autosave after
  undo. The comparison explicitly identifies this otherwise invisible change.
- Outside edits, changed snapshot files, typing, navigation, pending operations
  and stopped module lifetimes invalidate the captured comparison. The original
  filesystem's version checks remain the final authority for publication.
- A failed source save retains the restored draft for retry. If the file was
  saved but the subsequent history write failed, a separate per-buffer warning
  reports that distinction; checkpointing can retry the snapshot.
- Reviewed Rove file moves carry existing history to the new path and retain
  original paths in its records. Restore adjusts relative resource and self-links
  for the new location. Ambiguous Wiki links remain unchanged and are listed;
  they do not make the historical source unreadable.
- **Download saved source** returns the exact original revision, before any
  move-related link adjustment. It uses the normal desktop download path.
- Historical Markdown references participate in the existing attachment inventory,
  including resources removed from the currently saved document. Backlink files
  changed by a reviewed move are checkpointed before replacement.

## Implementation boundaries

Snapshots are versioned JSON records in
`.rove/documents/file-history/<sha256(canonical-relative-path)>/<content-key>.json`.
The content key hashes the original path, a separator and the exact text. Reads
check the format, bounded text, origin, key and original filesystem version.
Writes use original guarded create/replace intents and the existing repository
queue. Snapshot paths share the existing filesystem policy and symlink checks.
Move recovery remains resumable when a history copy fails after source capture.

No filesystem, runtime, authorization system, Settings store or module loader is
replaced. The existing private editor RPC carries these domain operations.
The unmodified MIT `@codemirror/merge` 6.13.0 supplies both comparison layouts;
its attribution is recorded in `THIRD_PARTY_NOTICES.md`.

History currently covers ordinary Markdown files up to the existing 1 MiB source
limit. Non-Markdown workspace saves retain their existing behavior. This is a
source comparison, not a formatted rich-document comparison. Native document
history still needs its separate visual improvement.

Automatic retention, pruning, storage quotas and sustained-use performance remain
open. No snapshot is deleted by this increment. Lists return 50 records at a time
with a 10,000-snapshot discovery bound; history attachment discovery has a
25,000-snapshot bound and reports incompleteness. External renames, linked-note
bundles, general crash/power-loss qualification and wider OS/accessibility/input
coverage remain part of the full program.

History paging tolerates an outside checkpoint arriving between pages without
duplicate rows or a repeating final page. Refresh discovers new leading entries.
The final desktop fixture exercises this with 53 initial snapshots and one
interleaved checkpoint; the domain fixture creates its snapshots through the
actual repository.

## Investigation and evidence

The first domain run found a test expecting a different module-stop message; the
controller correctly rejected the operation using its established disabled-editor
error. The assertion was corrected without changing that behavior.

Desktop run 01 passed its complete workflow on build 01, but visual inspection
found large alignment spacers when a side-by-side diff was stacked in a narrow
window. Build 02 replaces that layout with the library's unified diff and keeps
the selected version visible. Build 03 adds exact original-source download and
preserves unresolved moved Wiki links. Desktop run 02 timed out waiting for a
browser download event; the Electron fixture now assigns a temporary download
destination through the original native session and verifies actual file bytes.

Build 04 additionally handles raw-line-ending-only restoration as a real file
change, including automatic saving after undo. The strengthened desktop run 03
passes the complete workflow, exact downloaded originals, both saving preferences,
stale disk/snapshot refusal, move/link behavior, module/app restart and real 520px
Chinese/light layout. Build 05 then deduplicates shifted history pages, advances their actual offsets
and removes the narrow comparison's unnecessary inner overflow. Desktop run 04
passes paging but encounters an ambiguous fixture selector for the existing
menu and toolbar New file controls. The fixture now selects within the opened
menu; no product behavior changed for that assertion.

Final desktop run 05 passes the strengthened build-05 workflow, including an
actually occupied history namespace: the first file save succeeds, its per-buffer
warning follows navigation, and checkpointing after repair clears the warning
without rewriting the file. The final dark/wide and Chinese/light screenshots
were regenerated and inspected. All 18 affected serial desktop regressions pass
on build 04, before only history-dialog pagination/overflow changes. Their exercised
product surfaces and the Host/controller remain unchanged in build 05. The initial
failures remain in their logs; regenerated images are not archives of earlier runs.

| Evidence | Result |
| --- | --- |
| `.artifacts/markdown-history-build-05.log` | Source desktop build passes; existing upstream directive and bundle-size warnings remain. |
| `.artifacts/markdown-history-domain-04.log` | All 246 editor tests pass, including ten history tests for exact files, paging, deduplication, stale/tampered snapshots, policy/symlinks, pre/post-save failures, move recovery, historical attachments, drafts, async lifetime and automatic raw undo. |
| `.artifacts/markdown-history-desktop-05.log` | Complete build-05 Linux history journey passes, including native download bytes, exact CRLF-only restore/automatic undo, shifting pagination and real post-save history failure/retry. |
| `.artifacts/markdown-history-types-04.log`, `markdown-history-host-types-02.log`, `markdown-history-scenario-types-05.log` | Final renderer and scenario/domain TypeScript pass. Host TypeScript passes before the last history-dialog-only changes. |
| `.artifacts/markdown-history-regressions-01.log` | All 18 serial build-04 Linux journeys pass: three attachment workflows, native history/library, mixed library, built-in settings, Markdown media, both file/conflict workflows, links, metadata, moves, references, resources/repair, reuse, selection Agent, tables and technical content. |
| `.artifacts/markdown-history-gates-02.log` | 2,052 EN/ZH strings and 215 owned sources, 5,099 original Harness files, eight original shell files, API freshness, 73 Slot contracts and three Slot scanner tests pass. |

Tests use temporary profiles and workspaces. No real model evaluation is required;
Agent regressions use their deterministic HTTP fixture. Daily settings and frozen
or managed release inputs are not changed. This increment extends K09 and related
save/recovery behavior; it does not complete any of the three program layers.

No product code changes follow the passing final build-05 history journey.
