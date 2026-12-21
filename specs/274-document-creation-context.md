# Predictable document creation and tab identity

Status: scoped Linux desktop acceptance recorded; complete editor program open.

The mixed library lists ordinary Markdown outside configured native-document
roots, including the workspace root. Creation currently shares the native folder
fallback, so a selected Markdown directory can silently publish into `Notes`.
The root selection is also cleared by a native-only validity check. This violates
the ordinary create, write and find-again workflow in layers 1 and 2.

## Behavior

- Ordinary Markdown creation uses the selected visible directory, including the
  workspace root. With no selected directory it uses the first configured library
  root. Saved paths remain canonical workspace-relative paths.
- Markdown creation uses the same discoverable-location policy as Markdown moves
  and the original filesystem's write, containment and symlink guards. Native
  document roots, Settings, attachment ownership, undo and recovery remain owned
  by their existing services.
- Native creation retains its configured-library contract. Creation tooltips make
  the destination visible; successful native creation selects its destination
  when the previous filter was a Markdown-only directory.
- Tabs retain compact single-row navigation. Native tabs expose the complete
  title and path; duplicate titles include a distinguishing location. Existing
  keyboard navigation, pins, close controls and independently retained edits remain.

## Acceptance

Reproduce the incorrect Markdown destination on the previous desktop build.
Then create, type, undo/redo and reopen actual notes in a Markdown-only nested
directory, its parent and the workspace root. Check collision handling, native
creation from an outside filter, duplicate native titles, narrow EN/dark and
ZH/light navigation, module withdrawal and application restart.

Host qualification covers ordinary root/outside-library paths, discoverability,
excluded and managed-asset locations, configured exceptional library roots,
symlinks, write policy and retained native-library restrictions. Existing save,
creation, library, view and reading workflows must retain their original checks.
Use private test profiles only; do not rebuild desktop output while a test instance
is running. Preserve failures and record source/build/evidence boundaries.

The complete three-layer program remains open, including larger-document and
library performance, interoperability, retention, publication and collaboration.

## Development evidence

Run 01 on the previous spec-273 build fails the expected-file assertion for
`Guides/深入/Untitled.md`; the failure capture shows creation in `Notes` instead.
Build 01 separates native and Markdown creation destinations, shares the folder
vocabulary with filtering, supports canonical root paths and retains original
Markdown discovery/write policy. Its nine targeted creation cases and complete
480-case editor domain suite pass. Initial renderer/scenario types pass.

The build-01 desktop journey passes nested-directory, parent-directory and root
creation, exact automatic saving, undo/redo and collision checks. It then exposes
lost keyboard focus while switching between two native tabs: the navigation
owner sets `loading`, which disables the focused native button. Build 02 retains
focus with `aria-disabled` and guards both activation and arrow navigation during
the same original busy period. No delayed refocus or second navigation owner is
introduced. The original failed focus assertion remains; the journey also adds
root-note image bytes, undo/redo, decoding and restart coverage.

Only the panel and its stylesheet change between builds 01 and 02. The full
domain suite belongs to build 01; its tested Host/shared/controller implementations
remain unchanged. The final qualification is recorded below.

Run 03 preserves a scenario-readiness failure on build 02: the new test calls
`fill` on the old writing surface before asynchronous creation selects the new
file. The original controller correctly retains that newer writing and reports
that the created blank file can be opened from the library. The capture includes
the retained text and that notice. The scenario now waits for the expected path
to be selected and the writing surface to receive focus before filling it, as
the existing Markdown-creation journey does. Exact file-content, undo, media and
focus assertions remain. No product code changes for this correction.

## Final qualification

All twelve final build-02 desktop journeys pass in
`creation-context-desktop-04.log`: contextual creation, existing Markdown creation,
native tabs, library layout and configuration, mixed library and moves, native and
source reading, independent/shared panes and reusable content. The new journey
checks actual nested/parent/root files, occupied names, automatic saving, complete
undo/redo, exact root-note image bytes, decoding, separate native edits, original
keyboard focus assertions, module withdrawal, app restart and Chinese/light
compact writing. It reports no page/console errors or model requests.

The 480-case full domain suite passes in `creation-context-domain-02.log` on build
01. Build 02 only changes panel presentation/focus and its stylesheet; the tested
Host/shared/controller implementations remain unchanged. Final renderer types
(`creation-context-renderer-types-02.log`), expanded scenario types (`-03`) and
all original gates (`creation-context-gates-01.log`) pass. The gates include 2,588
EN/ZH messages, original Harness/shell integrity, API/Slot freshness and Slot tests.

The three final screenshots in `creation-context-desktop-9LI7e9` were inspected:
root filtering and numbered creation remain visible, same-title native tabs show
distinct `Notes/Left` and `Notes/Right` locations, and Chinese/light compact
writing keeps its active tab and controls inside the pane. Long text still uses
ellipsis; full native titles and paths remain available on hover and in the
switcher. Deep locations, wider drawer composition, assistive technology and
general writing quality are not accepted by these screenshots.

All 221 scoped product inputs match build 02. Four private launchers are terminal
with no live owned processes in `creation-context-process-audit-02.json`. Earlier
failures, their screenshots and the run-03 scenario boundary remain available;
fixed-directory regression evidence from before this run is preserved separately.
`creation-context-verification-02.json` records source/output/scenario/documentation
and evidence hashes with the exact boundaries. No test uses daily profiles or
local inference. This increment does not complete the three-layer editor program
or qualify a whole-repository release.
