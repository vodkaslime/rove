import { isAbsolute, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { canonicalizeWatchPath } from '@deepseek-ai/dsh-home-paths'
import { reviewConversationDeletion } from '@rove/runtime/application-data'
import type { RoveRuntime } from '@rove/runtime'
import { readApplicationActivity } from './application-state.js'

/** Review the actual original providers; the offline transaction cannot interpret arbitrary storage implementations. */
export async function reviewDesktopConversationDeletion(ctx: RoveRuntime['ctx'], home: string, id: string) {
  if (!isAbsolute(home)) throw new Error('Conversation deletion requires the active application data directory')
  const services = ['sessionPersistence', 'storage.backend.json', 'storageDomain', 'sessionQuery'] as const
  const packages = ['dsh-session-persistence-jsonl', 'dsh-storage-json', 'dsh-storage-domain', 'dsh-session-query-sqlite']
  const owners = services.map((name, index) => {
    const implementation = ctx.reflect._getImpl(name)
    const entry = implementation?.fiber.entry
    if (!entry || entry.options.name !== `@deepseek-ai/${packages[index]}`) {
      throw new Error(`Conversation deletion requires the original ${packages[index]} provider. The current ${name} provider is not supported.`)
    }
    return { name, implementation, config: structuredClone(entry.fiber!.config) as Record<string, unknown> }
  })
  const sessions = ctx.get('sessions')
  const sessionOwner = ctx.reflect._getImpl('sessions')
  if (!sessions) throw new Error('Restore the Session provider before deleting conversations')
  const assertCurrent = () => {
    for (const owner of owners) {
      const current = ctx.reflect._getImpl(owner.name)
      if (current !== owner.implementation || !isDeepStrictEqual(current?.fiber.entry?.fiber?.config, owner.config)) {
        throw new Error('Conversation data providers changed. Review the deletion again.')
      }
    }
    if (ctx.reflect._getImpl('sessions') !== sessionOwner) throw new Error('The Session provider changed. Review the deletion again.')
    if (readApplicationActivity(ctx).agentBusy) throw new Error('Finish or cancel all agent tasks before deleting a conversation.')
  }
  assertCurrent()
  const dataHome = await canonicalizeWatchPath(home)
  const expected = [join(dataHome, 'history'), join(dataHome, 'storage'), undefined, join(dataHome, 'search.sqlite')]
  for (const [index, owner] of owners.entries()) {
    if (expected[index] === undefined) continue
    const path = owner.config[index === 3 ? 'path' : 'root']
    if (typeof path !== 'string' || !isAbsolute(path) || await canonicalizeWatchPath(path) !== expected[index]) {
      throw new Error(`Conversation deletion does not support the configured ${owner.name} directory. No data was removed.`)
    }
  }
  const persistence = owners[0]!.config, domain = owners[2]!.config
  if (persistence.compression !== 'zstd' || domain.backend !== 'json' || !isDeepStrictEqual(domain.routes, {})) {
    throw new Error('Conversation deletion requires the original JSONL compression and JSON storage routes. No data was removed.')
  }
  assertCurrent()
  // Drain canonical Session events through their original durability entry point before
  // persistence readers compute the exact review. Do not resume cold conversations.
  for (const session of sessions.list()) {
    await sessions.flush(session)
    assertCurrent()
  }
  await ctx.sessionPersistence.flush()
  assertCurrent()
  const title = (await ctx.session.list()).find(row => row.id === id)?.title ?? 'Untitled conversation'
  assertCurrent()
  const review = await reviewConversationDeletion(ctx.sessionPersistence, id)
  assertCurrent()
  return { dataHome, title, review }
}
