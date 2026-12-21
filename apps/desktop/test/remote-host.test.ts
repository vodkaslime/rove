import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, request as httpRequest } from 'node:http'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { createAppHost } from '../electron/app-host.js'
import type { NativeClientAddress } from '../electron/client-address.js'
import type { NativeTerminalConnection } from '../electron/terminal-connection.js'
import { remotePackageFixture } from '../../../tests/remote-package-fixture.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { desktopApplicationVersion } from '../electron/remote-host-info.js'

test('the remote Host uses original authentication, real plugin calls and retained terminal owners over HTTP', { timeout: 30000, skip: process.platform === 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-host-'))
  const plugin = await remotePackageFixture(root)
  const keys = ['ROVE_WORKSPACE', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_DEV', 'SHELL'] as const
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  for (const key of keys) delete process.env[key]
  Object.assign(process.env, { ROVE_WORKSPACE: root, ROVE_DATA_HOME: join(root, 'data'), ROVE_SETTINGS_PATH: join(root, 'data/settings.json'), ROVE_PLUGIN_CONFIG: plugin.config, SHELL: '/bin/bash' })
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  let client: RemoteHostClient | undefined
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  const calls = new AbortController()
  const until = async (condition: () => Promise<boolean>) => {
    const deadline = Date.now() + 5000
    while (!await condition()) { assert.ok(Date.now() < deadline, 'Expected remote operation to settle'); await delay(10) }
  }
  try {
    host = await createAppHost({ remote: { port: 0 } })
    assert.ok(host.remote)
    const { origin, loginUrl } = host.remote
    assert.equal(new URL(origin).hostname, '127.0.0.1')
    assert.notEqual(new URL(origin).port, '0')
    assert.equal((await fetch(`${origin}/api/rove/invoke`, { method: 'POST', body: '{}' })).status, 401)
    assert.equal((await fetch(`${origin}/?token=invalid`)).status, 401)
    const login = await fetch(loginUrl, { redirect: 'manual' })
    assert.equal(login.status, 303)
    const cookie = login.headers.get('set-cookie')!.split(';')[0]!
    const headers = { cookie, 'content-type': 'application/json' }
    assert.equal((await fetch(origin, { headers })).status, 200)
    const refusedHeaders: Record<string, string>[] = [{ origin: 'https://untrusted.example' }, { 'sec-fetch-site': 'cross-site' }]
    for (const extra of refusedHeaders) {
      const response = await fetch(`${origin}/api/rove/invoke`, { method: 'POST', headers: { ...headers, ...extra }, body: '{}' })
      assert.equal(response.status, 403)
    }
    // Node fetch normalizes Host from the URL. Use the actual HTTP carrier
    // to exercise an untrusted Host header without a browser marker.
    const rejectedHost = await new Promise<number | undefined>((resolve, reject) => {
      const request = httpRequest(`${origin}/api/rove/invoke`, { method: 'POST', headers: { ...headers, host: 'untrusted.example' } }, response => {
        response.resume(); response.once('end', () => resolve(response.statusCode))
      })
      request.once('error', reject)
      request.end('{}')
    })
    assert.equal(rejectedHost, 403)
    await assert.rejects(RemoteHostClient.connect(`${origin}/?token=invalid`), { kind: 'authentication' })
    await assert.rejects(RemoteHostClient.connect(loginUrl, { applicationVersion: '0.0.0-mismatched' }), { kind: 'version' })
    client = await RemoteHostClient.connect(loginUrl)
    assert.equal(client.info.applicationVersion, desktopApplicationVersion)
    assert.equal(client.info.workspace, root)
    assert.equal(client.info.platform, process.platform)
    assert.ok(client.info.hostname)
    const instanceId = client.info.instanceId
    assert.deepEqual(JSON.parse(JSON.stringify(client)), { origin })
    const invoke = async <T = unknown>(address: NativeClientAddress | undefined, channel: string, ...args: unknown[]): Promise<T> => {
      const response = await client!.fetch(new Request('http://rove/invoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client: address, channel, args }), signal: calls.signal }))
      const body = await response.json() as { result: T; error?: string }
      if (!response.ok) throw new Error(body.error)
      return body.result
    }
    await assert.rejects(invoke(undefined, 'rove:ssh:status', 1), /Unknown application method/)
    const rpc = async <T>(method: string, args: object = {}, signal = calls.signal): Promise<T> => {
      const response = await client!.fetch(new Request(`http://rove/api/remoteCounter/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, signal,
        body: JSON.stringify({ type: 'client-request', rpcId: 'counter', method: `remoteCounter/${method}`, payload: { args } }),
      }))
      assert.equal(response.status, 200)
      const body = await response.json() as { result: { ok: boolean; value: T } }
      assert.equal(body.result.ok, true)
      return body.result.value
    }
    assert.equal(await rpc('increment', { amount: 4 }), 4)
    const cancel = new AbortController()
    const cancelled = assert.rejects(rpc('wait', {}, cancel.signal), { name: 'AbortError' })
    await until(async () => (await rpc<{ waiting: number }>('stats')).waiting === 1)
    cancel.abort()
    await cancelled
    await until(async () => (await rpc<{ waiting: number }>('stats')).waiting === 0)

    await invoke(undefined, 'rove:model:configure', null)
    const page = { windowId: 'remote-window', pageId: 'first-page' }
    const next = { ...page, pageId: 'next-page' }
    const boot = await invoke<import('@rove/runtime').ClientBootInjections>(page, 'rove:client:boot')
    const pageAbort = new AbortController()
    const pageCall = assert.rejects(client.fetch(new Request('http://rove/invoke', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: pageAbort.signal,
      body: JSON.stringify({ client: page, channel: 'rove:remote:request', args: ['page-wait', '/api/remoteCounter/wait',
        { type: 'client-request', rpcId: 'page-wait', method: 'remoteCounter/wait', payload: { args: {} } }],
      }),
    })), { name: 'AbortError' })
    await until(async () => (await rpc<{ waiting: number }>('stats')).waiting === 1)
    pageAbort.abort()
    await pageCall
    await until(async () => (await rpc<{ waiting: number }>('stats')).waiting === 0)
    assert.deepEqual(await invoke(page, 'rove:remote:open', 'page-stream', 'remoteCounter/watch', { args: {} }), { ok: true, value: null })
    assert.deepEqual(await invoke(page, 'rove:remote:next', 'page-stream'), { ok: true, value: { value: 4, done: false } })
    const readAbort = new AbortController()
    const pendingRead = assert.rejects(client.fetch(new Request('http://rove/invoke', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: readAbort.signal,
      body: JSON.stringify({ client: page, channel: 'rove:remote:next', args: ['page-stream'] }),
    })), { name: 'AbortError' })
    await until(async () => await rpc('pendingReads') === 1)
    readAbort.abort()
    await pendingRead
    await until(async () => (await rpc<{ watching: number }>('stats')).watching === 0)
    await assert.rejects(invoke(page, 'rove:remote:next', 'page-stream'), /closed/)
    assert.equal(await rpc('read'), 4)
    const bundles = boot.filter(row => row.kind === 'script-src')
    assert.ok(bundles.length)
    for (const bundle of bundles) {
      const request = new Request(new URL(bundle.src, 'http://rove'))
      const [remote, local]: [Response, Response] = await Promise.all([client.fetch(request), host.fetch(request.clone())])
      assert.equal(remote.status, 200)
      assert.equal(remote.headers.get('content-type'), local.headers.get('content-type'))
      assert.equal(await remote.text(), await local.text())
    }
    const sessionId = await invoke<string>(page, 'rove:sessions:current')
    const bytes = Buffer.from(Array.from({ length: 196613 }, (_, index) => index % 251))
    let offset = 0
    const uploadUrl = new URL('http://rove/api/session/uploadFileBinary')
    uploadUrl.searchParams.set('sessionId', sessionId)
    uploadUrl.searchParams.set('name', 'remote evidence.bin')
    const upload = await client.fetch(new Request(uploadUrl, {
      method: 'POST', headers: { 'content-type': 'application/octet-stream' }, duplex: 'half',
      body: new ReadableStream<Uint8Array>({ pull(controller) {
        if (offset === bytes.length) { controller.close(); return }
        const end = Math.min(offset + 4093, bytes.length)
        controller.enqueue(bytes.subarray(offset, end)); offset = end
      } }),
    } as RequestInit))
    assert.equal(upload.status, 200)
    const uploaded = await upload.json() as { ok: boolean; value: import('@deepseek-ai/dsh-client-file-upload').FileUploadValue }
    assert.equal(uploaded.ok, true)
    const digest = createHash('sha256').update(bytes).digest('hex')
    assert.equal(uploaded.value.file.attachmentId, `sha256:${digest}`)
    assert.equal(uploaded.value.file.bytes, bytes.length)
    assert.equal(uploaded.value.file.name, 'remote evidence.bin')
    assert.deepEqual(await readFile(join(root, 'data/attachments/v1/files', digest.slice(0, 2), digest, uploaded.value.file.name)), bytes)
    await invoke(page, 'rove:module:create', { name: 'remote-note', description: 'Created through the original HTTP carrier', template: 'note' })
    const module = await invoke<{ source: string }>(page, 'rove:module:inspect', 'remote-note')
    assert.match(module.source, /Created through the original HTTP carrier/)
    await invoke(page, 'rove:terminal:create', 'remote-shell', 'Remote shell', { tabId: 'remote-shell', workspace: root, restore: false })
    await invoke(page, 'rove:terminal:connect', 'remote-shell', 'remote-shell', root)
    await invoke(page, 'rove:terminal:write', { id: 'remote-shell', value: 'ROVE_REMOTE=retained; printf "%s" "$$" > remote.pid\n' })
    await until(() => readFile(join(root, 'remote.pid'), 'utf8').then(Boolean, () => false))
    const pid = Number(await readFile(join(root, 'remote.pid'), 'utf8'))

    const openEvents = async () => {
      let response: Response | undefined
      const opening = client!.fetch(new Request('http://rove/events', { signal: calls.signal })).then(value => { response = value; return value })
      // HTTP sends response headers with the first event. Trigger the existing
      // diagnostics notification after subscription rather than adding a test event.
      await until(async () => { await invoke(undefined, 'rove:diagnostics:clear'); return response !== undefined })
      return opening
    }
    let events = await openEvents()
    assert.equal(events.status, 200)
    reader = events.body!.getReader()
    assert.match(new TextDecoder().decode((await reader.read()).value), /rove:diagnostics:changed/)
    const second = await openEvents()
    assert.equal(second.status, 200)
    const otherReader = second.body!.getReader()
    assert.match(new TextDecoder().decode((await otherReader.read()).value), /rove:diagnostics:changed/)
    await reader.cancel(); reader = undefined
    await invoke(undefined, 'rove:diagnostics:clear')
    assert.match(new TextDecoder().decode((await otherReader.read()).value), /rove:diagnostics:changed/)
    await otherReader.cancel()
    events = await openEvents()
    assert.equal(events.status, 200)
    reader = events.body!.getReader()
    await invoke(page, 'rove:release-page')
    await invoke(next, 'rove:client:boot')
    const connection = await invoke<NativeTerminalConnection>(next, 'rove:terminal:connect', 'remote-shell', 'remote-shell', root)
    assert.equal(connection.info.id, 'remote-shell')
    await invoke(next, 'rove:terminal:write', { id: 'remote-shell', value: 'printf "%s %s" "$ROVE_REMOTE" "$$" > reconnected.txt\n' })
    await until(() => readFile(join(root, 'reconnected.txt'), 'utf8').then(text => text === `retained ${pid}`, () => false))
    assert.equal(await rpc('read'), 4)
    // Losing the desktop carrier cancels transport-owned requests and event
    // delivery. It must leave remote plugin state, pages and live shells intact.
    const streamEnded = assert.rejects((async () => { while (!(await reader!.read()).done) {} })(), { name: 'AbortError' })
    const waiting = assert.rejects(rpc('wait'), { name: 'AbortError' })
    await until(async () => (await rpc<{ waiting: number }>('stats')).waiting === 1)
    client.disconnect()
    await Promise.all([streamEnded, waiting])
    reader = undefined
    await assert.rejects(client.fetch(new Request('http://rove/events')), { name: 'AbortError' })
    process.kill(pid, 0)
    client = await RemoteHostClient.connect(loginUrl)
    assert.equal(client.info.instanceId, instanceId)
    await until(async () => (await rpc<{ waiting: number }>('stats')).waiting === 0)
    assert.equal(await rpc('read'), 4)
    await invoke(next, 'rove:terminal:write', { id: 'remote-shell', value: 'printf "%s %s" "$ROVE_REMOTE" "$$" > detached.txt\n' })
    await until(() => readFile(join(root, 'detached.txt'), 'utf8').then(text => text === `retained ${pid}`, () => false))
    events = await openEvents()
    assert.equal(events.status, 200)
    await events.body?.cancel()
    await invoke(undefined, 'rove:close-window', page.windowId)
    await invoke(undefined, 'rove:close-window', page.windowId)
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    await assert.rejects(invoke({ ...next, pageId: 'late-page' }, 'rove:client:boot'), /native window is closed/)
    await assert.rejects(invoke(next, 'rove:terminal:create', 'late-shell'), /native window is closed/)
    assert.deepEqual(await invoke(undefined, 'rove:terminal:list', root), [])
    client.disconnect(); client = undefined
    await host.dispose(); host = undefined
    await assert.rejects(fetch(origin), /fetch failed/)

    const occupied = createServer()
    await new Promise<void>(done => occupied.listen(0, '127.0.0.1', done))
    try {
      const port = (occupied.address() as { port: number }).port
      await assert.rejects(createAppHost({ remote: { port } }), /EADDRINUSE/)
    } finally { await new Promise<void>((done, reject) => occupied.close(error => error ? reject(error) : done())) }
    // A failed listener must release the application's storage and runtime
    // owners. Ordinary local startup remains available without HTTP exposure.
    host = await createAppHost()
    assert.equal(host.remote, undefined)
    const description = await host.fetch(new Request('http://rove/invoke', { method: 'POST', body: JSON.stringify({ channel: 'rove:host:describe', args: [] }) }))
    assert.notEqual((await description.json() as { result: { instanceId: string } }).result.instanceId, instanceId)
    assert.equal((await host.fetch(new Request('http://rove/invoke', {
      method: 'POST', body: JSON.stringify({ channel: 'rove:activity', args: [] }),
    }))).status, 200)
  } finally {
    calls.abort()
    client?.disconnect()
    try { await reader?.cancel().catch(() => undefined); await host?.dispose() }
    finally {
      for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key] }
      await rm(root, { recursive: true, force: true })
    }
  }
})
