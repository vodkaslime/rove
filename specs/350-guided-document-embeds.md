# Guided document embeds in primary and private Markdown

Status: scoped implementation verified on Linux. All three layers and all forty
program requirements remain active and incomplete.

## User contract

The original Markdown slash menu offers **Embed document**. Primary files and
private suggested replacements share document/heading/block selection, label,
destination and syntax fields. The primary actions menu exposes the same command.
Existing reference previews offer guided editing and removal alongside explicit
source editing. No source document is copied, rewritten or assigned synthetic IDs.

The original reference preview also works in private live Markdown, including
rich content, local media, refreshed sources and unavailable-source feedback.
Private changes remain private until the original posting/acceptance workflow.
Source view remains exact authored text. Ordinary media and web cards retain their
existing owners and separate semantics.

## Ownership and behavior

Reuse the original link grammar for labels and authored syntax, the existing
document/passage chooser, source transactions, container insertion, histories,
autosave, durable private drafts, reference cache, media and navigation. Do not
introduce another runtime, storage format, React root or source serializer.

New embeds occupy an ordinary block and leave a usable paragraph for continued
typing, including list/quote containers and end of file. Retargeting changes only
the captured occurrence, preserving unchanged labels, titles and unrelated bytes.
Shared definitions remain shared; editing an occurrence must not change its peers.
Removal deletes that occurrence without modifying the source document. No-op,
cancel, undo/redo and module/app reopening preserve original source ownership.

Primary and private forms recheck source, selection and owner before dispatch.
Navigation from private previews checks its draft owner before and after reads.
Callbacks from detached widgets cannot edit or navigate. EN/ZH and light/dark
changes retain active selection; narrow dialogs remain keyboard accessible.

## Acceptance

Exercise exact BOM/mixed endings, ordinary/Wiki/shared-reference syntax, nested
containers, EOF continued typing, local-only destinations, source limits, stale
targets, read-only and disposed owners. Test actual Electron selection, guided
insert/edit/remove, rich/media preview, updates and missing/recovered sources,
private undo/restart/acceptance, final local bytes and narrow localized controls.
Retain all earlier evidence and run affected original link, reference, slash and
private suggestion regressions. Report observed boundaries rather than claiming
Notion/Obsidian parity or completion from this increment.

## Implementation

`markdown-embed-edit.ts` admits document embeds through the original link parser
and transaction builder. Ordinary link controls still refuse embeds. New block
insertion uses `markdownFragmentEdit` with explicit block boundaries; existing
occurrences retain labels, authored title syntax and unrelated source. Shared
reference definitions are not rewritten. Local media/web destinations and
protected insertion contexts are refused before any dispatch.

`MarkdownEmbedForm` shares the original link fields and passage chooser. Primary
captures retain complete source, cursor, pane and view checks, including original
on-disk verification before applying. Private captures retain their original
draft identity, source and selection. Both invoke their existing history and
save owners. The browser dialog is explicitly closed before React removal so its
native focus restoration cannot later overwrite the restored CodeMirror cursor.

`useMarkdownReferenceViews` extracts the original portal registration for reuse
by private drafts. Each surface owns its mounts, while the original reference
cache, rich renderer and media resources remain shared. Private preview links
check the draft before and after asynchronous resolution. Widget navigation
receives its actual source view, preserving primary pane ownership. Detached
widgets cannot invoke navigation or edits; module disposal clears registrations.

The new Linux workflow covers primary exact autosave and history, missing/source
recovery, actual image decoding/pixels, private native and Markdown previews,
independent undo, native nested-block navigation, staged keyboard cancellation,
520-pixel Chinese/light presentation, restart, posting and acceptance. Its initial
failures exposed the dialog cursor reset; the retained corrected run verifies
the actual CodeMirror selection and subsequent keyboard writing instead of
assuming browser DOM selection represents CodeMirror's input model.

## Verified checkpoint and boundaries

All 161 affected logic/Host cases pass in `guided-embed-logic-05.log`. These include
complete indented slash receipts, exact source/history, nested container typing,
shared-reference occurrence edits, original link regressions and private preview
navigation that refuses stale or disposed draft owners.

Seven distinct Linux Electron workflows have passing evidence in runs 68 and 70.
The strengthened guided-embed journey and original content insertion pass on
final build 40. Existing reference lifecycle, multiline media, primary link
authoring, guided passage linking and private structural suggestions retain their
preceding build 38 boundary. The intervening production change preserves complete
indented insertion receipts; controller/private target changes are type annotations.
All ten engineering checks in gates 32 and the final fixture type check pass.

Earlier runs remain retained. Runs 63–65 exposed the native dialog cursor reset;
run 66 incorrectly assumed browser DOM selection represented CodeMirror's input
selection. Runs 67/68 exercised the new journey but captured its accepted file too
early: matching suggested text inside discussion metadata did not establish that
the body was saved. They are excluded from guided-embed acceptance qualification.
Run 69 strengthened that wait and exposed a fixture-only trailing-newline
assumption. Final run 70 requires the saved acceptance decision, checks the exact
body against the previous file, and verifies complete undo/redo and final disk
bytes. The test preserves existing discussion framing instead of inventing it.

`.artifacts/guided-embed-progress.json` is the immutable qualification record.
All 626 final captured inputs are unchanged and all 918 compiled outputs match;
builds 39/40 have identical outputs across the last test-only correction. Referenced
Markdown/native documents and the original SVG retain their independently checked
bytes. Prior checkpoint records remain intact, and no private test process remains.

Three final-build screenshots are inspected: primary rich preview, private
preview remount loading immediately after undo, and the narrow Chinese/light
chooser. Actual private rich/media readiness is established by text, image pixel,
navigation and restart interactions, not inferred from the loading screenshot.

This increment adds guided embeds of existing addressable content. It does not
create arbitrary Markdown paragraph identities, establish larger-library or
sustained-use performance, qualify broader dialects/input/accessibility/platforms,
or complete any of the program's three layers. No daily profile or model inference
was used.
