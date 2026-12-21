# Party popper: colorful Enter feedback

Date: 2026-12-22.

## Experience

Party popper is an optional built-in module. Enable it from **Modules** to add
a short burst of colorful paper strips whenever the user deliberately presses
Enter in an editable module input. Terminal submissions use the terminal's
accepted-input event; text editor, Memo and Agent inputs use the ordinary
trusted keydown path. The module has no permanent view and never changes the
submitted text or consumes the key. Each burst starts at the rendered Terminal
cursor or the editor/input caret rather than a pane center.

The module settings provide three choices for the trigger (**All module
inputs**, **Terminal only**, **Off**), three burst sizes and six clearly
different paper palettes: **Classic**, **Neon**, **Pastel**, **Metallic**,
**Jewel** and **Black-tie**. Settings are saved per workspace through the
original Host settings service. A reduced-motion preference disables the
effect automatically.

## Ownership and boundaries

- `@rove/party-popper` is a reviewable, exportable Host/Client module with a
  global manifest scope and the ordinary Cordis lifecycle.
- The Client owns its fixed, pointer-free overlay, CSS animation, random paper
  geometry and cleanup. The frame only provides the existing
  `rove.workspace.effects` slot; no app-level animation infrastructure is
  introduced.
- Terminal publishes the xterm cursor position with its accepted-input event.
  Other inputs derive a collapsed selection range or a hidden native-input
  mirror to measure the caret. A dialog-owned burst is mounted inside that
  dialog's top-layer DOM so native modal stacking cannot cover it.
- The listener ignores repeated, composing, modified and synthetic key events,
  and skips terminal DOM events so one submission cannot create two bursts.
- The effect is suppressed while the window is hidden, unfocused or the system
  requests reduced motion. Disabling or disposing the module removes listeners,
  settings and styles.

## Verification

The package is included in the desktop Cordis composition and module library,
has a semantic `party-popper` icon with a generic fallback for older hosts, and
has English and Simplified Chinese product copy. Runtime package inspection,
desktop and runtime type checks, i18n verification and the production desktop
build cover the shipped wiring.
