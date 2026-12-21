# Editor actions, transforms and exporters

Date: 2026-12-12. Status: scoped Linux implementation and acceptance complete.
The complete three-layer editor program remains active and incomplete.

## User workflow

Independent original Client modules register workspace-scoped selection actions,
document transforms and exporters with `roveEditor`. They can support native
documents, Markdown, or both. The editor discovers their labels without running
provider code. Selection controls and document actions expose a searchable,
keyboard-accessible picker only when relevant extensions exist. Native custom
exporters also appear beside built-in formats in the ordinary export panel.

Actions receive captured text passages; transforms and exporters receive the
captured document or authored Markdown. A selection action can propose one
replacement for every selected passage or display an informational result.
Native transforms return existing stable-block operations; Markdown transforms
return source text. The editor previews changes before explicit acceptance and
retains normal undo, actual local saves and manual source-saving preference.
Exporters return an explicit downloadable file; they never overwrite the source.

Registration/disposal belongs to original Cordis modules. A provider unregister
aborts pending work and invalidates its result. Re-registering the same ID cannot
revive an old invocation. Cancellation, document changes, module/editor stop and
late asynchronous responses cannot apply changes or trigger a download. Accepted
content and normal document undo survive provider withdrawal. This is a trusted
Client capability contract, not a replacement runtime or a security sandbox.

## Required evidence

- An independent saved module contributes and withdraws all three extension kinds.
- Native and Markdown selection replacement, read-only informational output and
  complete-document transforms, with visible review, rejection and exact undo.
- Native mixed blocks/media/provider data and Markdown BOM/newlines/attachments
  remain intact outside deliberate changes.
- Actual local files, manual-save preference, external edits, stale previews,
  delayed providers, cancellation and module/app lifetime.
- A custom export opens independently; native original export formats remain.
- Read mode, EN/ZH, dark/light, narrow-window geometry, ordinary pointer and
  keyboard controls, inspected screenshots and console-error checks.
- Domain/lifecycle tests, explicit type checks, locale/integrity/API/Slot gates
  and affected desktop regressions.

No project/task management, new inference route or replacement filesystem owner
is introduced. Cross-device continuity, collaboration and the remaining program
requirements stay open.

## Implementation

The original Client service now owns `EditorExtensions`. Public types and
read-only Inspect contract v6 describe registration, captured context, result
formats and disposal. Discovery does not invoke providers. Limits are 128
registrations per workspace, 512 per service, eight concurrent invocations and
64 MiB per exported file. The original 1 MiB source and 16 MiB native document
limits remain; context metadata does not subtract from native document capacity.

Native selected passages become existing guarded document proposals. Markdown
selections use the existing source transactions; whole-source transforms preserve
returned BOM and individual line endings through `replaceRawSource` and the
existing CodeMirror history. Final proposal acceptance rechecks the provider and
editing pane after the original disk read. Export downloads recheck the captured
result immediately before creating the download. Accepted edits and their undo
remain usable after the provider withdraws.

The searchable picker only appears when applicable providers exist. Native
selection controls, Markdown selection controls and document/editor menus use
the same review flow. The ordinary native export format selector includes custom
exporters and retains its opening snapshot. Export previews render text literally;
they do not execute HTML. The independent
[writing tools module](../examples/modules/writing-tools/README.md) supplies
uppercase/count actions, a heading transform and a standalone text exporter on
both surfaces. It uses shared English/Chinese messages and the original reviewed
startup mechanism. Original Cordis disposal owns registration and locale listeners.

## Evidence ledger

Artifacts below are local source-build evidence, not qualification of a frozen
release, another operating system, every third-party provider or the complete
three-layer editor program.

| Record | Observed result |
| --- | --- |
| `.artifacts/editor-extension-renderer-types-01.log` | Initial unfinished result validation fails TypeScript narrowing; replaced with validated unknown input and canonical result construction |
| `.artifacts/editor-extension-renderer-types-02.log` | Missing shared export-kind label caught; uses an existing translated label |
| `.artifacts/editor-extension-renderer-types-05.log` | Final functional renderer source typechecks |
| `.artifacts/editor-extension-scenario-types-01.log` | Temporary scenario configuration omitted CSS declarations; corrected to include the original renderer assets declaration |
| `.artifacts/editor-extension-scenario-types-05.log` | Desktop and extension domain test types pass before final screenshot assertions |
| `.artifacts/editor-extension-scenario-types-07.log` | Final extension journey, strengthened original Inspect journey, writing fixture and extension domain test types pass |
| `.artifacts/editor-extension-scenario-types-08.log` | Final scenario types also pass after the empty-clipboard fixture correction |
| `.artifacts/editor-extension-host-types-01.log` | Original Host/editor composition typecheck passes |
| `.artifacts/editor-extension-build-09.log` | Complete functional desktop build passes; existing bundle-size warnings remain |
| `.artifacts/editor-extension-domain-01.log`, `-02.log` | All 299 editor tests pass on their respective intermediate source snapshots |
| `.artifacts/editor-extension-focused-02.log` | All 17 focused tests pass, including withdrawal during the final native disk read and read-mode/undo races |
| `.artifacts/editor-extension-domain-03.log` | All 302 editor tests pass with exit 0, including exact-byte source undo/manual saving, native actual-file writes, cancellation, delayed providers, safe exports and a near-limit native context |
| `.artifacts/editor-extension-desktop-01.log` | Fixture used an ordinary relative path where native media requires an original managed-asset URI; fixture corrected |
| `.artifacts/editor-extension-desktop-02.log` through `-05.log` | Repeated identical DOM selections encounter the toolbar's closing HTML snapshot. The original toolbar now uses the same zero-duration dismissal as insert menus; later tests use real pointer/keyboard selection |
| `.artifacts/editor-extension-desktop-06.log` through `-08.log` | Immediate Home after focus is restored by ProseMirror's documented 200 ms initial-focus guard. The keyboard fixture now observes that same boundary as the existing writing suite |
| `.artifacts/editor-extension-desktop-09.log` | Native/Markdown review, save, undo, export and outside-write checks pass; startup incorrectly assumed automatic activation of a custom module. It also catches a stale locale subscriber accessing the removed service |
| `.artifacts/editor-extension-desktop-10.log` | Adds actual manual-save settings and original reviewed startup; English provider metadata fails to update after switching to Chinese |
| `.artifacts/editor-extension-desktop-11.log` | Complete build-09 Linux journey passes with no page or console errors, including pointer/keyboard selection, native/Markdown actions/transforms/export, exact actual files, manual-save preference, read mode, delayed cancellation/withdrawal, standalone consumer, actual module restart/reviewed app startup and Chinese 520px presentation |
| `.artifacts/editor-extension-build-10.log`, `-11.log` | Complete desktop builds pass for the successive picker geometry fixes; existing bundle-size warnings remain |
| `.artifacts/editor-extension-desktop-12.log` | Private Linux desktop reaches outside-write refusal; the fixture checks an enabled button just before the watcher disables it, then waits unsuccessfully to click. The fixture now asserts the disabled control and unchanged outside file. Domain tests retain the final-commit races. Private-session cleanup also catches a disconnected portal mount and is corrected |
| `.artifacts/editor-extension-desktop-13.log` | Private Linux desktop passes functional workflows and actual reviewed app restart, then correctly fails the new compact-picker assertion at 773 px. Increasing selector specificity alone was insufficient: native modal insets stretch `height: auto`. The picker now uses `fit-content`, as the existing source-selection review does |
| `.artifacts/editor-extension-desktop-14.log` | Complete final build-11 journey passes in a private Mutter/D-Bus desktop, including the compact 520 px Chinese picker, rich and Markdown reviews, exact files, full undo, actual manual-save settings, original module review/startup, cancellation/withdrawal and independent export consumption. Page/console error arrays are empty; all five final screenshots were inspected |
| `.artifacts/editor-extension-regressions-01.log` | Initial shared-desktop build-09 run passes 11/15 cases. Table paste receives unrelated system clipboard content; three cases lose their page/browser, with the search fixture masking its first error while collecting diagnostics. Failure contexts are preserved, diagnostic collection is corrected, and subsequent acceptance uses a private Mutter/D-Bus desktop. These failures are not silently treated as passing product evidence |
| `.artifacts/editor-extension-regressions-02.log` | Final build-11 private Linux desktop passes 13/15 cases, including strengthened original Inspect discovery, both selection Agents, module blocks, PDF, portability, block writing, search, built-in configuration, module composition and Markdown file/conflict workflows. Both clipboard cases fail in fixture setup: Electron returns an item with no MIME types for an empty private clipboard. Snapshot setup now omits that empty item; real native copy/paste and content assertions are unchanged |
| `.artifacts/editor-extension-writing-03.log` | Both corrected clipboard/image and prose/table journeys pass in the private desktop on the unchanged final build 11, including native structured/HTML paste, image details/resize/undo, actual saved bytes, table manipulation and app restart. Together with regressions-02, all 15 affected desktop cases have final-build passing evidence; the preceding failures remain recorded |
| `.artifacts/editor-extension-locales-02.log` | Shared message completeness, placeholders and product-copy verification pass |
| `.artifacts/editor-extension-gates-01.log` | Original Harness, shell, API and Slot integrity checks and three Slot tests pass |

The first successful desktop screenshots reveal an oversized picker. The first
CSS-specificity change still leaves native modal `auto` height stretched by its
insets; the strengthened 520 px journey catches that remaining defect. The final
CSS uses `fit-content` for ordinary results and pickers and retains a large canvas
only for rich comparisons. Final visual acceptance passes in desktop-14. Inspected
screenshots under `.artifacts/editor-extensions-desktop/` are native rich review,
compact Chinese/light picker, standalone export consumer, stacked Chinese rich
review and compact Markdown comparison. All 15 related final-build desktop
regressions pass across the serial run and two corrected-fixture reruns.
The expanded original Inspect journey passes with extension metadata and a
throwing provider proving that discovery never invokes it.

## Remaining program scope

This increment does not complete daily-writing quality, interoperability,
cross-device synchronization, publication or collaboration. General input,
accessibility, media-heavy/large-document performance and expanded provider
qualification remain governed by specs 199 and 200. No model inference was needed
for this module API increment. Daily profiles and prepared releases are unchanged.
