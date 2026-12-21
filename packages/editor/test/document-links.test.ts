import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { documentLink, documentReferences, parseDocumentLink } from '../src/shared/document-links.js'
import type { NoteDocument, NoteRecord } from '../src/shared/document.js'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentSession } from '../src/client/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { allowedDocumentHref } from '../src/client/document-link-policy.js'

const document = (title: string): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', blocks: [], tags: [], properties: {} })
const inline = (id: string, text = 'A useful alias') => ({ type: 'link', href: documentLink({ documentId: id }), content: [{ type: 'text', text, styles: { bold: true } }] })

test('document references inspect links in nested blocks and table cells without treating metadata as links', () => {
  const id = crypto.randomUUID(), link = inline(id), section = { ...link, href: documentLink({ documentId: id, blockId: 'section/中文 #1' }) }
  assert.deepEqual(parseDocumentLink(section.href), { documentId: id, blockId: 'section/中文 #1' })
  for (const invalid of ['javascript:alert(1)', 'rove-note:../../outside', 'rove-note:' + id + '#%ff', 'rove-note:' + id + '#%00', 'https://example.com']) assert.equal(parseDocumentLink(invalid), undefined)
  assert.throws(() => documentLink({ documentId: '../outside' }), /Invalid/)
  for (const href of [section.href, 'https://example.com', 'mailto:hello@example.com', '/notes', '#section']) assert.equal(allowedDocumentHref(href), true)
  for (const href of ['javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,hello', 'file:///etc/passwd', 'rove-note:invalid']) assert.equal(allowedDocumentHref(href), false)
  const refs = documentReferences([
    { id: 'first', type: 'paragraph', content: [link, link], props: { hidden: inline(crypto.randomUUID()) }, children: [{ id: 'child', type: 'paragraph', content: [section] }] },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[link], { type: 'tableCell', content: [link] }] }] } },
    { id: 'fake', type: 'codeBlock', content: [{ type: 'text', text: section.href, styles: {} }] },
  ])
  assert.deepEqual(refs.map(ref => [ref.sourceBlockId, ref.blockId]), [['first', undefined], ['child', 'section/中文 #1'], ['table', undefined]])
  assert.match(refs[2]!.excerpt, /A useful alias/)
})

test('links and backlinks follow stable identities through move, title edit, trash, external changes and duplicate identity repair', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-links-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  let target = await repo.create('Target'), source = await repo.create('Source')
  source = await repo.save(source.path, { ...source.document, blocks: [{ id: 'reference', type: 'paragraph', content: [inline(target.document.id)] }] }, source.version)
  const sourceBytes = await readFile(join(root, source.path))
  let result = await repo.backlinks(target.document.id)
  assert.equal(result.total, 1); assert.equal(result.references[0]!.source.id, source.document.id)
  assert.equal(result.references[0]!.sourceBlockId, 'reference')
  target = await repo.save(target.path, { ...target.document, title: 'Renamed target' }, target.version)
  await repo.createFolder('Notes/Moved')
  target = (await repo.relocate(target.path, target.version, 'Notes/Moved/target.rove.json'))!
  assert.equal((await repo.resolveLink(target.document.id)).document.title, 'Renamed target')
  assert.equal((await repo.resolveLink(target.document.id)).path, target.path)
  assert.deepEqual(await readFile(join(root, source.path)), sourceBytes, 'renaming the target never rewrites authored aliases')
  await repo.trashDocument(target.path, target.version)
  await assert.rejects(repo.resolveLink(target.document.id), /unavailable/)
  assert.equal((await repo.backlinks(target.document.id)).total, 1, 'missing targets retain their incoming references')
  const trash = await repo.trash(), entry = trash.entries.find(entry => entry.documentId === target.document.id)!
  target = await repo.restoreTrash(entry.key, entry.version)
  assert.equal((await repo.resolveLink(target.document.id)).document.id, target.document.id)
  const duplicate = 'Notes/duplicate.rove.json'
  await writeFile(join(root, duplicate), JSON.stringify(target.document))
  await assert.rejects(repo.resolveLink(target.document.id), /ambiguous/)
  assert.equal((await repo.list()).notes.some(note => note.id === target.document.id), false)
  await rm(join(root, duplicate)); assert.equal((await repo.resolveLink(target.document.id)).path, target.path)
  await rename(join(root, source.path), join(root, 'Notes/external-source.rove.json'))
  result = await repo.backlinks(target.document.id)
  assert.equal(result.references[0]!.source.path, 'Notes/external-source.rove.json')
  await writeFile(join(root, 'Notes/external-source.rove.json'), JSON.stringify({ ...source.document, blocks: [] }))
  assert.equal((await repo.backlinks(target.document.id)).total, 0)
  await assert.rejects(repo.backlinks(target.document.id, -1), /links page/)
})

test('backlink pagination retains all source passages and reports malformed neighboring files', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-backlinks-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root), target = document('Target'), source = document('Source')
  source.blocks = Array.from({ length: 61 }, (_, i) => ({ id: 'ref-' + i, type: 'paragraph', content: [inline(target.id)] }))
  await mkdir(join(root, 'Notes')); await writeFile(join(root, 'Notes/source.rove.json'), JSON.stringify(source)); await writeFile(join(root, 'Notes/broken.rove.json'), '{invalid')
  const first = await repo.backlinks(target.id), second = await repo.backlinks(target.id, 50)
  assert.equal(first.total, 61); assert.equal(first.references.length, 50); assert.equal(second.references.length, 11)
  assert.equal(new Set([...first.references, ...second.references].map(ref => ref.sourceBlockId)).size, 61)
  assert.equal(first.errors[0]!.path, 'Notes/broken.rove.json')
})

test('asynchronous link navigation keeps its originating pane and refuses moved pending drafts and mismatched identities', async t => {
  const info: EditorInfo = { name: crypto.randomUUID(), workspaceId: 'links', root: '/workspace', maxBytes: 1e6, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
  const a: NoteRecord = { path: 'Notes/a.rove.json', version: 'a', document: document('Alpha') }, b: NoteRecord = { path: 'Notes/b.rove.json', version: 'b', document: document('Beta') }
  let answer = b, release: (() => void) | undefined, delayed = true
  const session = new DocumentSession(info, (async (method, args) => {
    if (method === 'notes.list') return { notes: [a, b].map(record => ({ id: record.document.id, title: record.document.title, path: record.path, updatedAt: record.document.updatedAt, tags: [], excerpt: '' })), errors: [] }
    if (method === 'notes.open') return structuredClone(args!.path === a.path ? a : b)
    if (method === 'notes.resolveLink') { if (delayed) await new Promise<void>(resolve => { release = resolve }); return structuredClone(answer) }
    if (method === 'notes.save') throw new Error('Storage unavailable')
    throw new Error(method)
  }) as Request)
  t.after(() => session.dispose())
  await session.initialize(); session.split(); await session.open(b.path)
  session.activatePane(0)
  const opening = session.openLink(b.document.id, 0)
  session.activatePane(1); session.closePane(0)
  assert.equal(session.getSnapshot().panes.length, 2)
  release!(); await opening; delayed = false
  assert.equal(session.getSnapshot().panes[0], b.document.id); assert.equal(session.getSnapshot().activePane, 0)
  session.update({ title: 'Pending Beta' })
  answer = { ...b, path: 'Notes/moved.rove.json' }
  await assert.rejects(session.openLink(b.document.id, 0), /moved while changes were pending/)
  assert.equal(session.document(b.document.id)!.current.document.title, 'Pending Beta')
  answer = a
  await assert.rejects(session.openLink(b.document.id, 0), /changed while opening/)
})
