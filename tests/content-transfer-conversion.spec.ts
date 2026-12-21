import { test, expect } from '@playwright/test'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'
import type * as conversion from '../packages/editor/test/fixtures/content-transfer-conversion.js'
import type { DocumentBlock } from '../packages/editor/src/shared/document.js'
import type { Request } from '../packages/editor/src/client/controller.js'

declare global { interface Window { roveTransferConversion: typeof conversion } }
test.use({ channel: 'chrome' })
const bundle = () => build({ entryPoints: [resolve('packages/editor/test/fixtures/content-transfer-conversion.ts')], bundle: true, write: false,
  format: 'iife', globalName: 'roveTransferConversion', define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'converter-resources', setup(builder) {
    builder.onResolve({ filter: /^rove:/ }, args => ({ path: args.path, namespace: 'converter-resource' }))
    builder.onLoad({ filter: /.*/, namespace: 'converter-resource' }, () => ({ contents: 'export default ""', loader: 'js' }))
    builder.onLoad({ filter: /\.css$/ }, () => ({ contents: 'export default {}', loader: 'js' }))
  } }] })

test('native internal clipboard preserves inline table images, metadata and neighboring text', async ({ page }) => {
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/'); await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(() => window.roveTransferConversion.nativeClipboardRoundTrip([
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[
      { type: 'text', text: 'Before ', styles: { bold: true } },
      { type: 'roveInlineImage', props: { url: 'rove-file:assets%2Fimage.png', alt: 'Retained description', caption: 'Retained caption', width: 160, height: 80, href: 'https://example.com/picture' } },
      { type: 'text', text: ' after', styles: { italic: true } },
    ], [{ type: 'text', text: 'Neighbor', styles: {} }]] }] } },
  ]))
  await writeFile(test.info().outputPath('native-clipboard.json'), JSON.stringify(result, null, 2))
  const all = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.flatMap(block => [block, ...all(block.children ?? [])])
  expect(all(result.after as DocumentBlock[]).find(block => block.type === 'table')?.content).toEqual(result.before[0]!.content)
})

test('Markdown conversion uses authored widths instead of image URL length', async ({ page }) => {
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/'); await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const results = await page.evaluate(async () => {
    const api = window.roveTransferConversion, results = []
    for (const columns of ['', '<colgroup><col style="width: 200px"><col style="width: 200px"></colgroup>', '<colgroup><col style="width: 160px"><col style="width: 640px"></colgroup>']) {
      const html = '<table>' + columns + '<tr><th>Name</th><th>Picture</th></tr><tr><td>Retained cell</td><td><img src="picture.png" alt="Image"></td></tr></table>'
      const imported = await api.previewDocumentImport([new File([html], 'table.html'), new File(['pixels'], 'picture.png', { type: 'image/png' })])
      const markdown = await api.renderDocumentFile(imported.document, 'markdown', new Map([['picture.png', 'assets/' + 'a'.repeat(64) + '/picture.png']]), false)
      const weights = api.tableColumnWeights(api.markdownSourceTables(markdown)[0]!)
      results.push({ markdown, weights, fraction: weights[0]! / weights.reduce((a, b) => a + b, 0) })
    }
    return results
  })
  await writeFile(test.info().outputPath('table-width-conversion.json'), JSON.stringify(results, null, 2))
  expect(results.map(result => result.fraction)).toEqual([0.5, 0.5, 0.2])
  expect(results.every(result => result.markdown.includes('picture.png'))).toBe(true)
})

test('Markdown ordered starts survive nested child lists and independent context previews', async ({ page }) => {
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/'); await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(() => window.roveTransferConversion.parseMarkdownReference('9. Parent\n   - Nested first\n   - Nested last\n10. Second parent\n    - Another child\n11. Sibling\n\n> 20. Quoted parent\n>     4. Nested numbered\n>     5. Next numbered\n\n0. Zero parent\n   - Child\n1. Next\n'))
  await test.info().attach('parsed-list-numbering', { body: JSON.stringify(result, null, 2), contentType: 'application/json' })
  await writeFile(test.info().outputPath('list-numbering.json'), JSON.stringify(result, null, 2))
  expect(result[0]!.type).toBe('numberedListItem'); expect(result[0]!.props?.start).toBe(9)
  expect(result[0]!.children!.map(block => block.type)).toEqual(['bulletListItem', 'bulletListItem'])
  expect(result[1]!.type).toBe('numberedListItem'); expect(result[1]!.props?.start).toBeUndefined()
  expect(result[1]!.children!.map(block => block.type)).toEqual(['bulletListItem'])
  expect(result[2]!.props?.start).toBeUndefined()
  const quote = result.find(block => block.type === 'quote')!
  expect(quote.children![0]!.props?.start).toBe(20)
  expect(quote.children![0]!.children![0]!.props?.start).toBe(4)
  expect(quote.children![0]!.children![1]!.props?.start).toBeUndefined()
  expect(result[4]!.props?.start).toBe(0); expect(result[5]!.props?.start).toBeUndefined()
  const displayed = await page.evaluate(() => [
    window.roveTransferConversion.previewListNumbers('9. Parent\n   - Child\n10. Next'),
    window.roveTransferConversion.previewListNumbers('0. Parent\n   - Child\n1. Next'),
  ])
  await writeFile(test.info().outputPath('displayed-list-numbering.json'), JSON.stringify(displayed, null, 2))
  expect(displayed).toEqual([['9', '10'], ['0', '1']])
})

test('the maintained Markdown exporter retains nested blocks, table/code/media and independent navigation targets', async ({ page }) => {
  test.setTimeout(60000)
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/')
  await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(async () => {
    const { renderDocumentFile, markdownAnchors, markdownPassage, importMarkdown, importedTransferTargets } = window.roveTransferConversion
    const words = (text: string) => [{ type: 'text', text, styles: {} }]
    const blocks: DocumentBlock[] = [
      { id: 'heading', type: 'heading', props: { level: 1 }, content: words('Heading') },
      { id: 'first', type: 'bulletListItem', content: words('First'), children: [{ id: 'child', type: 'bulletListItem', content: words('Nested') }] },
      { id: 'second', type: 'bulletListItem', content: words('Second') },
      { id: 'code', type: 'codeBlock', props: { language: 'js' }, content: words('const retained = "exact";') },
      { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [words('Name'), words('Value')] }, { cells: [words('Alpha'), words('42')] }] } },
      { id: 'image', type: 'image', props: { url: 'rove-file:assets%2Fimage.png', alt: 'Image', name: 'image.png' } },
      { id: 'callout', type: 'callout', props: { tone: 'warning' }, content: words('Retained callout') },
      { id: 'pdf', type: 'file', props: { url: 'https://example.com/paper.pdf', name: 'paper.pdf', caption: 'Original paper' } },
    ]
    const note = { format: 'rove-document' as const, schemaVersion: 1 as const, id: crypto.randomUUID(), title: 'Source', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tags: [], properties: {}, blocks }
    const ids = ['heading', 'first', 'child', 'second', 'code', 'table', 'image', 'callout', 'pdf']
    const text = await renderDocumentFile(note, 'markdown', new Map([['rove-file:assets%2Fimage.png', '../assets/image.png']]), false, new Map(ids.map(id => [id, '^rove-' + id])))
    const imported = importedTransferTargets(importMarkdown(text, 'target.md', new Set()), text, { from: 0, to: text.length })
    return { text, imported, reading: window.roveTransferConversion.parseMarkdownReference(text), anchors: markdownAnchors(text), passages: Object.fromEntries(ids.map(id => [id, markdownPassage(text, '^rove-' + id).text])) }
  })
  expect(result.text).toContain('const retained = "exact";')
  expect(result.text).toContain('../assets/image.png')
  expect(result.text).toMatch(/\* First.*\n\s+\* Nested/)
  expect(result.passages.first).toContain('First'); expect(result.passages.child).toContain('Nested'); expect(result.passages.child).not.toContain('First')
  expect(result.passages.code).toContain('const retained = "exact";'); expect(result.passages.table).toContain('Alpha'); expect(result.passages.image).toContain('../assets/image.png')
  expect(result.passages.callout).toContain('Retained callout')
  expect(result.passages.pdf).toContain('paper.pdf')
  expect(result.anchors.filter(row => row.anchor.startsWith('^'))).toHaveLength(9)
  expect(result.imported.anchors.filter(row => row.source.startsWith('^'))).toHaveLength(9)
  expect(result.imported.anchors.find(row => row.source === 'heading')!.target).toBe(result.imported.anchors.find(row => row.source === '^rove-heading')!.target)
  expect(JSON.stringify(result.imported.blocks)).not.toContain('^rove-')
  expect(JSON.stringify(result.reading)).not.toContain('^rove-')
})

test('column groups, technical blocks, media, empty blocks and custom fallbacks keep their distinct passages through maintained conversion', async ({ page }) => {
  test.setTimeout(60000)
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/')
  await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(async () => {
    const { renderDocumentFile, markdownAnchors, markdownPassage, importMarkdown, importedTransferTargets } = window.roveTransferConversion
    const words = (text: string) => [{ type: 'text', text, styles: {} }]
    const blocks: DocumentBlock[] = [
      { id: 'layout', type: 'roveColumns', children: [
        { id: 'left', type: 'roveColumn', children: [
          { id: 'math', type: 'math', props: { source: 'x^2 + y^2 = z^2' } },
          { id: 'diagram', type: 'mermaid', props: { source: 'graph TD\n  A --> B' } },
        ] },
        { id: 'right', type: 'roveColumn', children: [
          { id: 'audio', type: 'audio', props: { url: 'https://example.com/audio.mp3', name: 'Audio', caption: 'Recorded locally' } },
          { id: 'custom', type: 'example.chart', content: words('Chart values 3, 5, 8'), props: { values: [3, 5, 8] } },
        ] },
      ] },
      { id: 'empty', type: 'paragraph', content: [] },
      { id: 'after', type: 'paragraph', content: words('After the columns') },
    ]
    const note = { format: 'rove-document' as const, schemaVersion: 1 as const, id: crypto.randomUUID(), title: 'Source', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tags: [], properties: {}, blocks }
    const ids = ['layout', 'left', 'math', 'diagram', 'right', 'audio', 'custom', 'empty', 'after']
    const text = await renderDocumentFile(note, 'markdown', new Map(), false, new Map(ids.map(id => [id, '^rove-' + id])))
    const html = await renderDocumentFile(note, 'html', new Map(), false)
    const parsed = importMarkdown(text, 'target.md', new Set())
    let failure = '', imported = { blocks: parsed, anchors: [] as { source: string; target: string }[] }
    try { imported = importedTransferTargets(parsed, text, { from: 0, to: text.length }) } catch (error) { failure = String(error) }
    return { text, html, failure, parsed, imported, anchors: markdownAnchors(text), passages: Object.fromEntries(ids.map(id => [id, markdownPassage(text, '^rove-' + id).text])) }
  })
  await test.info().attach('converted-column-document', { body: JSON.stringify(result, null, 2), contentType: 'application/json' })
  await writeFile(test.info().outputPath('conversion.json'), JSON.stringify(result, null, 2))
  expect(result.failure).toBe('')
  expect(result.html).toContain('data-rove-columns')
  expect(result.html).toContain('data-rove-column=')
  expect(result.passages.layout).toContain('Chart values')
  expect(result.passages.left).toContain('x^2 + y^2')
  expect(result.passages.left).not.toContain('Chart values')
  expect(result.passages.right).toContain('Chart values')
  expect(result.passages.math).toContain('x^2 + y^2')
  expect(result.passages.diagram).toContain('A --> B')
  expect(result.passages.empty).not.toContain('Chart values')
  expect(result.anchors.filter(row => row.anchor.startsWith('^'))).toHaveLength(9)
  expect(result.imported.anchors).toHaveLength(9)
  expect(new Set(result.imported.anchors.map(row => row.target)).size).toBe(9)
  expect(JSON.stringify(result.imported.blocks)).not.toContain('^rove-')
  const all = (rows: typeof result.imported.blocks): typeof rows => rows.flatMap(row => [row, ...all(row.children ?? [])])
  expect(all(result.imported.blocks).find(row => row.type === 'math')?.props?.source).toBe('x^2 + y^2 = z^2')
  expect(all(result.imported.blocks).find(row => row.type === 'mermaid')?.props?.source).toBe('graph TD\n  A --> B')
})

test('Markdown conversion keeps authored aliases, reference definitions and escaped text while remote media stays inert and the original import owner drains', async ({ page }) => {
  test.setTimeout(60000)
  const requests: string[] = []
  page.on('request', request => { if (request.url().includes('example.invalid')) requests.push(request.url()) })
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/')
  await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(async () => {
    const { markdownTransferConversion, DocumentSession } = window.roveTransferConversion
    const text = '## Heading ^heading-id\n\n- Parent ^parent\n  - Child ^child\n\n| Name | Value |\n| --- | --- |\n| ![Cell remote](https://example.invalid/cell.png) | 42 |\n\n^table\n\n![Remote](https://example.invalid/image.png)\n\n^picture\n\nLiteral \\^keep\n\n[Docs][docs]\n\n[docs]: https://example.com/docs\n'
    const notes = new DocumentSession({ name: 'conversion', workspaceId: 'transfer', root: '/tmp/transfer', maxBytes: 1048576,
      settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }, (async method => { throw new Error(method) }) as Request)
    const controller = new AbortController()
    try {
      const conversion = await markdownTransferConversion({ path: 'source.md', version: 'one', text }, { from: 0, to: text.length }, notes, controller.signal)
      await conversion.validate()
      const value = structuredClone(conversion.value)
      // Disposal must cancel the held original upload, even before the caller
      // explicitly releases its reviewed conversion.
      await notes.dispose(); await conversion.release()
      return value
    } finally { controller.abort(); await notes.dispose() }
  })
  expect(result.format).toBe('document')
  await writeFile(test.info().outputPath('markdown-conversion.json'), JSON.stringify(result, null, 2))
  expect(result.anchors).toHaveLength(6)
  expect(result.anchors.find(row => row.source === 'heading')!.target).toBe(result.anchors.find(row => row.source === '^heading-id')!.target)
  expect(JSON.stringify(result)).toContain('https://example.com/docs')
  expect(JSON.stringify(result)).toContain('Literal ^keep')
  if (result.format === 'document') {
    expect(result.blocks.some(block => block.type === 'table')).toBe(true)
    expect(result.blocks.some(block => block.type === 'image')).toBe(false)
    expect(JSON.stringify(result.blocks)).not.toContain('roveInlineImage')
    expect(JSON.stringify(result.blocks)).toContain('Cell remote')
  }
  expect(result.warnings).toContain('Remote media is kept as links and is not downloaded during conversion.')
  expect(requests).toEqual([])
})

test('CRLF Markdown retains editable nested lists and technical content through the same reader', async ({ page }) => {
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/')
  await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(() => {
    const source = '# Heading\n\nParagraph **bold**\n\n- Parent\n  - Child\n\n```js\nconst exact = 1\n```\n'
    const parse = window.roveTransferConversion.parseMarkdownReference
    return { lf: parse(source), crlf: parse(source.replaceAll('\n', '\r\n')) }
  })
  await writeFile(test.info().outputPath('line-endings.json'), JSON.stringify(result, null, 2))
  for (const blocks of [result.lf, result.crlf]) {
    expect(blocks[2]?.type).toBe('bulletListItem')
    expect(blocks[2]?.children?.[0]?.type).toBe('bulletListItem')
    expect(blocks[3]?.type).toBe('codeBlock')
  }
})

test('individual nested Markdown items convert with their actual children, technical content and heading identities', async ({ page }) => {
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/'); await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(async () => {
    const { markdownTransferSelection, captureTransferredMarkdown, markdownTransferConversion, DocumentSession } = window.roveTransferConversion
    const sources = [
      '- Parent\r\n  - Selected **bold** ^selected\r\n\r\n    ```js\r\n    const exact = 1\r\n    ```\r\n\r\n    ^code\r\n\r\n    | Name | Value |\r\n    | --- | --- |\r\n    | Alpha | 42 |\r\n\r\n    ^table\r\n\r\n    - Child ^child\r\n  - Retained\r\n',
      '> - Parent\n>   - Selected ^selected\n>     - Child ^child\n>   - Retained\n',
      '- Parent\n  - # Selected heading ^heading\n\n    Body ^body\n  - Retained\n',
    ]
    const notes = new DocumentSession({ name: 'list-sources', workspaceId: 'transfer', root: '/tmp/transfer', maxBytes: 1048576,
      settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }, (async method => { throw new Error(method) }) as Request)
    const controller = new AbortController(), result = []
    try {
      for (const text of sources) {
        const range = markdownTransferSelection(text, { from: text.indexOf('Selected'), to: text.indexOf('Selected') + 8 })
        const fragment = captureTransferredMarkdown(text, range)
        try {
          const conversion = await markdownTransferConversion({ path: 'source.md', version: 'one', text }, range, notes, controller.signal)
          try { await conversion.validate(); result.push({ fragment, value: structuredClone(conversion.value) }) } finally { await conversion.release() }
        } catch (error) { result.push({ fragment, error: String(error), parsed: window.roveTransferConversion.parseMarkdownReference(fragment, { preserveMarkers: true }), html: window.roveTransferConversion.markdownToHTML(fragment) }) }
      }
      return result
    } finally { controller.abort(); await notes.dispose() }
  })
  await writeFile(test.info().outputPath('nested-source-conversion.json'), JSON.stringify(result, null, 2))
  expect(result.map(row => row.error)).toEqual([undefined, undefined, undefined])
  const blocks = result.map(row => row.value!.format === 'document' ? row.value!.blocks : [])
  const all = (rows: DocumentBlock[]): DocumentBlock[] => rows.flatMap(row => [row, ...all(row.children ?? [])])
  expect(blocks[0]![0]!.type).toBe('bulletListItem')
  expect(all(blocks[0]!).map(block => block.type)).toEqual(expect.arrayContaining(['codeBlock', 'table']))
  expect(JSON.stringify(blocks)).not.toContain('Retained')
  expect(result[0]!.value!.anchors.map(row => row.source)).toEqual(['^selected', '^code', '^table', '^child'])
  expect(result[1]!.value!.anchors.map(row => row.source)).toEqual(['^selected', '^child'])
  expect(result[2]!.value!.anchors.map(row => row.source)).toEqual(['selected-heading', '^heading', '^body'])
  expect(all(blocks[2]!).some(block => block.type === 'heading')).toBe(true)
})

test('Markdown list item bodies retain leading block types and distinguish continuations from separate paragraphs', async ({ page }) => {
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/'); await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(() => [
    '- # Heading\n\n  Body\n',
    '- > Quoted\n',
    '- ```js\n  const literal = "- text"\n  ```\n',
    '- - Nested\n  - Sibling\n',
    '- First line\n  continuation\n',
    '- First paragraph\n\n  Second paragraph\n',
    '- [x] Checked\n\n  Continuation\n  - Child\n',
    '- Parent\n\n  Before\n  - Child\n\n  After\n- Sibling\n',
    '- ```js\n  const retained = 1\n  ```\n  - Child\n',
  ].map(text => ({ text, html: window.roveTransferConversion.markdownToHTML(text), blocks: window.roveTransferConversion.parseMarkdownReference(text) })))
  await writeFile(test.info().outputPath('list-first-blocks.json'), JSON.stringify(result, null, 2))
  const all = (rows: DocumentBlock[]): DocumentBlock[] => rows.flatMap(row => [row, ...all(row.children ?? [])])
  expect(result[0]!.html).toContain('<h1>Heading</h1>')
  expect(all(result[0]!.blocks).map(row => row.type)).toContain('heading')
  expect(result[1]!.blocks[0]!.type).toBe('bulletListItem')
  expect(all(result[1]!.blocks).map(row => row.type)).toContain('quote')
  expect(all(result[2]!.blocks).map(row => row.type)).toContain('codeBlock')
  expect(JSON.stringify(result[2]!.blocks)).toContain('const literal')
  expect(result[3]!.blocks[0]!.type).toBe('bulletListItem')
  expect(result[3]!.blocks[0]!.children!.map(row => row.type)).toEqual(['bulletListItem', 'bulletListItem'])
  expect(result[4]!.blocks).toHaveLength(1)
  expect(result[4]!.blocks[0]!.children ?? []).toHaveLength(0)
  expect(JSON.stringify(result[4]!.blocks[0]!.content)).toContain('continuation')
  expect(result[5]!.blocks[0]!.children!.map(row => row.type)).toEqual(['paragraph'])
  expect(result[6]!.blocks[0]!.type).toBe('checkListItem')
  expect(result[6]!.blocks[0]!.props!.checked).toBe(true)
  expect(result[6]!.blocks[0]!.children!.map(row => row.type)).toEqual(['paragraph', 'bulletListItem'])
  expect(result[7]!.blocks).toHaveLength(2)
  expect(result[7]!.blocks[0]!.children!.map(row => row.type)).toEqual(['paragraph', 'bulletListItem', 'paragraph'])
  expect(result[8]!.blocks).toHaveLength(1)
  expect(result[8]!.blocks[0]!.children!.map(row => row.type)).toEqual(['codeBlock', 'bulletListItem'])
})

test('ordinary content can transfer directly while meaningful format and behavior losses require review', async ({ page }) => {
  test.setTimeout(60000)
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/')
  await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(async () => {
    const { nativeTransferConversion, markdownTransferConversion, DocumentSession } = window.roveTransferConversion
    const notes = new DocumentSession({ name: 'conversion-review', workspaceId: 'transfer', root: '/tmp/transfer', maxBytes: 1048576,
      settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }, (async method => { throw new Error(method) }) as Request)
    const controller = new AbortController(), result: { kind: string; review: boolean; warnings: string[] }[] = []
    try {
      for (const type of ['paragraph', 'callout', 'example.chart']) {
        const document = { format: 'rove-document' as const, schemaVersion: 1 as const, id: crypto.randomUUID(), title: '', tags: [], properties: {}, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
          blocks: [{ id: 'one', type, content: [{ type: 'text', text: 'Retained writing', styles: {} }] }] }
        const conversion = await nativeTransferConversion({ path: 'Notes/source.rove.json', version: 'one', document }, ['one'], 'target.md', notes, controller.signal)
        try { await conversion.validate(); result.push({ kind: type, review: conversion.reviewRequired, warnings: conversion.value.warnings }) } finally { await conversion.release() }
      }
      for (const [kind, text] of [['markdown', 'Paragraph **bold**\n'], ['remote-media', '![Remote](https://example.invalid/image.png)\n'], ['raw-html', '<iframe src="https://example.invalid/"></iframe>\n']]) {
        const conversion = await markdownTransferConversion({ path: 'source.md', version: 'one', text: text! }, { from: 0, to: text!.length }, notes, controller.signal)
        try { await conversion.validate(); result.push({ kind: kind!, review: conversion.reviewRequired, warnings: conversion.value.warnings }) } finally { await conversion.release() }
      }
      return result
    } finally { controller.abort(); await notes.dispose() }
  })
  expect(result.map(row => [row.kind, row.review])).toEqual([['paragraph', false], ['callout', true], ['example.chart', true], ['markdown', false], ['remote-media', true], ['raw-html', true]])
  expect(result.every(row => row.warnings.length > 0)).toBe(true)
})


test('table images survive maintained parsing, original transclusion and independent HTML without conversion fetches', async ({ page }) => {
  const requests: string[] = []
  await page.route('https://images.example/**', route => { requests.push(route.request().url()); return route.abort() })
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/'); await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(async () => {
    const api = window.roveTransferConversion
    const source = '# Cell media\n\n![Standalone](picture.png)\n\n| Image | Neighbor |\n| --- | --- |\n| Before [![First\\|160x80](picture.png "A & B")](https://example.com/details) and ![Second][same] after | **Keep** |\n\n[same]: picture.png "Shared"\n\n> | Nested | Remote |\n> | --- | --- |\n> | ![Nested](picture.png) | ![Remote](https://images.example/secret.png) |\n'
    const summary = api.markdownSummary('docs/source.md', source)
    const expanded = await api.resolveMarkdownTransclusion({ from: 'export.md', href: 'docs/source.md' }, {
      resolve: async () => ({ documentId: summary.id, summary }), markdown: async () => ({ text: source, version: 'captured' }),
      native: async () => { throw new Error('Unexpected native read') }, parse: source => api.parseMarkdownReference(source),
    })
    const now = new Date().toISOString(), note = { format: 'rove-document' as const, schemaVersion: 1 as const, id: crypto.randomUUID(), title: 'Media', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: expanded.blocks }
    const replacements = new Map([['rove-file:docs%2Fpicture.png', 'assets/picture.png']])
    const html = await api.renderDocumentFile(note, 'html', replacements, false)
    const markdown = await api.renderDocumentFile(note, 'markdown', replacements, false)
    const parsed = new DOMParser().parseFromString(html, 'text/html')
    const imported = api.importMarkdown(source, 'docs/source.md', new Set())
    const converted = await api.previewDocumentImport([new File([source], 'source.md'), new File(['pixels'], 'picture.png', { type: 'image/png' })])
    return { expanded, html, markdown, imported, importAttachments: [...converted.attachments.keys()], missing: converted.missing,
      pictures: [...parsed.querySelectorAll('img')].map(image => ({ src: image.getAttribute('src'), alt: image.alt, title: image.title, width: image.getAttribute('width'), height: image.getAttribute('height'), cell: !!image.closest('td,th'), href: image.closest('a')?.getAttribute('href') })),
      cells: [...parsed.querySelectorAll('td')].map(cell => cell.textContent) }
  })
  await writeFile(test.info().outputPath('table-image-conversion.json'), JSON.stringify(result, null, 2))
  expect(result.pictures).toHaveLength(4)
  expect(result.pictures.filter(image => image.cell)).toHaveLength(3)
  expect(result.pictures.map(image => image.src)).toEqual(Array(4).fill('assets/picture.png'))
  expect(result.pictures[1]).toMatchObject({ alt: 'First', title: 'A & B', width: '160', height: '80', href: 'https://example.com/details', cell: true })
  expect(result.pictures[2]!.title).toBe('Shared')
  expect(result.cells.join(' ')).toContain('Before  and  after'); expect(result.cells.join(' ')).toContain('Keep'); expect(result.cells.join(' ')).toContain('Remote')
  expect(result.markdown).toContain('![First](assets/picture.png'); expect(result.markdown).toContain('![Nested](assets/picture.png')
  expect(JSON.stringify(result.imported)).toContain('roveInlineImage')
  expect(result.importAttachments).toContain('picture.png'); expect(result.missing).toEqual([])
  await page.waitForTimeout(100)
  expect(requests).toEqual([])
})

test('HTML table intake retains linked images, dimensions and mixed text through original native import', async ({ page }) => {
  await page.route('http://localhost:31876/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('http://localhost:31876/'); await page.addScriptTag({ content: (await bundle()).outputFiles[0]!.text })
  const result = await page.evaluate(async () => {
    const api = window.roveTransferConversion
    const html = '<table><tr><th>Pictures</th><th>Keep</th></tr><tr><td><a href="https://example.com/target">Lead<img src="picture.png" alt="First" title="Caption" width="160" height="80"> between <img src="picture.png" alt="Second">Tail</a></td><td><strong>Neighbor</strong></td></tr></table>'
    const preview = await api.previewDocumentImport([new File([html], 'table.html'), new File(['bytes'], 'picture.png', { type: 'image/png' })])
    const output = await api.renderDocumentFile(preview.document, 'html', new Map([['picture.png', 'assets/picture.png']]))
    const parsed = new DOMParser().parseFromString(output, 'text/html')
    return { document: preview.document, missing: preview.missing, attachments: [...preview.attachments.keys()], output,
      images: [...parsed.querySelectorAll('td img')].map(image => ({ alt: image.getAttribute('alt'), href: image.closest('a')?.getAttribute('href') })), text: parsed.querySelector('td')?.textContent }
  })
  await writeFile(test.info().outputPath('html-table-images.json'), JSON.stringify(result, null, 2))
  expect(result.images).toEqual([{ alt: 'First', href: 'https://example.com/target' }, { alt: 'Second', href: 'https://example.com/target' }])
  expect(result.text).toBe('Lead between Tail'); expect(result.missing).toEqual([]); expect(result.attachments).toEqual(['picture.png'])
})
