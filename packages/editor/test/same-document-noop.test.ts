import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { planBlockTransfer, type BlockTransferRequest, type NativeTransferFile } from '../src/shared/document-block-transfer.js'
import { markdownSummary } from '../src/shared/markdown-library.js'
import { markdownTransferSelection } from '../src/shared/markdown-source-transfer.js'
import { markdownTransferDestinations } from '../src/shared/document-transfer-position.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const block = (id: string) => ({ id, type: 'paragraph', content: [{ type: 'text', text: id, styles: {} }] })
const native = (): NativeTransferFile => {
  const document = { format: 'rove-document' as const, schemaVersion: 1 as const, id: crypto.randomUUID(), title: 'Unchanged', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: {},
    blocks: [block('first'), block('middle'), { ...block('group'), children: [block('child'), block('other')] }, block('last')] }
  return { record: { path: 'Notes/note.rove.json', version: 'one', document }, text: JSON.stringify(document) }
}
const input = (file: NativeTransferFile, ids: string[]): BlockTransferRequest => ({ kind: 'move', source: file.record.path, destination: file.record.path, sourceVersion: file.record.version, destinationVersion: file.record.version, ids })
const markdown = (text: string, selected: string) => {
  const file = { text, version: 'one', summary: markdownSummary('note.md', text) }, from = text.indexOf(selected)
  assert.ok(from >= 0)
  const request: BlockTransferRequest = { kind: 'move', source: 'note.md', destination: 'note.md', sourceVersion: 'one', destinationVersion: 'one', ids: [], range: markdownTransferSelection(text, { from, to: from + selected.length }) }
  return { file, request, plan: (position: Partial<BlockTransferRequest>) => planBlockTransfer({ ...request, ...position }, [], [file]) }
}

test('native adjacent and self-edge moves are empty plans; nested, disjoint and copy operations stay distinct', () => {
  const file = native(), request = input(file, ['middle'])
  for (const after of ['first', 'middle']) assert.deepEqual(planBlockTransfer({ ...request, after }, [file]).files, [])
  assert.deepEqual(planBlockTransfer({ ...input(file, ['first']), after: null }, [file]).files, [])
  assert.deepEqual(planBlockTransfer(input(file, ['last']), [file]).files, [])
  assert.deepEqual(planBlockTransfer({ ...input(file, ['middle', 'group', 'child']), after: 'group' }, [file]).files, [])
  assert.deepEqual(planBlockTransfer({ ...input(file, ['child']), parent: 'group', after: 'child' }, [file]).files, [])
  assert.throws(() => planBlockTransfer({ ...input(file, ['group']), parent: 'child', after: null }, [file]), /inside itself/)
  assert.throws(() => planBlockTransfer({ ...input(file, ['middle', 'last']), after: 'last' }, [file]), /inside itself/)
  assert.throws(() => planBlockTransfer({ ...input(file, ['group']), after: 'child' }, [file]), /inside itself/)
  assert.equal(planBlockTransfer({ ...request, after: 'last' }, [file]).files.length, 1)
  assert.equal(planBlockTransfer({ ...request, kind: 'copy', after: 'middle' }, [file]).files.length, 1)
})

test('Markdown adjacent boundaries preserve exact authored bytes, references, BOM and mixed newlines', () => {
  const text = '\ufeff---\r\nkeep: exact\r\n---\r\n\r\nBefore\r\n\r\n\r\nSelected [Self](#^selected) ![Image](missing.png) ^selected\r\n\r\n\r\nAfter\n'
  const { request, plan } = markdown(text, 'Selected'), rows = markdownTransferDestinations(text)
  for (const destinationOffset of [request.range!.from, request.range!.to, rows[0]!.to, rows.at(-1)!.from]) {
    const result = plan({ destinationOffset }); assert.deepEqual(result.files, []); assert.deepEqual(result.blockIds, ['^selected'])
  }
  assert.equal(plan({}).files.length, 1)
  assert.equal(plan({ kind: 'copy', destinationOffset: request.range!.to }).files.length, 1)
})

test('Markdown beginning and ending moves remain empty without normalizing whitespace', () => {
  const text = '\ufeff---\nkey: value\n---\n\n\nFirst\n\nLast\n\n'
  assert.deepEqual(markdown(text, 'First').plan({ after: null }).files, [])
  assert.deepEqual(markdown(text, 'Last').plan({}).files, [])
  const all = markdown(text, 'First\n\nLast')
  assert.deepEqual(all.plan({ after: null }).files, []); assert.deepEqual(all.plan({}).files, [])
})

test('nested list no-op moves retain indentation, numbering and shared definitions', () => {
  const text = '- Parent\r\n\r\n  3. Before\r\n  4. Selected [ref][asset]\r\n\r\n     [asset]: image.png\r\n  5. After\r\n- Tail\n'
  const { request, plan } = markdown(text, 'Selected'), rows = markdownTransferDestinations(text)
  const selected = rows.find(row => row.label.startsWith('Selected'))!, before = rows.find(row => row.label === 'Before')!, after = rows.find(row => row.label === 'After')!
  for (const destinationOffset of [request.range!.from, request.range!.to, before.to, after.from])
    assert.deepEqual(plan({ destinationList: selected.list, destinationOffset }).files, [])
  assert.equal(plan({}).files.length, 1)
  const whole = markdown('- A\n- B\n', '- A\n- B')
  assert.deepEqual(whole.plan({ destinationList: 0, destinationOffset: 0 }).files, [])
  assert.deepEqual(whole.plan({ destinationList: 0, destinationOffset: 7 }).files, [])
})

test('no-op recognition retains version, conversion and destination validation', () => {
  const { request, plan } = markdown('Before\n\nSelected\n\nAfter\n', 'Selected')
  assert.throws(() => plan({ destinationOffset: request.range!.from, destinationVersion: 'old' }), /changed/)
  assert.throws(() => plan({ destinationOffset: request.range!.from, conversion: { format: 'markdown', text: 'Replacement', anchors: [], warnings: [] } }), /converted content/)
  assert.throws(() => plan({ destinationOffset: request.range!.from + 1 }), /destination block/)
  assert.throws(() => plan({ destinationList: request.range!.from, destinationOffset: request.range!.from }), /destination block/)
})

test('Host no-op apply writes nothing and creates no snapshots or transfer history, while stale apply is refused', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-noop-transfer-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const writes: string[] = []
  const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
    if (property === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => { writes.push(target.processPath(args[0])); return target.writeText(...args) }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const repo = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const created = await repo.create('Unchanged'), saved = await repo.save(created.path, { ...created.document, blocks: [block('first'), block('last')] }, created.version)
  const original = await readFile(join(root, created.path), 'utf8'), beforeHistory = await repo.blockTransferHistory(); writes.length = 0
  const preview = await repo.previewBlockTransfer({ ...input({ record: saved, text: original }, ['last']), after: 'last' })
  assert.deepEqual(preview.files, []); const applied = await repo.applyBlockTransfer(preview.key)
  assert.equal(applied.state, 'complete'); assert.deepEqual(applied.files, [])
  assert.deepEqual(writes, []); assert.equal((await repo.open(created.path)).version, saved.version)
  assert.equal(await readFile(join(root, created.path), 'utf8'), original)
  assert.deepEqual(await repo.blockTransferHistory(), beforeHistory)
  const text = '\ufeff# Heading\r\n\r\nLast\r\n\r\n'; await writeFile(join(root, 'note.md'), text)
  const version = (await fs.stat(await fs.resolve('note.md', { cwd: root })))!.version
  const { request } = markdown(text, 'Last')
  const md = await repo.previewBlockTransfer({ ...request, sourceVersion: version, destinationVersion: version })
  assert.deepEqual(md.files, []); assert.equal((await repo.applyBlockTransfer(md.key)).state, 'complete'); assert.deepEqual(writes, [])
  assert.equal(await readFile(join(root, 'note.md'), 'utf8'), text)
  const stale = await repo.previewBlockTransfer({ ...request, sourceVersion: version, destinationVersion: version })
  await writeFile(join(root, 'note.md'), text + 'New writing\n')
  await assert.rejects(repo.applyBlockTransfer(stale.key), /changed/)
  assert.deepEqual(writes, []); assert.equal(await readFile(join(root, 'note.md'), 'utf8'), text + 'New writing\n')
  assert.deepEqual(await repo.blockTransferHistory(), beforeHistory)
})
