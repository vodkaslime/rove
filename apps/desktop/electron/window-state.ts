import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-settings'
import { fullyQualifiedWorkspacePath } from '@deepseek-ai/dsh-workspace/paths'

export interface WindowBounds { x: number; y: number; width: number; height: number }
export interface SavedWorkspaceWindow {
  workspace: string
  sessionId?: string
  projects: string[]
  bounds: WindowBounds
  maximized: boolean
}

/** Keep restored windows reachable when monitors or work areas change. */
export function fitWindowBounds(saved: WindowBounds | undefined, areas: readonly WindowBounds[]): WindowBounds {
  if (!areas.length) throw new Error('No desktop work area is available')
  let area = areas[0]!, overlap = 0
  if (saved) for (const candidate of areas) {
    const intersection = Math.max(0, Math.min(saved.x + saved.width, candidate.x + candidate.width) - Math.max(saved.x, candidate.x))
      * Math.max(0, Math.min(saved.y + saved.height, candidate.y + candidate.height) - Math.max(saved.y, candidate.y))
    if (intersection > overlap) { overlap = intersection; area = candidate }
  }
  const width = Math.min(area.width, Math.max(980, saved?.width ?? 1440))
  const height = Math.min(area.height, Math.max(620, saved?.height ?? 900))
  const x = saved && overlap > 0 ? saved.x : area.x + Math.floor((area.width - width) / 2)
  const y = saved && overlap > 0 ? saved.y : area.y + Math.floor((area.height - height) / 2)
  return { x: Math.max(area.x, Math.min(x, area.x + area.width - width)), y: Math.max(area.y, Math.min(y, area.y + area.height - height)), width, height }
}

/** Native presentation state uses the original Settings provider and disposal. */
export function workspaceWindowState(ctx: Context) {
  const integer = () => z.number().step(1)
  const schema: z<{ windows: SavedWorkspaceWindow[] }> = z.object({ windows: z.array(z.object({
    workspace: z.string().required(), sessionId: z.string(), projects: z.array(z.string()).default([]),
    bounds: z.object({ x: integer().required(), y: integer().required(), width: integer().min(1).required(), height: integer().min(1).required() }).required(),
    maximized: z.boolean().default(false),
  })).default([]) })
  const scope = ctx.settings.register('rove-windows', schema, { validate(value) {
    const owners = new Set<string>()
    for (const window of value.windows) {
      if (window.sessionId !== undefined && (!window.sessionId || window.sessionId.length > 1024 || /[\u0000-\u001f]/.test(window.sessionId))) throw new Error('Invalid saved window conversation')
      for (const project of new Set([window.workspace, ...window.projects])) {
        if (!fullyQualifiedWorkspacePath(project) || project.includes('\0')) throw new Error('Saved window projects must be absolute')
        if (owners.has(project)) throw new Error('A saved project can belong to only one window')
        owners.add(project)
      }
    }
  } })
  let tail: Promise<void> = Promise.resolve()
  ctx.effect(() => () => tail)
  return {
    read: () => structuredClone(scope.get().windows),
    save(windows: readonly SavedWorkspaceWindow[]) {
      const snapshot = structuredClone(windows)
      const operation = tail.then(async () => {
        if (JSON.stringify(scope.get().windows) !== JSON.stringify(snapshot)) await scope.replace({ windows: snapshot })
      })
      tail = operation.catch(() => undefined)
      return operation
    },
    settled: () => tail,
  }
}
