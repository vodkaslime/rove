import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Text } from '@codemirror/state'
import { history, redo, undo } from '@codemirror/commands'
import { sourceText, fileText, normalizedSource } from '../src/client/source-text.js'
import { markdownFragmentEdit, markdownWebEdit } from '../src/client/markdown-content-insertion.js'
import { markdownWebCards, markdownWebSource, type MarkdownWebDetails } from '../src/shared/markdown-web.js'
import { markdownGfmTree } from '../src/shared/markdown-links.js'
const value: MarkdownWebDetails = { href: 'https://example.com/', title: 'Example', description: '', siteName: '', display: 'bookmark' }
const create = (raw: string) => EditorState.create({ doc: Text.of(normalizedSource(raw).split('\n')), extensions: [sourceText(raw), history()] })
test('web replacement keeps BOM, mixed line endings, ordinary block boundaries and exact undo', () => {
  for (const raw of ['\ufeff/web', '\ufeffBefore\r\n\n/web\r\n\nAfter.\n']) {
    let state = create(raw), from = state.doc.toString().indexOf('/web'), to = from + 4
    state = state.update(markdownWebEdit(state, { from, to, existing: false, details: value }, value)).state
    const card = markdownWebSource(value).replaceAll('\n', raw.includes('\r\n') ? '\r\n' : '\n')
    const expected = raw.replace('/web', card) + (raw.endsWith('/web') ? '\n\n' : '')
    assert.equal(fileText(state), expected); assert.equal(markdownWebCards(fileText(state)).length, 1)
    assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), raw)
    assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), expected)
  }
})
test('multiline fragments leave usable paragraphs around tables and fences, preserving unrelated bytes and fragment bytes', () => {
  for (const fragment of ['| A | B |\n| --- | --- |\n| X | Y |', '```js\nconst value = 1\n```', '- one\n- two']) {
    for (const raw of ['\ufeff/fragment', 'Before\r\n/fragment\nAfter\r\n', 'Before\r\n\n/fragment\r\n\nAfter\n']) {
      let state = create(raw), from = state.doc.toString().indexOf('/fragment'), to = from + 9
      state = state.update(markdownFragmentEdit(state, from, to, fragment)).state
      const inserted = fileText(state)
      assert.ok(inserted.includes(fragment)); assert.ok(inserted.startsWith(raw.startsWith('\ufeff') ? '\ufeff' + fragment : 'Before'))
      const tree = markdownGfmTree(inserted)
      assert.equal(tree.children?.filter(node => ['table', 'code', 'list'].includes(node.type)).length, 1)
      if (raw.includes('After')) assert.equal(tree.children?.at(-1)?.children?.[0]?.value, 'After')
      else assert.ok(inserted.endsWith('\n\n'))
      assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), raw)
      assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), inserted)
    }
  }
  assert.equal(fileText(create('A /fragment B').update(markdownFragmentEdit(create('A /fragment B'), 2, 11, '**inline**')).state), 'A **inline** B')
})
test('invalid ranges, null bytes, read-only and oversized insertions are refused before dispatch', () => {
  const state = create('/web')
  for (const [from, to] of [[-1, 4], [0, 100], [2, 1], [0, 1.5], [NaN, 4]]) {
    assert.throws(() => markdownFragmentEdit(state, from!, to!, 'text'), /Invalid editor change/)
    assert.throws(() => markdownWebEdit(state, { from: from!, to: to!, existing: false, details: value }, value), /Invalid editor change/)
  }
  assert.throws(() => markdownFragmentEdit(state, 0, 4, '\0'), /UTF-8/)
  assert.throws(() => markdownFragmentEdit(state, 0, 4, '界'.repeat(400000)), /1 MiB/)
  const locked = EditorState.create({ doc: '/web', extensions: [EditorState.readOnly.of(true)] })
  assert.throws(() => markdownFragmentEdit(locked, 0, 4, 'text'), /Switch to editing/)
  assert.throws(() => markdownWebEdit(locked, { from: 0, to: 4, existing: false, details: value }, value), /Switch to editing/)
})

test('block insertion places continued typing beyond existing separators instead of inside closing syntax', () => {
  for (const ending of ['', '\n', '\n\n', '\n\nAfter']) {
    for (const kind of ['web', 'fragment']) {
      const original = '\ufeffBefore\r\n\n/request' + ending, initial = create(original), from = initial.doc.toString().indexOf('/request'), to = from + 8
      const spec = kind === 'web' ? markdownWebEdit(initial, { from, to, existing: false, details: value }, value)
        : markdownFragmentEdit(initial, from, to, '| A | B |\n| --- | --- |\n| X | Y |')
      let state = initial.update(spec).state
      const caret = state.selection.main.head
      assert.equal(state.doc.sliceString(caret - 2, caret), '\n\n', kind + ':' + JSON.stringify(ending))
      state = state.update({ changes: { from: caret, insert: 'Continued writing' } }).state
      if (kind === 'web') assert.equal(markdownWebCards(fileText(state)).length, 1)
      else assert.equal(markdownGfmTree(fileText(state)).children?.find(node => node.type === 'table')?.children?.length, 2)
    }
  }
})
