import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { MemoController } from '../src/client/controller.js'
import type { Memo, MemoFields, MemoInfo, MemoRequest, MemoSnapshot } from '../src/types.js'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment/types'

// The controller uses browser storage only to remove the retired recovery data.
Object.defineProperty(globalThis, 'localStorage', { value: { removeItem() {} }, configurable: true })
Object.defineProperty(globalThis, 'indexedDB', { value: { async databases() { return [] } }, configurable: true })

function fixture(t: test.TestContext) {
  const writes: { method: string; input: { id: string; fields: MemoFields } }[] = []
  const items: Memo[] = []
  const snapshot = (): MemoSnapshot => ({ generation: 'test', revision: items.length, now: new Date().toISOString(), items: structuredClone(items) })
  let uploads = 0, failUpload = false, failReply = false, wait: Promise<void> | undefined
  const request: MemoRequest = async (method, args) => {
    if (method === 'watch') return new Promise(() => {})
    if (method === 'reminders') return [] as never
    if (method === 'snapshot') return snapshot() as never
    await wait
    const input = args as { id: string; fields: MemoFields }
    writes.push({ method, input })
    const existing = items.find(item => item.id === input.id)
    const result = existing ?? { ...input.fields, id: input.id, revision: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), archivedAt: null, deletedAt: null, notifiedFor: null }
    if (!existing) items.push(result)
    if (failReply) { failReply = false; throw new Error('Reply lost after commit') }
    return structuredClone(result) as never
  }
  const info = { root: '/memo-test', timeZone: 'UTC', snapshot: snapshot() } as MemoInfo
  const controller = new MemoController(info, request, async () => {}, () => {}, async file => {
    uploads++
    if (failUpload) throw new Error('Upload failed')
    return { attachmentId: 'sha256:' + '0'.repeat(64), name: file.name, bytes: file.size } as FileAttachmentRef
  })
  t.after(() => controller.dispose())
  return { controller, writes, items, uploadCount: () => uploads,
    failUpload(value: boolean) { failUpload = value }, loseReply() { failReply = true }, pause(value: Promise<void>) { wait = value } }
}

test('typing, blur-equivalent flush, cancellation and disposal never commit a form', async t => {
  const f = fixture(t), c = f.controller
  c.openComposer(); c.patch({ text: 'Unsubmitted writing', title: 'Only in memory' })
  c.attach([new File(['unsubmitted'], 'private.txt')])
  await delay(650); await c.flush()
  assert.equal(f.writes.length, 0); assert.equal(f.uploadCount(), 0)
  c.cancel(); assert.equal(c.state.getSnapshot().form, undefined)
  c.openComposer(); assert.equal(c.state.getSnapshot().form?.fields.text, '')
  assert.equal(c.state.getSnapshot().uploads.length, 0)
  c.patch({ text: 'Also unsubmitted' }); await c.dispose()
  assert.equal(f.writes.length, 0); assert.equal(f.uploadCount(), 0)
})

test('explicit submission uploads once, freezes the form and ignores double submission', async t => {
  const f = fixture(t), c = f.controller
  let release!: () => void
  f.pause(new Promise(resolve => { release = resolve }))
  c.openComposer(); c.patch({ text: 'Created deliberately' }); c.attach([new File(['bytes'], 'file.txt')])
  const first = c.submit(), second = c.submit(), closing = c.flush()
  c.patch({ text: 'Must not change an in-flight request' }); c.cancel()
  assert.equal(c.state.getSnapshot().form?.fields.text, 'Created deliberately')
  release(); await Promise.all([first, second, closing])
  assert.equal(f.writes.length, 1); assert.equal(f.uploadCount(), 1)
  assert.equal(f.items[0]!.text, 'Created deliberately'); assert.equal(f.items[0]!.attachments.length, 1)
  assert.equal(c.state.getSnapshot().form, undefined)
})

test('failed uploads produce no memo; retry and an uncertain reply retain one creation identity', async t => {
  const f = fixture(t), c = f.controller
  c.openComposer(); c.patch({ text: 'Retry explicitly' }); c.attach([new File(['bytes'], 'file.txt')])
  const id = c.state.getSnapshot().form!.id
  f.failUpload(true); await c.submit()
  assert.equal(f.writes.length, 0); assert.equal(c.state.getSnapshot().form!.id, id)
  f.failUpload(false); f.loseReply(); await c.submit()
  assert.equal(f.items.length, 1); assert.equal(c.state.getSnapshot().form!.id, id)
  await c.flush(); assert.equal(f.writes.length, 1, 'Shutdown cannot retry a failed submission')
  await c.submit()
  assert.equal(f.items.length, 1); assert.equal(f.uploadCount(), 2, 'Uploaded bytes are reused during request retry')
  assert.deepEqual(f.writes.map(write => write.input.id), [id, id])
  assert.equal(c.state.getSnapshot().form, undefined)
})

test('canceling existing-note edits preserves the committed note', async t => {
  const f = fixture(t), c = f.controller
  c.openComposer(); c.patch({ text: 'Committed' }); await c.submit()
  c.edit(f.items[0]!); c.patch({ text: 'Unsubmitted replacement' }); await c.flush(); c.cancel()
  assert.equal(f.writes.length, 1); assert.equal(f.items[0]!.text, 'Committed')
})
