import test from 'node:test'
import assert from 'node:assert/strict'
import { DocumentBlockArchive } from '../src/shared/block-operations.js'
import { DocumentBlockConversion, fromEditorBlocks, preservedType } from '../src/client/document-block-conversion.js'

test('type changes remove only inherited schema defaults that the new block does not expose', () => {
  const before = [{ id: 'image', type: 'paragraph', props: { textColor: 'default', custom: { exact: true } } }]
  const after = [{ id: 'image', type: 'image', props: { url: 'rove-asset:image.png', alt: '' } }]
  const expected = [{ ...after[0], props: { custom: { exact: true }, ...after[0]!.props } }]
  assert.deepEqual(fromEditorBlocks(after, before), expected)
  assert.deepEqual(new DocumentBlockConversion(new DocumentBlockArchive(before)).convert(after), expected)
  assert.equal(fromEditorBlocks(after, [{ ...before[0]!, props: { textColor: 'red' } }])[0]!.props?.textColor, 'red')
})
import type { DocumentBlock } from '../src/shared/document.js'

const assetPath = (name: string) => 'Notes/assets/' + 'a'.repeat(64) + '/' + name
const asset = (name: string) => 'rove-asset:' + encodeURIComponent(assetPath(name))
const text = (value: string) => [{ type: 'text', text: value, styles: { bold: true } }]

test('undoing a media block does not leave invisible media properties on a paragraph and redo restores it', () => {
  for (const type of ['image', 'file', 'audio', 'video']) {
    const original: DocumentBlock = { id: 'media', type, props: { url: asset('original.png'), name: 'original.png', caption: 'Caption', textColor: 'red', future: { retained: asset('provider.bin') }, ...(type === 'image' ? { alt: 'Alternative text' } : type === 'file' ? { showPreview: true } : {}) } }
    const paragraph: DocumentBlock = { id: 'media', type: 'paragraph', props: { textAlignment: 'left' }, content: [] }
    const expected = { ...paragraph, props: { textColor: 'red', future: original.props!.future, textAlignment: 'left' } }
    assert.deepEqual(fromEditorBlocks([paragraph], [original])[0], expected)
    const archive = new DocumentBlockArchive([original]), conversion = new DocumentBlockConversion(archive)
    assert.deepEqual(conversion.convert([paragraph])[0], expected)
    const restored = conversion.convert([original])[0]!
    assert.equal(restored.props!.url, original.props!.url); assert.equal(restored.props!.name, original.props!.name)
    assert.deepEqual(restored.props!.future, original.props!.future)
    assert.ok(archive.attachments().references.some(row => row.path === assetPath('original.png')), 'in-session undo still protects the previous media')
  }
})

function fixture() {
  const original: DocumentBlock[] = [{ id: 'parent', type: 'paragraph', props: { futureParent: 'retained' }, content: text('Parent'), children: [
    { id: 'child', type: 'image', props: { url: asset('original.png'), future: { reference: asset('provider.bin') } } },
  ] }, { id: 'table', type: 'table' }, { id: 'opaque', type: 'future.chart', props: { exact: [null, true, 42], source: asset('chart.bin') }, content: { expression: 'x + y' } }]
  // Match upstream output: unknown schema props are absent, while optional
  // table/media fields and array entries may still be undefined before JSON.
  const input = [{ id: 'parent', type: 'paragraph', props: { textAlignment: 'left' }, content: text('Parent'), children: [
    { id: 'child', type: 'image', props: { url: asset('original.png'), caption: undefined }, content: undefined, children: [] },
  ] }, { id: 'table', type: 'table', props: {}, children: [], content: { type: 'tableContent', columnWidths: [undefined, 120], headerRows: undefined,
    rows: [{ cells: [{ type: 'tableCell', content: text('Cell'), props: { textAlignment: 'left', optional: undefined } }] }] } },
  { id: 'opaque', type: preservedType, props: { payload: JSON.stringify(original[2]) }, content: undefined, children: [] }] as unknown as DocumentBlock[]
  const archive = new DocumentBlockArchive(original), conversion = new DocumentBlockConversion(archive)
  const convert = (blocks: DocumentBlock[]) => {
    const expected = fromEditorBlocks(blocks, archive.values()), result = conversion.convert(blocks)
    assert.deepEqual(result, expected, 'incremental conversion retains the existing full-conversion semantics')
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result, 'the original RPC receives JSON-only data')
    return result
  }
  return { original, input, archive, convert }
}

test('native editing and undo retain source omissions, original inline content and opaque fields', () => {
  const original: DocumentBlock[] = [{ id: 'text', type: 'paragraph', content: [{ type: 'text', text: 'Writing' }], provider: 'retained' } as DocumentBlock,
    { id: 'image', type: 'image', props: { url: asset('original.png'), future: { retained: true } } }]
  const rendered: DocumentBlock[] = [{ id: 'text', type: 'paragraph', props: { textAlignment: 'left', textColor: 'default' }, content: [{ type: 'text', text: 'Writing', styles: {} }] },
    { id: 'image', type: 'image', props: { url: asset('original.png'), caption: '', textAlignment: 'left' } }]
  const archive = new DocumentBlockArchive(original), conversion = new DocumentBlockConversion(archive)
  conversion.prime(rendered, original)
  assert.deepEqual(conversion.convert(rendered), original)
  const changed = [{ ...rendered[0]!, props: { ...rendered[0]!.props, textColor: 'red' }, content: text('New writing') }, rendered[1]!]
  const edited = conversion.convert(changed)
  assert.equal(edited[0]!.props!.textColor, 'red'); assert.equal((edited[0] as any).provider, 'retained')
  assert.deepEqual(edited[1], original[1])
  assert.deepEqual(conversion.convert(structuredClone(rendered)), original)
  // A source update can explicitly supply a default and invisible metadata.
  const outside = [{ ...original[0]!, props: { textColor: 'default', external: 'new' } }, original[1]!]
  archive.remember(outside); conversion.prime(rendered, outside)
  assert.deepEqual(conversion.convert(structuredClone(rendered)), outside)
})

test('incremental editing shares unchanged blocks while preserving rich, optional and opaque data', () => {
  const f = fixture(), first = f.convert(f.input)
  assert.equal(first[0]!.props!.futureParent, 'retained')
  assert.deepEqual(first[0]!.children![0]!.props!.future, { reference: asset('provider.bin') })
  assert.deepEqual(first[2], f.original[2])
  const edited = [{ ...f.input[0]!, content: text('Changed parent') }, ...f.input.slice(1)]
  const second = f.convert(edited)
  assert.notEqual(second[0], first[0]); assert.equal(second[0]!.children![0], first[0]!.children![0])
  assert.equal(second[1], first[1]); assert.equal(second[2], first[2])
  const third = f.convert(edited)
  assert.ok(third.every((block, index) => block === second[index]))
  assert.deepEqual(first[0]!.content, text('Parent'), 'an earlier snapshot remains unchanged')
})

test('outside descendant metadata changes and removal invalidate cached ancestors without changing the editor node', () => {
  const f = fixture(), first = f.convert(f.input), child = first[0]!.children![0]!
  f.archive.remember([{ ...child, props: { ...child.props, future: { reference: asset('new-provider.bin'), version: 2 } } }])
  const second = f.convert(f.input)
  assert.notEqual(second[0], first[0]); assert.notEqual(second[0]!.children![0], child)
  assert.deepEqual(second[0]!.children![0]!.props!.future, { reference: asset('new-provider.bin'), version: 2 })
  assert.equal(second[1], first[1]); assert.equal(second[2], first[2])
  f.archive.remember([{ ...second[0]!.children![0]!, props: { url: asset('original.png') } }])
  const third = f.convert(f.input)
  assert.equal(third[0]!.children![0]!.props!.future, undefined)
  assert.deepEqual(new Set(f.archive.attachments().references.map(ref => ref.path)), new Set([
    'original.png', 'provider.bin', 'new-provider.bin', 'chart.bin',
  ].map(assetPath)), 'old provider attachments remain protected for undo')
})

test('deletion, undo, reorder and duplicate redo retain payloads and both generations of media', () => {
  const f = fixture(), first = f.convert(f.input)
  const replaced = [{ ...f.input[0]!, children: [{ ...f.input[0]!.children![0]!, props: { url: asset('replacement.png') } }] }, ...f.input.slice(1)]
  assert.equal(f.convert(replaced)[0]!.children![0]!.props!.url, asset('replacement.png'))
  const removed = [{ ...replaced[0]!, children: [] }, f.input[1]!]
  assert.deepEqual(f.convert(removed)[0]!.children, [])
  const undo = f.convert(f.input)
  assert.equal(undo[0]!.children![0]!.props!.url, asset('original.png'))
  assert.deepEqual(undo[2], first[2])
  const duplicated = { ...f.input[2]!, id: 'duplicate' }
  const copy = f.convert([duplicated, ...f.input])
  assert.deepEqual(copy[0], { ...f.original[2], id: 'duplicate' })
  f.convert(f.input); const redo = f.convert([duplicated, ...f.input])
  assert.deepEqual(redo[0], copy[0])
  f.convert([])
  const references = f.archive.attachments()
  assert.equal(references.error, undefined)
  assert.ok(references.references.some(ref => ref.path === assetPath('original.png')))
  assert.ok(references.references.some(ref => ref.path === assetPath('replacement.png')))
  assert.deepEqual(new Set(references.references.find(ref => ref.path === assetPath('chart.bin'))!.blockIds), new Set(['opaque', 'duplicate']))
})
