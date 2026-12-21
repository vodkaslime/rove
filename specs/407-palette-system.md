# Palette system

Status: implemented

Rove has one user-facing theme control: **Palette**. A palette is a complete,
opinionated visual system for the canvas, surfaces, text, borders, interaction
states, terminal ANSI colors, native window background and native control
semantics. Users do not choose a second Light, Dark or System mode.

## Design rules

- One selection controls the entire application and every module.
- Each palette stores one resolved token set. It may be bright or dark.
- `appearance: light | dark` is palette metadata used only for native controls,
  scrollbars and accessibility semantics.
- Modules consume semantic roles and never depend on literal palette colors.
- Custom palettes edit one set of semantic colors and can be exported as JSON.
- Profiles written by the earlier two-mode experiment are read and migrated to
  one deterministic color set; they do not create a second active mode.

## Presets

| ID | Character | Appearance |
| --- | --- | --- |
| `rove-night` | Graphite surfaces with acid-lime signals | Dark |
| `carbon` | Near-black neutral surfaces with ice cyan | Dark |
| `aurora` | Midnight blue with restrained cyan energy | Dark |
| `amber` | Warm phosphor light for terminal-heavy work | Light |
| `frost` | Cool slate and pale cyan for long sessions | Light |
| `paper` | Clean ivory and ink for reading and writing | Light |
| `citrus` | Soft white surfaces with a confident orange signal | Light |
| `rose-noir` | Velvet-black surfaces with a vivid pink signal | Dark |
| `high-contrast` | Black, white and cyan for maximum legibility | Dark |

The presets share a stable semantic contract: canvas, three surface levels,
primary and secondary ink, borders, accent and hover, selection, focus, status
colors, links, terminal background/cursor and sixteen ANSI colors. Light
presets are tuned as first-class palettes; they are not a recolored dark mode.

## Runtime and persistence

`rove-appearance.palette` is the durable selection. `ui-theme.fontSize` remains
the content-size setting for compatibility, while its old preference field is
legacy input and no longer drives Rove appearance. The native host reads the
selected palette before the first paint. The Client registers that palette as
one complete theme and the existing presenter applies its tokens to every
module. Changing palettes preserves terminal processes, module state and open
documents.

The internal `colorScheme` field remains in the Harness bridge only because
upstream controls use it to select native browser semantics. It is derived from
the selected palette and cannot be changed independently.

## Quality gates

Custom palettes must pass contrast checks for primary text, secondary text,
accent and terminal cursor before saving. The editor never accepts arbitrary
CSS or token names. Presets and imported palettes use opaque colors, keep state
colors distinguishable with text or icons, and keep terminal ANSI colors
readable against their terminal background.

## Settings experience

The General settings page shows compact palette cards with a surface swatch,
accent and cursor sample, followed by the custom editor. There is no Mode row,
no duplicate Light/Dark controls and no system-following toggle. Selection is
immediate and is reflected in the settings surface, every module, the terminal
and the native window background.
