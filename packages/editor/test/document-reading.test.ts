import test from 'node:test'
import assert from 'node:assert/strict'
import { documentStatistics } from '../src/shared/document-statistics.js'
import { validateDocumentViews } from '../src/shared/document-views.js'
import type { DocumentBlock } from '../src/shared/document.js'

test('statistics count authored text and captions across nested blocks and tables, excluding file metadata', () => {
  const blocks: DocumentBlock[] = [
    { id: 'a', type: 'paragraph', content: [{ type: 'text', text: 'Hel', styles: {} }, { type: 'text', text: 'lo world', styles: { bold: true } }] },
    { id: 'b', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'One', styles: {} }], [{ type: 'link', href: 'https://exclude.example', content: [{ type: 'text', text: 'Two', styles: {} }] }]] }] } },
    { id: 'c', type: 'image', props: { name: 'ignore this filename.png', url: 'rove-asset:ignore', alt: 'not displayed', caption: 'A caption' }, children: [{ id: 'd', type: 'paragraph', content: '你好世界' }] },
  ]
  const stats = documentStatistics(blocks, 'zh')
  assert.equal(stats.words, 8); assert.equal(stats.blocks, 4); assert.equal(stats.attachments, 1)
  assert.equal(stats.characters, 30); assert.equal(stats.withoutSpaces, 28); assert.equal(stats.readingMinutes, 1)
  assert.deepEqual(documentStatistics([]), { words: 0, characters: 0, withoutSpaces: 0, blocks: 0, attachments: 0, readingMinutes: 0 })
  assert.equal(documentStatistics([{ id: 'unicode', type: 'paragraph', content: '👨‍👩‍👧‍👦 e\u0301 🇨🇳' }]).characters, 5, 'visible graphemes, not UTF-16 code units')
})

test('view recovery sanitizes semantic anchors without discarding valid legacy positions', () => {
  const id = crypto.randomUUID(), position = { anchor: 3, head: 5, scrollTop: 120, version: 'v1', viewport: { blockId: 'paragraph', textOffset: 6, offset: 12 } }
  const saved = { tabs: [{ id, path: 'Notes/a.rove.json', pinned: false, position, positions: { 0: position, 1: { ...position, viewport: { blockId: 'bad', offset: Infinity } } } }], reading: { 0: true, 1: 'yes', 2: true } }
  const restored = validateDocumentViews(saved)!
  assert.deepEqual(restored.tabs[0]!.position, position)
  assert.equal(restored.tabs[0]!.positions![1]!.viewport, undefined)
  assert.deepEqual(restored.reading, { 0: true })
  assert.equal(restored.tabs[0]!.positions![1]!.scrollTop, 120)
})
