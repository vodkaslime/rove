import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareTechnicalExport, prepareTechnicalMarkdown, technicalMarkdown } from '../src/shared/document-technical.js'
import { documentText, type DocumentBlock } from '../src/shared/document.js'
import { fromEditorBlocks, toEditorBlocks } from '../src/client/document-block-conversion.js'

test('technical Markdown recognizes parsed math and diagrams without changing code literals', () => {
  const prepared = prepareTechnicalMarkdown('Before $x^2$ after.\n\n$$\n\\frac{a}{b}\n$$\n\n```mermaid\nflowchart LR\n A --> B\n```\n\n`$literal$`\n\n```text\n$also literal$\n```\n')
  assert.match(prepared.source, /`\$literal\$`/)
  assert.match(prepared.source, /\$also literal\$/)
  const tokens = prepared.source.match(/ROVETECH\w+END/g)!
  assert.equal(tokens.length, 3)
  const restored = prepared.restore([
    { id: 'p', type: 'paragraph', content: [{ type: 'text', text: 'Before ' + tokens[0] + ' after.', styles: { bold: true } }] },
    ...tokens.slice(1).map((token, index) => ({ id: 'b' + index, type: 'paragraph', content: [{ type: 'text', text: token, styles: {} }] })),
  ])
  assert.deepEqual(restored[0]!.content, [{ type: 'text', text: 'Before ', styles: { bold: true } }, { type: 'roveInlineMath', props: { source: 'x^2' } }, { type: 'text', text: ' after.', styles: { bold: true } }])
  assert.equal(restored[1]!.type, 'math'); assert.equal(restored[1]!.props!.source, '\\frac{a}{b}')
  assert.equal(restored[2]!.type, 'mermaid'); assert.equal(restored[2]!.props!.source, 'flowchart LR\n A --> B')
})

test('technical interchange retains nested source, inline formulas and unknown document data', () => {
  const blocks: DocumentBlock[] = [{ id: 'root', type: 'paragraph', props: {}, content: [{ type: 'text', text: 'Energy ', styles: {} }, { type: 'roveInlineMath', props: { source: 'E=mc^2' } }], children: [
    { id: 'formula', type: 'math', props: { source: '\\sum_{i=1}^{n} i', future: { keep: [1, 2] } } },
    { id: 'diagram', type: 'mermaid', props: { source: 'sequenceDiagram\nA->>B: hello' } },
  ] }]
  const copy = structuredClone(blocks), prepared = prepareTechnicalExport(blocks)
  assert.deepEqual([...prepared.entries.values()], [{ kind: 'math', source: 'E=mc^2', inline: true }, { kind: 'math', source: '\\sum_{i=1}^{n} i' }, { kind: 'mermaid', source: 'sequenceDiagram\nA->>B: hello' }])
  assert.deepEqual(blocks, copy)
  assert.match(documentText(blocks), /Energy E=mc\^2/)
  const editorBlocks = toEditorBlocks(blocks)
  assert.equal(editorBlocks[0]!.children![0]!.type, 'math')
  assert.deepEqual(fromEditorBlocks(editorBlocks, copy), copy)
})

test('technical Markdown fences cannot terminate inside retained source', () => {
  const source = 'flowchart LR\nA["``` literal"] --> B'
  const markdown = technicalMarkdown({ kind: 'mermaid', source })
  assert.ok(markdown.startsWith('````mermaid\n'))
  const prepared = prepareTechnicalMarkdown(markdown), token = prepared.source.trim()
  assert.equal(prepared.restore([{ id: 'diagram', type: 'paragraph', content: [{ type: 'text', text: token, styles: {} }] }])[0]!.props!.source, source)
})
