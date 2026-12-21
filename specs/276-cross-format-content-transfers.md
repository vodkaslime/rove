# Cross-format document content transfers

Date: 2026-12-14. Status: implemented with scoped Linux acceptance; broader qualification and the editor program remain incomplete.

## Product requirement

Copy or move selected content between rich documents and ordinary Markdown from
the writing surface. A single destination picker must show both formats, an
actual destination preview and any conversion losses. Users should retain local
media, working references, exact unselected Markdown and a clear way to undo or
resume an interrupted operation. This extends spec 241; it does not replace its
original filesystem, document history, attachment ownership or transfer journal.

All four source/destination combinations remain required. Native-to-native
transfers retain their original lossless block behavior. Cross-canvas dragging,
broader writing quality and the complete three-layer editor program also remain
open; a Host operation is not acceptance of the writing experience.

## Client integration

The existing block menu and Markdown selection menu now share a mixed-format
destination picker. It shows the actual destination after insertion, converted
content, format warnings and affected files, followed by the original apply,
resume, undo and retained-original operations. The search field receives focus
after menu teardown. No permanent writing toolbar or second transfer owner is
introduced.

- Markdown selection capture maps CodeMirror's LF offsets back to exact source
  offsets, expands to complete body blocks and includes attached block markers.
  Frontmatter and untouched BOM/newline bytes stay with the original file.
  Manual dirty drafts are refused; automatic saving uses the original controller.
  Preview and application recheck document identity, selection, revision and disk
  version through the original native/source guards.
- The maintained BlockNote serializer/parser produces conversion fragments.
  Every selected native identity receives its own Markdown block target,
  including descendants, empty paragraphs, code, tables and media. Standard
  nested quotes retain column-group and column reference ranges in reading
  order; the preview explicitly discloses the layout conversion. Custom blocks
  retain readable fallback and original history, not their interactive behavior.
- Imported heading aliases and explicit markers can identify the same native
  block only when their original passage offset is the same. Raw HTML stays
  readable source. Reference definitions, escaped punctuation, nested quote
  children and technical source are adapted around the maintained parser;
  conversion normalizes CRLF only in its disposable input, never in the source
  file or retained recovery original.
- Local resources are copied through the original import/attachment owner and
  rechecked before application. The conversion retains that owner throughout
  review and releases it on replacement, cancellation and module stop, before
  the normal upload drain. Remote Markdown media becomes explicit links without
  network loading during conversion.
- Reading previews and library titles hide authored block identities. Live
  Markdown hides them outside the selected passage, while source view and the
  actual file retain them. Native callout and column HTML serialization now uses
  plain external DOM instead of depending on a mounted React renderer.

## Earlier Host foundation

The following checkpoint predates Client integration. Its test counts and source
hashes apply to that boundary only.


- The existing `BlockTransferRequest` accepts an exact raw Markdown range and a
  reviewed cross-format fragment. Conversion supplies content and source/target
  anchor mappings, never replacement source or destination files. Native
  selection IDs and descendants, Markdown heading/paragraph anchors, versions,
  destination identities and allowed insertion positions are checked by the
  shared planner.
- Native-to-native requests continue through their original planner. The new
  shared content planner handles Markdown-to-Markdown without serialization, and
  both cross-format directions with a supplied conversion. Actual Client
  conversion and its visual review are not implemented by this increment.
- Markdown ranges contain complete top-level blocks outside frontmatter/BOM.
  Partial fences, lists or paragraphs are refused. Existing fragment capture
  carries independent reference definitions; definitions in a moved selection
  remain available to unselected source links. Ordinary untouched source,
  frontmatter, mixed EOLs and BOM are not rebuilt.
- The original relocation owner adjusts relative resource and document links.
  Copying creates independent paragraph markers; colliding moved markers are
  renamed. Navigation's anchor enumeration follows duplicate heading identities
  by their original positions. Incoming links to both transferred content and
  existing passages whose heading suffix changes are repaired, including when
  copying at the beginning of a destination. Code and opaque native properties
  remain outside authored backlink rewriting.
- Conversion must map every selected native identity, including descendants, or
  every selected Markdown anchor to a distinct existing destination target.
  Heading/link rewrites are derived repeatedly from originals until stable;
  unstable self-changing heading targets are refused before writes. This does
  not establish the fidelity of a future converter's layout or block rendering.
- Insertion detects an unclosed surrounding Markdown block rather than letting
  a code fence silently consume the transferred content.
- The Host rechecks original-provider local attachments, their bytes and managed
  content addresses before publication and before subsequent forward writes.
  Missing or changed media leaves the source available. Undo can restore original
  document bytes even if an outside resource has subsequently disappeared.
- The existing checksummed journal now admits Markdown source/destination paths,
  stored conversion warnings and resource hashes. Publication remains destination,
  backlinks, source; undo reverses that order. Exact originals, native/Markdown
  history and attachment-recovery discovery retain their existing owners. Prior
  native journals remain readable. Configured nested hidden library locations
  are admitted by discovery and retain contained-path validation in recovery.
- Mixed transfers bind the complete catalog even when copying, because inserting
  a heading can change existing destination anchors. They retain the original
  document limits, 128 MiB aggregate before/after budget and a 64 MiB resource
  read budget. This is recoverable multi-file publication, not an atomic
  transaction or power-loss guarantee.

## Remaining qualification

The implementation retains all four source/destination combinations and the
original preview/apply/recovery contract. Remaining work includes wider actual
application corpora, complex/provider-specific layouts, larger libraries,
source/destination changes during slower imports and broader cross-window/module
interruption timings. Direct cross-canvas dragging and broader writing quality
remain in the full editor program. The current conversion is intentionally
lossy where Markdown has no equivalent layout or interactive provider behavior;
its actual preview and original downloads must remain available.

## Earlier Host foundation verification

- `content-transfer-domain-01.log`: 26/27 selected tests passed. The new refusal
  test exposed Markdown inserted into an unclosed code fence. Evidence is retained.
- `content-transfer-domain-02.log`: all 11 then-current new tests pass after
  checking the actual insertion boundaries.
- `content-transfer-domain-03.log`: all 14 new scenarios pass, including actual
  guarded filesystem writes in all new directions, complete original-file undo,
  attachment recovery ownership, hidden library roots and real Host termination.
  The private crash fixture reported its terminated PID and was awaited terminal.
- `content-transfer-domain-full-01.log`: all 494 editor domain/Host tests pass
  against the final product source. This includes the previous 480 cases and
  all 14 new cases; existing native transfers, navigation anchors, media,
  attachments, history and source editing retain passing source-level evidence.
- `content-transfer-host-types-02.log` and
  `content-transfer-renderer-types-02.log`: final Host and renderer types pass.
- `content-transfer-locales-01.log`: all 2,598 English/Chinese messages pass.
  `content-transfer-gates-01.log`: original Harness, shell, API and Slots gates,
  plus all three Slot tests, pass.
- `content-transfer-source-inputs-01.json`: all 223 scoped product inputs match
  before and after the full suite. The verification record hashes those inputs,
  the new/affected test sources, logs and specifications. Earlier failing
  evidence is retained rather than overwritten.

These earlier results cover only the Host foundation. Client and final-build
acceptance are recorded separately below.

At that checkpoint no desktop build or instance had been started, and desktop
output still belonged to spec 275. Subsequent tests below use temporary profiles
and workspaces. No daily settings, model configuration, local inference or user
workspace documents are modified.

## Client and final-build verification

- `content-transfer-domain-full-04.log`: all 498 editor domain/Host cases pass,
  including exact-source selection, held-import disposal and actual Host
  termination/recovery. This boundary precedes the final CRLF parser fix.
- `content-transfer-converter-18.log`: all four real Chrome converter cases pass
  with the final parser. They cover maintained exporter/parser behavior, nested
  lists/quotes, columns, technical blocks, images, tables, file/media references,
  empty/custom blocks, heading aliases, escaped literals, reference definitions,
  remote-media inertness and CRLF input. The earlier 19-case focused Client suite
  also passes in `content-transfer-client-02.log`.
- `content-transfer-build-05.log`: final desktop build passes. Comparing product
  input manifests 03 and 04 shows exactly one changed source:
  `client/markdown-parse.ts`, normalizing CRLF only in disposable parser input.
  No product source changes follow this build.
- `content-transfer-desktop-06.log`: all nine final-build cases pass, covering
  mixed/native transfers, reusable content, columns, portability, Markdown
  clipboard lifetime/rich intake, references and technical content. Actual
  desktop preview inspection exposed the CRLF list defect before this build.
- `content-transfer-desktop-08.log`: the strengthened complete mixed-format
  journey passes. Copies insert at the beginning and moves at the end, checked
  against actual saved files. It retains all three added format pairs, image
  pixels and local bytes, incoming references, complete original-file undo,
  restart, manual-draft refusal, changed-destination refusal and a measured
  520-pixel Chinese/light window. The existing native-to-native case passes in
  desktop 06.
- Final Host types use `packages/editor/tsconfig.host.json` (log 07); renderer
  types use log 08. Locale log 04 verifies 2,607 English/Chinese messages.
  Original gates log 03 passes Harness, shell, API, Slots and all three scanner
  tests. The empty root Host reference configuration is not type-check evidence.
- Inspected final-build desktop-06 screenshots show native-to-Markdown preview,
  Markdown-to-native nested lists/table/media, and a 520 by 740 Chinese/light
  dialog with reachable close/action controls. This is scoped presentation
  evidence, not broader accessibility or ordinary-writing acceptance.
- All 226 final product inputs match manifest 04. Eight private launchers are
  terminal, no owned processes remain, and the killed Host fixture PID 2502127
  is absent. `content-transfer-verification-02.json` records input, test, build,
  evidence and screenshot hashes plus the process audit.

Earlier failures remain preserved. Converter attempts exposed distinct-anchor,
detached callout/column, nested-quote, reference-definition, escaped-marker and
CRLF defects. Desktop 01 exposed initial search-focus loss; 02–04 exposed fixture
count/link/selector defects. Desktop 05 passed seven cases and failed two stale
test assumptions (a shadowed destination variable and the old exact tab title).
Desktop 07 exposed an exact-label locator including nested option text; the
corrected role locator passes in 08. None of these failed attempts is counted as
passing evidence, and no desktop artifacts were rebuilt while an owned desktop
test instance was running.
