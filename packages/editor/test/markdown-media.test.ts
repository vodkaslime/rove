import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { markdown } from '@codemirror/lang-markdown'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { MarkdownMediaIndex } from '../src/client/markdown-media-index.js'
import { markdownResources } from '../src/shared/markdown-resources.js'

const stateFor = (doc: string) => EditorState.create({ doc, extensions: [markdown()] })
function images(state: EditorState, index = new MarkdownMediaIndex('docs/note.md'), metadataEnd = 0) {
  assert.ok(ensureSyntaxTree(state, state.doc.length, 2000))
  state = state.update({}).state
  index.update(state, metadataEnd)
  const result: ReturnType<MarkdownMediaIndex['image']>[] = []
  syntaxTree(state).iterate({ enter: node => {
    if (['FencedCode', 'CodeBlock', 'HTMLBlock'].includes(node.name)) return false
    if (node.name === 'Image') { result.push(index.image(state, node.from, node.to)); return false }
  } })
  return result.filter(item => item !== undefined)
}

test('inline and reference media decode authored alt, titles, entities and angle destinations', () => {
  const source = '![A \\[label\\] &amp;](<../media/image one.png> "Inline &amp; title")\n\n![Reference][rEf]\n\n![Collapsed][]\n\n![Shortcut]\n\n[REF]: ../media/ref.png "Reference title"\n[Collapsed]: ../media/collapsed.png\n[Shortcut]: ../media/shortcut.png\n'
  const found = images(stateFor(source))
  assert.deepEqual(found.map(item => item.path), ['media/image one.png', 'media/ref.png', 'media/collapsed.png', 'media/shortcut.png'])
  assert.equal(found[0]?.alt, 'A [label] &'); assert.equal(found[0]?.title, 'Inline & title')
  assert.equal(found[1]?.title, 'Reference title')
  assert.deepEqual(found.map(item => item.alt), ['A [label] &', 'Reference', 'Collapsed', 'Shortcut'])
  for (const item of found) assert.equal(source.slice(item.from, item.to), item.text)
  assert.equal(images(stateFor('![](../media/empty.png)'))[0]?.alt, '')
})

test('reference definitions normalize case and whitespace, retain container titles and use the first definition', () => {
  const source = '![A][my   label]\n\n> [My Label]: ../media/first.png\n>   "Quoted title"\n\n[my label]: ../media/second.png\n'
  const found = images(stateFor(source))
  assert.equal(found[0]?.path, 'media/first.png'); assert.equal(found[0]?.title, 'Quoted title')
  assert.equal(markdownResources('docs/note.md', source)[0]?.title, 'Quoted title')
})

test('Wiki media carries literal filenames, dimensions, aliases and media fragments', () => {
  const source = '![[../media/图 one.png|320x200]]\n\n![[sound.wav#t=0.2,1|Voice note]]\n\n![[report.pdf#page=2]]\n\n![[clip.webm|640]]\n'
  const found = images(stateFor(source))
  assert.equal(found.length, 4)
  assert.deepEqual([found[0]?.path, found[0]?.width, found[0]?.height, found[0]?.alt], ['media/图 one.png', 320, 200, '图 one.png'])
  assert.deepEqual([found[1]?.path, found[1]?.alt, found[1]?.fragment, found[1]?.mediaType], ['docs/sound.wav', 'Voice note', 't=0.2,1', 'audio/wav'])
  assert.equal(found[2]?.path, 'docs/report.pdf'); assert.equal(found[2]?.fragment, 'page=2')
  assert.equal(found[3]?.width, 640); assert.equal(found[3]?.mediaType, 'video/webm')
  for (const dimensions of ['0x0', '9999x9999']) {
    const invalid = images(stateFor('![[one.png|' + dimensions + ']]'))[0]!
    assert.equal(invalid.width, undefined); assert.equal(invalid.height, undefined)
  }
})

test('media lookup updates changed or deleted definitions and maps unchanged image source after preceding edits', () => {
  const index = new MarkdownMediaIndex('docs/note.md')
  let state = stateFor('![A][ref]\n\n[ref]: first.png "First"\n')
  assert.equal(images(state, index)[0]?.path, 'docs/first.png')
  const start = state.doc.toString().indexOf('first.png')
  state = state.update({ changes: { from: start, to: state.doc.length, insert: 'second.png "Second"\n' } }).state
  assert.equal(images(state, index)[0]?.path, 'docs/second.png'); assert.equal(images(state, index)[0]?.title, 'Second')
  state = state.update({ changes: { from: 0, insert: '# New heading\n\n' } }).state
  assert.equal(images(state, index)[0]?.from, '# New heading\n\n'.length)
  state = state.update({ changes: { from: state.doc.toString().indexOf('[ref]:'), to: state.doc.length } }).state
  assert.equal(images(state, index).length, 0)
})

test('definitions beyond the initial parse and viewport resolve after incremental parsing completes', () => {
  const source = '![Distant][end]\n\n' + 'A paragraph well beyond the visible viewport.\n\n'.repeat(8000) + '[end]: ../media/end.png "Distant"\n'
  const state = stateFor(source), index = new MarkdownMediaIndex('docs/note.md')
  index.update(state, 0)
  const found = images(state, index)
  assert.equal(found.length, 1); assert.equal(found[0]?.path, 'media/end.png'); assert.equal(found[0]?.title, 'Distant')
  const moved = state.update({ selection: { anchor: 10 } }).state
  assert.equal(images(moved, index)[0]?.path, 'media/end.png')
})

test('media excludes metadata, code, HTML blocks, escaping and absolute local URLs while exposing remote image identity', () => {
  const header = '---\nimage: ![header](hidden.png)\n---\n'
  const source = header + '\n![visible](ok.png)\n\n`![inline](inline.png)`\n\n```md\n![fenced](fenced.png)\n```\n\n<div>\n![html](html.png)\n</div>\n\n\\![[escaped.png]]\n\n![remote](https://example.com/a.png)\n\n![absolute](file:///etc/passwd)\n'
  const found = images(stateFor(source), undefined, header.length)
  assert.deepEqual(found.map(item => item.path), ['docs/ok.png', undefined])
  assert.equal(found[1]?.remote, true); assert.equal(found[1]?.href, 'https://example.com/a.png')
  assert.deepEqual(markdownResources('docs/note.md', source).map(item => item.path), ['docs/ok.png'])
})
