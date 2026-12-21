import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { RemoteWindowCleanup } from '../electron/remote-window-cleanup.js'

test('pending closes survive lost acknowledgements and only target their original authenticated Host process', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-cleanup-records-')), path = join(root, 'pending.json')
  let fail = true
  const calls: unknown[] = []
  const client = { origin: 'http://127.0.0.1:3081', info: { instanceId: 'original', hostname: 'host', workspace: '/project', platform: 'linux', applicationVersion: 'test' },
    async fetch(request: Request) {
      calls.push(await request.json())
      if (fail) throw new Error('Acknowledgement lost')
      return Response.json({ result: null })
    },
  }
  try {
    let queue = new RemoteWindowCleanup(path)
    await queue.remember(client, 'closed-window')
    await assert.rejects(queue.flush(client, new AbortController().signal), /Acknowledgement lost/)
    queue = new RemoteWindowCleanup(path)
    assert.equal((await queue.list()).length, 1)
    fail = false
    for (const other of [{ ...client, origin: 'http://127.0.0.1:3082' }, { ...client, info: { ...client.info, instanceId: 'replacement' } }]) {
      await queue.flush(other, new AbortController().signal)
      assert.equal((await queue.list()).length, 1)
      assert.equal(calls.length, 1)
    }
    await queue.flush(client, new AbortController().signal)
    assert.deepEqual(calls, [{ channel: 'rove:close-window', args: ['closed-window'] }, { channel: 'rove:close-window', args: ['closed-window'] }])
    assert.deepEqual((await queue.list()), [])
    assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), { version: 1, windows: [] })
    await queue.remember(client, 'changed-forward')
    const forwarded = { ...client, origin: 'http://127.0.0.1:4081' }
    await queue.flush(forwarded, new AbortController().signal, client.origin)
    assert.deepEqual(await queue.list(), [])
    assert.deepEqual(calls.at(-1), { channel: 'rove:close-window', args: ['changed-forward'] })
    await queue.remember(client, 'old-process')
    const before = calls.length
    await queue.flush({ ...forwarded, info: { ...client.info, instanceId: 'new-process' } }, new AbortController().signal, client.origin)
    const [old] = await queue.list()
    assert.ok(old)
    await queue.forget(old)
    assert.deepEqual(await queue.list(), [])
    assert.equal(calls.length, before, 'Retiring an unavailable old process must not close a different Host window')
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('live window records survive process loss without closing active windows or duplicating changed forwarding addresses', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-live-window-records-')), path = join(root, 'pending.json')
  const active = new Set(['live-window'])
  const calls: unknown[] = []
  const client = { origin: 'http://127.0.0.1:3081', info: { instanceId: 'original', hostname: 'host', workspace: '/project', platform: 'linux', applicationVersion: 'test' },
    async fetch(request: Request) { calls.push(await request.json()); return Response.json({ result: null }) },
  }
  try {
    const queue = new RemoteWindowCleanup(path, row => active.has(row.windowId))
    await queue.remember(client, 'live-window')
    assert.deepEqual(await queue.list(), [])
    await queue.flush(client, new AbortController().signal)
    assert.deepEqual(calls, [])
    let saved = JSON.parse(await readFile(path, 'utf8'))
    assert.equal(saved.windows.length, 1)
    assert.equal(saved.windows[0].windowId, 'live-window')
    assert.deepEqual(Object.keys(saved.windows[0]).sort(), ['hostname', 'instanceId', 'origin', 'windowId', 'workspace'])

    const forwarded = { ...client, origin: 'http://127.0.0.1:4081' }
    await queue.flush(forwarded, new AbortController().signal, client.origin)
    await queue.remember(forwarded, 'live-window')
    saved = JSON.parse(await readFile(path, 'utf8'))
    assert.equal(saved.windows.length, 1)
    assert.equal(saved.windows[0].origin, forwarded.origin)
    await queue.remember(forwarded, 'closed-window')
    await queue.flush(forwarded, new AbortController().signal)
    assert.deepEqual(calls, [{ channel: 'rove:close-window', args: ['closed-window'] }])
    assert.equal(JSON.parse(await readFile(path, 'utf8')).windows.length, 1)

    // A fresh desktop has no live native owner for the persisted window.
    const restarted = new RemoteWindowCleanup(path)
    assert.equal((await restarted.list()).length, 1)
    await restarted.flush({ ...forwarded, info: { ...client.info, instanceId: 'other-process' } }, new AbortController().signal)
    assert.equal(calls.length, 1)
    await restarted.flush(forwarded, new AbortController().signal)
    assert.deepEqual(calls.at(-1), { channel: 'rove:close-window', args: ['live-window'] })
    assert.deepEqual(await restarted.list(), [])
    assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), { version: 1, windows: [] })
  } finally { await rm(root, { recursive: true, force: true }) }
})
