import type { Context } from '@deepseek-ai/cordis'
import { ThemeSettingsSchema, THEME_SETTINGS_NAMESPACE } from '@deepseek-ai/dsh-client-ui-theme'
import type { SettingsScope } from '@deepseek-ai/dsh-settings'
import {
  DEFAULT_PALETTE_ID, PALETTE_SETTINGS_NAMESPACE, PaletteSettingsSchema,
  paletteForSettings, resolvedPaletteTokens, type PaletteSettings,
} from '@rove/desktop-integration'

export interface AppearanceSnapshot {
  palette: string
  appearance: 'light' | 'dark'
  colorScheme: 'light' | 'dark'
  fontSize: number
  tokens: Record<string, string>
}

/** An early projection of the original FileSettingsProvider, never a second store. */
export function desktopAppearance(ctx: Context, changed: () => void) {
  const section = ctx.settings.register(THEME_SETTINGS_NAMESPACE, ThemeSettingsSchema)
  const palette = ctx.settings.register(PALETTE_SETTINGS_NAMESPACE, PaletteSettingsSchema) as SettingsScope<PaletteSettings>
  const update = () => {
    changed()
  }
  ctx.effect(() => section.watch(update))
  ctx.effect(() => palette.watch(update))
  update()
  return {
    read(): AppearanceSnapshot {
      const settings = palette.get() ?? { palette: DEFAULT_PALETTE_ID }
      const selected = paletteForSettings(settings)
      return {
        palette: selected.id,
        appearance: selected.appearance,
        colorScheme: selected.appearance,
        fontSize: section.get().fontSize,
        tokens: resolvedPaletteTokens(settings),
      }
    },
  }
}

/** Only presentation data may cross back from a Host-owned Client to its manager. */
export function readAppearance(value: unknown): AppearanceSnapshot | undefined {
  if (!value || typeof value !== 'object') return
  const { palette, appearance, colorScheme, fontSize, tokens } = value as AppearanceSnapshot
  if (typeof palette !== 'string' || !['light', 'dark'].includes(appearance) || !['light', 'dark'].includes(colorScheme) || appearance !== colorScheme) return
  if (!Number.isInteger(fontSize) || fontSize < 12 || fontSize > 17) return
  if (!tokens || typeof tokens !== 'object' || Array.isArray(tokens) || Object.keys(tokens).length > 512) return
  if (Object.entries(tokens).some(([name, value]) => !/^--(?:dsw|rove)-[a-zA-Z0-9-]+$/.test(name) || typeof value !== 'string' || value.length > 512)) return
  return { palette, appearance, colorScheme, fontSize, tokens }
}

export function appearanceBackground(snapshot?: AppearanceSnapshot) {
  const token = snapshot?.tokens['--dsw-alias-bg-base']
  return typeof token === 'string' && /^#[0-9a-f]{6}$/i.test(token)
    ? token
    : snapshot?.appearance === 'light' ? '#fafaf8' : '#0d0f10'
}
