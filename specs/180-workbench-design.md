# Workbench design

The interaction design and verification below record the first workbench pass.
[Compact workbench visual language](181-visual-language.md) supersedes its teal
palette and control geometry with the current graphite direction. Its validation
is recorded separately; the historical results below are preserved.

## Direction contract

**Thesis.** Rove opens into work: terminals and freely composed module views.
Navigation belongs to the workspace; pane operations belong to their pane;
implementation and lifecycle controls belong to module details.

**Own world.** Follow Motra's restrained surfaces and consistent line icons.
Support daylight and low-light work through the existing light/dark preference.
Use a single teal accent, readable neutral text, compact controls, and clear focus.

**Story.** Open a project, work in a shell, add or generate a useful view, arrange
it beside the shell, and keep useful work. Agent conversation is an adjustable
companion. A module's content takes priority over its implementation metadata.

**First viewport.** A compact workspace header, one add-view entry and layout
menu, the retained pane workspace, a slim status footer, and an optional Agent
sidebar with one compact native header and the original conversation surface.

**Form.** The terminal-first workbench and progressive disclosure follow the
approved product review: simplify the whole interface around clear ownership
and everyday developer work.

**Finish.** Review rendered light/dark, narrow, multi-pane, module-management,
and Agent states. Verify keyboard access, retained shells, explicit layout saves,
module activation/review, and existing permission flows. Record the implemented
system in DESIGN.md and focused validation evidence.

## Interaction rules

- Use the original Harness menu primitive for object actions; preserve its
  portal placement, keyboard navigation, dismissal, and focus behavior.
- Keep new terminals and module views discoverable through Add. Existing views
  remain draggable, dockable, and independently closable.
- Pane menus act on their own selected tab, even when another shell had focus.
- Search opens on demand. Terminal attachment and interrupt actions remain
  available through a clearly named terminal-actions menu and existing shortcuts.
- Do not equate closing a module view with stopping or uninstalling its plugin.
- Keep review-required, failed, and disconnected states visible. Source, export,
  version selection, and normal runtime metadata belong in secondary controls.
- Preserve explicit layout-save semantics, composer drafts, terminal processes,
  session navigation, and original Harness approval and cancellation behavior.
- Keep generated modules on the same inherited semantic theme tokens.

## Implemented surfaces

The workspace header, terminal toolbar and pane actions, Agent header and empty
state, Modules panel, runtime disclosures, workspace picker and footer now follow
this hierarchy. Light/dark styling and line icons are shared through the native
workbench layer. [DESIGN.md](../DESIGN.md) records the resulting tokens and rules.
The getting-started and usage guides describe the new menu paths.

The original Harness menu is reused with a small presentation adapter for icons,
shortcuts and focus restoration. Its hidden measurement phase needs focus after
placement. The original Cordis panel is aligned above the right-side footer
trigger; otherwise its former left-side anchor can place approval buttons outside
the viewport. Both cases are covered by real Electron interactions.

Harness providers, execution, authorization and plugin lifecycle are unchanged.
Generated Slot catalogs were refreshed because the native Files entry's source
line moved; the import manifest retains the matching generated artifact hashes.

## Verification — 2026-12-08

The desktop build, desktop typecheck and final renderer typecheck pass. Slot
verification covers 71 contracts; Harness provenance verification covers 5,097
source and artifact files.

Seventeen distinct source Electron scenarios pass across focused regression runs:

- Light/dark and narrow layouts; contextual menu keyboard focus and dismissal;
  pane-specific split/rename; model profile and connection entry points.
- Module creation and source review; independent view close/reopen; plugin
  approval with the Agent hidden; retained live module state.
- Sidebar resizing, collapse, restart, conversation-owned drafts and attachments,
  original questions and approvals, and independent native windows.
- Real PTY retention, process cleanup, startup retry, keyboard navigation, small
  panes, maximize/restore, terminal captures, layout saving and failure recovery.
- Original Agent terminal sessions, Persistent shell permission constraints,
  permission approval/rejection/cancellation and restoration after restart.

Legacy assertions for removed buttons and headings were updated to follow the
new visible controls. The permission regression also now checks the existing
Host-retaining page-reconnection behavior: a pending approval survives reload
until explicitly answered or cancelled.

Evidence is retained in `.artifacts/ui-redesign/validation.json`, its referenced
logs, and the light/dark/module/narrow/sidebar screenshots. The final changed
surface run passes all five selected scenarios. Earlier passing terminal/layout
journeys are recorded separately; this is not a claim that the entire historical
test suite was run. Agent checks use deterministic HTTP fixtures, with no local
inference or real model calls.

This source UI change follows the frozen dev.40 release qualification. Existing
release inputs and evidence remain unchanged. Independently installed and
packaged builds have not been requalified for this redesign.

## References

- Motra's local desktop interface: restrained surfaces and consistent controls.
- [Linear design](https://linear.app/design): hierarchy, density and consistent
  visual language.
- [Warp documentation](https://docs.warp.dev/): terminal-centered work and
  contextual access to additional tools.
- [VS Code UX guidelines](https://code.visualstudio.com/api/ux-guidelines/overview):
  stable workbench surfaces and extension placement.
- [Raycast](https://www.raycast.com/): searchable, keyboard-accessible actions.
- [Zed](https://zed.dev/): content-led panels and restrained editor chrome.
- [Impeccable](https://github.com/pbakaus/impeccable): Operate mode, hierarchy,
  progressive disclosure, simplification, and rendered verification.
- [Vercel interface guidelines](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines):
  focus, keyboard access, labels, content overflow, and state feedback.
- [Vercel React guidelines](https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices):
  scoped subscriptions and retaining existing state ownership.
