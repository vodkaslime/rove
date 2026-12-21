import test from 'node:test'
import assert from 'node:assert/strict'
import { planBlockTransfer, type BlockTransferRequest, type NativeTransferFile } from '../src/shared/document-block-transfer.js'
import { documentLink } from '../src/shared/document-links.js'
import { createContentReference, readContentReference } from '../src/shared/document-embed.js'
import { captureReusable } from '../src/shared/document-reuse.js'
import type { DocumentBlock, NoteDocument } from '../src/shared/document.js'
import { applyLinkEdits } from '../src/shared/markdown-relocation.js'
import { libraryFileId } from '../src/shared/markdown-library.js'
import { mkdtemp, mkdir, readFile, rm, writeFile, symlink } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { DocumentSession } from '../src/client/documents.js'

const words = (text: string) => [{ type: 'text', text, styles: {} }]
const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: words(text) })
function file(path: string, title: string, blocks: DocumentBlock[]): NativeTransferFile {
  const document: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
    createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: ['retained'], properties: { nested: { exact: true } }, blocks }
  return { record: { path, version: path + ':1', document }, text: JSON.stringify(document) + '\n' }
}
function fixture() {
  const source = file('Notes/source.rove.json', 'Source', [paragraph('intro', 'Leave this paragraph.'),
    { ...paragraph('group', 'Move this group.'), children: [paragraph('nested', 'Nested content.'),
      { id: 'image', type: 'image', props: { url: 'rove-asset:Notes%2Fassets%2Fimage.png', caption: 'Keep the original asset.' } }] },
    { id: 'module', type: 'example.chart', props: { series: [2, 4], exact: { nested: 'payload' } }, content: words('Readable chart') }])
  const destination = file('Notes/destination.rove.json', 'Destination', [paragraph('start', 'Existing destination.')])
  const href = documentLink({ documentId: source.record.document.id, blockId: 'nested' })
  const link = { type: 'link', href, content: words('Nested link') }
  source.record.document.blocks[1]!.content = [link]
  source.record.document.blocks.push(createContentReference(source.record, { documentId: source.record.document.id, blockId: 'nested' }, 'block'))
  const reference = source.record.document.blocks.at(-1)!
  const watcher = file('Notes/watcher.rove.json', 'Watcher', [{ id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[link]] }] } },
    { id: 'opaque', type: 'example.external', props: { href }, content: [] }, structuredClone(reference)])
  const sourceDoc = source.record.document
  source.text = JSON.stringify(sourceDoc) + '\n'
  const request: BlockTransferRequest = { kind: 'move', source: source.record.path, sourceVersion: source.record.version,
    destination: destination.record.path, destinationVersion: destination.record.version, ids: ['group', 'nested', 'module', reference.id] }
  return { source, destination, watcher, request, href, native: [source, destination, watcher], reference }
}

test('move plans retain full nested/media/provider data, repair authored references and remove source last', () => {
  const f = fixture(), before = structuredClone(f), plan = planBlockTransfer(f.request, f.native)
  assert.deepEqual(plan.files.map(file => file.path), [f.destination.record.path, f.watcher.record.path, f.source.record.path])
  assert.deepEqual(plan.blockIds, ['group', 'module', f.reference.id])
  const destination = JSON.parse(plan.files[0]!.after) as NoteDocument, source = JSON.parse(plan.files.at(-1)!.after) as NoteDocument
  assert.deepEqual(source.blocks.map(block => block.id), ['intro'])
  assert.deepEqual(destination.blocks.map(block => block.id), ['start', ...plan.blockIds])
  assert.deepEqual(destination.blocks[1]!.children, f.source.record.document.blocks[1]!.children)
  assert.deepEqual(destination.blocks[2], f.source.record.document.blocks[2])
  assert.deepEqual(destination.properties, f.destination.record.document.properties)
  const target = documentLink({ documentId: destination.id, blockId: 'nested' })
  assert.equal((destination.blocks[1]!.content as any)[0].href, target)
  assert.equal(destination.blocks[3]!.props!.href, target)
  assert.deepEqual(readContentReference(destination.blocks[3]!).snapshot, readContentReference(f.reference).snapshot)
  const watcher = JSON.parse(plan.files[1]!.after) as NoteDocument
  assert.equal((watcher.blocks[0]!.content as any).rows[0].cells[0][0].href, target)
  assert.equal(watcher.blocks[1]!.props!.href, f.href)
  assert.equal(watcher.blocks[2]!.props!.href, target)
  assert.deepEqual(f, before)
})

test('copy creates independent identities, remaps nested inline and embedded references, and leaves originals unchanged', () => {
  const f = fixture(); let sequence = 0
  const plan = planBlockTransfer({ ...f.request, kind: 'copy', after: null }, f.native, [], () => 'copied-' + ++sequence)
  assert.deepEqual(plan.files.map(file => file.path), [f.destination.record.path])
  const copied = JSON.parse(plan.files[0]!.after) as NoteDocument
  assert.deepEqual(copied.blocks.map(block => block.id), ['copied-1', 'copied-4', 'copied-5', 'start'])
  const href = documentLink({ documentId: copied.id, blockId: 'copied-2' })
  assert.equal((copied.blocks[0]!.content as any)[0].href, href)
  assert.equal(copied.blocks[2]!.props!.href, href)
  assert.deepEqual(copied.blocks[2]!.props!.snapshot, f.reference.props!.snapshot)
  assert.deepEqual(copied.blocks[1]!.props, f.source.record.document.blocks[2]!.props)
  const fragment = captureReusable(f.source.record.document, 'fragment', f.request.ids)
  assert.equal(readContentReference(fragment.blocks.at(-1)!).target.blockId, fragment.blocks[0]!.children![0]!.id)
  assert.equal(readContentReference(fragment.blocks.at(-1)!).target.documentId, fragment.id)
})

test('moving repairs exact Markdown destinations, definitions, wiki aliases and embeds without changing code, metadata or byte conventions', () => {
  const f = fixture(), target = documentLink({ documentId: f.destination.record.document.id, blockId: 'nested' })
  const text = '\ufeff---\r\nkeep: "' + f.href + '"\r\n---\r\n'
    + '[formatted **label**](<' + f.href + '> "Keep title")\r\n'
    + '[ref][saved]\r\n\r\n[saved]: ' + f.href + ' "Definition title"\r\n'
    + '[[Source#nested|Keep alias]] and ![[Source#nested]]\r\n'
    + '![Embedded](' + f.href + ')\r\n'
    + '`' + f.href + '`\r\n```md\r\n[code](' + f.href + ')\r\n```\r\n'
    + '[whole](rove-note:' + f.source.record.document.id + ')\r\n'
  const markdown = { summary: { id: libraryFileId('references.md'), path: 'references.md', title: 'References', tags: [], updatedAt: '2026-12-11T00:00:00Z', excerpt: '' }, version: 'markdown:1', text }
  const plan = planBlockTransfer(f.request, f.native, [markdown]), file = plan.files.find(file => file.kind === 'markdown')!
  assert.equal(file.links, 5); assert.equal(file.after, applyLinkEdits(text, file.edits!))
  assert.ok(file.after.startsWith('\ufeff---\r\nkeep: "' + f.href)); assert.ok(file.after.includes('[formatted **label**](<' + target + '> "Keep title")'))
  assert.ok(file.after.includes('[saved]: ' + target + ' "Definition title"'))
  assert.ok(file.after.includes('[[' + target + '|Keep alias]]')); assert.ok(file.after.includes('![[' + target + ']]'))
  assert.ok(file.after.includes('`' + f.href + '`')); assert.ok(file.after.includes('[code](' + f.href + ')'))
  assert.ok(file.after.includes('[whole](rove-note:' + f.source.record.document.id + ')'))
  assert.equal(file.after.replaceAll('\r\n', '').includes('\n'), false)
})

test('selection, destination, version, identity collisions and insertion anchors are validated before any edit is returned', () => {
  const f = fixture(), before = structuredClone(f.native)
  for (const request of [{ ...f.request, ids: ['missing'] }, { ...f.request, ids: ['group', 'group'] }, { ...f.request, sourceVersion: 'stale' },
    { ...f.request, destinationVersion: 'stale' }, { ...f.request, destination: f.request.source }, { ...f.request, after: 'missing' },
    { ...f.request, parent: 'missing' }, { ...f.request, source: '../outside.rove.json' }]) assert.throws(() => planBlockTransfer(request, f.native))
  const collision = structuredClone(f.native)
  collision[1]!.record.document.blocks.push(paragraph('nested', 'Existing independent content.'))
  collision[1]!.text = JSON.stringify(collision[1]!.record.document)
  assert.throws(() => planBlockTransfer(f.request, collision), /duplicate document block/)
  assert.doesNotThrow(() => planBlockTransfer({ ...f.request, kind: 'copy' }, collision))
  assert.deepEqual(f.native, before)
})

test('references to unselected passages stay with the source, and ambiguous wiki backlinks cannot be silently skipped', () => {
  const f = fixture(), plan = planBlockTransfer({ ...f.request, ids: ['module'] }, f.native)
  assert.equal(plan.files.length, 2)
  const source = JSON.parse(plan.files.at(-1)!.after) as NoteDocument
  assert.equal((source.blocks[1]!.content as any)[0].href, f.href)
  const duplicate = file('Notes/another-source.rove.json', 'Source', [paragraph('different', 'Different source.')])
  const markdown = { summary: { id: libraryFileId('ambiguous.md'), path: 'ambiguous.md', title: 'Ambiguous', tags: [], updatedAt: '2026-12-11T00:00:00Z', excerpt: '' }, version: 'one', text: '[[Source#nested]]' }
  assert.throws(() => planBlockTransfer(f.request, [...f.native, duplicate], [markdown]), /ambiguous document links/)
})

async function diskFixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-block-transfer-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const f = fixture(), put = async (path: string, text: string) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), text) }
  for (const native of f.native) await put(native.record.path, native.text)
  await put('references.md', '\ufeff[Moved passage](' + f.href + ')\r\n')
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), read = (path: string) => readFile(join(root, path), 'utf8')
  const request = async (): Promise<BlockTransferRequest> => ({ ...f.request,
    sourceVersion: (await repo.open(f.request.source)).version, destinationVersion: (await repo.open(f.request.destination)).version })
  return { ...f, root, runtime, put, read, repo, repository, request }
}
function intercept(fs: FileSystem, override: Partial<FileSystem>): FileSystem {
  return new Proxy(fs, { get(target, property) { const value = Reflect.get(override, property) ?? Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } })
}

test('a disconnected window guard preserves the source and the original interrupted journal', async t => {
  const f = await diskFixture(t)
  let disconnected = false
  const fs = intercept(f.runtime.ctx.fs, { async writeText(path, text, options) {
    const result = await f.runtime.ctx.fs.writeText(path, text, options)
    if (f.runtime.ctx.fs.processPath(path) === join(f.root, f.destination.record.path)) disconnected = true
    return result
  } })
  const repo = f.repository(fs), preview = await repo.previewBlockTransfer(await f.request())
  const inspected = await repo.inspectBlockTransfer(preview.key)
  assert.deepEqual(inspected.files, preview.files)
  const interrupted = await repo.guardedBlockTransfer(preview.key, 'apply', () => { if (disconnected) throw new Error('Window disconnected') })
  assert.equal(disconnected, true)
  assert.equal(interrupted.state, 'pending'); assert.match(interrupted.error!, /Window disconnected/)
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.equal((await f.repository().blockTransferHistory()).entries[0]!.state, 'pending')
  const recovered = f.repository()
  assert.equal((await recovered.resumeBlockTransfer(preview.key)).state, 'complete')
  assert.equal((await recovered.undoBlockTransfer(preview.key)).state, 'undone')
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.equal(await f.read(f.destination.record.path), f.destination.text)
})

test('original Host transfer writes actual mixed-library files, preserves history and fully undoes across repository restart', async t => {
  const f = await diskFixture(t), paths = [...f.native.map(file => file.record.path), 'references.md']
  const before = new Map(await Promise.all(paths.map(async path => [path, await f.read(path)] as const)))
  const preview = await f.repo.previewBlockTransfer(await f.request())
  for (const [path, text] of before) assert.equal(await f.read(path), text)
  assert.equal(preview.files.length, 4)
  const result = await f.repo.applyBlockTransfer(preview.key)
  assert.equal(result.state, 'complete', result.error)
  assert.deepEqual((await f.repo.open(f.source.record.path)).document.blocks.map(block => block.id), ['intro'])
  assert.deepEqual((await f.repo.open(f.destination.record.path)).document.blocks.find(block => block.id === 'group')!.children, f.source.record.document.blocks[1]!.children)
  const targetHref = documentLink({ documentId: f.destination.record.document.id, blockId: 'nested' })
  assert.equal(await f.read('references.md'), '\ufeff[Moved passage](' + targetHref + ')\r\n')
  assert.ok((await f.repo.history(f.source.record.path)).entries.length > 0)
  assert.ok((await f.repo.sourceFileHistory('references.md')).entries.length > 0)
  assert.equal((await f.repo.blockTransferOriginal(preview.key, f.source.record.path)).text, before.get(f.source.record.path))
  const restarted = f.repository()
  assert.equal((await restarted.blockTransferHistory()).entries[0]!.state, 'complete')
  assert.equal((await restarted.undoBlockTransfer(preview.key)).state, 'undone')
  for (const [path, text] of before) assert.equal(await f.read(path), text)
  assert.equal((await restarted.resumeBlockTransfer(preview.key)).state, 'undone')
})

test('original transfer undo and redo accept restored native content while preserving exact snapshots and rejecting newer writing', async t => {
  const f = await diskFixture(t), paths = [...f.native.map(file => file.record.path), 'references.md']
  const original = await Promise.all(paths.map(path => f.read(path)))
  const preview = await f.repo.previewBlockTransfer(await f.request())
  assert.equal((await f.repo.applyBlockTransfer(preview.key)).state, 'complete')
  const after = await Promise.all(paths.map(path => f.read(path)))
  for (const path of [f.source.record.path, f.destination.record.path]) {
    const saved = await f.repo.open(path)
    const typed = await f.repo.save(path, { ...saved.document, title: 'Temporary writing' }, saved.version)
    await f.repo.save(path, saved.document, typed.version)
  }
  assert.equal((await f.repo.undoBlockTransfer(preview.key)).state, 'undone')
  assert.deepEqual(await Promise.all(paths.map(path => f.read(path))), original)
  const current = await f.repo.open(f.destination.record.path)
  await f.repo.save(current.path, current.document, current.version)
  assert.equal((await f.repository().redoBlockTransfer(preview.key)).state, 'complete')
  assert.deepEqual(await Promise.all(paths.map(path => f.read(path))), after)
  assert.equal((await f.repo.undoBlockTransfer(preview.key)).state, 'undone')
  await f.put('references.md', original.at(-1)! + 'Newer Markdown writing\n')
  await assert.rejects(f.repo.redoBlockTransfer(preview.key), /changed/)
  assert.equal(await f.read(f.source.record.path), original[0]); assert.equal(await f.read(f.destination.record.path), original[1])
  await f.put('references.md', original.at(-1)!)
  const newer = await f.repo.open(f.destination.record.path)
  await f.repo.save(newer.path, { ...newer.document, properties: { keep: 'New metadata' } }, newer.version)
  await assert.rejects(f.repo.redoBlockTransfer(preview.key), /changed/)
  assert.equal((await f.repo.open(newer.path)).document.properties.keep, 'New metadata')
})

test('interrupted redo retains the source and resumes the original journal after repository restart', async t => {
  const f = await diskFixture(t), preview = await f.repo.previewBlockTransfer(await f.request())
  assert.equal((await f.repo.applyBlockTransfer(preview.key)).state, 'complete')
  assert.equal((await f.repo.undoBlockTransfer(preview.key)).state, 'undone')
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (f.runtime.ctx.fs.processPath(args[0]) === join(f.root, 'references.md')) throw new Error('Interrupted redo')
    return f.runtime.ctx.fs.writeText(...args)
  } }))
  const pending = await repo.redoBlockTransfer(preview.key)
  assert.equal(pending.state, 'pending'); assert.match(pending.error!, /Interrupted redo/)
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.equal((await f.repo.open(f.destination.record.path)).document.blocks.filter(block => block.id === 'group').length, 1)
  assert.equal((await f.repository().resumeBlockTransfer(preview.key)).state, 'complete')
  assert.equal((await f.repo.open(f.destination.record.path)).document.blocks.filter(block => block.id === 'group').length, 1)
  assert.equal((await f.repo.undoBlockTransfer(preview.key)).state, 'undone')
  assert.equal(await f.read(f.destination.record.path), f.destination.text)
  await f.put('.rove/documents/block-transfers/' + preview.key + '/0-before.txt', 'Damaged undo snapshot')
  await assert.rejects(f.repo.redoBlockTransfer(preview.key), /damaged/)
  assert.equal(await f.read(f.source.record.path), f.source.text)
})

test('redo rechecks late destination changes before removing restored source content', async t => {
  const f = await diskFixture(t), preview = await f.repo.previewBlockTransfer(await f.request())
  assert.equal((await f.repo.applyBlockTransfer(preview.key)).state, 'complete')
  assert.equal((await f.repo.undoBlockTransfer(preview.key)).state, 'undone')
  let changed = false
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    const result = await f.runtime.ctx.fs.writeText(...args)
    if (!changed && f.runtime.ctx.fs.processPath(args[0]) === join(f.root, f.destination.record.path)) {
      changed = true
      const value = JSON.parse(await f.read(f.destination.record.path))
      await f.put(f.destination.record.path, JSON.stringify({ ...value, title: 'Late destination writing' }))
    }
    return result
  } }))
  const result = await repo.redoBlockTransfer(preview.key)
  assert.equal(result.state, 'pending'); assert.match(result.error!, /changed/)
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.equal((await f.repo.open(f.destination.record.path)).document.title, 'Late destination writing')
})

test('destination failure leaves the source; partial link writes resume after restart without duplicating blocks', async t => {
  const f = await diskFixture(t)
  let failedPath = f.destination.record.path
  const fs = intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (f.runtime.ctx.fs.processPath(args[0]) === join(f.root, failedPath)) throw new Error('Injected document write failure')
    return f.runtime.ctx.fs.writeText(...args)
  } })
  const repo = f.repository(fs), preview = await repo.previewBlockTransfer(await f.request())
  assert.equal((await repo.applyBlockTransfer(preview.key)).state, 'pending')
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.equal(await f.read(f.destination.record.path), f.destination.text)
  failedPath = 'references.md'
  assert.equal((await repo.resumeBlockTransfer(preview.key)).state, 'pending')
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.equal((await f.repo.open(f.destination.record.path)).document.blocks.filter(block => block.id === 'group').length, 1)
  const restarted = f.repository()
  assert.equal((await restarted.resumeBlockTransfer(preview.key)).state, 'complete')
  assert.equal((await restarted.open(f.destination.record.path)).document.blocks.filter(block => block.id === 'group').length, 1)
})

test('stale previews and late outside destination edits retain current files and guarded recovery originals', async t => {
  const f = await diskFixture(t), preview = await f.repo.previewBlockTransfer(await f.request())
  await f.put('references.md', 'An outside edit.\n')
  await assert.rejects(f.repo.applyBlockTransfer(preview.key), /Preview the transfer again/)
  assert.equal(await f.read(f.source.record.path), f.source.text)
  let mutate = true
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    const result = await f.runtime.ctx.fs.writeText(...args)
    if (mutate && f.runtime.ctx.fs.processPath(args[0]) === join(f.root, f.watcher.record.path)) {
      mutate = false; await f.put(f.destination.record.path, f.destination.text)
    }
    return result
  } }))
  const next = await repo.previewBlockTransfer(await f.request()), result = await repo.applyBlockTransfer(next.key)
  assert.equal(result.state, 'pending'); assert.match(result.error!, /changed/)
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.equal(await f.read(f.destination.record.path), f.destination.text)
  const resumed = await f.repository().resumeBlockTransfer(next.key)
  assert.equal(resumed.state, 'complete', resumed.error)
  await f.put(f.destination.record.path, JSON.stringify({ ...(await f.repo.open(f.destination.record.path)).document, title: 'Newer writing' }))
  await assert.rejects(f.repo.undoBlockTransfer(next.key), /changed/)
  assert.equal((await f.repo.open(f.destination.record.path)).document.title, 'Newer writing')
})

test('interrupted undo restores source before removing destination and completes through the original recovery', async t => {
  const f = await diskFixture(t), preview = await f.repo.previewBlockTransfer(await f.request())
  assert.equal((await f.repo.applyBlockTransfer(preview.key)).state, 'complete')
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (f.runtime.ctx.fs.processPath(args[0]) === join(f.root, f.destination.record.path)) throw new Error('Injected undo failure')
    return f.runtime.ctx.fs.writeText(...args)
  } }))
  assert.equal((await repo.undoBlockTransfer(preview.key)).state, 'undoing')
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.ok((await f.repo.open(f.destination.record.path)).document.blocks.some(block => block.id === 'group'))
  assert.equal((await f.repository().resumeBlockTransfer(preview.key)).state, 'undone')
  assert.equal(await f.read(f.destination.record.path), f.destination.text)
})

test('original writable-root policy, symlink guards and snapshot checksums remain authoritative', async t => {
  const f = await diskFixture(t)
  const readOnly = intercept(f.runtime.ctx.fs, { sandboxMode: 'read-only' })
  const denied = new DocumentRepository(readOnly, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(denied.previewBlockTransfer(await f.request()), /policy/)
  const preview = await f.repo.previewBlockTransfer(await f.request())
  assert.equal((await f.repo.applyBlockTransfer(preview.key)).state, 'complete')
  await f.put('.rove/documents/block-transfers/' + preview.key + '/0-before.txt', 'Corrupted snapshot')
  const before = await f.read(f.destination.record.path)
  const result = await f.repo.undoBlockTransfer(preview.key)
  assert.equal(result.state, 'undoing'); assert.match(result.error!, /damaged/)
  assert.equal(await f.read(f.destination.record.path), before)
  await symlink(join(f.root, f.source.record.path), join(f.root, 'Notes/alias.rove.json'))
  const request = await f.request()
  await assert.rejects(f.repo.previewBlockTransfer(request), /library errors/)
})

test('copy previews reject changed sources and move previews include newly authored backlinks', async t => {
  const f = await diskFixture(t)
  const copy = await f.repo.previewBlockTransfer({ ...await f.request(), kind: 'copy' })
  const changed = JSON.stringify({ ...f.source.record.document, title: 'New source title' })
  await f.put(f.source.record.path, changed)
  await assert.rejects(f.repo.applyBlockTransfer(copy.key), /Preview the transfer again/)
  assert.equal(await f.read(f.destination.record.path), f.destination.text)
  const move = await f.repo.previewBlockTransfer(await f.request())
  await f.put('new-reference.md', '[New backlink](' + f.href + ')\n')
  await assert.rejects(f.repo.applyBlockTransfer(move.key), /library changed/)
  assert.equal(await f.read(f.source.record.path), changed)
  assert.equal(await f.read(f.destination.record.path), f.destination.text)
  const refreshed = await f.repo.previewBlockTransfer(await f.request())
  assert.ok(refreshed.files.some(file => file.path === 'new-reference.md'))
  assert.equal((await f.repo.applyBlockTransfer(refreshed.key)).state, 'complete')
  assert.equal(await f.read('new-reference.md'), '[New backlink](' + documentLink({ documentId: f.destination.record.document.id, blockId: 'nested' }) + ')\n')
})

async function clientFixture(t: test.TestContext) {
  const f = await diskFixture(t)
  const info: EditorInfo = { name: crypto.randomUUID(), workspaceId: 'block-transfers', root: f.root, fileSync: true, maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: false } } }
  let gate: (() => Promise<void>) | undefined
  const request = (async (method, args = {}) => {
    const path = args.path as string
    if (method === 'open') return { path, text: await f.read(path), version: (await f.runtime.ctx.fs.stat(await f.runtime.ctx.fs.resolve(path, { cwd: f.root })))!.version }
    if (method === 'save') return f.runtime.ctx.fs.writeText(await f.runtime.ctx.fs.resolve(path, { cwd: f.root }), args.text as string, { kind: 'replaceIfVersion', version: args.version as never })
    if (method === 'files.observe') return []
    if (method === 'notes.open') return f.repo.open(path)
    if (method === 'notes.list') return f.repo.list(true)
    if (method === 'notes.observe') return f.repo.observe(args.documents as Parameters<typeof f.repo.observe>[0])
    if (method === 'notes.save') return f.repo.save(path, args.document, args.version as string)
    if (method === 'notes.previewBlockTransfer') return f.repo.previewBlockTransfer(args as unknown as BlockTransferRequest)
    if (method === 'notes.applyBlockTransfer') { await gate?.(); return f.repo.applyBlockTransfer(args.key as string) }
    if (method === 'notes.undoBlockTransfer') return f.repo.undoBlockTransfer(args.key as string)
    if (method === 'notes.redoBlockTransfer') return f.repo.redoBlockTransfer(args.key as string)
    if (method === 'notes.resumeBlockTransfer') return f.repo.resumeBlockTransfer(args.key as string)
    throw new Error(method)
  }) as Request
  const editor = new EditorController(info, request, () => {}), notes = new DocumentSession(info, request)
  notes.coordinateBlockTransfers((paths, work) => editor.guardFileEdits(paths, work))
  t.after(async () => { editor.dispose(); await notes.dispose() })
  await notes.open(f.destination.record.path); await notes.open(f.watcher.record.path); await notes.open(f.source.record.path)
  const preview = () => notes.previewBlockTransfer(notes.readDocument(f.source.record.document.id), ['group', 'module', f.reference.id], f.destination.record.path, 'move')
  return { ...f, editor, notes, preview, hold: (next: typeof gate) => { gate = next }, edit: (text: string) => editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text }) }
}

test('direct native drops preserve nested media, opaque module data, backlinks and complete original-file undo', async t => {
  const f = await clientFixture(t), source = f.source.record.document.id, destination = f.destination.record.document.id
  const paths = [...f.native.map(file => file.record.path), 'references.md']
  const originals = await Promise.all(paths.map(path => f.read(path)))
  let checkedWhileLocked = false
  const result = await f.notes.dropDocumentBlocks(f.notes.readDocument(source), f.notes.readDocument(destination), ['group', 'module'], { after: null }, 'move', () => {
    if (f.notes.isBlockTransferLocked(source)) checkedWhileLocked = true
  })
  assert.equal(result.kind, 'transfer'); if (result.kind !== 'transfer') return
  assert.equal(result.value.state, 'complete', result.value.error); assert.equal(checkedWhileLocked, true)
  const moved = (await f.repo.open(f.destination.record.path)).document
  assert.deepEqual(moved.blocks.map(block => block.id), ['group', 'module', 'start'])
  assert.deepEqual(moved.blocks[0]!.children, f.source.record.document.blocks[1]!.children)
  assert.deepEqual(moved.blocks[1]!.props, f.source.record.document.blocks[2]!.props)
  assert.ok((await f.read('references.md')).includes(destination))
  assert.equal((await f.notes.applyBlockTransfer(result.value, 'undo')).state, 'undone')
  assert.deepEqual(await Promise.all(paths.map(path => f.read(path))), originals)
  const copied = await f.notes.dropDocumentBlocks(f.notes.readDocument(source), f.notes.readDocument(destination), ['group'], { parent: 'start', after: null }, 'copy', () => {})
  assert.equal(copied.kind, 'transfer'); if (copied.kind !== 'transfer') return
  assert.equal(copied.value.state, 'complete', copied.value.error)
  const nested = (await f.repo.open(f.destination.record.path)).document.blocks[0]!.children![0]!
  assert.notEqual(nested.id, 'group'); assert.notEqual(nested.children![0]!.id, 'nested')
  assert.deepEqual(nested.children![1]!.props, f.source.record.document.blocks[1]!.children![1]!.props)
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.equal((await f.notes.applyBlockTransfer(copied.value, 'undo')).state, 'undone')
  assert.deepEqual(await Promise.all(paths.map(path => f.read(path))), originals)
})

test('same-note drops use original edit receipts, fresh copy identities and complete structural undo', async t => {
  const f = await clientFixture(t), id = f.source.record.document.id, before = f.notes.readDocument(id).document
  for (const kind of ['move', 'copy'] as const) {
    const target = f.notes.readDocument(id)
    const result = await f.notes.dropDocumentBlocks(target, target, ['group', 'nested', 'module'], { after: null }, kind, () => {})
    assert.equal(result.kind, 'edit'); if (result.kind !== 'edit') return
    const blocks = f.notes.readDocument(id).document.blocks
    assert.equal(blocks.length, before.blocks.length + (kind === 'copy' ? 2 : 0))
    assert.deepEqual(blocks[1]!.props, before.blocks[2]!.props)
    if (kind === 'copy') {
      assert.notEqual(blocks[0]!.id, 'group'); assert.notEqual(blocks[0]!.children![0]!.id, 'nested')
      assert.equal((blocks[0]!.content as any)[0].href, documentLink({ documentId: id, blockId: blocks[0]!.children![0]!.id }))
    } else assert.equal(blocks[0]!.id, 'group')
    await f.notes.flushAll(); await f.notes.undoDocumentEdit(result.value); await f.notes.flushAll()
    assert.deepEqual((await f.repo.open(f.source.record.path)).document.blocks, before.blocks)
  }
  const target = f.notes.readDocument(id)
  await assert.rejects(f.notes.dropDocumentBlocks(target, target, ['group'], { parent: 'nested' }, 'move', () => {}), /inside itself/)
  assert.deepEqual(f.notes.readDocument(id).document.blocks, before.blocks)
})

test('same-note unchanged drops retain the saved version, revision and existing proposal redo', async t => {
  const f = await clientFixture(t), id = f.source.record.document.id, before = f.notes.readDocument(id)
  const check = async (after: string) => {
    const current = f.notes.readDocument(id), saved = await f.repo.open(current.path)
    assert.deepEqual(await f.notes.dropDocumentBlocks(current, current, ['group'], { after }, 'move', () => {}), { kind: 'unchanged' })
    assert.deepEqual(f.notes.readDocument(id), current)
    assert.equal((await f.repo.open(current.path)).version, saved.version)
  }
  await check('group')
  const moved = await f.notes.dropDocumentBlocks(before, before, ['group'], { after: null }, 'move', () => {})
  assert.equal(moved.kind, 'edit'); if (moved.kind !== 'edit') return
  await f.notes.flushAll(); await f.notes.undoDocumentEdit(moved.value); await f.notes.flushAll()
  await check('group')
  const restored = f.notes.readDocument(id)
  await f.notes.undoDocumentEdit({ ...moved.value, revision: restored.revision }, () => true, true)
  assert.equal(f.notes.readDocument(id).document.blocks[0]!.id, 'group')
})

test('direct drops refuse stale selections, source drafts, unavailable panes and pending related Markdown without writing', async t => {
  const f = await clientFixture(t), source = f.source.record.document.id, destination = f.destination.record.document.id
  const drop = (available = () => {}) => f.notes.dropDocumentBlocks(f.notes.readDocument(source), f.notes.readDocument(destination), ['group'], {}, 'move', available)
  const stale = f.notes.readDocument(source)
  f.notes.update({ title: 'New source title' }); await f.notes.flushAll()
  await assert.rejects(f.notes.dropDocumentBlocks(stale, f.notes.readDocument(destination), ['group'], {}, 'move', () => {}), /document changed/)
  const originals = await Promise.all([f.source.record.path, f.destination.record.path, 'references.md'].map(path => f.read(path)))
  const draft = f.notes.sourceDraft(destination)
  f.notes.keepSourceDraft(destination, { ...draft, text: draft.text + '\n ' })
  await assert.rejects(drop(), /source drafts/); f.notes.discardSourceDraft(destination)
  await assert.rejects(drop(() => { throw new Error('Pane closed') }), /Pane closed/)
  let calls = 0
  await assert.rejects(drop(() => { if (++calls === 4) throw new Error('Pane closed during preview') }), /Pane closed/)
  await f.editor.open('references.md'); f.edit('Manual writing ')
  await assert.rejects(drop(), /Save or resolve/)
  for (const ids of [[], ['missing'], ['group', 'group']]) {
    await assert.rejects(f.notes.dropDocumentBlocks(f.notes.readDocument(source), f.notes.readDocument(destination), ids, {}, 'move', () => {}), /Choose the blocks/)
  }
  assert.deepEqual(await Promise.all([f.source.record.path, f.destination.record.path, 'references.md'].map(path => f.read(path))), originals)
  const current = f.notes.readDocument(source), target = f.notes.readDocument(destination)
  await f.notes.dispose()
  await assert.rejects(f.notes.dropDocumentBlocks(current, target, ['group'], {}, 'move', () => {}), /editor has stopped/)
})

test('positioned Client previews preserve native draft guards without mistaking their own file lock for an outside edit', async t => {
  const f = await clientFixture(t), id = f.source.record.document.id
  let checkedWhileLocked = false
  const preview = async () => {
    const source = f.notes.readDocument(id), destination = await f.notes.readSavedDocument(f.destination.record.path)
    return f.notes.previewContentTransfer({ kind: 'move', source: source.path, sourceVersion: source.version, destination: destination.path,
      destinationVersion: destination.version, ids: ['group'], after: 'start' }, () => {
      const current = f.notes.readDocument(id)
      assert.equal(current.epoch, source.epoch); assert.equal(current.revision, source.revision)
      if (f.notes.isBlockTransferLocked(id)) { checkedWhileLocked = true; assert.equal(current.editable, false) }
    }, source)
  }
  const first = await preview(), draft = f.notes.sourceDraft(id)
  f.notes.keepSourceDraft(id, { ...draft, text: draft.text + '\n ' })
  await assert.rejects(f.notes.applyBlockTransfer(first), /source drafts/)
  await assert.rejects(preview(), /source drafts/)
  assert.equal(await f.read(f.source.record.path), f.source.text)
  f.notes.discardSourceDraft(id)
  const result = await f.notes.applyBlockTransfer(await preview())
  assert.equal(result.state, 'complete', result.error); assert.equal(checkedWhileLocked, true)
  assert.equal((await f.notes.applyBlockTransfer(result, 'undo')).state, 'undone')
  assert.equal(await f.read(f.source.record.path), f.source.text); assert.equal(await f.read(f.destination.record.path), f.destination.text)
})

test('hidden manual Markdown drafts block transfers; accepted transfers preserve buffer identity, saving preference and undo', async t => {
  const f = await clientFixture(t), original = await f.read('references.md')
  await f.put('unrelated.md', 'Unrelated source\n')
  await f.editor.open('references.md'); const id = f.editor.getSnapshot().documentId, editorBefore = f.editor.getSnapshot().text
  f.edit('Local draft '); await f.editor.open('unrelated.md')
  await assert.rejects(f.notes.applyBlockTransfer(await f.preview()), /Save or resolve/)
  assert.equal(await f.read('references.md'), original)
  assert.equal(await f.read(f.source.record.path), f.source.text)
  f.editor.switchDocument(id); assert.equal(f.editor.getSnapshot().text, 'Local draft ' + editorBefore)
  await f.editor.save(); const saved = await f.read('references.md')
  await f.editor.open('unrelated.md')
  const result = await f.notes.applyBlockTransfer(await f.preview())
  assert.equal(result.state, 'complete', result.error)
  f.editor.switchDocument(id)
  assert.equal(f.editor.getSnapshot().autoSave, false); assert.equal(f.editor.getSnapshot().documentId, id)
  assert.equal(f.editor.getSnapshot().dirty, false)
  assert.ok(f.editor.getSnapshot().text.includes(f.destination.record.document.id))
  assert.deepEqual(f.notes.document(f.source.record.document.id)!.current.document.blocks.map(block => block.id), ['intro'])
  assert.equal((await f.notes.applyBlockTransfer(result, 'undo')).state, 'undone')
  assert.equal(await f.read('references.md'), saved)
  f.editor.undo(); assert.equal(f.editor.getSnapshot().text, editorBefore)
  assert.equal(await f.read('references.md'), saved, 'manual undo must not implicitly save')
})

test('source and destination edits invalidate a reviewed transfer without overwriting the newer writing', async t => {
  const f = await clientFixture(t)
  let preview = await f.preview()
  f.notes.update({ title: 'Later source title' })
  await assert.rejects(f.notes.applyBlockTransfer(preview), /document changed/)
  await f.notes.flushAll(); preview = await f.preview()
  f.notes.update({ title: 'Later destination title' }, { id: f.destination.record.document.id, epoch: f.notes.document(f.destination.record.document.id)!.epoch })
  await assert.rejects(f.notes.applyBlockTransfer(preview), /Save or resolve/)
  await f.notes.flushAll()
  await assert.rejects(f.notes.applyBlockTransfer(preview), /Preview the transfer again/)
  assert.equal((await f.repo.open(f.destination.record.path)).document.title, 'Later destination title')
  assert.equal((await f.repo.open(f.source.record.path)).document.title, 'Later source title')
  assert.ok((await f.repo.open(f.source.record.path)).document.blocks.some(block => block.id === 'group'))
})

test('block transfers lock only affected native documents and module shutdown drains admitted work and source adoption', async t => {
  const f = await clientFixture(t), unrelated = await f.repo.create('Independent writing')
  await f.notes.open(unrelated.path); await f.editor.open('references.md')
  let release!: () => void, entered!: () => void
  const waiting = new Promise<void>(resolve => { entered = resolve })
  f.hold(() => { entered(); return new Promise<void>(resolve => { release = resolve }) })
  t.after(() => release?.())
  const work = f.notes.applyBlockTransfer(await f.preview()); await waiting
  for (const file of f.native) {
    const id = file.record.document.id
    assert.equal(f.notes.isBlockTransferLocked(id), true)
    assert.throws(() => f.notes.update({ title: 'Blocked edit' }, { id, epoch: f.notes.document(id)!.epoch }), /current document operation/)
  }
  f.notes.update({ title: 'Independent writing continues' })
  assert.throws(() => f.edit('Blocked source edit'), /busy|operation|preview/i)
  let stopped = false
  const stopping = Promise.all([f.editor.prepareStop(), f.notes.dispose()]).then(() => { stopped = true })
  await Promise.resolve(); assert.equal(stopped, false)
  release(); assert.equal((await work).state, 'complete'); await stopping
  assert.equal(stopped, true); assert.equal(f.notes.isBlockTransferLocked(f.source.record.document.id), false)
  assert.ok(f.editor.recoveryDraft().text.includes(f.destination.record.document.id))
  assert.equal((await f.repo.open(unrelated.path)).document.title, 'Independent writing continues')
  assert.deepEqual((await f.repo.open(f.source.record.path)).document.blocks.map(block => block.id), ['intro'])
})

test('a failed transfer request releases native and source input without modifying the original files', async t => {
  const f = await clientFixture(t)
  await f.editor.open('references.md')
  f.hold(async () => { throw new Error('Host request failed') })
  await assert.rejects(f.notes.applyBlockTransfer(await f.preview()), /Host request failed/)
  assert.equal(f.notes.isBlockTransferLocked(f.source.record.document.id), false)
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.equal(await f.read(f.destination.record.path), f.destination.text)
  f.notes.update({ title: 'Writing after failure' }); await f.notes.flushAll()
  f.edit('Still editable '); assert.equal(f.editor.getSnapshot().dirty, true)
})

test('a killed Host retains the published destination and resumes the journal with complete original-file undo', async t => {
  const f = await diskFixture(t), before = new Map(await Promise.all([...f.native.map(file => file.record.path), 'references.md'].map(async path => [path, await f.read(path)] as const)))
  const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/block-transfer-crash.ts', import.meta.url)), f.root], { stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostics = ''
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject) })
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited })
  let checkpoint: { key: string } | undefined
  for (let attempt = 0; attempt < 300; attempt++) {
    try { checkpoint = JSON.parse(await f.read('published.json')); break } catch { /* Wait for the actual destination write. */ }
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(diagnostics || 'The Host exited before destination publication.')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.ok(checkpoint, diagnostics || 'The Host did not publish the destination.')
  child.kill('SIGKILL'); await exited
  assert.equal(await f.read(f.source.record.path), f.source.text)
  assert.ok((await f.repo.open(f.destination.record.path)).document.blocks.some(block => block.id === 'group'))
  const restarted = f.repository()
  assert.equal((await restarted.blockTransferHistory()).entries[0]!.state, 'pending')
  assert.equal((await restarted.resumeBlockTransfer(checkpoint.key)).state, 'complete')
  assert.equal((await restarted.open(f.destination.record.path)).document.blocks.filter(block => block.id === 'group').length, 1)
  assert.equal((await restarted.undoBlockTransfer(checkpoint.key)).state, 'undone')
  for (const [path, text] of before) assert.equal(await f.read(path), text)
})
