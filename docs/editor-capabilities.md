# Text editor capability checklist

Updated: 2026-12-17.

Rove needs a dependable daily writing experience, not just a list of commands.
Use Notion as a reference for direct block manipulation and mixed content, and
Obsidian for local ownership, Markdown and linked notes. Neither comparison
means that Rove currently has equivalent usability or reliability.

This is a concise product view of the existing forty requirements in
[the implementation program](../specs/199-document-editor-program.md).
[The capability audit](../specs/200-document-editor-capability-audit.md) retains
the detailed implementation and verification boundaries. The tables distinguish
an existing implementation from finished product acceptance; they do not add a
second roadmap or new requirement IDs.

The [functional audit](../specs/392-editor-program-current-build-audit.md) maps
all forty requirements to passing workflows: 55 distinct Linux journeys within
explicit build boundaries. [Actual Orca/AT-SPI workflows](../specs/394-editor-screen-reader.md)
now cover editor input, table reading, private suggestions, save/conflict messages
and focus restoration. [Sustained mixed-media writing](../specs/395-editor-sustained-media.md)
passes its declared input, memory, save, undo, disposal and restart checks.
All 1,453 editor logic cases, eleven affected desktop workflows and eleven
engineering/type checks pass. [The acceptance record](../specs/396-editor-program-acceptance.md)
closes the forty planned contracts within the recorded Linux qualification scope.

[Passive module discovery](../specs/393-module-view-writing-focus.md) preserves
the selected editor and caret; explicit Open still switches normally. This fixes
a controlled defect without asserting the cause of an older untraced startup
observation. The limits below retain the distinction between the implemented
contracts and broader format, provider, platform or competitor equivalence.

## Layer 1 — Comfortable daily writing

| Capability | Available now | Limits and further qualification |
| --- | --- | --- |
| Direct writing and rich formatting (D01–D02) | Native block editing; Markdown live, source and reading modes; inline styles, links, shortcuts and selection controls. Markdown block identities stay unobtrusive in live/reading modes while retaining keyboard editing, navigation and original source. Standalone identities no longer add empty paragraphs after images; identities attached to prose preserve the next paragraph's spacing. Reading hides insertion cursors and the page outline, retains a keyboard focus rail, and preserves text selection/copy. | Consistent selection, caret movement, typography, focus and discoverability across modes, including broader media density and accessibility. Native and Markdown are different formats, not lossless interchangeable views. |
| Block editing (D03–D06) | Headings, nested lists, quotes, callouts, toggles, dividers and code; slash menu, conversion, duplication, drag and structured copy/paste. Native blocks and reviewed Markdown passages can also move/copy within one document across independent windows on the same Host, in Live Markdown or source mode, with shared transfer undo and preserved references. Dropping saved content at its current position preserves file bytes, timestamps and existing undo/redo without a fake save or history entry. Mixed text/image/nested-checklist/code selections have scoped cross-window move/copy verification in both formats, including copied internal links and exact undo. | Consistent keyboard and pointer manipulation of broader widget/table combinations; broader cross-window and external-application fidelity. |
| Visual tables and columns (D07, D19) | Visual cells, rows, columns, widths and native composition; mixed table images and rich links. | Clear format limits, predictable complex paste/merge/rearrangement and accessible narrow layouts. Markdown tables cannot represent every native layout. |
| Image authoring (D08) | Local and explicit URL intake, clipboard/drop, alternative text, captions, replacement, original viewing, resizing and static PNG cropping; native and Markdown table images. Reading image actions appear on hover or keyboard focus without an empty control row; small-image captions remain readable, with localized failures, retry and remote status. File/collection imports can explicitly prepare local web-image copies with retry/cancel before saving. Crop preview preserves originals and uses existing undo/local saving, including private suggestions. | Authenticated/lazy web sources, historical discussion images during import, raw HTML inside Markdown and broader producer/format compatibility. Animation, rotation and filters are not implemented. |
| Create and save locally (D09–D10) | New native and Markdown notes receive a local destination and save automatically; saving and error states exist. | Broader interruption and filesystem qualification. An unnamed source buffer still needs a destination; it is distinct from creating a note. |
| Own the document and its media (D11–D13) | Local attachments, rename/move/copy, Trash, restore, failure recovery and external-write conflict handling. Saved history remains discoverable after moves/deletion, with reviewed cleanup and a separate opt-in automatic policy for all saved locations. Retained native/Markdown versions can be previewed, downloaded and recovered as a separate local note from Document Trash, preserving originals and adjusting relative/self-links. | Retention of other recovery originals; damaged/unknown archive recovery; wider filesystem/provider behavior. |
| Navigate and resume (D14, D17–D18) | Quick switcher, recent/favorite notes, tabs, multiple panes, outline, reading mode, statistics and retained positions. | Seamless return to complex selections and mixed media, narrow-window density and sustained-use polish. |
| Find and replace (D16) | Structured and source search, options, navigation and undo. | Broader complex-document and accessibility qualification. |
| Configure the module (D15) | Integrated appearance/editor preferences and external configuration access, including exact Markdown file/folder exclusions from discovery. | Consistent explanation, scope and presentation of preferences across editing modes. |

The baseline is **create → write/paste → rearrange → undo → leave → reopen**.
The latest content and attachments must reach real local files. A preview or a
passing isolated test does not establish this complete experience.

## Layer 2 — A dependable personal library

| Capability | Available now | Limits and further qualification |
| --- | --- | --- |
| Search and outline (K01–K02) | Mixed native/Markdown discovery, full-text search, snippets, filters and heading navigation. Users can exclude exact Markdown file/folder paths from listing and search; direct access, existing links and reference/attachment maintenance keep their original scope. | Broader real-library scale, sustained indexing responsiveness and recovery. |
| Linked notes (K03–K04) | Internal links, completion, backlinks, previews, heading/block references and embeds; reviewed repair after outside moves. | Wider Markdown dialects, cross-format reference fidelity and simpler handling of complex relocation. |
| Metadata and reuse (K05) | Tags, properties/frontmatter, reusable property definitions, templates and fragments. | Portable definitions and consistent naming, metadata and reuse across formats. |
| Multimedia and attachments (K06) | Local PDF viewing, audio/video playback and generic file cards. | Wider codecs/platforms, hours-long media sessions and complete external-app portability; the bounded mixed-media corpus now passes. |
| Web content (K07) | Links, bookmark cards, supported embeds and explicit image downloads, including local image preparation during document/collection import. | Authentication-dependent or lazy sources, broader embed providers, raw HTML inside Markdown and remote audio/video localization. |
| Technical writing (K08) | Code highlighting, math and Mermaid rendering/editing. | Broader syntax, consistent editing/reading behavior, accessibility and large-content performance. |
| History and outside changes (K09, K11) | Version comparison/restore, external observation, reviewed merge and preserved drafts; saved versions can be recovered as new notes even after their original source disappears. Guarded history cleanup also covers saved locations outside current discovery. | Wider concurrency/provider qualification, damaged-snapshot handling and retention of remaining recovery originals. |
| Import, export and ownership (K10, K12) | Single-note and collection Markdown intake, reviewed ordinary DOCX intake, Markdown/HTML/PDF exports, linked bundles and reading websites. Single Markdown files and supported ZIP/packages default to original source plus local attachments, with explicit conversion to a Rove document; opaque module data remains retained. | Real-world Notion/Obsidian/Word migration corpora; Word page/revision fidelity; clear conversion losses; broader independent-consumer verification. |

The baseline is **find → connect → reuse → move → recover → export** without
broken links, missing files or a mandatory cloud service.

## Layer 3 — Agent assistance and module composition

| Capability | Available now | Limits and further qualification |
| --- | --- | --- |
| Reviewed Agent edits (A01) | Selection actions through the existing Harness runtime, with preview, accept/reject and undo. | Wider real-writing quality and accessible review. Existing approved-cloud evidence is scoped, not blanket quality acceptance. |
| External module access (A02) | Discovery, saved reads, search, trusted selection/proposal APIs and configuration. | Cross-workspace access and broader independent-provider qualification. Saved reads and live unsaved selections must remain distinguishable. |
| Module-defined content (A03–A05) | Custom blocks, controls, terminal snapshots and explicitly connected output; saved fallback after a provider stops. | Broader provider lifecycle, export fidelity, performance and accessible interaction. |
| Extensible editing (A06) | Module actions, insertions, transforms and exporters use existing ownership, disposal and review mechanisms. | Broader practical provider coverage and consistent interaction with selection, undo and module withdrawal. |
| Cross-device sync (A07) | WebDAV-based offline changes, comparison, conflict handling and keep-both copies. | Broader networks, interruption/concurrency, provider coverage, scale and retention. This is not a finished sync service. |
| Share and publish (A08) | Portable reading exports/sites and explicit local/LAN publication with updates, expiry and revocation. | Internet hosting, authenticated personal access and complete publication storage recovery/retention. |
| Discussion and collaboration (A09) | Comments, private suggestions, reviewed merging, live native/Markdown editing and presence through the original Host. The desktop sharing dialog manages named reader/writer invitations, selected attachments, expiry, revocation and optional HTTPS. Document-only browser editors retain private drafts, support offline reading/writing with locally saved media, enforce same-profile ownership and require review before republishing. Recovery packages preview and restore original drafts and available binaries in another browser at the same sharing address. Reviewed local-file cleanup protects retained writing and reading copies and removes selected unused binaries atomically. Individual recovery records can also be explicitly reviewed and removed, including earlier or damaged records, with active-editor exclusion and unchanged reading copies, sibling records and attachments. Explicit Markdown invitations also work at the workspace root and outside discovered library folders, with matching online/offline attachment placement. See [sharing setup](document-sharing.md) and [recovery scope](../specs/380-recipient-recovery-packages.md). | Legacy raw JSON without invitation identity cannot be imported automatically. Retention of remaining recovery originals, broader interrupted/concurrent use, verified personal identities and hosted onboarding remain open. Same-origin browser storage may be cleared or evicted; offline preparation and secure-context APIs are required. Physical-device networking, IPv6, other platforms/codecs, accessibility and sustained use remain incompletely qualified. A named bearer grant is not a personal account. |

## Quality applies to every layer

- Actual OS input, Chinese IME, keyboard navigation, focus and screen readers.
  [Actual Orca/AT-SPI editor workflows](../specs/394-editor-screen-reader.md) cover
  native/Markdown input names, selected text, table reading, private suggestions,
  autosave, conflicts and live EN/ZH naming. Speech-provider output is verified
  with native keys; audible usability and other readers/platforms are not implied.
- English/Chinese, light/dark themes and narrow panes without hidden controls.
- Long documents, many notes, media-heavy memory use and extended sessions.
  The latest scoped measurements meet the unchanged 100 ms input p95 target in
  both formats across three 5,000-passage runs, with native p95 at 72.2–87.0 ms.
  Both formats also meet 50 ms at 2,000 passages, preserving actual saves, undo,
  media and restart. This closes the preceding measured native response gap;
  the separate mixed-media corpus also passes its declared three-minute bounds.
  Physical input across platforms and hours-long memory stability remain unqualified.
  See [the measured scope](../specs/388-native-writing-response.md).
- Real saves, close/restart/crash recovery and understandable failure/retry.
- Independent applications opening copied/exported documents and their assets.
- Original terminal, Cordis modules and Harness lifecycle remaining functional.

Existing Linux evidence is scoped. It does not establish equivalent Windows,
macOS, native Wayland, accessibility or long-running acceptance.

## Further development

1. Preserve the accepted writing, autosave, undo, recovery and module-lifetime
   contracts as practical daily use exposes additional edge cases.
2. Expand real-world library, migration and provider qualification while retaining
   portable content and understandable storage ownership.
3. Qualify more platforms, assistive technologies, physical-device networks and
   longer mixed-media sessions. Hosted onboarding and verified identities are
   separate product decisions, not implied by local collaboration acceptance.

Graph views, canvases and database-style views can be separate optional modules.
They do not substitute for these requirements, and they do not require adding
project management or task boards to the editor.
