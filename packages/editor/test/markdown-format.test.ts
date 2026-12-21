import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorSelection, EditorState, Text } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { history, redo, undo } from '@codemirror/commands'
import { markdownFormatTransaction, type MarkdownFormat } from '../src/client/markdown-format.js'
import { languageSupport } from '../src/client/languages.js'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'
import { markdownReferences } from '../src/shared/markdown-links.js'

function state(source: string, selected: string, reverse = false) {
  const text = normalizedSource(source), from = text.indexOf(selected), to = from + selected.length
  assert.notEqual(from, -1)
  return EditorState.create({ doc: Text.of(text.split('\n')), selection: EditorSelection.range(reverse ? to : from, reverse ? from : to),
    extensions: [languageSupport('note.md', 'auto'), sourceText(source), history()] })
}
function format(source: string, selected: string, kind: MarkdownFormat, reverse = false) {
  let current = state(source, selected, reverse)
  const spec = markdownFormatTransaction(current, kind)
  assert.ok(spec, 'The selected prose supports this formatting action')
  current = current.update(spec).state
  return current
}
function marks(current: EditorState) {
  const tree = ensureSyntaxTree(current, current.doc.length, 1000)!, result: { kind: string; text: string }[] = []
  tree.iterate({ enter(node) {
    if (['StrongEmphasis', 'Emphasis', 'Strikethrough', 'InlineCode'].includes(node.name)) {
      const children = node.node.getChildren(node.name === 'InlineCode' ? 'CodeMark' : node.name === 'Strikethrough' ? 'StrikethroughMark' : 'EmphasisMark')
      result.push({ kind: node.name, text: current.doc.sliceString(children[0]!.to, children.at(-1)!.from) })
    }
  } }); return result
}

test('italic inside bold adds an actual nested style rather than removing bold delimiters', () => {
  const after = format('Before **word** after', 'word', 'italic')
  assert.equal(fileText(after), 'Before ***word*** after')
  assert.deepEqual(marks(after).map(mark => mark.kind).sort(), ['Emphasis', 'StrongEmphasis'])
  assert.equal(fileText(format(fileText(after), 'word', 'italic')), 'Before **word** after')
})
test('partial removal retains the remainder and nested styles', () => {
  assert.equal(fileText(format('**alpha beta gamma**', 'beta', 'bold')), '**alpha** beta **gamma**')
  assert.equal(fileText(format('***alpha beta gamma***', 'beta', 'bold')), '***alpha** beta **gamma***')
  const crossing = format('**alpha *beta gamma* omega**', 'alpha *beta', 'bold')
  assert.deepEqual(marks(crossing).map(mark => mark.kind).sort(), ['Emphasis', 'StrongEmphasis', 'StrongEmphasis'])
  assert.equal(fileText(crossing), 'alpha *beta **gamma*** **omega**')
})
test('mixed style selections become one style and selected authored delimiters do not multiply', () => {
  assert.equal(fileText(format('alpha **beta** gamma', 'alpha **beta** gamma', 'bold')), '**alpha beta gamma**')
  assert.equal(fileText(format('__alpha__ and **beta**', '__alpha__ and **beta**', 'bold')), '**alpha and beta**')
  assert.equal(fileText(format('A __word__ B', '__word__', 'bold')), 'A word B')
  assert.equal(fileText(format('A ~~word~~ B', 'word', 'strike')), 'A word B')
})
test('paragraphs, quote/list prefixes, checkboxes and cells retain structure', () => {
  const source = 'First\n\n> Second\n\n- Third\n- [ ] Fourth\n\n| Left | Right |\n| --- | --- |\n| A | B |\n'
  const result = format(source, source, 'bold')
  assert.equal(fileText(result), '**First**\n\n> **Second**\n\n- **Third**\n- [ ] **Fourth**\n\n| **Left** | **Right** |\n| --- | --- |\n| **A** | **B** |\n')
  assert.equal(marks(result).filter(mark => mark.kind === 'StrongEmphasis').length, 8)
})
test('link labels format without changing destinations, images, literal code or metadata', () => {
  const source = '\ufeff---\nname: retained\n---\n\nA [label](https://example.com "title") `literal` ![alt](image.png) tail\n\n```js\nconst value = 1\n```\n\n    indented\n'
  const result = format(source, source, 'bold')
  assert.equal(fileText(result), '\ufeff---\nname: retained\n---\n\n**A** [**label**](https://example.com "title") `literal` ![alt](image.png) **tail**\n\n```js\nconst value = 1\n```\n\n    indented\n')
  for (const selected of ['retained', 'https://example.com', 'literal', 'alt', 'const value', 'indented']) assert.equal(markdownFormatTransaction(state(source, selected), 'bold'), undefined)
})

test('library identities, Wiki embeds and technical source keep their original syntax during broad formatting', () => {
  const source = 'Before [[linked note|label]] and ![[image.png|120]] with $x*y*z$ after ^anchor\n'
  const result = format(source, source, 'bold')
  assert.equal(fileText(result), '**Before** [[linked note|label]] **and** ![[image.png|120]] **with** $x*y*z$ **after** ^anchor\n')
  for (const selected of ['linked note', 'image.png', 'x*y*z', 'anchor']) for (const kind of ['bold', 'code'] as const) assert.equal(markdownFormatTransaction(state(source, selected), kind), undefined)
})

test('explicit, collapsed and shortcut reference links retain their original identities when their labels are formatted', () => {
  for (const [link, expected] of [['[label][target]', '[**label**][target]'], ['[target][]', '[**target**][target]'], ['[target]', '[**target**][target]']]) {
    const source = link + '\n\n[target]: https://example.com "Title"\n'
    const result = format(source, link!, 'bold')
    assert.equal(fileText(result), expected + '\n\n[target]: https://example.com "Title"\n')
    assert.equal(markdownReferences(fileText(result))[0]!.href, 'https://example.com')
  }
  const source = 'Before &amp; after'
  assert.equal(markdownFormatTransaction(state(source, 'amp'), 'bold'), undefined)
})
test('inline code chooses matching delimiters and padding around authored backticks', () => {
  assert.equal(fileText(format('A one ` two B', 'one ` two', 'code')), 'A ``one ` two`` B')
  const original = 'A `literal` B', result = format(original, '`literal` B', 'code')
  assert.equal(fileText(result), 'A `` `literal` B ``')
  assert.equal(marks(result).filter(mark => mark.kind === 'InlineCode').length, 1)
  assert.equal(fileText(format('A `` `literal` `` B', '`literal`', 'code')), 'A `literal` B')
})
test('code formatting splits separate prose blocks and exact undo retains BOM and mixed endings', () => {
  const source = '\ufeff# Title\r\n\r\nFirst\r\n\r\n- Second\n- Third\r\n'
  let current = format(source, 'First\n\n- Second\n- Third', 'code', true)
  assert.equal(fileText(current), '\ufeff# Title\r\n\r\n`First`\r\n\r\n- `Second`\n- `Third`\r\n')
  assert.ok(current.selection.main.anchor > current.selection.main.head)
  assert.ok(undo({ state: current, dispatch: transaction => { current = transaction.state } })); assert.equal(fileText(current), source)
  assert.ok(redo({ state: current, dispatch: transaction => { current = transaction.state } })); assert.match(fileText(current), /`Second`\n- `Third`\r\n/)
})
test('heading operations respect original blocks, frontmatter, quote/list prefixes and Setext', () => {
  const source = '\ufeff---\nname: title\n---\n\n> Quote\n\n- List\n\nHeading\n=======\n\n## Existing ##\n\n```\nliteral\n```\n'
  const result = format(source, source, 'heading')
  assert.equal(fileText(result), '\ufeff---\nname: title\n---\n\n> # Quote\n\n- # List\n\n# Heading\n\n# Existing ##\n\n```\nliteral\n```\n')
  assert.equal(markdownFormatTransaction(state(source, 'literal'), 'heading'), undefined)
})

test('multiline headings preserve soft breaks and nested emphasis through original Markdown structure', () => {
  for (const [source, expected] of [
    ['> **one\n> two**', '> **one\n> two**\n> ==='],
    ['- [ ] one\n  two', '- one\n  two\n  ==='],
    ['\ufeff# Title', '\ufeffTitle'],
    ['\ufeff## Title ##', '\ufeff# Title ##'],
  ]) {
    const result = format(source!, source!, 'heading')
    assert.equal(fileText(result), expected)
    if (source!.startsWith('>')) {
      assert.equal(marks(result)[0]!.kind, 'StrongEmphasis')
      const tree = ensureSyntaxTree(result, result.doc.length, 1000)!
      assert.match(tree.toString(), /SetextHeading1/)
      assert.equal(fileText(format(expected!, expected!, 'heading')), source)
    }
  }
})
test('read-only prose refuses every formatting mutation', () => {
  let current = state('A sentence', 'sentence')
  current = EditorState.create({ doc: current.doc, selection: current.selection, extensions: [languageSupport('note.md', 'auto'), EditorState.readOnly.of(true)] })
  for (const kind of ['bold', 'italic', 'strike', 'code', 'heading'] as const) assert.equal(markdownFormatTransaction(current, kind), undefined)
})

test('unsupported delimiter boundaries are refused rather than changing Markdown semantics', () => {
  assert.equal(markdownFormatTransaction(state('before!after', '!'), 'bold'), undefined)
  assert.equal(markdownFormatTransaction(state('before*after', '*'), 'italic'), undefined)
  assert.equal(fileText(format('before中文after', '中文', 'bold')), 'before**中文**after')
})

test('caret actions retain surrounding styles and source bytes', () => {
  let current = state('A ***word*** B', 'word')
  current = current.update({ selection: { anchor: 7 } }).state
  current = current.update(markdownFormatTransaction(current, 'bold')!).state
  assert.equal(fileText(current), 'A *word* B')
  assert.equal(current.selection.main.empty, true)
  current = state('A word B', 'word').update({ selection: { anchor: 2 } }).state
  current = current.update(markdownFormatTransaction(current, 'italic')!).state
  assert.equal(fileText(current), 'A **word B'); assert.equal(current.selection.main.head, 3)
})

test('empty writing surfaces accept format shortcuts while literal containers and destinations stay protected', () => {
  for (const kind of ['bold', 'italic', 'strike', 'code', 'heading'] as const) {
    const current = state('', '')
    assert.ok(markdownFormatTransaction(current, kind))
  }
  const source = '[label](https://example.com)\n\n```js\n\n```\n'
  for (const selection of ['https', 'example.com']) assert.equal(markdownFormatTransaction(state(source, selection), 'code'), undefined)
  let current = state(source, 'https'); current = current.update({ selection: { anchor: current.selection.main.from } }).state
  assert.equal(markdownFormatTransaction(current, 'bold'), undefined)
  current = state(source, '\n\n```'); current = current.update({ selection: { anchor: source.indexOf('```js') + 6 } }).state
  assert.equal(markdownFormatTransaction(current, 'bold'), undefined)
})

test('formatting keeps semantic prose and unrelated nested formats across word selections', () => {
  for (const source of ['alpha beta gamma', '*alpha beta* gamma', '**alpha *beta gamma* omega**', '~~alpha **beta** gamma~~', '__alpha _beta gamma_ omega__', 'alpha [beta gamma](url) omega']) {
    for (const selected of ['alpha', 'beta', 'gamma']) for (const kind of ['bold', 'italic', 'strike'] as const) {
      const result = format(source, selected, kind)
      assert.ok(marks(result).length || source.includes(selected))
      let restored = result
      assert.ok(undo({ state: restored, dispatch: transaction => { restored = transaction.state } })); assert.equal(fileText(restored), source)
    }
  }
})
