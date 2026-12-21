# Reusable content across document formats

Date: 2026-12-14. Status: accepted within the Linux evidence below; the complete
three-layer editor program remains active and incomplete.

Templates and fragments should be discoverable from either editing surface.
Keep native documents and ordinary Markdown as their original formats. Use the
existing parsers, conversion warnings, attachment import, guarded filesystem,
Settings, lifecycle and undo owners; introduce no second content store.

## Required behavior

- One picker searches the original combined library, labels the source format,
  and offers the original edit-source action. Existing same-format reuse remains
  exact and retains its original implementation.
- Support all four cross-format operations: Markdown templates and fragments in
  native documents, and native templates and fragments in Markdown.
- Show the destination representation before applying a conversion. Clearly
  explain layout/custom-block simplification and snapshot versus live-reference
  behavior. Keep source items unchanged. Cross-format links retain their original
  targets; copied embedded passages are explicitly snapshots.
- Preserve supported inline formatting, lists, tables, technical content and
  local media. Copy local media into original managed attachment ownership when
  converting to native content; Markdown uses correct relative local references.
  Preview cannot silently fetch remote media or write files.
- Template conversion carries supported tags/properties. Fragment insertion
  changes body content only. Native and Markdown retain their own undo histories;
  one insertion is one undo operation, preserving exact surrounding Markdown.
- Recheck source versions and captured destination state. A changed source,
  selection, pane, file, read-only state or stopped module refuses stale work.
  Original file policy, resource limits and automatic/manual saving still apply.
- New files use the configured library directory and collision-safe names through
  the original Host. Cancellation and failures leave source content intact.

## Acceptance

Exercise all four directions in the actual private desktop with text, mixed
formatting, tables, images, properties and explicit conversion warnings. Verify
actual files/assets, unchanged sources, complete undo, stale refusals, cancellation,
module/app restart and Chinese/light/narrow controls. Inspect rendered previews.
Run affected reuse/import/export/controller/Host tests and original type, locale,
Harness, API and Slot gates. Preserve failed attempts and exact build boundaries.
No real-model inference is needed.

This increment does not complete general format parity, linked bundles,
cross-workspace libraries, remaining retention, broader quality, publication,
synchronization or collaboration.

## Implementation

The built-in native and Markdown surfaces use `ReusableContentPicker` and the
original combined library search. Native slash insertion uses the same picker.
Standalone source surfaces without a document-session context retain their
existing compatible Markdown picker. Save/capture actions and same-format
instantiation continue to use their original owners.

`convertReusable` prepares destination blocks or Markdown plus explicit fidelity
messages. It captures and rechecks the reusable root, embedded document sources
and local attachment bytes. Parsing retains validated native/Wiki targets through
inert links; serialization does the same before restoring application URLs.
Canonical links to Markdown notes are distinct from imported attachment files.
Remote Markdown media becomes links without a network fetch; raw HTML becomes
code. Expansion-limit results are refused instead of persisted as truncated copies.

`DocumentSession.withImportedDocument` shares the original upload/import owner
with ordinary imports. Pending imports participate in attachment holds and module
shutdown. Destination edits run only after staging and repeated version/selection
checks. Fragment insertion retains original ProseMirror or CodeMirror history.
Converted Markdown templates are created by the existing guarded Host in the
configured library folder, with collision-safe names and relocated local links.
No extra content store, runtime, Settings owner or model inference is introduced.

Conversion details appear outside the independently scrollable preview, before
the destination name and apply button. They start expanded and remain readable
when the picker switches to one column in a narrow window.

## Verification and boundaries

- All **441 editor domain tests** pass in
  `.artifacts/cross-format-domain-03.log`, using three concurrent test workers.
  New Host/controller cases cover configured creation, source-version and policy
  refusals, collisions, exact Markdown bytes, manual saving, complete undo and
  a destination change during validation. New attachment cases use the original
  upload owner, block cleanup during pending work and withdraw insertion on stop.
  The 23 focused cases also pass in `cross-format-focused-03.log`.
- The complete four-direction journey passes on final **build 04, run 08** in
  `.artifacts/cross-format-desktop-08.log`. Actual local files verify tables,
  formatting, formulas, tags/properties, managed image/file bytes, canonical
  native/Wiki/section links, readable custom-block fallback, unchanged reusable
  sources and exact surrounding Markdown. It checks cancel, one-edit undo/redo,
  changed embedded sources, changed attachment bytes, changed native sources,
  outside destination edits, application restart and module disable/re-enable.
  No remote-media request or model request occurs.
- All **11 affected Linux desktop cases** have passing evidence: portable native
  export/import in build-03 run 05; all eight build-03 run-06 cases (cross-format,
  editing attachment ownership, Markdown embeds/export/links/references/resources/
  technical content); and both original same-format reuse journeys on final
  build 04 in run 07. The strengthened cross-format case passes run 08 against
  unchanged build 04. Run 07 itself remains recorded as a failed aggregate run.
- Final renderer types pass in `cross-format-types-04.log`. Final scenario and
  related-domain types pass in `cross-format-scenario-types-05.log`. The temporary
  scenario configuration includes the original CSS and worker declarations.
  Original i18n, Harness, shell, API, Slot freshness and three Slot tests pass
  in `cross-format-gates-04.log`.
- Three final screenshots in `.artifacts/cross-format-desktop-JkiYqr/` were
  inspected: both dark conversion directions and the Chinese/light single-column
  picker. The private native window requested 520 px; its actual renderer width
  is **540 px** (height 783), recorded in `evidence.json`. The final test checks
  the actual responsive breakpoint, stacked columns, visible conversion details
  and dialog bounds. Default application window minimums are unchanged.
- `.artifacts/cross-format-validation.json` maps runs and limitations.
  `cross-format-build-04-product-inputs.json` records 279 final product inputs;
  `cross-format-verification-inputs-08.json` records 89 verification inputs.
  Their hashes match after the final run. Earlier build/verification snapshots
  remain separate; the build-03 all-input snapshot predates the two added
  attachment tests, whose final inputs are in the verification manifests.
- `.artifacts/cross-format-process-audit.json` records all eight private desktop
  launchers terminal and **zero owned live processes**, using exact process
  groups and inherited private desktop paths. Daily settings were not modified.

## Preserved failures

Run 01 caught an incomplete paragraph-default fixture and an obsolete single-line
native-title selector. Run 02 reproduced native-to-Markdown canonical links being
stripped by the maintained serializer. Run 03 reached restart but used a
native-only region locator after restoring a source view. The strengthened run 04
reproduced canonical and Wiki link loss on Markdown intake. Run 05 reached module
restart but used an obsolete direct Disable button instead of its original
module action. Run 06 passes all eight cases. Run 07 verifies the final functional
flows, but its exact requested-width assertion fails because the private window
returns 540 px; both original reuse regressions pass. Run 08 checks actual
responsive geometry and passes. All logs and per-run error contexts remain.

Both link losses were fixed at the existing parser/serializer boundaries through
validated inert anchors. The serializer repair is also checked in actual
Markdown and HTML exports. Linked notes, including section targets, retain their
canonical destinations and are not mistaken for attachment imports. The final
layout change followed screenshot inspection of conversion warnings that were
previously buried below the preview.

Early renderer types found an accidental required prop and stale built locale
types; these were corrected before desktop build 01. A temporary scenario type
configuration omitted original CSS/worker declarations; its failed log remains,
and the corrected final configuration passes. These failures are not presented
as product acceptance.

This accepts the recorded local reuse workflows, not arbitrary format fidelity,
unbounded document sizes, every operating system, cross-workspace libraries,
linked bundles, publication, synchronization or collaboration.
