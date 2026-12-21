import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:http'
import { ModuleExportDownloads } from '../electron/module-export-downloads.js'
import { downloadModulePackage } from '../electron/download-module-package.js'

async function removed(path: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { await stat(path) } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error }
    await delay(10)
  }
  assert.fail(`Export staging remains: ${path}`)
}

test('Host export staging is removed after consumption, refusal, cancellation and shutdown', async () => {
  const downloads = new ModuleExportDownloads()
  const signal = new AbortController().signal
  let path = ''
  const pack = async (destination: string) => {
    path = dirname(destination)
    await writeFile(destination, Buffer.alloc(4 * 1024 * 1024, 37))
    return { digest: 'reviewed' }
  }
  try {
    let response = await downloads.response(pack, signal)
    assert.equal(response.headers.get('x-rove-module-digest'), 'reviewed')
    assert.equal((await response.arrayBuffer()).byteLength, 4 * 1024 * 1024)
    await removed(path)
    await assert.rejects(downloads.response(async destination => { path = dirname(destination); throw new Error('Changed source') }, signal), /Changed source/)
    await removed(path)
    response = await downloads.response(pack, signal)
    await response.body!.cancel()
    await removed(path)
    const controller = new AbortController()
    let resume!: () => void, started!: () => void
    const held = new Promise<void>(resolve => { resume = resolve })
    const ready = new Promise<void>(resolve => { started = resolve })
    const pending = assert.rejects(downloads.response(async destination => {
      path = dirname(destination); started(); await held
      await writeFile(destination, 'completed after cancellation')
      return { digest: 'reviewed' }
    }, controller.signal), { name: 'AbortError' })
    await ready; controller.abort(); resume(); await pending
    await removed(path)
    response = await downloads.response(pack, signal)
    await downloads.dispose()
    await assert.rejects(response.arrayBuffer(), { name: 'AbortError' })
    await removed(path)
  } finally { await downloads.dispose() }
})

test('a failed or cancelled HTTP download preserves the destination and removes partial files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-download-test-'))
  const destination = join(root, 'existing.tgz')
  const options = { name: 'rove-example', version: '1.0.0' }
  const address = { windowId: 'window', pageId: 'page', selection: { workspace: root, sessionId: 'session' } }
  let mode: 'short' | 'held' | 'complete' = 'short'
  let started: (() => void) | undefined
  let body = ''
  const server = createServer(async (request, response) => {
    body = ''; for await (const chunk of request) body += chunk
    response.writeHead(200, { 'content-type': 'application/gzip', 'content-length': '12', 'x-rove-module-digest': 'reviewed' })
    response.write('first-')
    if (mode === 'short') setImmediate(() => response.destroy())
    else if (mode === 'complete') response.end('second')
    else started?.()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  const host = { fetch: (request: Request) => fetch(new Request(`http://127.0.0.1:${port}/export`, request)) }
  const run = (signal = new AbortController().signal) => downloadModulePackage(host, address, 'counter', 'reviewed', options, destination, signal)
  const preserved = async () => {
    assert.equal(await readFile(destination, 'utf8'), 'original archive')
    assert.deepEqual(await readdir(root), ['existing.tgz'])
  }
  try {
    await writeFile(destination, 'original archive')
    await assert.rejects(run())
    await preserved()
    assert.ok(!body.includes(destination), 'Native destination never goes to the Host')
    mode = 'held'
    const ready = new Promise<void>(resolve => { started = resolve })
    const controller = new AbortController()
    const pending = assert.rejects(run(controller.signal), { name: 'AbortError' })
    await ready; controller.abort(); await pending; await preserved()
    mode = 'complete'
    const result = await run()
    assert.equal(result.path, destination)
    assert.equal(await readFile(destination, 'utf8'), 'first-second')
    assert.deepEqual(await readdir(root), ['existing.tgz'])
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
