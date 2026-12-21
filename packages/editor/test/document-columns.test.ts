import test from 'node:test'
import assert from 'node:assert/strict'
import { Schema } from 'prosemirror-model'
import { columnSiblings, createColumns, stackColumns } from '../src/shared/document-columns.js'
import { fromEditorBlocks, toEditorBlocks } from '../src/client/document-block-conversion.js'
import { DocumentBlockArchive } from '../src/shared/block-operations.js'
import { historyBlockText, historyDecorations } from '../src/client/document-history-diff.js'
import type { DocumentBlock } from '../src/shared/document.js'

const p = (id: string): DocumentBlock => ({ id, type: 'paragraph', content: [{ type: 'text', text: id, styles: { bold: true } }] })
test('column arrangement and stacking preserve every identity, mark, resource and opaque field', () => {
  const blocks = [p('a'), { ...p('b'), children: [p('nested')] },
    { id: 'image', type: 'image', props: { url: 'rove-asset:Notes%2Fassets%2Fimage.svg#image%2Fsvg%2Bxml', alt: 'Kept' } },
    { id: 'custom', type: 'third.party', props: { future: { unknown: ['original', null] } }, extension: [4, 7] } as DocumentBlock, p('last')]
  const original = structuredClone(blocks)
  for (const count of [2, 3, 4]) {
    const layout = createColumns(blocks, count)
    assert.equal(layout.children?.length, count)
    const stacked = stackColumns([layout]).filter(block => blocks.some(original => original.id === block.id))
    assert.deepEqual(stacked, original)
    const archive = new DocumentBlockArchive([layout]), restored = fromEditorBlocks(toEditorBlocks([layout]), archive.values())
    const withDefaults = (rows: DocumentBlock[]): DocumentBlock[] => rows.map(row => ({ ...row, props: row.props ?? {}, ...(row.children ? { children: withDefaults(row.children) } : {}) }))
    assert.deepEqual(restored, withDefaults([layout]), 'only the existing editor boundary adds empty default properties')
    assert.deepEqual(blocks, original)
    layout.children![0]!.children![0]!.props = { changed: true }
    assert.deepEqual(blocks, original, 'arrangement never mutates the source document')
  }
  assert.throws(() => createColumns(blocks, 5), /two, three or four/)
  for (const count of [2, 3, 4]) assert.equal(createColumns([], count).children?.every(column => column.children?.[0]?.type === 'paragraph'), true)
})

test('only adjacent siblings can be wrapped; named-only columns cannot become ordinary content', () => {
  const blocks = [p('a'), { ...p('b'), children: [p('child')] }, p('c')]
  assert.deepEqual(columnSiblings(blocks, new Set(['a', 'b'])).map(row => row.id), ['a', 'b'])
  for (const ids of [[], ['a', 'c'], ['a', 'child'], ['missing']]) assert.throws(() => columnSiblings(blocks, new Set(ids)), /adjacent blocks/)
  const layout = createColumns(blocks)
  assert.throws(() => columnSiblings([layout], new Set(layout.children!.map(column => column.id))), /layout controls/)
  const nested = createColumns([p('inside-left'), p('inside-right')])
  layout.children![0]!.children!.push(nested)
  assert.deepEqual(stackColumns([layout]).map(block => block.id), ['a', 'b', 'inside-left', 'inside-right', 'c'])
})

test('history decorates layout containers without counting child text twice', () => {
  const schema = new Schema({ nodes: {
    doc: { content: 'layout+' }, layout: { content: 'column+', attrs: { id: { default: null } }, blockConfig: { type: 'layout', propSchema: {}, content: 'none', layoutOnly: true } },
    column: { content: 'blockContainer+', attrs: { id: { default: null } }, blockConfig: { type: 'column', propSchema: {}, content: 'none', layoutOnly: true } },
    blockContainer: { content: 'paragraph', attrs: { id: { default: null } } }, paragraph: { content: 'text*' }, text: {},
  } })
  const document = (text: string) => schema.node('doc', null, schema.node('layout', { id: 'group' }, schema.node('column', { id: 'column' },
    schema.node('blockContainer', { id: 'paragraph' }, schema.node('paragraph', null, schema.text(text))))))
  const before = document('Before'), after = document('After'), texts = historyBlockText(after)
  assert.equal(texts.get('group')?.text, ''); assert.equal(texts.get('column')?.text, ''); assert.equal(texts.get('paragraph')?.text, 'After')
  const decorated = historyDecorations(after, before, { metadata: [], blocks: [{ id: 'group', kind: 'changed' }, { id: 'paragraph', kind: 'changed' }] }, 'after').find()
  assert.ok(decorated.some(row => row.from === 0 && row.to === after.firstChild!.nodeSize))
  assert.ok(decorated.some(row => after.textBetween(row.from, row.to) === 'After'))
})
