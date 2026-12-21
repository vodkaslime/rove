import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { ensureSyntaxTree } from '@codemirror/language'
import { languageSupport } from '../src/client/languages.js'
import { markdownContainer, markdownLineContainer, sameMarkdownContainer } from '../src/client/markdown-containers.js'
import { markdownWebPresentation } from '../src/client/markdown-web-presentation.js'
import { markdownWebCards, markdownWebSource } from '../src/shared/markdown-web.js'
import { normalizedSource, sourceText, fileText } from '../src/client/source-text.js'

const create = (source: string) => EditorState.create({ doc: normalizedSource(source), extensions: [languageSupport('note.md', 'auto'), sourceText(source)] })
const cases: [string, number, { column: number; label?: string }[]][] = [
  ['> text', 2, [{ column: 0 }]],
  ['- text', 2, [{ column: 0, label: '•' }]],
  ['> - text', 4, [{ column: 0 }, { column: 2, label: '•' }]],
  ['- > text', 4, [{ column: 0, label: '•' }, { column: 2 }]],
  ['> > text', 4, [{ column: 0 }, { column: 2 }]],
  ['002) text', 5, [{ column: 0, label: '2.' }]],
  ['> 12. text', 6, [{ column: 0 }, { column: 2, label: '12.' }]],
  ['-\ttext', 4, [{ column: 0, label: '•' }]],
  ['>\ttext', 4, [{ column: 0 }]],
  ['- [x] text', 2, []],
  ['> - [ ] text', 4, [{ column: 0 }]],
  ['- first\n  text', 2, []],
  ['> - first\n>   text', 4, [{ column: 0 }]],
  ['- first\n  > text', 4, [{ column: 2 }]],
  ['3. first\n1. text', 3, [{ column: 0, label: '4.' }]],
]
for (const [source, columns, markers] of cases) test(`visual container retains authored source: ${JSON.stringify(source)}`, () => {
  const raw = '\ufeffHeading\r\n\n' + source.replaceAll('\n', '\r\n') + '\n', state = create(raw)
  const from = state.doc.lineAt(state.doc.toString().lastIndexOf('text')).from
  const actual = markdownLineContainer(state, from, state.doc.toString())
  assert.ok(actual); assert.equal(actual.columns, columns); assert.deepEqual(actual.markers, markers)
  assert.equal(actual.from, from); assert.equal(fileText(state), raw)
})

test('ordinary indentation and lazy continuations are not invented containers', () => {
  for (const source of ['  text', '    text', '\ttext', 'some - text', '\\> text', '- first\ntext', '> first\ntext', '> > first\n> text']) {
    const state = create(source), at = source.lastIndexOf('text')
    assert.equal(markdownContainer(state, at), undefined, source)
  }
})

test('card replacements own the complete first prefix and leave exact source untouched', () => {
  const card = markdownWebSource({ href: 'https://example.com/', title: 'Example', description: '', siteName: '', display: 'bookmark' })
  for (const [first, next] of [['> ', '> '], ['- ', '  '], ['> - ', '>   '], ['9. ', '   '], ['- > ', '  > ']]) {
    const raw = '\ufeffHeading\r\n\n' + first + card.replaceAll('\n', '\n' + next) + '\r\n\nTail.'
    const field = markdownWebPresentation(() => { throw new Error('No DOM in logic test') }, () => {})
    const state = create(raw).update({ effects: [] }).state
    const configured = EditorState.create({ doc: state.doc, extensions: [languageSupport('note.md', 'auto'), sourceText(raw), field] })
    const cards = markdownWebCards(configured.doc.toString()); assert.equal(cards.length, 1)
    const decorations = configured.field(field), cursor = decorations.iter()
    assert.equal(cursor.from, configured.doc.lineAt(cards[0]!.from).from)
    assert.equal(cursor.to, cards[0]!.to)
    const widget = cursor.value!.spec.widget
    assert.equal(cursor.from + widget.container.to - widget.container.from, cards[0]!.from)
    assert.equal(fileText(configured), raw)
    assert.equal(configured.facet(EditorView.decorations).length, 1)
    assert.equal(configured.update({ selection: { anchor: cursor.from } }).state.field(field).size, 0)
  }
})

test('presentation identity follows shape rather than absolute positions', () => {
  const one = markdownContainer(create('> - text'), 4)!, two = markdownContainer(create('Before\n\n> - text'), 12)!
  assert.ok(sameMarkdownContainer(one, two)); assert.ok(!sameMarkdownContainer(one, markdownContainer(create('> text'), 2)))
})

test('late grammar completion still identifies nested content', () => {
  const source = 'Paragraph.\n\n'.repeat(2000) + '> - text', state = create(source)
  const tree = ensureSyntaxTree(state, source.length, 1000); assert.ok(tree)
  // The original syntax tree owns the result; no standalone parser is needed.
  const context = markdownContainer(state.update({}).state, source.lastIndexOf('text'))
  assert.equal(context?.columns, 4)
})

test('equal visual widths with different prefix byte lengths do not reuse source callbacks', () => {
  assert.ok(!sameMarkdownContainer(markdownContainer(create('-\ttext'), 2), markdownContainer(create('-   text'), 4)))
})

test('web fields refresh their prefix range when the maintained grammar catches up', () => {
  const card = markdownWebSource({ href: 'https://example.com/', title: 'Late card', description: '', siteName: '', display: 'bookmark' })
  const source = 'Paragraph.\n\n'.repeat(2000) + '> - ' + card.replaceAll('\n', '\n>   ')
  const field = markdownWebPresentation(() => { throw new Error('No DOM in logic test') }, () => {})
  let state = EditorState.create({ doc: source, extensions: [languageSupport('note.md', 'auto'), field] })
  const before = state.field(field).iter().from
  assert.ok(ensureSyntaxTree(state, source.length, 1000))
  state = state.update({}).state
  const after = state.field(field).iter().from
  assert.equal(after, source.indexOf('> - ')); assert.ok(before >= after)
  assert.equal(state.doc.toString(), source)
})

test('container whitespace belongs to the grammar, never to literal text inside a child', () => {
  const sources = ['> <div>\n> - literal\n> </div>', '- <div>\n  > literal\n  </div>']
  for (const source of sources) {
    const state = create(source), line = state.doc.line(2), prefix = markdownLineContainer(state, line.from, source)
    assert.equal(prefix, undefined, 'Do not reinterpret a literal marker as a nested container')
    const valid = markdownContainer(state, line.from + 2, source)
    assert.equal(valid?.columns, 2, 'The actual container prefix remains valid')
  }
})
