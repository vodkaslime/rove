import test from 'node:test'
import assert from 'node:assert/strict'
import { DocumentBlockArchive, duplicateBlocks, selectedRoots } from '../src/shared/block-operations.js'
import { fromEditorBlocks, toEditorBlocks } from '../src/client/document-block-conversion.js'
import type { DocumentBlock } from '../src/shared/document.js'

test('duplicating nested selection preserves extension payloads and media while assigning distinct structural IDs', () => {
  const input: DocumentBlock[] = [{ id: 'callout', type: 'callout', props: { tone: 'warning', future: { values: [1, 2] } }, content: [{ type: 'text', text: 'Keep the warning', styles: { bold: true } }], children: [
    { id: 'image', type: 'image', props: { url: 'rove-asset:Notes%2Fassets%2Fsample.png', alt: 'A chart', caption: 'Keep caption', previewWidth: 240 } },
    { id: 'unknown', type: 'future.widget', props: { linkedBlock: 'callout', extra: { retain: true } } },
  ] }, { id: 'following', type: 'paragraph', content: [] }]
  const roots = selectedRoots(input, new Set(['callout', 'image', 'unknown']))
  assert.equal(roots.length, 1)
  let count = 0
  const copied = duplicateBlocks(roots, () => 'new-' + ++count)
  assert.deepEqual([copied[0]!.id, ...copied[0]!.children!.map(block => block.id)], ['new-1', 'new-2', 'new-3'])
  assert.deepEqual(copied[0]!.props, input[0]!.props)
  assert.deepEqual(copied[0]!.children![0]!.props, input[0]!.children![0]!.props)
  assert.equal(copied[0]!.children![1]!.props!.linkedBlock, 'callout', 'payload reference values are not structural IDs')
  copied[0]!.props!.tone = 'note'
  assert.equal(input[0]!.props!.tone, 'warning')
  assert.deepEqual(selectedRoots(input, new Set(['image', 'following'])).map(block => block.id), ['image', 'following'])
})

test('schema round-trips retain extension data through deletion, undo and duplicate redo', () => {
  const blocks: DocumentBlock[] = [{ id: 'parent', type: 'paragraph', props: { future: { keep: true } }, content: [{ type: 'text', text: 'Original', styles: {} }], children: [
    { id: 'child', type: 'future.chart', props: { values: [1, 2, 3] }, content: { source: 'outside' } },
  ] }]
  const archive = new DocumentBlockArchive(blocks)
  const edited: DocumentBlock[] = [{ id: 'parent', type: 'paragraph', props: { textAlignment: 'center' }, content: [{ type: 'text', text: 'Edited', styles: { bold: true } }], children: [] }]
  const current = fromEditorBlocks(edited, archive.values())
  assert.deepEqual(current[0]!.props, { future: { keep: true }, textAlignment: 'center' })
  assert.deepEqual(current[0]!.children, [], 'removed descendants must not be reinserted from the archive')
  archive.remember(current)
  archive.remember([])
  const undone = fromEditorBlocks(toEditorBlocks(blocks), archive.values())
  assert.deepEqual(undone[0]!.children, blocks[0]!.children)
  assert.deepEqual(undone[0]!.props!.future, { keep: true })
  const copies = duplicateBlocks(undone)
  archive.remember(copies)
  const schemaCopies = toEditorBlocks(copies).map(block => ({ ...block, props: { textAlignment: 'center' } }))
  const redone = fromEditorBlocks(schemaCopies, archive.values())
  assert.deepEqual(redone[0]!.props!.future, { keep: true })
  assert.deepEqual(redone[0]!.children![0]!.props!.values, [1, 2, 3])
  assert.notEqual(redone[0]!.children![0]!.id, 'child')
})
