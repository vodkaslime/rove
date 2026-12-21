# Markdown document references

Date: 2026-12-11. Status: scoped Linux source implementation verified; full program incomplete.

This increment extends K04 of the active [document editor program](199-document-editor-program.md)
to ordinary Markdown. It does not accept the complete three-layer program.

## User experience

Live Markdown displays authored document embeds such as `![[note]]`,
`![[note#Heading]]`, `![[note#^paragraph]]`, `![Label](note.md#heading)` and
reference-style Markdown images whose destination is another document. Local
media remains media. Code, HTML, metadata and escaped examples do not become
document embeds. Existing `[[` completion also works after `!` and inserts a
relative Markdown destination or the existing native-note identity.

An embed displays a read-only rich passage and an action to open its source.
Editing its source syntax uses the original CodeMirror buffer, undo and autosave.
Native notes can also be embedded through their existing stable identifiers.
Embedded Markdown resolves nested references, relative images and attachment
links against the source file, including definitions outside a selected section.
Cycles and excessive expansion retain explicit status rather than hanging.

Ordinary `.md` files retain their authored bytes. Reading, refreshing and changing
the viewing mode never writes a hidden document snapshot or converts the file to
Rove JSON. If a source disappears, the current mounted preview retains its last
successfully read content with an unavailable-source message. That transient
display is not a durable backup: reopening without the source reports its absence.
Native `rove.reference` blocks retain their independent saved-copy behavior.

## Ownership and integration

CodeMirror owns widget mounting, source selection and measurement. React portals
remain in the original module tree. A session-owned source reader shares guarded
Host reads and the existing refresh clock, and releases caches when its subscribers
leave. No replacement runtime, file store or model execution is added.

The existing BlockNote renderer supplies the read-only rich view. Conversion is
display-only; local resources use the original bounded `files.resource` route or
the managed attachment route as appropriate. Raw HTML is displayed as code and
remote media is not implicitly fetched. Source text and media URL placeholders
are never persisted by the preview. Source stop, navigation and original module
disposal withdraw callbacks through existing lifetimes.

## Verification

- Seven initial focused tests pass in `markdown-transclusion-focused-01.log`.
  They cover exact reference/anchor positions, section definitions, relative
  resource origins, Wiki dimensions, nested cycles, shared reads, missing sources,
  the global expansion budget and native rich sections.
- The existing 200-test editor suite passes in `markdown-transclusion-domain-01.log`,
  before the later preview-resource and definition-display fixes.
- The first desktop attempt exposed an actual empty image: the native image
  resolver did not route ordinary `rove-file:` URLs to its existing source resource
  reader. The session now consistently selects the appropriate reader for image
  resolution, leases, blob reads and resource subscriptions.
- `markdown-transclusion-desktop-02.log` passes the real Linux journey on build 03:
  decoded local image pixels, rich/section/paragraph/native embeds, completion,
  live updates, no owner writes, source editing, undo/redo, actual autosave, mode
  switching, source loss/recovery, cycles, module stop/start, app restart and a
  520px Chinese/light window. Page and console errors are empty; no model calls occur.
- Visual inspection of that build found reference definitions rendered as prose.
  The display preprocessing now resolves reference-link suffixes and removes those
  definitions. A strengthened desktop assertion and a domain case cover the fix;
  both pass on final build 04. The new domain assertion initially expected the
  wrong canonical URI spelling; it now uses the existing `documentLink` contract.
  That failure remains recorded in `markdown-transclusion-domain-02.log`.
- `markdown-transclusion-domain-03.log`: all 208 editor tests pass, including the
  eight new transclusion tests. `markdown-transclusion-build-04.log` records the
  final source build; existing chunk-size warnings remain.
- `markdown-transclusion-regressions-01.log`: all 13 serial Linux desktop journeys
  pass on build 04. Coverage includes attachments and repair, custom module blocks,
  portable exports, native references, canonical source, Markdown media, source
  autosave/conflicts, mixed links, file moves and the new Markdown references.
  The last journey includes strengthened unavailable-after-remount assertions:
  leaving and reopening a missing source does not fabricate a persistent copy.
  Final dark/wide and actual 520px Chinese/light screenshots were inspected; the
  stray definition text is absent and the embed has no horizontal overflow.
- Renderer types pass in `markdown-transclusion-renderer-types-02.log`; final
  scenario/domain types pass in `markdown-transclusion-scenario-types-final.log`;
  Host types pass in `markdown-transclusion-host-types-01.log`.
- Locale, original Harness integrity, API freshness, 73 Slots and three Slot tests
  pass in `markdown-transclusion-locale-01.log`, `markdown-transclusion-integrity-01.log`,
  `markdown-transclusion-api-01.log`, `markdown-transclusion-slots-01.log` and
  `markdown-transclusion-slot-tests-01.log`. The locale check covers 1,983 EN/ZH
  messages in 207 owned sources. No real-model requests are needed for this increment.

Evidence uses temporary profiles/workspaces. Daily settings and frozen release
artifacts are unchanged. Remaining work includes multiline source decorations,
richer reference authoring, broader nested-content corpora, cross-workspace bundles,
preview parsing/cache performance and the program's wider quality and delivery
requirements. This evidence does not establish Notion/Obsidian parity.
