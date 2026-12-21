# Document attachment library

Date: 2026-12-11. Status: scoped Linux browsing and missing-file repair verified; full editor program incomplete.

The editor needs a searchable attachment library, visible source references,
missing-file repair, ordinary OS open/reveal actions, and history-aware storage
management. This work belongs to everyday writing and the personal-library layer;
it uses existing local files, original attachment uploads, document persistence
and the original Cordis/Harness lifecycle.

## Browsing and recovery

The contextual Attachments view lists files used by the current document or the
structured document library. It includes references in nested/unknown blocks and
metadata. Saved documents, history, Trash and local pending drafts remain distinct
usage sources. The current draft overlay covers loaded, unsaved structured
buffers; uncommitted source-editor text and drafts in other windows/apps are not
an exhaustive global inventory. Scan errors are shown; an unreadable note cannot silently turn its
files into apparently safe cleanup candidates. File existence and byte-integrity
verification are different states.

Users can search names, inspect where files are used, jump back to an active
document, preview/download an attachment and repair a missing original. Repair
requires matching the content digest in the original reference, retains the
original filename/path, and uses the original verified upload/publication path.
It never overwrites an occupied path or rewrites every historical document to
point at a different file. A failed or interrupted repair remains retryable.

The initial inventory covers structured document storage. Ordinary Markdown
resource references, external files and unsaved drafts in another app/window
must be accounted for before an unreferenced-on-disk result authorizes cleanup.

## Complete attachment-management scope

- Contextual attachment discovery, filtering, source navigation and file details.
- Preview, downloads, native open/reveal and visible failure/retry behavior.
- Missing-file repair and explicit handling of corrupted/occupied originals.
- Per-document presentation/replace operations through ordinary undo and autosave;
  distinguish display names from physical resource paths.
- History/Trash/draft-aware, reviewed storage cleanup with recoverable outcomes,
  stale-preview refusal and interrupted-operation recovery.
- Integration with ordinary Markdown and coherent resource portability.

These requirements remain open until implementation and matching desktop evidence
exist. Read-only inventory is not cleanup, and a repaired missing file does not
qualify arbitrary corruption replacement or all platform integrations.

## Acceptance

Use actual files shared by multiple notes, nested provider fields, metadata,
history-only and Trash-only references, pending drafts, orphan candidates,
missing files, malformed notes, symbolic links and competing writes. Verify exact
repair bytes, refusal of a wrong file, navigation, previews/downloads, search,
restart, module disposal, narrow English/Chinese layouts and previous document
workflows. Qualify OS integrations and cleanup separately against their complete
requirements. No inference or daily-profile changes are required for this work.

## Implemented interaction and evidence

Document actions now opens a searchable native dialog. Current-document/all-note
scopes and a missing-files filter lead to selected-file details, previews,
downloads and grouped usage labels. Active-document references navigate back to
the original block. Paths are contextual disclosures; narrow windows stack the
list and detail regions, and the close control remains visible. Refresh retries
both inventory and selected-file loading. The existing desktop file opener is
wired to Open with default app; an actual OS application launch has not yet been
qualified by the attachment journey.

The library scans current structured documents, history and Trash through the
original filesystem, retains unknown-block/metadata references, and observes
stored files independently. Existence is labelled On disk, not a verified digest.
Invalid files, symbolic links and scan bounds surface errors. No scan result
authorizes deletion. Missing-file repair checks the original digest and filename,
reuses the original attachment provider and no-replace publication, and applies
the existing native writable-root policy. It retains all document/history bytes.
An occupied corrupt file is refused rather than overwritten. Pending repair drains
through the original document-session disposal, without replacing shutdown hooks.

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/document-attachment-library-tests-01.log` | Initial new fixture failed because it omitted the original sandbox-policy owner required by Trash; fixture corrected to pass that owner |
| `.artifacts/document-attachment-library-tests-04.log` | 93/93 editor tests pass, including nested/metadata/draft references, history/Trash, missing and unreferenced bytes, malformed sources, internal/external symbolic links, exact repair, wrong-content/occupied/read-only refusal and disposal |
| `.artifacts/document-attachment-library-desktop-01.log` | Initial scoped desktop journey passes real browsing, references/navigation, wrong-file refusal, original-byte repair/download, restart and EN/ZH presentation on build 01 |
| `.artifacts/document-attachment-library-types-01.log` | Initial renderer check found a missing translation key; corrected in the later dictionaries |
| `.artifacts/document-attachment-library-build-03.log` | Source build passed with the missing message and final contextual-path/focus presentation |
| `.artifacts/document-attachment-library-types-02.log`, `document-attachment-library-host-types-02.log`, `document-attachment-library-scenario-types-03.log` | Renderer, Host and final scenario types pass, including geometry/no-model assertions |
| `.artifacts/document-attachment-library-regressions-01.log` | 8/8 affected serial desktop journeys pass on final build 03 in 3.2 minutes: attachments, file lifecycle, media, shared panes, delayed uploads, technical content and both built-in/independent source modules |
| `.artifacts/document-attachment-library-i18n-02.log` | 1,756 EN/ZH messages and 185 owned sources pass |
| `.artifacts/document-attachment-library-harness-01.log`, `document-attachment-library-shell-01.log`, `document-attachment-library-api-01.log`, `document-attachment-library-slots-01.log`, `document-attachment-library-slot-tests-01.log` | Original integrity, API freshness, 73 Slot contracts and three Slot tests pass |

The final affected desktop regression passes on build 03. Its attachment
journey passes a 520-pixel-wide Chinese/light dialog, with explicit
horizontal geometry and ordinary pointer close checks. Final dark/wide and
Chinese/light screenshots have been inspected. The earlier 30-journey technical
regression predates this integration and is not evidence for the new attachment UI.

Still required at this checkpoint: original-file preview refresh in already-mounted
blocks, wider media and real OS open/reveal behavior, corruption repair, physical renaming,
history/draft-aware storage cleanup, Markdown resources, large-library/media
performance, wider accessibility/platform coverage and the full editor program.
The tests used temporary profiles and workspaces, with no inference, daily-profile
changes, frozen release updates or managed-runtime preparation. All desktop test
processes completed before further builds.

## Mounted resource recovery and native file actions

Successful original-file repair now invalidates presentation resources by physical
attachment path. All MIME references to that path are notified; unrelated media
and already leased bytes are retained. Image blocks recreate only the upstream
image presentation inside their existing node, preserving resize and serialization
behavior. Audio/video/file blocks reload through their existing visibility-owned
leases. No document edit, cache-busting URL, editor epoch or undo step is introduced.
Failed/in-flight reads cannot evict a newer restored resource. Notifications and
leases retain the original document-session lifetime and disposal rules.

The upstream image resolver previously left a rejected missing-file promise
unhandled. The editor now supplies an empty presentation URL on that failure so
the mounted block can recover when repair succeeds. A dedicated inline image-error
and retry presentation remains a usability gap; audio/video/file blocks already
have explicit retry controls.

**Show in file manager** uses the existing desktop file bridge and sender-window
ownership, checks that the selected path still exists, then calls Electron's
native reveal action. Remote windows reject the local action rather than treating
remote Host paths as paths on this computer. The existing Open action remains.
No shutdown callback, sandbox/runtime owner or daily profile is replaced.

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/document-resource-refresh-tests-02.log` | 95/95 editor tests pass; new cases cover MIME aliases, unrelated resources, overlapping old/new reads, active leases, listener disposal and repair notification after original publication |
| `.artifacts/document-resource-refresh-build-01.log` | Source desktop build passes; existing upstream directive and bundle-size warnings remain |
| `.artifacts/document-resource-refresh-types-01.log` | Renderer check ran before rebuilding generated locale types and rejected the new message; final build and later types resolve it |
| `.artifacts/document-resource-refresh-types-02.log`, `document-resource-refresh-host-types-01.log`, `document-resource-refresh-scenario-types-02.log` | Renderer, Host and final document scenario types pass |
| `.artifacts/document-resource-refresh-desktop-01.log` | Existing attachment journey passes; added two-pane fixture encounters a strict selector while loading and success status coexist, before completing its assertions |
| `.artifacts/document-resource-refresh-desktop-02.log` | 2/2 journeys pass after the fixture waits for inventory refresh. Actual image decoding and WAV playback recover in both mounted panes; editor nodes, caret, undo and exact document bytes are retained |
| `.artifacts/document-resource-refresh-regressions-01.log` | All eight editor regressions and the remote open/reveal-refusal journey pass. The tenth journey, which uses raw Playwright page closure, times out, followed by worker teardown timeout; the run is 9/10, not a clean overall pass |
| `.artifacts/document-resource-refresh-remote-cancel-01.log` | Independent raw-page-close reproduction also times out; test-owned fetch gates and fixture cleanup are subsequently bounded |
| `.artifacts/document-resource-refresh-remote-cancel-02.log` | Actual native BrowserWindow closure passes cancellation, disconnection, reconnection and pending-read disposal in 17.6 seconds. The app's close logic and original shutdown hook were not changed |
| `.artifacts/document-resource-refresh-remote-final-01.log`, `document-resource-refresh-remote-types-02.log` | Both final remote journeys and their types pass, including remote reveal refusal, exact downloads, cancellation, native closure and explicit refusal to count forced fixture cleanup as a pass |
| `.artifacts/document-resource-refresh-i18n-01.log` | 1,757 EN/ZH messages and 186 owned sources pass |
| `.artifacts/document-resource-refresh-harness-01.log`, `document-resource-refresh-shell-01.log`, `document-resource-refresh-api-01.log`, `document-resource-refresh-slots-01.log`, `document-resource-refresh-slot-tests-01.log` | Original integrity, API freshness, 73 Slot contracts and three Slot tests pass |

The attachment journey launches a real fixture `xdg-open` subprocess which reads
the original file and reports its exact bytes. This qualifies Linux native launch
delivery, not arbitrary installed applications. Reveal is checked at the native
Electron shell boundary, including invalid/missing paths; real file-manager UI
selection remains unqualified. The new remote refusal passes in the affected
regression. Raw automation page-close behavior is not qualified by the succeeding
native-window journey; its failure remains recorded. The scenario now invokes
the native close action, releases only test-owned fetch gates during teardown,
and fails if forced retirement is needed. Dark dialog, Chinese/light
520-pixel dialog and repaired-pane screenshots were inspected. The repaired-pane
image illustrates narrow stacked panes; it does not accept the complete editor UI.

The two-pane refresh gap is closed for this scoped workflow. Corruption repair,
recoverable cleanup, ordinary Markdown resources, cross-window inventories,
physical renaming and broader quality/platform requirements remain open, as does
the full three-layer editor program. All test processes completed; no model
inference, daily-profile mutation, frozen-runtime update or managed preparation
was performed. The product source remained build 01 throughout these runs.

The subsequent [integrity and recoverable-repair increment](219-document-attachment-repair.md)
adds explicit digest inspection, guarded corruption repair, preserved downloads
and interrupted repair continuation. It supersedes that specific implementation
gap without completing the remaining attachment-management or full editor scope.
