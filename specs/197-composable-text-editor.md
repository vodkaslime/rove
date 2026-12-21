# Composable text editor

Date: 2026-12-10. Scope: source desktop implementation of the editor increment
from [usable, composable modules](196-module-composition-development.md).

The later [built-in editor checkpoint](198-builtin-text-editor.md) supersedes the
one-buffer, companion-only settings and 192 KiB limits recorded here.

## Outcome

A developer opens a small UTF-8 text or Markdown file beside a shell, edits and
saves it, configures the editor through another module, and inserts a previewed
terminal result through a third module. Routine use makes no model requests.
Each editor module owns one buffer. Users can create multiple named editor
modules, open/close their views, and disable them through the existing library.

The templates are **Text editor**, **Editor preferences** and **Terminal to
editor**. They save ordinary Host/Client source with the original reviewed
startup and lifecycle rules. They add no permanent navigation destination,
task system or project-management concept.

## Owners and interfaces

- `@rove/editor` is an ordinary package delivered by the original Harness Client
  graph and build tools. It bundles CodeMirror 6, provides the public Client
  `roveEditor` service, and supplies reusable reference components. Inactive
  templates create no editor instances, timers or inference loops. The shared
  capability bundle itself is part of Client boot, not loaded on demand.
- CodeMirror owns document transactions, selection, history, search, Markdown
  highlighting, wrapping and keyboard editing. External edits use that same
  transaction/history path. CRLF and UTF-8 BOM are retained through normal edits
  and saves. Mixed line endings are not preserved separately per line.
- The text-editor Host uses original `ctx.fs`: canonical workspace containment,
  bounded byte reads, strict UTF-8 decoding, binary refusal, and observed-version
  or create-if-absent writes. No unconditional overwrite API is exposed.
  Private RPC errors become local UI feedback.
- Original Settings owns preferences scoped by the durable workspace
  registration ID and module name. The original Client Settings scope mirrors
  outside changes live. The companion form retains its own read revision so an
  outside writer cannot be overwritten silently.
- Original Client Store owns recovery data in the device's browser profile.
  Keys include workspace registration ID and module name, keeping independent
  Host registrations apart even for identical directory spellings. Failed
  recovery writes remain in page memory through module stop/start and trigger
  a visible warning. This does not replace Harness storage or promise recovery
  after a storage failure and process exit.

The existing Client Inspect directory publishes **RoveEditor** with its service
contract. `list(workspaceId)` returns snapshots; `get(id)` reads an enabled editor;
`applyEdit(id, edit)` requires activation identity, document identity, document
revision, UTF-16 offsets and replacement text. Snapshot text uses LF line breaks,
including for a CRLF disk file. `reloadSettings` and `configure(value, revision)`
use the original settings owner.

The service owns editor buffers, not module discovery, approval or dependency
activation. Consumers do not depend on CodeMirror internals. No parallel runtime,
plugin registry, settings database or generic pipeline language is introduced.

## State and lifetime

Closing a view destroys its CodeMirror DOM view but retains the running module's
buffer and undo history. Reopening reattaches it. Disabling withdraws the editor
capability, disposes view/subscriptions, and preserves recovery text. Re-enabling
or restarting creates fresh activation/document identities and undo history.
Settings and text persist; old preview identities cannot edit the new instance.

Recovery uses synchronous original-store persistence, checked against its stored
value so failure is not reported as success. A visible warning asks the user to
save when recovery is unavailable. Browser unload requests confirmation for
unpersisted drafts where the desktop carrier honors it. Recovery is local profile
state, not a backup, synchronization or guaranteed survival of forced termination.

An asynchronous open cannot replace newer typing. A save publishes its captured
text while retaining subsequent typing as unsaved changes. File conflicts leave
the buffer intact. Users can save a new copy, explicitly discard and reload, or
explicitly discard the buffer. **New file** stages a buffer; disk creation waits
for **Save**.

## Composition proof

**Editor preferences** discovers enabled editors in its workspace and writes
only the selected editor's preference namespace. Stopping the companion leaves
the editor and applied preferences intact.

**Terminal to editor** reads a selected command through the existing terminal
service. It can reuse an independently enabled **Output filter** provider. It
keeps command identity, capture time, original text and truncation visible. A
preview captures a concrete editor selection and document revision. Insertion
is one undoable buffer edit, without implicit save, command execution or
dependency activation. File/selection positions are not inferred from output.
Changed documents and replaced editor instances require a new preview.

Reference components capture their callable identities once during activation.
Re-reading guarded service function properties during render would remount the
component and lose draft selections or insertion previews.

## Verification

Focused tests cover buffer edit/undo/redo, stale previews, provider withdrawal,
workspace isolation, concurrent read/write completion, recovery storage failure,
CRLF/BOM, file-size/binary/path boundaries, outside writes and settings conflicts.
Existing module persistence/startup tests also exercise the extended templates.

The actual Linux Electron journey creates all three editor templates and an
independent Output filter. It exercises keyboard save, outside Settings changes,
stale preference writes, retained preferences after companion stop, real shell
captures, filtered insertion, stale document refusal, undo/redo, file conflict,
Save to a new path, view closure, disable/re-enable, app restart, Chinese/light
presentation and a narrow window. It checks text and disk bytes, zero model
requests and no page errors. Screenshots are under `.artifacts/editor-modules/`.

This is source desktop evidence. No packaged runtime was prepared, released or
requalified; user desktop settings and frozen releases are unchanged. No cloud
generation quality claim follows from these deterministic tests.

### Recorded results

Local evidence for this checkpoint is retained under `.artifacts/`; these files
are not part of the published source. All results below are from 2026-12-10.

| Check | Result | Evidence |
| --- | --- | --- |
| Full source desktop build | Passed; Vite retains its large-chunk warning | `editor-build-06.log` |
| Final runtime build after guide compression | Passed | `editor-runtime-build-07.log` |
| Editor controller, Host file operations and Agent authoring guide | 7/7 passed on the final source | `editor-tests-05.log` |
| Earlier editor and existing module/startup regression suite | 19/19 passed | `editor-tests-03.log` |
| Editor and existing module-composition Electron journeys | 2/2 passed | `editor-desktop-04.log` |
| Final editor Electron journey after recovery/discard refinements | 1/1 passed | `editor-desktop-05.log` |
| Renderer and module-library scenario TypeScript | Both passed | `editor-types-05.log`, `editor-scenario-types-02.log` |
| English/Chinese resources | 1,232 messages passed | `editor-i18n-03.log` |
| Runtime API and Client Slot catalog | Passed; 73 Slot contracts, 3/3 catalog tests | `editor-api-02.log`, `editor-slots-02.log`, `editor-slot-tests-02.log` |
| Original Harness and shell integrity | Passed | `editor-harness-02.log`, `editor-shell-01.log` |

The final screenshots `01-editor.png` through `05-editor-narrow.png` were
visually reviewed for the dark editor, insertion preview, file conflict,
Chinese/light editor and narrow pane. This is a visual spot check, not full
accessibility or platform qualification.

Failed iterations remain in the evidence. Desktop testing exposed unstable
guarded component identities, which lost insertion previews on navigation;
templates now capture those functions once at activation. Other early checks
caught an obsolete test selector, an error-message assertion mismatch, a stale
Slot catalog, and an inappropriate editor shutdown-hook registration. These
were corrected before the successful desktop runs. A type check run concurrently
with the build saw stale generated translations; the final checks ran after
the runtime build. The expanded Agent guide exceeded the original tool-result
budget; it was shortened to a complete 7,874-character result, retaining the
save/review boundary and example without increasing the budget.

## Boundaries and follow-ups

- One buffer per module, UTF-8 text up to 192 KiB. No DOCX, rich-text layout,
  pagination, real-time multiplayer editing, full IDE or language-server UI.
- Search and standard keyboard editing come from CodeMirror. Broader screen
  reader, IME/platform and search-panel localization qualification remain
  separate work; Rove-owned controls have English/Chinese resources.
- Outside disk changes are checked on save or explicit open/reload. There is
  no live operating-system file watcher or automatic merge.
- Source export excludes browser recovery text and Settings values. Independent
  copies and cross-device transfer retain the earlier module-reuse limits.
- Markdown highlighting is provided; rich-text editing and a preview view can
  be future consumers. This initial contract does not expose arbitrary
  CodeMirror-extension injection.
- The shared bundle adds library bytes to the desktop graph. Startup and
  long-session resource benchmarks, on-demand delivery and larger documents need
  measured follow-up. There is no background model or polling workload.

See [the walkthrough](../docs/getting-started.md#edit-a-file-and-compose-its-tools).
