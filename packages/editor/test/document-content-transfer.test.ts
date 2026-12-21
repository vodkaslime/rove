import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { planBlockTransfer, type BlockTransferRequest, type MarkdownTransferFile, type NativeTransferFile } from '../src/shared/document-block-transfer.js'
import { documentLink } from '../src/shared/document-links.js'
import { markdownAnchor, markdownReferences } from '../src/shared/markdown-links.js'
import { libraryFileId, markdownSummary } from '../src/shared/markdown-library.js'
import { markdownResources } from '../src/shared/markdown-resources.js'
import { applyLinkEdits } from '../src/shared/markdown-relocation.js'
import type { DocumentBlock, NoteDocument } from '../src/shared/document.js'
import { markdownTransferDestinations, markdownTransferPassages, nativeTransferPassages } from '../src/shared/document-transfer-position.js'
import { markdownTransferContext } from '../src/shared/document-transfer-context.js'
import { markdownTransferSelection } from '../src/shared/markdown-source-transfer.js'

const words = (text: string) => [{ type: 'text', text, styles: {} }]
const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: words(text) })
function native(path: string, blocks: DocumentBlock[]): NativeTransferFile {
  const document: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: path,
    createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', blocks, tags: ['keep'], properties: { opaque: { exact: [1, 'two'] } } }
  return { record: { path, version: path + ':1', document }, text: JSON.stringify(document) + '\n' }
}
const md = (path: string, text: string): MarkdownTransferFile => ({ summary: markdownSummary(path, text), version: path + ':1', text })
const link = (path: string, blockId: string) => documentLink({ documentId: libraryFileId(path), blockId })
function request(source: MarkdownTransferFile, destination: MarkdownTransferFile | NativeTransferFile, from: number, to: number, kind: 'copy' | 'move' = 'move'): BlockTransferRequest {
  return { kind, source: source.summary.path, sourceVersion: source.version, destination: 'record' in destination ? destination.record.path : destination.summary.path,
    destinationVersion: 'record' in destination ? destination.record.version : destination.version, ids: [], range: { from, to } }
}
const after = (plan: ReturnType<typeof planBlockTransfer>, path: string, before = '') => plan.files.find(row => row.path === path)?.after ?? before

test('individual nested items retain their children, shared list identity, media and repaired source/destination backlinks', () => {
  const text = '\ufeff---\r\nkeep: true\r\n---\r\n\r\n[Moved](#^chosen)\r\n\r\n- Before ^before\r\n- Parent\r\n  - Chosen ![Image][asset] ^chosen\r\n    - Child ^child\n  - Retained ^retained\r\n- Tail\r\n\r\n^all\r\n\r\n[asset]: ../image.svg\r\n'
  const source = md('notes/source.md', text), target = md('target.md', '3. First\n4. Last\n'), watcher = md('watcher.md', '[Chosen](notes/source.md#^chosen) [Child](notes/source.md#^child) [All](notes/source.md#^all)\n')
  const range = markdownTransferSelection(text, { from: text.indexOf('Chosen !'), to: text.indexOf('Chosen !') + 6 })
  const position = markdownTransferDestinations(target.text).find(row => row.list !== undefined && row.label === 'Last')!
  for (const kind of ['move', 'copy'] as const) {
    const plan = planBlockTransfer({ ...request(source, target, range.from, range.to, kind), destinationList: position.list, destinationOffset: position.from }, [], [source, target, watcher])
    const result = after(plan, target.summary.path)
    assert.ok(result.startsWith('3. First\n4. Chosen ![Image]'))
    assert.ok(result.includes('   - Child')); assert.ok(result.endsWith('4. Last\n'))
    assert.deepEqual(markdownResources('target.md', result).map(row => row.path), ['image.svg'])
    assert.ok(!result.includes('Retained')); assert.ok(!result.includes('^all'))
    if (kind === 'copy') {
      assert.equal(after(plan, source.summary.path, text), text)
      assert.equal(after(plan, watcher.summary.path, watcher.text), watcher.text)
    } else {
      const remaining = after(plan, source.summary.path)
      assert.equal(remaining, (text.slice(0, range.from) + text.slice(range.to)).replace('[Moved](#^chosen)', '[Moved](' + link('target.md', '^chosen') + ')'))
      assert.ok(remaining.includes('Retained ^retained')); assert.ok(remaining.includes('^all'))
      assert.equal(after(plan, watcher.summary.path), '[Chosen](' + link('target.md', '^chosen') + ') [Child](' + link('target.md', '^child') + ') [All](notes/source.md#^all)\n')
    }
  }
})

test('list transfers map positions through reference repair and preserve media, inserted headings and existing identities', () => {
  const source = md('source.md', '# Repeat\n\n![Picture](picture.svg)\n\n[Self](#repeat)\n')
  const target = md('target.md', '\ufeff[Existing](#repeat)\r\n\r\n7. Before\r\n8. Pivot\r\n9. After\r\n\r\n# Repeat\n')
  const watcher = md('watcher.md', '[Original](source.md#repeat) [Target](target.md#repeat)\n')
  const row = markdownTransferDestinations(target.text).find(row => row.list !== undefined && row.label === 'Pivot')!
  for (const kind of ['move', 'copy'] as const) for (const side of ['from', 'to'] as const) {
    const plan = planBlockTransfer({ ...request(source, target, 0, source.text.length, kind), destinationList: row.list, destinationOffset: row[side] }, [], [source, target, watcher])
    const output = after(plan, 'target.md'), insertion = plan.markdownInsertion!
    assert.ok(output.startsWith('\ufeff[Existing](' + link('target.md', 'repeat-1') + ')\r\n\r\n7. Before\r\n'))
    assert.ok(output.endsWith('9. After\r\n\r\n# Repeat\n'))
    assert.ok(output.includes((side === 'from' ? '8.' : '9.') + ' # Repeat'))
    assert.ok(output.includes('[Self](' + link('target.md', 'repeat') + ')'))
    assert.ok(insertion.list! > row.list!, 'the original list start follows the repaired preceding link')
    const context = markdownTransferContext(output, insertion)
    assert.ok(context.inserted.includes('# Repeat')); assert.ok(context[side === 'from' ? 'after' : 'before'].includes('Pivot'))
    assert.deepEqual(plan.resources, ['picture.svg'])
    assert.equal(after(plan, 'source.md', source.text), kind === 'move' ? '' : source.text)
    assert.ok(after(plan, 'watcher.md').includes(kind === 'move' ? link('target.md', 'repeat') : 'source.md#repeat'))
  }
})

test('native converted content enters a nested Markdown list without moving sibling blocks or weakening version guards', () => {
  const source = native('Notes/source.rove.json', [paragraph('selected', 'Selected'), paragraph('retained', 'Retained')])
  const target = md('target.md', '- Parent\n  - First\n  - Last\n- Tail\n'), row = markdownTransferDestinations(target.text).find(row => row.list !== undefined && row.label === 'Last')!
  const input: BlockTransferRequest = { kind: 'move', source: source.record.path, sourceVersion: source.record.version, destination: 'target.md', destinationVersion: target.version,
    ids: ['selected'], destinationList: row.list, destinationOffset: row.from,
    conversion: { format: 'markdown', text: 'Selected ^selected\n', anchors: [{ source: 'selected', target: '^selected' }], warnings: [] } }
  const plan = planBlockTransfer(input, [source], [target])
  assert.equal(after(plan, 'target.md'), '- Parent\n  - First\n  - Selected ^selected\n  - Last\n- Tail\n')
  assert.deepEqual(JSON.parse(after(plan, source.record.path)).blocks.map((row: DocumentBlock) => row.id), ['retained'])
  for (const patch of [{ destinationVersion: 'stale' }, { destinationList: row.list! + 1 }, { destinationOffset: row.from + 2 }, { destinationOffset: undefined }, { after: null }])
    assert.throws(() => planBlockTransfer({ ...input, ...patch }, [source], [target]))
})

test('middle insertion maps its original position through longer repaired links and preserves duplicate-heading targets', () => {
  for (const kind of ['copy', 'move'] as const) for (const side of ['before', 'after'] as const) {
    const source = md('source.md', '# Repeat\n\n[Self](#repeat)\n')
    const destination = md('target.md', '\ufeff---\r\nkeep: true\r\n---\r\n\r\n[Existing](#repeat)\r\n\r\n# Middle\r\n\r\n# Repeat\r\n\r\nOriginal tail.\r\n')
    const watcher = md('watcher.md', '[Source](source.md#repeat) [Existing](target.md#repeat)\n')
    const point = markdownTransferPassages(destination.text).find(row => row.label === 'Middle')!
    const plan = planBlockTransfer({ ...request(source, destination, 0, source.text.length, kind), destinationOffset: side === 'before' ? point.from : point.to }, [], [source, destination, watcher])
    const output = after(plan, destination.summary.path), selected = output.indexOf('# Repeat'), middle = output.indexOf('# Middle')
    assert.ok(side === 'before' ? selected < middle : selected > middle)
    assert.ok(output.startsWith('\ufeff---\r\nkeep: true\r\n---\r\n\r\n[Existing](' + link('target.md', 'repeat-1') + ')\r\n\r\n'))
    assert.ok(output.includes('[Self](' + link('target.md', 'repeat') + ')'))
    assert.ok(plan.markdownInsertion)
    assert.equal(output.slice(plan.markdownInsertion.from, plan.markdownInsertion.to), '# Repeat\n\n[Self](' + link('target.md', 'repeat') + ')\n')
    assert.ok(output.endsWith('# Repeat\r\n\r\nOriginal tail.\r\n'))
    assert.equal(after(plan, watcher.summary.path), '[Source](' + (kind === 'move' ? link('target.md', 'repeat') : 'source.md#repeat') + ') [Existing](' + link('target.md', 'repeat-1') + ')\n')
    assert.equal(after(plan, source.summary.path, source.text), kind === 'move' ? '' : source.text)
  }
})

test('native fragments insert after complete Markdown media identities and never between a passage and its marker', () => {
  const source = native('Notes/native.rove.json', [paragraph('selected', 'Selected')])
  const destination = md('target.md', 'Before\r\n\r\n![Image](image.png)\r\n\r\n^picture\r\n\r\nAfter\r\n')
  const point = markdownTransferPassages(destination.text).find(row => row.label === 'Image')!
  const input: BlockTransferRequest = { kind: 'move', source: source.record.path, sourceVersion: source.record.version, destination: destination.summary.path,
    destinationVersion: destination.version, ids: ['selected'], destinationOffset: point.to,
    conversion: { format: 'markdown', text: 'Selected ^selected\n', anchors: [{ source: 'selected', target: '^selected' }], warnings: [] } }
  const plan = planBlockTransfer(input, [source], [destination]), output = after(plan, destination.summary.path)
  assert.ok(output.startsWith('Before\r\n\r\n![Image](image.png)\r\n\r\n^picture\r\n\r\nSelected'))
  assert.equal(markdownAnchor(output, '^picture'), output.indexOf('![Image]'))
  for (const patch of [{ destinationOffset: destination.text.indexOf('^picture') }, { destinationOffset: 2 }, { after: null }, { parent: 'invalid' }])
    assert.throws(() => planBlockTransfer({ ...input, ...patch }, [source], [destination]), /complete destination block/)
})

test('native and converted Markdown content preserve selected nested destination positions', () => {
  const target = native('Notes/target.rove.json', [paragraph('first', 'First'), { ...paragraph('parent', 'Parent'), children: [paragraph('a', 'A'), paragraph('b', 'B')] }, paragraph('last', 'Last')])
  const source = native('Notes/source.rove.json', [paragraph('selected', 'Selected')]), markdown = md('source.md', 'Selected\n')
  const point = nativeTransferPassages(target.record.document.blocks).find(row => row.id === 'b')!
  for (const format of ['native', 'markdown'] as const) for (const side of ['before', 'after'] as const) {
    const input: BlockTransferRequest = format === 'native'
      ? { kind: 'move', source: source.record.path, sourceVersion: source.record.version, destination: target.record.path, destinationVersion: target.record.version, ids: ['selected'], ...point[side] }
      : { ...request(markdown, target, 0, markdown.text.length), ...point[side], conversion: { format: 'document', blocks: [paragraph('selected', 'Selected')], anchors: [], warnings: [] } }
    const plan = planBlockTransfer(input, [source, target], [markdown]), output = JSON.parse(after(plan, target.record.path)) as NoteDocument
    assert.deepEqual(output.blocks[1]!.children!.map(row => row.id), side === 'before' ? ['a', 'selected', 'b'] : ['a', 'b', 'selected'])
    assert.deepEqual(output.properties, target.record.document.properties)
    assert.deepEqual(output.blocks[0], target.record.document.blocks[0]); assert.deepEqual(output.blocks.at(-1), target.record.document.blocks.at(-1))
    assert.throws(() => planBlockTransfer({ ...input, destinationOffset: 0 }, [source, target], [markdown]))
  }
})

test('an unfinished destination formula cannot absorb newly transferred content', () => {
  const source = md('source.md', 'Selected text\n'), destination = md('target.md', 'Before\n\n$$\na + b\n')
  assert.throws(() => planBlockTransfer(request(source, destination, 0, source.text.length, 'copy'), [], [source, destination]), /open Markdown block/)
  const plan = planBlockTransfer({ ...request(source, destination, 0, source.text.length, 'copy'), destinationOffset: destination.text.indexOf('$$') }, [], [source, destination])
  assert.ok(after(plan, destination.summary.path).startsWith('Before\n\nSelected text\n'))
  assert.ok(after(plan, destination.summary.path).endsWith('$$\na + b\n'))
})

test('Markdown moves retain exact untouched BOM/CRLF, relocate media and carry definitions outside the selection', () => {
  const prefix = '\ufeff---\r\nopaque: [keep, exactly]\r\n---\r\n\r\nKeep **this**.\r\n\r\n', body = '# Move me\r\n\r\nImage ![shot][asset] and [manual][guide].\r\n\r\n', tail = 'Leave `source`.\r\n\r\n[asset]: ../media/screen.png "Original image"\r\n[guide]: ../manual.md#usage\r\n'
  const source = md('drafts/source.md', prefix + body + tail), destination = md('writing/destination.md', '\ufeff---\r\nkeep: true\r\n---\r\n\r\nExisting destination.\r\n')
  const watcher = md('watcher.md', '[Heading](drafts/source.md#move-me "Preserve title")\n')
  const input = request(source, destination, prefix.length, prefix.length + body.length), before = structuredClone([source, destination, watcher])
  const plan = planBlockTransfer(input, [], [source, destination, watcher]), output = after(plan, destination.summary.path)
  assert.equal(after(plan, source.summary.path), prefix + tail)
  assert.ok(output.startsWith(destination.text)); assert.ok(output.includes('# Move me\r\n'))
  assert.deepEqual(markdownResources(destination.summary.path, output).map(row => row.path), ['media/screen.png'])
  assert.ok(output.includes('../manual.md#usage')); assert.ok(output.includes('"Original image"'))
  assert.equal(after(plan, watcher.summary.path), '[Heading](' + link(destination.summary.path, 'move-me') + ' "Preserve title")\n')
  assert.deepEqual(plan.files.map(row => row.path), [destination.summary.path, watcher.summary.path, source.summary.path])
  for (const row of plan.files) assert.equal(applyLinkEdits(row.before, row.edits!), row.after)
  assert.deepEqual([source, destination, watcher], before)
})

test('moving the first duplicate heading repairs references to both moved and remaining passages', () => {
  const body = '# Repeat\n\nFirst passage.\n\n', source = md('source.md', body + '# Repeat\n\nSecond passage.\n')
  const destination = md('target.md', '# Repeat\n\nExisting passage.\n')
  const watcher = md('watcher.md', '[first](source.md#repeat) [second](source.md#repeat-1) [existing](target.md#repeat)\n')
  const plan = planBlockTransfer(request(source, destination, 0, body.length), [], [source, destination, watcher])
  assert.equal(after(plan, watcher.summary.path), '[first](' + link('target.md', 'repeat-1') + ') [second](' + link('source.md', 'repeat') + ') [existing](target.md#repeat)\n')
  assert.equal(markdownAnchor(after(plan, destination.summary.path), 'repeat-1'), after(plan, destination.summary.path).indexOf('# Repeat', 1))
  assert.equal(after(plan, source.summary.path), '# Repeat\n\nSecond passage.\n')
})

test('copying before an existing heading preserves its incoming references and remaps copied self-links', () => {
  const source = md('source.md', '# Repeat\n\n[Self](#repeat)\n'), destination = md('target.md', '# Repeat\n\nOriginal destination.\n')
  const watcher = md('watcher.md', '[[target#repeat|Existing]]\n')
  const plan = planBlockTransfer({ ...request(source, destination, 0, source.text.length, 'copy'), after: null }, [], [source, destination, watcher])
  const output = after(plan, destination.summary.path)
  assert.ok(output.startsWith('# Repeat')); assert.ok(output.includes('[Self](' + link('target.md', 'repeat') + ')'))
  assert.equal(after(plan, watcher.summary.path), '[[' + link('target.md', 'repeat-1') + '|Existing]]\n')
  assert.equal(after(plan, source.summary.path, source.text), source.text)
})

test('copied and colliding moved block markers have separate identities with correct incoming and internal links', () => {
  for (const kind of ['copy', 'move'] as const) {
    const source = md('source.md', 'Moved paragraph ^shared\n\n[Self](#^shared)\n'), destination = md('target.md', 'Destination paragraph ^shared\n')
    const watcher = md('watcher.md', '[Source](source.md#^shared) [Destination](target.md#^shared)\n')
    const plan = planBlockTransfer(request(source, destination, 0, source.text.length, kind), [], [source, destination, watcher]), output = after(plan, destination.summary.path)
    const marker = /Moved paragraph (\^rove-[\w-]+)/.exec(output)![1]!
    assert.notEqual(marker, '^shared'); assert.ok(output.includes('[Self](' + link('target.md', marker) + ')'))
    assert.equal(after(plan, watcher.summary.path, watcher.text), kind === 'copy' ? watcher.text : '[Source](' + link('target.md', marker) + ') [Destination](target.md#^shared)\n')
    assert.ok(output.startsWith(destination.text))
  }
})

test('shared definitions remain available in the source even when the selected range includes them', () => {
  const prefix = '[Unselected][url]\n\n', body = 'Move [selected][url].\n\n[url]: https://example.com "Keep"\n'
  const source = md('source.md', prefix + body), destination = md('target.md', 'Target\n')
  const plan = planBlockTransfer(request(source, destination, prefix.length, source.text.length), [], [source, destination])
  assert.equal(after(plan, source.summary.path), prefix + '[url]: https://example.com "Keep"')
  assert.equal(markdownReferences(after(plan, source.summary.path))[0]!.href, 'https://example.com')
  assert.equal(markdownReferences(after(plan, destination.summary.path))[0]!.href, 'https://example.com')
})

test('native to Markdown moves map every selected identity, repair backlinks and retain exact recovery originals', () => {
  const source = native('Notes/native.rove.json', [paragraph('keep', 'Keep'), { ...paragraph('parent', 'Parent'), children: [paragraph('child', 'Child')] },
    { id: 'custom', type: 'example.chart', props: { opaque: { values: [3, 5] } }, content: words('Readable chart') }])
  const destination = md('target.md', 'Existing Markdown\n'), href = documentLink({ documentId: source.record.document.id, blockId: 'child' })
  const watcher = native('Notes/watcher.rove.json', [{ id: 'link', type: 'paragraph', content: [{ type: 'link', href, content: words('Child') }] }, { id: 'opaque', type: 'custom', props: { href } }])
  const markdown = md('watcher.md', '[Child](' + href + ')\n')
  const plan = planBlockTransfer({ kind: 'move', source: source.record.path, sourceVersion: source.record.version, destination: destination.summary.path, destinationVersion: destination.version, ids: ['parent', 'custom'],
    conversion: { format: 'markdown', text: 'Parent ^parent\n\nChild ^child\n\nReadable chart ^chart\n', anchors: [{ source: 'parent', target: '^parent' }, { source: 'child', target: '^child' }, { source: 'custom', target: '^chart' }], warnings: ['Custom blocks become readable text. Their complete data remains in the original document.'] } }, [source, watcher], [destination, markdown])
  assert.deepEqual(JSON.parse(after(plan, source.record.path)).blocks, [paragraph('keep', 'Keep')])
  const next = JSON.parse(after(plan, watcher.record.path)) as NoteDocument
  assert.equal((next.blocks[0]!.content as any)[0].href, link('target.md', '^child')); assert.equal(next.blocks[1]!.props!.href, href)
  assert.equal(after(plan, markdown.summary.path), '[Child](' + link('target.md', '^child') + ')\n')
  assert.equal(plan.files.at(-1)!.before, source.text); assert.equal(plan.warnings!.length, 1)
})

test('Markdown to native moves preserve target metadata, native insertion position and selected heading backlinks', () => {
  const source = md('source.md', '# Selected\n\nParagraph ^original\n\n# Remains\n'), to = source.text.indexOf('# Remains')
  const destination = native('Notes/target.rove.json', [paragraph('existing', 'Existing')]), watcher = md('watcher.md', '[Heading](source.md#selected) [Block](source.md#^original)\n')
  const plan = planBlockTransfer({ ...request(source, destination, 0, to), after: null, conversion: { format: 'document',
    blocks: [{ id: 'converted-heading', type: 'heading', props: { level: 1 }, content: words('Selected') }, paragraph('converted-body', 'Paragraph')],
    anchors: [{ source: 'selected', target: 'converted-heading' }, { source: '^original', target: 'converted-body' }], warnings: [] } }, [destination], [source, watcher])
  const output = JSON.parse(after(plan, destination.record.path)) as NoteDocument
  assert.deepEqual(output.blocks.map(row => row.id), ['converted-heading', 'converted-body', 'existing']); assert.deepEqual(output.properties, destination.record.document.properties)
  assert.equal(after(plan, source.summary.path), '# Remains\n')
  assert.equal(after(plan, watcher.summary.path), '[Heading](' + documentLink({ documentId: output.id, blockId: 'converted-heading' }) + ') [Block](' + documentLink({ documentId: output.id, blockId: 'converted-body' }) + ')\n')
})

test('unsafe ranges, stale files, ambiguous links, damaged conversions and unclosed target fences are refused', () => {
  const source = md('source.md', '\ufeff---\nkeep: true\n---\n\nParagraph **bold**\n\n```js\nconst a = 1\n```\n'), destination = md('target.md', 'Target\n'), from = source.text.indexOf('Paragraph'), to = source.text.indexOf('```')
  const valid = request(source, destination, from, to)
  for (const input of [{ ...valid, range: { from: 0, to } }, { ...valid, range: { from: from + 2, to } }, { ...valid, range: { from, to: to + 4 } },
    { ...valid, range: { from, to: from } }, { ...valid, ids: ['wrong'] }, { ...valid, sourceVersion: 'stale' }, { ...valid, after: 'not-a-block' },
    { ...valid, destination: '../target.md' }]) assert.throws(() => planBlockTransfer(input, [], [source, destination]))
  const fenced = md('target.md', '```md\nOpen fence\n')
  assert.throws(() => planBlockTransfer(valid, [], [source, fenced]), /open Markdown block/)
  const anchored = md('source.md', 'One ^duplicate\n\nTwo ^duplicate\n')
  assert.throws(() => planBlockTransfer(request(anchored, destination, 0, anchored.text.length), [], [anchored, destination]), /duplicate Markdown/)
  const original = native('Notes/source.rove.json', [paragraph('a', 'A'), paragraph('b', 'B')])
  const converted: BlockTransferRequest = { kind: 'move', source: original.record.path, sourceVersion: original.record.version, destination: destination.summary.path, destinationVersion: destination.version, ids: ['a', 'b'],
    conversion: { format: 'markdown', text: 'A ^a\n', anchors: [{ source: 'a', target: '^a' }], warnings: [] } }
  assert.throws(() => planBlockTransfer(converted, [original], [destination]), /selected passage targets/)
  const ambiguous = md('references.md', '[[Same#selected]]'), one = native('Notes/one.rove.json', []), two = native('Notes/two.rove.json', [])
  for (const file of [one, two]) { file.record.document.title = 'Same'; file.text = JSON.stringify(file.record.document) }
  assert.throws(() => planBlockTransfer(valid, [one, two], [source, destination, ambiguous]), /ambiguous/)
})

async function disk(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-content-transfer-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const put = async (path: string, text: string | Uint8Array) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), text) }
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), version = async (path: string) => (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve(path, { cwd: root })))!.version
  const input = async (source: string, destination: string, to: number): Promise<BlockTransferRequest> => ({ kind: 'move', source, destination,
    sourceVersion: await version(source), destinationVersion: await version(destination), ids: [], range: { from: 0, to } })
  return { root, runtime, put, read, repo, repository, version, input }
}
function intercept(fs: FileSystem, override: Partial<FileSystem>): FileSystem {
  return new Proxy(fs, { get(target, property) { const value = Reflect.get(override, property) ?? Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } })
}

test('list insertion uses the original recoverable Host journal, exact originals and complete undo after interruption', async t => {
  const f = await disk(t), source = '# Selected\r\n\r\n![Asset](asset.png)\r\n', target = '\ufeff- Parent\r\n  - First\r\n  - Last\r\n- Tail\n'
  const watcher = '[Link](source.md#selected)\n'
  await f.put('source.md', source); await f.put('target.md', target); await f.put('watcher.md', watcher); await f.put('asset.png', new Uint8Array([3, 1, 4]))
  const row = markdownTransferDestinations(target).find(row => row.list !== undefined && row.label === 'Last')!
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (f.runtime.ctx.fs.processPath(args[0]) === join(f.root, 'watcher.md')) throw new Error('Interrupted list transfer')
    return f.runtime.ctx.fs.writeText(...args)
  } }))
  const preview = await repo.previewBlockTransfer({ ...await f.input('source.md', 'target.md', source.length), destinationList: row.list, destinationOffset: row.from })
  assert.ok(markdownTransferContext(preview.markdown!.text, preview.markdownInsertion!).inserted.includes('# Selected'))
  assert.equal((await repo.applyBlockTransfer(preview.key)).state, 'pending'); assert.equal(await f.read('source.md'), source)
  const output = await f.read('target.md'); assert.ok(output.includes('  - # Selected')); assert.ok(output.endsWith('  - Last\r\n- Tail\n'))
  const restarted = f.repository(); assert.equal((await restarted.resumeBlockTransfer(preview.key)).state, 'complete')
  assert.equal(await f.read('target.md'), output)
  assert.equal((await restarted.undoBlockTransfer(preview.key)).state, 'undone')
  for (const [path, original] of [['source.md', source], ['target.md', target], ['watcher.md', watcher]]) assert.equal(await f.read(path!), original)
  assert.deepEqual(await readFile(join(f.root, 'asset.png')), Buffer.from([3, 1, 4]))
})

test('nested source removal and shared definitions resume through the original Host journal and undo exact originals', async t => {
  const f = await disk(t), source = '- Before ![Retained][asset]\r\n- Parent\r\n  - Selected ![Image][asset] ^selected\r\n\r\n    [asset]: asset.png\r\n  - Retained\r\n- Tail\n'
  const target = 'Destination\r\n', watcher = '[Selected](source.md#^selected)\r\n'
  for (const [path, text] of [['source.md', source], ['target.md', target], ['watcher.md', watcher]]) await f.put(path!, text!)
  await f.put('asset.png', new Uint8Array([9, 2, 1]))
  const range = markdownTransferSelection(source, { from: source.indexOf('Selected !'), to: source.indexOf('Selected !') + 8 })
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (f.runtime.ctx.fs.processPath(args[0]) === join(f.root, 'watcher.md')) throw new Error('Interrupted nested source transfer')
    return f.runtime.ctx.fs.writeText(...args)
  } }))
  const preview = await repo.previewBlockTransfer({ ...await f.input('source.md', 'target.md', source.length), range })
  assert.equal((await repo.applyBlockTransfer(preview.key)).state, 'pending'); assert.equal(await f.read('source.md'), source)
  const restarted = f.repository(); assert.equal((await restarted.resumeBlockTransfer(preview.key)).state, 'complete')
  const saved = await f.read('source.md')
  assert.ok(!saved.includes('Selected !')); assert.ok(saved.includes('- Retained\r\n- Tail\n'))
  assert.deepEqual(markdownResources('source.md', saved).map(row => row.path), ['asset.png'])
  assert.deepEqual(markdownResources('target.md', await f.read('target.md')).map(row => row.path), ['asset.png'])
  assert.equal((await restarted.undoBlockTransfer(preview.key)).state, 'undone')
  for (const [path, original] of [['source.md', source], ['target.md', target], ['watcher.md', watcher]]) assert.equal(await f.read(path!), original)
  assert.equal((await restarted.redoBlockTransfer(preview.key)).state, 'complete')
  assert.equal(await f.read('source.md'), saved)
  assert.equal((await restarted.undoBlockTransfer(preview.key)).state, 'undone')
  assert.deepEqual(await readFile(join(f.root, 'asset.png')), Buffer.from([9, 2, 1]))
})

test('middle-position Host writes refuse stale files, resume the original journal and undo exact bytes after restart', async t => {
  const f = await disk(t), original = '# Selected\r\n\r\n![Asset](asset.png)\r\n', target = '\ufeffBefore\r\n\r\nMiddle\r\n\r\nAfter\r\n'
  const watcher = '[Link](source.md#selected)\n'
  await f.put('source.md', original); await f.put('destination.md', target); await f.put('watcher.md', watcher); await f.put('asset.png', new Uint8Array([3, 1, 4, 1]))
  const position = { destinationOffset: target.indexOf('Middle') }
  const preview = await f.repo.previewBlockTransfer({ ...await f.input('source.md', 'destination.md', original.length), ...position })
  assert.ok(preview.markdownInsertion)
  assert.equal(preview.markdown!.text.slice(preview.markdownInsertion.from, preview.markdownInsertion.to), original)
  assert.ok(preview.markdown!.text.indexOf('# Selected') < preview.markdown!.text.indexOf('Middle'))
  await f.put('destination.md', 'New outside edit\n' + target)
  await assert.rejects(f.repo.applyBlockTransfer(preview.key), /Preview the transfer again/)
  assert.equal(await f.read('source.md'), original); assert.equal(await f.read('destination.md'), 'New outside edit\n' + target)
  await f.put('destination.md', target)
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (f.runtime.ctx.fs.processPath(args[0]) === join(f.root, 'watcher.md')) throw new Error('Interrupted middle transfer')
    return f.runtime.ctx.fs.writeText(...args)
  } }))
  const next = await repo.previewBlockTransfer({ ...await f.input('source.md', 'destination.md', original.length), ...position })
  assert.equal((await repo.applyBlockTransfer(next.key)).state, 'pending')
  assert.equal(await f.read('source.md'), original)
  const output = await f.read('destination.md'); assert.ok(output.startsWith('\ufeffBefore\r\n\r\n# Selected')); assert.ok(output.endsWith('Middle\r\n\r\nAfter\r\n'))
  const restarted = f.repository(); assert.equal((await restarted.resumeBlockTransfer(next.key)).state, 'complete')
  assert.equal(await f.read('destination.md'), output)
  assert.equal((await restarted.undoBlockTransfer(next.key)).state, 'undone')
  assert.equal(await f.read('source.md'), original); assert.equal(await f.read('destination.md'), target); assert.equal(await f.read('watcher.md'), watcher)
  assert.deepEqual(await readFile(join(f.root, 'asset.png')), Buffer.from([3, 1, 4, 1]))
})

test('the original Host journal saves Markdown transfers, history and exact undo across restart', async t => {
  const f = await disk(t), original = '# Selected\r\n\r\n![Asset](media/image.png)\r\n', target = '\ufeffExisting **target**\r\n', watcher = '[Link](source.md#selected)\n'
  await f.put('source.md', original); await f.put('destination.md', target); await f.put('watcher.md', watcher); await f.put('media/image.png', new Uint8Array([1, 2, 3, 4]))
  const preview = await f.repo.previewBlockTransfer(await f.input('source.md', 'destination.md', original.length))
  assert.equal(await f.read('source.md'), original); assert.equal(await f.read('destination.md'), target)
  const result = await f.repo.applyBlockTransfer(preview.key)
  assert.equal(result.state, 'complete', result.error); assert.equal(await f.read('source.md'), '')
  assert.ok((await f.repo.sourceFileHistory('source.md')).entries.length); assert.ok((await f.repo.sourceFileHistory('destination.md')).entries.length)
  assert.equal((await f.repo.blockTransferOriginal(preview.key, 'source.md')).text, original)
  const restarted = f.repository()
  assert.equal((await restarted.blockTransferHistory()).entries[0]!.state, 'complete')
  const undone = await restarted.undoBlockTransfer(preview.key); assert.equal(undone.state, 'undone', undone.error)
  assert.equal(await f.read('source.md'), original); assert.equal(await f.read('destination.md'), target); assert.equal(await f.read('watcher.md'), watcher)
})

test('a partial mixed-format publication retains its source and resumes after repository restart', async t => {
  const f = await disk(t), source = native('Notes/source.rove.json', [paragraph('selected', 'Selected'), paragraph('keep', 'Keep')]), target = 'Existing Markdown\n'
  await f.put(source.record.path, source.text); await f.put('destination.md', target)
  await f.put('watcher.md', '[Link](' + documentLink({ documentId: source.record.document.id, blockId: 'selected' }) + ')\n')
  const input: BlockTransferRequest = { kind: 'move', source: source.record.path, sourceVersion: await f.version(source.record.path), destination: 'destination.md', destinationVersion: await f.version('destination.md'), ids: ['selected'],
    conversion: { format: 'markdown', text: 'Selected ^selected\n', anchors: [{ source: 'selected', target: '^selected' }], warnings: ['Conversion review'] } }
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (f.runtime.ctx.fs.processPath(args[0]) === join(f.root, 'watcher.md')) throw new Error('Injected interruption')
    return f.runtime.ctx.fs.writeText(...args)
  } }))
  const preview = await repo.previewBlockTransfer(input), pending = await repo.applyBlockTransfer(preview.key)
  assert.equal(pending.state, 'pending'); assert.equal(await f.read(source.record.path), source.text)
  assert.ok((await f.read('destination.md')).includes('Selected ^selected'))
  const restarted = f.repository(), complete = await restarted.resumeBlockTransfer(preview.key)
  assert.equal(complete.state, 'complete', complete.error); assert.deepEqual(complete.warnings, ['Conversion review'])
  assert.equal((await f.read('destination.md')).split('Selected ^selected').length, 2)
  assert.equal((await restarted.undoBlockTransfer(preview.key)).state, 'undone')
  assert.equal(await f.read(source.record.path), source.text); assert.equal(await f.read('destination.md'), target)
})

test('changed media or catalog invalidates a mixed preview; late media changes stop source removal', async t => {
  const f = await disk(t), original = '# Move\n\n![Asset](asset.png)\n'
  await f.put('source.md', original); await f.put('target.md', 'Target\n'); await f.put('asset.png', 'original bytes')
  let preview = await f.repo.previewBlockTransfer(await f.input('source.md', 'target.md', original.length))
  await f.put('asset.png', 'new bytes'); await assert.rejects(f.repo.applyBlockTransfer(preview.key), /attachment has changed/)
  assert.equal(await f.read('source.md'), original); assert.equal(await f.read('target.md'), 'Target\n')
  preview = await f.repo.previewBlockTransfer({ ...await f.input('source.md', 'target.md', original.length), kind: 'copy', after: null })
  await f.put('new-reference.md', '[New reference](target.md#move)\n'); await assert.rejects(f.repo.applyBlockTransfer(preview.key), /library changed/)
  let mutated = false
  const repo = f.repository(intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    const result = await f.runtime.ctx.fs.writeText(...args)
    if (!mutated && f.runtime.ctx.fs.processPath(args[0]) === join(f.root, 'target.md')) { mutated = true; await f.put('asset.png', 'changed during publication') }
    return result
  } }))
  preview = await repo.previewBlockTransfer(await f.input('source.md', 'target.md', original.length))
  const result = await repo.applyBlockTransfer(preview.key)
  assert.equal(result.state, 'pending'); assert.match(result.error!, /attachment has changed/); assert.equal(await f.read('source.md'), original)
  await f.put('asset.png', 'new bytes'); assert.equal((await f.repository().resumeBlockTransfer(preview.key)).state, 'complete')
})

test('Markdown to native publication retains media ownership, exact originals and undo when an outside image disappears', async t => {
  const f = await disk(t), image = new Uint8Array([3, 1, 4, 1, 5]), hash = createHash('sha256').update(image).digest('hex')
  const asset = 'Notes/assets/' + hash + '/image.png', original = '# Heading\n\n![Image](' + asset + ')\n', target = native('Notes/target.rove.json', [paragraph('original', 'Original')])
  await f.put('source.md', original); await f.put(target.record.path, target.text); await f.put(asset, image)
  await f.put('watcher.md', '[Heading](source.md#heading)\n')
  const input: BlockTransferRequest = { ...await f.input('source.md', target.record.path, original.length), conversion: { format: 'document',
    blocks: [{ id: 'heading', type: 'heading', props: { level: 1 }, content: words('Heading') }, { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fpng' } }],
    anchors: [{ source: 'heading', target: 'heading' }], warnings: [] } }
  const preview = await f.repo.previewBlockTransfer(input), result = await f.repo.applyBlockTransfer(preview.key)
  assert.equal(result.state, 'complete', result.error)
  const library = await f.repo.attachmentLibrary(), stored = library.entries.find(row => row.path === asset)
  assert.ok(stored?.uses.some(use => use.documentId === target.record.document.id && use.source === 'document'))
  assert.ok(stored?.uses.some(use => use.recovery && use.path.includes('/block-transfers/')))
  await rm(join(f.root, asset))
  const undone = await f.repository().undoBlockTransfer(preview.key)
  assert.equal(undone.state, 'undone', undone.error); assert.equal(await f.read('source.md'), original); assert.equal(await f.read(target.record.path), target.text)
})

test('configured nested hidden libraries remain valid transfer and recovery locations', async t => {
  const f = await disk(t), source = '.writing/.daily/source.md', destination = '.writing/.daily/target.md', original = '# Selected\n\nContent\n'
  f.repo.setLibraryFolders(['Notes', '.writing/.daily'])
  await f.put(source, original); await f.put(destination, 'Target\n')
  const preview = await f.repo.previewBlockTransfer(await f.input(source, destination, original.length))
  assert.equal((await f.repo.applyBlockTransfer(preview.key)).state, 'complete')
  const restarted = f.repository(); restarted.setLibraryFolders(['Notes', '.writing/.daily'])
  assert.equal((await restarted.undoBlockTransfer(preview.key)).state, 'undone'); assert.equal(await f.read(source), original)
})

test('a killed Host resumes a Markdown destination once and restores exact originals when undone', async t => {
  const f = await disk(t), original = '# Selected\r\n\r\nText with **formatting**.\r\n', target = '\ufeffOriginal target\r\n', watcher = '[Link](source.md#selected)\n'
  await f.put('source.md', original); await f.put('destination.md', target); await f.put('watcher.md', watcher)
  const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/block-transfer-crash.ts', import.meta.url)), f.root, 'markdown'], { stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostics = ''
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject) })
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited })
  let checkpoint: { key: string } | undefined
  for (let attempt = 0; attempt < 300; attempt++) {
    try { checkpoint = JSON.parse(await f.read('published.json')); break } catch { /* Poll the actual publication checkpoint. */ }
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(diagnostics || 'The Host exited before destination publication.')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.ok(checkpoint, diagnostics || 'The Host did not publish the destination.')
  child.kill('SIGKILL'); await exited
  t.diagnostic('Private Host ' + child.pid + ' terminated with ' + child.signalCode)
  assert.equal(await f.read('source.md'), original); assert.ok((await f.read('destination.md')).includes('# Selected'))
  const restarted = f.repository(), result = await restarted.resumeBlockTransfer(checkpoint.key)
  assert.equal(result.state, 'complete', result.error); assert.equal((await f.read('destination.md')).split('# Selected').length, 2)
  assert.equal((await restarted.undoBlockTransfer(checkpoint.key)).state, 'undone')
  assert.equal(await f.read('source.md'), original); assert.equal(await f.read('destination.md'), target); assert.equal(await f.read('watcher.md'), watcher)
})
