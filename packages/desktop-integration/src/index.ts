import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-settings'
import {
  CUSTOM_PALETTE_ID, DEFAULT_PALETTE_ID, PALETTE_SELECTION_IDS, PALETTE_IDS, PALETTE_SETTINGS_NAMESPACE,
  paletteForSettings, validatePaletteSettings, type CustomPaletteMode, type CustomPaletteSettings, type PaletteId, type PaletteSettings,
} from './palette.ts'

export {
  CUSTOM_PALETTE_ID, DEFAULT_PALETTE_ID, PALETTE_IDS, PALETTE_SELECTION_IDS, PALETTE_SETTINGS_NAMESPACE, PALETTES,
  contrastRatio, createCustomPalette, isCustomPalette, isPaletteId, isPaletteSelectionId, paletteContrastReport,
  paletteFor, paletteForSettings, paletteTokenPairs, resolvedPaletteTokens, validatePaletteSettings,
  type CustomPaletteMode, type CustomPaletteSettings, type PaletteDefinition, type PaletteId, type PaletteModeColors,
  type PaletteSelectionId, type PaletteSettings, type PaletteAppearance,
} from './palette.ts'

/** Host schema for the global visual personality. A palette is one complete
 * visual system; the legacy light/dark keys remain optional for migration. */
const customColor = () => z.string().pattern(/^#[0-9a-fA-F]{6}$/)
const customMode = () => z.object({
  canvas: customColor().required(), surface1: customColor().required(), surface2: customColor().required(), surface3: customColor().required(),
  text: customColor().required(), muted: customColor().required(), border: customColor().required(), borderStrong: customColor().required(),
  accent: customColor().required(), accentHover: customColor().required(), accentSoft: customColor().required(), selection: customColor().required(),
  focus: customColor().required(), terminalBackground: customColor().required(), terminalCursor: customColor().required(),
})
// Schemastery object schemas default missing nested objects to `{}`. Wrap each
// mode in an explicit undefined union so a new single-colors palette is not
// forced to carry the legacy light/dark copies.
const optionalCustomMode = () => z.union([z.const(undefined), customMode()])
const custom = z.object({
  version: z.const(1).default(1), name: z.string().pattern(/\S/).max(64).default('Custom'), base: z.union([...PALETTE_IDS]).default(DEFAULT_PALETTE_ID),
  colors: optionalCustomMode(), light: optionalCustomMode(), dark: optionalCustomMode(),
})
export const PaletteSettingsSchema: z<PaletteSettings> = z.object({
  palette: z.union([...PALETTE_SELECTION_IDS]).default(DEFAULT_PALETTE_ID),
  custom: z.union([z.const(undefined), custom]),
})

/** Host entry registers the palette namespace over the original settings provider. */
export function apply(ctx: Context): void {
  ctx.inject(['settings'], scope => {
    scope.settings.register(PALETTE_SETTINGS_NAMESPACE, PaletteSettingsSchema, { validate: validatePaletteSettings })
  })
  // Project the selected palette before the Client mounts. The original
  // Harness theme bootstrap may still emit its compatibility color-scheme
  // script, so this later row is the visual authority for Rove's first paint.
  ctx.on('webserver/index-inject', table => {
    const settings = ctx.get('settings')?.get(PALETTE_SETTINGS_NAMESPACE) ?? { palette: DEFAULT_PALETTE_ID }
    const palette = paletteForSettings(settings)
    const entries = JSON.stringify(Object.entries(palette.tokens))
    table.push({ kind: 'script', placement: 'body', text: `(() => {
  const palette = ${JSON.stringify(palette.id)}
  const appearance = ${JSON.stringify(palette.appearance)}
  document.documentElement.style.colorScheme = appearance
  document.body.dataset.rovePalette = palette
  document.body.dataset.roveAppearance = appearance
  document.body.toggleAttribute('data-ds-dark-theme', appearance === 'dark')
  for (const [name, value] of ${entries}) document.body.style.setProperty(name, value)
})()` })
  })
}
