import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-settings'
import { defaultWorkspaceTitle, fullyQualifiedWorkspacePath, realpathNormalize } from '@deepseek-ai/dsh-workspace/paths'
import { stat } from 'node:fs/promises'

interface History { last: string | null; recent: string[]; sessions: Record<string, string> }
export interface RecentWorkspace { path: string; title: string; available: boolean; error?: string }
export interface WorkspaceSnapshot { current: string; recent: RecentWorkspace[] }

/** Validate a selected local directory using Harness's canonical workspace identity. */
export async function workspaceDirectory(value: unknown) {
  if (typeof value !== 'string' || !value || value.includes('\0')) throw new Error('Choose a workspace folder')
  const path = await realpathNormalize(value)
  if (!(await stat(path)).isDirectory()) throw new Error('The workspace path is not a folder')
  return path
}

/** Application navigation history in the original Settings provider, separate from Session membership. */
export function workspaceHistory(ctx: Context) {
  const schema: z<History> = z.object({
    last: z.union([z.string(), z.const(null)]).default(null),
    recent: z.array(z.string()).default([]), sessions: z.dict(z.string()).default({}),
  })
  const scope = ctx.settings.register('rove-workspaces', schema, { base: { last: null }, validate(value) {
    if (value.recent.some(path => !fullyQualifiedWorkspacePath(path)) || new Set(value.recent).size !== value.recent.length) throw new Error('Recent workspace paths must be unique and absolute')
    if (value.last !== null && !fullyQualifiedWorkspacePath(value.last)) throw new Error('Last workspace path must be absolute')
    for (const [path, id] of Object.entries(value.sessions)) {
      if (!fullyQualifiedWorkspacePath(path) || !id) throw new Error('Invalid workspace conversation reference')
    }
  } })
  let tail: Promise<unknown> = Promise.resolve()
  const serial = <T>(work: () => Promise<T>) => {
    const operation = tail.then(work)
    tail = operation.catch(() => undefined)
    return operation
  }
  ctx.effect(() => () => tail.then(() => undefined))
  return {
    last: () => scope.get().last,
    paths: () => [...scope.get().recent],
    session: (path: string) => scope.get().sessions[path],
    async snapshot(current: string): Promise<WorkspaceSnapshot> {
      const recent = await Promise.all(scope.get().recent.map(async path => {
        try { await workspaceDirectory(path); return { path, title: defaultWorkspaceTitle(path), available: true } }
        catch (error) { return { path, title: defaultWorkspaceTitle(path), available: false, error: error instanceof Error ? error.message : String(error) } }
      }))
      return { current, recent }
    },
    opened(path: string, sessionId?: string) {
      return serial(async () => {
        const current = scope.get()
        const recent = [path, ...current.recent.filter(entry => entry !== path)]
        await scope.update({ last: path, recent, sessions: sessionId === undefined ? current.sessions : { ...current.sessions, [path]: sessionId } })
      })
    },
    rememberSession(path: string, sessionId: string) {
      return serial(() => scope.update({ sessions: { ...scope.get().sessions, [path]: sessionId } }))
    },
    forgetSessions(ids: ReadonlySet<string>) {
      return serial(async () => {
        const current = scope.get().sessions
        const sessions = Object.fromEntries(Object.entries(current).filter(([, id]) => !ids.has(id)))
        if (Object.keys(sessions).length !== Object.keys(current).length) await scope.replace({ ...scope.get(), sessions })
      })
    },
    forget(path: string, current: string) {
      return serial(async () => {
        if (path === current) throw new Error('Switch to another workspace before removing this one from Recent')
        const state = scope.get()
        const sessions = { ...state.sessions }; delete sessions[path]
        await scope.replace({ last: state.last === path ? null : state.last, recent: state.recent.filter(entry => entry !== path), sessions })
      })
    },
  }
}
