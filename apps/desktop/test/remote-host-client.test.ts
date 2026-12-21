import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { once } from 'node:events'
import { RemoteHostClient, RemoteHostConnectionError } from '../electron/remote-host-client.js'
import { desktopApplicationVersion } from '../electron/remote-host-info.js'

async function server(handler: (request: IncomingMessage, response: ServerResponse) => void) {
  const http = createServer(handler)
  http.listen(0, '127.0.0.1'); await once(http, 'listening')
  const origin = `http://127.0.0.1:${(http.address() as { port: number }).port}`
  return { origin, async close() { http.closeAllConnections(); await new Promise<void>((resolve, reject) => http.close(error => error ? reject(error) : resolve())) } }
}

test('native connection failures never follow a sign-in redirect or include its token', { timeout: 10000 }, async () => {
  let destinationRequests = 0
  const destination = await server((_request, response) => { destinationRequests++; response.end() })
  const redirect = await server((_request, response) => response.writeHead(303, {
    location: destination.origin, 'set-cookie': 'dsh-auth-fixture=private-cookie; HttpOnly; Path=/',
  }).end())
  try {
    const token = 'private-login-token'
    await assert.rejects(RemoteHostClient.connect(`${redirect.origin}/?token=${token}`), error => {
      assert.ok(error instanceof RemoteHostConnectionError)
      assert.equal(error.kind, 'response')
      assert.ok(!String(error.stack).includes(token))
      return true
    })
    assert.equal(destinationRequests, 0)
    for (const input of ['http://example.com/?token=private', `${redirect.origin}/?token=one&token=two`, `${redirect.origin}/subpath?token=private`, `${redirect.origin}/?token=private#fragment`, 'not an address']) {
      await assert.rejects(RemoteHostClient.connect(input), { kind: 'address' })
    }
  } finally { await redirect.close(); await destination.close() }
})

test('cancelling native sign-in closes its request before an unresponsive Host replies', { timeout: 10000 }, async () => {
  let received!: () => void
  const requestReceived = new Promise<void>(resolve => { received = resolve })
  let closed!: () => void
  const requestClosed = new Promise<void>(resolve => { closed = resolve })
  const host = await server((_request, response) => { response.once('close', closed); received() })
  const abort = new AbortController()
  try {
    const failed = assert.rejects(RemoteHostClient.connect(`${host.origin}/?token=private`, { signal: abort.signal }), { name: 'AbortError' })
    await requestReceived
    abort.abort()
    await Promise.all([failed, requestClosed])
  } finally { abort.abort(); await host.close() }
})

test('native delivery preserves response streaming and request cancellation without retrying writes', { timeout: 10000 }, async () => {
  let writes = 0, redirected = 0
  let streamClosed!: () => void
  const closed = new Promise<void>(resolve => { streamClosed = resolve })
  const host = await server((request, response) => {
    const url = new URL(request.url!, 'http://rove')
    if (url.pathname === '/') {
      response.writeHead(303, { location: '/', 'set-cookie': 'dsh-auth-fixture=private-cookie; HttpOnly; Path=/' }).end()
      return
    }
    assert.equal(request.headers.cookie, 'dsh-auth-fixture=private-cookie')
    assert.equal(request.headers.origin, host.origin)
    assert.equal(request.headers.authorization, undefined)
    if (url.pathname === '/api/rove/invoke') {
      request.resume()
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ result: { instanceId: 'one-host', applicationVersion: desktopApplicationVersion,
        hostname: 'remote-machine', platform: 'linux', workspace: '/remote/project' } }))
    } else if (url.pathname === '/api/write') {
      request.resume(); writes++
      response.writeHead(503).end('The operation may already have started.')
    } else if (url.pathname === '/api/redirect') {
      response.writeHead(307, { location: '/api/redirected' }).end()
    } else if (url.pathname === '/api/redirected') {
      redirected++; response.end()
    } else if (url.pathname === '/api/stream') {
      response.once('close', streamClosed)
      response.writeHead(200, { 'content-type': 'application/octet-stream' })
      response.write(Buffer.from([0, 255, 42]))
    } else if (url.pathname === '/api/expired') response.writeHead(401).end()
    else response.writeHead(404).end()
  })
  let client: RemoteHostClient | undefined
  const abort = new AbortController()
  try {
    client = await RemoteHostClient.connect(`${host.origin}/?token=private`)
    const response = await client.fetch(new Request('http://rove/api/stream', { signal: abort.signal,
      headers: { origin: 'rove-plugin://app', cookie: 'local-cookie=private', authorization: 'local-secret' } }))
    const reader = response.body!.getReader()
    assert.deepEqual((await reader.read()).value, new Uint8Array([0, 255, 42]))
    const pending = assert.rejects(reader.read(), { name: 'AbortError' })
    abort.abort()
    await Promise.all([pending, closed])
    // Aborting one stream leaves the authenticated carrier available.
    const failed = await client.fetch(new Request('http://rove/api/write', { method: 'POST', body: 'one operation' }))
    assert.equal(failed.status, 503)
    assert.match(await failed.text(), /may already have started/)
    assert.equal(writes, 1)
    await assert.rejects(client.fetch(new Request('http://rove/api/redirect')), { kind: 'response' })
    assert.equal(redirected, 0)
    await assert.rejects(client.fetch(new Request('http://rove/api/expired')), { kind: 'authentication' })
    await assert.rejects(client.fetch(new Request(`${host.origin}/api/write`)), { kind: 'address' })
  } finally { abort.abort(); client?.disconnect(); await host.close() }
})

test('reconnect reuses only the private Cookie and checks the new Host description without signing in again', { timeout: 10000 }, async () => {
  let signIns = 0, descriptors = 0, expired = false
  let version = desktopApplicationVersion
  const host = await server((request, response) => {
    const url = new URL(request.url!, 'http://rove')
    if (url.pathname === '/') {
      signIns++
      response.writeHead(303, { location: '/', 'set-cookie': 'dsh-auth-fixture=private-cookie; HttpOnly; Path=/' }).end()
      return
    }
    assert.equal(url.search, '')
    assert.equal(request.headers.cookie, 'dsh-auth-fixture=private-cookie')
    request.resume()
    if (expired) { response.writeHead(401).end(); return }
    descriptors++
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ result: { instanceId: `host-${descriptors}`, applicationVersion: version,
      hostname: 'remote-machine', platform: 'linux', workspace: '/remote/project' } }))
  })
  let first: RemoteHostClient | undefined, second: RemoteHostClient | undefined
  try {
    first = await RemoteHostClient.connect(`${host.origin}/?token=private-token`)
    first.disconnect()
    second = await first.reconnect()
    assert.equal(signIns, 1)
    assert.notEqual(first.info.instanceId, second.info.instanceId)
    assert.ok(!JSON.stringify(second).includes('private'))
    await assert.rejects(first.fetch(new Request('http://rove/invoke')), { name: 'AbortError' })
    version = 'incompatible-version'
    await assert.rejects(second.reconnect(), { kind: 'version' })
    expired = true
    await assert.rejects(second.reconnect(), { kind: 'authentication' })
    assert.equal(signIns, 1)
  } finally { first?.disconnect(); second?.disconnect(); await host.close() }
})
