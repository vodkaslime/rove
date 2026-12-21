# Attachment ownership during editing

Status: scoped Linux editing-ownership review accepted. Complete cross-window
ownership, retention and the full three-layer editor program remain incomplete.

Storage review must include resources held by active editing and recoverable
drafts. Removing an image from visible content does not release it while Undo
can restore it. Reviewing one editor must not overlook another editor's drafts
in the same workspace.

## Implementation boundary

Use the existing EditorService, document buffers, BlockNote archive, CodeMirror
history and original Client Store. Do not introduce another history engine,
attachment store or garbage collector.

- Gather native/source drafts from all editor instances owned by this page and
  retain failed-persistence recovery when an instance stops.
- Inspect persisted draft keys for the same workspace, including inactive modules
  and drafts written by another window. Report unreadable or bounded scans.
- Include native conflict/base/source/proposal/history/metadata undo records and
  resources retained by the existing block archive. Conservative session holds
  may outlive individual undo steps; release them with their existing owner.
- Inspect original CodeMirror undo/redo using detached immutable states without
  changing live text, selection, history, storage or external files. Bound work
  and report incomplete history enumeration rather than silently omitting uses.
- Mark pending attachment imports as incomplete ownership. Show editing-session
  references separately from saved history and unsaved drafts.

This extends review coverage. It cannot prove complete live ownership across
windows, processes or remote Clients: another window can have undurable state or
change after the snapshot. Destructive cleanup still requires coordinated live
owners, final Host rescan and stale guards, removed-library coverage, recoverable
custody and retention decisions from spec 255. Persisted draft enumeration alone
must never enable deletion.

## Acceptance

Exercise another module's unsaved native/Markdown content, native metadata and
block resource replacement/undo, source undo/redo, inactive recovery, corrupted
storage and workspace isolation. Assert that review changes neither document nor
history and that pending imports are visible. A desktop journey must exercise
real editing, review, undo and module disposal. Run affected domain tests, types,
locales, original integration gates and a product build using temporary profiles.

## Implementation notes

EditorService enriches the original Host inventory with the current page's owners
and reads existing workspace-scoped recovery keys without rewriting them. Native
source drafts retain both their edited JSON and the original record they can
restore. Original block archives retain resource identities, including successive
resources assigned to the same block ID. These conservative holds are distinct
from a precise native history enumerator and end with the archive's lifetime.

Source review reconfigures an immutable CodeMirror state to keep original history
and raw-source fields while removing live view extensions and transaction filters.
Undo/redo run only on that detached state. A per-controller bound of 2,000 events
and 16 Mi UTF-16 code units reports incomplete coverage when exceeded. Persisted
recovery scans bound key count, input size and collection cardinality. Unobserved
files, failed scans and pending imports cannot produce a complete-storage claim.

Live and persisted copies retain separate raw ownership records. The interface
groups identical document/source locations and prefers navigation to the current
owner. A different editor's or inactive module's draft is shown as a location,
without opening an unrelated saved disk copy as though it were that draft.

The build-03 affected Linux run passes all fourteen desktop journeys. Final source
passes all 380 editor tests, including eight editing-ownership cases. The final
build-04 five-journey acceptance run passes. The first desktop attempt failed
because a block-ID selector matched both original BlockNote wrapper elements;
the assertion now selects one wrapper and still verifies restored text and disk
content. Initial scenario typing also exposed a branded fixture ID and a shadowed
window handle; both are corrected. Failure logs and screenshots are retained.

| Evidence | Accepted scope |
| --- | --- |
| `editing-attachments-editor-tests-03.log` | 380 editor tests on final source |
| `editing-attachments-domain-03.log` | 18 focused ownership, retention and native-source cases |
| `editing-attachments-regressions-01.log` | 14 affected build-03 Linux desktop journeys |
| `editing-attachments-final-desktop-01.log` | All 5 directly affected journeys on final build 04 |
| `editing-attachments-renderer-types-04.log`, `editing-attachments-host-types-01.log`, `editing-attachments-scenario-types-04.log` | Relevant renderer/Host/scenario types |
| `editing-attachments-i18n-02.log`, `editing-attachments-{api,slots,harness,shell,slot-tests}-01.log` | Locale and original integration checks |
| `editing-attachments-build-04.log` | Final product build; existing large-bundle warning remains |
| `editing-attachments-process-audit.json` | All four private desktop launchers exited; no matching XDG-owned process remains |

Final dark peer-draft and 520px Chinese/light restart screenshots were inspected.
The new journey deletes content through the actual block menu, proves native and
source Undo still work after review, creates and disables an independent editor
module, checks its unchanged manual-save file, restarts the app and verifies exact
attachment bytes. It observes no page/console errors or model requests. Source and
evidence hashes are recorded in `.artifacts/editing-attachments-validation.json`.
The build-03 to build-04 product change additionally retains the original native
source-draft record; final source tests and directly affected desktop reruns cover
that boundary. No second live-window protocol, destructive cleanup, daily settings
change, packaged release or complete editor-program acceptance is claimed.
