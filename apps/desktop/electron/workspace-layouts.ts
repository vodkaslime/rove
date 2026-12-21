import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { SettingsConflictError } from '@deepseek-ai/dsh-settings'
import { parseLayout, serializeLayout } from './workspace-model.js'

export interface WorkspaceLayoutSnapshot { revision: number; layout: string | null; draft?: string }
interface LayoutSettings { workspaces: Record<string, string>; clients: Record<string, Record<string, string>> }

/** Store workspace layout documents through Harness's revisioned settings provider. */
export async function workspaceLayouts(ctx: Context, workspace: string) {
  const namespace = 'rove-layouts'
  const drafts = new Map<string, Map<string, string>>()
  ctx.effect(() => () => { drafts.clear() })
  await ctx.inject(['settings'], scope => { scope.settings.register(namespace, z.object({
    workspaces: z.dict(z.string()).default({}), clients: z.dict(z.dict(z.string())).default({}),
  })) })
  const read = (directory = workspace, clientId?: string, windowId = 'default'): WorkspaceLayoutSnapshot => {
    const settings = ctx.get('settings')
    const registration = settings?.describe().find(item => item.ns === namespace)
    if (!settings || !registration) throw new Error('Workspace layout settings are unavailable')
    const value = settings.get(namespace) as LayoutSettings
    const documents = clientId ? value.clients[clientId] : value.workspaces
    return { revision: registration.revision, layout: documents?.[directory] ?? null,
      ...(drafts.get(windowId)?.has(directory) ? { draft: drafts.get(windowId)!.get(directory)! } : {}) }
  }
  return {
    read,
    /** Copy legacy shared layouts once; later saves belong to this desktop profile. */
    async openClient(clientId?: string) {
      if (!clientId) return
      const settings = ctx.get('settings')
      if (!settings) throw new Error('Workspace layout settings are unavailable')
      for (;;) {
        const revision = read().revision
        const value = settings.get(namespace) as LayoutSettings
        if (Object.hasOwn(value.clients, clientId)) return
        try {
          await settings.mutate(namespace, [{ op: 'set', path: ['clients', clientId], value: structuredClone(value.workspaces) }], revision)
          return
        } catch (error) { if (!(error instanceof SettingsConflictError)) throw error }
      }
    },
    /** Keep the current arrangement only for this Host; durable saving remains explicit. */
    remember(layout: unknown, directory: string, windowId = 'default') {
      if (typeof layout !== 'string') throw new Error('Invalid workspace layout document')
      const parsed = parseLayout(layout)
      let owned = drafts.get(windowId)
      if (!owned) drafts.set(windowId, owned = new Map())
      owned.set(directory, serializeLayout(parsed.model, parsed.hiddenViews))
    },
    releaseWindow(windowId: string) { drafts.delete(windowId) },
    async save(layout: unknown, revision: unknown, directory = workspace, baseline?: unknown, clientId?: string, windowId = 'default') {
      if (typeof layout !== 'string' || layout.length > 512 * 1024) throw new Error('The workspace layout is too large to save')
      const document = JSON.parse(layout)
      if (document?.version !== 1 || document.model?.version !== 1 || !Array.isArray(document.hiddenViews)) throw new Error('Invalid workspace layout document')
      if (!Number.isSafeInteger(revision) || (revision as number) < 0) throw new Error('Read the saved layout before replacing it')
      let previous: string | null | undefined
      if (baseline != null) {
        if (typeof baseline !== 'object' || !('layout' in baseline) || (baseline.layout !== null && typeof baseline.layout !== 'string')) throw new Error('Invalid saved layout comparison')
        previous = baseline.layout
      }
      const settings = ctx.get('settings')
      if (!settings) throw new Error('Workspace layout settings are unavailable')
      for (;;) {
        const current = read(directory, clientId, windowId)
        if (previous !== undefined && current.layout !== previous) throw new Error('Workspace layout conflict: the saved layout changed since it was opened')
        try {
          // The original provider still checks and serializes each namespace
          // write. Rebase only while this project's reviewed value is unchanged.
          await settings.mutate(namespace, [{ op: 'set', path: clientId ? ['clients', clientId, directory] : ['workspaces', directory], value: layout }], previous === undefined ? revision as number : current.revision)
          return read(directory, clientId, windowId)
        } catch (error) {
          if (previous === undefined || !(error instanceof SettingsConflictError)) throw error
        }
      }
    },
  }
}
