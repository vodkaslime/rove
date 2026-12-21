import { en, zh, type MessageKey } from '@rove/runtime/i18n'
import { en as desktopEn, zh as desktopZh } from '@rove/harness-desktop/locale'
import type { Context } from '@deepseek-ai/cordis'
import { FIBER_STATE as FiberState } from '../../../../vendor/harness-browser/loader-status.js'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ClientModuleSystem } from '@deepseek-ai/dsh-client-modules/client'
import type { NativeClient } from '../../../../apps/desktop/renderer/src/client-types.js'
import { createSessionList } from './session-list.js'
import { createWorkspaceMemory } from './workspace-memory.js'
import { createAgentPanelStore } from './agent-panel.js'
import { AppSearch } from './search.js'
import { createFilesNavigation } from './files-navigation.js'

export const inject = ['modules', 'loader']

/** Native selection and locale presentation are ordinary application contributions. */
export async function apply(ctx: Context) {
  new AppSearch(ctx)
  ctx.inject(['cordisInspect'], scope => {
    scope.effect(() => window.rove.client.onInspectionRefresh(() => scope.cordisInspect.publish()))
  })
  // A withdrawn Host Remote terminally closes the original Client streams.
  // Restore their original provider through its Loader entry. Keep this
  // carrier subscription outside that provider's dependent native scope.
  let refreshing = Promise.resolve()
  ctx.effect(() => window.rove.sessions.onProviderRestored(() => {
    refreshing = refreshing.then(async () => {
      const entry = [...ctx.loader.entries()].find(entry => entry.options.name === '@deepseek-ai/dsh-api-session-controller')
      // A configured alternative Client provider keeps its own ownership.
      if (!entry || entry.disabled || ctx.fiber.uid === null) return
      await entry.update({ disabled: true })
      if (ctx.fiber.uid === null) return
      await entry.update({ disabled: false })
      await ctx.loader.await()
    }).catch(error => { ctx.logger.error('Conversation controls could not reconnect: %s', error) })
  }))
  ctx.effect(() => () => refreshing)
  const packageFailures = createSnapshotStore<Record<string, string>>({})
  const failedOwners = new Map<string, import('@deepseek-ai/cordis').Fiber>()
  const report = (fiber: import('@deepseek-ai/cordis').Fiber) => {
    const name = fiber.entry?.options.name
    // Cordis can deliver the same Fiber through different traced Context
    // proxies. Its UID retains the entry-owner identity across those views.
    if (!name || fiber.uid === null || fiber.entry?.fiber?.uid !== fiber.uid) return
    if (fiber.state === FiberState.ACTIVE) {
      failedOwners.delete(name)
      if (!(name in packageFailures.getSnapshot())) return
      const next = { ...packageFailures.getSnapshot() }
      delete next[name]
      packageFailures.set(next)
    } else if (fiber.state === FiberState.FAILED) {
      failedOwners.set(name, fiber)
      packageFailures.set({ ...packageFailures.getSnapshot(), [name]: 'Plugin activation failed' })
      void fiber.await().catch(error => {
        if (failedOwners.get(name) === fiber) packageFailures.set({ ...packageFailures.getSnapshot(), [name]: error instanceof Error ? error.message : String(error) })
      })
    } else if (fiber.state === FiberState.PENDING) {
      failedOwners.delete(name)
      const missing = Object.keys(fiber.inject).filter(service => ctx.get(service) === undefined)
      packageFailures.set({ ...packageFailures.getSnapshot(), [name]: `Waiting for services: ${missing.join(', ') || 'provider activation'}` })
    }
  }
  ctx.on('internal/status', report, { global: true })
  ctx.inject({ loader: { await: true } }, scope => {
    // Initially pending fibers may emit no transition. Audit them after the
    // original Loader settles, without making this provider await itself.
    failedOwners.clear()
    packageFailures.set({})
    for (const entry of scope.loader.entries()) if (entry.fiber) report(entry.fiber)
  })
  const modules = ctx.get('modules') as unknown as ClientModuleSystem
  const localePlugin = await modules.import('@deepseek-ai/dsh-client-locale') as typeof import('@deepseek-ai/dsh-client-locale/client')
  let startupSelection = await window.rove.sessions.current()
  ctx.provide('roveFiles', createFilesNavigation())
  ctx.provide('roveDesktop', { packageFailures, agentPanel: createAgentPanelStore(), workspaceMemory: createWorkspaceMemory() })
  // Install the native selection observer before Locale releases the original
  // Workspace navigation. It must see a restored selection in the first list.
  ctx.inject(['sessions'], scope => {
    const current = startupSelection
    startupSelection = null
    return applySessionClient(scope, current)
  })
  // Keep the native selection observer in place before Locale releases the
  // Workspace UI. The original plugin owns dictionaries, Settings and Language.
  await ctx.plugin(localePlugin)
  ctx.inject(['locale'], scope => {
    scope.effect(() => scope.locale.register('rove', { en, zh }))
    scope.effect(() => scope.locale.register('rove.desktop', { en: desktopEn, zh: desktopZh }))
    let published = ''
    const publish = () => {
      const locale = scope.locale
      const active = locale.getSnapshot().active
      const t = locale.bind('rove'), desktop = locale.bind('rove.desktop')
      const presentation = { id: active === 'zh' ? 'zh-CN' : active,
        messages: Object.fromEntries(Object.keys(en).map(key => [key, t(key as MessageKey)])),
        desktop: Object.fromEntries(Object.keys(desktopEn).map(key => [key, desktop(key as keyof typeof desktopEn)])),
      }
      const serialized = JSON.stringify(presentation)
      if (serialized !== published) { published = serialized; window.roveLanguage.publish(presentation) }
    }
    scope.effect(() => scope.locale.subscribe(publish))
    publish()
  })
}

async function applySessionClient(ctx: Context, startupSelection: string | null) {
  const current = startupSelection ?? (await window.rove.state()).sessionId
  const sessionList = createSessionList(ctx.sessions, current, () => {
    ctx.roveDesktop.agentPanel.update(state => { state.collapsed = false })
  })
  await sessionList.initialize()
  const client: NativeClient = { ...ctx.roveDesktop, sessionList,
    sessionContext(id) {
      const binding = ctx.sessions.binding(id as SessionId)
      if (!binding) throw new Error('This conversation is no longer open')
      return binding.ctx
    },
  }
  ctx.provide('roveClient', client)
}
