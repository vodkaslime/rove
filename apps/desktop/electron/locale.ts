import type { Context } from '@deepseek-ai/cordis'
import * as Locale from '@deepseek-ai/dsh-client-locale'
import { en, zh, type Messages, type MessageKey, type Translate } from '@rove/runtime/i18n'
import { resolveDesktopLocale, formatDesktopMessage, type DesktopMessages } from '@rove/harness-desktop/locale'

export interface LanguageSnapshot { id: string; messages: Messages; desktop: DesktopMessages }

/** Pre-Host projection of the same original Settings document used by the Client. */
export async function desktopLanguage(ctx: Context, detected: string, changed: () => void) {
  await ctx.plugin(Locale)
  const resolve = (settings: Locale.LocaleSettings | undefined) => languageSnapshot(settings?.preference ?? detected)
  let snapshot = resolve(ctx.settings.get('locale') as Locale.LocaleSettings | undefined)
  ctx.on('settings/updated', (namespace, next) => {
    if (namespace !== 'locale') return
    snapshot = resolve(next as Locale.LocaleSettings)
    changed()
  })
  // Electron destroys windows after Settings has drained. Native callbacks read
  // the last committed presentation without touching the disposed Cordis service.
  return () => snapshot
}

export function languageSnapshot(id: string): LanguageSnapshot {
  const resolved = resolveDesktopLocale(id)
  return { id: resolved.id, messages: resolved.id === 'zh-CN' ? zh : en, desktop: resolved.messages }
}

/** Renderer language packs publish presentation only; they cannot mutate native settings. */
export function readLanguage(value: unknown): LanguageSnapshot | undefined {
  if (!value || typeof value !== 'object') return
  const row = value as LanguageSnapshot
  if (typeof row.id !== 'string' || !/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(row.id)) return
  if (!row.messages || !row.desktop) return
  const valid = (source: object, keys: object) => Object.keys(source).length === Object.keys(keys).length
    && Object.keys(keys).every(key => typeof Reflect.get(source, key) === 'string' && Reflect.get(source, key).length <= 16384)
  if (!valid(row.messages, en) || !valid(row.desktop, resolveDesktopLocale('en').messages)) return
  return row
}

let current: () => LanguageSnapshot = () => languageSnapshot('en')
export function setNativeLanguage(read: () => LanguageSnapshot) { current = read }
export const nativeLanguage = () => current()
/** Formatting is the original Electron formatter, with the shared typed vocabulary. */
export function languageTranslator(read: () => LanguageSnapshot): Translate {
  return ((key: MessageKey, params?: Record<string, string | number>) => formatDesktopMessage(read().messages[key],
    Object.fromEntries(Object.entries(params ?? {}).map(([key, value]) => [key, String(value)])),
  )) as Translate
}
export const nativeT = languageTranslator(nativeLanguage)
