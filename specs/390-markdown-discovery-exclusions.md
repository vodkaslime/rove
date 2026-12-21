# Configurable Markdown discovery exclusions

Status: scoped implementation verified on Linux; full editor acceptance remains open. Scope: D15, K01 and A02 of the
existing forty-requirement editor program; the full program remains incomplete.

## User behavior

The integrated editor preferences accept `markdownExcludedPaths`: up to 64 unique,
case-sensitive workspace-relative file or folder paths, one per line. The default
is empty. A folder excludes its descendants, not similarly prefixed siblings.
These are exact paths, not glob patterns. Empty, absolute, traversal, backslash,
wildcard and oversized values are rejected through the original Settings owner.
Clearing the preference restores normal discovery without moving any files.

Markdown library listing and search, including external module search, prune these
paths before indexing. Explicit library roots also obey these Markdown exclusions.
Native document discovery is unchanged. Existing dependency/build exclusions,
filesystem authorization, symlink handling and bounded discovery remain intact.

Exclusions are a presentation/discovery preference, not deletion or access control.
Direct file opening, existing links and backlinks, move/reference repair, attachment
reference safety, templates, history and synchronization retain their original
complete catalog and policy. Those maintenance operations may still scan excluded
Markdown. Hiding a file must not make an attachment look unused or a reference look
missing. An explicitly opened excluded file must not silently rejoin the library.

## Ownership and interaction

Reuse the existing Cordis module, Harness Settings schema/revision guard, watcher,
filesystem provider, Markdown index and editor session. Do not add an index service,
store, permission mechanism or runtime. Differently filtered catalog requests share
the existing index serially without exchanging results. Configuration changes during
scanning recheck the original request before publishing its list/search result.
Client refresh tickets reject stale lists; open editing buffers, recovery and undo
retain their existing owners. The same preference is available to external module
configuration. English/Chinese labels and validation use the shared dictionaries.

## Acceptance

Verify exact matching, filesystem pruning, malformed excluded sources, configured
roots, mixed catalog concurrency, setting changes mid-scan, independent module
scopes, complete link/attachment maintenance and original Host Settings behavior.
Exercise integrated preferences, direct source opening, local autosave/undo,
restart, externally changed preferences and stale-setting refusal in the actual
desktop. Inspect English/dark and Chinese/light narrow-window screenshots. Retain
all prior evidence unchanged and record actual build/test boundaries below.


## Verification boundary

- Build 171 captures 754 inputs and 1,192 compiled outputs. Product sources and
  compiled outputs are unchanged after this build. The new domain test subsequently
  received only a missing type augmentation import and an explicit `Promise<unknown>`
  annotation; no runtime logic changed. Its final inputs are recorded separately.
- All 44 affected cases pass: discovery, original Host configuration, mixed library,
  configured roots, bounded scanning, reference moves and attachment inventory.
  Focused types and all ten existing engineering gates pass.
- Desktop run 216 passes the original configured-folder and mixed-library workflows.
  Its new exclusion workflow reaches direct editing, autosave and exact undo/redo,
  then fails because the test uses an obsolete Back to documents control. The current
  product uses document tabs. Run 217 corrects only that test navigation and completes
  the new workflow on the same unchanged build: integrated preferences, exact path
  and descendant search exclusion, native/prefix-sibling retention, direct opening,
  original save/undo/redo, external Settings changes, stale-settings refusal, restart,
  clearing exclusions, localized rejection and Chinese/light 520 px layout.
- Six final screenshots were actually inspected: four new workflow states, mixed
  Chinese/light navigation and the existing hidden-root link-move preview. No horizontal
  overflow is observed in the new narrow preferences; all six fixture files retain
  their expected bytes, including the explicitly edited excluded Markdown file.
- No model inference was used. The original Host fixture records no model requests.
  Existing private-desktop accessibility-bus warnings do not establish screen-reader
  qualification. Other platforms and larger sustained libraries remain unqualified.
- All 3,188 previously retained files and 55 prior receipts remain byte-identical.
  `.artifacts/markdown-discovery-progress.json` and
  `.artifacts/verify-markdown-discovery.py` retain the exact evidence and boundaries.

This is an additive D15/K01/A02 increment. It does not complete any layer or change
any of the forty requirement IDs. Exclusion does not remove a file from synchronization
or maintenance already configured to include it, and does not add it to those scopes.
It does not implement glob rules, automatic ignored-file import or cross-workspace access.
