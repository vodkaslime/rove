import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Text } from '@codemirror/state'
import { history, undo, redo } from '@codemirror/commands'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'
import { markdownImageTarget, markdownImageEdit, markdownImageAttachment, resizedMarkdownImage } from '../src/client/markdown-image-edit.js'
import { validateSourceAttachments } from '../src/shared/source-attachments.js'
import { markdownResources } from '../src/shared/markdown-resources.js'
import { markdownImagePresentation } from '../src/shared/markdown-image-presentation.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'

function create(raw: string) { return EditorState.create({ doc: Text.of(normalizedSource(raw).split('\n')), extensions: [history(), sourceText(raw)] }) }
const value = { alt: 'A [diagram] | 中文', title: 'A "caption" & <text> | label', width: 240, height: 120 }
const examples = [
  '![Original](media/picture.png \'Old caption\')',
  '![Imported](../Notes/assets/' + 'a'.repeat(64) + '/picture.png)',
  '![[../Library/My notes/assets/' + 'b'.repeat(64) + '/图.png|180x90]]',
  '![Original][shared]\n\n![Peer][shared]\n\n[shared]: media/picture.png "Shared caption"',
  '![[media/图 % (one).png|180x90]]',
  '> - ![Original](media/picture.png)',
  '[![Original](media/picture.png)](https://example.com)',
  '| Image | Neighbor |\n| --- | --- |\n| ![Original](media/picture.png) | **Keep** |',
  '| Image | Neighbor |\n| --- | --- |\n| ![[media/picture.png\\|180]] | **Keep** |',
  '> ![Multiple\n> lines](media/picture.png "A\n> caption")',
]
test('image presentation reads Obsidian dimensions without interpreting invalid suffixes', () => {
  assert.deepEqual(markdownImagePresentation('Diagram|320x160', 'Caption'), { alt: 'Diagram', title: 'Caption', width: 320, height: 160 })
  for (const alt of ['Diagram|0', 'Diagram|4097', 'Diagram|20x0', 'Diagram|20x9000', 'Diagram|20px']) assert.equal(markdownImagePresentation(alt).alt, alt)
  assert.deepEqual(markdownImagePresentation('|1'), { alt: '', title: undefined, width: 1 })
})
test('new image files replace one occurrence across inline, reference, Wiki, nested, linked and multiline table contexts', () => {
  for (const image of examples) {
    const raw = '\ufeffBefore\r\n\n' + image.replaceAll('\n', '\r\n') + '\n\nAfter\r\n'; let state = create(raw)
    const target = markdownImageTarget(state, 'docs/writing.md', state.doc.toString().indexOf('!'))
    const pending = markdownImageAttachment(state, target, value)
    assert.ok(validateSourceAttachments([{ id: crypto.randomUUID(), name: 'new picture.png', mediaType: 'image/png', at: pending.replace.to, ...pending }], state.doc.length))
    state = state.update(markdownImageEdit(state, target, value, 'Notes/assets/' + 'a'.repeat(64) + '/new picture.png')).state
    const saved = fileText(state), resources = markdownResources('docs/writing.md', saved)
    assert.equal(resources[0]!.path, 'Notes/assets/' + 'a'.repeat(64) + '/new picture.png')
    assert.deepEqual({ alt: resources[0]!.alt, title: resources[0]!.title, width: resources[0]!.width, height: resources[0]!.height }, value)
    if (image.includes('[shared]')) { assert.ok(saved.includes('![Peer][shared]')); assert.equal(resources[1]!.path, 'docs/media/picture.png') }
    if (image.includes('Neighbor')) { assert.equal(saved.split('\n').length, raw.split('\n').length); assert.ok(saved.includes('| **Keep** |')) }
    assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw)
    assert.ok(redo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), saved)
  }
})
test('unchanged image controls preserve exact inline, reference, Wiki, nested and table syntax', () => {
  for (const image of examples) {
    const raw = '\ufeffBefore\r\n\n' + image.replaceAll('\n', '\r\n') + '\n\nAfter\r\n', state = create(raw)
    const at = state.doc.toString().indexOf('!'), target = markdownImageTarget(state, 'writing.md', at)
    const next = state.update(markdownImageEdit(state, target, target.resource))
    assert.equal(next.docChanged, false); assert.equal(fileText(next.state), raw)
  }
})
test('details change only one occurrence and preserve exact source in one undo and redo', () => {
  for (const image of examples) {
    const raw = '\ufeffBefore\r\n\n' + image.replaceAll('\n', '\r\n') + '\n\nAfter\r\n'; let state = create(raw)
    const target = markdownImageTarget(state, 'writing.md', state.doc.toString().indexOf('!')), before = markdownResources('writing.md', state.doc.toString())
    state = state.update(markdownImageEdit(state, target, value)).state
    const changed = fileText(state), resources = markdownResources('writing.md', changed)
    assert.equal(resources.length, before.length); assert.equal(resources[0]!.path, before[0]!.path)
    assert.deepEqual({ alt: resources[0]!.alt, title: resources[0]!.title, width: resources[0]!.width, height: resources[0]!.height }, value)
    if (image.includes('[shared]')) { assert.ok(changed.includes('![Peer][shared]')); assert.ok(changed.includes('[shared]: media/picture.png "Shared caption"')); assert.equal(resources[1]!.title, 'Shared caption') }
    if (image.includes('Neighbor')) { assert.ok(changed.includes('| **Keep** |')); assert.equal(changed.split('\n').length, raw.split('\n').length) }
    if (image.startsWith('[!')) assert.ok(changed.includes('](https://example.com)'))
    assert.ok(changed.startsWith('\ufeffBefore\r\n\n')); assert.ok(changed.endsWith('\n\nAfter\r\n'))
    assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw)
    assert.ok(redo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), changed)
  }
})
test('Wiki resizing stays Wiki syntax, resets sizing and converts descriptive edits without changing a literal path or fragment', () => {
  let state = create('![[media/图 % (one).svg#shape|180x90]]'), target = markdownImageTarget(state, 'writing.md', 0)
  state = state.update(markdownImageEdit(state, target, resizedMarkdownImage(target.resource, 240))).state
  assert.equal(fileText(state), '![[media/图 % (one).svg#shape|240x120]]')
  target = markdownImageTarget(state, 'writing.md', 0)
  state = state.update(markdownImageEdit(state, target, { alt: target.resource.alt })).state
  assert.equal(fileText(state), '![[media/图 % (one).svg#shape]]')
  target = markdownImageTarget(state, 'writing.md', 0)
  state = state.update(markdownImageEdit(state, target, { alt: 'A shape', title: 'Caption', width: 80 })).state
  const resource = markdownResources('writing.md', fileText(state))[0]!
  assert.equal(resource.path, 'media/图 % (one).svg'); assert.equal(resource.fragment, 'shape'); assert.equal(resource.width, 80); assert.equal(resource.alt, 'A shape')
})
test('read-only, invalid dimensions, ambiguous labels and stale reference definitions refuse image edits', () => {
  const state = create('![Original][shared]\n\n[shared]: media/picture.png'), target = markdownImageTarget(state, 'writing.md', 0)
  const changed = state.update({ changes: { from: state.doc.length, insert: ' "Changed"' } }).state
  assert.throws(() => markdownImageEdit(changed, target, value), /image changed/)
  const reading = state.update({ effects: [] }).state
  const frozen = EditorState.create({ doc: reading.doc, extensions: [sourceText(fileText(reading)), EditorState.readOnly.of(true)] })
  assert.throws(() => markdownImageEdit(frozen, target, value), /Switch to editing/)
  for (const size of [0, 4097, 2.5, NaN]) assert.throws(() => markdownImageEdit(state, target, { ...value, width: size }), /dimensions/)
  assert.throws(() => markdownImageEdit(state, target, { alt: 'Image', height: 100 }), /dimensions/)
  assert.throws(() => markdownImageEdit(state, target, { alt: 'literal|320' }), /meaning/)
  assert.throws(() => markdownImageEdit(state, target, { alt: 'null\0byte' }), /null bytes/)
  for (const source of ['![Audio](sound.wav)', '![[note.md]]', '`![Literal](picture.png)`', '---\nimage: "![Metadata](picture.png)"\n---\nText'])
    assert.throws(() => markdownImageTarget(create(source), 'writing.md', source.indexOf('!')), /Markdown image/)
})
test('decorative images, resetting dimensions and ordinary writing carets retain their meaning', () => {
  let state = create('Before ![Image|200x100](picture.png "Caption") after'), target = markdownImageTarget(state, 'writing.md', 7)
  state = state.update({ selection: { anchor: state.doc.length } }).state
  state = state.update(markdownImageEdit(state, target, { alt: '' })).state
  assert.equal(state.selection.main.head, state.doc.length)
  const image = markdownResources('writing.md', fileText(state))[0]!
  assert.equal(image.alt, ''); assert.equal(image.title, undefined); assert.equal(image.width, undefined); assert.equal(image.height, undefined)
})
test('multiline image descriptions and captions retain their decoded meaning while sizing stays on one source line', () => {
  const raw = '> ![Multiple\r\n> lines](picture.png "First\r\n> second")\n'
  let state = create(raw), target = markdownImageTarget(state, 'writing.md', 2)
  const value = { alt: target.resource.alt, title: target.resource.title, width: 220 }
  state = state.update(markdownImageEdit(state, target, value)).state
  const resource = markdownResources('writing.md', state.doc.toString())[0]!
  assert.equal(resource.alt, value.alt); assert.equal(resource.title, value.title); assert.equal(resource.width, 220)
  assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw)
})

function fixture(t: test.TestContext, autoSave = true) {
  const storage = new Map<string, string>(), original = '\ufeff# Image\r\n\n![Original](picture.png)\n'
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  let disk = { text: original, version: '1' }, writes = 0
  const request = (async (method, args) => {
    if (method === 'open') return { ...disk, path: 'writing.md' }
    if (method === 'files.observe') return []
    if (method === 'save') { assert.equal(args!.version, disk.version); disk = { text: String(args!.text), version: String(++writes + 1) }; return { version: disk.version } }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { fileSync: true, name: 'images', workspaceId: 'image-authoring', root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { autoSave, fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }
  const editor = new EditorController(info, request, () => {})
  t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  return { editor, original, disk: () => disk.text, writes: () => writes, outside: () => { disk = { text: original + 'Outside\n', version: 'outside' } } }
}
test('image controls use original autosave, exact history and manual-save preferences', async t => {
  for (const autoSave of [true, false]) {
    const f = fixture(t, autoSave); await f.editor.open('writing.md')
    const target = f.editor.captureMarkdownImage(f.editor.getSnapshot().text.indexOf('!'))
    await f.editor.applyMarkdownImage(target, value)
    if (autoSave) await f.editor.flushAll()
    else { await new Promise(resolve => setTimeout(resolve, 450)); assert.equal(f.disk(), f.original); assert.equal(f.writes(), 0); await f.editor.save() }
    const saved = f.disk(); assert.equal(markdownResources('writing.md', saved)[0]!.width, 240)
    f.editor.undo(); await f.editor.save(); assert.equal(f.disk(), f.original)
    f.editor.redo(); await f.editor.save(); assert.equal(f.disk(), saved)
  }
})
test('captured image forms refuse changed cursors, outside files and stopped owners', async t => {
  const f = fixture(t); await f.editor.open('writing.md')
  const target = f.editor.captureMarkdownImage(f.editor.getSnapshot().text.indexOf('!'))
  f.editor['dispatch']({ selection: { anchor: 2 } }); await assert.rejects(f.editor.applyMarkdownImage(target, value), /image changed/)
  f.outside(); await assert.rejects(f.editor.applyMarkdownImage(f.editor.captureMarkdownImage(f.editor.getSnapshot().text.indexOf('!')), value), /changed/)
  assert.equal(f.writes(), 0); f.editor.dispose(); await assert.rejects(f.editor.applyMarkdownImage(target, value), /no longer enabled/)
})
