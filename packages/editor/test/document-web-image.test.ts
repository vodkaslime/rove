import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { installProxyFromEnvironment } from '@deepseek-ai/dsh-http-proxy'
import { LocalAttachmentStore } from '../../../vendor/harness-attachment-local/src/index.ts'
import { webImageServer } from '../../../tests/fixtures/web-image-server.js'
import { downloadDocumentImage } from '../src/host/document-web-image.js'
import { DocumentWebScope } from '../src/host/document-web.js'

test('explicit web images use original proxy transport, complete byte validation and owned cancellation', { timeout: 30000 }, async t => {
  const server = await webImageServer(), ctx = new Context(), directory = await mkdtemp(join(tmpdir(), 'rove-web-image-'))
  const store = new LocalAttachmentStore(ctx, { dshHome: directory })
  let restore: (() => Promise<void>) | undefined
  t.after(async () => { await server.close(); await restore?.(); await ctx.fiber.dispose(); await rm(directory, { recursive: true, force: true }) })
  restore = await installProxyFromEnvironment({ get: name => name === 'HTTP_PROXY' ? { value: server.proxy } : undefined }, message => assert.fail(message))
  const get = (path: string) => downloadDocumentImage('http://images.example' + path, store, new AbortController().signal)
  await t.test('real PNG bytes survive the same-origin redirect, without cookies or authorization', async () => {
    const result = await get('/redirect')
    assert.deepEqual(Buffer.from(result.data, 'base64'), server.bytes)
    assert.equal(result.mediaType, 'image/png'); assert.equal(result.name, 'picture.png')
    for (const request of server.requests) { assert.equal(request.headers.cookie, undefined); assert.equal(request.headers.authorization, undefined) }
  })
  await t.test('file names use verified type and never preserve query credentials', async () => {
    const result = await get('/%E5%9B%BE%20%E7%89%87.txt?token=private')
    assert.equal(result.name, '图 片.png'); assert.equal(JSON.stringify(result).includes('private'), false)
  })
  for (const [path, error] of [['/cross', /redirect/], ['/loop', /redirect/], ['/html', /direct PNG/], ['/large', /8 MiB/], ['/stream-large', /8 MiB/], ['/partial', /complete image/], ['/corrupt', /damaged/]] as const) {
    await t.test(path + ' refuses without publishing bytes', async () => { await assert.rejects(get(path), error) })
  }
  await t.test('private and credentialed destinations are refused before transport', async () => {
    const count = server.requests.length
    for (const value of ['http://127.0.0.1/picture.png', 'http://[::1]/picture.png', 'http://user:secret@images.example/picture.png', 'file:///image.png'])
      await assert.rejects(downloadDocumentImage(value, store, new AbortController().signal))
    assert.equal(server.requests.length, count)
  })
  await t.test('configured decoder limits remain authoritative', async () => {
    const limitedContext = new Context(), limited = new LocalAttachmentStore(limitedContext, { dshHome: directory, maxImagePixels: 100 })
    try { await assert.rejects(downloadDocumentImage('http://images.example/picture.png', limited, new AbortController().signal), /damaged/) }
    finally { await limitedContext.fiber.dispose() }
  })
  await t.test('cancel and disposal terminate the original sockets and refuse late results', async () => {
    const scope = new DocumentWebScope(() => undefined, store)
    const one = scope.image('one', 'http://images.example/slow'), check = assert.rejects(one, /cancelled/)
    for (let count = 0; count < 100 && !server.pending(); count++) await new Promise(resolve => setTimeout(resolve, 10))
    assert.ok(server.pending())
    scope.cancel('one'); await check
    const two = scope.image('two', 'http://images.example/slow'), disposed = assert.rejects(two, /cancelled/)
    scope.dispose(); await disposed
    await assert.rejects(scope.image('three', 'http://images.example/picture.png'), /stopped/)
  })
})
