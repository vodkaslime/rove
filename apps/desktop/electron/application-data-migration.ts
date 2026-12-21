import type { Context } from '@deepseek-ai/cordis'
import type { SessionPersistenceSnapshot } from '@deepseek-ai/dsh-session-persistence'
import { excludedConversationIds, importSessionHistory, importWorkspaceStorage, openApplicationData, rebuildApplicationDataTitles, removeConversationStorage } from '@rove/runtime/application-data'
import { DirectoryTransaction, TransactionLock, type DirectoryTransactionHooks } from '@rove/harness-desktop/directory-transaction'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { canonicalizeWatchPath } from '@deepseek-ai/dsh-home-paths'
import { z } from 'zod'
import { isDeepStrictEqual } from 'node:util'
import { readFile, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { adoptTerminalHistory, outputHistorySpec, directoryHistorySpec, terminalHistoryKey } from './terminal-history-domain.js'
import { copyDataTree, dataDigest, dataDirectory, dataInventory, dataPath, legacyDerived, legacyFamilies } from './application-data-files.js'
import { sameLegacyRevision, type LegacyDataRevision } from './application-data-decisions.js'
import { deletionRecordName, readConversationDeletions } from './conversation-deletion-record.js'

const receiptName = 'rove-data-migration.json'
const absolute = z.string().refine(value => isAbsolute(value) && !value.includes('\0'))
const receiptSchema = z.object({
  version: z.literal(1), transaction: z.string().uuid(),
  sources: z.array(z.object({ home: absolute, workspace: absolute, digest: z.string().regex(/^[a-f0-9]{64}$/),
    importedAt: z.iso.datetime(), workspaceIds: z.record(z.string(), z.string()),
    sessions: z.object({ created: z.number().int().nonnegative(), extended: z.number().int().nonnegative(), unchanged: z.number().int().nonnegative(), excluded: z.number().int().nonnegative().optional() }),
  })),
})
export type ApplicationDataReceipt = z.infer<typeof receiptSchema>
export interface LegacyApplicationData { home: string; workspace: string }
export interface ApplicationDataMigrationOptions {
  dataHome: string
  /** Project owning any unscoped terminal records in the existing destination. */
  workspace: string
  transactions: string
  sources: readonly LegacyApplicationData[]
  /** Native startup includes all receipt sources after recovering interrupted directory moves. */
  includeImportedSources?: boolean
  /** Changed sources explicitly reviewed for this import; stale revisions are refused. */
  reconcile?: readonly LegacyDataRevision[]
  /** Explicit continuation decisions; later source changes require another review. */
  deferred?: readonly LegacyDataRevision[]
  /** Original activation hooks; all data providers must be stopped before calling this migration. */
  hooks?: DirectoryTransactionHooks
}

export async function readApplicationDataReceipt(home: string): Promise<ApplicationDataReceipt | undefined> {
  const path = join(home, receiptName)
  if (!await dataPath(path)) return undefined
  return receiptSchema.parse(JSON.parse(await readFile(path, 'utf8')))
}

/** Keep imported sources discoverable even after their workspace leaves Recent. */
export async function applicationDataSources(home: string, workspaces: readonly string[]): Promise<LegacyApplicationData[]> {
  const result = new Map<string, LegacyApplicationData>()
  for (const workspace of workspaces) {
    const canonical = await canonicalizeWatchPath(absolute.parse(workspace))
    const source = { workspace: canonical, home: join(canonical, '.rove') }
    result.set(source.home, source)
  }
  for (const source of (await readApplicationDataReceipt(home))?.sources ?? []) result.set(source.home, { home: source.home, workspace: source.workspace })
  return [...result.values()]
}

/** Inspect a legacy source without mutating providers or replacing the live application home. */
export async function legacyApplicationDataStatus(dataHome: string, workspace: string, deferred: readonly LegacyDataRevision[] = []): Promise<'ready' | 'import'> {
  const requested = join(workspace, '.rove')
  const info = await dataPath(requested)
  if (!info) return 'ready'
  if (!info.isDirectory()) throw new Error(`Legacy application data path is not a directory: ${requested}`)
  const source = await realpath(requested)
  if (source === await canonicalizeWatchPath(dataHome)) return 'ready'
  const inventory = await dataInventory(source, legacyFamilies)
  const revision = { home: source, workspace, digest: dataDigest(inventory) }
  const previous = (await readApplicationDataReceipt(dataHome))?.sources.find(row => row.home === source)
  if (previous?.workspace === workspace && previous.digest === revision.digest) return 'ready'
  const decision = deferred.find(row => row.home === source)
  if ((!previous || previous.workspace === workspace) && decision) {
    if (sameLegacyRevision(decision, revision)) return 'ready'
    throw new Error(`Legacy data changed after deferral: ${source}. Review this source before importing it or continuing with shared data.`)
  }
  if (previous) {
    if (previous.workspace !== workspace || previous.digest !== dataDigest(inventory)) throw new Error(`Legacy data changed after migration: ${source}. The original and shared data were retained; reconcile this source before importing it again.`)
    return 'ready'
  }
  return Object.keys(inventory).length ? 'import' : 'ready'
}

const contains = (parent: string, child: string) => {
  const suffix = relative(parent, child)
  return suffix === '' || (!isAbsolute(suffix) && suffix !== '..' && !suffix.startsWith(`..${sep}`))
}
const transientTarget = (path: string) => path === 'history' || /^search\.sqlite(?:-wal|-shm)?$/.test(path)
const transientSource = (path: string) => path === 'history' || legacyFamilies(path)
const specializedStorage = new Set(['workspace.json', 'session_projcache', 'session_projcache.json',
  'rove_terminal_output', 'rove_terminal_output.json', 'rove_terminal_directory', 'rove_terminal_directory.json'])

async function importTerminalStorage(source: Context, staging: Context, workspace: string): Promise<void> {
  for (const spec of [outputHistorySpec, directoryHistorySpec]) {
    const input = await source.storage.domain.open(spec)
    try {
      const output = await staging.storage.domain.open(spec)
      try {
        const records = input.table('terminals'), retained = output.table('terminals')
        await adoptTerminalHistory(records, workspace)
        for (const [, record] of records.entries()) {
          const key = terminalHistoryKey(record.workspace!, record.tab!, record.clientId)
          const previous = retained.get(key)
          if (!previous || Date.parse(record.capturedAt) > Date.parse(previous.capturedAt)) await retained.put(key, record)
        }
      } finally { await output.close() }
    } finally { await input.close() }
  }
}

/**
 * Stage legacy application data and activate it with Harness's original directory transaction.
 * Call only after stopping all source and destination applications. Per-session leases refuse
 * active history writers; content/revision rechecks catch changes during preparation, but do
 * not turn arbitrary external filesystem writers into transaction participants.
 * Previous homes and the destination rollback remain available. This function does not move
 * native settings, project modules, presets or old absolute spill locators.
 */
export async function migrateApplicationData(options: ApplicationDataMigrationOptions) {
  const home = await canonicalizeWatchPath(absolute.parse(options.dataHome)), workspace = await canonicalizeWatchPath(absolute.parse(options.workspace))
  const transactionBase = await canonicalizeWatchPath(absolute.parse(options.transactions))
  if (contains(home, transactionBase) || contains(transactionBase, home)) throw new Error('Application data and migration transactions must use separate directories')
  const root = join(transactionBase, createHash('sha256').update(home).digest('hex'))
  const lock = new TransactionLock({ root, lock: join(root, 'lock') })
  return lock.withLock(async () => {
    const pathsFor = (id: string) => ({ profile: home, staging: join(root, id, 'staging'), rollback: join(root, id, 'previous'), pending: join(root, id, 'pending.json') })
    for (const id of await readdir(root)) {
      if (!z.string().uuid().safeParse(id).success) continue
      if (!(await dataPath(join(root, id)))?.isDirectory()) throw new Error(`Migration operation is not a directory: ${join(root, id)}`)
      new DirectoryTransaction(pathsFor(id)).recover()
    }
    const existing = await readApplicationDataReceipt(home)
    const pending: LegacyApplicationData[] = []
    const reviewed = new Set<LegacyDataRevision>()
    const sourceRevisions = new Map<string, string>()
    const candidates = [...options.sources]
    if (options.includeImportedSources) {
      for (const source of existing?.sources ?? []) if (!candidates.some(row => row.home === source.home)) candidates.push(source)
    }
    for (const candidate of candidates) {
      const sourceWorkspace = await canonicalizeWatchPath(absolute.parse(candidate.workspace))
      const requested = absolute.parse(candidate.home)
      const sourceInfo = await dataPath(requested)
      if (!sourceInfo) continue
      if (!sourceInfo.isDirectory()) throw new Error(`Legacy application data path is not a directory: ${requested}`)
      const sourceHome = await realpath(requested)
      if (sourceHome === home) continue
      if (contains(home, sourceHome) || contains(sourceHome, home) || contains(transactionBase, sourceHome) || contains(sourceHome, transactionBase)) throw new Error('Legacy, target and transaction data directories must not contain each other')
      const previous = existing?.sources.find(row => row.home === sourceHome)
      const digest = dataDigest(await dataInventory(sourceHome, legacyFamilies))
      const revision = { home: sourceHome, workspace: sourceWorkspace, digest }
      const approval = options.reconcile?.find(row => row.home === sourceHome)
      if (approval) {
        if (!sameLegacyRevision(approval, revision)) throw new Error(`Legacy data changed after review: ${sourceHome}. Refresh the data review before importing.`)
        reviewed.add(approval)
      }
      if (previous && previous.workspace !== sourceWorkspace) throw new Error(`Legacy home ${sourceHome} has conflicting project owners`)
      if (previous?.digest === digest) continue
      const decision = options.deferred?.find(row => row.home === sourceHome)
      if (!approval && decision) {
        if (!sameLegacyRevision(decision, revision)) throw new Error(`Legacy data changed after deferral: ${sourceHome}. Review this source before importing it or continuing with shared data.`)
        continue
      }
      if (previous) {
        if (previous.digest !== digest && !approval) {
          throw new Error(`Legacy data changed after migration: ${sourceHome}. The original and shared data were retained; reconcile this source before importing it again.`)
        }
      }
      if (!previous || previous.digest !== digest) {
        const duplicate = pending.find(row => row.home === sourceHome)
        if (duplicate && duplicate.workspace !== sourceWorkspace) throw new Error(`Legacy home ${sourceHome} has conflicting project owners`)
        if (!duplicate) pending.push({ home: sourceHome, workspace: sourceWorkspace })
        sourceRevisions.set(sourceHome, digest)
      }
    }
    if (options.reconcile?.some(row => !reviewed.has(row))) throw new Error('A reviewed legacy source is no longer available. Refresh the data review before importing.')
    if (!pending.length) return { changed: false, receipt: existing }
    const id = randomUUID(), paths = pathsFor(id), directory = join(root, id), stage = join(paths.staging, 'data')
    await dataDirectory(stage)
    const targetInventory = await dataInventory(home, transientTarget)
    await copyDataTree(home, stage, transientTarget)
    if (!isDeepStrictEqual(targetInventory, await dataInventory(stage, transientTarget))) throw new Error('The application data changed while its candidate was copied')
    const contexts: Context[] = []
    const checks: Array<() => Promise<void>> = []
    const receipt: ApplicationDataReceipt = { version: 1, transaction: id, sources: [...existing?.sources ?? []] }
    try {
      const staging = await openApplicationData(stage); contexts.push(staging)
      const deletionRecord = await readConversationDeletions(home)
      const sources = [
        ...(await dataPath(home) ? [{ home, workspace, destination: true }] : []),
        ...pending.map(source => ({ ...source, destination: false })),
      ]
      const prepared: Array<{ source: (typeof sources)[number]; reviewedDigest?: string; checkRevision(): Promise<void>;
        snapshot: string; copied: Record<string, string>; input: Context; sessions: readonly SessionPersistenceSnapshot[] }> = []
      for (const [index, source] of sources.entries()) {
        const reviewedDigest = sourceRevisions.get(source.home)
        const checkRevision = async () => {
          if (reviewedDigest && reviewedDigest !== dataDigest(await dataInventory(source.home, legacyFamilies))) throw new Error(`Legacy data changed during migration: ${source.home}. Refresh the data review.`)
        }
        await checkRevision()
        const snapshot = join(directory, 'sources', String(index))
        await dataDirectory(snapshot)
        const copied = await dataInventory(source.home, transientSource)
        await copyDataTree(source.home, snapshot, transientSource)
        if (!isDeepStrictEqual(copied, await dataInventory(snapshot, transientSource))) throw new Error(`Legacy data changed while copying ${source.home}`)
        const input = await openApplicationData(snapshot, join(source.home, 'history')); contexts.push(input)
        prepared.push({ source, reviewedDigest, checkRevision, snapshot, copied, input, sessions: await input.sessionPersistence.list() })
      }
      // A dependent chain may cross source homes. Resolve it before importing any log,
      // so source ordering cannot resurrect a grandchild of a deleted conversation.
      const deleted = excludedConversationIds(prepared.flatMap(row => row.sessions), new Set(deletionRecord?.sessionIds ?? []))
      for (const { source, reviewedDigest, checkRevision, snapshot, copied, input, sessions: observed } of prepared) {
        if (!isDeepStrictEqual(observed, await input.sessionPersistence.list())) throw new Error(`Conversation history changed during migration: ${source.home}`)
        const revisions = new Map<string, string>()
        const sessions = await importSessionHistory(input.sessionPersistence, staging.sessionPersistence, observation => revisions.set(observation.header.id, observation.revision), deleted)
        checks.push(async () => {
          await checkRevision()
          const current = await input.sessionPersistence.list()
          if (current.length !== revisions.size || current.some(row => revisions.get(row.header.id) !== row.revision)) throw new Error(`Conversation history changed during migration: ${source.home}`)
          if (!isDeepStrictEqual(copied, await dataInventory(source.home, transientSource))) throw new Error(`Legacy storage or attachments changed during migration: ${source.home}`)
        })
        const workspaceIds = await importWorkspaceStorage(input, staging)
        await importTerminalStorage(input, staging, source.workspace)
        await copyDataTree(join(snapshot, 'storage'), join(stage, 'storage'), path => specializedStorage.has(path.split('/')[0]!))
        await copyDataTree(join(snapshot, 'attachments'), join(stage, 'attachments'))
        if (!source.destination) {
          receipt.sources = receipt.sources.filter(row => row.home !== source.home)
          receipt.sources.push({ home: source.home, workspace: source.workspace,
            importedAt: new Date().toISOString(), digest: reviewedDigest!, workspaceIds, sessions,
          })
        }
      }
      if (deleted.size) await removeConversationStorage(staging, deleted)
      if (deletionRecord && deleted.size !== deletionRecord.sessionIds.length) {
        await writeFileAtomic(join(stage, deletionRecordName), JSON.stringify({ ...deletionRecord, sessionIds: [...deleted].sort() }) + '\n', { mode: 0o600 })
      }
      await rebuildApplicationDataTitles(staging)
      await staging.fiber.dispose()
      await writeFileAtomic(join(stage, receiptName), JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600 })
      await new DirectoryTransaction(paths).activate(stage, {
        async beforeActivate() {
          await options.hooks?.beforeActivate()
          if (!isDeepStrictEqual(targetInventory, await dataInventory(home, transientTarget))) throw new Error('Application data changed during migration')
          for (const check of checks) await check()
          // Release source provider caches before the destination is renamed.
          for (const ctx of contexts) await ctx.fiber.dispose()
        },
        async afterActivate() { await options.hooks?.afterActivate() },
      })
      return { changed: true, receipt, ...(await dataPath(paths.rollback) ? { backup: paths.rollback } : {}) }
    } finally {
      const closed = await Promise.allSettled(contexts.map(ctx => ctx.fiber.dispose()))
      const errors = closed.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
      if (errors.length) throw new AggregateError(errors, 'Application-data providers could not close')
    }
  })
}
