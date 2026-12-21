import test from 'node:test'
import assert from 'node:assert/strict'
import { markdownTransferOffset, markdownTransferPassages, nativeTransferPassages } from '../src/shared/document-transfer-position.js'
import { editDocument } from '../src/shared/document-edits.js'
import type { DocumentBlock, NoteDocument } from '../src/shared/document.js'

test('destination positions keep exact BOM/CRLF, complete technical/media blocks and their attached identities', () => {
  const header = '\ufeff---\r\nkeep: true\r\n---\r\n\r\n'
  const chunks = ['# Heading ^heading', 'Paragraph **bold**', '- Parent\r\n  - Child', '```js\r\nconst value = 1;\r\n```\r\n\r\n^code',
    '$$\r\na + b\r\n\r\n+ c\r\n$$', '| A | B |\r\n| --- | --- |\r\n| 1 | 2 |', '<div>\r\nRaw HTML\r\n</div>', '![Image](image.png)\r\n\r\n^image', 'Escaped \\^attached\r\n\r\n^attached', 'Final \\^literal']
  const source = header + chunks.join('\r\n\r\n') + '\r\n', rows = markdownTransferPassages(source)
  assert.deepEqual(rows.map(row => source.slice(row.from, row.to)), chunks)
  assert.equal(rows[0]!.label, 'Heading'); assert.equal(rows.at(-1)!.label, 'Final ^literal')
  assert.equal(rows.at(-2)!.label, 'Escaped ^attached')
  for (const row of rows) {
    assert.equal(markdownTransferOffset(source, row.from, false), row.from)
    assert.equal(markdownTransferOffset(source, row.to, false), row.to)
  }
  for (const at of [0, source.indexOf('keep'), source.indexOf('Child'), source.indexOf('^code'), source.indexOf('^image'), source.indexOf('+ c'), source.indexOf('| 1'), source.indexOf('Raw HTML'), 1.5, NaN, Infinity, source.length + 1])
    assert.throws(() => markdownTransferOffset(source, at, false), /complete destination block/)
  assert.equal(markdownTransferOffset(source, undefined, true), header.length - 2)
  assert.equal(markdownTransferOffset(source, undefined, false), source.length)
})

test('destination discovery handles empty files, definitions and malformed metadata without inventing a block', () => {
  assert.deepEqual(markdownTransferPassages(''), [])
  assert.equal(markdownTransferOffset('\ufeff', undefined, true), 1)
  assert.deepEqual(markdownTransferPassages('[url]: https://example.com\n\nText [link][url]\n').map(row => row.label), ['Text link'])
  assert.throws(() => markdownTransferPassages('---\nmissing: closing\n'), /Frontmatter/)
  assert.throws(() => markdownTransferOffset('---\nmissing: closing\n', undefined, false), /Frontmatter/)
})

test('native before/after positions retain actual nested and column parents without exposing structural column siblings', () => {
  const paragraph = (id: string): DocumentBlock => ({ id, type: 'paragraph', content: [{ type: 'text', text: id, styles: {} }] })
  const document: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Target', tags: [], properties: {},
    createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', blocks: [paragraph('first'),
      { ...paragraph('parent'), children: [paragraph('nested-a'), paragraph('nested-b')] },
      { id: 'columns', type: 'roveColumns', children: [{ id: 'left', type: 'roveColumn', children: [paragraph('left-a'), paragraph('left-b')] },
        { id: 'right', type: 'roveColumn', children: [paragraph('right-a')] }] }, paragraph('last')] }
  const choices = nativeTransferPassages(document.blocks)
  assert.equal(choices.some(row => ['left', 'right'].includes(row.id)), false)
  for (const [id, parentId, siblingIds] of [['nested-b', 'parent', ['nested-a', 'nested-b']], ['left-b', 'left', ['left-a', 'left-b']]] as const) {
    const row = choices.find(row => row.id === id)!
    assert.equal(row.before.parent, parentId); assert.equal(row.after.parent, parentId)
    for (const side of ['before', 'after'] as const) {
      const next = editDocument(document, [{ kind: 'insert', blocks: [paragraph('inserted')], ...row[side] }])
      const children = parentId === 'parent' ? next.blocks[1]!.children! : next.blocks[2]!.children![0]!.children!
      assert.deepEqual(children.map(row => row.id), side === 'before' ? [siblingIds[0], 'inserted', siblingIds[1]] : [...siblingIds, 'inserted'])
      assert.deepEqual(next.blocks[0], document.blocks[0]); assert.deepEqual(next.blocks.at(-1), document.blocks.at(-1))
    }
  }
})
