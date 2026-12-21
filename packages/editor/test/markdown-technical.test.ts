import test from 'node:test'
import assert from 'node:assert/strict'
import { markdownTechnical } from '../src/shared/markdown-technical.js'

test('Markdown technical content retains exact BOM, mixed endings and source ranges', () => {
  const source = '\ufeff---\r\nformula: "$not math$"\n---\r\n# Note\n\nEnergy $E=mc^2$.\r\n\n$$\n\\frac{a}{b}\r\n\n+ c\n$$\r\n\n```mermaid\r\nflowchart LR\n A --> B\r\n```\n'
  const found = markdownTechnical(source)
  assert.deepEqual(found.map(({ kind, source, inline }) => ({ kind, source, inline })), [
    { kind: 'math', source: 'E=mc^2', inline: true },
    { kind: 'math', source: '\\frac{a}{b}\r\n\n+ c', inline: false },
    { kind: 'mermaid', source: 'flowchart LR\n A --> B', inline: false },
  ])
  for (const entry of found) assert.equal(source.slice(entry.from, entry.to), entry.raw)
  assert.equal(found[0]!.from, source.indexOf('$E='))
})

test('code, escaped delimiters, HTML, frontmatter and link destinations remain literal', () => {
  const source = '---\nkeep: "$x$"\n---\n\n`$literal$` and \\$escaped\\$ and [link](https://example.com/$url$).\n\n```text\n$$\nnot math\n$$\n```\n\n    $indented$\n\n<script>$html$</script>\n\nAfter $x^2$.\n'
  assert.deepEqual(markdownTechnical(source).map(entry => entry.source), ['x^2'])
})

test('nested formulas and diagrams use parsed content while retaining container syntax', () => {
  const source = '> $$\n> a+b\n> $$\n\n- Formula $x_i$\n\n  ~~~mermaid\n  sequenceDiagram\n    A->>B: hello\n  ~~~\n'
  const found = markdownTechnical(source)
  assert.deepEqual(found.map(entry => entry.source), ['a+b', 'x_i', 'sequenceDiagram\n  A->>B: hello'])
  assert.match(found[0]!.raw, /> a\+b/)
  assert.match(found[2]!.raw, /  ~~~$/)
  for (const entry of found) assert.equal(source.slice(entry.from, entry.to), entry.raw)
})

test('incomplete and invalid formulas retain authored text for correction', () => {
  const source = '# Note\n\nUnclosed $x.\n\nEscaped \\$y.\n\n$$\n\\unknownMacro{\n$$\n\n```mermaid\nnot-a-diagram\n```'
  const found = markdownTechnical(source)
  assert.deepEqual(found.map(entry => entry.source), ['\\unknownMacro{', 'not-a-diagram'])
  assert.equal(found[0]!.raw, '$$\n\\unknownMacro{\n$$')
})

test('fenced math and longer delimiters preserve literal inner delimiter content', () => {
  const source = '```math\n\\sum_{i=1}^{n} i\n```\n\n````mermaid\nflowchart LR\nA["``` literal"] --> B\n````\n\nInline $$a $ b$$.\n'
  assert.deepEqual(markdownTechnical(source).map(entry => entry.source), ['\\sum_{i=1}^{n} i', 'flowchart LR\nA["``` literal"] --> B', 'a $ b'])
  assert.equal(markdownTechnical('``` mermaid\nflowchart LR\nA --> B\n```')[0]!.kind, 'mermaid')
  assert.equal(markdownTechnical('~~~\tmath\nx^2\n~~~')[0]!.source, 'x^2')
})

test('preview limits do not truncate stored technical content', () => {
  const source = '$$\n' + 'x'.repeat(33000) + '\n$$\n'
  const entry = markdownTechnical(source)[0]!
  assert.equal(entry.source.length, 33000); assert.equal(entry.raw + '\n', source)
  assert.deepEqual(markdownTechnical('# Ordinary writing\nNo technical syntax.'), [])
})
