import { createContext, createElement, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { Translate, MessageKey } from '@rove/runtime/i18n'
import { formatDesktopMessage } from '@rove/harness-desktop/locale'

/** Each independently bundled slot root supplies its original locale service. */
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { rove: MessageKey; 'rove.desktop': keyof import('@rove/harness-desktop/locale').DesktopMessages }
}

const LocaleContext = createContext<LocaleRuntime | null>(null)
const emptySubscribe = () => () => {}
const initial = () => window.roveLanguage?.initial.id ?? 'en'
export const nativeTranslate = ((key: MessageKey, params?: Record<string, string | number>) => formatDesktopMessage(
  window.roveLanguage?.initial.messages[key] ?? key,
  Object.fromEntries(Object.entries(params ?? {}).map(([key, value]) => [key, String(value)])),
)) as Translate

/** A presentation binding, with no preference, dictionary registry or runtime of its own. */
export function useI18n() {
  const service = useContext(LocaleContext)
  const source = useMemo(() => service ? {
    subscribe: (listener: () => void) => service.subscribe(listener), getSnapshot: () => service.getSnapshot(),
  } : { subscribe: emptySubscribe, getSnapshot: initial }, [service])
  const snapshot = useSyncExternalStore<string | ReturnType<LocaleRuntime['getSnapshot']>>(source.subscribe, source.getSnapshot)
  const locale = typeof snapshot === 'string' ? snapshot : snapshot.active === 'zh' ? 'zh-CN' : snapshot.active
  const t = useMemo(() => service ? service.bind('rove') as Translate : nativeTranslate, [service])
  return { t, locale }
}

/** Wrap at registration time, never during render, to preserve mounted module state. */
export function withLocale<P extends object = object>(ctx: Context, Component: (props: P) => ReactNode): (props: P) => ReactNode {
  const locale = ctx.locale
  return function Localized(props: P) {
    return createElement(LocaleContext.Provider, { value: locale }, createElement(Component, props))
  }
}
