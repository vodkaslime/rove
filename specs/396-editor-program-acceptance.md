# Three-layer editor acceptance

Status: accepted on 2026-12-17 within the explicit qualification boundaries below.

This closes only the forty requirements originally defined in [199](199-document-editor-program.md).
It introduces no extra product layer or replacement runtime. The native BlockNote
format and ordinary source-preserving Markdown remain different canonical formats.
The built-in editor retains integrated preferences and outside module configuration.

## Requirement-by-requirement review

The functional records in [392](392-editor-program-current-build-audit.md) retain
the exact implementation files, scenario hashes, passing run/build boundaries and
failed attempts for every row below. They comprise 55 distinct Linux workflows
in 38 files. The table preserves each original proof requirement; a scenario name
alone is not acceptance. Final regression and quality results are recorded below.

| ID | Original requirement | Original proof contract |
| --- | --- | --- |
| D01 | Direct editing; readable headings, lists, quotes and links; source access | Real desktop edit/render/source round-trip |
| D02 | Inline bold, italic, strike, highlight, code and links; keyboard and selection toolbar | Desktop interactions and document bytes |
| D03 | Paragraph, headings, nested lists, quote, divider, callout, toggle and code blocks | Create/edit/save/reopen each type |
| D04 | Searchable keyboard-accessible slash menu | Desktop keyboard insertion |
| D05 | Block dragging, nesting, duplication, deletion and type conversion | Desktop actions, undo and restart |
| D06 | Cross-block selection and structured clipboard transfer | Browser/desktop copy/paste, loss checks |
| D07 | Visual tables: cells, rows, columns, widths, pasted data | Desktop table journey |
| D08 | Paste/drop images; resize, caption, alt text, replace and original | Clipboard/drop, asset bytes and reopened note |
| D09 | One-step new document; editable title and default local directory | Fresh profile journey without path prompts |
| D10 | Automatic actual-file saves and saving/saved/error/retry states | Disk reads after typing without Save |
| D11 | Attachment ownership survives rename, move, restart and export | Portable copy opened separately |
| D12 | Durable recovery, external-write conflicts and failed saves | Crash/failure/concurrent-writer tests |
| D13 | File/title management, move/copy/trash/restore | Real filesystem and UI journey |
| D14 | Fast title switcher, recents, favorites, back/forward | Keyboard and restored navigation |
| D15 | Integrated preferences and outside configuration | Live Settings changes and stale-write refusal |
| D16 | Structured-document find/replace, options, navigation and undo | Rich content, marks, metadata, folded matches and restart |
| D17 | Multiple structured-document views, pinning and retained position | Independent views, navigation and restart |
| D18 | Reading mode, statistics and full reading-position restoration | User-visible controls and restart |
| D19 | Optional side-by-side block columns and mixed-content composition | Pointer/keyboard layout editing and persistence |
| K01 | Full-text search across notes with snippets and filters | Indexed fixture set and UI results |
| K02 | Heading outline and section navigation | Desktop click/keyboard navigation |
| K03 | Internal links, autocomplete, backlinks, hover preview and rename maintenance | Linked-note journey and persisted IDs |
| K04 | Block/section references and embedded documents/blocks | Source updates and stable reference tests |
| K05 | Tags, properties, templates and reusable fragments | Save/reuse/query across restart |
| K06 | Local PDF preview and audio/video playback, generic file cards | Actual fixtures and runtime loading/playback |
| K07 | URL links, bookmark cards and supported embeds | Explicit fetch/embedding error and success paths |
| K08 | Math and Mermaid rendering/editing | Rendered formula/diagram and source preservation |
| K09 | Version history, diff and restore | Historical content and current-write conflict checks |
| K10 | Markdown/HTML/PDF import/export and asset portability | Round-trip/content comparisons and PDF inspection |
| K11 | External file changes, conflict resolution and merge | External editor/Agent changes, retain both variants |
| K12 | Source/direct-editor fidelity, unsupported-content preservation | Format corpus and round-trip tests |
| A01 | Selection Agent actions with preview, accept/reject and undo | Approved cloud Agent desktop journey |
| A02 | Stable block-aware external read/edit/configuration APIs | Original Inspect discovery and competing edits |
| A03 | Module-defined charts/controls/dashboard blocks | Independent module registers and renders block |
| A04 | Explicit static snapshot versus updating content, terminal linkage | Real terminal capture and live-provider update |
| A05 | Extension persistence and readable fallback when provider stops | Save/restart/disable/re-enable with content intact |
| A06 | Extensible insert menu, selection actions, transforms and exporters | Independent module registration and disposal |
| A07 | Cross-device synchronization with offline changes and conflict handling | Two independent clients/stores and reconnect |
| A08 | Portable sharing and publication | Separate consumer opens published/exported artifact |
| A09 | Comments, suggested edits, simultaneous editing and access control | Two-client collaboration and denied-write checks |

## Changes since the functional audit

[393](393-module-view-writing-focus.md) qualifies passive module view discovery
without stealing the selected editor or caret. It does not retrospectively prove
the cause of the earlier untraced startup observation. Its controlled reproduction
and seven existing module/workspace workflows pass.

[394](394-editor-screen-reader.md) qualifies actual Linux Orca/AT-SPI writing,
selection, table reading, private suggestions, file navigation, save/conflict
announcements and live EN/ZH names. It fixes editable names, comparison-dialog
focus restoration and a retained-table reopening crash. Two actual reader
workflows, eight affected desktop workflows and the original ten gates pass
within that checkpoint's explicit source/build boundary.

[395](395-editor-sustained-media.md) measures native and Markdown writing with
local PNG, audio, video and PDF content. The original resource owner now bounds
idle image reuse and validates file versions before reuse. Media sessions,
permission checks, filesystem ownership and the original Harness PDF runtime
remain unchanged. The preceding failures, cache diagnosis and attempted correction
remain part of the evidence rather than being converted into passing runs.

## Final verification

The final source/desktop boundary is accessibility build 15, whose 1,192 compiled
outputs equal build 14. Relative to build 11, captured changes are limited to the
original resource owner, its tests and the new sustained-media scenario. Earlier
module-focus and accessibility corrections retain their own passing source-bound
records. The final full logic run also covers the cached-opening correction whose
previous complete baseline had one failing case.

- **All 1,453 editor logic cases pass** across 168 files, with zero failures,
  cancellations, skips or pending cases. The complete run takes 631.8 seconds;
  the earlier interrupted retries remain interruptions, not passing runs.
- **All ten original engineering checks pass**, along with the additional focused
  accessibility/sustained-media type check. Captured inputs remain unchanged.
- **All eleven affected desktop workflows pass** on build 15: writing, clipboard,
  tables, find/replace, native/Markdown image authoring in primary/private editors,
  local media/PDF, independent export/import, undo and restart.
- **The complete sustained-media workflow passes**: fifteen cycles in 181.0 seconds,
  input p95 39.3/35.2 ms for native/Markdown, warmed PSS growth 211.7 MiB below the
  unchanged 285.0 MiB bound, retained heap growth 3.77 MiB, zero tracked URLs/workers
  or media nodes after disable, verified restart content and fifteen attachment
  hashes. This does not establish a memory plateau or hours-long leak freedom.
- **Actual editor screen-reader qualification remains recorded in 394**: native
  Orca keys, AT-SPI focus/selection, speech-provider output, tables, suggestions,
  autosave, conflict comparison and EN/ZH naming; two reader workflows and eight
  affected desktop workflows pass within that build boundary.

Nine final-increment screenshots were inspected, including failed attempts,
restarted playback, rich image controls, native PDF/media, independent HTML and
Chinese/light narrow preferences. The 4,018 earlier preserved evidence files and
all 1,395 accessibility-receipt files remain byte-identical. The sustained-media
receipt preserves its successful and unsuccessful runs separately. The final
forty-row record retains every original proof contract and baseline build/run
mapping, adding these quality results without claiming that all older workflows
were rerun on build 15.

No required implementation or declared qualification remains open for this
three-layer program. Further interoperability, platform, hosted-service and
long-duration qualification remains distinct from acceptance of these contracts.

## Qualification limits

Acceptance is scoped to the recorded Linux desktop/browser workflows. Actual
Orca speech-provider output uses an ALSA null device; it is not audible usability
research. Native Wayland, other operating systems/readers/input methods/codecs,
hour-long memory behavior, arbitrary migration corpora and production hosted
services are not established by these runs.

Agent review mechanics use deterministic providers in the current audit. Real
approved-cloud evidence remains the older source-bound qualification in specs
227 and 231; no new model inference is performed here. Local WebDAV and independent
stores prove sync/conflict behavior, while local HTTP/HTTPS services and separate
clients prove sharing/collaboration. These results do not certify a hosted sync
service or verified personal identities. Named bearer invitations remain grants,
not personal accounts.

Native/Markdown conversions disclose format limits. General Word layout fidelity,
Obsidian plugin semantics and feature-for-feature Notion parity are outside these
forty contracts. Those boundaries are not silently relabeled as implemented
features or new release blockers.
