import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorSelection, EditorState, Text, type TransactionSpec } from '@codemirror/state'
import { history, undo, redo, undoDepth } from '@codemirror/commands'
import { markdownPassageLink } from '../src/client/markdown-passage-link.js'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'
import { markdownAnchors, markdownPassage, resolveLibraryReference } from '../src/shared/markdown-links.js'
import { parseDocumentLink } from '../src/shared/document-links.js'
import { markdownSummary } from '../src/shared/markdown-library.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { DocumentSession } from '../src/client/documents.js'
import type { NoteDocument, NoteRecord } from '../src/shared/document.js'
import { restorePassageLinks, type PassageLink } from '../src/client/passage-clipboard.js'

function state(raw: string, selected: string, reading = false) {
  const text = normalizedSource(raw), at = text.indexOf(selected)
  assert.ok(at >= 0)
  return EditorState.create({ doc: Text.of(text.split('\n')), selection: { anchor: at, head: at + selected.length },
    extensions: [sourceText(raw), history(), EditorState.readOnly.of(reading)] })
}
const path = '中文 # %/source.md'
for (const raw of ['Plain paragraph.', '\ufeff---\r\ntitle: Kept\r\n---\r\n\r\nPlain **paragraph**.\n\nAfter\r\n', '> Plain paragraph.\r\n> Continued here.\r\n', '- Plain paragraph.\n  Continued here.\n', '> 1. Plain paragraph.\n>    Continued here.\n', 'Plain paragraph.  \n\nTail', 'Plain paragraph.\\', '> Plain paragraph.\\', '- Plain paragraph.\\']) {
  test('created passage identity preserves exact source and complete undo: ' + JSON.stringify(raw), () => {
    let current = state(raw, 'Plain'), before = current.selection
    const link = markdownPassageLink(current, path, () => 'new-id')
    assert.ok(link.edit); current = current.update(link.edit).state
    const saved = fileText(current), target = parseDocumentLink(link.href)!
    assert.equal(target.blockId, '^new-id'); assert.ok(current.selection.eq(before))
    assert.equal(resolveLibraryReference({ from: 'elsewhere/note.md', href: link.href }, [markdownSummary(path, saved)]).blockId, target.blockId)
    assert.ok(markdownPassage(saved, target.blockId).text.includes('Plain'))
    assert.equal(markdownAnchors(saved).filter(row => row.anchor === target.blockId).length, 1)
    assert.equal(markdownPassageLink(current, path).edit, undefined)
    assert.equal(undoDepth(current), 1)
    assert.ok(undo({ state: current, dispatch: tr => { current = tr.state } })); assert.equal(fileText(current), raw)
    assert.ok(redo({ state: current, dispatch: tr => { current = tr.state } })); assert.equal(fileText(current), saved)
    if (raw.includes('After')) assert.ok(saved.endsWith('\n\nAfter\r\n'))
  })
}
test('reuse exact headings and marker identities, including standalone markers, without adding undo entries', () => {
  for (const [raw, selected, id] of [
    ['# Repeated\n\n# Repeated', '# Repeated', 'repeated'], ['# Repeated\n\n# Repeated', 'Repeated\n\n', 'refuse'],
    ['Title\n=====\n', 'Title', 'title'], ['Paragraph ^kept', 'Paragraph', '^kept'], ['Paragraph\n\n^standalone', 'Paragraph', '^standalone'],
    ['Paragraph\n\n^standalone', '^standalone', '^standalone'], ['# Marked ^chosen', 'Marked', '^chosen'],
  ]) {
    const current = state(raw!, selected!, true)
    if (id === 'refuse') { assert.throws(() => markdownPassageLink(current, path)); continue }
    const link = markdownPassageLink(current, path)
    assert.equal(parseDocumentLink(link.href)!.blockId, id); assert.equal(link.edit, undefined); assert.equal(undoDepth(current), 0)
  }
})
test('refuse ambiguous anchors, protected blocks, multi-passage selections, reading writes and invalid paths', () => {
  for (const [raw, selected] of [
    ['One ^same\n\nTwo ^same', 'One'], ['# A\n\n# A\n\n# A-1', 'A-1'], ['```md\nLiteral\n```', 'Literal'],
    ['---\ntitle: Literal\n---\n\nBody', 'Literal'], ['<div>Literal</div>', 'Literal'], ['    Literal', 'Literal'],
    ['| Column |\n| --- |\n| Literal |', 'Literal'], ['$$\nLiteral\n$$', 'Literal'], ['First\n\nSecond', 'First\n\nSecond'],
  ]) assert.throws(() => markdownPassageLink(state(raw!, selected!), path), /paragraph|ambiguous/)
  assert.throws(() => markdownPassageLink(state('Body', 'Body', true), path), /Switch to editing/)
  assert.throws(() => markdownPassageLink(state('Body', 'Body'), ''), /Save this Markdown/)
  assert.throws(() => markdownPassageLink(state('Body', 'Body'), '../outside.md'), /Invalid document link/)
  assert.throws(() => markdownPassageLink(state('Body', 'Body'), '文'.repeat(500) + '.md'), /Invalid document link/)
  const multiple = EditorState.create({ doc: 'Body more', extensions: [sourceText('Body more'), EditorState.allowMultipleSelections.of(true)],
    selection: EditorSelection.create([EditorSelection.range(0, 1), EditorSelection.range(5, 6)]) })
  assert.throws(() => markdownPassageLink(multiple, path), /paragraph/)

})
test('new IDs avoid collisions and limits while literal escaped markers retain source', () => {
  const current = state('Earlier ^taken\n\nBody \\^literal', 'Body'), ids = ['taken', 'free']
  const plan = markdownPassageLink(current, path, () => ids.shift()!)
  const raw = fileText(current.update(plan.edit!).state)
  assert.ok(raw.endsWith('Body \\^literal ^free')); assert.equal(parseDocumentLink(plan.href)!.blockId, '^free')
  assert.throws(() => markdownPassageLink(current, path, () => 'taken'), /ambiguous/)
  assert.throws(() => markdownPassageLink(current, path, () => 'bad id'), /Invalid document link/)
  assert.throws(() => markdownPassageLink(state('x'.repeat(1048570), 'x'), path), /1 MiB/)
})
function info(autoSave = true): EditorInfo { return { name: 'passages', workspaceId: crypto.randomUUID(), root: '/workspace', maxBytes: 1048576, fileSync: true,
  settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2, autoSave } } } }
function fixture(t: test.TestContext, autoSave = true) {
  const original = '\ufeff# Title\r\n\r\nParagraph **body**.\n\nTail\r\n', selected = normalizedSource(original).indexOf('Paragraph')
  let disk = { text: original, version: '1' }, fail = false, reads: (() => Promise<void>) | undefined, saves: (() => Promise<void>) | undefined, writes = 0
  const rpc = (async (method, args = {}) => {
    if (method === 'open') { await reads?.(); return { ...disk } }
    if (method === 'files.observe') return []
    if (method === 'save') { await saves?.(); if (fail) throw new Error('Disk full.'); assert.equal(args.version, disk.version); disk = { text: String(args.text), version: String(++writes + 1) }; return { version: disk.version } }
    throw new Error(method)
  }) as Request
  const editor = new EditorController(info(autoSave), rpc, () => {}, { path, text: original, base: original, version: '1', anchor: selected, head: selected + 9, eol: '\r\n' })
  const internal = editor as unknown as { dispatch(spec: TransactionSpec): void }
  t.after(() => editor.dispose())
  return { editor, internal, original, disk: () => disk.text, writes: () => writes, failSave: () => { fail = true }, changeDisk: () => { disk = { text: original + 'Outside', version: 'outside' } },
    hold(kind: 'read' | 'save') { let release!: () => void, entered!: () => void; const gate = new Promise<void>(done => { release = done }), started = new Promise<void>(done => { entered = done });
      const wait = () => { entered(); return gate }; if (kind === 'read') reads = wait; else saves = wait; return { release, started } },
  }
}
test('copy persists the exact anchor before clipboard, retains automatic/manual preferences, undo and idempotence', async t => {
  for (const auto of [true, false]) {
    const f = fixture(t, auto), copied: PassageLink[] = []
    const write = async (link: PassageLink) => { assert.ok(markdownPassage(f.disk(), parseDocumentLink(link.href)!.blockId).text.includes('Paragraph')); copied.push(link) }
    await f.editor.copyMarkdownPassageLink(write)
    const saved = f.disk(); assert.equal(f.editor.getSnapshot().autoSave, auto); assert.equal(f.writes(), 1)
    await f.editor.copyMarkdownPassageLink(write); assert.equal(f.writes(), 1); assert.deepEqual(copied[0], copied[1])
    f.editor.undo(); await f.editor.save(); assert.equal(f.disk(), f.original)
    f.editor.redo(); await f.editor.save(); assert.equal(f.disk(), saved)
  }
})
test('save/clipboard failures retain the draft or saved identity without reporting a successful copy', async t => {
  const f = fixture(t), copied: PassageLink[] = []; f.failSave()
  await assert.rejects(f.editor.copyMarkdownPassageLink(async link => { copied.push(link) }), /changed/)
  assert.equal(f.disk(), f.original); assert.ok(f.editor.getSnapshot().dirty); assert.match(f.editor.getSnapshot().error, /Disk full/); assert.equal(copied.length, 0)
  const g = fixture(t)
  await assert.rejects(g.editor.copyMarkdownPassageLink(async () => { throw new Error('Clipboard denied') }), /Clipboard denied/)
  const saved = g.disk(); assert.ok(saved.includes('^rove-')); assert.notEqual(g.editor.getSnapshot().notice, 'Passage link copied.')
  await g.editor.copyMarkdownPassageLink(async link => { copied.push(link) }); assert.equal(g.disk(), saved); assert.equal(g.writes(), 1)
})
test('delayed reads and saves refuse changed cursors, outside edits and stopped owners before clipboard', async t => {
  for (const kind of ['read', 'save'] as const) {
    const f = fixture(t), gate = f.hold(kind), copies: PassageLink[] = []
    const pending = f.editor.copyMarkdownPassageLink(async link => { copies.push(link) }); await gate.started
    f.internal.dispatch({ selection: { anchor: 0 } }); gate.release(); await assert.rejects(pending, /changed/); assert.deepEqual(copies, [])
    if (kind === 'read') assert.equal(f.disk(), f.original)
  }
  const f = fixture(t); f.changeDisk(); await assert.rejects(f.editor.copyMarkdownPassageLink(async () => assert.fail('clipboard')), /changed/)
  const g = fixture(t), gate = g.hold('read'), pending = g.editor.copyMarkdownPassageLink(async () => assert.fail('clipboard'))
  await gate.started; g.editor.dispose(); gate.release(); await assert.rejects(pending, /no longer enabled/)
})
async function nativeFixture(t: test.TestContext) {
  let record: NoteRecord | undefined, fail = false
  const rpc = (async (method, args = {}) => {
    if (method === 'notes.list') return record ? [{ id: record.document.id, title: record.document.title, path: record.path, updatedAt: record.document.updatedAt }] : []
    if (method === 'notes.create') { record = { path: 'Notes/native.rove.json', version: '1', document: structuredClone(args.document as NoteDocument) }; return structuredClone(record) }
    if (method === 'notes.open') return structuredClone(record)
    if (method === 'notes.save') { if (fail) throw new Error('Disk full.'); assert.equal(args.version, record!.version); record = { ...record!, document: structuredClone(args.document as NoteDocument), version: String(Number(record!.version) + 1) }; return structuredClone(record) }
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info(), rpc), id = crypto.randomUUID()
  const document: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'Native', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', tags: [], properties: {},
    blocks: [{ id: 'parent', type: 'paragraph', content: [], children: [{ id: 'nested', type: 'paragraph', content: [{ type: 'text', text: 'Nested text', styles: {} }] }] }] }
  await notes.create('Native', 'Notes', document); t.after(() => notes.dispose())
  return { notes, id, disk: () => structuredClone(record!), fail: () => { fail = true } }
}
test('native nested passages reuse saved identities without content mutation and reject unavailable owners', async t => {
  const f = await nativeFixture(t), before = f.disk(), copies: PassageLink[] = []
  await f.notes.copyPassageLink(f.id, 'nested', async link => { copies.push(link) }, () => true)
  assert.equal(copies[0]!.label, 'Nested text'); assert.deepEqual(parseDocumentLink(copies[0]!.href), { documentId: f.id, blockId: 'nested' }); assert.deepEqual(f.disk(), before)
  await assert.rejects(f.notes.copyPassageLink(f.id, 'nested', async () => assert.fail(), () => false), /changed/)
  await assert.rejects(f.notes.copyPassageLink(f.id, 'missing', async () => assert.fail(), () => true), /ambiguous/)
  await f.notes.dispose(); await assert.rejects(f.notes.copyPassageLink(f.id, 'nested', async () => assert.fail(), () => true), /stopped/)
})
test('clipboard tokens restore only link destinations and leave arbitrary metadata and hostile protocols intact for sanitization', () => {
  const token = 'https://rove-link.invalid/unique', href = 'rove-file:notes.md#%5Ep', links = new Map([[token, href]])
  const input = [{ type: 'link', href: token, content: [{ type: 'text', text: token }] }, { type: 'text', href: token, text: token }, { type: 'link', href: 'javascript:alert(1)' }]
  const output = restorePassageLinks(input, links)
  assert.equal(output[0]!.href, href); assert.equal(output[0]!.content![0]!.text, token); assert.equal(output[1]!.href, token); assert.equal(output[2]!.href, input[2]!.href); assert.equal(input[0]!.href, token)
})

test('reading view copies existing identities but never creates a new marker', async t => {
  const f = fixture(t), copies: PassageLink[] = []
  f.editor.setReading(true)
  await assert.rejects(f.editor.copyMarkdownPassageLink(async link => { copies.push(link) }), /Switch to editing/)
  assert.equal(f.disk(), f.original)
  f.editor.setReading(false); await f.editor.copyMarkdownPassageLink(async link => { copies.push(link) })
  const saved = f.disk(); f.editor.setReading(true); await f.editor.copyMarkdownPassageLink(async link => { copies.push(link) })
  assert.equal(f.disk(), saved); assert.equal(copies[0]!.href, copies[1]!.href)
})
test('native copy persists pending writing and never publishes a link after failed saving', async t => {
  const f = await nativeFixture(t), copies: PassageLink[] = []
  f.notes.update({ title: 'Revised title' })
  await f.notes.copyPassageLink(f.id, 'nested', async link => { assert.equal(f.disk().document.title, 'Revised title'); copies.push(link) }, () => true)
  const saved = f.disk(); f.fail(); f.notes.update({ title: 'Unsaved title' })
  await assert.rejects(f.notes.copyPassageLink(f.id, 'nested', async () => assert.fail('clipboard'), () => true), /pending document/)
  assert.deepEqual(f.disk(), saved); assert.equal(f.notes.document(f.id)!.dirty, true); assert.equal(copies.length, 1)
})
