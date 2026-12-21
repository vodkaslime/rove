import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createAppHost } from '../electron/app-host.js'
import { remotePackageFixture } from '../../../tests/remote-package-fixture.js'

test('development carries original SSE frames and releases active responses on cancellation and shutdown', { timeout: 20000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-development-host-'))
  const previous = { ROVE_PLUGIN_DEV: process.env.ROVE_PLUGIN_DEV, ROVE_WORKSPACE: process.env.ROVE_WORKSPACE, ROVE_SETTINGS_PATH: process.env.ROVE_SETTINGS_PATH }
  Object.assign(process.env, { ROVE_PLUGIN_DEV: '1', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: join(root, 'settings.json') })
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  try {
    await assert.rejects(createAppHost({ profileDir: root }), /requires a source desktop launch/)
    host = await createAppHost()
    assert.equal((await host.fetch(new Request('http://rove/plugins/events', { method: 'POST' }))).status, 405)
    const abort = new AbortController()
    const response = await host.fetch(new Request('http://rove/plugins/events', { signal: abort.signal }))
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'text/event-stream')
    const reader = response.body!.getReader()
    let first = ''
    while (!first.includes('data: ') || !first.endsWith('\n\n')) first += new TextDecoder().decode((await reader.read()).value)
    assert.match(first, /: connected/)
    assert.match(first, /"type":"graph"/)
    const pending = reader.read()
    const cancelled = assert.rejects(pending, /abort/i)
    abort.abort()
    await cancelled

    const next = await host.fetch(new Request('http://rove/plugins/events'))
    const live = next.body!.getReader()
    await live.read()
    const interrupted = assert.rejects(live.read(), /terminated|abort|destroy/i)
    await host.dispose(); host = undefined
    await interrupted
  } finally {
    try { await host?.dispose() }
    finally {
      for (const [name, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
      }
      await rm(root, { recursive: true, force: true })
    }
  }
})

for (const hasTerminal of [true, false]) test(`a new page keeps its Remote stream after cleanup ${hasTerminal ? 'with a retained terminal' : 'without a terminal provider'}`, { timeout: 15000, skip: process.platform === 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-page-release-'))
  const fixture = await remotePackageFixture(root)
  const previous = { ROVE_PLUGIN_DEV: process.env.ROVE_PLUGIN_DEV, ROVE_PLUGIN_CONFIG: process.env.ROVE_PLUGIN_CONFIG, ROVE_WORKSPACE: process.env.ROVE_WORKSPACE, ROVE_SETTINGS_PATH: process.env.ROVE_SETTINGS_PATH }
  Object.assign(process.env, { ROVE_PLUGIN_DEV: '', ROVE_PLUGIN_CONFIG: fixture.config, ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: join(root, 'settings.json') })
  let withdraw: (() => Promise<void>) | undefined
  if (!hasTerminal) {
    const source = join(root, 'withdraw-terminal.mjs')
    await writeFile(source, `export const inject = ['loader']; let context;
      export function apply(ctx) { context = ctx; }
      export async function withdraw() {
        await context.loader.resolve('include:terminal').update({ disabled: true });
        await context.loader.await();
        if (context.get('terminal')) throw new Error('Terminal provider was not withdrawn');
      }\n`)
    await writeFile(fixture.config, await readFile(fixture.config, 'utf8') + `- name: ${JSON.stringify(source)}\n`)
    withdraw = (await import(pathToFileURL(source).href) as { withdraw(): Promise<void> }).withdraw
  }
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  try {
    host = await createAppHost()
    const invoke = async (channel: string, ...args: unknown[]) => {
      const response = await host!.fetch(new Request('http://rove/invoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, args }) }))
      const body = await response.json() as { result: unknown; error?: string }
      assert.equal(response.status, 200, body.error)
      return body.result
    }
    await invoke('rove:model:configure', null)
    if (hasTerminal) {
      await invoke('rove:terminal:create', 'departing-terminal')
      await invoke('rove:terminal:write', { id: 'departing-terminal', value: "trap '' HUP TERM; printf ready > page-ready\r" })
      const deadline = Date.now() + 5000
      while (await readFile(join(root, 'page-ready'), 'utf8').catch(() => '') !== 'ready') {
        assert.ok(Date.now() < deadline, 'terminal must install its signal traps')
        await new Promise(resolve => setTimeout(resolve, 10))
      }
    }
    await invoke('rove:remote:open', 'old-page-stream', 'remoteCounter/watch', { args: {} })
    assert.deepEqual(await invoke('rove:remote:next', 'old-page-stream'), { ok: true, value: { value: 0, done: false } })
    await withdraw?.()
    const release = invoke('rove:release-page')
    await invoke('rove:remote:open', 'new-page-stream', 'remoteCounter/watch', { args: {} })
    assert.deepEqual(await invoke('rove:remote:next', 'new-page-stream'), { ok: true, value: { value: 0, done: false } })
    await release
    await assert.rejects(invoke('rove:remote:next', 'old-page-stream'), /Remote stream is closed/)
    if (hasTerminal) {
      const terminals = await invoke('rove:terminal:list', root) as { id: string }[]
      assert.ok(terminals.some(terminal => terminal.id === 'departing-terminal'))
    }
    await invoke('rove:remote:request', 'increment-after-release', '/api/remoteCounter/increment', {
      type: 'client-request', rpcId: 'increment-after-release', method: 'remoteCounter/increment', payload: { args: { amount: 1 } },
    })
    assert.deepEqual(await invoke('rove:remote:next', 'new-page-stream'), { ok: true, value: { value: 1, done: false } })
    await invoke('rove:remote:close', 'new-page-stream')
  } finally {
    try { await host?.dispose() }
    finally {
      for (const [name, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
      }
      await rm(root, { recursive: true, force: true })
    }
  }
})
