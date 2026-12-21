# Rove interface design

Rove is a terminal-first workspace that can grow new tools while you work.
The shell and module content occupy the canvas. The Agent is a resizable,
collapsible companion with the original Harness conversation and controls.

## Identity

Rove uses the approved Open R symbol and custom lowercase wordmark. The two
SVG masters in [the brand directory](docs/brand/README.md) own the geometry.
The desktop icon, native windows, workbench, startup and README use these same
paths. Dark presentation pairs the signal symbol with a neutral wordmark;
Light uses the existing readable brand/text roles. Narrow workbench headers
retain the symbol alone. Treat the logo as a steady identity, not a loading
animation. Keep the original spinner and progress semantics separate.

## Action hierarchy

| Surface | Responsibility |
| --- | --- |
| Workspace header | Folder selection, Modules, Files, Agent visibility, Settings |
| Workspace menu | Open the workspace picker, explicitly save the current layout, or open terminal keyboard help |
| Workspace picker | Local folders, recent folders, new windows, remote connections |
| Pane header | Tab selection, close, maximize; ＋ opens terminals and module views beside this pane; a menu contains split and rename actions |
| Terminal footer | Shell status; a menu for search, interrupt and context capture |
| Modules library | Find, open and create tools; Library actions contains import, install and refresh |
| Module details | One action row for Open, Configure, Customize and management; startup policy and expandable runtime information |
| Workspace footer | Location and the original Cordis plugin status/approval panel |
| Agent header | Current conversation title, history, new conversation and saved model profiles |
| Conversation history | Search and mode selection above a scrolling list; rename and delete in each root conversation's menu |

Keep ordinary entry points visible. Put less frequent actions beside the object
they affect. Give icon buttons accessible names and tooltips. Pane actions must
target their own pane, even when another terminal had keyboard focus.

The module library stays quiet with one tool. Show filters when there is a
collection to filter and Available views when providers supply views. A review
appears in its module row; it must remain discoverable without opening a menu.
Scroll the collection independently so search, creation, filters and Available
views stay reachable. Keyboard focus must keep the complete module row visible.
Keep a module's name, purpose and status in its library heading. Live values
belong to its workspace view; avoid duplicating the dashboard in its controls.

Source review, import and export dialogs keep their title and actions visible
while their content scrolls. Put editable names first, collapse transfer details,
and return keyboard focus to the invoking control when the dialog closes.

Closing a view only removes its presentation. Disabling a module stops its
plugin. Keep that distinction explicit in labels and help. Review-required,
waiting, disconnected and failed states must remain visible outside disclosures.
Do not hide approvals in module details or replace the original approval flow.

## Visual language

Use neutral near-black surfaces, a scarce yellow-green signal, thin separators
and a shared 16px line-icon vocabulary. New profiles default to Dark. Light
keeps the same hierarchy on warm-neutral, low-glare surfaces. Prefer compact
rows over nested cards. Reserve stronger
containers for dialogs, the composer, source review and meaningful state changes.
Ordinary actions are neutral; primary actions and selection earn the accent.
Health and approval states use separate semantic colors without glow effects.

| Token | Light | Dark |
| --- | --- | --- |
| Canvas | `#fafaf8` | `#0d0f10` |
| Supporting surface | `#f1f1ee` | `#141718` |
| Overlay | `#ffffff` | `#1b1f20` |
| Primary text | `#242620` | `#e7ebe8` |
| Secondary text | `#575b51` | `#a5afa9` |
| Accent | `#52650e` | `#d7f064` |
| Decorative separator | `#dddfd6` | `#2a3030` |
| Control edge | `#858b7b` | `#68766d` |
| Focus edge | `#6b7163` | `#a0aea3` |

Map these through Harness's existing semantic `--dsw-*` variables, so native
controls and generated modules inherit the same theme. Accent-filled controls
use the paired semantic foreground, including send/queue/stop glyphs. Keep
terminal font, cursor, scrollback and appearance preferences user-controlled.
Terminal selection colors must resolve to opaque values accepted by xterm.

Plain native controls in module workspace views receive compact theme defaults
in a low-priority CSS layer. Controls with authored classes keep their own
styling, including original Harness primitives; inline styles also take
precedence. Do not impose minimum dimensions on module controls or require a
component library just to render a readable button or input.

The workspace and Agent headers are 40px tall. Pane tabs are 32px and sit directly
below the workspace header; there is no separate built-in layout toolbar. The
status footer is 24px. Use system UI typography, 12–13px control
text and 14–16px headings. Monospace belongs to code, identifiers and shortcuts.
Keep terminal and conversation font preferences functional. Compactness comes
from reducing chrome and padding, not shrinking the user's working content.
Allow long names to wrap or truncate without moving controls out of view.

Use a 4px spacing rhythm, 4px control corners and 6px overlay/composer/dialog
corners. Inputs have one border whose contrast increases on
focus, without an outside ring. Keyboard-operated buttons, tabs and disclosures
retain a visible neutral inset outline. Keep a visible fallback in forced colors.
Align form labels, empty states, Settings and contextual menus with this family.
The Agent's empty-state introduction sits near the composer; avoid competing
onboarding cards or repeated create invitations.
An unconfigured Agent offers one compact Model settings action that opens the
original Models section. Keep the same entry in Agent options after setup.
Provider forms retain their original fields and validation; use compact rows,
neutral focus and the existing Settings scroller instead of another setup wizard.
Saved single-model connections use a separate two-column editor: profiles on
the left, connection fields on the right. Keep its title, icon close control
and test/save footer outside the content scroller. Model options and infrequent
profile operations expand in place; warnings and action results stay visible.
On narrow windows, the profile list moves above the same mounted editor.

## Interaction and resizing

- Reuse the original Harness menu primitive. Opening a menu focuses its first
  enabled action; Escape closes that menu and restores its trigger.
- Keep keyboard focus within the current dialog. Nested dialogs and menus close
  one layer at a time and return to their trigger. Escape during IME composition
  must not dismiss the dialog. Menus belong to their dialog's focus scope.
- Preserve live terminals, editor drafts and attachments when panels collapse,
  tabs move or the page reconnects. Layout saving remains explicit.
- Keep layout status inside the workspace menu, with a small labeled marker for
  changed arrangements. A fresh default layout does not need an unsaved warning
  or a view count. Announce save status to assistive technology; keep failures
  and overwrite conflicts visible beside the live workspace.
- Keep the original model selection, permissions, questions, approvals and
  cancellation controls. Presentation must not change their runtime ownership.
- On narrow work areas, shorten navigation to labeled icons and hide secondary
  counts. Retain accessible names, resize handles and pane maximization.
- Below 680px, stack Workspace and Agent vertically so both remain usable.
  Keep the same mounted panels and drafts. Vertical resizing must not overwrite
  the remembered desktop sidebar width.
- Align the footer plugin panel above its trigger and constrain it to the work
  area's width. Approval buttons must stay reachable with the Agent hidden.
- Respect reduced motion. Limit transitions to brief color feedback.
- In narrow or zoomed windows, Settings navigation becomes a scrollable row.
  The original section content keeps its own scroll area.
- Keep history search, mode selection and close controls outside the results
  scroller. Long titles wrap; message excerpts stay brief. Child results retain
  their parent navigation and do not expose root conversation lifecycle actions.
- Keep source-review titles and actions outside the source scroller. Show exact
  Host/Client code; make the manifest and lifecycle details expandable. Keep
  conflicts and activation failures beside the actions. Saving a draft never runs it.
- Preserve code lines with horizontal scrolling inside the code block. Copy
  returns the original text. Tables scroll within the content column; neither
  should widen the conversation or displace its controls.

## Startup

Ordinary launch uses a small brand, spinner and one status line. Reserve elapsed
time, package progress and diagnostic controls for actual installation or updates.
Failures expose a concise error, recovery actions and expandable details. Keep
the original Harness BootPage responsive and mounted through native preparation
and Client loading until the workbench mounts. Never describe an unchanged installation check
as first-time setup. See [Startup cost](specs/182-startup-cost.md).

Read saved appearance through the original, already-loaded native settings
provider before showing local content. The Client takes over through its original
theme presenter. Native chrome follows the local preference; remote renderers
follow their own Hosts, using local appearance while connecting. Desktop Plugins
shares the same foundation and adopts its target Host's presentation when known.

## Implementation boundaries

`scripts/import-harness-ui-foundation.css` owns shared semantic defaults, consumed
by the workbench and independent Desktop Plugins document. Checked import adapters
carry the narrow original-control changes into both source and consumed artifacts.
`apps/desktop/renderer/src/workbench.css` owns the native visual layer.
`WorkbenchControls.tsx` supplies icons and a thin adapter to the original menu.
Cordis slots, Harness runtime, model providers, plugin execution and approval
ownership remain in their existing implementations.

The pinned Harness hero headline and Settings geometry have scoped presentation
overrides; their original components and controls remain mounted. Review those
selectors and the footer-panel alignment when updating the imported Harness version.
The empty composer's outer scrollport allows its original trigger menu to extend
above the card; draft scrolling and active transcript scrolling remain original.

User-created views inherit semantic defaults and keep control of their content.
Use CSS Modules or a scoped root, existing Theme/Slot/style APIs and clear readable
states. Avoid blanket selectors across other views. Do not inject application
styling into opaque previews or recolor authored documents.

See [Workbench design](specs/180-workbench-design.md) for interaction ownership
and [Visual language](specs/181-visual-language.md) for the earlier styling and
design-skill references. The [foundation checkpoint](specs/184-ui-overhaul-foundation.md)
and [content/dialog checkpoint](specs/185-ui-content-and-dialogs.md) record the
source treatment, verification and remaining acceptance.
