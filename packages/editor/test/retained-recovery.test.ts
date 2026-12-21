import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { prepareRetainedRecovery } from '../../../tests/fixtures/retained-recovery.js'
import { documentLink } from '../src/shared/document-links.js'

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-retained-recovery-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), data = await prepareRetainedRecovery(repo, root, runtime)
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  return { root, runtime, repo, repository, ...data, read: (path: string) => readFile(join(root, path), 'utf8') }
}

test('missing native snapshots recover independently with rich content, metadata, opaque blocks, assets and self-links', async t => {
  const f = await fixture(t), input = { namespace: f.nativeNamespace, key: f.nativeKey, destination: 'Notes/Recovered/native.rove.json' }
  const list = await f.repo.retainedHistoryVersions(input.namespace)
  assert.equal(list.total, 2); assert.ok(list.entries.some(row => row.key === f.nativeKey))
  const preview = await f.repo.previewRetainedVersion(input); assert.equal(preview.kind, 'native'); assert.equal(preview.originalText, f.original.native)
  const result = await f.repo.restoreRetainedVersion(preview), note = await f.repository().open(result.path)
  assert.notEqual(note.document.id, f.native.document.id); assert.deepEqual(note.document.tags, f.native.document.tags); assert.deepEqual(note.document.properties, f.native.document.properties)
  assert.deepEqual(note.document.blocks.at(-1), f.native.document.blocks.at(-1)); assert.deepEqual(note.document.blocks[2], f.native.document.blocks[2])
  assert.ok(JSON.stringify(note.document.blocks).includes(documentLink({ documentId: note.document.id, blockId: 'historical-heading' })))
  assert.equal(await f.read(f.nativeNamespace + '/' + f.nativeKey + '.json'), f.original.native)
  assert.deepEqual(await readFile(join(f.root, f.asset)), f.png)
  await assert.rejects(f.repo.restoreRetainedVersion(preview), /already exists/)
  assert.equal((await f.repo.open(result.path)).document.id, note.document.id)
})

test('missing Markdown restores exact syntax and line endings with reviewed relative resource and self-reference adjustments', async t => {
  const f = await fixture(t), input = { namespace: f.sourceNamespace, key: f.sourceKey, destination: 'Notes/Recovered/source.md' }
  const preview = await f.repo.previewRetainedVersion(input); assert.equal(preview.kind, 'markdown')
  if (preview.kind !== 'markdown') return
  assert.equal(preview.originalText, f.text)
  assert.equal(preview.text, f.text.replace('(picture.png)', '(../Previous/picture.png)').replace('(writing.md#historical-markdown)', '(source.md#historical-markdown)').replace('(peer.md)', '(../Previous/peer.md)'))
  const result = await f.repo.restoreRetainedVersion(preview)
  assert.equal(await f.read(result.path), preview.text)
  assert.equal(await f.read(f.sourceNamespace + '/' + f.sourceKey + '.json'), f.original.markdown)
  assert.deepEqual(await readFile(join(f.root, 'Notes/Previous/picture.png')), f.png)
  const saved = await f.repo.saveSourceFile(result.path, preview.text + 'New writing\r\n', result.version)
  assert.ok(saved.version); assert.equal((await f.repo.sourceFileHistory(result.path)).total, 2)
  const recreated = '# New file at original location\n'; await writeFile(join(f.root, f.source), recreated)
  await assert.rejects(f.repo.restoreRetainedVersion({ ...preview, destination: f.source }), /changed/)
  const originalPath = await f.repo.previewRetainedVersion({ ...input, destination: f.source })
  await assert.rejects(f.repo.restoreRetainedVersion(originalPath), /already exists/)
  assert.equal(await f.read(f.source), recreated)
})

test('outside-move context is honored after source removal and repository restart', async t => {
  const f = await fixture(t), saved = await f.repo.saveSourceFile(f.source, '# Current\n', null), identity = await f.repo.fileIdentity(f.source, saved.version)
  await rename(join(f.root, 'Notes/Previous'), join(f.root, 'Notes/Moved'))
  const next = 'Notes/Moved/writing.md'
  const followed = await f.repo.observeSourceFiles([{ path: f.source, version: saved.version, fileIdentity: identity, follow: true }], async path => {
    const info = await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve(path, { cwd: f.root })); assert.ok(info)
    return { path, version: info.version, text: await f.read(path), fileIdentity: await f.repo.fileIdentity(path, info.version) }
  })
  assert.ok(followed[0] && 'file' in followed[0]); assert.equal(followed[0].file?.path, next)
  await rm(join(f.root, next))
  const namespace = '.rove/documents/file-history/' + createHash('sha256').update(next).digest('hex')
  const preview = await f.repository().previewRetainedVersion({ namespace, key: f.sourceKey, destination: 'Notes/Recovered/context.md' })
  assert.equal(preview.kind, 'markdown'); if (preview.kind !== 'markdown') return
  assert.ok(preview.text.includes('../Moved/picture.png')); assert.ok(preview.text.includes('../Moved/peer.md'))
  await f.repo.restoreRetainedVersion(preview)
  assert.equal(await f.read(preview.destination), preview.text); assert.equal(preview.originalText, f.text)
})

test('stale bytes, changed destination and module withdrawal never publish a recovered file', async t => {
  const f = await fixture(t)
  for (const [namespace, key, extension] of [[f.nativeNamespace, f.nativeKey, '.rove.json'], [f.sourceNamespace, f.sourceKey, '.md']]) {
    const destination = 'Notes/Recovered/stale' + extension, preview = await f.repo.previewRetainedVersion({ namespace: namespace!, key: key!, destination })
    await assert.rejects(f.repo.restoreRetainedVersion(preview, () => { throw new Error('Editor withdrawn') }), /withdrawn/)
    assert.equal(existsSync(join(f.root, destination)), false)
    await assert.rejects(f.repo.restoreRetainedVersion({ ...preview, destination: destination.replace('stale', 'changed') }), /changed/)
    await writeFile(join(f.root, namespace!, key! + '.json'), await f.read(namespace + '/' + key + '.json') + ' ')
    await assert.rejects(f.repo.restoreRetainedVersion(preview), /changed/)
    assert.equal(existsSync(join(f.root, destination)), false)
  }
})

test('recovery rejects malformed namespaces, keys, destinations, symlinks and read-only policies', async t => {
  const f = await fixture(t), input = { namespace: f.sourceNamespace, key: f.sourceKey, destination: 'Notes/recovered.md' }
  for (const change of [{ namespace: '../outside' }, { key: '../outside' }, { destination: '../outside.md' }, { destination: '.rove/recovered.md' }, { destination: 'Notes/assets/recovered.md' }]) await assert.rejects(f.repo.previewRetainedVersion({ ...input, ...change }))
  const preview = await f.repo.previewRetainedVersion(input)
  const denied = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(denied.restoreRetainedVersion(preview), /policy/)
  await mkdir(join(f.root, 'outside')); await symlink(join(f.root, 'outside'), join(f.root, 'Notes/Link'))
  const linked = await f.repo.previewRetainedVersion({ ...input, destination: 'Notes/Link/recovered.md' })
  await assert.rejects(f.repo.restoreRetainedVersion(linked), /symbolic/)
  assert.equal(existsSync(join(f.root, 'outside/recovered.md')), false)
  await rename(join(f.root, f.sourceNamespace), join(f.root, 'original-history')); await symlink(join(f.root, 'original-history'), join(f.root, f.sourceNamespace))
  await assert.rejects(f.repo.previewRetainedVersion(input), /symbolic/)
})

test('paged history can recover an older version after its source disappears', async t => {
  const f = await fixture(t)
  let saved = await f.repo.saveSourceFile(f.source, '# Page 0\n', null)
  for (let index = 1; index < 53; index++) saved = await f.repo.saveSourceFile(f.source, '# Page ' + index + '\n', saved.version)
  await rm(join(f.root, f.source))
  const first = await f.repo.retainedHistoryVersions(f.sourceNamespace), second = await f.repo.retainedHistoryVersions(f.sourceNamespace, 50)
  assert.equal(first.entries.length, 50); assert.equal(first.total, 55); assert.equal(second.entries.length, 5)
  assert.equal(new Set([...first.entries, ...second.entries].map(row => row.key)).size, 55)
  const preview = await f.repo.previewRetainedVersion({ namespace: f.sourceNamespace, key: second.entries[0]!.key, destination: 'Notes/paged-recovery.md' })
  assert.equal(preview.kind, 'markdown'); if (preview.kind !== 'markdown') return
  await f.repo.restoreRetainedVersion(preview); assert.equal(await f.read(preview.destination), preview.text)
  await assert.rejects(f.repo.retainedHistoryVersions(f.sourceNamespace, -1), /page/)
})
