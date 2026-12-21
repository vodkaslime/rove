import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { createAppHost } from '../electron/app-host.js'

test('native streamed upload preserves bytes, refuses foreign receipts and malformed prompts, and cancels incomplete storage', { timeout: 20000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-upload-host-'))
  const previous = { ROVE_WORKSPACE: process.env.ROVE_WORKSPACE, ROVE_SETTINGS_PATH: process.env.ROVE_SETTINGS_PATH }
  Object.assign(process.env, { ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: join(root, 'settings.json') })
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  try {
    host = await createAppHost()
    const invoke = async (channel: string, ...args: unknown[]) => {
      const response = await host!.fetch(new Request('http://rove/invoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, args }) }))
      const value = await response.json() as { result?: unknown; error?: string }
      if (!response.ok) throw new Error(value.error)
      return value.result
    }
    await invoke('rove:model:configure', null)
    const first = (await invoke('rove:state') as { sessionId: string }).sessionId
    const url = `http://rove/api/session/uploadFileBinary?sessionId=${first}&name=exact.bin`
    assert.equal((await host.fetch(new Request(url))).status, 404)
    assert.equal((await host.fetch(new Request(url, { method: 'POST', body: 'wrong type' }))).status, 415)
    const bytes = Buffer.alloc(128 * 1024, 193)
    let offset = 0
    const data = new ReadableStream<Uint8Array>({ pull(controller) {
      if (offset === bytes.length) { controller.close(); return }
      controller.enqueue(bytes.subarray(offset, offset += 4096))
    } })
    const response = await host.fetch(new Request(url, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: data, duplex: 'half' } as RequestInit))
    const stored = await response.json() as { ok: boolean; value: { receiptId: string; file: { bytes: number; attachmentId: string } } }
    assert.equal(stored.ok, true)
    assert.equal(stored.value.file.bytes, bytes.length)
    assert.equal(stored.value.file.attachmentId, `sha256:${createHash('sha256').update(bytes).digest('hex')}`)
    await invoke('rove:model:configure', { provider: 'fixture', model: 'fixture', endpoint: 'http://127.0.0.1:1', imageInput: true })
    await invoke('rove:sessions:select')
    const second = (await invoke('rove:state') as { sessionId: string }).sessionId
    assert.notEqual(first, second)
    await assert.rejects(invoke('rove:agent:submit', '', second, 'queue', randomUUID(), [], [{ type: 'file', receiptId: stored.value.receiptId }]), /not staged|not finished|upload/i)
    await assert.rejects(invoke('rove:agent:submit', '', first, 'queue', randomUUID(), [], [{ type: 'image', mediaType: 'image/png', data: 7 }]), /string|invalid/i)
    await assert.rejects(invoke('rove:agent:submit', '', first, 'queue', randomUUID(), [], [{ type: 'image', mediaType: 'image/png', data: 'not base64' }]), /base64/i)
    await assert.rejects(invoke('rove:agent:submit', '', first, 'queue', randomUUID(), [], []), /non-whitespace|attachment/i)
    const events = (await invoke('rove:state') as { events: Array<{ type: string; data: { event?: { type: string } } }> }).events
    assert.equal(events.some(event => event.data.event?.type === 'user/message'), false)

    const abort = new AbortController()
    let body!: ReadableStreamDefaultController<Uint8Array>
    const pending = host.fetch(new Request(url, { method: 'POST', headers: { 'content-type': 'application/octet-stream' },
      body: new ReadableStream<Uint8Array>({ start(controller) { body = controller; controller.enqueue(new Uint8Array([1, 2, 3])) } }),
      signal: abort.signal, duplex: 'half',
    } as RequestInit))
    const deadline = Date.now() + 5000
    while (true) {
      const files = await readdir(join(root, '.rove'), { recursive: true })
      const staged = files.find(file => /(?:^|\/)attachments\/v1\/tmp\/[^/]+$/.test(file))
      if (staged && (await stat(join(root, '.rove', staged))).size === 3) break
      assert.ok(Date.now() < deadline, 'The partial upload must reach original temporary storage before cancellation')
      await delay(10)
    }
    abort.abort(new Error('Upload cancelled'))
    body.close()
    const cancelled = await (await pending).json() as { ok: boolean }
    assert.equal(cancelled.ok, false)
    const files = await readdir(join(root, '.rove'), { recursive: true })
    assert.equal(files.some(file => /(?:^|\/)attachments\/v1\/tmp\/[^/]+$/.test(file)), false)
  } finally {
    try { await host?.dispose() } finally {
      for (const [name, value] of Object.entries(previous)) { if (value === undefined) delete process.env[name]; else process.env[name] = value }
      await rm(root, { recursive: true, force: true })
    }
  }
})
