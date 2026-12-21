import test from 'node:test'
import assert from 'node:assert/strict'
import { Schema } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { captureCommentPassage } from '../src/client/document-comment-anchors.js'
import { DocumentCommentStore, commentThreadData } from '../src/client/document-comment-store.js'
import { DocumentSession } from '../src/client/documents.js'
import { suggestionIssue, validateDocumentSuggestion, type DocumentSuggestion, type DocumentThread } from '../src/shared/document-comments.js'
import { validateDocument, type NoteRecord } from '../src/shared/document.js'
import { mergeDocuments } from '../src/shared/document-merge.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

const schema = new Schema({ nodes: { doc: { content: 'blockGroup' }, blockGroup: { content: 'blockContainer+' }, blockContainer: { content: 'paragraph', attrs: { id: { default: '' } } }, paragraph: { content: 'text*' }, text: {} } })
const pm = (text = 'A useful passage.') => schema.node('doc', null, schema.node('blockGroup', null, schema.node('blockContainer', { id: 'body' }, schema.node('paragraph', null, schema.text(text)))))
const suggestion = (): DocumentSuggestion => ({ passage: captureCommentPassage(pm(), 5, 11), replacements: ['clearer'] })
const at = '2026-12-15T01:00:00.000Z'
function native(): NoteRecord {
  const id = crypto.randomUUID(), commentId = crypto.randomUUID(), author = crypto.randomUUID()
  const thread: DocumentThread = { id, createdAt: at, quote: 'useful', anchors: [], initialCommentId: commentId,
    comments: { [commentId]: { id: commentId, userId: author, createdAt: at, updatedAt: at, body: [{ id: 'explanation', type: 'paragraph', content: [] }], suggestion: suggestion() } } }
  return { path: 'Notes/suggestions.rove.json', version: '1', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Suggestions', createdAt: at, updatedAt: at,
    blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'A useful passage.', styles: {} }] }], tags: [], properties: {}, comments: { [id]: thread } } }
}
async function fixture(t: test.TestContext, changed = false) {
  let disk = native(), denied = false
  const info: EditorInfo = { name: 'suggestions', workspaceId: crypto.randomUUID(), root: '/workspace', maxBytes: 1e6,
    settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  const request: Request = async (method, args) => {
    if (method === 'notes.open') return structuredClone(disk) as never
    if (method === 'notes.save') {
      if (denied) throw new Error('Write permission denied.')
      assert.equal(args!.version, disk.version)
      disk = { ...disk, document: validateDocument(structuredClone(args!.document)), version: String(Number(disk.version) + 1) }
      return structuredClone(disk) as never
    }
    throw new Error(method)
  }
  const notes = new DocumentSession(info, request); await notes.open(disk.path)
  const id = disk.document.id, threadId = Object.keys(disk.document.comments!)[0]!, commentId = disk.document.comments![threadId]!.initialCommentId!
  const store = new DocumentCommentStore(notes, id, notes.document(id)!.epoch, 0, () => ({ prosemirrorState: EditorState.create({ doc: pm(changed ? 'A useful passage. Changed context.' : undefined) }) }) as never, notes.commentAuthor)
  t.after(async () => { denied = false; store.dispose(); await notes.dispose() })
  return { notes, store, id, threadId, commentId, read: () => structuredClone(disk), deny: () => { denied = true } }
}

test('suggestions validate original captures, replacements, deletion, limits and durable decisions', () => {
  const value = suggestion(); validateDocumentSuggestion(value)
  validateDocumentSuggestion({ ...value, replacements: [''] })
  assert.match(suggestionIssue(value.passage, ['useful'])!, /Change at least/)
  for (const replacements of [[], ['a', 'b'], [false], ['x'.repeat(65537)]]) assert.throws(() => validateDocumentSuggestion({ ...value, replacements }))
  for (const decision of [{ accepted: 'yes', at, by: crypto.randomUUID() }, { accepted: true, at: 'invalid', by: crypto.randomUUID() }, { accepted: true, at, by: 'stranger' }])
    assert.throws(() => validateDocumentSuggestion({ ...value, decision }))
  const record = native(); assert.equal(JSON.stringify(validateDocument(JSON.parse(JSON.stringify(record.document)))), JSON.stringify(record.document))
  const thread = Object.values(record.document.comments!)[0]!
  assert.equal(JSON.stringify(commentThreadData(thread).comments[0]!.metadata.suggestion), JSON.stringify(value))
})

test('rejection saves only the decision through the original buffer and refuses duplicate decisions', async t => {
  const f = await fixture(t), original = f.read().document.blocks
  await f.store.rejectSuggestion(f.threadId, f.commentId); await f.notes.flush(f.id)
  assert.deepEqual(f.read().document.blocks, original)
  const decision = f.read().document.comments![f.threadId]!.comments[f.commentId]!.suggestion!.decision!
  assert.equal(decision.accepted, false); assert.equal(decision.by, f.notes.commentAuthor)
  await assert.rejects(f.store.rejectSuggestion(f.threadId, f.commentId), /already been decided/)
  await assert.rejects(f.store.acceptSuggestion(f.threadId, f.commentId), /already been decided/)
  assert.doesNotThrow(() => validateDocument(JSON.parse(JSON.stringify(f.read().document))))
})

test('stale text, reading mode, failed writes and stopped owners refuse suggested changes', async t => {
  const f = await fixture(t, true), original = f.read()
  await assert.rejects(f.store.acceptSuggestion(f.threadId, f.commentId), /passage changed/)
  assert.deepEqual(f.read(), original)
  f.notes.setReading(true)
  await assert.rejects(f.store.rejectSuggestion(f.threadId, f.commentId), /not available/)
  f.notes.setReading(false); f.deny(); f.notes.update({ title: 'Retain failed writing' }); await f.notes.flush(f.id)
  assert.match(f.notes.document(f.id)!.error, /permission/)
  await assert.rejects(f.store.acceptSuggestion(f.threadId, f.commentId), /not available/)
  f.store.dispose(); await assert.rejects(f.store.rejectSuggestion(f.threadId, f.commentId), /not available/)
  assert.deepEqual(f.read(), original)
})

test('competing decisions require original reviewed merge instead of silently choosing one', () => {
  const original = native().document, local = structuredClone(original), remote = structuredClone(original)
  const threadId = Object.keys(original.comments!)[0]!, commentId = original.comments![threadId]!.initialCommentId!
  local.comments![threadId]!.comments[commentId]!.suggestion!.decision = { accepted: true, at, by: crypto.randomUUID() }
  remote.comments![threadId]!.comments[commentId]!.suggestion!.decision = { accepted: false, at, by: crypto.randomUUID() }
  const result = mergeDocuments(original, local, remote)
  assert.ok(result.unresolved > 0)
  const chosen = mergeDocuments(original, local, remote, Object.fromEntries(result.conflicts.map(conflict => [conflict.id, 'disk'])))
  assert.equal(chosen.unresolved, 0)
  assert.deepEqual(chosen.document.comments![threadId]!.comments[commentId]!.suggestion!.decision, remote.comments![threadId]!.comments[commentId]!.suggestion!.decision)
})
