import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import type { DocumentSync } from '../packages/editor/src/host/document-sync.js'
import { startWebDav, type WebDavBehavior } from './webdav-server.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import type { SyncSettings } from '../packages/editor/src/shared/document-sync.js'
import type {} from '../vendor/harness-sandbox-policy/src/index.js'
import { documentLink, documentReferences } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'

const configurations = new WeakMap<DocumentSync, SyncSettings>()

async function fixture(t: test.TestContext, delayCreate = false, behavior: WebDavBehavior = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'rove-document-sync-'))
  const remote = join(directory, 'remote'); await mkdir(remote)
  const password = randomUUID(), server = await startWebDav(remote, password, 0, delayCreate, behavior)
  const devices: { root: string; runtime: Awaited<ReturnType<typeof createDesktopRuntime>>; repo: DocumentRepository; sync: DocumentSync }[] = []
  let active = server
  t.after(async () => {
    for (const device of devices) { await device.sync.dispose(); await device.runtime.dispose() }
    await active.stop()
    if (Object.keys(behavior).length) {
      await writeFile(join(directory, 'server-events.json'), JSON.stringify(server.events, null, 2))
      t.diagnostic('Retained lease fixture: ' + directory)
    } else await rm(directory, { recursive: true, force: true })
  })
  const device = async (name: string) => {
    const root = join(directory, name); await mkdir(root, { recursive: true }); await mkdir(join(root, 'Notes'), { recursive: true })
    const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
    const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
    const sync = repo.syncScope({ ...server.settings, enabled: false }), value = { root, runtime, repo, sync }
    configurations.set(sync, server.settings); devices.push(value); return value
  }
  return { directory, remote, server, device, async offline() { await active.stop() }, async online() { active = await startWebDav(remote, password, server.port) } }
}
const synced = async (sync: DocumentSync) => { await sync.configure(configurations.get(sync)!); const status = await sync.run(); assert.equal(status.phase, 'ready', JSON.stringify(status)); return status }

test('unresolved writing does not block independent two-way changes or acknowledge the conflicting versions', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b')
  const conflict = 'Notes/shared.md', outgoing = 'Notes/outgoing.md', incoming = 'Notes/incoming.md', removed = 'Notes/removed.md'
  for (const path of [conflict, outgoing, incoming, removed]) await writeFile(join(a.root, path), '# Initial\n')
  await synced(a.sync); await synced(b.sync)
  await writeFile(join(a.root, conflict), '# Local private choice\n')
  await writeFile(join(a.root, outgoing), '# Independent local update\n')
  await writeFile(join(b.root, conflict), '# Remote private choice\n')
  await writeFile(join(b.root, incoming), '# Independent remote update\n')
  await rm(join(b.root, removed)); await synced(b.sync)
  let state = await a.sync.run()
  assert.equal(state.phase, 'conflicts'); assert.deepEqual(state.conflicts.map(row => row.path), [conflict])
  assert.equal(await readFile(join(a.root, incoming), 'utf8'), '# Independent remote update\n')
  await assert.rejects(readFile(join(a.root, removed)), { code: 'ENOENT' })
  await synced(b.sync)
  assert.equal(await readFile(join(b.root, outgoing), 'utf8'), '# Independent local update\n')
  const expected = structuredClone(state.conflicts[0]!)
  await writeFile(join(a.root, outgoing), '# Another independent local update\n')
  state = await a.sync.run(); assert.deepEqual(state.conflicts, [expected])
  await f.offline(); assert.equal((await a.sync.run()).phase, 'error'); await f.online()
  await a.sync.dispose(); a.sync = a.repo.syncScope({ ...f.server.settings, enabled: false })
  configurations.set(a.sync, f.server.settings); await a.sync.configure(f.server.settings)
  state = await a.sync.run(); assert.deepEqual(state.conflicts, [expected], 'partial acknowledgement survives reconnect and a new owner')
  assert.equal(await readFile(join(a.root, conflict), 'utf8'), '# Local private choice\n')
  assert.equal(await readFile(join(b.root, conflict), 'utf8'), '# Remote private choice\n')
  state = await a.sync.resolve({ ...expected, choice: 'both' })
  assert.equal(state.phase, 'ready'); assert.equal(state.copies?.length, 1)
  await synced(b.sync)
  for (const device of [a, b]) {
    assert.equal(await readFile(join(device.root, conflict), 'utf8'), '# Local private choice\n')
    assert.equal(await readFile(join(device.root, state.copies![0]!.path), 'utf8'), '# Remote private choice\n')
    assert.equal(await readFile(join(device.root, outgoing), 'utf8'), '# Another independent local update\n')
  }
})

test('partial exchange holds changing media with both native and Markdown users but not identical shared assets', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b')
  const changing = 'Notes/changing.png', shared = 'Notes/shared.png', conflict = 'Notes/conflict.md', related = 'Notes/related.md', free = 'Notes/free.md'
  await writeFile(join(a.root, changing), Buffer.from('base media')); await writeFile(join(a.root, shared), clipboardPng())
  for (const path of [conflict, related]) await writeFile(join(a.root, path), '# Base\n![Changing](changing.png)\n![Shared](shared.png)\n')
  await writeFile(join(a.root, free), '# Free\n![Shared](shared.png)\n')
  let note = await a.repo.create('Native companion')
  note = await a.repo.save(note.path, { ...note.document, blocks: [{ id: 'picture', type: 'image', props: { url: 'rove-file:' + encodeURIComponent(changing) } }] }, note.version)
  await synced(a.sync); await synced(b.sync)
  const beforeRelated = await readFile(join(a.root, related)), beforeNative = await readFile(join(b.root, note.path))
  await writeFile(join(a.root, changing), Buffer.from('local media')); await writeFile(join(b.root, changing), Buffer.from('remote media'))
  await writeFile(join(a.root, conflict), '# Local\n![Changing](changing.png)\n![Shared](shared.png)\n')
  await writeFile(join(b.root, conflict), '# Remote\n![Changing](changing.png)\n![Shared](shared.png)\n')
  await writeFile(join(b.root, related), '# Related remote update\n![Changing](changing.png)\n')
  await a.repo.save(note.path, { ...note.document, title: 'Pending local companion' }, note.version)
  await writeFile(join(a.root, free), '# Independent shared image update\n![Shared](shared.png)\n')
  await synced(b.sync)
  let state = await a.sync.run()
  assert.equal(state.phase, 'conflicts'); assert.deepEqual(state.conflicts.map(row => row.path).sort(), [changing, conflict].sort())
  assert.ok(state.waiting?.includes(related)); assert.ok(state.waiting?.includes(note.path)); assert.ok(!state.waiting?.includes(free))
  assert.deepEqual(await readFile(join(a.root, related)), beforeRelated)
  assert.deepEqual(await readFile(join(b.root, note.path)), beforeNative)
  await synced(b.sync)
  assert.equal(await readFile(join(b.root, free), 'utf8'), '# Independent shared image update\n![Shared](shared.png)\n')
  assert.equal((await b.repo.open(note.path)).document.title, 'Native companion')
  state = await a.sync.resolve({ ...state.conflicts.find(row => row.path === changing)!, choice: 'remote' })
  assert.equal(state.phase, 'conflicts'); assert.ok(state.waiting?.includes(changing))
  assert.equal(await readFile(join(a.root, changing), 'utf8'), 'local media', 'a pending document choice keeps its reviewed image')
  state = await a.sync.resolve({ ...state.conflicts[0]!, choice: 'remote' }); assert.equal(state.phase, 'ready')
  await synced(b.sync)
  for (const device of [a, b]) {
    assert.equal(await readFile(join(device.root, changing), 'utf8'), 'remote media')
    assert.equal((await device.repo.open(note.path)).document.title, 'Pending local companion')
    assert.match(await readFile(join(device.root, related), 'utf8'), /^# Related remote update/)
  }
})

test('linked keep-both decisions remain together while an independent conflict copy is published', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b')
  const second = await a.repo.create('Second'), created = await a.repo.create('First')
  const first = await a.repo.save(created.path, { ...created.document, blocks: [{ id: 'link', type: 'paragraph', content: [
    { type: 'link', href: documentLink({ documentId: second.document.id }), content: [{ type: 'text', text: 'Second', styles: {} }] },
  ] }] }, created.version)
  const bridge = 'Notes/bridge.md', separate = 'Notes/separate.md'
  await writeFile(join(a.root, bridge), '# Bridge\n[First](' + first.path.slice('Notes/'.length) + ')\n')
  await writeFile(join(a.root, separate), '# Separate\n')
  await synced(a.sync); await synced(b.sync)
  for (const [device, prefix] of [[a, 'Remote'], [b, 'Local']] as const) {
    for (const note of [first, second]) {
      const current = await device.repo.open(note.path)
      await device.repo.save(note.path, { ...current.document, title: prefix + ' ' + current.document.title }, current.version)
    }
    await writeFile(join(device.root, bridge), '# ' + prefix + ' bridge\n[First](' + first.path.slice('Notes/'.length) + ')\n')
    await writeFile(join(device.root, separate), '# ' + prefix + ' separate\n')
  }
  await synced(a.sync)
  let state = await b.sync.run(); assert.equal(state.conflicts.length, 4)
  state = await b.sync.resolve({ ...state.conflicts.find(row => row.path === first.path)!, choice: 'both' })
  assert.ok(state.waiting?.includes(first.path)); assert.deepEqual(state.copies, [])
  state = await b.sync.resolve({ ...state.conflicts.find(row => row.path === separate)!, choice: 'both' })
  assert.equal(state.phase, 'conflicts'); assert.equal(state.copies?.[0]?.originalPath, separate)
  assert.equal((await a.repo.open(first.path)).document.title, 'Remote First')
  assert.equal(await readFile(join(b.root, state.copies![0]!.path), 'utf8'), '# Remote separate\n')
  state = await b.sync.resolve({ ...state.conflicts.find(row => row.path === second.path)!, choice: 'both' })
  assert.ok(state.waiting?.includes(first.path)); assert.ok(state.waiting?.includes(second.path))
  state = await b.sync.resolve({ ...state.conflicts.find(row => row.path === bridge)!, choice: 'both' })
  assert.equal(state.phase, 'ready'); assert.equal(state.copies?.length, 3)
  const firstCopy = await b.repo.open(state.copies!.find(copy => copy.originalPath === first.path)!.path)
  const secondCopy = await b.repo.open(state.copies!.find(copy => copy.originalPath === second.path)!.path)
  assert.equal(documentReferences(firstCopy.document.blocks)[0]?.documentId, secondCopy.document.id)
  assert.notEqual(secondCopy.document.id, second.document.id)
  const source = await readFile(join(b.root, state.copies!.find(copy => copy.originalPath === bridge)!.path), 'utf8')
  assert.ok(decodeURIComponent(source).includes(firstCopy.path.slice('Notes/'.length)))
  await synced(a.sync)
  assert.equal((await a.repo.open(firstCopy.path)).document.id, firstCopy.document.id)
})

test('native rename versus remote editing holds duplicate identity publication without blocking independent writing', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b'), moved = 'Notes/moved.rove.json'
  const note = await a.repo.create('Before move')
  await synced(a.sync); await synced(b.sync)
  await rename(join(a.root, note.path), join(a.root, moved))
  await writeFile(join(a.root, 'Notes/free.md'), '# Independent writing\n')
  const other = await b.repo.open(note.path); await b.repo.save(note.path, { ...other.document, title: 'Remote edit' }, other.version)
  await synced(b.sync)
  let state = await a.sync.run(); assert.equal(state.phase, 'conflicts'); assert.ok(state.waiting?.includes(moved))
  await synced(b.sync)
  assert.equal(await readFile(join(b.root, 'Notes/free.md'), 'utf8'), '# Independent writing\n')
  await assert.rejects(readFile(join(b.root, moved)), { code: 'ENOENT' })
  state = await a.sync.resolve({ ...state.conflicts[0]!, choice: 'local' }); assert.equal(state.phase, 'ready')
  await synced(b.sync)
  assert.equal((await b.repo.open(moved)).document.id, note.document.id)
  await assert.rejects(readFile(join(b.root, note.path)), { code: 'ENOENT' })
  assert.ok((await b.repo.trash()).entries.some(entry => entry.originalPath === note.path))
})

test('independent WebDAV exchanges exact native/Markdown files and media between two original stores', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b')
  const bytes = clipboardPng(), hash = createHash('sha256').update(bytes).digest('hex'), asset = 'Notes/assets/' + hash + '/image.png'
  await mkdir(join(a.root, 'Notes/assets', hash), { recursive: true }); await writeFile(join(a.root, asset), bytes)
  let note = await a.repo.create('Connected note')
  note = await a.repo.save(note.path, { ...note.document, blocks: [{ id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset), caption: 'Local image' } }] }, note.version)
  const markdown = '\ufeff# Markdown\r\n\r\n![Image](assets/' + hash + '/image.png)\r\n'
  await writeFile(join(a.root, 'Notes/readme.md'), markdown)
  assert.equal((await synced(a.sync)).uploaded, 3)
  assert.equal((await synced(b.sync)).downloaded, 3)
  for (const path of [note.path, 'Notes/readme.md', asset]) assert.deepEqual(await readFile(join(a.root, path)), await readFile(join(b.root, path)))
  const onB = await b.repo.open(note.path)
  await b.repo.save(note.path, { ...onB.document, title: 'Changed on B' }, onB.version)
  await writeFile(join(b.root, 'Notes/readme.md'), markdown + '\nA second device.\n')
  await synced(b.sync); await synced(a.sync)
  assert.equal((await a.repo.open(note.path)).document.title, 'Changed on B')
  assert.equal(await readFile(join(a.root, 'Notes/readme.md'), 'utf8'), markdown + '\nA second device.\n')
  assert.ok((await a.repo.history(note.path)).entries.length >= 1)
  assert.ok((await a.repo.sourceFileHistory('Notes/readme.md')).entries.length >= 1)
})

test('offline divergence, stale resolution and remote deletion retain both revisions and original Trash', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b'), path = 'Notes/offline.md'
  await writeFile(join(a.root, path), '# Original\n'); await synced(a.sync); await synced(b.sync)
  await f.offline()
  await writeFile(join(a.root, path), '# Written on A offline\n'); await writeFile(join(b.root, path), '# Written on B offline\n')
  assert.equal((await a.sync.run()).phase, 'error')
  assert.equal(await readFile(join(a.root, path), 'utf8'), '# Written on A offline\n')
  await f.online(); await synced(a.sync)
  let status = await b.sync.run(); assert.equal(status.phase, 'conflicts'); const old = status.conflicts[0]!
  assert.deepEqual(await b.sync.preview(path), { local: '# Written on B offline\n', remote: '# Written on A offline\n' })
  await writeFile(join(a.root, path), '# A changed again\n'); await synced(a.sync)
  status = await b.sync.resolve({ ...old, choice: 'local' }); assert.equal(status.phase, 'conflicts')
  assert.equal(await readFile(join(a.root, path), 'utf8'), '# A changed again\n')
  status = await b.sync.resolve({ ...status.conflicts[0]!, choice: 'remote' }); assert.equal(status.phase, 'ready', JSON.stringify(status))
  assert.equal(await readFile(join(b.root, path), 'utf8'), '# A changed again\n')
  const history = await b.repo.sourceFileHistory(path)
  const revisions = await Promise.all(history.entries.map(entry => b.repo.sourceFileRevision(path, entry.key)))
  assert.ok(revisions.some(entry => entry.text === '# Written on B offline\n'))
  await rm(join(a.root, path)); await synced(a.sync); await synced(b.sync)
  assert.ok((await b.repo.trash()).entries.some(entry => entry.originalPath === path))
  await assert.rejects(readFile(join(b.root, path)), { code: 'ENOENT' })
})

test('simultaneous initial publishers merge independent notes through conditional WebDAV writes', async t => {
  const f = await fixture(t, true), a = await f.device('a'), b = await f.device('b')
  await writeFile(join(a.root, 'Notes/a.md'), '# A\n'); await writeFile(join(b.root, 'Notes/b.md'), '# B\n')
  const originalFetch = globalThis.fetch, requests: { method: string; path: string; status: number }[] = []
  globalThis.fetch = async (input, options) => {
    const response = await originalFetch(input, options)
    requests.push({ method: options?.method ?? 'GET', path: new URL(String(input)).pathname, status: response.status })
    return response
  }
  try { await Promise.all([synced(a.sync), synced(b.sync)]); await synced(a.sync); await synced(b.sync) }
  catch (error) { t.diagnostic(JSON.stringify(requests)); throw error }
  finally { globalThis.fetch = originalFetch; t.diagnostic(JSON.stringify(requests)) }
  for (const device of [a, b]) {
    assert.equal(await readFile(join(device.root, 'Notes/a.md'), 'utf8'), '# A\n')
    assert.equal(await readFile(join(device.root, 'Notes/b.md'), 'utf8'), '# B\n')
  }
})

test('short server-granted leases renew through slow history writes and fence a competing publisher', { timeout: 45000 }, async t => {
  const f = await fixture(t, false, { lockSeconds: 5, historyDelay: 7 }), a = await f.device('a'), path = 'Notes/slow.md'
  await writeFile(join(a.root, path), '# Before\n'); await synced(a.sync)
  const index = join(f.remote, 'rove-notes-sync-v1/index.json'), previous = await readFile(index, 'utf8')
  await writeFile(join(a.root, path), '# After slow synchronization\n')
  const start = f.server.events.length, work = a.sync.run()
  await f.server.waitFor(event => event.method === 'PUT' && event.path.includes('/history/') && event.phase === 'request', start)
  const writing = await a.repo.create('Writing while synchronization waits')
  assert.equal((await a.repo.open(writing.path)).document.title, 'Writing while synchronization waits')
  assert.equal(a.sync.getStatus().phase, 'syncing')
  await delay(5250)
  const authorization = 'Basic ' + Buffer.from(f.server.settings.username + ':' + f.server.settings.password).toString('base64')
  const url = f.server.endpoint + 'rove-notes-sync-v1/index.json'
  const competing = await fetch(url, { method: 'LOCK', headers: { Authorization: authorization, Depth: '0', Timeout: 'Second-5', 'Content-Type': 'application/xml' },
    body: '<?xml version="1.0"?><D:lockinfo xmlns:D="DAV:"><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockinfo>' })
  const token = competing.headers.get('lock-token'); await competing.body?.cancel()
  if (token) await (await fetch(url, { method: 'UNLOCK', headers: { Authorization: authorization, 'Lock-Token': token.startsWith('<') ? token : '<' + token + '>' } })).body?.cancel()
  assert.equal(competing.status, 423, 'The original lease must remain exclusive beyond its first granted lifetime.')
  assert.equal((await work).phase, 'ready')
  assert.ok(f.server.events.slice(start).filter(event => event.refresh && event.phase === 'response' && event.status === 200).length >= 2)
  const current = JSON.parse(await readFile(index, 'utf8'))
  assert.equal(current.files[path].hash, createHash('sha256').update('# After slow synchronization\n').digest('hex'))
  assert.equal(await readFile(join(f.remote, 'rove-notes-sync-v1/history', createHash('sha256').update(previous).digest('hex') + '.json'), 'utf8'), previous)
  assert.equal((await a.repo.open(writing.path)).document.title, 'Writing while synchronization waits')
})

for (const mode of ['refused', 'unresponsive', 'delayed-put'] as const) test('a ' + mode + ' lease renewal stops publication, preserves local writing and permits a later retry', { timeout: 45000 }, async t => {
  const behavior: WebDavBehavior = { lockSeconds: 5,
    ...(mode === 'delayed-put' ? { publishDelay: 7 } : { historyDelay: 7 }),
    ...(mode === 'unresponsive' ? { refreshDelay: 7 } : { rejectRefresh: true }) }
  const f = await fixture(t, false, behavior), a = await f.device('a'), path = 'Notes/retry.md'
  await writeFile(join(a.root, path), '# Original\n'); await synced(a.sync)
  const index = join(f.remote, 'rove-notes-sync-v1/index.json'), original = await readFile(index, 'utf8')
  await writeFile(join(a.root, path), '# Retained local revision\n')
  const start = f.server.events.length, state = await a.sync.run()
  assert.equal(state.phase, 'error'); assert.match(state.error!, /lock expired|renewed/)
  assert.equal(await readFile(index, 'utf8'), original)
  assert.equal(await readFile(join(a.root, path), 'utf8'), '# Retained local revision\n')
  const requests = f.server.events.slice(start)
  assert.ok(requests.some(event => event.refresh))
  if (mode === 'delayed-put') {
    const refused = await f.server.waitFor(event => event.method === 'PUT' && event.path.endsWith('/index.json') && event.phase === 'response', start)
    assert.ok(refused.status === 412 || refused.status === 423, JSON.stringify(refused))
    assert.equal(await readFile(index, 'utf8'), original, 'A server that received the full PUT before cancellation must still reject its released token.')
  } else assert.ok(!requests.some(event => event.method === 'PUT' && event.path.endsWith('/index.json')))
  await f.offline(); await f.online(); await synced(a.sync)
  assert.equal(JSON.parse(await readFile(index, 'utf8')).files[path].hash, createHash('sha256').update('# Retained local revision\n').digest('hex'))
})

test('a delayed initial lock response is not treated as a fresh lease and an unfinished empty manifest can recover', { timeout: 45000 }, async t => {
  const f = await fixture(t, false, { lockSeconds: 3, lockResponseDelay: 4 }), a = await f.device('a'), path = 'Notes/initial.md'
  await writeFile(join(a.root, path), '# First note\n'); await a.sync.configure(f.server.settings)
  const state = await a.sync.run()
  assert.equal(state.phase, 'error'); assert.match(state.error!, /lock expired/)
  assert.equal(await readFile(join(f.remote, 'rove-notes-sync-v1/index.json'), 'utf8'), '')
  assert.ok(!f.server.events.some(event => event.method === 'PUT' && event.path.endsWith('/index.json')))
  assert.equal(await readFile(join(a.root, path), 'utf8'), '# First note\n')
  await f.offline(); await f.online(); await synced(a.sync)
  const b = await f.device('b'); await synced(b.sync)
  assert.equal(await readFile(join(b.root, path), 'utf8'), '# First note\n')
})

for (const mode of ['pause', 'dispose'] as const) test(mode + ' drains a running lease renewal and leaves the original remote version intact', { timeout: 45000 }, async t => {
  const f = await fixture(t, false, { lockSeconds: 5, historyDelay: 7 }), a = await f.device('a'), path = 'Notes/lifetime.md'
  await writeFile(join(a.root, path), '# Before\n'); await synced(a.sync)
  const index = join(f.remote, 'rove-notes-sync-v1/index.json'), before = await readFile(index, 'utf8')
  await writeFile(join(a.root, path), '# Still local\n')
  const start = f.server.events.length, work = a.sync.run()
  await f.server.waitFor(event => event.refresh && event.phase === 'response' && event.status === 200, start)
  if (mode === 'pause') await a.sync.configure({ ...f.server.settings, enabled: false })
  else await a.sync.dispose()
  await work
  assert.equal(await readFile(index, 'utf8'), before)
  assert.equal(await readFile(join(a.root, path), 'utf8'), '# Still local\n')
  const stopped = f.server.events.length
  await delay(1600)
  assert.ok(!f.server.events.slice(stopped).some(event => event.method === 'LOCK'))
  assert.ok(f.server.events.slice(start).some(event => event.method === 'UNLOCK' && event.status === 204))
})

test('a killed publishing Host leaves a finite lease and another device can continue before the original device recovers', { timeout: 65000 }, async t => {
  const f = await fixture(t, false, { lockSeconds: 5, historyDelay: 7 }), a = await f.device('a'), b = await f.device('b'), path = 'Notes/killed.md'
  await writeFile(join(a.root, path), '# Before termination\n'); await synced(a.sync); await synced(b.sync)
  const root = join(f.directory, 'killed'); await cp(a.root, root, { recursive: true })
  await writeFile(join(root, path), '# Recovered local writing\n')
  await writeFile(join(root, '.sync-crash-config.json'), JSON.stringify(f.server.settings))
  const start = f.server.events.length
  const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/document-sync-crash.ts', import.meta.url)), root], { stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostics = ''; child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject) })
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited })
  await Promise.race([
    f.server.waitFor(event => event.method === 'PUT' && event.path.includes('/history/') && event.phase === 'request', start),
    exited.then(() => { throw new Error('The publishing Host exited before its lease boundary: ' + diagnostics) }),
  ])
  child.kill('SIGKILL'); await exited; assert.equal(child.signalCode, 'SIGKILL')
  const index = join(f.remote, 'rove-notes-sync-v1/index.json'), original = await readFile(index, 'utf8')
  await delay(5500)
  assert.equal(await readFile(index, 'utf8'), original)
  assert.ok(!f.server.events.slice(start).some(event => event.method === 'UNLOCK'))
  await writeFile(join(b.root, 'Notes/other.md'), '# Another device continued\n'); await synced(b.sync)
  const recovered = await f.device('killed'); await synced(recovered.sync); await synced(b.sync)
  for (const device of [recovered, b]) {
    assert.equal(await readFile(join(device.root, path), 'utf8'), '# Recovered local writing\n')
    assert.equal(await readFile(join(device.root, 'Notes/other.md'), 'utf8'), '# Another device continued\n')
  }
  t.diagnostic(JSON.stringify({ terminatedHostPid: child.pid, signal: child.signalCode, expiredLeaseRecovered: true }))
})

test('refused authentication leaves local files intact and credentials out of synchronization records', async t => {
  const f = await fixture(t), a = await f.device('a')
  await writeFile(join(a.root, 'Notes/private.md'), '# Local writing\n')
  await a.sync.configure({ ...f.server.settings, password: 'incorrect-test-password' })
  const status = await a.sync.run()
  assert.equal(status.phase, 'error'); assert.match(status.error!, /access was refused/)
  assert.equal(await readFile(join(a.root, 'Notes/private.md'), 'utf8'), '# Local writing\n')
  assert.ok(!JSON.stringify(status).includes('incorrect-test-password'))
  await synced(a.sync)
  const manifest = await readFile(join(f.remote, 'rove-notes-sync-v1/index.json'), 'utf8')
  assert.ok(!manifest.includes(f.server.settings.password)); assert.ok(!manifest.includes(f.server.endpoint))
})

test('a local edit during a real remote download is fenced and becomes a reviewable conflict', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b'), path = 'Notes/concurrent.md'
  await writeFile(join(a.root, path), '# Original\n'); await synced(a.sync); await synced(b.sync)
  const remoteText = '# Changed on A\n', hash = createHash('sha256').update(remoteText).digest('hex')
  await writeFile(join(a.root, path), remoteText); await synced(a.sync)
  const originalFetch = globalThis.fetch
  let reached!: () => void, release!: () => void
  const waiting = new Promise<void>(resolve => { reached = resolve }), barrier = new Promise<void>(resolve => { release = resolve })
  globalThis.fetch = async (input, options) => {
    const result = await originalFetch(input, options)
    if (String(input).endsWith('/objects/' + hash)) { reached(); await barrier }
    return result
  }
  const work = b.sync.run()
  try {
    await Promise.race([waiting, work.then(() => { throw new Error('Remote download did not reach its barrier.') })])
    await writeFile(join(b.root, path), '# Typed on B during download\n')
  } finally { release(); globalThis.fetch = originalFetch }
  assert.equal((await work).phase, 'error')
  assert.equal(await readFile(join(b.root, path), 'utf8'), '# Typed on B during download\n')
  const status = await b.sync.run(); assert.equal(status.phase, 'conflicts')
  assert.deepEqual(await b.sync.preview(path), { local: '# Typed on B during download\n', remote: remoteText })
})

test('mutable local attachments synchronize with captured originals and remain after document deletion', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b')
  const path = 'Notes/photo.png', before = clipboardPng(), after = Buffer.concat([before, Buffer.from('new-version')])
  await writeFile(join(a.root, path), before); await writeFile(join(a.root, 'Notes/image.md'), '![Local image](photo.png)\n')
  await synced(a.sync); await synced(b.sync)
  await writeFile(join(a.root, path), after); await synced(a.sync); await synced(b.sync)
  assert.deepEqual(await readFile(join(b.root, path)), after)
  const originals = await b.sync.originals(); assert.equal(originals.length, 1)
  assert.equal(originals[0]!.path, path); assert.equal(originals[0]!.captured, true)
  assert.deepEqual(await readFile(join(b.root, '.rove/documents/sync/originals', originals[0]!.key, 'original')), before)
  const original = originals[0]!, version = original.preserved!.version
  assert.deepEqual(Buffer.from((await b.sync.originalFile(original.key, version, 0, 512 * 1024)).data, 'base64'), before)
  await writeFile(join(b.root, 'Notes/photo (restored 1).png'), 'occupied')
  const restored = await b.sync.restoreOriginal(original.key, version)
  assert.equal(restored.path, 'Notes/photo (restored 2).png'); assert.deepEqual(await readFile(join(b.root, restored.path)), before)
  assert.deepEqual(await readFile(join(b.root, path)), after)
  await assert.rejects(b.sync.originalFile('../outside', version, 0, 5), /invalid/)
  await writeFile(join(b.root, '.rove/documents/sync/originals', original.key, 'original'), 'changed after review')
  await assert.rejects(b.sync.restoreOriginal(original.key, version), /changed/)
  await rm(join(a.root, 'Notes/image.md')); await synced(a.sync); await synced(b.sync)
  assert.deepEqual(await readFile(join(b.root, path)), after)
  assert.ok((await b.repo.trash()).entries.some(entry => entry.originalPath === 'Notes/image.md'))
})

test('keep both preserves local files and synchronizes linked native, Markdown and binary copies with new identities', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b'), now = new Date().toISOString(), id = randomUUID()
  const paths = { native: 'Notes/native.rove.json', markdown: 'Notes/shared.md', image: 'Notes/photo.png' }
  const native = (title: string) => ({ format: 'rove-document', schemaVersion: 1, id, title, createdAt: now, updatedAt: now, tags: ['sync'], properties: { label: title }, blocks: [
    { id: 'self', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: id, blockId: 'self' }), content: [{ type: 'text', text: title, styles: {} }] }] },
    { id: 'markdown', type: 'rove.reference', props: { href: documentLink({ documentId: libraryFileId(paths.markdown) }), label: 'Linked note' } },
    { id: 'asset', type: 'image', props: { url: 'rove-file:' + encodeURIComponent(paths.image) } },
  ] })
  const markdown = (title: string) => '\ufeff---\r\ntags: [sync] # retained\r\n---\r\n# ' + title + '\r\n\r\n![Local](photo.png)\r\n\r\n[Native](' + documentLink({ documentId: id }) + ')\r\n'
  for (const [path, value] of [[paths.native, JSON.stringify(native('Base'))], [paths.markdown, markdown('Base')], [paths.image, 'base image']]) await writeFile(join(a.root, path!), value!)
  await synced(a.sync); await synced(b.sync)
  for (const device of [a, b]) {
    const title = device === a ? 'Remote' : 'Local'
    await writeFile(join(device.root, paths.native), JSON.stringify(native(title)))
    await writeFile(join(device.root, paths.markdown), markdown(title)); await writeFile(join(device.root, paths.image), title + ' image')
  }
  await writeFile(join(b.root, 'Notes/shared (conflict 1).md'), '# Unrelated note\n')
  await synced(a.sync)
  let state = await b.sync.run(); assert.equal(state.phase, 'conflicts'); assert.equal(state.conflicts.length, 3)
  for (let choice = 0; choice < 3 && state.phase === 'conflicts'; choice++) state = await b.sync.resolve({ ...state.conflicts[0]!, choice: 'both' })
  assert.equal(state.phase, 'ready', JSON.stringify(state)); assert.equal(state.copies?.length, 3)
  const copies = new Map(state.copies!.map(copy => [copy.originalPath, copy.path]))
  assert.equal(copies.get(paths.markdown), 'Notes/shared (conflict 2).md')
  const copied = JSON.parse(await readFile(join(b.root, copies.get(paths.native)!), 'utf8'))
  assert.notEqual(copied.id, id); assert.equal(copied.properties.label, 'Remote')
  assert.ok(documentReferences(copied.blocks).some(reference => reference.documentId === copied.id))
  assert.ok(documentReferences(copied.blocks).some(reference => reference.documentId === libraryFileId(copies.get(paths.markdown)!)))
  assert.equal(copied.blocks[2].props.url, 'rove-file:' + encodeURIComponent(copies.get(paths.image)!))
  const copiedMarkdown = await readFile(join(b.root, copies.get(paths.markdown)!), 'utf8')
  assert.ok(copiedMarkdown.startsWith('\ufeff---\r\ntags: [sync] # retained\r\n')); assert.ok(copiedMarkdown.includes(documentLink({ documentId: copied.id })))
  assert.match(copiedMarkdown, /photo%20%28conflict%201%29\.png/)
  assert.equal(await readFile(join(b.root, paths.markdown), 'utf8'), markdown('Local'))
  assert.equal(await readFile(join(b.root, copies.get(paths.image)!), 'utf8'), 'Remote image')
  await synced(a.sync); await synced(b.sync)
  for (const path of [...Object.values(paths), ...copies.values()]) assert.deepEqual(await readFile(join(a.root, path)), await readFile(join(b.root, path)))
})

test('a lost manifest acknowledgement does not delete or duplicate keep-both copies on retry', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b'), path = 'Notes/shared.md'
  await writeFile(join(a.root, path), '# Base\n'); await synced(a.sync); await synced(b.sync)
  await writeFile(join(a.root, path), '# Remote\n'); await synced(a.sync); await writeFile(join(b.root, path), '# Local\n')
  const state = await b.sync.run(); assert.equal(state.phase, 'conflicts')
  const originalFetch = globalThis.fetch; let dropped = false
  globalThis.fetch = async (input, options) => {
    const response = await originalFetch(input, options)
    if (!dropped && options?.method === 'PUT' && String(input).endsWith('/index.json')) {
      dropped = true; await response.body?.cancel(); throw new TypeError('Lost response after actual publication')
    }
    return response
  }
  try { assert.equal((await b.sync.resolve({ ...state.conflicts[0]!, choice: 'both' })).phase, 'error') }
  finally { globalThis.fetch = originalFetch }
  assert.equal(dropped, true); await synced(b.sync); await synced(a.sync); await synced(b.sync)
  for (const device of [a, b]) {
    assert.deepEqual((await readdir(join(device.root, 'Notes'))).filter(name => name.endsWith('.md')).sort(), ['shared (conflict 1).md', 'shared.md'])
    assert.equal(await readFile(join(device.root, path), 'utf8'), '# Local\n')
    assert.equal(await readFile(join(device.root, 'Notes/shared (conflict 1).md'), 'utf8'), '# Remote\n')
  }
})

test('pausing and disposing drain an actual remote preview while ordinary document saving stays available', { timeout: 30000 }, async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b'), path = 'Notes/shared.md'
  await writeFile(join(a.root, path), '# Base\n'); await synced(a.sync); await synced(b.sync)
  await writeFile(join(a.root, path), '# Remote\n'); await synced(a.sync); await writeFile(join(b.root, path), '# Local\n')
  assert.equal((await b.sync.run()).phase, 'conflicts')
  for (const mode of ['pause', 'dispose']) {
    const originalFetch = globalThis.fetch; let reached!: () => void, finished = false
    const waiting = new Promise<void>(resolve => { reached = resolve })
    globalThis.fetch = async (input, options) => {
      const response = await originalFetch(input, options)
      if (String(input).endsWith('/index.json')) {
        reached()
        try { await new Promise<void>((_resolve, reject) => {
          const signal = options!.signal!; if (signal.aborted) reject(signal.reason)
          else signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        }) } finally { await response.body?.cancel().catch(() => {}); finished = true }
      }
      return response
    }
    const preview = b.sync.preview(path), rejected = assert.rejects(preview, /changed|stopped/)
    try {
      await Promise.race([waiting, preview.then(() => { throw new Error('Preview did not reach the remote barrier.') })])
      const created = await b.repo.create('Writing while a preview waits')
      assert.equal(created.document.title, 'Writing while a preview waits')
      if (mode === 'pause') await b.sync.configure({ ...f.server.settings, enabled: false })
      else await b.sync.dispose()
      assert.equal(finished, true); await rejected
    } finally { globalThis.fetch = originalFetch }
    if (mode === 'pause') { await b.sync.configure(f.server.settings); assert.equal((await b.sync.run()).phase, 'conflicts') }
  }
  await assert.rejects(b.sync.originals(), /stopped/)
})

test('a killed Host resumes captured asset publication and preserves writes made through the captured original', { timeout: 60000 }, async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b'), path = 'Notes/photo.png'
  const before = Buffer.from('original image bytes'), after = Buffer.from('remote image bytes'), later = Buffer.from('later write to captured inode')
  await writeFile(join(a.root, path), before); await writeFile(join(a.root, 'Notes/image.md'), '![Image](photo.png)\n')
  await synced(a.sync); await synced(b.sync)
  await writeFile(join(a.root, path), after); await synced(a.sync)
  for (const mode of ['ordinary', 'captured-write']) {
    const root = join(f.directory, mode); await cp(b.root, root, { recursive: true })
    await writeFile(join(root, '.sync-crash-config.json'), JSON.stringify(f.server.settings))
    const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/document-sync-crash.ts', import.meta.url)), root], { stdio: ['ignore', 'ignore', 'pipe'] })
    let diagnostics = ''; child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
    const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject) })
    t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited })
    let checkpoint: { original: string; incoming: string } | undefined
    for (let attempt = 0; attempt < 300; attempt++) {
      try { checkpoint = JSON.parse(await readFile(join(root, '.sync-checkpoint.json'), 'utf8')); break } catch {}
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(diagnostics)
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    assert.ok(checkpoint, diagnostics || 'The Host did not capture the original asset.')
    assert.deepEqual(await readFile(checkpoint.original), before); assert.deepEqual(await readFile(checkpoint.incoming), after)
    await assert.rejects(readFile(join(root, path)), { code: 'ENOENT' })
    child.kill('SIGKILL'); await exited; assert.equal(child.signalCode, 'SIGKILL')
    if (mode === 'captured-write') await writeFile(checkpoint.original, later)
    const restarted = await f.device(mode); await restarted.sync.configure(f.server.settings)
    const status = await restarted.sync.run()
    assert.equal(status.phase, mode === 'ordinary' ? 'ready' : 'conflicts', JSON.stringify(status))
    assert.deepEqual(await readFile(join(root, path)), mode === 'ordinary' ? after : later)
    const original = (await restarted.sync.originals())[0]!
    assert.deepEqual(Buffer.from((await restarted.sync.originalFile(original.key, original.preserved!.version, 0, 1024)).data, 'base64'), mode === 'ordinary' ? before : later)
    if (mode === 'captured-write') assert.equal(status.conflicts[0]!.path, path)
    t.diagnostic(JSON.stringify({ mode, terminatedHostPid: child.pid, signal: child.signalCode, recovered: true }))
  }
})

test('rich sync review captures complete native data, exact Markdown and distinct frozen media on each device', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b'), media = 'Notes/photo.png', markdown = 'Notes/review.md'
  const bytes = Buffer.alloc(700000, 17), other = Buffer.alloc(700000, 83)
  let note = await a.repo.create('Compared note')
  note = await a.repo.save(note.path, { ...note.document, tags: ['base'], properties: { score: 1 }, blocks: [
    { id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Original', styles: { bold: true } }] },
    { id: 'picture', type: 'image', props: { url: 'rove-file:' + encodeURIComponent(media), name: 'photo.png' } },
  ] }, note.version)
  await writeFile(join(a.root, media), bytes); await writeFile(join(a.root, markdown), '# Original\n'); await synced(a.sync); await synced(b.sync)
  const local = await b.repo.open(note.path)
  const changed = await b.repo.save(note.path, { ...local.document, title: 'Local title', properties: { score: 2 } }, local.version)
  const remote = await a.repo.save(note.path, { ...note.document, title: 'Other title', tags: ['remote'] }, note.version)
  const exact = '\ufeff---\r\ntags: [other]\r\n---\r\n# Other source\r\n' + 'Complete text. '.repeat(1200)
  await writeFile(join(a.root, markdown), exact); await writeFile(join(b.root, markdown), '# Local source\n')
  await writeFile(join(a.root, media), other); await synced(a.sync)
  const status = await b.sync.run(); assert.equal(status.phase, 'conflicts')
  const conflict = status.conflicts.find(row => row.path === note.path)!, review = await b.sync.review(conflict)
  assert.deepEqual(JSON.parse(review.local!.source!), changed.document); assert.deepEqual(JSON.parse(review.remote!.source!), remote.document)
  const source = await b.sync.review(status.conflicts.find(row => row.path === markdown)!)
  assert.equal(source.remote!.source, exact); assert.equal(source.local!.source, '# Local source\n')
  await writeFile(join(b.root, media), Buffer.from('new local bytes'))
  await writeFile(join(a.root, media), Buffer.from('new remote bytes')); await synced(a.sync)
  for (const [side, expected] of [['local', bytes], ['remote', other]] as const) {
    const first = await b.sync.reviewFile(review.id, side, media, 0, 512 * 1024)
    const tail = await b.sync.reviewFile(review.id, side, media, 512 * 1024, 512 * 1024)
    assert.deepEqual(Buffer.concat([Buffer.from(first.data, 'base64'), Buffer.from(tail.data, 'base64')]), expected)
    assert.equal(first.version, tail.version)
  }
  await assert.rejects(b.sync.reviewFile(review.id, 'remote', 'Notes/unknown.png', 0, 10), /changed/)
  await assert.rejects(b.sync.reviewFile(review.id, 'remote', media, 0, 512 * 1024 + 1), /changed/)
  await assert.rejects(b.sync.reviewFile('unknown', 'local', media, 0, 10), /changed/)
  const stale = await b.sync.resolve({ ...conflict, choice: 'remote', reviewId: review.id })
  assert.equal(stale.phase, 'error'); assert.match(stale.error!, /versions changed/)
  assert.equal((await b.repo.open(note.path)).document.title, 'Local title')
  await b.sync.releaseReview(review.id); await b.sync.releaseReview(source.id)
  await assert.rejects(b.sync.reviewFile(review.id, 'local', media, 0, 10), /changed/)
})

test('accepted comparison guards survive receipt release while remaining conflicts are reviewed', async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b'), media = 'Notes/image.png'
  for (const name of ['one', 'two']) await writeFile(join(a.root, 'Notes/' + name + '.md'), '# Base\n\n![Image](image.png)\n')
  await writeFile(join(a.root, media), Buffer.from('base')); await synced(a.sync); await synced(b.sync)
  for (const name of ['one', 'two']) {
    await writeFile(join(a.root, 'Notes/' + name + '.md'), '# Remote ' + name + '\n\n![Image](image.png)\n')
    await writeFile(join(b.root, 'Notes/' + name + '.md'), '# Local ' + name + '\n\n![Image](image.png)\n')
  }
  await writeFile(join(a.root, media), Buffer.from('remote media'))
  await writeFile(join(b.root, media), Buffer.from('local media'))
  await synced(a.sync)
  let state = await b.sync.run(); assert.equal(state.conflicts.length, 3)
  const first = await b.sync.review(state.conflicts.find(row => row.path === 'Notes/one.md')!)
  state = await b.sync.resolve({ ...first.conflict, choice: 'local', reviewId: first.id }); assert.equal(state.conflicts.length, 2)
  assert.ok(state.waiting?.includes(first.path))
  await b.sync.releaseReview(first.id)
  const second = await b.sync.review(state.conflicts.find(row => row.path === 'Notes/two.md')!)
  await writeFile(join(a.root, media), Buffer.from('changed after first decision')); await synced(a.sync)
  state = await b.sync.resolve({ ...second.conflict, choice: 'local', reviewId: second.id })
  assert.equal(state.phase, 'error'); assert.match(state.error!, /versions changed/)
  assert.match(await readFile(join(a.root, first.path), 'utf8'), /^# Remote/)
  await b.sync.releaseReview(second.id)
})

test('release, pause and disposal abort and drain actual remote review media downloads', { timeout: 30000 }, async t => {
  const f = await fixture(t), a = await f.device('a'), b = await f.device('b'), path = 'Notes/shared.md', media = 'Notes/voice.wav'
  await writeFile(join(a.root, path), '# Base\n\n![Voice](voice.wav)\n'); await writeFile(join(a.root, media), Buffer.from('original'))
  await synced(a.sync); await synced(b.sync)
  await writeFile(join(a.root, path), '# Remote\n\n![Voice](voice.wav)\n'); await writeFile(join(a.root, media), Buffer.from('remote audio'))
  await synced(a.sync); await writeFile(join(b.root, path), '# Local\n\n![Voice](voice.wav)\n')
  for (const mode of ['release', 'pause', 'dispose']) {
    const state = await b.sync.run(); assert.equal(state.phase, 'conflicts')
    const review = await b.sync.review(state.conflicts[0]!), hash = review.remote!.resources[0]!.entry!.hash
    const originalFetch = globalThis.fetch; let reached!: () => void, finished = false
    const waiting = new Promise<void>(resolve => { reached = resolve })
    globalThis.fetch = async (input, options) => {
      const response = await originalFetch(input, options)
      if (String(input).endsWith('/objects/' + hash)) {
        reached()
        try { await new Promise<void>((_resolve, reject) => {
          const signal = options!.signal!; if (signal.aborted) reject(signal.reason)
          else signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        }) } finally { await response.body?.cancel().catch(() => {}); finished = true }
      }
      return response
    }
    const pending = b.sync.reviewFile(review.id, 'remote', media, 0, 20), rejected = assert.rejects(pending, /changed|closed|stopped/)
    try {
      await Promise.race([waiting, pending.then(() => { throw new Error('Review download did not reach remote barrier.') })])
      assert.equal((await b.repo.create('Writing during comparison')).document.title, 'Writing during comparison')
      if (mode === 'release') await b.sync.releaseReview(review.id)
      else if (mode === 'pause') await b.sync.configure({ ...f.server.settings, enabled: false })
      else await b.sync.dispose()
      assert.equal(finished, true); await rejected
    } finally { globalThis.fetch = originalFetch }
    if (mode === 'pause') await b.sync.configure(f.server.settings)
  }
})
