# Compact workspace structure

Status: implemented and verified in the source desktop on 2026-12-09.

The ordinary workspace now has two header rows: a 40 px project/navigation row
and a 32 px pane tab row. The independent 30 px Add/Layout toolbar is removed,
returning that space to terminal and module content. No focus mode is introduced.

## Interaction

- Each pane's tab bar has a ＋ entry for new terminals and available module views.
  New shells open in that pane; newly opened module views appear beside it.
  Existing views are selected without duplicate instances.
- The project-name menu opens the existing workspace picker, saves the layout,
  and opens terminal shortcuts. The native Open Workspace command still opens
  the picker directly, including on recovery screens.
- View counts and the default unsaved-layout message are removed. A changed
  arrangement has a small labeled marker by the project name; the menu gives
  its full status. Save feedback remains available to screen readers. Save
  failures and revision conflicts remain visible with the existing recovery.
- Tabs retain drag, keyboard docking, rename, close and maximize behavior.
  A single tab truncates within a narrow pane, keeping its controls reachable.
- Modules manages tool definitions; ＋ opens their views. The Agent header shows
  the current conversation title, falling back to “New conversation”.

## Ownership

`TerminalWorkspace` still owns the layout model, explicit saving, revision
checks and pane dialogs. An optional owner callback publishes presentation
actions to `DesktopFrame`, which passes the current workspace's controls to the
project menu. Actions are withdrawn on unmount and filtered by workspace root.
The existing Harness menu primitive and layout library continue to own menus,
keyboard interaction, docking and mounted content. Shell, module and Agent
lifecycle and authorization are unchanged.

The Slot catalog is regenerated from its declared inputs. Current usage/design
guides and shared test navigation helpers follow the new entries; helpers also
support retained release carriers with the previous menus.

## Verification

Evidence is recorded under `.artifacts/compact-workspace/`. Validation covers
the two-row geometry, Light/Dark/narrow layouts, keyboard menu focus, pane-local
creation, retained shells, layout restoration, save failure/conflict recovery,
and independent workspace windows. The source build is distinct from existing
frozen release inputs and the bundled runtime.

- Actual header geometry is 40 + 32 px, with no gap (`complete/workbench/chrome-geometry.json`).
  Reviewed captures include Dark, Light, the project menu and an 800 px window.
- Eleven affected scenarios pass across `complete.log` and `transaction.log`:
  workbench, mixed layouts, keyboard/screen-reader interaction, provider
  replacement, independent native windows and shared-Host recovery. The latter
  rerun follows a test-helper fix for expected document replacement during
  recovery. Four additional real-PTY lifecycle scenarios passed in `final.log`.
- Desktop builds and application/test typechecks pass. Verification covers 71
  Slot contracts and all 5,099 imported Harness files.

Earlier runs retain their stale-selector failures as evidence; the updated
helpers follow the new menus while keeping the original behavioral assertions.
Agent scenarios use deterministic HTTP fixtures, with no model inference.
