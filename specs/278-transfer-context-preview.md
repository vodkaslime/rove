# Preview transferred content in its destination context

Date: 2026-12-14. Status: implemented with scoped Linux acceptance; the editor program remains incomplete.

## Product requirement

Copying or moving content into a long document must immediately identify the
insertion and its adjacent content. Readers should not search from the beginning
of the destination to find a change. Keep the complete destination available for
checking page layout and source, without preparing or applying a new operation.

The default preview distinguishes preceding content, inserted content and following
content. Native nested destinations identify their containing passage and column.
Context excerpts are not a reconstruction of the complete page layout; the full
view uses the original destination renderer. Both views derive from the same
reviewed write set and leave source, destination, selection and undo untouched.

## Implementation

- The original shared planner supplies exact final Markdown insertion offsets,
  after link repairs and convergence. The original Host returns them with the
  destination preview. The offsets are display metadata, not new write inputs;
  the original preview key, guarded application and recovery journal remain.
- Native context uses actual contiguous inserted siblings and their complete
  child/provider data. It retains an ancestor trail, including column numbers.
  The original native renderer handles both excerpts and the complete destination.
  Presentation-only first-item list starts retain actual destination numbering
  across separate excerpts, without modifying stored blocks or transfer inputs.
- Markdown context uses complete passage boundaries from the original math-aware
  transfer parser. Reference definitions keep their original first-definition
  precedence, including definitions outside the excerpt. Original paths, media
  ownership and reference resolution are unchanged.
- The existing reusable-content readers render all previews. The focused view
  avoids parsing thousands of preceding Markdown paragraphs solely to display a
  late insertion. The existing bounded overview explicitly reports truncation;
  complete Markdown source remains available. Preview data is never saved.
- Switching views retains the keyboard control and does not prepare a new transfer.
  A new destination or insertion position starts with its own focused preview.
  Shared English and Simplified Chinese dictionaries supply all new labels.
- Read-only reusable previews suppress the upstream media node-selection overlay;
  internal initial selection must not look like an active editing selection.

## Acceptance

1. Native/native, native/Markdown, Markdown/native and Markdown/Markdown copy/move
   display the actual inserted content, adjacent passages and managed local media.
2. Native nesting and column ancestry are identified, while complete-layout review
   remains available through the original renderer.
3. Markdown insertion offsets match the final text even after link lengths and
   duplicate heading identities change. BOM, CRLF, formulas, attached block markers
   and external reference definitions remain intact.
4. An insertion after more than 1,000 preceding passages is available immediately
   in the focused view. A shortened overview reports its limit and retains all
   source text. Switching views does not write files or lose keyboard focus.
5. Actual file application, local image pixels, original exact-file undo, stale
   refusal, restart and recovery retain the original ownership and lifetime.
6. The actual 520 by 740 Chinese/light window keeps controls and content reachable.

## Verification

- `transfer-context-domain-full-01.log`: all 510 editor domain/Host cases pass on
  build-01 inputs. The initial affected run passes 42 cases. Build 02 changes only
  `client/document.module.css`; build 03 changes only
  `shared/document-transfer-context.ts` to seed contextual list numbers.
  `transfer-context-domain-02.log` passes all 43 final affected cases. The 510-case
  result is not presented as a final-source full-suite run.
- `transfer-context-desktop-01.log`: all three build-01 transfer journeys pass.
  Inspection of its late-insertion screenshot reveals the unwanted blue initial
  media-selection overlay; build 02 removes it from read-only reusable previews.
- `transfer-context-desktop-02.log`: four cases pass on build 02: passage transfers,
  original transfer/recovery, all four cross-format reusable-content directions,
  and Markdown template/fragment reuse. The edge-transfer case fails during its
  final localized restart setup: the test closed the application after the
  switcher disappeared but before asynchronous native navigation completed.
  The final test waits for the actual requested document title before proceeding.
  The failure, screenshot and private workspace remain preserved.
- `transfer-context-numbering-01.log` retains the reproduced ordinal-loss failure.
  The final helper carries actual list starts into display copies only. The
  strengthened desktop passage journey checks actual displayed indices in both
  contextual and whole-document views, along with exact saved-file undo.
- `transfer-context-desktop-03.log`: all three final-build transfer journeys pass.
  They cover all native/Markdown copy/move directions, start/end and before/after
  placement, nesting/columns, list numbering, keyboard view switching, local media
  pixels, link repair, manual/stale refusal, actual writes, restart and recovery.
  The late-insertion case uses 1,200 preceding passages, adjacent reference-defined
  media, explicit overview truncation, complete source and exact-file undo.
  Together with the two unaffected build-02 reuse journeys, all five affected
  desktop workflows have scoped passing evidence.
- Final Host/renderer types (logs 03) and original gates (log 03) pass: 5,099 Harness
  files, shell/API checks, 73 Slot contracts, three scanner cases and 2,628 EN/ZH
  messages. Tests use private workspaces/profiles; no model is used and daily
  settings are unchanged. No build ran while an owned desktop test was active.
- Three final-build screenshots were inspected: contextual ordered-list placement,
  late insertion with adjacent media, and the actual 520 by 740 Chinese/light
  window. The image selection overlay is absent; context and footer controls
  remain reachable. Nested scroll areas and the transfer dialog still leave room
  for more direct writing interactions; these screenshots do not prove overall
  accessibility or product maturity.
- All 230 product inputs match manifest 03. All three private launchers are
  terminal; the process audit finds no owned groups, recorded Electron/Host PIDs
  or matching test profiles alive. `transfer-context-verification-01.json` records
  source/test/documentation/compiled-artifact/evidence hashes and the process audit.

## Remaining program work

Direct cross-canvas dragging, within-list Markdown placement, more direct editing
interactions, wider conversion/provider fidelity, keyboard/accessibility, sustained
large-library performance, retention, synchronization, publication and collaboration
remain open. Context previews retain the original renderer's media/embedding limits.
This increment does not claim Notion or Obsidian parity.
