import test from 'node:test'
import assert from 'node:assert/strict'
import { captureTransferredMarkdown, markdownTransferRange, markdownTransferSelection, removeTransferredMarkdown } from '../src/shared/markdown-source-transfer.js'
import { markdownAnchors, markdownReferences } from '../src/shared/markdown-links.js'
import { markdownResources } from '../src/shared/markdown-resources.js'

const select = (source: string, text: string) => markdownTransferSelection(source, { from: source.indexOf(text), to: source.indexOf(text) + text.length })

test('selection chooses complete adjacent or nested list items without swallowing unrelated siblings', () => {
  const source = '\ufeff---\r\nkeep: true\r\n---\r\n\r\n7. Before\r\n8. Parent\r\n   - First child\r\n   - Second child\r\n9. After\n'
  for (const [text, expected] of [
    ['Before', '7. Before'], ['Parent', '8. Parent\r\n   - First child\r\n   - Second child'],
    ['First child', '- First child'], ['First child\r\n   - Second child', '- First child\r\n   - Second child'],
  ]) {
    const range = select(source, text!)
    assert.equal(source.slice(range.from, range.to), expected)
    assert.doesNotThrow(() => markdownTransferRange(source, range))
  }
  const body = markdownTransferSelection(source, { from: 0, to: source.length })
  assert.equal(body.from, source.indexOf('7. Before')); assert.equal(body.to, source.indexOf('After') + 5)
  assert.throws(() => markdownTransferRange(source, { from: source.indexOf('First child'), to: source.indexOf('First child') + 5 }), /complete Markdown blocks/)
})

test('moving first, middle, last and parent items keeps exact untouched source and meaningful list structure', () => {
  const source = '- Before\r\n- Parent\r\n  - Child one\r\n  - Child two\n- After\r\n'
  for (const text of ['Before', 'Parent', 'Child one', 'Child two', 'After']) {
    const range = select(source, text), after = removeTransferredMarkdown(source, range)
    assert.equal(after, source.slice(0, range.from) + source.slice(range.to))
    assert.ok(captureTransferredMarkdown(source, range).startsWith('- '))
  }
  const ordered = '7. Before\n8. Parent\n   - Child\n9. After\n', range = select(ordered, 'Before')
  assert.equal(removeTransferredMarkdown(ordered, range), '\n8. Parent\n   - Child\n9. After\n')
  const children = select(source, 'Child one\r\n  - Child two')
  assert.equal(captureTransferredMarkdown(source, children), '- Child one\r\n- Child two')
  assert.equal(removeTransferredMarkdown(source, children), '- Before\r\n- Parent\r\n  \n- After\r\n')
})

test('quoted and inline-nested extraction retains child syntax, container ownership and raw line endings', () => {
  for (const source of ['> - First\r\n> - Last\n', '- - First\r\n  - Last\n', '> - - First\r\n>   - Last\n', '- > - First\r\n  > - Last\n']) {
    const range = select(source, 'First')
    assert.equal(captureTransferredMarkdown(source, range), '- First')
    assert.equal(removeTransferredMarkdown(source, range), source.slice(0, range.from) + source.slice(range.to))
  }
  const source = '> - Parent\n>   - Child\n>\n> After\n', range = select(source, 'Parent')
  assert.equal(captureTransferredMarkdown(source, range), '- Parent\n  - Child\n')
  assert.equal(removeTransferredMarkdown(source, range), '> \n> After\n')
})

test('shared reference definitions travel with nested fragments and survive removal from their defining item', () => {
  const source = '\ufeff---\r\nkeep: exact\r\n---\r\n\r\n- Before ![Other][asset]\r\n- Parent\r\n  - Selected ![Image][asset]\r\n\r\n    [asset]: ../image.png "Original"\r\n  - Retained\r\n\r\n[asset]: wrong.png\r\n'
  const range = select(source, 'Selected'), fragment = captureTransferredMarkdown(source, range, 'fixed'), after = removeTransferredMarkdown(source, range)
  assert.ok(fragment.startsWith('- Selected ![Image][rove-fixed-0]'))
  assert.deepEqual(markdownResources('notes/from.md', fragment).map(row => row.path), ['image.png'])
  assert.deepEqual(markdownResources('notes/from.md', after).map(row => row.path), ['image.png'])
  assert.ok(after.startsWith('\ufeff---\r\nkeep: exact\r\n---\r\n'))
  assert.ok(after.includes('- Before ![Other][asset]\r\n- Parent\r\n'))
  assert.ok(after.endsWith('[asset]: wrong.png\r\n'))
  const outside = '> [url]: https://example.com\n>   "Original title"\n\n- Parent\n  - Selected [label][url]\n  - Retained\n'
  const captured = captureTransferredMarkdown(outside, select(outside, 'Selected'), 'outside')
  assert.equal(markdownReferences(captured)[0]!.href, 'https://example.com')
  assert.ok(captured.includes('"Original title"'))
})

test('whole-list identities remain with retained siblings and move with the complete addressed list', () => {
  const source = '- Parent\n  - First ^first\n  - Last ^last\n\n  ^children\n- After\n\n^all\n'
  const first = select(source, 'First'), after = removeTransferredMarkdown(source, first)
  assert.deepEqual(markdownAnchors(after).map(row => row.anchor), ['^last', '^children', '^all'])
  assert.deepEqual(markdownAnchors(captureTransferredMarkdown(source, first)).map(row => row.anchor), ['^first'])
  const children = select(source, 'First ^first\n  - Last ^last'), content = captureTransferredMarkdown(source, children)
  assert.ok(content.endsWith('^children'))
  assert.deepEqual(markdownAnchors(content).map(row => row.anchor), ['^first', '^last', '^children'])
  assert.deepEqual(markdownAnchors(removeTransferredMarkdown(source, children)).map(row => row.anchor), ['^all'])
})

test('moving an entire top-level container keeps its shared definitions and their original first binding', () => {
  for (const container of ['- Selected\r\n\r\n  [asset]: ../image.png "Original"', '> Selected\r\n>\r\n> [asset]: ../image.png "Original"']) {
    const source = '\ufeff---\r\nkeep: exact\r\n---\r\n\r\n' + container + '\r\n\r\n![Outside][asset]\r\n\r\n[asset]: wrong.png\r\n'
    const range = select(source, 'Selected'), after = removeTransferredMarkdown(source, range)
    assert.deepEqual(markdownResources('notes/from.md', after).map(row => row.path), ['image.png'])
    assert.ok(after.startsWith('\ufeff---\r\nkeep: exact\r\n---\r\n'))
    assert.ok(after.endsWith('![Outside][asset]\r\n\r\n[asset]: wrong.png\r\n'))
    assert.ok(!after.includes('Selected'))
  }
})

test('technical blocks, continuation paragraphs, tables and nested items remain part of the chosen item', () => {
  const source = '- Before\n- Selected\n\n  ```js\n  const marker = "- literal"\n  ```\n\n  Continuation ^kept\n\n  | A | B |\n  | - | - |\n  | x | y |\n\n  - Child\n- After\n'
  const range = select(source, 'const marker'), fragment = captureTransferredMarkdown(source, range)
  assert.ok(fragment.startsWith('- Selected\n')); assert.ok(fragment.includes('  const marker = "- literal"'))
  assert.ok(fragment.endsWith('  - Child')); assert.ok(fragment.includes('  | x | y |'))
  assert.equal(removeTransferredMarkdown(source, range), '- Before\n\n- After\n')
  assert.throws(() => markdownTransferRange(source, { from: source.indexOf('```js'), to: source.indexOf('Continuation') }), /complete Markdown blocks/)
})
