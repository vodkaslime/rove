import { createHash, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { isAbsolute, join, relative, sep } from 'node:path'
import { readdir, readFile, rm } from 'node:fs/promises'
import { z } from 'zod'
import type { SessionHandle } from '@deepseek-ai/dsh-session-persistence'
import { encodeSegment } from '@deepseek-ai/dsh-session-persistence-jsonl/format'
import { canonicalizeWatchPath } from '@deepseek-ai/dsh-home-paths'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { DirectoryTransaction, TransactionLock, type DirectoryTransactionHooks } from '@rove/harness-desktop/directory-transaction'
import { assertConversationDeletionReview, openApplicationData, removeConversationStorage, rebuildApplicationDataTitles, reviewConversationDeletion, type ConversationDeletionReview } from '@rove/runtime/application-data'
import { copyDataTree, dataDirectory, dataInventory, dataPath } from './application-data-files.js'
import { deletionRecordName, deletionRecordSchema, readConversationDeletions, removeDeletedConversationDisplays } from './conversation-deletion-record.js'

const absolute = z.string().refine(value => isAbsolute(value) && !value.includes('\0'))
const decision = z.object({ sessionId: z.string().min(1), revision: z.string().regex(/^[a-f0-9]{64}$/) })
const journalSchema = z.object({ version: z.literal(1), transaction: z.string().uuid() })
const transient = (path: string) => path.endsWith('/session.lock') || /^search\.sqlite(?:-wal|-shm|-journal)?$/.test(path)
const projectionCache = (path: string) => path === 'storage/session_projcache' || path === 'storage/session_projcache.json' || path.startsWith('storage/session_projcache.json.bak.')

async function paths(dataHome: string, transactions: string) {
  const home = await canonicalizeWatchPath(absolute.parse(dataHome))
  const base = await canonicalizeWatchPath(absolute.parse(transactions))
  const contains = (parent: string, child: string) => {
    const tail = relative(parent, child)
    return tail === '' || (!isAbsolute(tail) && tail !== '..' && !tail.startsWith(`..${sep}`))
  }
  if (contains(home, base) || contains(base, home)) throw new Error('Application data and deletion transactions must use separate directories')
  const root = join(base, createHash('sha256').update(home).digest('hex'))
  const forId = (id: string) => ({ profile: home, staging: join(root, id, 'staging'), rollback: join(root, id, 'previous'), pending: join(root, id, 'pending.json') })
  return { home, root, forId, lock: new TransactionLock({ root, lock: join(root, 'lock') }) }
}

/** Remove only this transaction's copied directories; linked data is refused by the same inventory used for staging. */
async function removeCopy(path: string) {
  if (!await dataPath(path)) return
  await dataInventory(path)
  await rm(path, { recursive: true })
}

async function recover(state: Awaited<ReturnType<typeof paths>>) {
  for (const id of await readdir(state.root)) {
    if (!z.string().uuid().safeParse(id).success) continue
    const recordPath = join(state.root, id, 'deletion.json')
    if (!await dataPath(recordPath)) continue
    const record = journalSchema.parse(JSON.parse(await readFile(recordPath, 'utf8')))
    if (record.transaction !== id) throw new Error('The conversation deletion journal has a different transaction identity')
    const target = state.forId(id)
    new DirectoryTransaction(target).recover()
    if ((await readConversationDeletions(state.home))?.transaction === id) await removeCopy(target.rollback)
    // A prepared operation may have failed before its activation journal existed.
    await removeCopy(target.staging)
    await rm(recordPath)
  }
  await removeDeletedConversationDisplays(state.home)
}

/** Recover original activation journals before opening application-data providers. */
export async function recoverConversationDeletions(dataHome: string, transactions: string): Promise<void> {
  const state = await paths(dataHome, transactions)
  if (!await dataPath(state.root) && !(await readConversationDeletions(state.home))?.pendingDisplayCaches?.length) return
  await state.lock.withLock(() => recover(state))
}

/**
 * Delete reviewed canonical histories from a stopped application home through the original
 * directory transaction. All applications using this home must be stopped. Original writer
 * handles exclude existing writers while a private copy is prepared; before activation the
 * full source inventory is checked again. Independent branches, shared attachments, plugin
 * state and external backups are outside this data operation. Committed display cleanup
 * is retried from the deletion record. Native startup separately retires browser drafts.
 */
export async function deleteConversationHistory(options: {
  dataHome: string
  transactions: string
  review: Pick<ConversationDeletionReview, 'sessionId' | 'revision'>
  hooks?: DirectoryTransactionHooks
}): Promise<ConversationDeletionReview> {
  const expected = decision.parse(options.review)
  const state = await paths(options.dataHome, options.transactions)
  return state.lock.withLock(async () => {
    await recover(state)
    const source = await openApplicationData(state.home)
    const writers: SessionHandle[] = []
    const release = async () => {
      const settled = await Promise.allSettled(writers.splice(0).map(writer => writer.close()))
      const errors = settled.flatMap(row => row.status === 'rejected' ? [row.reason] : [])
      if (errors.length) throw new AggregateError(errors, 'Conversation history writers could not close')
    }
    try {
      // Read all generations before copying; existing writer leases and provider validation
      // are authoritative. There is no new lock-file or Session persistence implementation.
      const snapshots = await source.sessionPersistence.list()
      for (const { header } of snapshots) writers.push(await source.sessionPersistence.open(header.id, 'write'))
      const review = await reviewConversationDeletion(source.sessionPersistence, expected.sessionId)
      assertConversationDeletionReview(expected, review)
      const selected = new Set(review.entries.map(row => encodeSegment(row.id)))
      const omit = (path: string) => transient(path) || projectionCache(path) || (path.split('/').length === 3 && path.startsWith('history/') && selected.has(path.split('/')[2]!))
      const before = await dataInventory(state.home, transient)
      const id = randomUUID(), target = state.forId(id), stage = join(target.staging, 'data')
      await dataDirectory(stage)
      await writeFileAtomic(join(state.root, id, 'deletion.json'), JSON.stringify({ version: 1, transaction: id }) + '\n', { mode: 0o600 })
      await copyDataTree(state.home, stage, omit)
      const retained = Object.assign(Object.create(null) as Record<string, string>, Object.fromEntries(Object.entries(before).filter(([path]) => {
        const segments = path.split('/')
        return !projectionCache(path) && !path.startsWith('storage/session_projcache/') && !(segments[0] === 'history' && segments.length > 2 && selected.has(segments[2]!))
      })))
      if (!isDeepStrictEqual(retained, await dataInventory(stage, transient))) throw new Error('Application data changed while preparing conversation deletion')
      const deleted = new Set([...(await readConversationDeletions(state.home))?.sessionIds ?? [], ...review.entries.map(row => row.id)])
      const candidate = await openApplicationData(stage)
      try {
        await removeConversationStorage(candidate, deleted)
        await rebuildApplicationDataTitles(candidate)
        const remaining = await candidate.sessionPersistence.list()
        if (remaining.some(row => deleted.has(row.header.id)) || remaining.length !== snapshots.length - review.entries.length) {
          throw new Error('The prepared history does not match the reviewed deletion')
        }
      } finally { await candidate.fiber.dispose() }
      await writeFileAtomic(join(stage, deletionRecordName), JSON.stringify(deletionRecordSchema.parse({ version: 1, transaction: id, sessionIds: [...deleted].sort(),
        pendingDisplayCaches: review.entries.flatMap(row => row.workspace ? [{ id: row.id, workspace: row.workspace }] : []),
      })) + '\n', { mode: 0o600 })
      await new DirectoryTransaction(target).activate(stage, {
        async beforeActivate() {
          await options.hooks?.beforeActivate()
          if (!isDeepStrictEqual(before, await dataInventory(state.home, transient))) throw new Error('Application data changed during conversation deletion')
        },
        async afterActivate() {
          await release()
          await source.fiber.dispose()
          await options.hooks?.afterActivate()
        },
      })
      // Committed history is already absent. A purge failure leaves its journal for the
      // next recovery, rather than reporting a rollback that did not happen.
      try { await recover(state) }
      catch (error) { throw new Error('Conversation history was deleted, but its temporary data could not be removed. Complete deletion recovery before continuing.', { cause: error }) }
      return review
    } finally {
      try { await release() } finally { await source.fiber.dispose() }
    }
  })
}
