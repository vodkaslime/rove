# Current-build audit of the forty editor requirements

Status: functional audit recorded; cross-cutting acceptance remains incomplete.
All forty IDs have passing mapped workflows within the build boundaries below.
This is not full program acceptance or Notion/Obsidian parity.

This audit evaluates the original forty requirements from [199](199-document-editor-program.md)
starting from product build 174, with the reopening correction in build 175. It does not create new requirement IDs or turn every possible
format, platform or hosted service into a new release condition. The earlier
checkpoint evidence remains historical and byte-preserved.

The required distinction is between an implemented user path, a current-build
regression, an actual missing behavior and a qualification limit. A test filename
or a past passing increment alone does not accept a requirement. The same applies
to a synthetic provider response: it can verify Agent review mechanics without
verifying a real model's writing quality.

## Scope and execution

The current product has both native BlockNote documents and source-preserving
CodeMirror Markdown. They share the original module, Settings, filesystem,
permissions, attachment and lifecycle owners. Native document JSON and ordinary
Markdown remain distinct canonical formats. This audit does not add a runtime,
store, protocol or model route, or touch the daily desktop profile.

Each product build captures 755 inputs and 1,192 compiled outputs. The audit also
captures selected older regression scenarios outside that build-input set. The full 168-file editor logic suite runs
with bounded concurrency. Desktop workflows run serially in private Linux
Mutter/Xwayland sessions and separate profiles/workspaces. Existing fixed-path
artifacts are moved aside and restored before the runner reports completion.
Screenshots and failure records accompany the observed workflows.

## Requirement coverage

The table retains every original ID and proof contract. The mapped scenarios
exercise the required functional path; they are not blanket claims about all
formats or platforms. The result section below must name failures and retries.

### Daily writing

| ID | Original requirement | Current-build scenarios |
| --- | --- | --- |
| D01 | Direct editing; readable headings, lists, quotes and links; source access | [document-editor](../tests/document-editor-desktop.spec.ts), [markdown-files](../tests/markdown-files-desktop.spec.ts), [document-source](../tests/document-source-desktop.spec.ts), [document-recovery](../tests/document-recovery-desktop.spec.ts) |
| D02 | Inline bold, italic, strike, highlight, code and links; keyboard and selection toolbar | [document-writing](../tests/document-writing-desktop.spec.ts) |
| D03 | Paragraph, headings, nested lists, quote, divider, callout, toggle and code blocks | [document-writing](../tests/document-writing-desktop.spec.ts) |
| D04 | Searchable keyboard-accessible slash menu | [document-writing](../tests/document-writing-desktop.spec.ts), [markdown-block-insertion](../tests/markdown-block-insertion-desktop.spec.ts) |
| D05 | Block dragging, nesting, duplication, deletion and type conversion | [document-writing](../tests/document-writing-desktop.spec.ts) |
| D06 | Cross-block selection and structured clipboard transfer | [document-writing](../tests/document-writing-desktop.spec.ts) |
| D07 | Visual tables: cells, rows, columns, widths, pasted data | [document-writing](../tests/document-writing-desktop.spec.ts) |
| D08 | Paste/drop images; resize, caption, alt text, replace and original | [document-writing](../tests/document-writing-desktop.spec.ts) |
| D09 | One-step new document; editable title and default local directory | [document-editor](../tests/document-editor-desktop.spec.ts), [markdown-files](../tests/markdown-files-desktop.spec.ts), [document-source](../tests/document-source-desktop.spec.ts), [document-recovery](../tests/document-recovery-desktop.spec.ts) |
| D10 | Automatic actual-file saves and saving/saved/error/retry states | [document-editor](../tests/document-editor-desktop.spec.ts), [markdown-files](../tests/markdown-files-desktop.spec.ts), [document-source](../tests/document-source-desktop.spec.ts), [document-recovery](../tests/document-recovery-desktop.spec.ts) |
| D11 | Attachment ownership survives rename, move, restart and export | [document-files](../tests/document-files-desktop.spec.ts), [document-media](../tests/document-media-desktop.spec.ts), [document-portability](../tests/document-portability-desktop.spec.ts) |
| D12 | Durable recovery, external-write conflicts and failed saves | [document-editor](../tests/document-editor-desktop.spec.ts), [markdown-files](../tests/markdown-files-desktop.spec.ts), [document-source](../tests/document-source-desktop.spec.ts), [document-recovery](../tests/document-recovery-desktop.spec.ts) |
| D13 | File/title management, move/copy/trash/restore | [document-files](../tests/document-files-desktop.spec.ts), [document-media](../tests/document-media-desktop.spec.ts), [document-portability](../tests/document-portability-desktop.spec.ts) |
| D14 | Fast title switcher, recents, favorites, back/forward | [document-library](../tests/document-library-desktop.spec.ts), [document-views](../tests/document-views-desktop.spec.ts) |
| D15 | Integrated preferences and outside configuration | [editor-appearance](../tests/editor-appearance-desktop.spec.ts) |
| D16 | Structured-document find/replace, options, navigation and undo | [document-writing](../tests/document-writing-desktop.spec.ts) |
| D17 | Multiple structured-document views, pinning and retained position | [document-shared-panes](../tests/document-shared-panes-desktop.spec.ts), [document-views](../tests/document-views-desktop.spec.ts) |
| D18 | Reading mode, statistics and full reading-position restoration | [document-reading](../tests/document-reading-desktop.spec.ts) |
| D19 | Optional side-by-side block columns and mixed-content composition | [document-columns](../tests/document-columns-desktop.spec.ts) |

### Personal knowledge and local ownership

| ID | Original requirement | Current-build scenarios |
| --- | --- | --- |
| K01 | Full-text search across notes with snippets and filters | [document-library](../tests/document-library-desktop.spec.ts) |
| K02 | Heading outline and section navigation | [document-library](../tests/document-library-desktop.spec.ts) |
| K03 | Internal links, autocomplete, backlinks, hover preview and rename maintenance | [document-links](../tests/document-links-desktop.spec.ts) |
| K04 | Block/section references and embedded documents/blocks | [document-references](../tests/document-references-desktop.spec.ts) |
| K05 | Tags, properties, templates and reusable fragments | [document-reuse](../tests/document-reuse-desktop.spec.ts) |
| K06 | Local PDF preview and audio/video playback, generic file cards | [document-media](../tests/document-media-desktop.spec.ts) |
| K07 | URL links, bookmark cards and supported embeds | [document-web](../tests/document-web-desktop.spec.ts) |
| K08 | Math and Mermaid rendering/editing | [document-technical](../tests/document-technical-desktop.spec.ts) |
| K09 | Version history, diff and restore | [document-library](../tests/document-library-desktop.spec.ts) |
| K10 | Markdown/HTML/PDF import/export and asset portability | [document-portability](../tests/document-portability-desktop.spec.ts), [document-pdf](../tests/document-pdf-desktop.spec.ts) |
| K11 | External file changes, conflict resolution and merge | [document-external](../tests/document-external-desktop.spec.ts), [markdown-files](../tests/markdown-files-desktop.spec.ts) |
| K12 | Source/direct-editor fidelity, unsupported-content preservation | [document-source](../tests/document-source-desktop.spec.ts), [markdown-files](../tests/markdown-files-desktop.spec.ts) |

### Agent assistance, modules and delivery

| ID | Original requirement | Current-build scenarios |
| --- | --- | --- |
| A01 | Selection Agent actions with preview, accept/reject and undo | [document-selection](../tests/document-selection-desktop.spec.ts) |
| A02 | Stable block-aware external read/edit/configuration APIs | [document-proposals](../tests/document-proposals-desktop.spec.ts) |
| A03 | Module-defined charts/controls/dashboard blocks | [document-module-blocks](../tests/document-module-blocks-desktop.spec.ts) |
| A04 | Explicit static snapshot versus updating content, terminal linkage | [document-terminal](../tests/document-terminal-desktop.spec.ts) |
| A05 | Extension persistence and readable fallback when provider stops | [document-module-blocks](../tests/document-module-blocks-desktop.spec.ts) |
| A06 | Extensible insert menu, selection actions, transforms and exporters | [editor-extensions](../tests/editor-extensions-desktop.spec.ts) |
| A07 | Cross-device synchronization with offline changes and conflict handling | [document-sync](../tests/document-sync-desktop.spec.ts) |
| A08 | Portable sharing and publication | [document-publication](../tests/document-publication-desktop.spec.ts), [document-portability](../tests/document-portability-desktop.spec.ts) |
| A09 | Comments, suggested edits, simultaneous editing and access control | [document-comments](../tests/document-comments-desktop.spec.ts), [document-suggestions](../tests/document-suggestions-desktop.spec.ts), [live-editing](../tests/live-editing-desktop.spec.ts), [live-blocks](../tests/live-blocks-desktop.spec.ts), [document-sharing](../tests/document-sharing-desktop.spec.ts) |

## Qualification boundaries

- **A01:** the current deterministic scenario verifies original Agent/tool wiring,
  review, accept/reject, stale refusal and undo. The approved-cloud repetitions in
  [227](227-document-selection-agent.md) and [231](231-markdown-selection-agent.md)
  remain older source-bound evidence; this audit runs no inference.
- **K07:** local metadata/player fixtures verify explicit loading, errors and
  lifecycle. They do not certify current production YouTube/Vimeo availability.
- **D06, K10 and K12:** real local bytes and independent HTML/PDF consumers establish
  the tested interchange paths. They do not establish arbitrary Notion exports,
  Obsidian plugin semantics, Word layout fidelity or lossless native/Markdown
  conversion. Original single-note Markdown import is covered separately by [391](391-single-markdown-import.md).
- **A07–A09:** independent stores, local WebDAV/HTTP services, browsers and networked
  clients prove those contracts. Physical devices, public hosting and verified
  personal identity are distinct from these local functional results. A named
  bearer invitation supplies access control, not a personal account.

## Cross-cutting quality still requiring acceptance

Two concrete quality gaps remain after the functional baseline:

1. **Editor screen-reader workflows.** The existing actual Orca/AT-SPI suite covers
   Terminal and Modules, not native/Markdown writing, selection tools, table cells,
   document navigation or save/conflict announcements. DOM role queries, screenshots
   and ordinary keyboard tests are insufficient substitutes. Extend the existing
   private assistive-technology driver and verify actual announcements/focus.
2. **Media-heavy sustained use.** Existing measured long-prose and many-note corpora
   are valuable but do not measure a sustained mixed image/audio/video/PDF writing
   session. Add a bounded representative corpus and report input latency, whole-app
   memory and resource cleanup alongside exact save/undo/restart checks; do not infer
   these properties from the passing plain-prose benchmark.

Actual Chinese IME has scoped historical Xwayland/libpinyin evidence in [259](259-native-editor-input.md).
The broader cross-platform limits remain declared rather than silently treated as
passed. Native Wayland, macOS, Windows, other screen readers/input methods/codecs,
arbitrary migration corpora and hosted services cannot be inferred from Linux
regressions. They are not excuses to keep adding unrelated editor features.

## Findings and verification

The first full logic run on build-174 sources passes 1,449 of 1,450 tests. Its
remaining case reproducibly fails when a module awaits opening an already cached
Markdown file and immediately requests an external-link repair. `switchDocument`
starts the original sharing lookup; the public `open()` promise used to return
before that lookup completed, leaving the selected editor busy. Build 175 awaits
that original pending operation. It adds no queue, owner or new sharing request.
Two controlled delayed-lookup cases fail before the fix for both active/stopped
sharing, and all 18 reopening/external-link cases pass after it. Original hidden
backlink/peer draft guards remain exercised, rather than weakening their test.

Builds 174 and 175 differ in exactly two captured inputs: the original source
controller and its sharing-reopening test. Older desktop scenarios have separately captured test corrections and diagnostic records. Initial failures remain recorded:

- The foundation image assertion included ProseMirror separator images and failed
  before attachment upload completed. It now waits for the single actual image,
  requires decoded pixels after restart, compares decoded pixels with the original
  screenshot and requires the captured file to retain identical bytes across restart.
  The native clipboard may re-encode PNG compression; an intermediate byte-equality
  assertion against the screenshot was wrong and failed in run 03.
- The tabs test assumed an always-open library. It now opens the real adaptive
  library control before selecting a note; scroll, caret, undo, pins, close and
  restart assertions remain.
- Property-name search now supplies a datalist and therefore has combobox semantics.
  Its test selects the same labeled input rather than the obsolete textbox role.
- Technical Markdown reimport now explicitly selects the native conversion that
  its preview/formatting assertions require, following the intentional default
  original-source import introduced in 391.
- The reference journey deletes a source that it has also opened. The original
  recovery owner intentionally retains that source as a local draft. The test now
  reopens the source and reconciles it if the original recovery owner offers a
  comparison. A clean source may already follow the recreated file. Requiring a
  comparison unconditionally was wrong and failed in run 03. It keeps actual removal,
  fallback, reappearance, circular references, undo, export and restart checks.

Desktop run 01 on build 174 passes 23 of 25 workflows; run 02 passes 9 of 12.
Run 03 on build 175 passes 20 of 23. The last run's outer command received SIGTERM
while its detached desktop continued; the real inner test result, exact owned
process cleanup and restoration of historical evidence are recorded separately.
Run 04 passes all three corrected/diagnostic workflows. Run 05 passes three
consecutive terminal-linkage workflows without the diagnostic screenshot delay;
its outer command also receives SIGTERM after the detached desktop starts. The
inner result is zero and the original artifacts are restored independently. Run 06
passes the final terminal workflow, now requiring the actual viewport to reach
520 pixels before checking the localized connection dialog. The run-04 screenshot
was 1,288 pixels wide despite a requested resize; it is not narrow-window proof.

The run-03 terminal failure remains an **unresolved intermittent startup navigation
observation**. The editor tab existed but the companion module was active after
Open view. Later repeats pass without changing product navigation, so this audit
does not label the cause fixed or test-only. Diagnose this separately from the
passing terminal capture, connected updates, explicit snapshot saving, undo,
provider withdrawal, export and reconnect contracts.

Two full-domain retries received SIGTERM (exit 143) before producing a complete
result. Their cause is unknown; neither is a passing full run. The completed
baseline and focused correction above are the valid domain evidence. No inference
runs in this audit.



## Final functional coverage

| Evidence | Result and boundary |
| --- | --- |
| Original requirements | All 40 retained: D01–D19, K01–K12 and A01–A09 |
| Mapped desktop files | All 34 requirement-mapped files have complete passing workflows with matching final test hashes |
| Desktop breadth | 55 distinct successful workflows across 38 files; 20 files exercised successfully on build 175, the remainder on build 174 |
| Product delta | Build 174 → 175 changes only the cached-file opening wait and its reopening regression tests |
| Logic suite | Baseline 1,449/1,450; the reproduced failure and new delayed-lookup cases pass in the focused 18/18 run; two complete-suite retries were interrupted, not passed |
| Engineering | Final affected types and all 10 recorded checks pass |
| Visual inspection | 19 actual screenshots reviewed, including seven failure views and the final measured 520-pixel Chinese dialog |
| Preservation | 3,522 prior evidence files and 57 prior receipts retain their hashes; private desktop processes are no longer running |

The machine-readable requirement mapping, result receipt and independent verifier
are `.artifacts/editor-program-audit-requirements-final.json`,
`.artifacts/editor-program-audit-progress.json` and
`.artifacts/verify-editor-program-audit.py`. Initial failures and interrupted runs
remain in that receipt. The final source inventory and compiled-output hashes
identify exactly what was checked; build-174 evidence is not relabeled as build175.

Next required work is bounded: diagnose the intermittent view-selection failure,
exercise actual editor screen-reader flows, and measure a representative sustained
mixed-media corpus. Preserve the original forty proof contracts and the explicit
cloud/format/platform qualifications above. Optional features and untested
third-party combinations must not silently turn into new release requirements.
