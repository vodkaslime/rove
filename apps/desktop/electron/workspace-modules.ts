import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { SettingsConflictError } from '@deepseek-ai/dsh-settings'

export interface TerminalModuleState { enabled: boolean }
interface Preferences { workspaces: Record<string, boolean>; clients: Record<string, Record<string, boolean>> }

/** Workspace choices use the existing settings provider, independently of pane layouts. */
export async function workspaceModules(ctx: Context, onChange?: () => void | Promise<void>) {
  const namespace = 'rove-terminal-workspaces'
  await ctx.inject(['settings'], async ctx => {
    const scope = ctx.settings.register(namespace, z.object({
      workspaces: z.dict(z.boolean()).default({}), clients: z.dict(z.dict(z.boolean())).default({}),
    }))
    if (onChange) { ctx.effect(() => scope.watch(onChange)); await onChange() }
  })
  const read = (directory: string, clientId?: string): TerminalModuleState => {
    const value = ctx.settings.get(namespace) as Preferences
    return { enabled: (clientId ? value.clients[clientId]?.[directory] : value.workspaces[directory]) ?? true }
  }
  return {
    read,
    async setTerminal(directory: string, enabled: unknown, clientId?: string) {
      if (typeof enabled !== 'boolean') throw new Error('Choose whether Terminal is enabled')
      for (;;) {
        const revision = ctx.settings.describe().find(item => item.ns === namespace)!.revision
        try {
          await ctx.settings.mutate(namespace, [{ op: 'set', path: clientId ? ['clients', clientId, directory] : ['workspaces', directory], value: enabled }], revision)
          return read(directory, clientId)
        } catch (error) { if (!(error instanceof SettingsConflictError)) throw error }
      }
    },
  }
}
