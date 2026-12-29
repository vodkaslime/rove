import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRoveRuntime } from '../../runtime/dist/index.js'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { MemoService } from '../src/service.js'
import { fieldsSchema } from '../src/schema.js'
import type { Memo } from '../src/types.js'

const fields = (text: string) => ({ text, date: null, at: null, remindAt: null, timeZone: 'Asia/Shanghai' })
async function fixture(t: test.TestContext, installed = false) {
  const directory = await mkdtemp(join(tmpdir(), 'rove-memos-')), rootDir = join(directory, 'workspace'), dataHome = join(directory, 'data')
  const runtime = await createRoveRuntime({ rootDir, dataHome, profile: null })
  await runtime.ctx.plugin((await import('@deepseek-ai/dsh-attachment-local')).default, { dshHome: dataHome })
  await runtime.ctx.plugin(installed ? await import('../src/index.js') : MemoService)
  const service = runtime.ctx.roveMemos
  t.after(async () => { try { await runtime.dispose() } finally { await rm(directory, { recursive: true, force: true }) } })
  const call = (name: string, args: unknown = {}) => runtime.ctx.tools.execute({ agent: runtime.ctx.agent.native(), name, arguments: args, callId: ToolCallId(randomUUID()), signal: new AbortController().signal })
  return { runtime, rootDir, dataHome, service, call }
}

test('the installed service contract is discoverable without opening personal data or tools', async t => {
  const f = await fixture(t, true)
  assert.ok(f.runtime.ctx.cordisInspect.list().some(provider => provider.platform === 'host' && provider.id === 'Memos'))
  const contract = await f.runtime.ctx.cordisInspect.query('host', 'Memos', 'contract', {}, f.runtime.ctx.agent.native(), new AbortController().signal) as { service: string; tools: string[] }
  assert.equal(contract.service, 'roveMemos')
  assert.ok(contract.tools.includes('memo_update'))
  assert.equal(f.runtime.ctx.tools.schemas().some(tool => tool.name === 'memo_list'), false)
  await assert.rejects(readFile(join(f.dataHome, 'storage', 'rove_memos.json')), { code: 'ENOENT' })
})

test('module leases add and remove real tools; all callers share one durable library', async t => {
  const f = await fixture(t)
  assert.equal(f.runtime.ctx.tools.schemas().some(tool => tool.name === 'memo_list'), false)
  const first = await f.service.open(f.rootDir), second = await f.service.open('/another-folder')
  const created = await f.call('memo_create', fields('记住这个想法 🚀'))
  assert.equal(created.isError, false)
  const memo = created.value as unknown as Memo
  assert.equal(f.service.snapshot(second.lease).items[0]!.text, memo.text)
  const list = await f.call('memo_list', { query: '想法' })
  assert.equal((list.value as { total: number }).total, 1)
  const read = await f.call('memo_read', { id: memo.id })
  assert.equal((read.value as unknown as Memo).text, memo.text)
  await f.service.close(first.lease)
  assert.equal((await f.call('memo_list')).isError, true, 'A conversation in a disabled workspace cannot use the remaining lease.')
  await f.service.close(second.lease)
  assert.equal(f.runtime.ctx.tools.schemas().some(tool => tool.name === 'memo_list'), false)
  const reopened = await f.service.open(f.rootDir)
  assert.equal(f.service.snapshot(reopened.lease).items[0]!.id, memo.id)
  const stored = JSON.parse(await readFile(join(f.dataHome, 'storage', 'rove_memos.json'), 'utf8'))
  assert.ok(JSON.stringify(stored).includes(memo.text))
  await f.runtime.dispose()
  const restart = await createRoveRuntime({ rootDir: f.rootDir, dataHome: f.dataHome, profile: null })
  try {
    await restart.ctx.plugin((await import('@deepseek-ai/dsh-attachment-local')).default, { dshHome: f.dataHome })
    await restart.ctx.plugin(MemoService)
    const info = await restart.ctx.roveMemos.open(f.rootDir)
    assert.equal(info.snapshot.items[0]!.text, memo.text)
  } finally { await restart.dispose() }
})

test('concurrent edits reject stale revisions, creation is retryable, and delete/restore keep data', async t => {
  const { service, rootDir } = await fixture(t), { lease } = await service.open(rootDir)
  const id = randomUUID(), input = { id, fields: fields('Original') }
  const first = await service.mutate(lease, 'create', input)
  assert.deepEqual(await service.mutate(lease, 'create', input), first)
  const results = await Promise.allSettled(['UI edit', 'Agent edit'].map(text => service.mutate(lease, 'update', { id, revision: 1, fields: fields(text) })))
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  const rejected = results.find(result => result.status === 'rejected') as PromiseRejectedResult
  assert.equal(rejected.reason.code, 'conflict')
  assert.equal(service.snapshot(lease).items[0]!.text, 'UI edit')
  const deleted = await service.mutate(lease, 'delete', { id, revision: 2 })
  assert.ok(deleted.deletedAt)
  await assert.rejects(service.mutate(lease, 'update', { id, revision: deleted.revision, fields: fields('Lost edit') }), /deleted/)
  const restored = await service.mutate(lease, 'restore', { id, revision: deleted.revision })
  assert.equal(restored.text, 'UI edit'); assert.equal(restored.deletedAt, null); assert.equal(restored.remindAt, null)
  await assert.rejects(service.mutate(lease, 'delete', { id, revision: 1 }), /changed elsewhere/)
  const signal = AbortSignal.abort(new Error('Cancelled'))
  await assert.rejects(service.mutate(lease, 'delete', { id, revision: restored.revision }, signal), /Cancelled/)
  assert.equal(service.snapshot(lease).items[0]!.deletedAt, null)
})

test('date-only values retain their date; appointment instants must match the named zone', () => {
  assert.equal(fieldsSchema.parse({ ...fields('Leap day'), date: '2028-02-29' }).date, '2028-02-29')
  assert.throws(() => fieldsSchema.parse({ ...fields('Bad date'), date: '2026-02-29' }))
  assert.throws(() => fieldsSchema.parse({ ...fields('Zone'), timeZone: 'Invalid/Zone' }))
  assert.throws(() => fieldsSchema.parse({ ...fields('Time'), date: '2026-12-19', at: '2026-12-18T10:00:00Z' }))
  assert.equal(fieldsSchema.parse({ ...fields('Time'), date: '2026-12-19', at: '2026-12-18T18:00:00Z' }).at, '2026-12-18T18:00:00.000Z')
  assert.throws(() => fieldsSchema.parse({ ...fields('Reminder'), remindAt: '2026-12-18T18:00:00Z' }))
})

test('long polling wakes on changes and disposal; due delivery is claimed once and missed reminders persist', async t => {
  const { service, rootDir, runtime } = await fixture(t), info = await service.open(rootDir)
  const events: any[] = [], unsubscribe = runtime.ctx.proactive.subscribe(event => { events.push(event) })
  t.after(unsubscribe)
  const watching = service.watch(info.lease, info.snapshot.generation, info.snapshot.revision)
  const now = new Date(), at = new Date(now.getTime() - 1000).toISOString()
  const memo = await service.mutate(info.lease, 'create', { id: randomUUID(), fields: { ...fields('Remember'), date: at.slice(0, 10), at, timeZone: 'UTC', remindAt: at } })
  assert.equal((await watching).items[0]!.id, memo.id)
  const claimed = await Promise.all([service.reminders(info.lease), service.reminders(info.lease)])
  assert.deepEqual(claimed.map(items => items.length), [1, 0])
  assert.equal(events.filter(event => event.type === 'memo.reminder-due').length, 1)
  assert.equal(events.find(event => event.type === 'memo.reminder-due')?.context?.memoId, memo.id)
  assert.equal(events.find(event => event.type === 'memo.reminder-due')?.context?.text, undefined)
  const snapshot = service.snapshot(info.lease)
  const stopping = service.watch(info.lease, snapshot.generation, snapshot.revision)
  const stopped = assert.rejects(stopping, /stopped/)
  await service.close(info.lease); await stopped
  const restart = await service.open(rootDir)
  assert.equal(restart.snapshot.items[0]!.remindAt, at)
  await service.mutate(restart.lease, 'dismiss', { id: memo.id, revision: memo.revision })
  assert.equal(service.snapshot(restart.lease).items[0]!.remindAt, null)
})

test('the shipped dynamic Host source owns its lease, tools and private RPC through the original runner', async t => {
  const f = await fixture(t)
  const host = await readFile(new URL('../module/index.js', import.meta.url), 'utf8')
  const defined = await f.call('cordis_define', { plugin: { kind: 'new', idPrefix: 'memo' }, name: 'memos', purpose: 'Personal memos', code: { host } })
  assert.ok(!defined.isError)
  const ref = defined.value as { pluginId: string; packageId: string }
  const started = await f.call('cordis_run', { ...ref, mode: 'run' })
  assert.ok(!started.isError, JSON.stringify(started))
  const created = await f.call('memo_create', fields('From the running module'))
  assert.ok(!created.isError, JSON.stringify({ created, started }))
  await f.call('cordis_stop', { pluginId: ref.pluginId })
  assert.equal((await f.call('memo_list')).isError, true)
})

test('card attributes and partial Agent edits preserve omitted writing, media and source', async t => {
  const f = await fixture(t), { lease } = await f.service.open(f.rootDir)
  const file = await f.runtime.ctx.attachments.saveFile({ data: Buffer.from('memo attachment bytes'), name: 'context.txt' })
  const source = { kind: 'terminal' as const, root: f.rootDir, title: 'Shell', capturedAt: new Date().toISOString(), excerpt: 'original output', terminalId: 'observed-id' }
  const original = await f.service.mutate(lease, 'create', { id: randomUUID(), fields: { ...fields('Original writing'), title: 'A note', pinned: true, color: 'sage', labels: ['idea'], attachments: [{ file, mediaType: 'text/plain' }], source } })
  const result = await f.call('memo_update', { id: original.id, revision: original.revision, labels: ['idea', 'later'] })
  assert.equal(result.isError, false, JSON.stringify(result))
  const saved = result.value as unknown as Memo
  assert.equal(saved.text, original.text); assert.equal(saved.title, original.title); assert.equal(saved.pinned, true); assert.equal(saved.color, 'sage')
  assert.deepEqual(saved.attachments, original.attachments); assert.deepEqual(saved.source, original.source)
  assert.equal((await f.call('memo_list', { label: 'later', pinned: true })).isError, false)
  const archived = await f.service.mutate(lease, 'archive', { id: saved.id, revision: saved.revision })
  assert.ok(archived.archivedAt)
  assert.equal(((await f.call('memo_list')).value as { total: number }).total, 0)
  assert.equal(((await f.call('memo_list', { archived: true })).value as { total: number }).total, 1)
  assert.equal((await f.service.mutate(lease, 'unarchive', { id: archived.id, revision: archived.revision })).archivedAt, null)
  await assert.rejects(f.service.mutate(lease, 'create', { id: randomUUID(), fields: { ...fields('Bad attachment'), attachments: [{ file: { ...file, bytes: file.bytes + 1 }, mediaType: 'text/plain' }] } }))
})

test('calendar recurrence retains local time, month ends and leap years, and rejects DST gaps', async () => {
  const { nextReminder, localInstant } = await import('../src/calendar.js')
  const next = (repeat: Memo['repeat'], anchor: string, after: string, timeZone = 'UTC') => nextReminder({ repeat, repeatAnchor: anchor, remindAt: anchor, timeZone }, Date.parse(after))
  assert.equal(next('monthly', '2027-01-31T09:00:00Z', '2027-02-01T09:00:00Z'), '2027-02-28T09:00:00Z')
  assert.equal(next('monthly', '2027-01-31T09:00:00Z', '2027-02-28T09:00:00Z'), '2027-03-31T09:00:00Z')
  assert.equal(next('yearly', '2024-02-29T09:00:00Z', '2027-03-01T09:00:00Z'), '2028-02-29T09:00:00Z')
  assert.equal(next('daily', '2027-03-13T14:00:00Z', '2027-03-13T14:00:00Z', 'America/New_York'), '2027-03-14T13:00:00Z')
  assert.equal(next('weekly', '2027-03-07T14:00:00Z', '2027-03-07T14:00:00Z', 'America/New_York'), '2027-03-14T13:00:00Z')
  assert.throws(() => localInstant('2027-03-14', '02:30', 'America/New_York'))
  assert.throws(() => localInstant('2027-11-07', '01:30', 'America/New_York'))
})

test('snooze keeps recurrence anchored, archive pauses delivery, dismiss advances one occurrence', async t => {
  const f = await fixture(t), { lease } = await f.service.open(f.rootDir)
  const anchor = new Date(Date.now() - 86400000).toISOString()
  let memo = await f.service.mutate(lease, 'create', { id: randomUUID(), fields: { ...fields('Every day'), timeZone: 'UTC', date: anchor.slice(0, 10), remindAt: anchor, repeat: 'daily' } })
  memo = await f.service.mutate(lease, 'archive', { id: memo.id, revision: memo.revision })
  assert.deepEqual(await f.service.reminders(lease), [])
  memo = await f.service.mutate(lease, 'unarchive', { id: memo.id, revision: memo.revision })
  assert.equal((await f.service.reminders(lease)).length, 1)
  const until = new Date(Date.now() + 3600000).toISOString()
  memo = await f.service.mutate(lease, 'snooze', { id: memo.id, revision: memo.revision, until })
  assert.equal(memo.remindAt, until); assert.equal(memo.repeatAnchor, anchor)
  memo = await f.service.mutate(lease, 'dismiss', { id: memo.id, revision: memo.revision })
  assert.ok(Date.parse(memo.remindAt!) > Date.now()); assert.equal(memo.repeat, 'daily')
  await assert.rejects(f.service.mutate(lease, 'snooze', { id: memo.id, revision: memo.revision, until: anchor }), /future/)
})

test('portable backups preserve exact assets, safely copy conflicts and stay idempotent with reminders', async t => {
  const { unzipSync, strFromU8, zipSync, strToU8 } = await import('fflate')
  const f = await fixture(t), { lease } = await f.service.open(f.rootDir)
  const file = await f.runtime.ctx.attachments.saveFile({ data: Buffer.from('exact bytes\n图像 reference'), name: 'personal.txt' })
  const at = '2027-01-15T09:00:00.000Z'
  const memo = await f.service.mutate(lease, 'create', { id: randomUUID(), fields: { ...fields('Backup me'), title: 'Portable', timeZone: 'UTC', date: '2027-01-15', remindAt: at, repeat: 'monthly', color: 'rose', attachments: [{ file, mediaType: 'text/plain' }] } })
  const backup = await f.service.export(lease, [memo.id]), ref = { file: backup, mediaType: 'application/zip' }
  const bytes = await f.service.readAttachment(lease, ref), bundle = unzipSync(bytes)
  assert.ok(bundle[`notes/${memo.id}.md`]); assert.match(strFromU8(bundle['memos.json']!), /Portable/)
  assert.deepEqual(bundle[`assets/${file.attachmentId.slice(7)}/personal.txt`], new Uint8Array(Buffer.from('exact bytes\n图像 reference')))
  assert.deepEqual(await f.service.import(lease, ref), { imported: 0, skipped: 1, copies: 0 })
  await f.service.mutate(lease, 'patch', { id: memo.id, revision: memo.revision, patch: { text: 'Newer original' } })
  assert.deepEqual(await f.service.import(lease, ref), { imported: 1, skipped: 0, copies: 1 })
  assert.deepEqual(await f.service.import(lease, ref), { imported: 0, skipped: 1, copies: 0 })
  const items = f.service.snapshot(lease).items
  assert.equal(items.find(item => item.id === memo.id)!.text, 'Newer original')
  const copy = items.find(item => item.id !== memo.id)!
  assert.equal(copy.remindAt, null); assert.equal(copy.repeat, null); assert.equal(copy.createdAt, memo.createdAt)
  assert.deepEqual(copy.attachments, memo.attachments)
  await assert.rejects(f.service.export(lease, [randomUUID()]), /no longer available/)
  const broken = { ...bundle, [`assets/${file.attachmentId.slice(7)}/personal.txt`]: strToU8('damaged') }
  const bad = await f.runtime.ctx.attachments.saveFile({ data: zipSync(broken), name: 'broken.zip' })
  await assert.rejects(f.service.import(lease, { file: bad, mediaType: 'application/zip' }), /missing or damaged/)
  assert.equal(f.service.snapshot(lease).items.length, 2)
})

test('legacy persisted records acquire card defaults without replacing their identity or writing', async t => {
  const { writeFile } = await import('node:fs/promises')
  const f = await fixture(t), { lease } = await f.service.open(f.rootDir)
  const memo = await f.service.mutate(lease, 'create', { id: randomUUID(), fields: fields('Legacy writing') })
  await f.runtime.dispose()
  const path = join(f.dataHome, 'storage', 'rove_memos.json'), stored = JSON.parse(await readFile(path, 'utf8'))
  const strip = (value: any) => { if (!value || typeof value !== 'object') return; if (value.id === memo.id && value.text === memo.text) for (const key of ['format','title','color','pinned','labels','attachments','source','repeat','repeatAnchor','archivedAt']) delete value[key]; else for (const child of Object.values(value)) strip(child) }
  strip(stored); await writeFile(path, JSON.stringify(stored))
  const runtime = await createRoveRuntime({ rootDir: f.rootDir, dataHome: f.dataHome, profile: null })
  try {
    await runtime.ctx.plugin((await import('@deepseek-ai/dsh-attachment-local')).default, { dshHome: f.dataHome }); await runtime.ctx.plugin(MemoService)
    const info = await runtime.ctx.roveMemos.open(f.rootDir), legacy = info.snapshot.items[0]!
    assert.equal(legacy.id, memo.id); assert.equal(legacy.text, memo.text); assert.equal(legacy.format, 'plain'); assert.equal(legacy.color, 'default'); assert.deepEqual(legacy.labels, []); assert.deepEqual(legacy.attachments, [])
    const edited = await runtime.ctx.roveMemos.mutate(info.lease, 'patch', { id: memo.id, revision: memo.revision, patch: { pinned: true } })
    assert.equal(edited.text, memo.text); assert.equal(edited.pinned, true)
  } finally { await runtime.dispose() }
})

test('restoring a new library preserves distinct notes with identical content and never overwrites an edited import copy', async t => {
  const f = await fixture(t), { lease } = await f.service.open(f.rootDir)
  const first = await f.service.mutate(lease, 'create', { id: randomUUID(), fields: fields('Same words, separate notes') })
  const second = await f.service.mutate(lease, 'create', { id: randomUUID(), fields: fields('Same words, separate notes') })
  const backup = await f.service.export(lease), data = await f.service.readAttachment(lease, { file: backup, mediaType: 'application/zip' })
  const other = await fixture(t), opened = await other.service.open(other.rootDir)
  const file = await other.service.storeAttachment(opened.lease, data, 'backup.zip'), input = { file, mediaType: 'application/zip' }
  assert.deepEqual(await other.service.import(opened.lease, input), { imported: 2, skipped: 0, copies: 0 })
  assert.deepEqual(new Set(other.service.snapshot(opened.lease).items.map(item => item.id)), new Set([first.id, second.id]))
  const updated = await other.service.mutate(opened.lease, 'patch', { id: first.id, revision: 1, patch: { text: 'Newer writing' } })
  assert.deepEqual(await other.service.import(opened.lease, input), { imported: 1, skipped: 1, copies: 1 })
  const copy = other.service.snapshot(opened.lease).items.find(item => item.id !== first.id && item.id !== second.id)!
  await other.service.mutate(opened.lease, 'patch', { id: copy.id, revision: copy.revision, patch: { text: 'A revised copy' } })
  assert.deepEqual(await other.service.import(opened.lease, input), { imported: 1, skipped: 1, copies: 1 })
  assert.deepEqual(await other.service.import(opened.lease, input), { imported: 0, skipped: 2, copies: 0 })
  assert.equal(other.service.snapshot(opened.lease).items.find(item=>item.id===first.id)!.text, updated.text)
  assert.equal(other.service.snapshot(opened.lease).items.find(item=>item.id===copy.id)!.text, 'A revised copy')
})
