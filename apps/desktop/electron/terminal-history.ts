import type { Context } from '@deepseek-ai/cordis'
import type { workspaceLayouts } from './workspace-layouts.js'
import { parseLayout, tabsets } from './workspace-model.js'
import { TERMINAL_SETTINGS_NAMESPACE, type TerminalPreferences } from './terminal-options.js'
import { outputHistorySpec, directoryHistorySpec, terminalHistoryKey, adoptTerminalHistory, type HistoryOwner } from './terminal-history-domain.js'
export { terminalHistoryKey } from './terminal-history-domain.js'

type Binding = { workspace: string; tab: string; clientId?: string }

/** Desktop profile, project and saved tab own display history through original Harness storage. */
export async function terminalHistory(ctx: Context, layouts: Awaited<ReturnType<typeof workspaceLayouts>>, legacyWorkspace: string,
  status: (id: string, error?: string) => void) {
  // Native terminal ownership outlives a replaceable persistence provider.
  // Original dependency Fibers own each generation's domain handles/timer.
  const bindings = new Map<string, Binding>()
  let active: Awaited<ReturnType<typeof openHistory>> | undefined
  const owner = ctx.inject(['settings', 'storage', 'storageDomain', 'terminal'], async scope => {
    const next = await openHistory(scope, layouts, legacyWorkspace, status, bindings)
    scope.effect(() => {
      active = next
      return () => {
        if (active !== next) return
        active = undefined
        for (const id of bindings.keys()) status(id, 'Terminal history is unavailable. New output cannot be saved until storage returns.')
      }
    })
  })
  try { await owner } catch (error) { await owner.dispose(); throw error }
  const current = () => {
    if (!active) throw new Error('Terminal history storage is unavailable')
    return active
  }
  return {
    async bind(id: string, tab: string, restore: boolean, workspace: string, clientId?: string) {
      // The native terminal owns this binding even while its optional storage
      // provider is withdrawn. Recovery checkpoints the same retained shell.
      bindings.set(id, { workspace, tab, ...(clientId ? { clientId } : {}) })
      await owner
      if (active) return active.bind(id, tab, restore, workspace, clientId)
      status(id, 'Terminal history is unavailable. New output cannot be saved until storage returns.'
        + (restore ? ' This shell starts without restored output or directory.' : ''))
    },
    async checkpoint() { await owner; return current().checkpoint() },
    // Layout saving and shutdown can proceed without history storage. The
    // per-terminal warning stays visible; explicit output-save/retry refuses.
    async checkpointIfAvailable() { await owner; await active?.checkpoint() },
    async release(id: string) { try { await active?.release(id) } finally { bindings.delete(id) } },
    async retry(id: string) { await owner; return current().retry(id) },
  }
}

async function openHistory(ctx: Context, layouts: Awaited<ReturnType<typeof workspaceLayouts>>, legacyWorkspace: string,
  status: (id: string, error?: string) => void, bindings: Map<string, Binding>) {
  const domain = await ctx.storage.domain.open(outputHistorySpec)
  const directories = await ctx.storage.domain.open(directoryHistorySpec).catch(async error => { await domain.close(); throw error })
  const table = domain.table('terminals')
  const directoryTable = directories.table('terminals')
  const dirty = new Set<string>()
  let pending: Promise<unknown> = Promise.resolve()
  const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
    const next = pending.then(work)
    pending = next.catch(() => undefined)
    return next
  }
  const preferences = () => ctx.settings.get(TERMINAL_SETTINGS_NAMESPACE) as TerminalPreferences
  const savedTabs = (workspace: string, clientId?: string) => {
    const text = layouts.read(workspace, clientId).layout
    if (!text) return new Set<string>()
    try {
      return new Set(tabsets(parseLayout(text).model.root).flatMap(set => set.tabs.flatMap(tab => tab.data.kind === 'terminal' ? [tab.id] : [])))
    } catch { return undefined /* Keep existing history while the layout UI offers document recovery. */ }
  }
  const saveOne = async (id: string) => {
    const binding = bindings.get(id)
    if (!binding || !savedTabs(binding.workspace, binding.clientId)?.has(binding.tab)) { dirty.delete(id); status(id); return }
    const tab = terminalHistoryKey(binding.workspace, binding.tab, binding.clientId)
    dirty.delete(id)
    const live = ctx.terminal.listSessions(binding.workspace).find(session => session.id === id)
    if (!live || live.phase === 'starting' || live.phase === 'failed') return
    let saving = 'output'
    try {
      if (preferences().restoreOutput) {
        const output = await ctx.terminal.snapshotSession(id)
        const previous = table.get(tab)
        if (!previous || previous.data !== output.data || previous.cols !== output.cols || previous.rows !== output.rows) await table.put(tab, { ...output, ...binding })
      }
      saving = 'working directory'
      if (preferences().restoreDirectory) {
        const directory = ctx.terminal.snapshotDirectory(id)
        const previous = directoryTable.get(tab)
        if (directory && (previous?.path !== directory.path || previous.source !== directory.source)) await directoryTable.put(tab, { ...directory, ...binding })
      }
      status(id)
    } catch (error) {
      dirty.add(id)
      status(id, `Terminal ${saving} could not be saved: ${error instanceof Error ? error.message : String(error)}`)
      ctx.logger.warn('Terminal %s could not be saved for %s: %s', saving, tab, error)
    }
  }
  const checkpoint = () => enqueue(async () => {
    const known = new Map<string, Set<string> | undefined>()
    const retained = (record: HistoryOwner) => {
      if (record.workspace === undefined) return true
      const owner = JSON.stringify([record.workspace, record.clientId])
      if (!known.has(owner)) known.set(owner, savedTabs(record.workspace, record.clientId))
      const allowed = known.get(owner)
      return allowed === undefined || allowed.has(record.tab!)
    }
    try {
      for (const key of table.keys()) if (!preferences().restoreOutput || !retained(table.get(key)!)) await table.delete(key)
      for (const key of directoryTable.keys()) if (!preferences().restoreDirectory || !retained(directoryTable.get(key)!)) await directoryTable.delete(key)
    }
    catch (error) {
      for (const id of bindings.keys()) status(id, `Saved terminal history could not be removed: ${error instanceof Error ? error.message : String(error)}`)
      ctx.logger.warn('Saved terminal history could not be removed: %s', error)
      return
    }
    for (const id of bindings.keys()) await saveOne(id)
  })
  let timer: ReturnType<typeof setInterval> | undefined
  const close = ctx.effect(() => async () => { clearInterval(timer); await pending; try { await domain.close() } finally { await directories.close() } })
  try {
    await enqueue(async () => { await adoptTerminalHistory(table, legacyWorkspace); await adoptTerminalHistory(directoryTable, legacyWorkspace) })
    // Remove histories for tabs no longer in the saved arrangement, or when restoration is disabled.
    await checkpoint()
  } catch (error) { await close(); throw error }
  timer = setInterval(() => {
    // A shell can change directory without writing output. Sample directory-only
    // changes on the same existing checkpoint timer.
    if (preferences().restoreDirectory || dirty.size) void enqueue(async () => { for (const id of preferences().restoreDirectory ? [...bindings.keys()] : [...dirty]) await saveOne(id) })
  }, 5000)
  timer.unref()
  ctx.on('terminal/change', ({ id, kind }) => { if (kind !== 'closed' && bindings.has(id)) dirty.add(id) })
  ctx.on('settings/updated', async ns => { if (ns === TERMINAL_SETTINGS_NAMESPACE) await checkpoint() })
  return {
    async bind(id: string, tab: string, restore: boolean, workspace: string, clientId?: string) {
      await pending
      if (!savedTabs(workspace, clientId)?.has(tab)) return undefined
      const key = terminalHistoryKey(workspace, tab, clientId)
      // Old single-client Hosts retained shared records. Copy each restored
      // record before this desktop writes its own output; never move the source.
      if (clientId) await enqueue(async () => {
        const legacy = terminalHistoryKey(workspace, tab)
        const output = table.get(legacy), directory = directoryTable.get(legacy)
        if (!table.get(key) && output) await table.put(key, { ...output, clientId })
        if (!directoryTable.get(key) && directory) await directoryTable.put(key, { ...directory, clientId })
      })
      return {
        output: preferences().restoreOutput && restore ? table.get(key) : undefined,
        directory: preferences().restoreDirectory ? directoryTable.get(key)?.path : undefined,
      }
    },
    checkpoint,
    async release(id: string) {
      await enqueue(() => saveOne(id))
      bindings.delete(id); dirty.delete(id)
    },
    retry(_id: string) { return checkpoint() },
  }
}
