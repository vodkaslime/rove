import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { planBlockTransfer, type BlockTransferRequest, type MarkdownTransferFile, type NativeTransferFile } from '../src/shared/document-block-transfer.js'
import { markdownSummary, libraryFileId } from '../src/shared/markdown-library.js'
import { markdownTransferSelection } from '../src/shared/markdown-source-transfer.js'
import { markdownTransferDestinations } from '../src/shared/document-transfer-position.js'
import { libraryReference, markdownAnchors, markdownReferences } from '../src/shared/markdown-links.js'
import { markdownResources } from '../src/shared/markdown-resources.js'
import { documentLink } from '../src/shared/document-links.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const md = (text: string, path = 'note.md'): MarkdownTransferFile => ({ text, summary: markdownSummary(path, text), version: path + ':1' })
const request = (file: MarkdownTransferFile, selected: string, kind: 'copy' | 'move' = 'move'): BlockTransferRequest => {
  const from = file.text.indexOf(selected); assert.notEqual(from, -1)
  return { kind, source: file.summary.path, destination: file.summary.path, sourceVersion: file.version, destinationVersion: file.version,
    ids: [], range: markdownTransferSelection(file.text, { from, to: from + selected.length }) }
}
const link = (anchor: string) => documentLink({ documentId: libraryFileId('note.md'), blockId: anchor })

test('same-file native moves preserve identities and opaque data; copies remap their own links only', () => {
  const id = crypto.randomUUID(), href = documentLink({ documentId: id, blockId: 'child' })
  const document = { format: 'rove-document' as const, schemaVersion: 1 as const, id, title: 'Same document', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: {},
    blocks: [{ id: 'first', type: 'paragraph', content: [{ type: 'text', text: 'Before', styles: {} }] },
      { id: 'group', type: 'paragraph', content: [{ type: 'link', href, content: [{ type: 'text', text: 'Own child', styles: {} }] }], children: [
        { id: 'child', type: 'future.widget', props: { opaque: { exact: [1, 'two'] }, url: 'rove-asset:Notes%2Fassets%2Fimage.png' } }] }] }
  const file: NativeTransferFile = { record: { path: 'Notes/note.rove.json', version: 'one', document }, text: JSON.stringify(document) + '\n' }
  const input: BlockTransferRequest = { kind: 'move', source: file.record.path, destination: file.record.path, sourceVersion: 'one', destinationVersion: 'one', ids: ['group', 'child'], after: null }
  const moved = planBlockTransfer(input, [file]); assert.equal(moved.files.length, 1)
  assert.deepEqual(JSON.parse(moved.files[0]!.after).blocks, [document.blocks[1], document.blocks[0]])
  const copied = planBlockTransfer({ ...input, kind: 'copy' }, [file]), result = JSON.parse(copied.files[0]!.after)
  assert.equal(result.blocks.length, 3); assert.notEqual(result.blocks[0].id, 'group')
  assert.deepEqual(result.blocks[0].children[0].props, document.blocks[1]!.children![0]!.props)
  assert.equal(result.blocks[0].content[0].href, documentLink({ documentId: id, blockId: result.blocks[0].children[0].id }))
  assert.deepEqual(result.blocks.slice(1), document.blocks)
  assert.throws(() => planBlockTransfer({ ...input, parent: 'child' }, [file]), /inside itself/)
  assert.throws(() => planBlockTransfer({ ...input, destinationVersion: 'older' }, [file]), /changed/)
})

test('same-file Markdown moves retain media, metadata and original block anchors', () => {
  const original = '\ufeff---\r\nkeep: untouched\r\n---\r\n\r\nBefore\r\n\r\nSelected ![Picture](image.png) ^selected\r\n\r\nAfter\n'
  const file = md(original), watcher = md('[Passage](note.md#^selected)\n', 'watcher.md')
  const plan = planBlockTransfer(request(file, 'Selected !'), [], [file, watcher])
  assert.equal(plan.files.length, 1); const result = plan.files[0]!.after
  assert.ok(result.startsWith('\ufeff---\r\nkeep: untouched\r\n---\r\n'))
  assert.ok(result.indexOf('After') < result.indexOf('Selected'))
  assert.equal(markdownAnchors(result).filter(row => row.anchor === '^selected').length, 1)
  assert.deepEqual(markdownResources('note.md', result).map(row => row.path), ['image.png'])
  assert.deepEqual(plan.resources, ['image.png'])
  assert.equal(plan.files[0]!.before, original)
})

test('reordering repeated headings repairs existing self-links and other documents without changing their targets', () => {
  const file = md('# Repeat\n\nFirst\n\n# Repeat\n\nSecond\n\n[First](#repeat) [Second](#repeat-1)\n')
  const watcher = md('[First](note.md#repeat) [Second](note.md#repeat-1)\n', 'watcher.md')
  const input = request(file, '# Repeat\n\nFirst'), plan = planBlockTransfer(input, [], [file, watcher])
  const result = plan.files.find(row => row.path === 'note.md')!.after
  assert.ok(result.indexOf('Second') < result.indexOf('First'))
  assert.ok(result.includes('[First](' + link('repeat-1') + ') [Second](' + link('repeat') + ')'))
  assert.equal(plan.files.find(row => row.path === 'watcher.md')!.after, '[First](' + link('repeat-1') + ') [Second](' + link('repeat') + ')\n')
})

test('same-file copies get independent anchors while existing backlinks retain the original passage', () => {
  const file = md('Before\n\nSelected [Self](#^selected) ^selected\n\nAfter\n')
  const watcher = md('[Original](note.md#^selected)\n', 'watcher.md')
  const plan = planBlockTransfer({ ...request(file, 'Selected', 'copy'), after: null }, [], [file, watcher])
  const result = plan.files.find(row => row.path === 'note.md')!.after, copied = plan.blockIds[0]!
  assert.notEqual(copied, '^selected'); assert.ok(result.includes('[Self](' + link(copied) + ')'))
  assert.ok(result.includes('Selected [Self](#^selected) ^selected'))
  assert.equal(plan.files.length, 1)
})

test('nested list moves map destinations through retained reference definitions', () => {
  const original = '\ufeff- Parent\r\n  - Selected ![Picture][asset] ^chosen\r\n\r\n    [asset]: image.png\r\n  - Keep\r\n- Other\r\n  - Destination\r\n'
  const file = md(original), point = markdownTransferDestinations(original).find(row => row.list !== undefined && row.label === 'Destination')!
  const plan = planBlockTransfer({ ...request(file, 'Selected !'), destinationList: point.list, destinationOffset: point.to }, [], [file])
  const result = plan.files[0]!.after
  assert.ok(result.indexOf('Keep') < result.indexOf('Selected')); assert.ok(result.indexOf('Destination') < result.indexOf('Selected'))
  assert.deepEqual(markdownResources('note.md', result).map(row => row.path), ['image.png'])
  assert.equal(markdownAnchors(result).filter(row => row.anchor === '^chosen').length, 1)
})

test('same-file moves refuse stale versions and insertion inside selected content', () => {
  const file = md('# First\n\nFirst paragraph\n\n# Last\n'), input = request(file, '# First\n\nFirst paragraph')
  assert.throws(() => planBlockTransfer({ ...input, destinationOffset: file.text.indexOf('First paragraph') }, [], [file]))
  assert.throws(() => planBlockTransfer({ ...input, destinationVersion: 'stale' }, [], [file]), /changed/)
  assert.equal(markdownReferences(file.text).length, 0)
})

test('same-file Host journals resume interrupted backlink writes and undo/redo exact original files', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-same-transfer-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const put = async (path: string, text: string) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), text) }
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const original = '# Repeat\r\n\r\nFirst\r\n\r\n# Repeat\r\n\r\nSecond\r\n', watcher = '[First](note.md#repeat)\n'
  await put('note.md', original); await put('watcher.md', watcher)
  const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
    if (property === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => {
      if (target.processPath(args[0]) === join(root, 'watcher.md')) throw new Error('Interrupted backlink publication')
      return target.writeText(...args)
    }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(fs), version = (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve('note.md', { cwd: root })))!.version
  const preview = await repo.previewBlockTransfer({ ...request(md(original), '# Repeat\r\n\r\nFirst'), sourceVersion: version, destinationVersion: version })
  const first = await repo.applyBlockTransfer(preview.key); assert.equal(first.state, 'pending'); assert.match(first.error!, /Interrupted/)
  const changed = await read('note.md'); assert.notEqual(changed, original); assert.equal(await read('watcher.md'), watcher)
  const restarted = repository(); assert.equal((await restarted.resumeBlockTransfer(preview.key)).state, 'complete')
  assert.equal(await read('note.md'), changed); assert.equal(await read('watcher.md'), '[First](' + link('repeat-1') + ')\n')
  assert.equal((await restarted.undoBlockTransfer(preview.key)).state, 'undone')
  assert.equal(await read('note.md'), original); assert.equal(await read('watcher.md'), watcher)
  assert.equal((await restarted.redoBlockTransfer(preview.key)).state, 'complete'); assert.equal(await read('note.md'), changed)
  await put('note.md', changed + 'Newer writing\n')
  await assert.rejects(restarted.undoBlockTransfer(preview.key), /document changed/)
  assert.equal(await read('note.md'), changed + 'Newer writing\n')
})

test('same-file copies repair duplicate heading links while preserving the authored original', () => {
  const file = md('# Repeat\n\n[Own heading](#repeat)\n\nUnselected\n'), watcher = md('[Original](note.md#repeat)\n', 'watcher.md')
  const plan = planBlockTransfer({ ...request(file, '# Repeat\n\n[Own heading](#repeat)', 'copy'), after: null }, [], [file, watcher])
  const result = plan.files.find(row => row.path === 'note.md')!.after
  const insertion = plan.markdownInsertion!
  const copiedLink = markdownReferences(result.slice(insertion.from, insertion.to))[0]!
  assert.deepEqual(libraryReference({ from: 'note.md', href: copiedLink.href }, [file.summary, watcher.summary]), { documentId: libraryFileId('note.md'), blockId: 'repeat' })
  assert.ok(result.slice(insertion.to).includes('[Own heading](' + link('repeat-1') + ')'))
  assert.equal(plan.files.find(row => row.path === 'watcher.md')!.after, '[Original](' + link('repeat-1') + ')\n')
})

test('same-file native Host journal survives repository reopening with one file and exact undo', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-same-native-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), created = await repo.create('Native ordering')
  const original = await repo.save(created.path, { ...created.document, blocks: ['first', 'middle', 'last'].map(id => ({ id, type: 'paragraph', content: [{ type: 'text', text: id, styles: {} }] })) }, created.version)
  const before = await readFile(join(root, created.path), 'utf8')
  const preview = await repo.previewBlockTransfer({ kind: 'move', source: created.path, destination: created.path, sourceVersion: original.version, destinationVersion: original.version, ids: ['first'], after: 'last' })
  assert.equal(preview.files.length, 1); assert.equal((await repo.applyBlockTransfer(preview.key)).state, 'complete')
  assert.deepEqual((await repo.open(created.path)).document.blocks.map(row => row.id), ['middle', 'last', 'first'])
  const reopened = repository(); assert.equal((await reopened.blockTransferHistory()).entries[0]!.state, 'complete')
  assert.equal((await reopened.undoBlockTransfer(preview.key)).state, 'undone'); assert.equal(await readFile(join(root, created.path), 'utf8'), before)
  assert.equal((await reopened.redoBlockTransfer(preview.key)).state, 'complete')
  assert.deepEqual((await reopened.open(created.path)).document.blocks.map(row => row.id), ['middle', 'last', 'first'])
})
