# Moving and copying blocks between documents

Date: 2026-12-11. Status: scoped Linux acceptance complete.
The complete three-layer editor program remains active and incomplete.

## User workflow

The ordinary block menu supplies **Copy to document…** and **Move to document…**.
Both operate on selected root blocks and their complete descendants. A compact
searchable destination picker previews the selection and inserts at the start or
end of another native document. The destination receives text, formatting, tables,
images and preserved independent-module data together. Attachments retain their
existing immutable local ownership.

Copies receive new structural identities. Actual inline links and native embeds
to copied passages follow the corresponding copies. References to unselected
passages retain their original targets. Opaque provider properties and captured
reference snapshots are preserved, rather than rewritten as arbitrary strings.

Moves retain block identities and repair incoming references in native documents
and ordinary Markdown. Markdown destination-token edits preserve labels, titles,
aliases, definition syntax, BOM and line endings. Code and metadata remain literal.
Ambiguous identities, unreadable library entries, stale previews and colliding
destination block IDs stop the operation before document writes. A changed library
requires a fresh preview so newly authored backlinks are included.

**Block transfers** in document actions retains complete and interrupted operations,
offers full undo while the affected files still match, and exposes each original
file for download. A stopped provider cannot discard this ordinary local history.

## Persistence and existing owners

The original Cordis module, private RPC, filesystem, writable-root policy, native
path checks and existing native/Markdown history remain authoritative. No new
plugin runtime, global document database or alternate configuration store is added.

A document-domain operation stores checksummed before/after files and a manifest
under `.rove/documents/block-transfers`. Original guarded writes publish the
destination first, repair backlinks next and remove source content last. Undo
restores the source before removing the destination copy. Every resumed step
compares actual bytes; intervening outside edits are retained. Originals and
incomplete operations survive Host restart. These are recoverable multiple-file
operations, not an atomic filesystem transaction or a power-loss guarantee.

The existing native document guard and CodeMirror file owner lock affected open
buffers, respect manual source drafts, await operations during module disposal and
refresh through their existing adoption/observation paths. The transfer has one
complete explicit undo action; ordinary per-document history retains its own owner.

## Required evidence

- Actual native and Markdown files before/after copy, move and complete undo.
- Nested text, image pixels, a table, preserved custom data and internal embeds.
- Native and Markdown backlinks, definition/wiki forms and exact source bytes.
- Real target permission failure, retained source and resumed transfer.
- Loaded source buffers and native panes; no stale overwrite or unrelated undo loss.
- Stale previews, newly added backlinks, late outside changes and invalid journals.
- Module/application restart, persistent originals and full undo.
- Actual narrow Chinese/light presentation and inspected screenshots.
- Editor tests, renderer/Host/scenario types, locales and original integrity gates.
- Affected writing, reuse, references, file-move, pane and recovery regressions.

## Evidence so far

Records are relative to `.artifacts/`. All work uses temporary workspaces/profiles,
without model inference or modification of daily settings or frozen releases.

| Record | Scope |
| --- | --- |
| `document-block-transfer-domain-01.log` | All 266 editor tests pass after the shared reference-rewrite and transfer-plan increment; this precedes the Host and UI integration |
| `document-block-transfer-host-01.log` | Ten transfer tests pass, including actual original-provider writes, mixed-library backlinks, complete undo after repository restart, injected write failures, late external edits, policy/symlink guards and checksum refusal |
| `document-block-transfer-build-01.log` | Initial integrated desktop build passes; existing bundle-size warning remains |
| `document-block-transfer-renderer-types-01.log` | Initial renderer check uses the prior generated runtime locale types while the new runtime is building; new message keys are therefore unavailable. No type assertions are added to conceal this failure |
| `document-block-transfer-host-types-01.log` | The default UUID generator inferred a narrower return type than the supported custom identity callback. Explicit `() => string` signatures correct the API; subsequent Host checks pass without suppression |
| `document-block-transfer-domain-02.log` | Integrated run passes 270/271 and exposes an overly broad organizing guard that rejects supported typing during ordinary file move/trash; the original regression test is retained |
| `document-block-transfer-file-regression-01.log` | All four original file tests pass after scoping the input lock to actual block transfers; ordinary file move/trash keeps its existing late-input behavior |
| `document-block-transfer-desktop-01.log` | Copy, real target-directory permission failure, successful continuation and mixed backlinks pass; the new test stops at its obsolete module-card selector |
| `document-block-transfer-desktop-02.log` | Complete build-03 Linux journey passes after correcting the fixture selector, including actual mixed content/files, failure recovery, module/app restart, full undo and 520px Chinese/light history geometry |
| `document-block-transfer-host-02.log`, `document-block-transfer-client-01.log` | Added client checks expose two incorrect fixture expectations: normalized editor text was compared to raw BOM/CRLF bytes, and an unrelated file save correctly invalidated a move preview before Host admission. The fixtures now distinguish editor text from exact disk bytes and retain unrelated writing as a draft until admitted work drains |
| `document-block-transfer-host-03.log` | All 16 focused tests pass: hidden manual Markdown drafts, retained buffer identity/preferences/undo, stale source/destination/library previews, scoped native locks, failed-request release, module-stop drainage and actual killed-Host continuation with complete file undo, in addition to the earlier Host cases |
| `document-block-transfer-build-04.log` | Latest integrated desktop build passes, including corrected English singular-count messages; existing bundle-size warning remains |
| `document-block-transfer-desktop-03.log` | Complete final build-04 Linux journey passes, adding real stale-destination refusal and two same-document panes adopting complete undo |
| `document-block-transfer-domain-03.log` | All 277 editor tests pass on final product source, including the preserved ordinary file move/trash typing test |
| `document-block-transfer-renderer-types-03.log`, `document-block-transfer-host-types-03.log`, `document-block-transfer-scenario-types-02.log` | Final renderer, Host/client test and desktop scenario type checks pass |
| `document-block-transfer-host-types-04.log` | Explicit Host check also includes the new process-termination fixture and passes |
| `document-block-transfer-locales-01.log`, `document-block-transfer-harness-01.log`, `document-block-transfer-shell-01.log`, `document-block-transfer-api-01.log`, `document-block-transfer-slots-01.log` | Shared locales and original Harness, shell, generated API and Slot checks pass |
| `document-block-transfer-regressions-01.log` | All 22 affected desktop cases pass in one serial final-build run: files, independent module blocks, independent/shared panes, nine save/recovery cases, native/Markdown references and reusable content, four writing cases and Markdown moves |

Build-03 copy, permission-error, transferred-content and actual Chinese/light/narrow
screenshots were visually inspected; final build-04 copy and narrow-history
screenshots were inspected again after the singular-count change. The original shared filesystem, Settings,
Cordis module disposal and source/native buffer owners remain authoritative.
The latest build-04 desktop scenario adds stale destination preview refusal and
same-document pane adoption; it passes, as do all 22 affected final-build desktop
regressions in one uninterrupted run.

## Remaining acceptance

Cross-format block moves into ordinary Markdown, cross-workspace attachment relocation,
dragging directly between canvases and wider accessibility/performance qualification
remain part of the broader editor requirements. The current destination picker
targets native documents; the approved full program is not reduced to that scope.
