import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Schema } from 'prosemirror-model'
import { compareDocuments } from '../src/shared/library.js'
import { historyBlockText, historyDecorations } from '../src/client/document-history-diff.js'
import { DocumentSession } from '../src/client/documents.js'
import { DocumentRepository } from '../src/host/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { NoteDocument } from '../src/shared/document.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

const note = (): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Current', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [] })
const text = (value: string) => [{ type: 'text', text: value, styles: {} }]

test('history records simultaneous content changes and nested movement, reuse and opaque metadata', () => {
  const before = note(); before.blocks = [{ id: 'a', type: 'paragraph', content: text('Old') }, { id: 'b', type: 'paragraph', content: text('Parent') }]
  const after = structuredClone(before); after.blocks = [{ ...after.blocks[1]!, children: [{ ...after.blocks[0]!, content: text('New') }] }]; after.reuse = 'template'
  Object.assign(after, { extension: { custom: ['kept'] } })
  const diff = compareDocuments(before, after), changed = diff.blocks.find(row => row.id === 'a')!
  assert.equal(changed.kind, 'changed'); assert.equal(changed.moved, true)
  assert.deepEqual(changed.beforeLocation?.path, [1]); assert.deepEqual(changed.afterLocation?.path, [1, 1])
  assert.equal(diff.blocks.some(row => row.id === 'b'), false, 'a child change is reported on the child')
  assert.deepEqual(diff.metadata.map(row => row.name), ['reuse', 'extension'])
  const nullField = Object.assign(structuredClone(before), { extension: null })
  assert.deepEqual(compareDocuments(nullField, before).metadata, [{ name: 'extension', before: null, after: null, beforePresent: true, afterPresent: false }], 'an explicit null field differs from an absent extension field')
})

const schema = new Schema({ nodes: {
  doc: { content: 'blockContainer+' }, blockContainer: { content: '(paragraph | table) blockContainer*', attrs: { id: { default: null } } },
  paragraph: { content: 'inline*', group: 'block' }, text: { group: 'inline' }, atom: { inline: true, group: 'inline', atom: true },
  table: { content: 'row+' }, row: { content: 'cell+' }, cell: { content: 'paragraph+' },
}, marks: { bold: {} } })
const pm = (value: string) => schema.node('doc', null, [schema.node('blockContainer', { id: 'table' }, [schema.node('table', null, [schema.node('row', null, [
  schema.node('cell', null, [schema.node('paragraph', null, [schema.text('Unchanged', [schema.mark('bold')]), schema.node('atom')])]),
  schema.node('cell', null, [schema.node('paragraph', null, [schema.text(value)])]),
])]), schema.node('blockContainer', { id: 'child' }, [schema.node('paragraph', null, schema.text('Nested words'))])])])

test('rich history maps inline differences to table text without crossing cells, atoms or children', () => {
  const before = pm('Old value'), after = pm('New value'), original = after.toJSON()
  const map = historyBlockText(after)
  assert.equal(map.get('table')?.text, 'Unchanged\ufffc\nNew value')
  assert.equal(map.get('child')?.text, 'Nested words')
  const decorations = historyDecorations(after, before, { metadata: [], blocks: [{ id: 'table', kind: 'changed' }] }, 'after').find()
  const inline = decorations.filter(item => item.from !== map.get('table')!.from)
  assert.ok(inline.length)
  assert.ok(inline.some(item => after.textBetween(item.from, item.to).includes('New')))
  assert.ok(inline.every(item => !after.textBetween(item.from, item.to).includes('Unchanged')))
  assert.deepEqual(after.toJSON(), original, 'comparison never changes or serializes decorations into the note')
  assert.equal(historyDecorations(after, after, { metadata: [], blocks: [{ id: 'table', kind: 'changed' }] }, 'after').find().length, 1, 'format-only changes still mark the block')
})

test('oversized blocks retain structural highlighting without unbounded character comparison', () => {
  const before = pm('a'.repeat(100001)), after = pm('b'.repeat(100001))
  const decorations = historyDecorations(after, before, { metadata: [], blocks: [{ id: 'table', kind: 'changed' }] }, 'after').find()
  assert.equal(decorations.length, 1)
})

test('native restoration and full undo retain the editor epoch, save metadata and refuse outside writes and source drafts', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-native-history-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root)
  let record = await repo.create('Earlier')
  record = await repo.save(record.path, { ...record.document, blocks: [{ id: 'body', type: 'paragraph', content: text('Earlier body') }], tags: ['earlier'], properties: { count: 1 }, reuse: 'fragment' }, record.version)
  const original = structuredClone(record)
  record = await repo.save(record.path, { ...record.document, title: 'Current', blocks: [{ id: 'body', type: 'paragraph', content: text('Current body') }], tags: ['current'], properties: { count: 2 }, reuse: 'template' }, record.version)
  const current = structuredClone(record), entry = (await repo.history(record.path)).entries.find(entry => entry.excerpt === 'Earlier body')!
  const history = await repo.historyRevision(record.path, entry.key)
  const info: EditorInfo = { name: 'native-history', workspaceId: root, root, maxBytes: 1e6, settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
  const request = (async (method: string, args?: Record<string, unknown>) => {
    if (method === 'notes.list') return { notes: [], errors: [] }
    if (method === 'notes.create') return structuredClone(record)
    if (method === 'notes.open') return repo.open(args!.path as string)
    if (method === 'notes.save') return repo.save(args!.path as string, args!.document as NoteDocument, args!.version as string)
    if (method === 'notes.restoreRevision') return repo.restoreRevision(args!.path as string, args!.key as string, args!.historyVersion as string, args!.version as string)
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info, request)
  t.after(async () => { await notes.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  await notes.create('Current')
  const expected = () => { const state = notes.getSnapshot(); return { documentId: record.document.id, version: state.current!.version, revision: state.revision } }
  const epoch = notes.getSnapshot().epoch
  notes.keepSourceDraft(record.document.id, { record, text: '{ unfinished' })
  await assert.rejects(notes.restoreRevision(history, expected()), /source draft/)
  notes.discardSourceDraft(record.document.id)
  await notes.restoreRevision(history, expected())
  assert.equal(notes.getSnapshot().epoch, epoch)
  assert.deepEqual(notes.getSnapshot().current!.document.blocks, original.document.blocks)
  await notes.undoHistory(record.document.id, notes.getSnapshot().revision); await notes.flush()
  const undone = (await repo.open(record.path)).document
  for (const key of ['title', 'blocks', 'tags', 'properties', 'reuse'] as const) assert.deepEqual(undone[key], current.document[key])
  assert.equal(notes.getSnapshot().epoch, epoch)
  await notes.restoreRevision(history, expected())
  const revision = notes.getSnapshot().revision
  await writeFile(join(root, record.path), JSON.stringify({ ...original.document, title: 'Outside write' }))
  await assert.rejects(notes.undoHistory(record.document.id, revision), /changed after restoration/)
  assert.equal((await repo.open(record.path)).document.title, 'Outside write')
  await notes.restoreRevision(history, expected())
  notes.update({ title: 'Typed after restoration' })
  await assert.rejects(notes.undoHistory(record.document.id, notes.getSnapshot().revision), /changed after restoration/)
  assert.equal(notes.getSnapshot().current!.document.title, 'Typed after restoration')
})
