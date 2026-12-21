import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Context } from '@deepseek-ai/cordis'
import { documentRecipientPresentation } from '../src/host/document-recipient-server.js'
import { mountDocumentCollaboration } from '../src/host/document-collaboration-server.js'

test('original isolated WebServer serves captured recipient artifacts without workspace files, metadata or fallback routes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-recipient-assets-')), ctx = new Context()
  t.after(async () => { await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  await mkdir(join(root, 'assets'))
  for (const [name, text] of Object.entries({ 'index.html': '<!doctype html><title>Rove</title>', 'app.js': 'export {}', 'app.css': 'body{}', 'assets/worker.js': 'self.close()', 'build-inputs.json': 'private build paths', 'app.js.map': 'private sources', '.secret.js': 'private code' })) await writeFile(join(root, name), text)
  const presentation = await documentRecipientPresentation(root)
  await writeFile(join(root, 'app.js'), 'changed after capture')
  const server = await mountDocumentCollaboration(ctx, { guest: () => { throw new Error('No invitation') } }, { host: '127.0.0.1', port: 0 }, Date.now, presentation)
  t.after(() => server.dispose())
  const origin = 'http://127.0.0.1:' + server.port
  const script = await fetch(origin + '/share/app.js')
  assert.equal(script.status, 200); assert.equal(await script.text(), 'export {}')
  assert.equal(script.headers.get('cache-control'), 'no-store'); assert.equal(script.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(script.headers.get('x-frame-options'), 'DENY'); assert.match(script.headers.get('content-security-policy')!, /frame-ancestors 'none'/)
  assert.equal((await fetch(origin + '/share/assets/worker.js')).status, 200)
  assert.equal((await fetch(origin + '/share/')).status, 200)
  assert.equal(await (await fetch(origin + '/share/app.js', { method: 'HEAD' })).text(), '')
  assert.equal((await fetch(origin + '/share/app.js', { method: 'POST' })).status, 405)
  for (const path of ['/share/build-inputs.json', '/share/app.js.map', '/share/.secret.js', '/share/app.js?token=not-an-invitation', '/workspace', '/api', '/share/%2e%2e%2fsecret']) assert.equal((await fetch(origin + path)).status, 404)
})

test('recipient presentation rejects symbolic links before registering any artifacts', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-recipient-symlink-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'private.txt'), 'private')
  await symlink(join(root, 'private.txt'), join(root, 'app.js'))
  await assert.rejects(documentRecipientPresentation(root), /symbolic link/)
})
