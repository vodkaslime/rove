import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import Storage from '@deepseek-ai/dsh-storage'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import WorkspaceRegistry, { workspaceDomainSpec, type WorkspaceId, type WorkspaceDomainState } from '@deepseek-ai/dsh-workspace'
import SessionStore from '@deepseek-ai/dsh-session'
import SessionProjections from '@deepseek-ai/dsh-session-projection'
import SessionProjectionCache, { projectionCacheDomainSpec } from '@deepseek-ai/dsh-session-projection-cache'
import { titleProjectionDefinition } from '@deepseek-ai/dsh-session-title'

/** Mount only the original persistence providers; no Agent, timers or application startup runs. */
export async function openApplicationData(home: string, historyRoot = join(home, 'history')): Promise<Context> {
  const ctx = new Context()
  try {
    await ctx.plugin(JsonlSessionPersistence, { root: historyRoot })
    await ctx.plugin(Storage)
    await ctx.plugin(StorageJson, { root: join(home, 'storage') })
    await ctx.plugin(StorageDomain, { backend: 'json' })
    return ctx
  } catch (error) { await ctx.fiber.dispose(); throw error }
}

/** Rebuild cold-list titles from canonical events in staging; closing the original cache drains its writes. */
export async function rebuildApplicationDataTitles(ctx: Context): Promise<void> {
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjections)
  // Original application defaults. No Session is attached or appended here,
  // so neither live checkpoint threshold schedules work during this import.
  const cache = ctx.plugin(SessionProjectionCache, { writeEveryEvents: 200, writeIntervalMs: 5000 })
  await cache
  try {
    ctx.sessionProjections.register(titleProjectionDefinition)
    for (const { header } of await ctx.sessionPersistence.list()) {
      const handle = await ctx.sessionPersistence.open(header.id, 'read')
      try {
        const { events } = await handle.read()
        ctx.sessionProjectionCache.coldSnapshot(handle.header, handle.inheritedEventCount, events)
      } finally { await handle.close() }
    }
  } finally { await cache.dispose() }
}

/** Remove deleted memberships and checkpoints in private staging, using the original storage domains. */
export async function removeConversationStorage(ctx: Context, ids: ReadonlySet<string>): Promise<void> {
  const workspace = await ctx.storage.domain.open(workspaceDomainSpec)
  try {
    const state: WorkspaceDomainState = workspace.global.get()
    if (state.pendingMutation) throw new Error('Finish workspace recovery before deleting conversations')
    for (const [id, record] of workspace.table('workspaces').entries()) {
      const sessionIds = record.sessionIds.filter(sessionId => !ids.has(sessionId))
      if (sessionIds.length !== record.sessionIds.length) await workspace.table('workspaces').put(id, { ...record, sessionIds })
    }
    const archivedSessionIds = state.archivedSessionIds.filter(id => !ids.has(id))
    if (archivedSessionIds.length !== state.archivedSessionIds.length) await workspace.global.set({ ...state, archivedSessionIds })
  } finally { await workspace.close() }
  const projections = await ctx.storage.domain.open(projectionCacheDomainSpec)
  try {
    for (const [id] of projections.table('sessions').entries()) if (ids.has(id)) await projections.table('sessions').delete(id)
  } finally { await projections.close() }
}

/** Recover and validate a private workspace snapshot with the original registry before merging it. */
async function workspaceSnapshot(ctx: Context, bootstrapEmpty = true) {
  if (!bootstrapEmpty) {
    const initial = await ctx.storage.domain.open(workspaceDomainSpec)
    try {
      const state: WorkspaceDomainState = initial.global.get()
      const records = new Map(initial.table('workspaces').entries())
      if (!state.initialized && !state.pendingMutation && records.size === 0) return { state, records }
    } finally { await initial.close() }
  }
  const fiber = ctx.plugin(WorkspaceRegistry)
  try { await fiber } finally { await fiber.dispose() }
  const domain = await ctx.storage.domain.open(workspaceDomainSpec)
  try { return { state: domain.global.get(), records: new Map(domain.table('workspaces').entries()) } }
  finally { await domain.close() }
}

/**
 * Combine workspace accounts in private storage through the original domain and registry.
 * Existing IDs, names and order win; missing Session memberships append in source order.
 * Distinct IDs naming one canonical path map to the retained ID in the returned receipt.
 * @param source - Private copy of one legacy storage tree, with its original history provider.
 * @param staging - Unpublished application data whose history already includes the source.
 * @returns Source Workspace IDs mapped to their retained destination identities.
 */
export async function importWorkspaceStorage(source: Context, staging: Context): Promise<Record<string, string>> {
  const incoming = await workspaceSnapshot(source)
  const retained = await workspaceSnapshot(staging, false)
  const aliases: Record<string, string> = Object.create(null)
  const records = retained.records
  const byPath = new Map([...records].map(([id, record]) => [record.path, id]))
  const order = [...retained.state.workspaceIds]
  for (const id of incoming.state.workspaceIds) {
    const value = incoming.records.get(id)!
    if (records.has(id) && records.get(id)!.path !== value.path) throw new Error(`Workspace ${id} names different directories in the source and destination`)
    const previousId = byPath.get(value.path)
    if (previousId === undefined) {
      records.set(id, value); byPath.set(value.path, id); order.push(id); aliases[id] = id
    } else {
      aliases[id] = previousId
      const previous = records.get(previousId)!
      const sessionIds = [...new Set([...previous.sessionIds, ...value.sessionIds])]
      if (sessionIds.length !== previous.sessionIds.length) records.set(previousId, { ...previous, sessionIds, updatedAt: new Date().toISOString() })
    }
  }
  const domain = await staging.storage.domain.open(workspaceDomainSpec)
  try {
    for (const [id, record] of records) await domain.table('workspaces').put(id as WorkspaceId, record)
    await domain.global.set({ initialized: true, workspaceIds: order,
      archivedSessionIds: [...new Set([...retained.state.archivedSessionIds, ...incoming.state.archivedSessionIds])],
    })
  } finally { await domain.close() }
  // The original registry owns one-workspace-per-path and Session membership validation.
  await workspaceSnapshot(staging)
  return aliases
}
