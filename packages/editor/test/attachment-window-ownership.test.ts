import test from 'node:test'
import assert from 'node:assert/strict'
import { AttachmentWindowOwnership, type WindowLocks } from '../src/client/attachment-window-ownership.js'

function storage(initial?: string) {
  let value = initial
  return { getItem: () => value ?? null, setItem: (_key: string, next: string) => { value = next } }
}
function locks() {
  const held = new Set<string>()
  const manager: WindowLocks = { async request(name, options, work) {
    assert.deepEqual(options, { mode: 'exclusive', ifAvailable: true })
    if (held.has(name)) return work(null)
    held.add(name)
    try { await work({ name }) } finally { held.delete(name) }
  } }
  return { held, manager }
}

test('browser ownership retains live windows and gives cloned session identities independent owners', async t => {
  const browser = locks(), profile = crypto.randomUUID(), storageOne = storage()
  const first = new AttachmentWindowOwnership(profile, browser.manager, () => storageOne)
  await first.ready
  const secondStorage = storage(first.pageId), second = new AttachmentWindowOwnership(profile, browser.manager, () => secondStorage)
  t.after(async () => { await first.dispose(); await second.dispose() })
  await second.ready
  assert.equal(first.proven, true); assert.equal(second.proven, true); assert.notEqual(first.pageId, second.pageId)
  const gone = crypto.randomUUID(); let observed: string[] = []
  await second.withAbsent([{ pageId: first.pageId }, { pageId: gone }], new AbortController().signal, async absent => { observed = absent.map(row => row.pageId) })
  assert.deepEqual(observed, [gone]); assert.equal(browser.held.size, 2)
})

test('absence locks remain held throughout the durable handoff and release after failure or cancellation', async t => {
  const browser = locks(), profile = crypto.randomUUID(), first = new AttachmentWindowOwnership(profile, browser.manager, () => storage())
  const second = new AttachmentWindowOwnership(profile, browser.manager, () => storage())
  t.after(async () => { await first.dispose(); await second.dispose() })
  await Promise.all([first.ready, second.ready])
  const candidate = { pageId: crypto.randomUUID() }, signal = new AbortController()
  let enter!: () => void, finish!: () => void
  const entered = new Promise<void>(resolve => { enter = resolve }), pending = new Promise<void>(resolve => { finish = resolve })
  const work = first.withAbsent([candidate], signal.signal, async () => { enter(); await pending; signal.signal.throwIfAborted() })
  await entered
  let called = false
  await second.withAbsent([candidate], new AbortController().signal, async () => { called = true })
  assert.equal(called, false)
  const rejected = assert.rejects(work, /Cancelled/); signal.abort(new Error('Cancelled')); finish(); await rejected
  await second.withAbsent([candidate], new AbortController().signal, async () => { called = true })
  assert.equal(called, true); assert.equal(browser.held.size, 2)
  await assert.rejects(first.withAbsent([candidate], new AbortController().signal, async () => { throw new Error('Storage failed') }), /Storage failed/)
  assert.equal(browser.held.size, 2)
})

test('unsupported locks, missing recovery identity and denied browser access never claim absence', async () => {
  const denied: WindowLocks = { request: async () => { throw new Error('Denied') } }
  const retainedId = crypto.randomUUID(), retained = storage(retainedId)
  for (const owner of [new AttachmentWindowOwnership(crypto.randomUUID(), null, () => storage()),
    new AttachmentWindowOwnership(undefined, locks().manager, () => storage()), new AttachmentWindowOwnership(crypto.randomUUID(), denied, () => retained)]) {
    await owner.ready; assert.equal(owner.proven, false)
    await owner.withAbsent([{ pageId: crypto.randomUUID() }], new AbortController().signal, async () => assert.fail('No absence proof'))
    await owner.dispose()
  }
  assert.equal(retained.getItem(), retainedId, 'denied locks must not change an existing window identity')
})

test('original owner disposal makes its identity available and late admission cannot leave a lock behind', async () => {
  const browser = locks(), profile = crypto.randomUUID(), state = storage(), old = new AttachmentWindowOwnership(profile, browser.manager, () => state)
  await old.ready; const id = old.pageId
  await old.dispose(); assert.equal(browser.held.size, 0)
  const reopened = new AttachmentWindowOwnership(profile, browser.manager, () => state)
  await reopened.ready; assert.equal(reopened.pageId, id); await reopened.dispose()
  let start!: () => Promise<void>
  const deferred: WindowLocks = { request: (_name, _options, work) => new Promise<void>((resolve, reject) => { start = () => work({}).then(resolve, reject) }) }
  const late = new AttachmentWindowOwnership(profile, deferred, () => storage()), stopped = late.dispose()
  await start(); await stopped; assert.equal(late.proven, false)
})
