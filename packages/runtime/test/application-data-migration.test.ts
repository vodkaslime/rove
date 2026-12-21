import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { Context } from '@deepseek-ai/cordis'
import JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import { generationLogPath } from '@deepseek-ai/dsh-session-persistence-jsonl/format'
import { Session, SessionId, SessionLogOffset, SessionSeq, SESSION_FORMAT_VERSION, type SessionEvent, type SessionHeader } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { importSessionHistory } from '../dist/application-data.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-import-history-'))
  const contexts: Context[] = []
  t.after(async () => {
    try { for (const ctx of contexts) await ctx.fiber.dispose() }
    finally { await rm(root, { recursive: true, force: true }) }
  })
  const open = async (name: string) => {
    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin(JsonlSessionPersistence, { root: join(root, name), compression: 'none' })
    return ctx.sessionPersistence
  }
  return { root, open, source: await open('source'), staging: await open('staging') }
}

function header(id: string, cwd: string): SessionHeader {
  return { version: SESSION_FORMAT_VERSION, id: SessionId(id), createdAt: 1000, cwd, isSeeded: false, delegationDepth: 0 }
}
function message(seq: number, text: string): SessionEvent {
  return { seq: SessionSeq(seq), time: seq + 1000, type: 'user/message', surfaceOp: 'append',
    data: createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }) }
}

test('original providers import distinct projects and preserve fork IDs, inherited cuts and canonical events', async t => {
  const f = await fixture(t)
  const a = header('project-a', join(f.root, 'a')), b = header('project-b', join(f.root, 'b'))
  const shared = message(0, 'Inherited project context')
  const child = { ...a, id: SessionId('child-of-a'), parentSession: a.id, isSeeded: true }
  const histories = [
    { header: a, cut: 0, events: [shared] },
    { header: b, cut: 0, events: [message(0, 'Independent project')] },
    { header: child, cut: 1, events: [shared, { seq: SessionSeq(1), time: 1001, type: 'session/end-seed', data: { inherited: true } } as SessionEvent, message(2, 'Child continuation')] },
  ]
  for (const history of histories) {
    const writer = await f.source.create(history.header, { inheritedEventCount: SessionLogOffset(history.cut) })
    await writer.append(history.events); await writer.close()
  }
  assert.deepEqual(await importSessionHistory(f.source, f.staging), { created: 3, extended: 0, unchanged: 0 })
  assert.deepEqual(await importSessionHistory(f.source, f.staging), { created: 0, extended: 0, unchanged: 3 })
  const cold = await f.open('staging')
  for (const history of histories) {
    const reader = await cold.open(history.header.id, 'read')
    try {
      const read = await reader.read()
      assert.deepEqual(reader.header, history.header)
      assert.equal(reader.inheritedEventCount, history.cut)
      assert.deepEqual(read.events, history.events)
      const session = Session.fromRestore(reader.id, read.events, reader.header, reader.inheritedEventCount, read.eventState)
      assert.equal(session.inheritedEventCount, history.cut)
      assert.deepEqual(session.snapshotEvents().slice(0, history.events.length), history.events)
      assert.equal(session.snapshotEvents().at(-1)?.type, 'session/end-seed')
    } finally { await reader.close() }
  }
})

test('import extends matching history, retains a newer destination and refuses divergent logs without replacing it', async t => {
  const f = await fixture(t)
  const meta = header('same-conversation', f.root)
  const events = [message(0, 'Shared beginning'), message(1, 'Source continuation'), message(2, 'Newer application continuation')]
  const original = await f.source.create(meta)
  await original.append(events.slice(0, 2)); await original.close()
  const old = await f.staging.create(meta)
  await old.append(events.slice(0, 1)); await old.close()
  assert.deepEqual(await importSessionHistory(f.source, f.staging), { created: 0, extended: 1, unchanged: 0 })
  const newer = await f.staging.open(meta.id, 'write')
  await newer.append(events.slice(2)); await newer.close()
  assert.deepEqual(await importSessionHistory(f.source, f.staging), { created: 0, extended: 0, unchanged: 1 })
  const path = generationLogPath(join(f.root, 'staging'), meta.cwd, meta.id, SESSION_FORMAT_VERSION, 'none')
  const before = await readFile(path)
  const divergent = await f.open('divergent')
  const branch = await divergent.create(meta)
  await branch.append([events[0]!, message(1, 'Conflicting continuation')]); await branch.close()
  await assert.rejects(importSessionHistory(divergent, f.staging), /history diverges at event 1/)
  assert.deepEqual(await readFile(path), before)
  const anotherHeader = await f.open('another-header')
  const changed = await anotherHeader.create({ ...meta, cwd: join(f.root, 'different-project') })
  await changed.append(events); await changed.close()
  await assert.rejects(importSessionHistory(anotherHeader, f.staging), /headers or fork ancestry differ/)
  assert.deepEqual(await readFile(path), before)
})

test('active source writers are refused and a failed destination releases original source ownership for retry', async t => {
  const f = await fixture(t)
  const meta = header('owned-conversation', f.root)
  const active = await f.source.create(meta)
  await active.append([message(0, 'Original writer')]); await active.flush()
  const observer = await f.open('source')
  await assert.rejects(importSessionHistory(observer, f.staging), /owned|ownership|writer/i)
  assert.deepEqual(await f.staging.list(), [])
  await active.close()
  const create = f.staging.create.bind(f.staging)
  f.staging.create = async (...args) => {
    const writer = await create(...args)
    writer.append = async () => { throw new Error('Injected disk write failure') }
    return writer
  }
  await assert.rejects(importSessionHistory(observer, f.staging), /Injected disk write failure/)
  f.staging.create = create
  const released = await f.source.open(meta.id, 'write')
  await released.close()
  assert.deepEqual(await importSessionHistory(observer, f.staging), { created: 1, extended: 0, unchanged: 0 })
})

test('released historical formats migrate through the original catalog while their old generation remains intact', async t => {
  const f = await fixture(t)
  const id = SessionId('historical-v2')
  const path = generationLogPath(join(f.root, 'source'), undefined, id, 2, 'none')
  const prior = [
    { type: 'session', version: 2, id, createdAt: 1000, isSeeded: false, delegationDepth: 0 },
    { seq: 0, time: 1001, type: 'turn/start', data: { turn: 1 } },
    { seq: 1, time: 1002, type: 'step/start', data: { turn: 1, step: 1 } },
    message(2, 'Historical source remains available'),
    { seq: 3, time: 1004, type: 'request/header', data: { header: { config: { provider: 'historical', model: 'historical-model' } }, reason: 'change' } },
    { seq: 4, time: 1005, type: 'step/end', data: { turn: 1, step: 1 } },
    { seq: 5, time: 1006, type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
  ].map(row => JSON.stringify(row)).join('\n') + '\n'
  await mkdir(dirname(path), { recursive: true }); await writeFile(path, prior)
  assert.deepEqual(await importSessionHistory(f.source, f.staging), { created: 1, extended: 0, unchanged: 0 })
  assert.equal(await readFile(path, 'utf8'), prior)
  const reader = await f.staging.open(id, 'read')
  try {
    assert.equal(reader.header.version, SESSION_FORMAT_VERSION)
    assert.equal(reader.inheritedEventCount, 0)
    assert.match(JSON.stringify((await reader.read()).events), /Historical source remains available/)
  } finally { await reader.close() }
})
