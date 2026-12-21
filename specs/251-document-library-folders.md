# Configurable document library folders

Status: scoped build-07 Linux acceptance complete. The three-layer editor program remains incomplete.

## User behavior

The built-in editor and user-created editor modules expose `libraryFolders` in
their existing Settings namespace. The default is `["Notes"]`. The preferences
form accepts one workspace-relative directory per line. The first directory is
the destination for new native documents, imported attachments and newly captured
Markdown templates/fragments. Other directories remain searchable and navigable.
Markdown discovery continues to cover ordinary workspace Markdown files; the
setting controls native-document discovery and default creation destinations.
Explicit roots are also scanned when their ancestors are normally hidden or
excluded, such as `Writing/.drafts` or `build/notes`. Excluded descendants are not
implicitly admitted; a nested explicit root takes precedence over a broader root.

Adding or reordering folders never moves existing files. Removing a folder hides
its native documents from discovery, but does not delete them or close retained
tabs. Existing attachments, history, Trash and draft recovery remain usable at
their original paths. References to documents outside the configured discovery
scope may be unavailable until their folder is included again. The form explains
these semantics. Configuration is available internally and through the existing
independent preferences module and Agent/Inspect settings contract.

Accept 1–16 unique portable relative directories, including nested directories.
Reject traversal, absolute paths, reserved names, internal `.rove` storage and
managed `assets` directories. No outside-workspace vault access is added. Original
filesystem containment, symlink refusal and writable-root policy remain authoritative.
Invalid external settings produce a visible error; they never silently redirect
new writes to the default directory.

Reviewed Markdown moves use the same configured roots for their source,
destination and affected backlinks. A move captures these roots with its review
and durable recovery record, so removing a root or restarting does not invalidate
an admitted operation. Current filesystem containment, symlink checks, write
policy and stale-content guards still apply. Recovery records written before
this increment remain readable without a root snapshot. Invalid saved roots and
managed attachment directories are rejected.

## Ownership and concurrency

Keep original Cordis/Harness Settings, module lifetimes and filesystem providers.
Each editor settings namespace owns its discovery scope. All scopes in a workspace
share one mutation queue, so concurrent edits retain the existing serialization
and stale-version checks. Configuration changes refresh discovery without replacing
the document session, its open buffers, editor histories or pending uploads.
Operations already started retain their captured destinations. Older discovery
responses must not replace a more recent configuration.

Native paths and managed attachment references no longer assume `Notes`. Managed
assets retain the `folder/assets/sha256/name` format. Digest validation, restore,
repair, previews, exports and imports parse the digest relative to the end of the
path. Existing `Notes` files and URLs require no migration. History and Trash stay
under the existing workspace `.rove/documents` owner.

## Required evidence

- Host tests: nested and overlapping folders, deduplicated discovery, scope
  isolation, shared concurrent writes, original attachment bytes, restore/repair,
  history/Trash, reference lookup, Markdown reuse and excluded managed assets;
  reviewed hidden-root moves, interrupted backlink writes, changed settings,
  restarted recovery and legacy journals.
- Rejected traversal, reserved/internal paths, symlink roots and read-only policy;
  malformed externally supplied settings must not start redirected writes.
- Client tests: settings-driven refresh, stale response refusal, retained tabs,
  custom-path source drafts and pending work across configuration changes.
- Private desktop: configure internally and externally, create/type/autosave,
  attach and export media, search both roots, change the default, remove/re-add
  a root, retain old content, disable/re-enable and restart. Inspect actual files
  and dark/narrow Chinese presentation. Do not change the daily user profile.
- Affected domain/desktop regressions, renderer/Host/scenario types, i18n and
  original Harness/shell/API/Slot gates.

## Acceptance boundaries

This increment covers workspace-relative folders. It does not add an external
vault picker, directory/bulk relocation, configurable global Markdown exclusion
rules, synchronization, publication or collaboration. Removing a root changes
discovery rather than file ownership; native links to excluded notes may require
restoring that root. Explicit hidden-root behavior does not authorize arbitrary
hidden descendants or writes outside the original filesystem policy.

Desktop evidence is Linux/Xwayland with private temporary profiles. It does not
qualify native Wayland, macOS, Windows, broad IME/accessibility, large libraries
or sustained-use storage behavior. No daily user settings or local models are used.

## Accepted evidence

All paths below are relative to `.artifacts/`. Build 07 is the final product source;
the later mixed-link fix changes only its test fixture. Desktop suites ran serially
in private displays. Actual local files and rendered images were checked, not only
RPC responses or visible success messages.

| Evidence | Result and scope |
| --- | --- |
| `library-folders-build-07.log` | Desktop Host/renderer build passed; existing upstream directive/chunk-size warnings remain |
| `library-folders-moves-tests-01.log` | 27 focused folder/move tests passed, including interrupted hidden-root recovery after settings changes and legacy journal reads |
| `library-folders-editor-tests-05.log` | All 343 editor tests passed on final product source |
| `library-folders-desktop-06.log` | Original full custom-root desktop workflow passed on build 06 |
| `library-folders-regressions-01.log` | Build-06 affected run: 19 passed, 2 failed; failures and subsequent fixture repairs are retained below |
| `library-folders-regressions-02.log` | Five final-build journeys passed: foundation, expanded library folders, Markdown history, moves and reusable content; the mixed-link fixture still failed at its restored-file assertion |
| `library-folders-links-final-01.log` | Corrected complete mixed-link journey passed on unchanged build-07 product source |
| `library-folders-editor-host-types-07.log`, `library-folders-renderer-types-07.log`, `library-folders-scenario-types-08.log` | Host, renderer and final desktop-scenario TypeScript checks passed |
| `library-folders-verify-i18n-07.log` | 2,292 EN/ZH messages checked across 241 owned source files |
| `library-folders-verify-harness-07.log`, `library-folders-verify-shell-07.log` | 5,099 original Harness files and eight shell-integration files verified |
| `library-folders-verify-api-07.log`, `library-folders-verify-slots-07.log`, `library-folders-test-slots-07.log` | API freshness, 73 Slot contracts and all three Slot tests passed |

All 21 original affected desktop cases have passing evidence across the build-06
run and final-build reruns. The expanded folder and ordinary Markdown-move journeys
add two distinct cases, for 23 desktop cases with passing evidence across these
runs. This is not a claim that all 23 ran on build 07.

`document-library-folders-desktop/verified.json` records custom native/asset paths,
final settings, unchanged old roots, module/app restart and the hidden Markdown
move with recovery after root removal and restart. Final dark preferences,
retained-document, hidden-move review and actual 520px Chinese/light screenshots
were inspected. `library-folders-validation.json` records source and evidence
hashes. No test process from this increment remains running.

## Failures retained

- The first Host type check required an explicit recursive `list()` return type.
- The first broad domain run found a native-create policy regression for legacy
  repositories without an explicit policy callback and a Markdown `Notes/assets`
  exclusion regression. Both were fixed; later suites passed. A test registered
  cleanup after its failed setup, so its owned child was inspected and terminated
  to release that failed run. No unrelated process was stopped.
- Desktop attempt 01 found an ambiguous textarea label; the form now uses an
  explicit label/control association. Attempt 02 found retained open buffers
  repopulating a removed library root; discovery now keeps those tabs without
  listing excluded notes. Attempts 03–05 corrected obsolete fixture selectors
  for the editor surface, module action menu and import button. Attempt 06 passed
  the full custom-root journey.
- The build-06 affected desktop run passed 19/21 cases. The foundation fixture
  tried to reconstruct an empty-MIME clipboard item; it now preserves nonempty
  formats while leaving actual paste assertions intact. The mixed-link fixture
  expected a virtualized long-document heading to remain mounted; it now asserts
  the selected destination tab and uses the real Home shortcut before checking
  the heading. Its later fragment-navigation assertions remain unchanged. The
  first build-07 rerun still failed at a second occurrence after restoring a
  missing file: that assertion also assumed the retained reading position was
  at the title. The same explicit navigation check was applied there; no product
  behavior or fragment-navigation assertion was weakened. The final complete
  mixed-link journey passes on unchanged build-07 product source.
- Source review then found that Markdown move validation still used the old
  fixed discovery rules. Build 07 captures configured roots in previews and
  recovery records, validates them and preserves legacy recovery compatibility.
  Its focused move/folder suite passes 27 tests; the full editor suite passes all
  343 tests. The final desktop journey now includes an overlapping hidden root,
  generated-parent destination, exact Markdown/backlink bytes, rendered media,
  removed-root configuration and restarted move-history access.
