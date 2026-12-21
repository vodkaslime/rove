import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarDate, initialPropertyValue, propertyPresentation, validatePropertyDefinitions } from '../src/shared/property-definitions.js'
import { editMarkdownMetadata, markdownMetadata } from '../src/shared/markdown-metadata.js'
import { DocumentBuffer } from '../src/client/document-buffer.js'
import type { NoteRecord } from '../src/shared/document.js'
import type { Request } from '../src/client/controller.js'

test('calendar dates preserve local strings and reject invalid calendar values without timezone conversion', () => {
  for (const date of ['0001-01-01', '2024-02-29', '2000-02-29', '2026-12-15', '9999-12-31']) assert.equal(calendarDate(date), true, date)
  for (const date of ['0000-01-01', '1900-02-29', '2026-02-29', '2026-04-31', '2026-13-01', '2026-00-01', '2026-01-00', '2026-1-01', '2026-12-15T00:00Z']) assert.equal(calendarDate(date), false, date)
})

test('property definitions never coerce incompatible, unknown choice or structured original values', () => {
  assert.deepEqual(propertyPresentation('2026-12-15', { type: 'date' }), { type: 'date', mismatch: false })
  assert.deepEqual(propertyPresentation('', { type: 'date' }), { type: 'date', mismatch: false })
  assert.deepEqual(propertyPresentation('not a date', { type: 'date' }), { type: 'text', mismatch: true })
  assert.deepEqual(propertyPresentation(0, { type: 'boolean' }), { type: 'number', mismatch: true })
  assert.deepEqual(propertyPresentation({ opaque: true }, { type: 'text' }), { type: 'source', mismatch: true })
  assert.deepEqual(propertyPresentation('Former choice', { type: 'select', options: ['Current choice'] }), { type: 'select', mismatch: false })
  assert.deepEqual(initialPropertyValue('date'), '')
  assert.deepEqual(initialPropertyValue('list'), [])
})

test('bounded reusable definitions reject duplicate choices, unsafe names and malformed settings', () => {
  validatePropertyDefinitions({ date: { type: 'date' }, stage: { type: 'select', options: ['Draft', 'Published'] }, tags: { type: 'list' } })
  for (const value of [null, [], { ' ': { type: 'date' } }, { ' name': { type: 'text' } }, { '\n': { type: 'text' } },
    JSON.parse('{"__proto__":{"type":"text"}}'), { value: { type: 'unknown' } }, { value: { type: 'text', options: [] } },
    { value: { type: 'select', options: [] } }, { value: { type: 'select', options: ['a', 'a'] } }, { value: { type: 'select', options: [''] } },
    { value: { type: 'select', options: ['one\ntwo'] } }, { value: { type: 'date', extra: true } },
    Object.fromEntries(Array.from({ length: 129 }, (_, index) => ['field' + index, { type: 'date' }]))]) assert.throws(() => validatePropertyDefinitions(value))
})

test('date and choice editing retain Markdown comments, BOM, mixed endings and advanced fields', () => {
  const source = '\ufeff---\r\n# Preserve\r\ndate: \'2024-02-29\' # Calendar\nchoice: "Former"\r\ncomplex: {nested: [1, true]}\n---\r\n# Body\n\nKeep exact body.\r\n'
  const changed = editMarkdownMetadata(source, { type: 'set', key: 'date', value: '2026-12-15' })
  assert.equal(changed, source.replace('2024-02-29', '2026-12-15'))
  const selected = editMarkdownMetadata(changed, { type: 'set', key: 'choice', value: 'Published' })
  assert.equal(selected, changed.replace('"Former"', '"Published"'))
  const cleared = editMarkdownMetadata(selected, { type: 'set', key: 'date', value: '' })
  assert.equal(markdownMetadata(cleared).properties.date, '')
  assert.equal(propertyPresentation(markdownMetadata(cleared).properties.date, { type: 'date' }).type, 'date')
})

test('native typed property values share original metadata undo and preserve opaque body content', async () => {
  const record: NoteRecord = { path: 'Notes/note.rove.json', version: 'initial', document: {
    format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Properties', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    tags: [], properties: { date: '', labels: [] }, blocks: [{ id: 'opaque', type: 'custom', props: { data: [1, 2, 3] } }],
  } }
  const writes: NoteRecord['document'][] = []
  const buffer = new DocumentBuffer(record, 0, (async (_method, args) => { writes.push(structuredClone(args!.document as NoteRecord['document'])); return { ...record, version: 'saved', document: args!.document } }) as Request, () => {})
  const before = structuredClone(record.document)
  buffer.editMetadata(before, { tags: [], properties: { date: '2026-12-15', labels: ['Research', 'Writing'] } })
  buffer.undoMetadata(); assert.deepEqual(buffer.getSnapshot().current.document.properties, before.properties)
  buffer.undoMetadata(true); assert.equal(buffer.getSnapshot().current.document.properties.date, '2026-12-15')
  await buffer.flush()
  assert.deepEqual(writes.at(-1)!.blocks, before.blocks)
  assert.equal(writes.at(-1)!.properties.date, '2026-12-15')
  await buffer.dispose()
})
