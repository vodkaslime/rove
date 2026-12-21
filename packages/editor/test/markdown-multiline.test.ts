import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { markdown } from '@codemirror/lang-markdown'
import { ensureSyntaxTree } from '@codemirror/language'
import { MarkdownMediaIndex } from '../src/client/markdown-media-index.js'
import { markdownMultilinePresentation, multilineEmbeds } from '../src/client/markdown-multiline.js'
import { markdownResources } from '../src/shared/markdown-resources.js'

function parsed(source: string) {
  const state = EditorState.create({ doc: source, extensions: [markdown()] })
  assert.ok(ensureSyntaxTree(state, state.doc.length, 2000))
  return state.update({}).state
}

test('multiline labels, URLs and titles retain actual source spans and CommonMark container semantics', () => {
  for (const body of [
    'Before ![First\nsecond](\n<../media/photo one.png>\n"Title &amp; caption"\n) after.',
    '> ![First\n> second](\n> ../media/photo.png\n> "Caption"\n> )',
    '- ![First\n  second](\n  ../media/photo.png\n  )',
    '> - ![First\n>   second](\n>   ../media/photo.png\n>   )',
    '1. > ![First\n   > second](\n   > ../media/photo.png\n   > )',
    '- Introduction\n\n  ![First\n  second](../media/photo.png)',
  ]) {
    const source = '# Writing\n\n' + body, expected = markdownResources('docs/writing.md', source)[0]!
    const entries = multilineEmbeds(parsed(source), new MarkdownMediaIndex('docs/writing.md'))
    assert.equal(entries.length, 1, body)
    assert.deepEqual(entries[0]?.resource, expected)
    assert.equal(source.slice(entries[0]!.from, entries[0]!.to), expected.text)
  }
})

test('multiline resources and document references use the original source rather than a normalized replacement', () => {
  const source = '# Sources\n\n![Voice\nrecording](voice.wav)\n\n![Clip](\nclip.webm\n)\n\n![Report\npage](report.pdf#page=2)\n\n> ![Guide\n> section](guide.md#Section)\n'
  const entries = multilineEmbeds(parsed(source), new MarkdownMediaIndex('docs/writing.md'))
  assert.deepEqual(entries.slice(0, 3).map(entry => entry.resource?.mediaType), ['audio/wav', 'video/webm', 'application/pdf'])
  assert.equal(entries[2]?.resource?.fragment, 'page=2')
  assert.equal(entries[3]?.reference?.href, 'guide.md#Section')
  assert.equal(entries[3]?.reference?.sourceText, '![Guide\n> section](guide.md#Section)')
})

test('the first global reference definition wins over a duplicate in the enclosing container and updates without editing the image', () => {
  const source = '[r]: first.png "First"\n\n> ![Wrapped\n> caption][r]\n>\n> [r]: second.png "Second"\n'
  const index = new MarkdownMediaIndex('docs/writing.md')
  let state = parsed(source), entries = multilineEmbeds(state, index)
  assert.equal(entries[0]?.resource?.path, 'docs/first.png')
  assert.equal(entries[0]?.resource?.alt, 'Wrapped\ncaption')
  state = parsed(source.replace('first.png', 'third.png'))
  entries = multilineEmbeds(state, index); assert.equal(entries[0]?.resource?.path, 'docs/third.png')
  state = parsed(source.slice(source.indexOf('> ')))
  entries = multilineEmbeds(state, index); assert.equal(entries[0]?.resource?.path, 'docs/second.png')
})

test('repeated containers retain their own positions after surrounding and local edits, including changed definitions', () => {
  const image = '> ![Repeated\n> image][media]\n\n', reference = '> ![Repeated\n> reference](guide.md)\n\n'
  const index = new MarkdownMediaIndex('docs/writing.md')
  let source = '[media]: photo.png\n\n' + (image + reference).repeat(100)
  for (let step = 0; step < 4; step++) {
    const entries = multilineEmbeds(parsed(source), index)
    const resources = entries.flatMap(entry => entry.resource ? [entry.resource] : [])
    assert.equal(entries.length, 200)
    assert.deepEqual(resources, markdownResources('docs/writing.md', source))
    for (const entry of entries) assert.equal(source.slice(entry.from, entry.to), entry.resource?.text ?? entry.reference?.sourceText)
    source = step === 0 ? '# Added before all blocks\n\n' + source : step === 1 ? source.replace('photo.png', 'changed.png') : source.replace(image, image.replace('Repeated', 'Edited'))
  }
})

test('metadata, code, HTML and malformed syntax stay literal while remote multiline images have no local path', () => {
  const source = '---\nimage: "![header\nlabel](hidden.png)"\n---\n\n```md\n![fenced\nlabel](hidden.png)\n```\n\n`![code\nlabel](hidden.png)`\n\n<div>\n![html\nlabel](hidden.png)\n</div>\n\n![remote\nlabel](https://example.test/image.png)\n\n![broken\nlabel](missing\n\n![Visible\nlabel](local.png)\n'
  const entries = multilineEmbeds(parsed(source), new MarkdownMediaIndex('docs/writing.md'))
  assert.deepEqual(entries.map(entry => entry.resource?.path), [undefined, 'docs/local.png'])
  assert.equal(entries[0]!.resource?.remote, true)
  assert.equal(entries[0]!.resource?.href, 'https://example.test/image.png')
  assert.deepEqual(markdownResources('docs/writing.md', source).map(item => item.path), ['docs/local.png'])
})

test('metadata larger than the property editor limit remains source without hiding ordinary body embeds', () => {
  const source = '\ufeff---\nimage: "![Hidden\ncaption](hidden.png)"\nlong: "' + 'x'.repeat(70000) + '"\n---\n\n![Visible\ncaption](body.png)\n'
  const entries = multilineEmbeds(parsed(source), new MarkdownMediaIndex('docs/writing.md'))
  assert.deepEqual(entries.map(entry => entry.resource?.path), ['docs/body.png'])
  assert.deepEqual(entries.map(entry => entry.resource), markdownResources('docs/writing.md', source))
})

test('direct decorations preserve source, leave selected multiline source visible and acquire no resources before mounting', () => {
  let reads = 0
  const presentation = markdownMultilinePresentation({ path: 'docs/writing.md', resource() { reads++; throw new Error('Unexpected eager read') }, text: key => key, covered: () => false })
  const source = '# Before\n\nBefore ![Wrapped\ncaption](photo.png) after.\n\nEnd.\n'
  let state = EditorState.create({ doc: source, extensions: [markdown(), presentation.extensions, EditorState.allowMultipleSelections.of(true)] })
  const spans = (current: EditorState) => {
    const ranges: { from: number; to: number }[] = []
    for (const decoration of current.facet(EditorView.decorations)) if (typeof decoration !== 'function') decoration.between(0, current.doc.length, (from, to) => { if (from !== to) ranges.push({ from, to }) })
    return ranges
  }
  const from = source.indexOf('!['), to = source.indexOf(') after') + 1
  assert.deepEqual(spans(state), [{ from, to }]); assert.equal(reads, 0)
  state = state.update({ selection: EditorSelection.create([EditorSelection.cursor(0), EditorSelection.cursor(from + 4)]) }).state
  assert.deepEqual(spans(state), []); assert.equal(state.doc.toString(), source)
  state = state.update({ selection: { anchor: source.length } }).state
  assert.deepEqual(spans(state), [{ from, to }])
  state = state.update({ changes: { from: 0, insert: 'Prefix\n\n' }, selection: { anchor: source.length + 8 } }).state
  assert.deepEqual(spans(state), [{ from: from + 8, to: to + 8 }]); assert.equal(reads, 0)
})
