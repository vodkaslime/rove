import { createDesktopRuntime } from './desktop-runtime.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { WebBootGraph } from '@deepseek-ai/dsh-client-modules/client'
import { createClientTransport } from '../dist/index.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-client-packages-'))
  const packages = join(rootDir, 'node_modules', '@rove-example')
  await mkdir(packages, { recursive: true })
  for (const name of ['format-duration', 'focus-timer']) await cp(new URL(`../../../examples/plugin-packages/${name}`, import.meta.url), join(packages, name), { recursive: true })
  const pluginConfig = join(rootDir, 'plugins.cordis.yml')
  // Bare names resolve from the included file's actual package tree.
  await writeFile(pluginConfig, '- id: duration\n  name: "@rove-example/format-duration"\n- id: timer\n  name: "@rove-example/focus-timer"\n')
  let runtime: Awaited<ReturnType<typeof createDesktopRuntime>> | undefined
  t.after(async () => { try { await runtime?.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const start = async () => {
    runtime = await createDesktopRuntime({ rootDir, profile: null, composition: { pluginConfig } })
    return { ...runtime, carrier: await createClientTransport(runtime.ctx) }
  }
  return { packages, pluginConfig, start }
}

test('real Loader packages deliver revisioned Client dependencies through the original registry', async t => {
  const f = await fixture(t)
  const { ctx, carrier } = await f.start()
  const graph = carrier.boot().find(row => row.kind === 'global' && row.name === '__DSH_BOOT__')!
  assert.equal(graph.kind, 'global')
  if (graph.kind !== 'global') return
  const boot = graph.value as WebBootGraph
  const ids = boot.entries.map(row => row.id)
  assert.ok(ids.includes('@deepseek-ai/dsh-client-modules'))
  assert.ok(ids.indexOf('@rove-example/format-duration') < ids.indexOf('@rove-example/focus-timer'))
  assert.deepEqual(boot.entries.find(row => row.id === '@rove-example/focus-timer')!.external, ['@rove-example/format-duration'])
  for (const batch of boot.batches) {
    const request = new Request(`http://rove${batch.url}`)
    const response = carrier.fetchBundle(request)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type')!, /javascript/)
    assert.match(response.headers.get('cache-control')!, /immutable/)
    const source = await response.text()
    for (const id of batch.entries) assert.ok(source.includes(id))
    const head = carrier.fetchBundle(new Request(request.url, { method: 'HEAD' }))
    assert.equal(head.status, 200)
    assert.equal(await head.text(), '')
    assert.equal(head.headers.get('content-type'), response.headers.get('content-type'))
  }
  assert.equal(carrier.fetchBundle(new Request('http://rove/plugins/unknown.js')).status, 404)
  const row = boot.entries.find(row => row.id === '@rove-example/focus-timer')!
  assert.equal(carrier.fetchBundle(new Request(`http://rove${row.url}`, { method: 'POST' })).status, 405)
  assert.equal(carrier.fetchBundle(new Request(`http://rove${row.url.replace(row.rev, 'unknown')}`)).status, 404)
  const current = await carrier.fetchBundle(new Request(`http://rove${row.url}`)).text()
  const mapUrl = (url: string) => url.replace(/client\.js(?=&)/, 'client.js.map')
  const initialMap = await carrier.fetchBundle(new Request(`http://rove${mapUrl(row.url)}`)).text()
  const file = join(f.packages, 'focus-timer', 'client.js')
  await writeFile(file, (await readFile(file, 'utf8')).replaceAll('Focus timer', 'Rebuilt timer'))
  assert.equal(await carrier.fetchBundle(new Request(`http://rove${row.url}`)).text(), current)
  ctx.clientModules.rebuilt('@rove-example/focus-timer')
  const rebuilt = ctx.clientModules.graph().entries.find(entry => entry.id === '@rove-example/focus-timer')!
  assert.notEqual(rebuilt.rev, row.rev)
  assert.match(await carrier.fetchBundle(new Request(`http://rove${rebuilt.url}`)).text(), /Rebuilt timer/)
  assert.equal(carrier.fetchBundle(new Request(`http://rove${row.url}`)).status, 404, 'a stale individual revision must not survive the artifact cache')
  assert.notEqual(await carrier.fetchBundle(new Request(`http://rove${mapUrl(rebuilt.url)}`)).text(), initialMap)
  // A map-only rebuild changes the revision even when executable bytes do not.
  const sourceMap = { version: 3, names: [], sources: ['timer.ts'], sourcesContent: ['// authored timer'], mappings: 'AAAA' }
  await writeFile(`${file}.map`, JSON.stringify(sourceMap))
  ctx.clientModules.rebuilt('@rove-example/focus-timer')
  const mapped = ctx.clientModules.graph().entries.find(entry => entry.id === row.id)!
  assert.notEqual(mapped.rev, rebuilt.rev)
  const authored = await carrier.fetchBundle(new Request(`http://rove${mapUrl(mapped.url)}`)).json() as { sections: Array<{ map: { sourcesContent: string[] } }> }
  assert.deepEqual(authored.sections[0]!.map.sourcesContent, ['// authored timer'])
  const unchanged = ctx.clientModules.graph().entries.find(entry => entry.id === '@rove-example/format-duration')!
  const unchangedBytes = await carrier.fetchBundle(new Request(`http://rove${unchanged.url}`)).text()
  await ctx.loader.resolve('include:extensions').subtree!.remove('timer')
  await ctx.loader.await()
  assert.ok(!ctx.clientModules.graph().entries.some(row => row.id === '@rove-example/focus-timer'))
  assert.ok(ctx.clientModules.graph().entries.some(row => row.id === '@rove-example/format-duration'))
  assert.equal(await carrier.fetchBundle(new Request(`http://rove${unchanged.url}`)).text(), unchangedBytes, 'unrelated graph changes retain exactly the same advertised bytes')
  assert.equal(carrier.fetchBundle(new Request(`http://rove${mapped.url}`)).status, 404, 'removed plugins must not be served from the cache')
})

test('a declared Client bundle missing on disk fails Host activation with its package and path', async t => {
  const f = await fixture(t)
  await rm(join(f.packages, 'focus-timer', 'client.js'))
  await assert.rejects(f.start(), error => {
    const detail = String(error) + '\n' + String((error as Error).cause)
    assert.match(detail, /focus-timer/)
    assert.match(detail, /client\.js/)
    return true
  })
})

test('cyclic external package dependencies fail composition instead of delivering an invalid graph', async t => {
  const f = await fixture(t)
  const path = join(f.packages, 'format-duration', 'package.json')
  const manifest = JSON.parse(await readFile(path, 'utf8'))
  manifest.dsh.client.external = ['@rove-example/focus-timer']
  await writeFile(path, JSON.stringify(manifest))
  await assert.rejects(f.start(), /cycle|cyclic/i)
})
