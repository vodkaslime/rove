import type { UploadAttachment } from '../src/client/documents.js'
import { markdownAttachmentReferences, markdownResources } from '../src/shared/markdown-resources.js'
import { markdownImageAttachment, markdownImageTarget } from '../src/client/markdown-image-edit.js'
import { sourceRecoveryAttachments } from '../src/client/attachment-owners.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { history, undo, redo } from '@codemirror/commands'
import { sourceText, fileText } from '../src/client/source-text.js'
import { sourceAttachments } from '../src/client/source-attachments.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { readMarkdownComments, validateMarkdownComments, validateMarkdownCommentDraft, writeMarkdownComments, markdownSuggestionIssue } from '../src/shared/markdown-comments.js'
import type { DocumentBlock } from '../src/shared/document.js'

const author = crypto.randomUUID()
const empty = (): DocumentBlock[] => [{ id: crypto.randomUUID(), type: 'paragraph', content: [] }]
const original = '\ufeff# Writing\r\n\nFirst paragraph.\r\n\nSecond **paragraph**.\n\n' + 'Distant context. '.repeat(10) + '\r\nLast words.\n'
function fixture(t: test.TestContext, attachments?: { upload: UploadAttachment; importAsset?: (ref: Awaited<ReturnType<UploadAttachment>>) => Promise<unknown> }) {
  const storage = new Map<string, string>(), file = { text: original, version: '1' }
  let denied = false, saveError = false, writes = 0, beforeRead: (() => void) | undefined
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { if (!denied) storage.set(key, value) },
  } })
  const info: EditorInfo = { fileSync: true, name: 'suggestions', workspaceId: 'suggestions', root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { autoSave: false, fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  const request = (async (method, args) => {
    if (method === 'files.observe') return []
    if (method === 'notes.importAsset') return attachments?.importAsset ? attachments.importAsset(args!.ref as Awaited<ReturnType<UploadAttachment>>) : { path: 'Notes/.assets/visual.svg', name: 'visual.svg', mediaType: 'image/svg+xml', bytes: 12 }
    if (method === 'open') { const work = beforeRead; beforeRead = undefined; work?.(); return { ...file, path: 'a.md' } }
    if (method === 'save') {
      if (saveError) throw new Error('Write denied')
      assert.equal(args?.version, file.version); file.text = String(args?.text); file.version = String(Number(file.version) + 1); writes++
      return { version: file.version }
    }
    throw new Error(method)
  }) as Request
  const instances: EditorController[] = []
  const create = () => { const value = new EditorController(info, request, () => {}, undefined, attachments?.upload); instances.push(value); return value }
  t.after(() => { for (const editor of instances) if (editor.getSnapshot().active) editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const draft = (editor: EditorController, replacement = 'Revised paragraph.', quote = 'First paragraph.', slot = 0) => {
    const from = editor.getSnapshot().text.indexOf(quote); assert.notEqual(from, -1)
    ;(editor as unknown as { dispatch(spec: unknown): void }).dispatch({ selection: { anchor: from, head: from + quote.length } })
    const value = editor.beginMarkdownComment(editor.getSnapshot().documentId, slot, { body: empty() })
    return editor.keepMarkdownCommentDraft({ ...value, replacement }, value)
  }
  const publish = async (editor: EditorController, replacement?: string, quote?: string) => {
    await editor.postMarkdownComment(draft(editor, replacement, quote), author)
    const thread = Object.values(readMarkdownComments(editor.getSnapshot().text).threads).at(-1)!
    const comment = thread.comments[thread.initialCommentId!]!
    return { thread, comment, decide: (accept = true, slot = 0) => editor.decideMarkdownSuggestion(editor.getSnapshot().documentId, slot, thread.id, comment.id, comment.suggestion!, accept, author) }
  }
  return { create, draft, publish, file, storage, deny: (value = true) => { denied = value }, fail: (value = true) => { saveError = value }, writes: () => writes, onRead: (work: () => void) => { beforeRead = work } }
}
test('private source history follows its retained draft through navigation and metadata edits, protects resources and ends on discard', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md')
  const before = 'Private ![Image](media/undo.svg)\n', after = 'Private words.\n'
  let draft = f.draft(editor, before)
  let state = EditorState.create({ doc: before, extensions: [history(), sourceText(before), sourceAttachments] })
  state = state.update({ changes: { from: 0, to: state.doc.length, insert: after }, selection: { anchor: after.length }, userEvent: 'input.paste' }).state
  draft = editor.keepMarkdownCommentDraft({ ...draft, replacement: after }, draft)
  editor.retainMarkdownSuggestionState(draft, state)
  const id = draft.documentId
  editor.newDocument(); editor.switchDocument(id)
  assert.ok(editor.markdownSuggestionState(draft))
  const previous = draft
  draft = editor.keepMarkdownCommentDraft({ ...draft, body: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'A private comment', styles: {} }] }] }, draft)
  assert.equal(editor.markdownSuggestionState(previous), undefined, 'stale drafts cannot recover another draft history')
  state = editor.markdownSuggestionState(draft)!
  assert.equal(state.selection.main.head, after.length)
  assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } }))
  assert.equal(fileText(state), before)
  assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } }))
  assert.equal(fileText(state), after)
  const held = editor.editingAttachments()
  assert.deepEqual(held.errors, [])
  assert.ok(held.references.some(row => row.reference.path === 'media/undo.svg' && row.use.source === 'session'))
  editor.discardMarkdownCommentDraft(draft)
  assert.equal(editor.markdownSuggestionState(draft), undefined)
  assert.ok(!editor.editingAttachments().references.some(row => row.reference.path === 'media/undo.svg'))
  const fresh = f.draft(editor, after)
  assert.equal(editor.markdownSuggestionState(fresh), undefined)
  assert.equal(f.file.text, original); assert.equal(f.writes(), 0)
})
test('suggestions publish without editing body, apply multiline source and decision together, and restore exact raw bytes in one undo', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md')
  const quote = 'First paragraph.\n\nSecond **paragraph**.', replacement = 'Revised *paragraph*.\n\n- One\n- Two'
  const { thread, comment, decide } = await f.publish(editor, replacement, quote)
  const posted = editor.recoveryDraft().text
  const start = editor.getSnapshot().text.indexOf(quote), beforeCursor = start + quote.length
  assert.equal(editor.recoveryDraft().head, beforeCursor)
  assert.equal(posted.slice(0, original.length), original); assert.equal(f.writes(), 0); assert.equal(f.file.text, original)
  await decide()
  const accepted = editor.recoveryDraft().text, data = readMarkdownComments(accepted)
  assert.equal(data.threads[thread.id]!.comments[comment.id]!.suggestion!.decision!.accepted, true)
  assert.equal(accepted.slice(0, data.region!.from), posted.slice(0, readMarkdownComments(posted).region!.from).replace('First paragraph.\r\n\nSecond **paragraph**.', replacement.replace(/\n/g, '\r\n')))
  assert.equal(editor.recoveryDraft().head, start + replacement.length)
  editor.undo(); assert.equal(editor.recoveryDraft().text, posted); assert.equal(editor.recoveryDraft().head, beforeCursor)
  editor.redo(); assert.equal(editor.recoveryDraft().text, accepted); assert.equal(editor.recoveryDraft().head, start + replacement.length)
  await assert.rejects(decide(), /suggestion changed/)
  await editor.save(); assert.equal(f.file.text, accepted)
})
test('discussion changes map a neighboring body caret without sending it into the saved metadata', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md')
  const replacement = 'A longer replacement\n\nWith another paragraph.', item = await f.publish(editor, replacement)
  const at = editor.getSnapshot().text.indexOf('Last words.')
  ;(editor as unknown as { dispatch(spec: unknown): void }).dispatch({ selection: { anchor: at } })
  await item.decide()
  const expected = at + replacement.length - 'First paragraph.'.length
  assert.equal(editor.recoveryDraft().head, expected); assert.ok(editor.getSnapshot().text.slice(expected).startsWith('Last words.'))
  editor.undo(); assert.equal(editor.recoveryDraft().head, at)
  editor.redo(); assert.equal(editor.recoveryDraft().head, expected)
  await editor.changeMarkdownDiscussion(editor.getSnapshot().documentId, 0, item.thread.id, 'resolve', author)
  assert.equal(editor.recoveryDraft().head, expected)
  editor.undo(); assert.equal(editor.recoveryDraft().head, expected)
  editor.redo(); assert.equal(editor.recoveryDraft().head, expected)
  editor.dispose(); const restored = f.create()
  assert.equal(restored.recoveryDraft().head, expected); assert.ok(restored.getSnapshot().text.slice(expected).startsWith('Last words.'))
})
test('EOF and trailing prose carets stay in the body when discussion metadata is appended or resized', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md')
  const replacement = 'A revised ending.', quote = 'Last words.\n'
  const end = editor.getSnapshot().text.length, item = await f.publish(editor, replacement, quote)
  assert.equal(editor.recoveryDraft().head, end)
  // Source files may also carry ordinary prose after the original record.
  editor.applyEdit({ ...editor.getSnapshot(), from: editor.getSnapshot().text.length, to: editor.getSnapshot().text.length, text: '\n\nAfter the record.' })
  await item.decide()
  assert.equal(editor.recoveryDraft().head, editor.getSnapshot().text.length)
  assert.ok(editor.getSnapshot().text.endsWith('After the record.'))
  await editor.changeMarkdownDiscussion(editor.getSnapshot().documentId, 0, item.thread.id, 'delete', author, item.comment.id)
  assert.equal(editor.recoveryDraft().head, editor.getSnapshot().text.length)
  editor.undo(); assert.equal(editor.recoveryDraft().head, editor.getSnapshot().text.length)
  editor.redo(); assert.equal(editor.recoveryDraft().head, editor.getSnapshot().text.length)
})
test('empty replacement explicitly deletes while rejection changes only metadata, including exact undo', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md')
  const item = await f.publish(editor, '')
  const posted = editor.recoveryDraft().text
  await item.decide(false); const rejected = editor.recoveryDraft().text
  assert.equal(rejected.slice(0, original.length), original)
  assert.equal(readMarkdownComments(rejected).threads[item.thread.id]!.comments[item.comment.id]!.suggestion!.decision!.accepted, false)
  editor.undo(); assert.equal(editor.recoveryDraft().text, posted)
  await item.decide(); assert.ok(editor.recoveryDraft().text.startsWith(original.replace('First paragraph.', '')))
  editor.undo(); assert.equal(editor.recoveryDraft().text, posted)
})
test('private replacements recover and retain empty explanation, stale composer ownership and storage failure protections', async t => {
  const f = fixture(t); let editor = f.create(); await editor.open('a.md')
  const value = f.draft(editor, 'Private replacement'), id = value.documentId
  assert.equal(editor.getSnapshot().dirty, false); assert.equal(editor.getSnapshot().anyDirty, true); assert.equal(editor.closeDocument(id), false)
  editor.dispose(); editor = f.create()
  const restored = editor.markdownCommentDraft(id, 0)!
  assert.equal(restored.replacement, 'Private replacement'); assert.equal(f.file.text, original)
  f.deny(); const latest = editor.keepMarkdownCommentDraft({ ...restored, replacement: '' }, restored)
  assert.equal(editor.getSnapshot().durable, false)
  await assert.rejects(editor.postMarkdownComment(restored, author), /comment changed/)
  assert.equal(editor.markdownCommentDraft(id, 0), latest)
  f.deny(false); await editor.postMarkdownComment(latest, author)
  assert.equal(Object.values(readMarkdownComments(editor.getSnapshot().text).threads)[0]!.comments[Object.values(readMarkdownComments(editor.getSnapshot().text).threads)[0]!.initialCommentId!]!.suggestion!.replacement, '')
})
test('changed, ambiguous, outside and read-only targets refuse acceptance while rejection remains possible for stale passages', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md')
  const item = await f.publish(editor), posted = editor.recoveryDraft().text
  editor.setReading(true); await assert.rejects(item.decide(), /Switch to editing/); editor.setReading(false)
  f.file.version = 'outside'; await assert.rejects(item.decide(), /document changed/); f.file.version = '1'
  const from = editor.getSnapshot().text.indexOf('First paragraph.')
  editor.applyEdit({ ...editor.getSnapshot(), from, to: from + 5, text: 'Altered' })
  const changed = editor.recoveryDraft().text
  await assert.rejects(item.decide(), /suggested passage changed/); assert.equal(editor.recoveryDraft().text, changed)
  await item.decide(false); editor.undo(); assert.equal(editor.recoveryDraft().text, changed)
  editor.undo(); assert.equal(editor.recoveryDraft().text, posted)
  const body = posted.slice(0, readMarkdownComments(posted).region!.from)
  editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text: body })
  await assert.rejects(item.decide(), /suggested passage changed/)
})
test('disk-check races and changed suggestion payloads require a fresh review without applying stale input', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md')
  const item = await f.publish(editor), posted = editor.recoveryDraft().text
  f.onRead(() => editor.applyEdit({ ...editor.getSnapshot(), from: 0, to: 0, text: 'Concurrent typing\n' }))
  await assert.rejects(item.decide(), /document changed/)
  editor.undo(); assert.equal(editor.recoveryDraft().text, posted)
  const data = readMarkdownComments(posted); data.threads[item.thread.id]!.comments[item.comment.id]!.suggestion!.replacement = 'Changed elsewhere'
  editor.applySourceTransform({ ...editor.getSnapshot(), from: 0, to: editor.getSnapshot().text.length }, writeMarkdownComments(posted, data.threads))
  await assert.rejects(item.decide(), /suggestion changed/)
})
test('acceptance preserves failed-write recovery and does not mistake a file error for a successful save', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md'); const item = await f.publish(editor)
  await editor.save(); const posted = f.file.text
  await item.decide(); const accepted = editor.recoveryDraft().text
  f.fail(); await editor.save()
  assert.equal(f.file.text, posted); assert.equal(editor.getSnapshot().dirty, true); assert.match(editor.getSnapshot().error, /Write denied/)
  editor.dispose(); const fresh = f.create(); assert.equal(fresh.recoveryDraft().text, accepted)
  f.fail(false); await fresh.save(); assert.equal(f.file.text, accepted)
})
test('independent pane suggestions keep private replacements through withdrawal and refuse decisions from an inactive pane', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md'); editor.prepareSourcePane(0); editor.activateSourcePane(0)
  const left = f.draft(editor, 'Left'), id = left.documentId
  editor.prepareSourcePane(1, id); editor.activateSourcePane(1); const right = f.draft(editor, 'Right', 'Last words.', 1)
  assert.equal(editor.markdownCommentDraft(id, 0), left)
  await assert.rejects(editor.postMarkdownComment(left, author), /not available/)
  editor.discardMarkdownCommentDraft(right); editor.activateSourcePane(0); await editor.postMarkdownComment(left, author)
  const thread = Object.values(readMarkdownComments(editor.getSnapshot().text).threads)[0]!, comment = thread.comments[thread.initialCommentId!]!
  editor.activateSourcePane(1)
  await assert.rejects(editor.decideMarkdownSuggestion(id, 0, thread.id, comment.id, comment.suggestion!, true, author), /not available/)
  await editor.decideMarkdownSuggestion(id, 1, thread.id, comment.id, comment.suggestion!, true, author)
  assert.ok(editor.getSnapshot().text.includes('Left')); editor.undo(); assert.ok(editor.getSnapshot().text.includes('First paragraph.'))
})
test('replacement validation retains invalid private input, rejects invalid public records and forbids hiding discussion metadata', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md')
  let value = f.draft(editor, 'First paragraph.')
  await assert.rejects(editor.postMarkdownComment(value, author), /Change at least/)
  value = editor.keepMarkdownCommentDraft({ ...value, replacement: '\0' }, value)
  validateMarkdownCommentDraft(value)
  await assert.rejects(editor.postMarkdownComment(value, author), /null bytes/)
  assert.ok(markdownSuggestionIssue(value.passage!, 'x'.repeat(65537)))
  editor.discardMarkdownCommentDraft(value)
  const item = await f.publish(editor, '```\nunclosed', 'Last words.')
  const before = editor.recoveryDraft().text
  await assert.rejects(item.decide(), /hide or change/); assert.equal(editor.recoveryDraft().text, before)
  const data = readMarkdownComments(before); data.threads[item.thread.id]!.comments[item.comment.id]!.suggestion!.replacement = 1 as unknown as string
  assert.throws(() => validateMarkdownComments(data.threads), /invalid/)
  assert.ok(readMarkdownComments(before.replace('"replacement": "```\\nunclosed"', '"replacement": 1')).warning)
})
test('neighboring discussion anchors retain original context and become visibly stale; distant targets remain actionable', async t => {
  const f = fixture(t), editor = f.create(); await editor.open('a.md')
  const first = await f.publish(editor), neighbor = await f.publish(editor, 'Neighbor revision', 'Second **paragraph**.'), distant = await f.publish(editor, 'Final words.', 'Last words.')
  await first.decide(); await assert.rejects(neighbor.decide(), /suggested passage changed/)
  await distant.decide(); assert.ok(editor.getSnapshot().text.includes('Final words.'))
})

const receipt = { attachmentId: 'sha256:' + 'a'.repeat(64), name: 'visual.svg', bytes: 12 } as Awaited<ReturnType<UploadAttachment>>
async function settled(check: () => boolean) { for (let index = 0; index < 100; index++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 10)) }; assert.ok(check()) }
test('private image replacement recovers through the original receipt and leaves primary files untouched until acceptance', async t => {
  let denied = true, uploads = 0
  const f = fixture(t, { upload: async () => { uploads++; return receipt }, importAsset: async () => {
    if (denied) throw new Error('Write denied')
    return { path: 'Notes/.assets/visual.svg', name: 'visual.svg', mediaType: 'image/svg+xml', bytes: 12 }
  } })
  let editor = f.create(); await editor.open('a.md')
  const body = '# Private\n\n| Image | Neighbor |\n| --- | --- |\n| ![Old][shared] | **Keep** |\n\n![Peer][shared]\n\n[shared]: old.svg "Caption"\n'
  const draft = f.draft(editor, body), state = EditorState.create({ doc: body, extensions: [sourceText(body), sourceAttachments, history()] })
  const target = markdownImageTarget(state, 'a.md', body.indexOf('!')), capture = markdownImageAttachment(state, target, { alt: 'New | label', title: 'New caption', width: 96 })
  editor.retainMarkdownSuggestionState(draft, state)
  editor.attachMarkdownCommentFiles([new File(['new'], 'visual.svg')], draft, capture.replace.to, capture.replace, capture.image)
  await settled(() => !!editor.markdownCommentDraft(draft.documentId, 0)!.attachments?.[0]?.error)
  assert.equal(editor.markdownCommentDraft(draft.documentId, 0)!.replacement, body); assert.equal(f.file.text, original)
  editor.dispose(); denied = false; editor = f.create()
  await settled(() => !editor.markdownCommentDraft(draft.documentId, 0)!.attachments?.length)
  const completed = editor.markdownCommentDraft(draft.documentId, 0)!, images = markdownResources('a.md', completed.replacement!)
  assert.equal(images[0]!.path, 'Notes/.assets/visual.svg'); assert.equal(images[0]!.alt, 'New | label'); assert.equal(images[0]!.title, 'New caption'); assert.equal(images[0]!.width, 96)
  assert.equal(images[1]!.path, 'old.svg'); assert.ok(completed.replacement!.includes('| **Keep** |')); assert.equal(uploads, 1); assert.equal(f.file.text, original)
  await editor.postMarkdownComment(completed, author)
  const posted = editor.recoveryDraft().text, thread = Object.values(readMarkdownComments(posted).threads)[0]!, comment = thread.comments[thread.initialCommentId!]!
  await editor.decideMarkdownSuggestion(draft.documentId, 0, thread.id, comment.id, comment.suggestion!, true, author)
  assert.ok(editor.recoveryDraft().text.includes('New caption'))
  editor.undo(); assert.equal(editor.recoveryDraft().text, posted)
})

test('private structural suggestions import through the original queue, retain assets and publish without changing the body', async t => {
  let uploads = 0
  const f = fixture(t, { upload: async () => { uploads++; return receipt } }), editor = f.create(); await editor.open('a.md')
  const draft = f.draft(editor, '| Name | Value |\n| --- | --- |\n| A | B |\n\n- Parent\n  - Child\n')
  const pending = editor.attachMarkdownCommentFiles([new File(['<svg/>'], 'visual.svg', { type: 'image/svg+xml' })], draft, draft.replacement!.length)
  await assert.rejects(editor.postMarkdownComment(pending, author), /Finish importing/)
  await settled(() => !editor.markdownCommentDraft(draft.documentId, 0)!.attachments?.length)
  const completed = editor.markdownCommentDraft(draft.documentId, 0)!
  assert.equal(uploads, 1); assert.equal(f.file.text, original); assert.equal(editor.recoveryDraft().text, original)
  assert.match(completed.replacement!, /visual.svg/)
  assert.ok(editor.editingAttachments().references.some(row => row.reference.path === 'Notes/.assets/visual.svg'))
  assert.ok(sourceRecoveryAttachments(editor.recoveryDraft()).references.some(row => row.reference.path === 'Notes/.assets/visual.svg'))
  await editor.postMarkdownComment(completed, author)
  const posted = editor.recoveryDraft().text
  assert.equal(posted.slice(0, original.length), original)
  assert.ok(markdownAttachmentReferences('a.md', posted).some(row => row.path === 'Notes/.assets/visual.svg' && row.blockIds.some(id => id.startsWith('suggestion:'))))
  const thread = Object.values(readMarkdownComments(posted).threads)[0]!, comment = thread.comments[thread.initialCommentId!]!
  await editor.decideMarkdownSuggestion(draft.documentId, 0, thread.id, comment.id, comment.suggestion!, true, author)
  assert.match(editor.recoveryDraft().text, /Name \| Value/); const accepted = editor.recoveryDraft().text
  editor.undo(); assert.equal(editor.recoveryDraft().text, posted); editor.redo(); assert.equal(editor.recoveryDraft().text, accepted)
})
test('a discarded private upload cannot complete into a replacement draft or the main file', async t => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const f = fixture(t, { upload: async () => { await gate; return receipt } }), editor = f.create(); await editor.open('a.md')
  const draft = f.draft(editor), pending = editor.attachMarkdownCommentFiles([new File(['x'], 'visual.svg')], draft, 0)
  editor.discardMarkdownCommentDraft(pending)
  const other = f.draft(editor, 'A different private draft')
  release(); await new Promise(resolve => setTimeout(resolve, 30))
  assert.equal(editor.markdownCommentDraft(other.documentId, 0)!.replacement, other.replacement)
  assert.equal(editor.recoveryDraft().text, original); assert.equal(f.file.text, original)
})
test('private import failures retain receipts through restart and a withdrawn pane, then retry without uploading twice', async t => {
  let denied = true, uploads = 0
  const f = fixture(t, { upload: async () => { uploads++; return receipt }, importAsset: async () => {
    if (denied) throw new Error('Write denied')
    return { path: 'Notes/.assets/visual.svg', name: 'visual.svg', mediaType: 'image/svg+xml', bytes: 12 }
  } })
  let editor = f.create(); await editor.open('a.md'); let draft = f.draft(editor)
  editor.attachMarkdownCommentFiles([new File(['x'], 'visual.svg')], draft, 0)
  await settled(() => !!editor.markdownCommentDraft(draft.documentId, 0)!.attachments?.[0]?.error)
  assert.equal(editor.markdownCommentDraft(draft.documentId, 0)!.attachments![0]!.ref!.attachmentId, receipt.attachmentId)
  editor.dispose(); editor = f.create(); await settled(() => !!editor.markdownCommentDraft(draft.documentId, 0)?.attachments?.[0]?.error)
  draft = editor.continueMarkdownCommentDraft(editor.markdownCommentDraft(draft.documentId, 0)!, 1)
  denied = false; editor.retryMarkdownCommentAttachment(draft, draft.attachments![0]!.id)
  await settled(() => !editor.markdownCommentDraft(draft.documentId, 1)!.attachments?.length)
  assert.equal(uploads, 1); assert.equal(editor.markdownCommentDraft(draft.documentId, 0), undefined)
  assert.match(editor.markdownCommentDraft(draft.documentId, 1)!.replacement!, /visual.svg/)
  assert.equal(f.file.text, original)
})
test('private attachment APIs refuse stale/read-only owners and invalid recovered insertion positions', async t => {
  const f = fixture(t, { upload: async () => receipt }), editor = f.create(); await editor.open('a.md')
  const draft = f.draft(editor), changed = editor.keepMarkdownCommentDraft({ ...draft, replacement: 'Updated' }, draft)
  assert.throws(() => editor.attachMarkdownCommentFiles([new File(['x'], 'visual.svg')], draft, 0), /comment changed/)
  editor.setReading(true)
  assert.throws(() => editor.attachMarkdownCommentFiles([new File(['x'], 'visual.svg')], changed, 0), /Switch to editing/)
  assert.throws(() => validateMarkdownCommentDraft({ ...changed, attachments: [{ id: crypto.randomUUID(), name: 'a', mediaType: 'image/png', at: 1000 }] }))
  assert.equal(f.file.text, original)
})

test('private slash imports consume once across multiple files, recover durable failures and leave original file untouched', async t => {
  let denied = true, uploads = 0
  const f = fixture(t, { upload: async () => { uploads++; return receipt }, importAsset: async () => {
    if (denied) throw new Error('Write denied')
    return { path: 'Notes/.assets/visual.svg', name: 'visual.svg', mediaType: 'image/svg+xml', bytes: 12 }
  } })
  let editor = f.create(); await editor.open('a.md')
  const draft = f.draft(editor, 'Before\r\n\n/image\r\n\nAfter.\n'), from = 8, replace = { from, to: from + 6, text: '/image' }
  editor.attachMarkdownCommentFiles([new File(['one'], 'one.svg'), new File(['two'], 'two.svg')], draft, replace.to, replace)
  await settled(() => editor.markdownCommentDraft(draft.documentId, 0)!.attachments?.every(item => !!item.error) ?? false)
  assert.equal(editor.markdownCommentDraft(draft.documentId, 0)!.replacement, draft.replacement)
  assert.ok(editor.markdownCommentDraft(draft.documentId, 0)!.attachments!.every(item => !!item.ref && item.replace?.text === '/image'))
  editor.dispose(); denied = false; editor = f.create()
  await settled(() => !editor.markdownCommentDraft(draft.documentId, 0)!.attachments?.length)
  const text = editor.markdownCommentDraft(draft.documentId, 0)!.replacement!
  assert.equal(uploads, 2); assert.ok(text.startsWith('Before\r\n\n')); assert.ok(text.endsWith('After.\n'))
  assert.ok(!text.includes('/image')); assert.equal(text.match(/!\[visual.svg\]/g)?.length, 2)
  assert.equal(f.file.text, original); assert.equal(editor.recoveryDraft().text, original)
})

test('private batches wait without partial source and recover in order through a moved draft and restart', async t => {
  let denied = true, uploads = 0, imports = 0
  const f = fixture(t, { upload: async file => { uploads++; return { ...receipt, name: file.name } }, importAsset: async ref => {
    imports++; if (denied && ref.name === 'two.svg') throw new Error('Write denied')
    return { path: 'Notes/.assets/' + ref.name, name: ref.name, mediaType: 'image/svg+xml', bytes: ref.bytes }
  } })
  let editor = f.create(); await editor.open('a.md')
  const draft = f.draft(editor, '\ufeff> Before\r\n> /image\r\n\nAfter\n'), from = draft.replacement!.replaceAll('\r\n', '\n').indexOf('/image')
  editor.attachMarkdownCommentFiles([new File(['one'], 'one.svg'), new File(['two'], 'two.svg')], draft, from + 6, { from, to: from + 6, text: '/image' })
  await settled(() => !!editor.markdownCommentDraft(draft.documentId, 0)!.attachments?.[1]?.error)
  let pending = editor.markdownCommentDraft(draft.documentId, 0)!
  assert.equal(pending.replacement, draft.replacement); assert.equal(editor.attachmentPrepared(pending.attachments![0]!.id), true)
  pending = editor.continueMarkdownCommentDraft(pending, 1)
  assert.ok(pending.attachments!.every(row => row.ref && row.batch === pending.attachments![0]!.batch))
  editor.dispose(); denied = false; editor = f.create()
  await settled(() => !editor.markdownCommentDraft(draft.documentId, 1)!.attachments?.length)
  const completed = editor.markdownCommentDraft(draft.documentId, 1)!
  assert.ok(completed.replacement!.indexOf('one.svg') < completed.replacement!.indexOf('two.svg'))
  assert.ok(completed.replacement!.startsWith('\ufeff> Before\r\n')); assert.ok(completed.replacement!.endsWith('\nAfter\n')); assert.ok(!completed.replacement!.includes('/image'))
  assert.equal(editor.markdownCommentDraft(draft.documentId, 0), undefined)
  assert.equal(uploads, 2); assert.equal(imports, 4); assert.equal(f.file.text, original); assert.equal(editor.recoveryDraft().text, original)
})

test('private whole-batch cancellation and discard reject late completions; cancelling a failed member releases prepared peers', async t => {
  let release!: () => void, started = false, denied = false
  const held = new Promise<void>(resolve => { release = resolve })
  const f = fixture(t, { upload: async file => ({ ...receipt, name: file.name }), importAsset: async ref => {
    if (ref.name === 'two.svg') { started = true; await held; if (denied) throw new Error('Write denied') }
    return { path: 'Notes/.assets/' + ref.name, name: ref.name, mediaType: 'image/svg+xml', bytes: ref.bytes }
  } }), editor = f.create(); await editor.open('a.md')
  const draft = f.draft(editor), files = [new File(['one'], 'one.svg'), new File(['two'], 'two.svg')]
  editor.attachMarkdownCommentFiles(files, draft, 0); await settled(() => started)
  let pending = editor.markdownCommentDraft(draft.documentId, 0)!, ids = pending.attachments!.map(row => row.id)
  assert.equal(editor.attachmentPrepared(ids[0]!), true)
  const cancelled = editor.cancelMarkdownCommentAttachment(pending, ids[1]!, true); release()
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.equal(cancelled.replacement, draft.replacement); assert.equal(editor.hasAttachmentImports(), false)
  assert.ok(ids.every(id => !editor.attachmentPrepared(id)))
  denied = true; editor.attachMarkdownCommentFiles(files, cancelled, 0)
  await settled(() => !!editor.markdownCommentDraft(draft.documentId, 0)!.attachments?.[1]?.error)
  pending = editor.markdownCommentDraft(draft.documentId, 0)!
  const completed = editor.cancelMarkdownCommentAttachment(pending, pending.attachments![1]!.id)
  assert.equal(completed.attachments?.length, 0); assert.match(completed.replacement!, /one.svg/); assert.ok(!completed.replacement!.includes('two.svg'))
  editor.attachMarkdownCommentFiles(files, completed, 0)
  await settled(() => !!editor.markdownCommentDraft(draft.documentId, 0)!.attachments?.[1]?.error)
  pending = editor.markdownCommentDraft(draft.documentId, 0)!; ids = pending.attachments!.map(row => row.id)
  editor.discardMarkdownCommentDraft(pending)
  assert.ok(ids.every(id => !editor.attachmentPrepared(id))); assert.equal(editor.hasAttachmentImports(), false)
  assert.equal(f.file.text, original); assert.equal(editor.recoveryDraft().text, original)
})

test('private replacement limits reject every member of a batch together and preserve the durable draft', async t => {
  const f = fixture(t, { upload: async file => ({ ...receipt, name: file.name }) }), editor = f.create(); await editor.open('a.md')
  const draft = f.draft(editor, 'x'.repeat(65536 - 50))
  editor.attachMarkdownCommentFiles([new File(['one'], 'one.svg'), new File(['two'], 'two.svg')], draft, 0)
  await settled(() => editor.markdownCommentDraft(draft.documentId, 0)!.attachments?.every(row => !!row.error) ?? false)
  const pending = editor.markdownCommentDraft(draft.documentId, 0)!
  assert.equal(pending.replacement, draft.replacement)
  assert.ok(pending.attachments!.every(row => editor.attachmentPrepared(row.id) && row.error!.includes('65,536')))
  editor.cancelMarkdownCommentAttachment(pending, pending.attachments![0]!.id, true)
  assert.equal(editor.hasAttachmentImports(), false); assert.equal(editor.markdownCommentDraft(draft.documentId, 0)!.replacement, draft.replacement)
  assert.equal(editor.recoveryDraft().text, original); assert.equal(f.file.text, original)
})
