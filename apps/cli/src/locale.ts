import { Context } from '@deepseek-ai/cordis'
import * as Locale from '@deepseek-ai/dsh-client-locale'
import FileSettingsProvider from '@deepseek-ai/dsh-settings-file'
import { formatDesktopMessage, resolveDesktopLocale } from '@rove/harness-desktop/locale'
import { en, zh, type Translate, type MessageKey } from '@rove/runtime/i18n'
import { join } from 'node:path'

/** POSIX locale is the CLI equivalent of the original browser language detection. */
function detectedLanguage() {
  return (process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || 'en').split('.')[0]!.replaceAll('_', '-')
}
export function cliTranslate(ctx?: Context): Translate {
  return ((key: MessageKey, params?: Record<string, string | number>) => {
    const preference = (ctx?.settings?.get('locale') as Locale.LocaleSettings | undefined)?.preference
    const locale = resolveDesktopLocale(preference ?? detectedLanguage()).id
    return formatDesktopMessage((locale === 'zh-CN' ? zh : en)[key], Object.fromEntries(
      Object.entries(params ?? {}).map(([key, value]) => [key, String(value)]),
    ))
  }) as Translate
}

/** The original schema and provider own the preference; automation protocols stay unchanged. */
export async function installCliLanguage(ctx: Context) {
  await ctx.plugin(Locale)
  return cliTranslate(ctx)
}

/** Help can read the same preference without activating an Agent or a workspace. */
export async function helpLanguage(): Promise<Translate> {
  const ctx = new Context()
  try {
    await ctx.plugin(FileSettingsProvider, { path: process.env.ROVE_SETTINGS_PATH ?? join(process.env.ROVE_DATA_HOME ?? join(process.env.ROVE_WORKSPACE ?? process.cwd(), '.rove'), 'settings.json'), watch: false })
    await ctx.plugin(Locale)
    const preference = (ctx.settings.get('locale') as Locale.LocaleSettings | undefined)?.preference ?? detectedLanguage()
    const messages = resolveDesktopLocale(preference).id === 'zh-CN' ? zh : en
    return ((key: MessageKey) => messages[key]) as Translate
  } finally { await ctx.fiber.dispose() }
}
