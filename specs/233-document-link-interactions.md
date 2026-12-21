# Reliable document-link interactions

Date: 2026-12-11. Status: scoped Linux source implementation and affected desktop
regressions verified.
This increment addresses D04/K03 and interaction quality in the
[full document program](199-document-editor-program.md); all three layers remain
open. It follows two actual desktop failures recorded in
[Markdown technical content](232-markdown-formulas-and-diagrams.md).

## Expected behavior

Explicit `[[` Markdown completion accepts a visible selected candidate immediately
when Enter is pressed. Before candidates arrive, ordinary typing remains possible.
Escape dismisses completion without converting the literal source. Acceptance
uses existing source replacement, automatic local saving and isolated undo; no
document serializer or separate persistence route is introduced.

Native links open their preview when the pointer first enters and rests on them.
The normal hover delay remains. Moving off a link, changing its target, Escape,
making the editor noneditable and unmounting must not leave a delayed preview.
The existing upstream toolbar still owns pointer transitions into the preview,
keyboard selection, link editing and closing.

## Implementation

CodeMirror's public `interactionDelay` option is zero for the explicitly triggered
Markdown link provider. Its default 75ms guard is useful for incidental completion
menus but made a just-visible, intentionally requested link candidate ignore Enter
and fall through to newline insertion. No upstream CodeMirror files are modified.

The BlockNote link toolbar selects its floating reference from `mouseover`.
Floating UI installs its reference listeners afterward; without another
`mouseenter`/`mousemove`, a resting pointer can be missed. The version-pinned
pnpm patch adds a lifetime-owned first-entry timer that checks the actual hovered,
connected reference and honors the configured delay. It cancels on exit, Escape,
reference change, noneditable state and unmount. Later pointer transitions remain
with Floating UI. The same scoped Escape listener closes an open mouse preview;
it ignores composing key events and is absent while an editor control freezes the
toolbar. The original source and ESM distribution have matching changes;
the MPL-2.0 source patch and notices ship in the repository. Core/Mantine, Cordis
and Harness remain unchanged.

Escape only restores editor focus when focus is already inside the editor or its
registered UI. Dismissing a hover preview from the document title must retain
title focus; moving focus into the editor otherwise changes selection and can
reopen the just-dismissed link.

Dismissal also records the current hover entry until the pointer leaves. The
diagnostic trace shows a queued Floating UI hover callback opening the same link
after Escape had already set it closed. Ignoring that late callback is necessary
in addition to cancelling the first-entry timer. Re-entering the reference permits
normal opening again; leaving, reference replacement and unmount clear this state.

The later entry trace shows a separate mount/subscription race: the real anchor
is hovered, but the native toolbar receives no mouse callbacks. The upstream
editor-state store can retain its pre-mount snapshot when mount finishes between
render and listener installation; retained editor instances may already have
emitted their create event. Its version-pinned source/distribution patch now
refreshes that snapshot immediately after subscriptions attach. This closes the
subscription gap without polling or a replacement editor/runtime. The desktop
scenario also returns from Markdown to the retained native editor twice and
checks previews after each remount.

## Verification record

All runs use temporary local profiles/workspaces and the source desktop. They
do not change daily settings, managed runtimes or frozen releases, and run no
model inference.

| Evidence | Outcome |
| --- | --- |
| `.artifacts/document-link-interactions-baseline-01.log` | The new deterministic first-rendered-candidate Enter check reproduces a newline instead of an accepted link on the prior build. Existing stationary-link checks pass in that run. |
| `.artifacts/document-link-interactions-baseline-02.log` | Newly inserted link checks expose a driver target covered by the preview: title hover cannot exit a popup that overlaps the title. The driver now moves to the app corner to leave. Two attempts fail at this driver step; one passes. |
| `.artifacts/document-link-interactions-baseline-03.log` | All three corrected ordinary pointer journeys pass on the prior build; this alone does not explain the original intermittent failure. |
| `.artifacts/document-link-interactions-baseline-04.log` | The strengthened first-entry case reproduces the missing native preview. It delivers mouseover to select the reference while withholding trailing enter/move events, modeling listener installation after that event sequence. The actual pointer rests on the link, verified by `:hover`. |
| `.artifacts/document-link-interactions-desktop-01.log` | Build 01 passes immediate Markdown acceptance and the existing mixed-link journey. The strengthened native journey passes first-entry preview but exposes a hover preview retained after Escape. |
| `.artifacts/document-link-interactions-desktop-02.log`, `-03.log` | Retaining outside focus alone is insufficient. The focused diagnostic records Escape reaching the document in both event phases, with title focus unchanged, while the preview stays open. The scoped mouse-preview listener now cancels the pending timer and explicitly closes an open preview. |
| `.artifacts/document-link-interactions-desktop-04.log`, `-05.log` | The open/close check still fails on builds 03/04. These failures are retained; first-entry opening alone does not establish reliable dismissal. |
| `.artifacts/document-link-interactions-desktop-06.log` | The temporary build-05 controller trace proves Escape sets open=false, followed by a queued hover open=true without another pointer entry. The final change suppresses that pending hover callback until the pointer leaves. |
| `.artifacts/document-link-interactions-desktop-07.log` | Build 07 passes the first complete three-journey repetition, including dismissal and file completion; the next repetition misses first-entry preview. The run stops at that failure and is not accepted as clean. |
| `.artifacts/document-link-interactions-desktop-08.log` | Build 08 temporarily records pointer/selection/controller events. The failed entry has a real hovered anchor and no native mouse callbacks, identifying the remaining mount/subscription gap. |
| `.artifacts/document-link-interactions-build-01.log`, `-02.log` | Intermediate source desktop builds pass. Existing bundle-size and upstream directive warnings remain. |
| `.artifacts/document-link-interactions-build-09.log` | Final source desktop build passes with the editor-state subscription refresh, first-entry hover, dismissal latch and focus ownership. Temporary instrumentation has been removed. |
| `.artifacts/document-link-interactions-desktop-09.log` | All nine build-09 Linux desktop journeys pass: three repetitions each of stationary first-entry preview/dismissal/retained-editor remounts, immediate Markdown candidate acceptance/source saving/undo/dismissal, and the complete mixed-format link journey with backlinks, outside changes, restart and Chinese/light UI. |
| `.artifacts/document-link-interactions-regressions-01.log` | All 15 affected serial build-09 desktop journeys pass: native links, independent panes, reading/position, native references, tabs, four block/clipboard/image/table/find-replace journeys, Markdown media, two file/save/conflict journeys, Markdown references, original selection Agent, and technical content including parser/preview/module lifetime. |
| `.artifacts/document-link-interactions-domain-04.log` | All 222 editor tests pass on final source. |
| `.artifacts/document-link-interactions-types-04.log`, `.artifacts/document-link-interactions-scenario-types-05.log` | Renderer and final scenario/domain types pass. |
| `.artifacts/document-link-interactions-locale-04.log`, `-harness-04.log`, `-shell-04.log`, `-api-04.log`, `-slots-04.log`, `-slot-tests-04.log` | EN/ZH messages, original Harness/shell integrity, API, 73 Slot contracts and three Slot scanner tests pass on final source. |

Baseline failure contexts and traces are retained in
`.artifacts/document-link-interactions-baseline/`. Final product source is build
09; no product changes follow the nine repeated and fifteen affected desktop
journeys. No test assertion is weakened to accept the earlier behavior.
The temporary event diagnostic was removed from the scenario; its result remains
in `.artifacts/document-link-interactions/escape-events.json`. The later controller
trace remains in `controller-events.json` in the same directory. Temporary
controller instrumentation is removed from the final patch and scenario.
The subsequent entry trace is retained as `entry-events.json` in that directory.

The final dark native preview screenshot was visually inspected at
`.artifacts/document-link-interactions/preview-dark.png`. The repeated mixed-link
journey also produces dark and Chinese/light screenshots in
`.artifacts/document-markdown-links-desktop/`; the Chinese/light view was inspected.
The final regression's dark table/formatting toolbar and Chinese/light find-replace
screenshots were also inspected in `.artifacts/document-writing-desktop/`, without
new clipping or displaced controls in those views. These source desktop checks do not
qualify OS input methods, every accessibility interaction or other platforms.
The wider program still includes Markdown table editing, reuse/history parity,
attachment/interoperability workflows, broader module composition, synchronization,
publication and collaboration.
