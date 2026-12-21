import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'

/** Native folder actions participate in the original Layout and Workspace navigation lifetime. */
export async function openNativeWorkspace(ctx: Context, path?: string): Promise<boolean> {
  const navigation = ctx.layout.beginNavigation()
  const selected = path ?? await ctx.uiWorkspace.pickDirectory()
  if (selected === null || navigation.aborted) return false
  const target = await window.rove.workspaces.prepare(selected)
  if (navigation.aborted) return false
  if (target.status === 'focused') return true
  if (target.status === 'import') return (await window.rove.workspaces.reopen(target.path, true)).changed
  const workspace = await ctx.workspaces.create({ path: target.path })
  await ctx.sessions.refresh()
  if (navigation.aborted) return false
  const remembered = workspace.sessionIds.find(id => id === target.sessionId)
  const archived = ctx.workspaces.list.getSnapshot().archivedSessionIds
  if (remembered && !archived.includes(remembered)) ctx.uiWorkspace.openSession(remembered)
  else await ctx.uiWorkspace.openWorkspace(workspace.workspaceId)
  return true
}
