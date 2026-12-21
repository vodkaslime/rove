import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Schema } from 'prosemirror-model'
import { Transform } from 'prosemirror-transform'
import { DocumentSession } from '../src/client/documents.js'
import { captureCommentPassage, resolveCommentPassage } from '../src/client/document-comment-anchors.js'
import { commentDraftKey, commentDraftTarget, commentBodyIssue, removeUnsupportedCommentLinks, validateCommentDraft, type DocumentCommentDraft } from '../src/shared/document-comment-drafts.js'
import { validateCommentBody } from '../src/shared/document-comments.js'
import type { NoteRecord } from '../src/shared/document.js'
import { VALID_LINK_PROTOCOLS } from '@blocknote/core/extensions'
import type { DocumentComments } from '../src/shared/document-comments.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

const schema = new Schema({ nodes: { doc: { content: 'blockGroup' }, blockGroup: { content: 'blockContainer+' }, blockContainer: { content: 'paragraph', attrs: { id: { default: '' } } }, paragraph: { content: 'text*' }, text: {} }, marks: { comment: { attrs: { threadId: {} }, excludes: '' }, bold: {} } })
const block = (id: string, text: string) => schema.node('blockContainer', { id }, schema.node('paragraph', null, schema.text(text)))
const doc = (...blocks: ReturnType<typeof block>[]) => schema.node('doc', null, schema.node('blockGroup', null, blocks))
const original = () => doc(block('body', 'A useful passage.'), block('other', 'Another paragraph.'))
const body = (text: string) => [{ id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'text', text, styles: {} }] }]
const draft = (documentId: string, slot = 0, text = 'Keep this private.') : DocumentCommentDraft => ({ documentId, slot, body: body(text), passage: JSON.parse(JSON.stringify(captureCommentPassage(original(), 5, 11))) })

test('private suggested replacements retain exact input across restart and reject superseded composers', async t => {
  const f = fixture(t), session = f.create(); await session.open(f.record.path)
  const value = draft(f.id); session.keepCommentDraft(value, session.document(f.id)!.epoch)
  const first = session.updateCommentDraftReplacements(value, ['proposed text'])
  assert.throws(() => session.updateCommentDraftReplacements(value, ['stale owner']), /changed/)
  session.updateCommentDraftReplacements(first, ['x'.repeat(65537)])
  assert.equal(session.document(f.id)!.dirty, false)
  await session.dispose(); const restored = f.create(); await restored.initialize()
  assert.equal(restored.commentDraft(f.id, 0)!.replacements![0]!.length, 65537)
  const without = restored.updateCommentDraftReplacements(restored.commentDraft(f.id, 0)!)
  assert.equal(without.replacements, undefined); assert.deepEqual(without.body, value.body)
})

test('serialized draft references follow block movement and ignore unrelated discussion marks', () => {
  const reference = JSON.parse(JSON.stringify(captureCommentPassage(original(), 5, 11)))
  const changed = new Transform(original()).addMark(5, 11, schema.marks.comment!.create({ threadId: crypto.randomUUID() })).doc
  assert.deepEqual(resolveCommentPassage(changed, reference), { from: 5, to: 11 })
  const moved = doc(block('other', 'Changed unrelated block.'), changed.firstChild!.firstChild!)
  const resolved = resolveCommentPassage(moved, reference)!
  assert.equal(moved.textBetween(resolved.from, resolved.to), 'useful')
  assert.ok(resolved.from > 5)
})

test('changed context, duplicated words, replaced blocks and reversed multi-block order cannot retarget a draft', () => {
  const reference = captureCommentPassage(original(), 5, 11)
  for (const changed of [doc(block('body', 'A useful passage. Changed.')), doc(block('body', 'A useful useful passage.')), doc(block('new', 'A useful passage.'))])
    assert.equal(resolveCommentPassage(changed, reference), undefined)
  const multi = captureCommentPassage(original(), 5, original().content.size - 3)
  assert.ok(resolveCommentPassage(original(), JSON.parse(JSON.stringify(multi))))
  assert.equal(resolveCommentPassage(doc(block('other', 'Another paragraph.'), block('body', 'A useful passage.')), multi), undefined)
  const formatted = new Transform(original()).addMark(5, 11, schema.marks.bold!.create()).doc
  assert.equal(resolveCommentPassage(formatted, reference), undefined)
})

test('private drafts retain long unposted input while posted comments keep their original limits', () => {
  const value = draft(crypto.randomUUID(), 0, 'a'.repeat(65537))
  assert.doesNotThrow(() => validateCommentDraft(value)); assert.throws(() => validateCommentBody(value.body))
  for (const edit of [(d: DocumentCommentDraft) => { d.slot = 2 }, (d: DocumentCommentDraft) => { d.threadId = crypto.randomUUID() }, (d: DocumentCommentDraft) => { d.passage!.anchors[0]!.to++ }]) {
    const copy = structuredClone(value); edit(copy); assert.throws(() => validateCommentDraft(copy))
  }
})

function fixture(t: TestContext) {
  const storage = new Map<string, string>(), writes: string[] = [], sessions: DocumentSession[] = []
  let denied = false, unreadable = false
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => { if (unreadable) throw new Error('Read denied'); return storage.get(key) ?? null },
    setItem: (key: string, value: string) => { if (denied) throw new Error('Storage denied'); writes.push(key); storage.set(key, value) },
  } })
  const id = crypto.randomUUID(), at = '2026-12-15T00:00:00.000Z'
  const record: NoteRecord = { path: 'Notes/discussion.rove.json', version: '1', document: { format: 'rove-document', schemaVersion: 1, id, title: 'Discussion', createdAt: at, updatedAt: at, blocks: body('A useful passage.'), tags: [], properties: {} } }
  const info: EditorInfo = { name: 'drafts', workspaceId: crypto.randomUUID(), root: '/workspace', maxBytes: 1e6, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
  const request: Request = async (method) => {
    if (method === 'notes.open') return structuredClone(record) as never
    if (method === 'notes.list') return { notes: [{ id, path: record.path, title: 'Discussion', updatedAt: at, tags: [], excerpt: '' }], errors: [] } as never
    throw new Error('Private drafts must not write document files: ' + method)
  }
  const create = (fallback?: ReturnType<DocumentSession['recoveryDraft']>) => { const session = new DocumentSession(info, request, undefined, fallback); sessions.push(session); return session }
  t.after(async () => { denied = unreadable = false; for (const session of sessions) await session.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  return { create, record, id, storage, writes, key: 'rove.documents.pending.v2.' + info.workspaceId + ':drafts', deny: (value: boolean) => { denied = value }, unreadable: (value: boolean) => { unreadable = value } }
}

test('private pane drafts survive close/reopen, stop without a mounted canvas, and restart independently', async t => {
  const f = fixture(t), session = f.create(); await session.open(f.record.path)
  const epoch = session.document(f.id)!.epoch, left = draft(f.id), right = draft(f.id, 1, 'Independent right pane')
  session.keepCommentDraft(left, epoch); session.showInOtherPane(); session.keepCommentDraft(right, epoch)
  assert.equal(session.getSnapshot().anyDirty, true); assert.equal(session.getSnapshot().allDurable, true)
  assert.equal(session.document(f.id)!.dirty, false); assert.equal(session.document(f.id)!.current.document.comments, undefined)
  await session.closeDocument(f.id); assert.deepEqual(session.commentDraft(f.id, 0), left)
  await session.open(f.record.path); assert.deepEqual(session.commentDraft(f.id, 1), right)
  await session.dispose()
  const unmounted = f.create(); assert.deepEqual(unmounted.commentDraft(f.id, 0), left); await unmounted.dispose()
  const restored = f.create(); await restored.initialize()
  assert.deepEqual(restored.commentDraft(f.id, 0), left); assert.deepEqual(restored.commentDraft(f.id, 1), right)
  restored.discardCommentDraft(f.id, 0)
  assert.deepEqual(restored.commentDraft(f.id, 1), right)
})

test('a closed-pane draft can be explicitly continued without stealing a visible peer draft', async t => {
  const f = fixture(t), session = f.create(); await session.open(f.record.path)
  const epoch = session.document(f.id)!.epoch
  session.keepCommentDraft(draft(f.id), epoch); session.showInOtherPane()
  assert.equal(session.otherCommentDraft(f.id, 1), undefined)
  assert.throws(() => session.continueOtherCommentDraft(f.id, 1, epoch))
  session.closePane(0)
  assert.ok(session.otherCommentDraft(f.id, 1)); session.continueOtherCommentDraft(f.id, 1, epoch)
  assert.equal(session.commentDraft(f.id, 0), undefined); assert.equal(session.commentDraft(f.id, 1)?.slot, 1)
  session.setReading(true, 1)
  assert.throws(() => session.keepCommentDraft(draft(f.id, 1), epoch), /not available/)
  session.setReading(false, 1); assert.throws(() => session.keepCommentDraft(draft(f.id, 1), epoch + 1), /not available/)
})

test('original recovery readback detects denial, corruption and unavailable reads, and retains fallback', async t => {
  const f = fixture(t), session = f.create(); await session.open(f.record.path)
  const epoch = session.document(f.id)!.epoch
  session.keepCommentDraft(draft(f.id), epoch)
  const count = () => f.writes.filter(key => key === f.key).length, written = count()
  session.togglePinned(f.id); assert.equal(count(), written, 'unchanged private recovery is not rewritten')
  f.storage.delete(f.key); session.togglePinned(f.id); assert.equal(count(), written + 1)
  f.deny(true); const newest = draft(f.id, 0, 'Latest retained input'); session.keepCommentDraft(newest, epoch)
  assert.equal(session.getSnapshot().allDurable, false); assert.equal(session.getSnapshot().anyDirty, true)
  assert.deepEqual(session.recoveryDraft().commentDrafts?.[commentDraftKey(f.id, 0)], newest)
  f.deny(false); session.togglePinned(f.id); assert.equal(session.getSnapshot().allDurable, true)
  f.unreadable(true); session.togglePinned(f.id); assert.equal(session.getSnapshot().allDurable, false)
  f.unreadable(false); f.storage.set(f.key, '{broken'); session.togglePinned(f.id); assert.equal(session.getSnapshot().allDurable, true)
  f.deny(true); session.keepCommentDraft(draft(f.id, 0, 'Retained across stop'), epoch)
  await session.dispose(); const fallback = session.recoveryDraft()
  f.deny(false); const restarted = f.create(fallback)
  assert.deepEqual(restarted.recoveryDraft().commentDrafts, fallback.commentDrafts)
  assert.equal(restarted.getSnapshot().allDurable, true)
})

test('invalid recovered draft records are retained and reported before any canvas mounts', async t => {
  const f = fixture(t), bad = { body: 'broken draft' }
  const invalid = Object.fromEntries([['broken', bad], ['__proto__', { body: 'Retain this malformed record too.' }]])
  f.storage.set(f.key, JSON.stringify({ dirty: true, commentDrafts: invalid }))
  const session = f.create()
  assert.deepEqual(session.recoveryDraft().commentDrafts, invalid)
  assert.ok(session.getSnapshot().listErrors.some(value => value.includes('comment draft')))
  await session.dispose()
  assert.deepEqual(JSON.parse(f.storage.get(f.key)!).commentDrafts, invalid)
})

test('reply and edit drafts preserve captured identities and original edit body across restart', async t => {
  const f = fixture(t), session = f.create(); await session.open(f.record.path)
  const epoch = session.document(f.id)!.epoch, threadId = crypto.randomUUID(), edit = { id: crypto.randomUUID(), updatedAt: '2026-12-15T00:00:00.000Z', body: body('Original version') }
  const value: DocumentCommentDraft = { documentId: f.id, slot: 0, threadId, edit, body: body('Unposted replacement') }
  session.keepCommentDraft(value, epoch); await session.dispose()
  const restored = f.create(); assert.deepEqual(restored.commentDraft(f.id, 0), value)
  restored.discardCommentDraft(f.id, 0); assert.equal(restored.getSnapshot().anyDirty, false)
})


test('every maintained composer link protocol remains private and unsupported publication links can explicitly become styled text', () => {
  for (const protocol of VALID_LINK_PROTOCOLS) {
    const value = draft(crypto.randomUUID())
    value.body = [{ id: 'paragraph', type: 'paragraph', content: [{ type: 'link', href: protocol + ':example', content: [{ type: 'text', text: 'Keep this address', styles: { bold: true } }] }] }]
    assert.doesNotThrow(() => validateCommentDraft(value), protocol)
    if (['http', 'https', 'mailto'].includes(protocol)) { assert.equal(commentBodyIssue(value.body), undefined); assert.deepEqual(removeUnsupportedCommentLinks(value.body), value.body) }
    else {
      assert.match(commentBodyIssue(value.body)!, /links/); assert.throws(() => validateCommentBody(value.body))
      const converted = removeUnsupportedCommentLinks(value.body)
      assert.deepEqual(converted[0]!.content, [{ type: 'text', text: 'Keep this address', styles: { bold: true } }])
      assert.equal(commentBodyIssue(converted), undefined); assert.doesNotThrow(() => validateCommentBody(converted))
      assert.equal((value.body[0]!.content as Array<{type:string}>)[0]!.type, 'link', 'the original private body was not mutated')
    }
  }
  assert.match(commentBodyIssue(body('x'.repeat(65537)))!, /65,536/)
  assert.match(commentBodyIssue(Array.from({ length: 101 }, () => body('x')[0]!))!, /100 paragraphs/)
  const unsafe = draft(crypto.randomUUID()); unsafe.body = [{ id: 'p', type: 'paragraph', content: [{ type: 'link', href: 'javascript:alert(1)', content: [] }] }]
  assert.throws(() => validateCommentDraft(unsafe))
})

test('draft targets distinguish changed bodies, deleted comments and missing discussions without rebasing edit versions', () => {
  const threadId = crypto.randomUUID(), commentId = crypto.randomUUID(), at = '2026-12-15T00:00:00.000Z', originalBody = body('Original')
  const value: DocumentCommentDraft = { documentId: crypto.randomUUID(), slot: 0, threadId, edit: { id: commentId, updatedAt: at, body: originalBody }, body: body('My draft') }
  const comments: DocumentComments = { [threadId]: { id: threadId, createdAt: at, quote: 'useful', anchors: [], comments: { [commentId]: { id: commentId, userId: crypto.randomUUID(), createdAt: at, updatedAt: at, body: originalBody } } } }
  assert.equal(commentDraftTarget(value, comments), 'edit')
  comments[threadId]!.comments[commentId]!.body = body('Changed with same timestamp')
  assert.equal(commentDraftTarget(value, comments), 'changed')
  assert.deepEqual(value.edit!.body, originalBody)
  comments[threadId]!.comments[commentId]!.deletedAt = at
  assert.equal(commentDraftTarget(value, comments), 'deleted-comment')
  const reply = { ...value }; delete reply.edit
  assert.equal(commentDraftTarget(reply, comments), 'reply'); assert.deepEqual(reply.body, value.body)
  comments[threadId]!.deletedAt = at
  assert.equal(commentDraftTarget(reply, comments), 'missing-thread')
  assert.equal(commentDraftTarget(value, undefined), 'missing-thread')
  assert.equal(commentDraftTarget(draft(value.documentId), comments), 'new')
})

test('private typing continues through file failure without publishing, and rejects superseded composer snapshots', async t => {
  const f = fixture(t), session = f.create(); await session.open(f.record.path)
  const epoch = session.document(f.id)!.epoch, original = draft(f.id)
  session.keepCommentDraft(original, epoch)
  session.update({ title: 'Unsaved document change' }); await session.flush(f.id)
  assert.ok(session.document(f.id)!.error); assert.equal(session.canEditModuleBlock(f.id, epoch, 0), false)
  assert.equal(session.canComposeCommentDraft(f.id, epoch, 0), true)
  const next = session.updateCommentDraftBody(original, body('Private input after file failure'))
  assert.deepEqual(session.commentDraft(f.id, 0), next)
  assert.match(JSON.stringify(session.recoveryDraft().commentDrafts), /Private input after file failure/)
  assert.equal(session.getSnapshot().allDurable, true)
  assert.equal(f.record.document.comments, undefined)
  assert.throws(() => session.updateCommentDraftBody(original, body('Stale composer')), /draft changed/)
  assert.deepEqual(session.commentDraft(f.id, 0), next)
  f.record.version = '2'; f.record.document.title = 'Outside edit'; await session.reviewExternal(f.id)
  assert.equal(session.document(f.id)!.conflict, true); assert.equal(session.canEditModuleBlock(f.id, epoch, 0), false)
  assert.equal(session.canComposeCommentDraft(f.id, epoch, 0), true)
  const conflicted = session.updateCommentDraftBody(next, body('Private input while document versions conflict'))
  session.setReading(true, 0); assert.equal(session.canComposeCommentDraft(f.id, epoch, 0), false)
  // An already-delivered edit may be observed while the readonly React update is pending.
  const last = session.updateCommentDraftBody(conflicted, body('Last captured input'))
  assert.deepEqual(session.commentDraft(f.id, 0), last)
})

test('original disposal drains already-owned private input, but stopped and replaced composers cannot overwrite recovery', async t => {
  const f = fixture(t), session = f.create(); await session.open(f.record.path)
  const epoch = session.document(f.id)!.epoch, original = draft(f.id)
  session.keepCommentDraft(original, epoch)
  const replaced = { ...original, body: body('Replacement') }; session.keepCommentDraft(replaced, epoch, original)
  assert.throws(() => session.keepCommentDraft(original, epoch, original), /draft changed/)
  const stopping = session.dispose()
  const last = session.updateCommentDraftBody(replaced, body('Last input while draining'))
  await stopping
  assert.throws(() => session.updateCommentDraftBody(last, body('After stop')), /stopped/)
  const restarted = f.create(); assert.deepEqual(restarted.commentDraft(f.id, 0), last)
})
