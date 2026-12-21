import test from 'node:test'
import assert from 'node:assert/strict'
import { DocumentSharingServer, type DocumentSharingMount } from '../src/host/document-sharing-server.js'
import { validateDocumentSharingSettings } from '../src/shared/document-collaboration.js'

const access = {} as Parameters<DocumentSharingMount>[0]
test('sharing is off by default, retains a running listener, replaces changed settings and disposes once', async () => {
  let mounted = 0, disposed = 0
  const server = new DocumentSharingServer(access, async (owner, settings) => { assert.equal(owner, access); mounted++; return { port: settings.port || 12345, dispose: async () => { disposed++ } } })
  assert.deepEqual(server.status(), { running: false, origins: [] })
  await server.configure({ enabled: false, host: '127.0.0.1', port: 0 }); assert.equal(mounted, 0)
  const status = await server.configure({ enabled: true, host: '127.0.0.1', port: 0 })
  assert.deepEqual(status.origins, ['http://127.0.0.1:12345'])
  await server.configure({ enabled: true, host: '127.0.0.1', port: 12345 }); assert.equal(mounted, 1)
  await server.configure({ enabled: true, host: '127.0.0.1', port: 12346 }); assert.equal(mounted, 2); assert.equal(disposed, 1)
  await server.configure({ enabled: false, host: '127.0.0.1', port: 12346 }); assert.equal(disposed, 2)
  await server.dispose(); await server.configure({ enabled: true, host: '127.0.0.1', port: 0 }); assert.equal(mounted, 2)
})

test('module stop during an unfinished original WebServer mount closes the late listener', async () => {
  let release!: () => void, started!: () => void, disposed = 0
  const admission = new Promise<void>(resolve => { started = resolve }), held = new Promise<void>(resolve => { release = resolve })
  const server = new DocumentSharingServer(access, async () => { started(); await held; return { port: 12345, dispose: async () => { disposed++ } } })
  const configuring = server.configure({ enabled: true, host: '127.0.0.1', port: 0 }); await admission
  const closing = server.dispose(); release(); await Promise.all([configuring, closing])
  assert.equal(disposed, 1); assert.deepEqual(server.status(), { running: false, origins: [] })
})

test('bind failure stays visible and retryable; invalid settings never mount', async () => {
  let fail = true, mounted = 0
  const server = new DocumentSharingServer(access, async () => { mounted++; if (fail) throw new Error('EADDRINUSE'); return { port: 12345, dispose: async () => {} } })
  const settings = { enabled: true, host: '127.0.0.1' as const, port: 12345 }
  assert.match((await server.configure(settings)).error!, /could not start/)
  fail = false; assert.equal((await server.configure(settings)).running, true)
  assert.throws(() => server.configure({ ...settings, port: -1 })); assert.equal(mounted, 2)
  assert.throws(() => validateDocumentSharingSettings({ ...settings, host: 'example.com' as '127.0.0.1' }))
  await server.dispose()
})
