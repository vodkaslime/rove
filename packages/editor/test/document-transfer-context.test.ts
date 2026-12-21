import test from 'node:test'
import assert from 'node:assert/strict'
import { nativeTransferContext, markdownTransferContext } from '../src/shared/document-transfer-context.js'
import { markdownResources } from '../src/shared/markdown-resources.js'
import type { DocumentBlock } from '../src/shared/document.js'

const paragraph = (id: string): DocumentBlock => ({ id, type: 'paragraph', content: [{ type: 'text', text: id, styles: {} }] })

test('native insertion context retains actual siblings, children, opaque data and the column ancestry', () => {
  const inserted = { ...paragraph('inserted'), props: { custom: { keep: [1, 'two'] } }, children: [paragraph('child')] }
  const blocks: DocumentBlock[] = [paragraph('earlier'), { id: 'columns', type: 'roveColumns', children: [
    { id: 'left', type: 'roveColumn', children: [paragraph('unrelated')] },
    { id: 'right', type: 'roveColumn', children: [{ ...paragraph('parent'), children: [paragraph('far'), paragraph('before'), inserted, paragraph('inserted-two'), paragraph('after'), paragraph('later')] }] },
  ] }, paragraph('last')]
  const original = structuredClone(blocks), value = nativeTransferContext(blocks, ['inserted-two', 'inserted'])
  assert.deepEqual(value.before.map(block => block.id), ['before'])
  assert.deepEqual(value.inserted, [inserted, paragraph('inserted-two')])
  assert.deepEqual(value.after.map(block => block.id), ['after'])
  assert.deepEqual(value.ancestors.map(row => [row.type, row.label, row.index]), [['roveColumns', '', 1], ['roveColumn', '', 1], ['paragraph', 'parent', 0]])
  assert.deepEqual(blocks, original)
  for (const ids of [[], ['missing'], ['before', 'after'], ['inserted', 'child'], ['inserted', 'inserted']]) assert.throws(() => nativeTransferContext(blocks, ids), /preview is unavailable/)
  const edge = nativeTransferContext([paragraph('one')], ['one'])
  assert.deepEqual(edge.before, []); assert.deepEqual(edge.after, []); assert.deepEqual(edge.ancestors, [])
})

test('Markdown context reaches late passages and preserves definitions, media identities, math and exact CRLF', () => {
  const before = Array.from({ length: 1200 }, (_, index) => `Earlier ${index}\r\n\r\n`).join('') + '$$\r\na + b\r\n$$\r\n\r\n'
  const fragment = '![Local image][asset]\r\n\r\n^picture\r\n\r\nText [manual][guide].\r\n'
  const suffix = '\r\n```js\r\nconst following = true\r\n```\r\n\r\n[asset]: ../media/picture.svg "Caption"\r\n[guide]: ../manual.md#usage\r\n'
  const source = '\ufeff---\r\nkeep: true\r\n---\r\n\r\n' + before + fragment + suffix
  const from = source.indexOf('![Local image]'), range = { from, to: from + fragment.length }, value = markdownTransferContext(source, range)
  assert.ok(value.before.endsWith('$$\r\na + b\r\n$$'))
  assert.ok(value.inserted.endsWith(fragment)); assert.ok(value.after.endsWith('```js\r\nconst following = true\r\n```'))
  assert.ok(!value.inserted.includes('Earlier')); assert.ok(!value.before.includes('Earlier')); assert.ok(!value.after.includes('^picture'))
  assert.deepEqual(markdownResources('Docs/target.md', value.inserted).map(row => row.path), ['media/picture.svg'])
  assert.ok(value.inserted.includes('[guide]: ../manual.md#usage'))
  for (const invalid of [{ from: from + 1, to: range.to }, { from, to: from + 3 }, { from: -1, to: range.to }, { from, to: source.length + 1 }])
    assert.throws(() => markdownTransferContext(source, invalid), /preview is unavailable/)
})

test('preview excerpts preserve the first reference definition even when a later duplicate lies inside the insertion', () => {
  const source = '[asset]: first.svg\n\nBefore\n\n![Picture][asset]\n\n[asset]: second.svg\n\nAfter\n'
  const value = markdownTransferContext(source, { from: source.indexOf('![Picture]'), to: source.indexOf('After') })
  assert.deepEqual(markdownResources('target.md', value.inserted).map(row => row.path), ['first.svg'])
})

test('native context keeps the destination list numbers across separately rendered excerpts without editing stored blocks', () => {
  const numbered = (id: string, start?: number): DocumentBlock => ({ ...paragraph(id), type: 'numberedListItem', ...(start !== undefined ? { props: { start } } : {}) })
  const blocks = [numbered('first', 7), numbered('before'), numbered('inserted'), numbered('after'), paragraph('break'), numbered('restart'), numbered('last', 20)]
  const original = structuredClone(blocks), context = nativeTransferContext(blocks, ['inserted'])
  assert.equal(context.before[0]!.props?.start, 8)
  assert.equal(context.inserted[0]!.props?.start, 9)
  assert.equal(context.after[0]!.props?.start, 10)
  assert.equal(nativeTransferContext(blocks, ['restart']).inserted[0]!.props?.start, 1)
  assert.equal(nativeTransferContext(blocks, ['restart']).after[0]!.props?.start, 20)
  assert.deepEqual(blocks, original)
})
