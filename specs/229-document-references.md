# Document, section and block references

Date: 2026-12-11. Status: scoped native implementation and affected Linux regressions verified.

This increment advances K04 in the full three-layer document program. The native
structured editor can author stable links and embed another document, a heading
with its section, or a single block including its nested content. Ordinary Markdown
transclusion and broader quality qualification remain part of the unchanged goal.

## Experience

Type `/reference` and choose **Insert reference**. Search the source document,
choose a whole document, heading/section or block, and insert a link or embedded
content. A section ends at the next sibling heading of equal or higher rank.
References follow stable document and block identities, not heading text or paths.
Removing a passage does not silently select another passage with the same title.

Embedded content is a read-only rich view with a source link. Viewing and source
refreshes never save the owning document, add undo events, open hidden tabs or
change the source. Local source edits and guarded disk reads refresh presentation.
Missing, unreadable or ambiguous sources fall back to the saved copy with an
explicit message; nested fallback copies remain frozen as well. Cycles and bounded
expansion have visible notices. Opening the source uses original document navigation.
Embeds contribute saved-content backlinks; links inside captured snapshots do not
become additional authored backlinks.

The contextual reference menu offers **Update saved copy** and **Make independent
copy**. Both use ordinary guarded edits, local autosave and undo. Updating a copy
requires a fully resolved source; detaching can also use an unavailable source's
retained copy. Detached blocks receive independent identities and preserve rich
and opaque content. Reading and review surfaces cannot invoke these actions.

## Format and ownership

The reserved `rove.reference` block uses the existing preserved-node schema:

```ts
{
  id: string,
  type: 'rove.reference',
  props: {
    href: 'rove-note:<documentId>#<encodedBlockId>',
    scope: 'document' | 'section' | 'block',
    title: string,
    snapshot: DocumentBlock[],
  },
  content: InlineContent[], // readable saved summary
}
```

The original block schema, Cordis module lifecycle, Host filesystem, authorization,
Settings and private RPC remain authoritative. No replacement execution environment
or distributed collaboration runtime is introduced. Independent providers cannot
claim the reserved reference type. Original read-only Inspect documents the format.

A session-owned source reader shares pending reads and refreshes only while views
subscribe. It uses a 1.8-second clock, at most 64 cached source identities per
refresh and the existing guarded `notes.resolveLink` route. A complete expansion
shares a 1,000-block budget and bounds recursive references at eight levels.
Explicit user refreshes of stored data use the same conditional ProseMirror payload
step as module-defined blocks, retaining its cross-pane undo protection.

Rich previews reuse the maintained read-only block renderer. Their display IDs are
separate from actual source IDs, preventing repeated embedded content from colliding
with navigation targets. Providers receive a read-only surface. Preview disposal
and session caches belong to the original editor lifetime. Provider failures and
invalid reference payloads retain the original readable data through local fallback.

## Portability

Native packages retain reference data and captured attachments. Markdown/HTML/PDF
exports render the saved copy, never execute a provider or silently read current
linked files. Conversion details explain this boundary; the context menu can update
the saved copy before export. Rich formatting and attachment assets remain part of
the existing export pipeline. Independent published copies cannot follow live links
without the source workspace. Snapshot limits fail export explicitly rather than
silently cutting content.

## Verification ledger

- Build 01 and the first eight focused tests passed. The first desktop attempt
  failed on an overly exact suggestion-option locator; the screenshot contained
  the correct command. The test now selects the command through the keyboard.
- Build 02 adds saved-copy refresh, independent-copy conversion, frozen nested
  fallback and the shared conditional-payload helper. The second desktop attempt
  exposed ambiguous implicit select labels. The controls now provide explicit
  translated accessible names.
- Build 03 includes the read-only Inspect description and native-source search.
  Build 04 also assigns unique identities when saving expanded nested copies.
- `document-reference-desktop-03.log` caught an evidence race: the fixture read
  bytes from before redo autosave finished. Byte-preservation comparisons now wait
  for the actual Saved locally state rather than just counting reference nodes.
- `document-reference-desktop-04.log` exposed a real focus defect: removing the
  reference action menu left the selection on an earlier link, whose preview
  intercepted subsequent clicks. Build 05 moves selection and focus to the changed
  block through ProseMirror. The next attempt passed those operations and failed
  only at the wrong built-in module fixture selector; it now uses Installed module
  @rove/editor, matching the original module manager.
- `document-reference-regressions-01.log`: all nine serial build-05 desktop journeys
  pass, including the full reference workflow, independent module blocks, original
  proposal/Inspect discovery, links, portable export/import, both PDF journeys,
  canonical source and technical writing. Original Inspect retains contract v5 and
  returns its reference description in a 7,393-character response, below the existing
  tool budget. The reference journey verifies actual
  local file bytes, decoded image pixels, rich saved-copy export, source deletion,
  external rename, cyclic references, copy refresh/detach and undo, reading mode,
  editor disable/re-enable and application restart. No model requests occur.
- `document-reference-domain-03.log`: all 200 editor tests pass on build-05 source.
  Nine focused reference tests cover section bounds, stable IDs, unavailable
  source copies, frozen nested fallback, cycles, global expansion limits, deduped
  reads, backlink ownership, static export assets and original lifecycle disposal.
  `document-reference-focused-02.log` also passes all 16 reference/provider/step
  tests. The eight-test first attempt remains in `document-reference-domain-01.log`.
- Renderer types pass in `document-reference-types-05.log`; scenario/domain types
  pass in `document-reference-scenario-types-02.log`; unchanged Host types pass in
  `document-reference-host-types-01.log`. The initial renderer type attempt predates
  rebuilding the shared locale declarations; that failure remains recorded.
- EN/ZH verification passes 1,980 messages and 205 owned sources in
  `document-reference-locale-02.log`. Original Harness integrity, API, 73 Slots and
  all three Slot tests pass in `document-reference-integrity-01.log`,
  `document-reference-api-01.log`, `document-reference-slots-01.log` and
  `document-reference-slot-tests-01.log`.
- Visual inspection still found the upstream nested-block guide leaking into the
  embedded editor. Build 06 strengthens the scoped selector.
  `document-reference-desktop-final.log` passes the complete strengthened journey
  on that build, checking the actual pseudo-element and a 520px Chinese/light
  window with no horizontal overflow inside the reference. The missing-source
  screenshot now dismisses the ordinary inline-link preview through keyboard
  navigation so the fallback is visible. Final dark, missing-source and narrow
  light screenshots were inspected. `document-reference-build-06.log` is the final
  build; existing bundle-size warnings remain. Final scenario/domain types pass
  in `document-reference-scenario-types-final.log`; other code is unchanged from
  the build-05 type and 200-test evidence.

Evidence uses temporary Linux workspaces/profiles and source builds. Daily
profiles, frozen releases and the managed runtime are unchanged. These records
qualify the specified native workflows, not full Notion/Obsidian parity.

Remaining scope includes Markdown reference authoring/transclusion, larger and
more varied rich-content corpora, cross-workspace linked bundles, accessibility,
OS input, performance, crash recovery and all other open three-layer requirements.
