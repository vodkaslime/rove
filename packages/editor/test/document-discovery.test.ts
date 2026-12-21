import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../../runtime/test/editor-host-fixture.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { NoteRecord } from '../src/shared/document.js'
import type { DocumentEditRequest } from '../src/shared/document-edits.js'
import { assertSupportedJsonSchema, validateJsonSchemaValue } from '@deepseek-ai/dsh-tools'
import { libraryQuerySchema } from '../src/shared/document-discovery.js'

test('library discovery schema is publishable through original Inspect and rejects malformed filters', () => {
  assert.doesNotThrow(() => assertSupportedJsonSchema(libraryQuerySchema))
  assert.deepEqual(validateJsonSchemaValue(libraryQuerySchema, { text: 'note', limit: 2, match: 'title', order: 'given', reuse: 'template', documentIds: [] }), [])
  for (const query of [[], { limit: '2' }, { offset: 0.5 }, { match: 'unknown' }, { order: 'unknown' }, { reuse: 'unknown' }, { documentIds: [false] }, { unsupported: true }])
    assert.notEqual(validateJsonSchemaValue(libraryQuerySchema, query).length, 0)
})

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-discovery-')), outside = await mkdtemp(join(tmpdir(), 'rove-document-outside-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null }), service = new EditorService()
  t.after(async () => { await service.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }) })
  const host = await editorHostFixture(runtime.ctx, 'discovery')
  const calls: string[] = [], gates = new Map<string, () => Promise<void>>()
  const request: Request = async <T>(method: string, args: Record<string, unknown> = {}) => {
    calls.push(method)
    const value = await host<T>(method, args)
    await gates.get(method)?.()
    return value
  }
  const info = await request<EditorInfo>('info')
  info.settings = await request('configure', { revision: info.settings.revision, value: { autoSave: false } })
  const editor = service.create(info, request), id = service.list(info.workspaceId)[0]!.id
  let note = await request<NoteRecord>('notes.create', { title: 'Discovery native', folder: 'Notes' })
  note = await request<NoteRecord>('notes.save', { path: note.path, version: note.version, document: { ...note.document, tags: ['lab'], blocks: [{ id: 'opaque', type: 'fixture.opaque', props: { payload: { exact: [1, true, null] } }, content: [{ type: 'text', text: 'Discovery body', styles: {} }] }] } })
  await mkdir(join(root, 'Private'))
  await writeFile(join(root, 'Private/outside.rove.json'), JSON.stringify({ ...note.document, id: crypto.randomUUID(), title: 'Discovery outside configured roots' }))
  const markdown = '\uFEFF---\r\ntags: [lab]\r\n---\r\n# Discovery Markdown\r\n\r\nExact source\n[[extension syntax]]\r\n'
  await mkdir(join(root, 'docs')); await writeFile(join(root, 'docs/note.md'), markdown)
  return { root, outside, runtime, request, service, editor, id, info, note, markdown, calls, gates }
}

test('public discovery reads unopened mixed documents through the original Host without navigation or writes', async t => {
  const f = await fixture(t), before = f.editor.getSnapshot(), navigation = structuredClone(f.editor.documents.getSnapshot().navigation)
  const original = await readFile(join(f.root, f.note.path), 'utf8')
  assert.deepEqual(f.service.listDocuments(f.info.workspaceId), [])
  assert.deepEqual(f.service.listEditors(f.info.workspaceId), [{ editorId: f.id, instanceId: before.instanceId, viewId: f.info.identity === 'builtin:text-editor' ? 'rove-builtin-text-editor' : f.info.name + '-editor', workspaceId: f.info.workspaceId,
    root: f.root, name: f.info.name, libraryFolders: ['Notes'] }])
  assert.deepEqual(f.service.listEditors('another-workspace'), [])
  const found = await f.service.searchDocuments(f.id, { text: 'Discovery', tag: 'lab', limit: 1 })
  assert.equal(found.total, 2); assert.equal(found.notes.length, 1); assert.deepEqual(found.errors, [])
  const next = await f.service.searchDocuments(f.id, { text: 'Discovery', tag: 'lab', limit: 1, offset: 1 })
  assert.notEqual(next.notes[0]!.id, found.notes[0]!.id)
  assert.equal((await f.service.searchDocuments(f.id, { text: 'outside configured roots' })).total, 0)
  const saved = await f.service.readSavedDocument(f.id, f.note.path)
  assert.equal(saved.kind, 'document'); assert.equal(saved.origin, 'saved'); assert.equal(saved.editorId, f.id)
  if (saved.kind !== 'document') assert.fail('Expected a native document')
  assert.deepEqual(saved.document, f.note.document); assert.equal('instanceId' in saved, false)
  saved.document.title = 'Caller mutation'
  const again = await f.service.readSavedDocument(f.id, f.note.path)
  assert.equal(again.kind === 'document' && again.document.title, 'Discovery native')
  const source = await f.service.readSavedDocument(f.id, 'docs/note.md')
  assert.equal(source.kind === 'markdown' && source.source, f.markdown)
  assert.equal(source.origin, 'saved'); assert.equal('revision' in source, false)
  assert.deepEqual(f.editor.documents.getSnapshot().navigation, navigation)
  assert.deepEqual(f.service.listDocuments(f.info.workspaceId), [])
  assert.equal(f.editor.getSnapshot().documentId, before.documentId); assert.equal(f.editor.getSnapshot().revision, before.revision)
  assert.equal(await readFile(join(f.root, f.note.path), 'utf8'), original)
  assert.equal(await readFile(join(f.root, 'docs/note.md'), 'utf8'), f.markdown)
  await writeFile(join(f.root, 'docs/note.md'), '# External revision\r\n')
  const changed = await f.service.readSavedDocument(f.id, 'docs/note.md')
  assert.equal(changed.kind === 'markdown' && changed.source, '# External revision\r\n'); assert.notEqual(changed.version, source.version)
  await assert.rejects(f.service.searchDocuments(f.id, { limit: 201 }), /search page/)
  await assert.rejects(f.service.searchDocuments(f.id, { offset: -1 }), /search page/)
  await assert.rejects(f.service.searchDocuments(f.id, { text: 'x'.repeat(1001) }), /search filter/)
  await assert.rejects(f.service.searchDocuments(f.id, { documentIds: Array(10001).fill(f.note.document.id) }), /search identities/)
  assert.equal(f.runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})

test('explicit cross-format opens retain manual drafts and undo while saved reads remain separate from live targets', async t => {
  const f = await fixture(t), opened = await f.service.openDocument(f.id, 'docs/note.md')
  assert.equal(opened.kind, 'markdown'); assert.equal(f.editor.documents.getSnapshot().navigation.surface, 'source')
  const before = f.editor.getSnapshot()
  f.service.applyEdit(f.id, { ...before, from: before.text.length, to: before.text.length, text: 'Unsaved local words' })
  const dirty = f.editor.getSnapshot()
  assert.equal(dirty.dirty, true); assert.equal(dirty.canUndo, true)
  const saved = await f.service.readSavedDocument(f.id, 'docs/note.md')
  assert.equal(saved.kind === 'markdown' && saved.source, f.markdown)
  await f.service.openDocument(f.id, f.note.path)
  assert.equal(f.editor.documents.getSnapshot().navigation.surface, 'document')
  const returned = await f.service.openDocument(f.id, 'docs/note.md')
  assert.equal(returned.kind, 'markdown'); assert.equal(returned.current.documentId, dirty.documentId)
  assert.equal(returned.current.revision, dirty.revision); assert.equal(f.editor.getSnapshot().text, dirty.text)
  assert.equal(f.editor.getSnapshot().canUndo, true)
  f.editor.undo(); assert.equal(f.editor.getSnapshot().text, before.text)
  assert.equal(await readFile(join(f.root, 'docs/note.md'), 'utf8'), f.markdown)
  await f.service.openDocument(f.id, f.note.path)
  const read = f.service.readDocument(f.id)
  const proposal = f.service.proposeDocumentEdit(f.id, { ...read, summary: 'Edit a discovered note', operations: [{ kind: 'title', title: 'Reviewed discovery' }] })
  assert.equal(JSON.parse(await readFile(join(f.root, f.note.path), 'utf8')).title, 'Discovery native')
  const receipt = await f.service.acceptDocumentEdit(f.id, proposal.id); await f.editor.documents.flushAll()
  assert.equal(JSON.parse(await readFile(join(f.root, f.note.path), 'utf8')).title, 'Reviewed discovery')
  await f.service.undoDocumentEdit(f.id, receipt); await f.editor.documents.flushAll()
  assert.equal(JSON.parse(await readFile(join(f.root, f.note.path), 'utf8')).title, 'Discovery native')
  const diskTarget = await f.service.readSavedDocument(f.id, f.note.path)
  assert.throws(() => f.service.proposeDocumentEdit(f.id, { ...diskTarget, summary: 'Wrong target', operations: [{ kind: 'title', title: 'No' }] } as unknown as DocumentEditRequest), /document changed/)
})

test('saved reads preserve original file limits and path policy without creating missing files', async t => {
  const f = await fixture(t)
  for (const path of ['../outside.md', '/etc/passwd', 'docs/../note.md', 'Notes/../bad.rove.json', 'image.png'])
    await assert.rejects(f.service.readSavedDocument(f.id, path), /valid location/)
  await writeFile(join(f.outside, 'outside.md'), 'Private outside bytes')
  await symlink(f.outside, join(f.root, 'escape'))
  await assert.rejects(f.service.readSavedDocument(f.id, 'escape/outside.md'), /workspace/)
  await assert.rejects(f.service.readSavedDocument(f.id, 'missing.md'), /does not exist/)
  await assert.rejects(readFile(join(f.root, 'missing.md')), { code: 'ENOENT' })
  await writeFile(join(f.root, 'large.md'), 'x'.repeat(1048577))
  await assert.rejects(f.service.readSavedDocument(f.id, 'large.md'), /large|limit|1048576|exceeds/i)
  await writeFile(join(f.root, 'binary.md'), Buffer.from([0, 1, 2]))
  await assert.rejects(f.service.readSavedDocument(f.id, 'binary.md'), /Binary/)
  assert.deepEqual(f.service.listDocuments(f.info.workspaceId), [])
  assert.equal(f.editor.getSnapshot().path, '')
})

test('stopping the editor rejects late saved reads and search results without reviving navigation', async t => {
  const f = await fixture(t), { promise, resolve } = Promise.withResolvers<void>()
  let waiting = 0
  for (const method of ['notes.open', 'open', 'library.search']) f.gates.set(method, async () => { waiting++; await promise })
  const pending = Promise.allSettled([f.service.readSavedDocument(f.id, f.note.path), f.service.readSavedDocument(f.id, 'docs/note.md'), f.service.searchDocuments(f.id)])
  for (let i = 0; waiting < 3 && i < 200; i++) await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(waiting, 3)
  await f.service.dispose(); resolve()
  for (const result of await pending) { assert.equal(result.status, 'rejected'); if (result.status === 'rejected') assert.match(String(result.reason), /stopped/) }
  assert.throws(() => f.service.searchDocuments(f.id), /unavailable/)
  assert.throws(() => f.service.readSavedDocument(f.id, f.note.path), /unavailable/)
  assert.deepEqual(f.service.list(f.info.workspaceId), [])
  assert.deepEqual(f.service.listEditors(f.info.workspaceId), [])
})
