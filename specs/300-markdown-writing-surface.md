# Markdown writing surface

Date: 2026-12-14. Status: implemented with scoped final-build Linux qualification;
the complete three-layer program remains active and incomplete.

Continue the daily writing layer of the original forty-requirement program.
The original appearance workflow exposes a page-width control in Live Markdown,
but only native documents consume that setting. The strengthened desktop journey
fails against unchanged adaptive-writing build 04: a configured 520px page has
computed `max-width: none`. The baseline failure remains in
`prose-layout-baseline-01.log` and its retained screenshot/trace.

## Behavior

- Live Markdown and Markdown reading use the original document font, line height
  and page-width setting. Center the page when space permits and let it shrink
  to its pane, with readable wrapped prose and independently scrollable tables.
- Writing and reading omit source line numbers, fold gutters, current-line
  shading and the persistent byte/encoding/caret details. Existing source
  details and Go to line remain accessible in the original action menu.
- Source text and code keep the original line-number, folding, highlight,
  indentation and wrapping preferences. Entering a prose view does not rewrite
  those preferences or the file. Switching back restores their configured values.
- Editable text uses its caret and selection for focus feedback, without an
  enclosing focus rectangle. Existing buttons, fields and read-only content
  retain keyboard focus indicators.
- Writing settings retain document appearance, local autosave, library folders
  and synchronization. Source-specific settings remain in the same built-in
  settings surface while editing source. Original external configuration,
  revisions, previews and stale-change refusal remain intact.
- Settings, mode and path changes reconfigure the original CodeMirror view.
  Original file writers, exact source bytes, histories, recovery, pane identity,
  selection and semantic scroll ownership stay in place. No extra editor or mode
  is introduced.

The existing Inspect guide explains which configuration applies to prose and
which applies to source/code. This preserves discoverability for independent
modules and Agent configuration without adding a second settings contract.

## Acceptance

Strengthen the existing appearance journey with actual computed width and page
geometry, narrow wrapping, centered wide layout, direct Live Markdown writing,
exact file autosave/undo, source-preference retention, reading/source transitions,
external width changes and restart. Preserve original fonts/colors, stale-setting,
preview/cancel and native-document assertions. The writing journey retains its
source gutter geometry check in source mode, with explicit gutter absence in
Live Markdown, code controls, clipboard, local bytes, drafts and restart.

Run affected reading, Markdown content/media/table, source/native mixed-pane,
configuration and narrow-layout journeys on identified product builds. Inspect
actual dark and light screenshots and retain failures before correcting them.
Scoped success does not establish general cross-platform writing quality,
interoperability, sustained performance, retention, sync, publication or
collaboration. All forty requirements and the full three-layer goal remain open.

## Development evidence

Build 01 passes both strengthened appearance and Markdown-writing desktop
journeys (`prose-layout-desktop-01.log`). All 37 affected existing domain cases
pass on the same source, including controller, source panes, Markdown files and
native/Markdown reading. Renderer/scenario types and the original gates pass.
Visual inspection then identifies a pre-existing broad focus selector outlining
the editable content box; the newly centered width makes that rectangle more
apparent. Build 02 narrows that styling and clarifies the original Inspect guide.
`prose-layout-regression-01.log` passes all fourteen actual Linux desktop cases
on build 02: library layout, appearance, independent editor/configuration modules,
narrow panes, inline PDF, both Markdown-file workflows, Markdown reading,
attachments, tables, writing, mixed native/source panes, source panes and source
reading. This includes actual content/clipboard operations, file bytes, ordinary
undo, retained drafts, external changes and restart; the original assertions are
preserved apart from the explicitly changed gutter presentation expectation.
The runner records unchanged scenario hashes and retains previous fixed-name
evidence separately before restoring it. The path-change run
`prose-layout-regression-02.log` passes mixed-library movement, but the older
Markdown-move scenario fails before performing a move: it tries to click an
unopened compact library. Its failure screenshot confirms the ordinary half-width
layout introduced in spec 299. The scenario now explicitly opens navigation for
selection and favorites checks, and closes it before writing/review. Existing
file, link, media, cursor, undo, interruption, restart and narrow-review assertions
remain intact. `prose-layout-regression-03.log` passes the corrected full journey
on unchanged build 02. All sixteen distinct affected desktop cases therefore have
passing final-product evidence across runs 01–03; the first failure remains
retained. No build or product edit occurred while a desktop launcher was active.

The final appearance screenshots `05-live-writing-width.png` and
`06-live-writing-narrow.png` under `.artifacts/editor-appearance-desktop-FPqhnV`
were inspected. The former shows the configured 520px page beside Terminal,
without the editable-content outline; the latter shows wrapping in a narrow
light-theme pane after restart. The final writing journey's
`03-chinese-writing.png` shows Chinese/light lists and fenced-code controls
without source gutters. These are scoped presentation checks, not a claim of
complete platform or accessibility parity.

Final renderer types (`prose-layout-renderer-types-02.log`), all selected scenario
types (`prose-layout-scenario-types-04.log`) and original Harness/shell/API/Slot/
locale gates (`prose-layout-*-02.log`) pass. The original integrity checks retain
5,099 Harness files and 2,702 English/Chinese messages across 278 owned source
files. The 37 domain cases retain their build-01 boundary before the final CSS
and Inspect-guide-only edits; controller and content behavior is unchanged
between builds 01 and 02.

The earlier source-wheel miss recorded in spec 299 remains unexplained. Both
that increment's final original journey and this final original source-reading
journey pass, but neither establishes the cause or a verified fix for the older
observation. Wider writing quality, cross-platform input, interoperability,
long-session/media-heavy performance and all remaining three-layer requirements
stay open.

`prose-layout-inputs-02.json` and `prose-layout-compiled-02.json` retain 247 product
inputs and 830 compiled files. Exactly six product files change from adaptive
writing build 04: `controller.ts`, `markdown-live.ts`, `editor-panel.tsx`,
`preferences.tsx`, `code-surface.module.css` and `index.ts`. The last two are the
only product differences between builds 01 and 02. All final inputs and outputs
remain unchanged throughout the final desktop runs.

`prose-layout-final-validation.json` records the hashes, scenario provenance,
all forty original requirements, the three inspected final screenshots and
process cleanup. Five private desktop launchers are terminal: the baseline and
first path-change run retain their expected failures; the first focused run,
broad final regression and corrected move journey pass. No owned desktop
processes remain, and no daily profile or model configuration was changed.
