import test from 'node:test'
import { mkdtemp, mkdir, readFile, writeFile, chmod, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import assert from 'node:assert/strict'
import { Schema } from 'prosemirror-model'
import { EditorState, TextSelection } from 'prosemirror-state'
import { history, undo, redo } from 'prosemirror-history'
import { commentAnchors, captureCommentAnchors, restoreCommentAnchors } from '../src/client/document-comment-anchors.js'
import { DocumentCommentStore, commentThreadData } from '../src/client/document-comment-store.js'
import { DocumentSession } from '../src/client/documents.js'
import { DocumentBuffer } from '../src/client/document-buffer.js'
import { mergeDocuments } from '../src/shared/document-merge.js'
import { validateDocument, type NoteDocument, type NoteRecord } from '../src/shared/document.js'
import { validateCommentBody, type DocumentThread } from '../src/shared/document-comments.js'
import { captureReusable, instantiateTemplate } from '../src/shared/document-reuse.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

const schema = new Schema({ nodes: { doc: { content: 'blockGroup' }, blockGroup: { content: 'blockContainer+' }, blockContainer: { content: 'paragraph blockGroup?', attrs: { id: { default: '' } } }, paragraph: { content: 'inline*' }, text: { group: 'inline' } },
  marks: { comment: { attrs: { threadId: {}, orphan: { default: false } }, inclusive: false, excludes: '' }, strong: {} } })
const pm = (text = 'A useful passage.') => schema.node('doc', null,
  schema.node('blockGroup', null, schema.node('blockContainer', { id: 'body' }, schema.node('paragraph', null, schema.text(text)))))
const body = (text: string) => [{ id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'text', text, styles: {} }] }]
const thread = (): DocumentThread => { const id = crypto.randomUUID(), commentId = crypto.randomUUID(), userId = crypto.randomUUID(); return { id, createdAt: '2026-12-15T00:00:00.000Z', quote: 'useful', anchors: [], comments: { [commentId]: { id: commentId, userId, createdAt: '2026-12-15T00:00:00.000Z', updatedAt: '2026-12-15T00:00:00.000Z', body: body('Review this.') } } } }
const note = (value = thread()): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), createdAt: value.createdAt, updatedAt: value.createdAt, title: 'Comments', tags: [], properties: {}, blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'A useful passage.', styles: {} }] }], comments: { [value.id]: value } })
const record = (document = note()): NoteRecord => ({ path: 'Notes/comments.rove.json', version: '1', document })
const info: EditorInfo = { name: 'comments', workspaceId: 'comment-test', root: '/workspace', maxBytes: 1e6, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }

test('native comment anchors survive serialization, text edits, undo, redo and block relocation', () => {
  const discussion = thread(), id = discussion.id
  let state = EditorState.create({ doc: pm(), plugins: [history()] })
  state = state.apply(state.tr.addMark(5, 11, schema.marks.comment!.create({ threadId: id })))
  let comments = captureCommentAnchors(state.doc, { [id]: discussion })!
  assert.deepEqual(comments[id]!.anchors, [{ blockId: 'body', from: 3, to: 9, text: 'useful' }])
  assert.ok(restoreCommentAnchors(pm(), JSON.parse(JSON.stringify(comments))).eq(state.doc))
  state = state.apply(state.tr.insertText('very ', 5))
  comments = captureCommentAnchors(state.doc, comments)!
  assert.equal(comments[id]!.anchors[0]!.text, 'useful')
  assert.equal(comments[id]!.anchors[0]!.from, 8)
  state = state.apply(state.tr.delete(10, 16))
  assert.equal(captureCommentAnchors(state.doc, comments)![id]!.anchors.length, 0)
  assert.ok(undo(state, transaction => { state = state.apply(transaction) }))
  assert.ok(commentAnchors(state.doc).has(id))
  assert.ok(redo(state, transaction => { state = state.apply(transaction) }))
  assert.equal(commentAnchors(state.doc).size, 0)
  const restored = restoreCommentAnchors(pm('A very useful passage.'), comments)
  const blocks = restored.firstChild!, moved = schema.node('doc', null, schema.node('blockGroup', null, [schema.node('blockContainer', { id: 'first' }, schema.node('paragraph')), blocks.firstChild!]))
  assert.deepEqual(commentAnchors(moved).get(id), comments[id]!.anchors)
})

test('overlapping formatted marks retain distinct discussions; changed references never guess a target', () => {
  const a = thread(), b = thread()
  let state = EditorState.create({ doc: pm() })
  state = state.apply(state.tr.addMark(5, 11, schema.marks.comment!.create({ threadId: a.id })).addMark(8, 19, schema.marks.comment!.create({ threadId: b.id })).addMark(6, 9, schema.marks.strong!.create()))
  const comments = captureCommentAnchors(state.doc, { [a.id]: a, [b.id]: b })!
  assert.equal(comments[a.id]!.anchors.length, 1)
  assert.equal(comments[b.id]!.anchors.length, 1)
  assert.equal(commentAnchors(restoreCommentAnchors(pm('A changed passage.'), comments)).size, 0)
  const resolved = structuredClone(comments); resolved[a.id]!.resolution = { resolved: true, at: a.createdAt, by: crypto.randomUUID() }
  assert.ok(restoreCommentAnchors(pm(), resolved).nodeAt(5)!.marks.some(mark => mark.attrs.threadId === a.id && mark.attrs.orphan))
})

test('malformed dates, anchors, body schemas and script links are rejected before saving', () => {
  const document = note(), id = Object.keys(document.comments!)[0]!
  document.comments![id]!.anchors = [{ blockId: 'body', from: 1, to: 4, text: 'bad' }]
  assert.equal(validateDocument(document), document)
  for (const edit of [(n: NoteDocument) => { n.comments![id]!.anchors[0]!.to = 2 }, (n: NoteDocument) => { n.comments![id]!.createdAt = 'yesterday' }, (n: NoteDocument) => { Object.values(n.comments![id]!.comments)[0]!.deletedAt = n.createdAt }]) {
    const copy = structuredClone(document); edit(copy); assert.throws(() => validateDocument(copy), /comments/)
  }
  assert.throws(() => validateCommentBody([{ id: 'body', type: 'image', content: [] }]), /comments/)
  const duplicate = body('Duplicate'); assert.throws(() => validateCommentBody([...duplicate, ...duplicate]), /comments/)
  assert.throws(() => validateCommentBody([{ id: 'body', type: 'paragraph', content: [{ type: 'link', href: 'https://example.com', content: [{ type: 'link', href: 'https://example.org', content: [] }] }] }]), /comments/)
  assert.throws(() => validateCommentBody([{ id: 'body', type: 'paragraph', content: [{ type: 'link', href: 'javascript:alert(1)', content: [] }] }]), /comments/)
})

test('templates start new discussions rather than inheriting old participant comments', () => {
  const original = note(), template = captureReusable(original, 'template')
  assert.equal(template.comments, undefined); assert.equal(instantiateTemplate({ ...original, reuse: 'template' }).comments, undefined)
  assert.ok(original.comments)
})

function clients() {
  let disk = record(), denied = false, revision = 1
  const request: Request = async (method, args) => {
    if (method === 'notes.open') return structuredClone(disk) as never
    if (method === 'notes.save') {
      if (denied) throw new Error('Write permission denied.')
      if (args!.version !== disk.version) throw new Error('The file changed outside this editor.')
      disk = { ...disk, version: String(++revision), document: validateDocument(structuredClone(args!.document)) }
      return structuredClone(disk) as never
    }
    throw new Error(method)
  }
  return { request, read: () => structuredClone(disk), deny: () => { denied = true } }
}

test('independent clients retain both replies through the original reviewed file merge and restart', async t => {
  const f = clients(), first = new DocumentSession({ ...info, identity: crypto.randomUUID() }, f.request), second = new DocumentSession({ ...info, identity: crypto.randomUUID() }, f.request)
  t.after(async () => { await first.dispose(); await second.dispose() })
  await first.open(f.read().path); await second.open(f.read().path)
  const id = f.read().document.id, threadId = Object.keys(f.read().document.comments!)[0]!
  const a = new DocumentCommentStore(first, id, first.document(id)!.epoch, 0, () => { throw new Error('Replies do not create editor views.') }, crypto.randomUUID())
  const b = new DocumentCommentStore(second, id, second.document(id)!.epoch, 0, () => { throw new Error('Replies do not create editor views.') }, crypto.randomUUID())
  t.after(() => { a.dispose(); b.dispose() })
  await a.addComment({ threadId, comment: { body: body('First client reply') } }); await b.addComment({ threadId, comment: { body: body('Second client reply') } })
  await first.flush(id); await second.flush(id)
  assert.equal(second.document(id)!.conflict, true)
  const base = second.document(id)!.base!.document, local = second.document(id)!.current.document, merged = mergeDocuments(base, local, f.read().document)
  assert.equal(merged.unresolved, 0); assert.equal(Object.keys(merged.document.comments![threadId]!.comments).length, 3)
  const captured = new DocumentBuffer({ ...f.read(), document: merged.document }, 1, f.request, () => {})
  captured.update({ comments: merged.document.comments }); await captured.flush()
  assert.equal(captured.getSnapshot().dirty, false)
  const reopened = new DocumentBuffer(f.read(), 1, f.request, () => {})
  assert.equal(Object.keys(reopened.getSnapshot().current.document.comments![threadId]!.comments).length, 3)
  await a.resolveThread({ threadId }); first.setReading(true)
  await assert.rejects(a.addComment({ threadId, comment: { body: body('Forbidden') } }), /not available/)
  first.setReading(false); f.deny(); await first.flush()
  assert.match(first.document(id)!.error, /permission denied/); assert.equal(first.document(id)!.dirty, true)
})

test('concurrent deletion and a new reply or body edit require a whole-record decision', () => {
  const base = note(), id = Object.keys(base.comments!)[0]!, cid = Object.keys(base.comments![id]!.comments)[0]!
  const local = structuredClone(base), disk = structuredClone(base), replyId = crypto.randomUUID()
  local.comments![id]!.deletedAt = base.updatedAt
  disk.comments![id]!.comments[replyId] = { ...disk.comments![id]!.comments[cid]!, id: replyId, body: body('Do not hide this reply.') }
  const result = mergeDocuments(base, local, disk)
  assert.equal(result.unresolved, 1)
  const chosen = mergeDocuments(base, local, disk, { [result.conflicts[0]!.id]: 'disk' })
  assert.equal(chosen.document.comments![id]!.deletedAt, undefined); assert.equal(Object.keys(chosen.document.comments![id]!.comments).length, 2)
  delete local.comments![id]!.deletedAt
  delete local.comments![id]!.comments[cid]!.body; local.comments![id]!.comments[cid]!.deletedAt = base.updatedAt
  disk.comments![id]!.comments[cid]!.body = body('An edited comment')
  assert.equal(mergeDocuments(base, local, disk).unresolved, 1)
})


test('original Host rejects stale comment writes and actual filesystem denial without losing the saved document', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-comment-host-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await chmod(join(root, 'Notes'), 0o755); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  await mkdir(join(root, 'Notes'), { recursive: true }); await writeFile(join(root, 'Notes/shared.rove.json'), JSON.stringify(note()))
  const first = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root), second = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root)
  const original = await first.open('Notes/shared.rove.json'), other = await second.open(original.path), id = Object.keys(original.document.comments!)[0]!
  const local = structuredClone(original.document), external = structuredClone(other.document)
  const cid = Object.keys(local.comments![id]!.comments)[0]!, one = crypto.randomUUID(), two = crypto.randomUUID()
  local.comments![id]!.comments[one] = { ...local.comments![id]!.comments[cid]!, id: one, body: body('First independent writer') }
  external.comments![id]!.comments[two] = { ...external.comments![id]!.comments[cid]!, id: two, body: body('Second independent writer') }
  const saved = await first.save(original.path, local, original.version)
  await assert.rejects(second.save(other.path, external, other.version), /changed outside/)
  const merged = mergeDocuments(original.document, external, saved.document)
  assert.equal(merged.unresolved, 0)
  const combined = await second.save(other.path, merged.document, saved.version)
  const reopened = await first.open(original.path)
  assert.equal(Object.keys(reopened.document.comments![id]!.comments).length, 3)
  const bytes = await readFile(join(root, original.path), 'utf8')
  await chmod(join(root, 'Notes'), 0o555)
  await assert.rejects(first.save(original.path, { ...combined.document, title: 'Denied change' }, combined.version), /EACCES|permission|denied/i)
  assert.equal(await readFile(join(root, original.path), 'utf8'), bytes)
})

test('local attribution survives a session restart and replaces malformed stored identity', async () => {
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const request: Request = async () => { throw new Error('No file access required.') }
  try {
    const first = new DocumentSession(info, request), second = new DocumentSession(info, request)
    assert.equal(first.commentAuthor, second.commentAuthor); await first.dispose(); await second.dispose()
    storage.set('rove.editor.comment-author.v1', JSON.stringify({ id: false }))
    const repaired = new DocumentSession(info, request); assert.match(repaired.commentAuthor, /^[a-f\d-]{36}$/i); await repaired.dispose()
  } finally { Reflect.deleteProperty(globalThis, 'localStorage') }
})


test('the original comment stays first when another client clock is earlier', () => {
  const value = thread(), initial = Object.keys(value.comments)[0]!, reply = crypto.randomUUID()
  value.initialCommentId = initial
  value.comments[reply] = { ...value.comments[initial]!, id: reply, createdAt: '2025-01-01T00:00:00.000Z', body: body('Earlier client clock') }
  assert.equal(commentThreadData(value).comments[0]!.id, initial)
  delete value.initialCommentId
  assert.equal(commentThreadData(value).comments[0]!.id, initial, 'existing files recover their initial comment from the thread creation timestamp')
})
