# Inline PDF reading

Date: 2026-12-12. Status: scoped Linux implementation and acceptance complete.
The complete three-layer editor program remains active and incomplete.

## User workflow

PDF attachments can be read inside a native document or a Markdown embed without
leaving the writing surface. A compact page selector, previous/next controls and
an action to open the existing full reader accompany the preview. Native file
details can disable the inline preview; ordinary Markdown remains exact source,
including authored page fragments. Viewing and page navigation are presentation
state, never autosave operations or undo entries.

## Original owners

The existing Harness PDF runtime and page renderer supply the implementation.
A checked adapter in `scripts/import-harness-presentation.mjs` exposes those
already bundled functions through the original plugin's Cordis lifetime, matching
the existing Chat and Tool presentation integrations. No second PDF.js payload,
worker implementation, parsing fallback, filesystem owner or permission layer is
introduced. Source, emitted ESM, declarations, consumed Client factory and import
hashes must agree. The editor only owns its compact presentation and the lifetime
of its requested original PDF session and canvas render.

Original editor attachment leases read managed assets and ordinary workspace
resources. Changing documents, leaving the viewport, changing an embed source,
stopping the editor or withdrawing the PDF provider cancels work and releases
its resources. Late loads and page renders cannot update a replacement preview.
Loading, missing/corrupt/password-protected files and retry have visible states.
The existing full PDF reader and original exports remain available.

## Acceptance

- Native insertion, automatic local saving, details toggle, replacement and undo.
- Inline/reference/Wiki Markdown PDF embeds, local relative paths and page
  fragments, exact source bytes, source/live switching and ordinary undo.
- Real PDF canvases with recognizable page pixels and pointer/keyboard page
  navigation; opening the same file in the existing full reader still works.
- Missing-file recovery, invalid/password-protected files, changed resource,
  pending read/render cancellation, viewport and module/provider lifetimes.
- Dark/light, English/Chinese and narrow-pane presentation with inspected actual
  desktop screenshots; no application page or console errors in normal use.
- Domain/lifecycle tests, renderer/Host/scenario types, locale and original
  integrity/API/Slot gates, and affected desktop regressions. Tests use temporary
  workspaces and profiles, with no inference or daily-profile changes.

This increment contributes to D08/D11/K06 and daily mixed-content writing. It does
not replace the remaining input, accessibility, performance, migration,
synchronization, collaboration or other three-layer requirements.

## Implementation and verification history

Native file blocks retain the original file schema plus an optional `showPreview`
property. Attachment details own that saved choice; page selection is transient.
Markdown inline, reference-style and Wiki PDF embeds mount React portals owned
by the source view, retain exact original source and honor positive `#page=N`
fragments. The shared compact preview delegates all parsing and canvas rendering
to the original provider. Its attachment lease shares the existing download read;
explicit retry requests fresh bytes. A preview is released outside the viewport,
on source changes, on module stop and on provider withdrawal.

The existing full reader remains available. Missing/corrupt files expose retry;
password-protected files explain that a password-capable reader is required. This
increment does not implement password entry, annotation, selectable PDF text,
external-file watching or a second PDF engine.

Initial verification:

- The original integration helper contained a misplaced function inside its
  generated declaration template. It is repaired. Four vendor files were changed
  only after verifying their recorded imported hashes. Reversing the checked
  adaptation reproduces each original source hash; the initial two adapter tests pass.
- Build 01 failed because the new Chinese entries were inserted into an import
  declaration. The dictionary placement is repaired; build 02 passes. The first
  type check also identified the extended file-schema typing and constructor
  signal capture; both are repaired. These failed logs remain retained.
- All 319 editor tests passed initially; all 320 pass after the shared-byte lease
  case in `.artifacts/inline-pdf-tests-02.log`. Tests cover read/parse cancellation,
  provider withdrawal, original password errors, post-load Worker failure, authored
  page fragments and simultaneous preview/download/retry leases.
- The first desktop attempt stopped at an ambiguous fixture selector after native
  pixel and no-write checks. The fixture now selects the paragraph content.
- `.artifacts/inline-pdf-desktop-02.log` passes the full build-04 Linux journey:
  actual red/blue/green pages, native presentation toggle and undo, replacement
  undo, the original full reader, exact BOM/CRLF Markdown, inline/reference/Wiki
  embeds, missing/corrupt/password retry and module/application restart.
- Screenshot inspection revealed a crowded page toolbar in a real 138-pixel
  preview inside a 520-pixel window, and a screenshot taken before canvas readiness.
  Build 05 adds a compact container-query toolbar. The strengthened journey now
  waits for actual pixels and counts real original PDF Workers through disposal.
- Renderer and Host types, the scenario types, 2,280 EN/ZH messages and original
  Harness/shell/API/73-Slot checks pass within their recorded source boundaries.
  The consumed editor factory contains neither the original Worker marker nor an
  extra `openPdf` implementation. Build 05 passes; existing bundle-size warnings
  remain. At that checkpoint, final desktop regressions and screenshot acceptance
  were still pending; the final results below supersede that status.

The password fixture `tests/fixtures/inline-password.pdf` is a local two-page
red/blue fixture encrypted with Ghostscript's PDF writer (R=3, 128-bit). Its
non-secret fixture passwords are `fixture-owner` and `fixture-reader`. It contains
no user document or external resource.

## Final scoped acceptance

All 14 affected build-05 desktop journeys pass in one private serial run. The
final build-06 change makes PDF retry invalidate the shared original attachment
resource, so native download and preview recover together; it also suppresses
duplicate native loading/error messages while the inline reader owns that state.
All four directly affected final-build journeys pass, including the strengthened
inline scenario with native missing-file restoration and download recovery.
This is not a claim that all 14 were rerun on build 06.

| Evidence | Result |
| --- | --- |
| `.artifacts/inline-pdf-build-06.log` | Final desktop build passes; existing bundle-size warnings remain |
| `.artifacts/inline-pdf-tests-03.log` | All 320 editor tests pass on final behavioral source |
| `.artifacts/inline-pdf-regressions-01.log` | All 14 build-05 Linux cases pass: media, PDF exports/cancellation, portability, native references, four writing/search cases, built-in settings, inline PDF, Markdown media/export/references |
| `.artifacts/inline-pdf-final-01.log` | All four final build-06 cases pass: native media, strengthened inline PDF, Markdown media and Markdown references |
| `.artifacts/inline-pdf-desktop/evidence.json` | Actual native and Markdown pixels, exact source, original attachment bytes, undo, missing/corrupt/password retry, real Worker termination, module/application restart, 138-pixel preview inside an actual 520-pixel Chinese/light window; no app page or console errors |
| `.artifacts/inline-pdf-adapter-tests-02.log` | Three tests pass: original PDF hash reconstruction and reproduction, drift refusal, exact unchanged Chat/Tool declaration adaptations |
| `.artifacts/inline-pdf-types-05.log`, `.artifacts/inline-pdf-host-types-02.log`, `.artifacts/inline-pdf-scenario-types-03.log` | Renderer, Host and strengthened desktop-scenario types pass |
| `.artifacts/inline-pdf-i18n-03.log` | 2,280 English/Chinese messages pass |
| `.artifacts/inline-pdf-harness-02.log`, `.artifacts/inline-pdf-shell-01.log`, `.artifacts/inline-pdf-api-01.log`, `.artifacts/inline-pdf-slots-01.log`, `.artifacts/inline-pdf-slot-tests-01.log` | Original integration/API/73-Slot gates and all three Slot-scanner tests pass |

The final native dark, Markdown dark and narrow Chinese/light screenshots have
been visually inspected. Earlier build-04 and build-05 images remain separately
in `.artifacts/inline-pdf-desktop-build04/` and `-build05/`; the initial selector,
locale and type failures remain in their logs. The final adapter check also
restores the exact pre-existing Chat/Tool declaration whitespace after repairing
the misplaced helper; their generated vendor files were not changed.

Provider withdrawal and pending-read/parse cancellation have focused domain
evidence; desktop viewport/module disposal additionally verifies termination of
the real original PDF Workers. This does not qualify OS power loss, all provider
implementations, large/malformed PDF corpora or every platform. Tests use only
temporary workspaces/profiles, no model inference and no daily/frozen changes.

The complete three-layer objective remains active. Multiline Markdown embeds,
external attachment watching, broader media formats, linked-note migration,
input/accessibility/performance, synchronization and collaboration remain open.
