# Rich clipboard intake for Markdown

Date: 2026-12-14. Status: scoped Linux desktop acceptance recorded; complete editor program open.

## Problem and behavior

Ordinary Markdown currently receives plain text or separate files from the
clipboard. A selection copied from a browser or a rich Rove document loses its
headings, emphasis, lists, tables and inline images. The new writing-surface
handler imports HTML through the original document parser, converts it through
the original Markdown serializer and commits one original editor transaction.
Ordinary text, code clipboard MIME, explicit plain paste and table-cell inputs
retain their existing handlers.

Attachments use the original DocumentSession import owner. Embedded images and
authorized OS clipboard images become local managed files; existing workspace
assets use original resource leases and content-address checks. Canonical
document links retain their targets. Generated Markdown uses paths relative to
the destination. Remote media stays linked. There is no replacement runtime,
attachment registry, network downloader or storage system.

The existing footer indicates preparation. A failed or stale preparation retains
current writing and reports an actionable error. Document identity, revision,
selection, visibility and module lifetime are checked before publication. The
original controller still checks actual file changes, saving preferences, exact
untouched source and full undo. Clipboard work cannot publish into a different
document or a withdrawn view.

Native document-wide selection now uses the original ProseMirror `AllSelection`
after the existing first-press block selection. This includes leading/trailing
media that upstream's document-wide `TextSelection` could omit. Repeated Select
All retains the full document; table selection retains its original owner.
Portable-copy preparation still belongs to the original clipboard owner. An
immediate Markdown paste reads managed URLs through original leases, and stages
their HTML data attributes along with `src`/`href` for the existing importer.

## Required evidence

- Independent browser copy and actual OS paste into a named Markdown file:
  headings, emphasis, links, nested lists, checkboxes, table and embedded image.
- Native document copy, canonical links, root/nested destination paths, original
  local image bytes and decoded previews after module and application restart.
- One-step undo/redo, untouched BOM/mixed line endings and explicit manual-save
  preference; ordinary text, inline formatting and plain/code paste remain usable.
- Delayed OS image preparation, changed text/selection/document, newer paste and
  module withdrawal cannot apply stale content. Missing attachments keep writing.
- English/dark and Chinese/light compact writing, applicable types, original
  integration gates and affected regressions. No models or daily-profile changes.

## Remaining scope

This increment does not complete general cross-format block moves, their
backlink/anchor migration or recoverable move journal. Broader outgoing clipboard,
media/application/provider fidelity, other platforms, performance, retention,
publication, synchronization, collaboration and the three-layer program remain
incomplete. Acceptance results and exact build boundaries will be recorded below.

## Development evidence

- Run 01 uses the preceding spec-274 desktop build. Actual independent Chrome
  copy/paste loses headings, emphasis, lists, table structure and the local image.
  The disk-content assertion fails; the original capture and log are retained.
- Build 01 implements the original-owner conversion and passes the 480-case
  editor domain suite, renderer/scenario types and original locale/Harness/shell/
  API/Slot gates. Runs 02–03 qualify delayed local-image refusal, newer paste and
  module withdrawal. Native copying exposes a trailing-image selection omission;
  selecting the current block alone is not a valid whole-document test.
- Build 02 replaces raw IPC failures with actionable localized clipboard errors,
  dismisses the old error on a new paste and supersedes pending rich preparation
  with ordinary/plain/file paste. Runs 04–05 retain actual native clipboard
  payloads proving that the original first press selects a block and its second
  document-wide text selection still omits the final image.
- Builds 03–05 correct full native selection and keep table handling separate.
  Run 06 also exposes a test-fixture mismatch: an Electron native MIME item is
  not Chromium's custom clipboard metadata. The corrected donor uses an actual
  browser copy event and OS clipboard; code MIME then retains its plain source.
  Run 07 qualifies complete native media copying but exposes an immediate-paste
  failure: the importer's `data-url` props restore an unstaged managed URL.
- Build 06 stages matching resource attributes consistently. All preceding
  failures remain evidence; no smaller content assertion replaces them. The
  complete final journeys also exercise whole-document cut/undo, root/nested
  resource links, manual saving and module/application restart.
- Run 08 passes delayed-paste lifetime and immediate workspace-asset intake.
  Its additional native cut/undo assertion compares omitted properties with
  defaults materialized by ordinary native editing. The fixture now uses the
  complete saved defaults and includes an additional opaque property; the exact
  complete-block equality assertion is retained. Run 09 passes the full rich
  journey, including that cut/undo, code/plain paste, automatic/manual
  actual-file writes, module/app restart and Chinese/light compact writing.

Inspected final-build screenshots retain existing writing-quality gaps: live
Markdown list/checkbox syntax differs from native blocks, small adjacent panes
provide limited writing space and the application diagnostic label wraps at
720-pixel window width. Passing clipboard journeys do not qualify the broader
layout, typography, accessibility or performance program.

## Final acceptance

Final carrier: build 06. All 222 scoped product inputs still match
`.artifacts/markdown-clipboard-build-06-inputs.json`.

- `.artifacts/markdown-clipboard-domain-01.log`: all 480 editor domain cases
  pass on build 01. Subsequent product changes affect only `document-copy.ts`,
  `editor-panel.tsx` and `markdown-clipboard.ts`; tested Host/shared/controller
  source remains unchanged.
- `.artifacts/markdown-clipboard-renderer-types-06.log` and
  `.artifacts/markdown-clipboard-scenario-types-05.log`: final types pass.
- `.artifacts/markdown-clipboard-gates-02.log`: complete English/Chinese copy
  (2,591 messages), original Harness/shell integrity, generated API and Slot
  contracts/tests pass.
- `.artifacts/markdown-clipboard-desktop-10.log`: all eleven final-build
  desktop journeys pass, covering the two new complete clipboard journeys,
  actual Chrome/Writer/Calc intake, Chrome/Writer outgoing content, all four
  reusable-format conversions, native writing, portable import/export, ordinary
  file saving/conflicts, Markdown attachments and visual tables.
- Three final-run screenshots were inspected: rich Markdown in English/dark and
  Chinese/light compact panes, and plain recovery after an unavailable image.
  Final own captures are in `markdown-clipboard-desktop-mM83Nz` and
  `markdown-clipboard-lifetime-IplxyY`; affected fixed-location regression
  evidence is retained in `markdown-clipboard-regression-evidence`. Prior
  fixed-location evidence is separately retained.
- `.artifacts/markdown-clipboard-process-audit-01.json`: all ten private desktop
  launchers are terminal, with no live owned processes. Test profiles/workspaces
  are temporary; neither inference nor daily settings are used.
- `.artifacts/markdown-clipboard-verification-01.json`: source, scenario,
  documentation, built output and evidence hashes record the exact boundaries.

The source-level synchronous commit check remains inside the original converted
fragment transaction. Preparation observes document/selection changes even if
the user switches away and back. A new plain/file paste supersedes older rich
preparation. Missing-media errors are localized and disappear after retrying
with plain text. Both successful and failed attempts remain part of this record.

This acceptance does not complete general cross-format moves, universal HTML
fidelity, all native/default serialization variants or the remaining three-layer
program. Existing native editing can materialize omitted default properties;
the exact cut/undo assertion covers complete ordinary saved blocks, including an
opaque property, rather than asserting byte identity for every imported JSON file.
