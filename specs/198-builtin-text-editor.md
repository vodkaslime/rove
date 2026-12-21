# Built-in text editor

Date: 2026-12-10. Extends [the composable editor](197-composable-text-editor.md).
Scope: the Linux source desktop, with ordinary original Harness module owners.

## Product behavior

Text editor is present in Modules from installation, marked Built in. The user
chooses Enable and Open view without creating a template or configuring a model.
Enable remembers the exact source through the existing reviewed-startup API.
Disable, source review, export, manual startup and runtime disposal retain the
original package/module behavior. This does not open an extra view at every boot.

Normal editing is self-contained:

- Document tabs retain independent text, selection and undo histories. New,
  Open, Save, Save as, explicit reload and dirty-close choices live in the editor.
- A workspace file browser lists directories on demand, supports name filtering
  and parent navigation, and limits visible entries to 500. It uses the original
  filesystem provider and canonical containment, including for symlink targets.
- CodeMirror provides search/replace, case/word/regular-expression matching,
  multiple selections, rectangular selection, bracket matching, indentation,
  comment actions, folding and go-to-line. Rove exposes common actions and uses
  semantic theme colors for highlighting. Its search controls follow EN/ZH.
- Syntax is inferred from the filename or selected explicitly: text, Markdown,
  JavaScript, TypeScript, JSON, HTML, CSS, Python, YAML or SQL.
- Settings are inside a compact side panel: font, size, background/text color,
  line numbers, current line, wrapping, tab width, spaces/tabs, syntax and folding.
  Blank colors inherit the app theme. An outside update changes the live editor;
  submitting an older form fails its original revision check and offers Reload.
- A status strip shows cursor position, language, encoding, newline style and
  size. Secondary commands stay under the editor action menu.

## Ownership and composition

`@rove/editor` registers its shipped `lib/module` source with the existing
`modules.registerPackage` API. The desktop build generates this source from the
same text-editor template, with explicit built-in settings, recovery and view
identities. It refuses generation if those template bindings drift unexpectedly.
The app library labels this known package Built in; no parallel registry,
execution engine, permissions, settings store or dependency manager is added.

The shared Client capability remains `roveEditor`. Contract version 2 adds the
open-document list, any-dirty status, document navigation and editing metadata.
Existing `list`, `get`, `applyEdit` and revision-checked `configure` remain usable.
The active document snapshot supplies `instanceId`, `documentId`, revision and
LF-normalized UTF-16 selection offsets. External insertion enters that document's
normal undo history, never an implicit file save. A different active document or
revision rejects the preview. Returning to the unchanged original document keeps
its identity and history; disable/restart supplies new runtime identities.

Internal settings and the optional Editor preferences module use the same
controller/configuration API and original Host Settings namespace. Terminal to
editor and Output filter remain independent optional companions. The editable
Text editor template remains available, including alongside a same-named
built-in editor, with separate settings, recovery and view identities.

Original source export/copy keeps literal identifiers and code. As with other
module copies, authors must adapt bindings before running independent copies of
exported source; portable configuration cloning is outside this checkpoint.

## Documents and persistence

A module holds at most 12 documents of up to 1 MiB UTF-8 each. The original
Client Store persists the active draft plus other open drafts; earlier
single-document recovery records remain readable. Recovery keys are scoped by
workspace registration and module identity. Runtime CodeMirror states retain
per-document histories; stored recovery data does not persist undo history.

Hidden dirty documents participate in recovery warnings and in-page fallback
retention. Closing a document deliberately discards only the chosen draft after
confirmation. Closing a view keeps documents; stopping the module withdraws its
editor capability and permits local recovery on the next activation.

Saving retains the original create-if-absent and observed-version filesystem
operations. External writes cannot be overwritten by stale saves. Async reads
cannot replace newer typing, and async save completion leaves later typing
unsaved. Saving to another open document's path is rejected. CRLF and UTF-8 BOM
are preserved; mixed EOL files normalize to the detected document style.

## Verification

Focused controller tests cover separate histories, stale external insertion,
multiple draft restoration, dirty close refusal, same-name identity separation,
hidden drafts under unavailable storage, concurrent I/O and CRLF/BOM. The exact
Host template is exercised through the original runner for path/binary/size
bounds, browsing, external writes and Settings revision conflicts.

The new Electron journey starts with the built-in library entry, enables it,
edits files, applies internal settings, observes outside Settings changes,
refuses stale forms, browses a nested file, replaces and undoes text, saves via
keyboard, switches documents, confirms dirty-close choices, creates a file,
checks an independent same-named template, disables/re-enables, and restarts.
It checks disk contents, recovered documents, Chinese search controls and narrow
settings presentation, with no model requests or page errors. The earlier editor
composition journey remains a regression for the external preferences and
terminal/filter/insertion chain.

Screenshots and logs stay under `.artifacts/editor-builtin*`; they are local
evidence, not published source.

| Check | Result | Evidence |
| --- | --- | --- |
| Final source desktop build | Passed; existing Vite large-chunk warning remains | `editor-builtin-build-final.log` |
| Final built-in desktop journey and narrow settings close | 1/1 passed; final screenshot reviewed | `editor-builtin-desktop-final.log` |
| Controller, Host, authoring-guide and existing module-startup tests | 15/15 passed | `editor-builtin-tests-final.log` |
| Built-in and existing editor-composition Electron journeys | 2/2 passed | `editor-builtin-desktop-02.log` |
| Same-named template isolation and built-in restart journey | 1/1 passed | `editor-builtin-desktop-03.log` |
| Renderer and module-library scenario TypeScript | Passed | `editor-builtin-types-04.log`, `editor-builtin-test-types-final.log` |
| Locale resources | 1,281 English/Chinese messages passed | `editor-builtin-i18n-final.log` |
| API and Client Slot catalog | Passed, 73 contracts | `editor-builtin-api.log`, `editor-builtin-slots.log` |
| Slot scanner tests | 3/3 passed | `editor-builtin-slot-tests.log` |
| Original Harness and shell integrity | Passed | `editor-builtin-harness.log`, `editor-builtin-shell.log` |

The authoring guide remains complete at 8,049 characters under the unchanged
original tool-result budget. Earlier failures remain recorded: new dictionary
entries initially missed a separator; a document-ID type was over-narrow;
browsing initially exposed an out-of-workspace symlink entry; and an Electron
redo shortcut regressed composed insertion. These were fixed and tested. Visual
review also caught a settings header hidden by CodeMirror's internal search
panel. The document surface now owns a stacking context; the desktop test checks
that the settings close button remains clickable with search open in a narrow
pane. The final full source build and desktop journey passed after that fix; the final
narrow screenshot confirms that the settings title and close button remain
visible above the search controls. This is visual inspection, not full
accessibility qualification.

## Limits

This is a bounded text/code editor, not DOCX/rich-text layout, real-time
collaboration or a full IDE. It has no LSP, debugger, Markdown preview, live disk
watcher, automatic merge, background autosave or cross-device synchronization.
Only files inside the active workspace and valid non-binary UTF-8 are accepted.

Recovery can exceed browser storage quotas, especially with many large documents;
failures are visible and require saving to disk. No promise covers force-quit
recovery after storage failure. Larger files, performance/long-session benchmarks,
all-platform input methods and full accessibility qualification remain follow-up.
The capability/language bundle is still delivered in the Client boot graph;
this checkpoint does not claim lazy loading or a startup-speed improvement.

No packaged runtime or frozen release was prepared or changed. Tests use temporary
profiles and no model inference; the daily desktop model configuration is intact.
