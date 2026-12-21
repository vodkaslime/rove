import test from 'node:test'
import assert from 'node:assert/strict'
import { markdownTransferDestinations, markdownTransferPassages } from '../src/shared/document-transfer-position.js'
import { insertMarkdownList, markdownListPosition } from '../src/shared/markdown-list-transfer.js'
import { markdownTransferContext } from '../src/shared/document-transfer-context.js'
import { markdownAnchors } from '../src/shared/markdown-links.js'
import { markdownResources } from '../src/shared/markdown-resources.js'

test('list destination choices preserve whole source ranges while exposing ordered and nested item positions', () => {
  const source = '\ufeff---\r\nkeep: true\r\n---\r\n\r\n7. First\r\n8. Parent\r\n   - Child one\r\n   - Child two\r\n9. Last\r\n'
  assert.equal(markdownTransferPassages(source).length, 1)
  const rows = markdownTransferDestinations(source), items = rows.filter(row => row.list !== undefined)
  assert.deepEqual(items.map(row => [row.label, row.depth]), [['First', 1], ['Parent', 1], ['Child one', 2], ['Child two', 2], ['Last', 1]])
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length)
  for (const row of items) for (const at of [row.from, row.to]) assert.ok(markdownListPosition(source, row.list!, at))
  const child = items.find(row => row.label === 'Child two')!
  assert.throws(() => markdownListPosition(source, child.list!, child.from + 1), /complete destination block/)
  assert.throws(() => markdownListPosition(source, -1, child.from), /complete destination block/)
})

test('first, middle and last list insertions retain BOM, untouched bytes, real numbering and ordinary references', () => {
  const source = '\ufeffBefore\r\n\r\n7. First\r\n8. Second\r\n9. Last\n\nAfter\n'
  const rows = markdownTransferDestinations(source).filter(row => row.list !== undefined)
  for (const [index, side] of [[0, 'from'], [1, 'from'], [2, 'to']] as const) {
    const target = rows[index]!, result = insertMarkdownList(source, 'Inserted ^kept', target.list!, target[side])
    const marker = 7 + index + Number(side === 'to'), prefix = side === 'from' ? source.slice(0, target.from) : source.slice(0, target.to) + '\r\n'
    const suffix = side === 'from' ? '\r\n' + source.slice(target.from) : source.slice(target.to)
    assert.equal(result.text, prefix + marker + '. Inserted ^kept' + suffix)
    assert.equal(markdownAnchors(result.text).filter(row => row.anchor === '^kept').length, 1)
    const context = markdownTransferContext(result.text, result)
    assert.equal(context.inserted, marker + '. Inserted ^kept')
    if (index === 1) { assert.equal(context.before, '7. First'); assert.equal(context.after, '9. Second') }
  }
})

test('nested and quoted list insertions retain technical content, nested items, checkbox values and reference media', () => {
  const source = '- Parent\n  - First\n  - Last\n- Tail\n', target = markdownTransferDestinations(source).find(row => row.list !== undefined && row.label === 'Last')!
  const fragment = '- [x] Checked\n- Second\n  - Nested\n\n```js\nconst marker = "- not a list"\n```\n\n![Local][asset]\n\n[asset]: picture.svg\n'
  const result = insertMarkdownList(source, fragment, target.list!, target.from)
  assert.ok(result.text.startsWith('- Parent\n  - First\n  - [x] Checked\n  - Second\n    - Nested\n'))
  assert.ok(result.text.includes('  - ```js\n    const marker = "- not a list"\n    ```'))
  assert.ok(result.text.endsWith('\n  - Last\n- Tail\n'))
  assert.deepEqual(markdownResources('note.md', result.text).map(row => row.path), ['picture.svg'])
  const context = markdownTransferContext(result.text, result)
  assert.ok(context.before.endsWith('- First')); assert.ok(context.after.endsWith('- Last'))
  assert.deepEqual(markdownResources('note.md', context.inserted).map(row => row.path), ['picture.svg'])
  const quoted = '> - First\n> - Last\n', choice = markdownTransferDestinations(quoted).find(row => row.list !== undefined && row.label === 'Last')!
  assert.equal(insertMarkdownList(quoted, 'One\n\nTwo', choice.list!, choice.from).text, '> - First\n> - One\n> - Two\n> - Last\n')
})

test('tabbed source indentation and destination checkboxes preserve nested content without copying task state', () => {
  const source = '- [x] Existing\n- [ ] Next\n', target = markdownTransferDestinations(source).find(row => row.list !== undefined && row.label === '[ ] Next')!
  const result = insertMarkdownList(source, '-\tFirst\n\tcontinuation\n\t- Child\n', target.list!, target.from)
  assert.equal(result.text, '- [x] Existing\n- [ ] First\n  continuation\n  - Child\n- [ ] Next\n')
})

test('inline nested lists and quoted item excerpts retain their enclosing parent and continuation structure', () => {
  for (const [source, expected] of [
    ['- - First\n  - Last\n', '- - Inserted\n  - First\n  - Last\n'],
    ['> - - First\n>   - Last\n', '> - - Inserted\n>   - First\n>   - Last\n'],
    ['- > - First\n  > - Last\n', '- > - Inserted\n  > - First\n  > - Last\n'],
  ]) {
    const target = markdownTransferDestinations(source!).filter(row => row.list !== undefined && row.label === 'First').at(-1)!
    const result = insertMarkdownList(source!, 'Inserted', target.list!, target.from)
    assert.equal(result.text, expected)
    assert.equal(markdownTransferContext(result.text, result).after, '- First')
  }
  const source = '> - First\n> - Last\n', target = markdownTransferDestinations(source).find(row => row.list !== undefined && row.label === 'Last')!
  const result = insertMarkdownList(source, 'Paragraph\ncontinuation\n\n```js\nkeep()\n```', target.list!, target.from)
  const context = markdownTransferContext(result.text, result)
  assert.equal(context.inserted, '- Paragraph\n  continuation\n- ```js\n  keep()\n  ```')
})

test('a list-owned block identity stays attached to its whole nested list and unsafe structures never alter the destination', () => {
  const source = '- Before\n- After\n', target = markdownTransferDestinations(source).find(row => row.list !== undefined && row.label === 'After')!
  const result = insertMarkdownList(source, '- One\n- Two\n\n^group\n', target.list!, target.from)
  assert.equal(result.text, '- Before\n- - One\n  - Two\n  \n  ^group\n- After\n')
  const anchor = markdownAnchors(result.text).find(row => row.anchor === '^group')!
  assert.ok(result.text.slice(anchor.from, anchor.to).includes('One\n  - Two'))
  assert.throws(() => insertMarkdownList(source, '```js\nunfinished\n', target.list!, target.from), /open Markdown block/)
  assert.equal(source, '- Before\n- After\n')
})
