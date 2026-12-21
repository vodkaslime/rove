import type {} from '@deepseek-ai/dsh-sandbox-policy'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rename, symlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { DocumentRepository } from '../src/host/documents.js'
import { retainedHistory } from '../src/shared/history-retention.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

const options = { olderThanDays: 30, keepLatest: 1 }
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const aged = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(resolve('../../.artifacts/history-retention-domain-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(() => runtime.dispose())
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), read = (path: string) => readFile(join(root, path), 'utf8')
  const put = async (path: string, text: string) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), text) }
  const source = async () => {
    const path = 'Notes/Source/note.md', asset = 'Notes/Source/image.svg'
    await put(asset, '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')
    let version: string | null = null
    for (let index = 0; index < 4; index++) version = (await repo.saveSourceFile(path, '# Version ' + index + '\n\n' + (index === 0 ? '![Old](image.svg)' : 'Writing ' + index) + '\n', version)).version
    const entries = (await repo.sourceFileHistory(path)).entries, namespace = '.rove/documents/file-history/' + hash(path)
    for (const entry of entries) {
      const location = namespace + '/' + entry.key + '.json', value = JSON.parse(await read(location))
      value.capturedAt = aged(value.text.includes('Version 3') ? 1 : value.text.includes('Version 2') ? 15 : 90)
      await put(location, JSON.stringify(value) + '\n')
    }
    return { path, asset, version: version!, namespace }
  }
  return { root, runtime, repository, repo, read, put, source }
}

test('native history cleanup respects age/latest, removes only selected files and leaves live documents and attachments unchanged', async t => {
  const f = await fixture(t)
  let note = await f.repo.create('Retention')
  for (let index = 0; index < 4; index++) note = await f.repo.save(note.path, { ...note.document, title: 'Revision ' + index }, note.version)
  const entries = (await f.repo.history(note.path)).entries
  for (const [index, entry] of entries.entries()) {
    const path = '.rove/documents/history/' + note.document.id + '/' + entry.key + '.json'
    const value = JSON.parse(await f.read(path)); value.updatedAt = aged(index === 0 ? 45 : 90 + index)
    await f.put(path, JSON.stringify(value) + '\n')
  }
  await f.put('Notes/assets/sentinel.txt', 'Keep attachments')
  const live = await f.read(note.path), preview = await f.repo.previewHistoryRetention(note.path, options)
  assert.equal(preview.protected, 1); assert.equal(preview.entries.length, 3)
  const selected = preview.entries.at(-1)!, result = await f.repo.cleanHistory(preview, [selected.key])
  assert.deepEqual(result.deleted, [selected.key]); assert.equal(result.pending, undefined)
  assert.equal(result.bytes, selected.files[0]!.bytes)
  await assert.rejects(f.read(selected.files[0]!.path), { code: 'ENOENT' })
  assert.equal((await f.repo.history(note.path)).entries.length, 3)
  assert.equal(await f.read(note.path), live); assert.equal(await f.read('Notes/assets/sentinel.txt'), 'Keep attachments')
  assert.deepEqual(await f.repo.pendingHistoryCleanup(), { entries: [], errors: [] })
})

test('Markdown cleanup removes actual selected snapshots, protects recent copies and never deletes historical media', async t => {
  const f = await fixture(t), source = await f.source(), live = await f.read(source.path), asset = await f.read(source.asset)
  const preview = await f.repo.previewHistoryRetention(source.path, options)
  assert.equal(preview.entries.length, 2); assert.equal(preview.protected, 2)
  const original = preview.entries.find(row => row.title === 'Version 0')!
  assert.ok((await f.repo.attachmentLibrary()).entries.find(row => row.path === source.asset)?.uses.some(use => use.source === 'history'))
  const result = await f.repo.cleanHistory(preview, [original.key])
  assert.equal(result.pending, undefined)
  assert.equal((await f.repo.sourceFileHistory(source.path)).entries.length, 3)
  await assert.rejects(f.repo.sourceFileRevision(source.path, original.key), /unavailable/)
  assert.equal(await f.read(source.path), live); assert.equal(await f.read(source.asset), asset)
  const recent = await f.repo.previewHistoryRetention(source.path, { olderThanDays: 0, keepLatest: 2 })
  assert.equal(recent.entries.length, 1); assert.equal(recent.protected, 2)
})

test('a changed selected snapshot rejects the entire cleanup before any deletion', async t => {
  const f = await fixture(t), { path } = await f.source(), preview = await f.repo.previewHistoryRetention(path, options)
  const old = preview.entries[0]!, other = preview.entries[1]!
  await f.put(old.files[0]!.path, (await f.read(old.files[0]!.path)) + ' ')
  await assert.rejects(f.repo.cleanHistory(preview, [other.key, old.key]), /selection changed/)
  assert.ok(await f.read(other.files[0]!.path)); assert.deepEqual((await f.repo.pendingHistoryCleanup()).entries, [])
})

test('fabricated paths, digests, duplicate selections and corrupt history are refused without deletion', async t => {
  const f = await fixture(t), { path } = await f.source(), preview = await f.repo.previewHistoryRetention(path, options), key = preview.entries[0]!.key
  const forged = structuredClone(preview); forged.entries[0]!.files[0]!.path = path
  await assert.rejects(f.repo.cleanHistory(forged, [key]), /selection changed/)
  forged.entries[0]!.files[0] = { ...preview.entries[0]!.files[0]!, digest: '0'.repeat(64) }
  await assert.rejects(f.repo.cleanHistory(forged, [key]), /selection changed/)
  await assert.rejects(f.repo.cleanHistory(preview, [key, key]), /selection changed/)
  await assert.rejects(f.repo.cleanHistory({ ...preview, namespace: preview.namespace + '/..' }, [key]), /selection changed/)
  await f.put(preview.entries[0]!.files[0]!.path, '{ damaged')
  await assert.rejects(f.repo.previewHistoryRetention(path, options))
  assert.ok(await f.read(preview.entries[1]!.files[0]!.path))
})

test('policy changes and symlinked history cannot authorize cleanup', async t => {
  const f = await fixture(t), { path } = await f.source(), preview = await f.repo.previewHistoryRetention(path, options)
  const selected = preview.entries[0]!, file = selected.files[0]!.path
  const denied = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only' } as never))
  await assert.rejects(denied.cleanHistory(preview, [selected.key]), /policy/)
  assert.ok(await f.read(file)); assert.equal((await f.repo.pendingHistoryCleanup()).entries.length, 0)
  await rename(join(f.root, file), join(f.root, file + '.original'))
  await symlink(join(f.root, file + '.original'), join(f.root, file))
  await assert.rejects(f.repo.cleanHistory(preview, [selected.key]), /symbolic/)
  assert.ok(await f.read(file + '.original'))
})

test('module withdrawal before admission leaves no journal or missing versions', async t => {
  const f = await fixture(t), { path } = await f.source(), preview = await f.repo.previewHistoryRetention(path, options)
  await assert.rejects(f.repo.cleanHistory(preview, preview.entries.map(row => row.key), () => { throw new Error('The editor stopped.') }), /stopped/)
  for (const row of preview.entries) assert.ok(await f.read(row.files[0]!.path))
  assert.equal((await f.repo.pendingHistoryCleanup()).entries.length, 0)
})

test('interrupted cleanup remains reachable after source removal and explicit restart/resume completes only its admitted set', async t => {
  const f = await fixture(t), { path } = await f.source(), preview = await f.repo.previewHistoryRetention(path, options)
  const first = preview.entries[0]!, second = preview.entries[1]!, live = await f.read(path)
  const result = await f.repo.cleanHistory(preview, [first.key, second.key], () => {
    if (!existsSync(join(f.root, first.files[0]!.path))) throw new Error('Interrupted fixture')
  })
  assert.ok(result.pending); assert.match(result.error!, /Interrupted/)
  assert.ok(await f.read(second.files[0]!.path))
  await rename(join(f.root, path), join(f.root, 'Notes/gone.md'))
  const restarted = f.repository(), pending = await restarted.pendingHistoryCleanup()
  assert.equal(pending.entries[0]!.key, result.pending); assert.equal(pending.entries[0]!.path, path)
  assert.ok(await f.read(second.files[0]!.path))
  const resumed = await restarted.resumeHistoryCleanup(result.pending!)
  assert.equal(resumed.pending, undefined); assert.equal(resumed.bytes, second.files[0]!.bytes)
  assert.equal((await restarted.pendingHistoryCleanup()).entries.length, 0)
  assert.equal(await f.read('Notes/gone.md'), live)
  await assert.rejects(f.read(second.files[0]!.path), { code: 'ENOENT' })
})

test('external move context is removed with its snapshot, including interrupted snapshot-first deletion', async t => {
  const f = await fixture(t), { path, version, namespace } = await f.source(), next = 'Notes/Moved/note.md'
  const fileIdentity = await f.repo.fileIdentity(path, version); assert.ok(fileIdentity)
  await rename(join(f.root, 'Notes/Source'), join(f.root, 'Notes/Moved'))
  const observed = await f.repo.observeSourceFiles([{ path, version, fileIdentity, follow: true }], async path => {
    const info = await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve(path, { cwd: f.root }))
    assert.ok(info)
    return { path, text: await f.read(path), version: info.version, fileIdentity: await f.repo.fileIdentity(path, info.version) }
  })
  assert.ok(observed[0] && 'file' in observed[0]); assert.equal(observed[0].file?.path, next)
  const preview = await f.repo.previewHistoryRetention(next, options), selected = preview.entries[0]!
  assert.equal(selected.files.length, 2)
  const result = await f.repo.cleanHistory(preview, [selected.key], () => {
    if (!existsSync(join(f.root, selected.files[0]!.path))) throw new Error('Interrupted between snapshot and context')
  })
  assert.ok(result.pending); assert.ok(await f.read(selected.files[1]!.path))
  assert.ok((await f.repo.attachmentLibrary()).errors.length)
  const restarted = f.repository(), resumed = await restarted.resumeHistoryCleanup(result.pending!)
  assert.equal(resumed.pending, undefined)
  await assert.rejects(f.read(selected.files[1]!.path), { code: 'ENOENT' })
  assert.ok(await f.read(namespace + '/' + selected.key + '.json'))
  assert.equal((await restarted.attachmentLibrary()).errors.length, 0)
  assert.ok(await f.read('Notes/Moved/image.svg'))
})

test('a damaged or replaced pending operation never deletes its remaining snapshot', async t => {
  const f = await fixture(t), { path } = await f.source(), preview = await f.repo.previewHistoryRetention(path, options)
  let checks = 0
  const result = await f.repo.cleanHistory(preview, [preview.entries[0]!.key], () => { if (++checks > 2) throw new Error('Interrupted') })
  assert.ok(result.pending)
  const journal = '.rove/documents/history-cleanup/' + result.pending + '.json', value = JSON.parse(await f.read(journal))
  value.entries[0].files[0].path = path
  await f.put(journal, JSON.stringify(value))
  await assert.rejects(f.repository().resumeHistoryCleanup(result.pending!), /damaged/)
  const pending = await f.repo.pendingHistoryCleanup(); assert.equal(pending.entries.length, 0); assert.equal(pending.errors.length, 1)
  assert.ok(await f.read(preview.entries[0]!.files[0]!.path))
})

test('retention protects at least one version, uses actual time ordering and rejects invalid limits', () => {
  const rows = [{ key: 'older', capturedAt: '2020-01-01T10:00:00+10:00', title: '', files: [] }, { key: 'newer', capturedAt: '2020-01-01T01:00:00Z', title: '', files: [] }]
  assert.deepEqual(retainedHistory(rows, { olderThanDays: 0, keepLatest: 1 }).eligible.map(row => row.key), ['older'])
  for (const options of [{ olderThanDays: -1, keepLatest: 1 }, { olderThanDays: 0, keepLatest: 0 }, { olderThanDays: 1.5, keepLatest: 1 }, { olderThanDays: 30, keepLatest: 1001 }]) assert.throws(() => retainedHistory(rows, options), /valid history age/)
})
