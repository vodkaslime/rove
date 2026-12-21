import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Text } from '@codemirror/state'
import { history, undo, redo } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { ensureSyntaxTree } from '@codemirror/language'
import { markdownImageTarget, markdownImageEdit, markdownImageAttachment } from '../src/client/markdown-image-edit.js'
import { markdownMediaResources, markdownResources, markdownAttachmentReferences } from '../src/shared/markdown-resources.js'
import { validateSourceAttachments } from '../src/shared/source-attachments.js'
import { MarkdownMediaIndex } from '../src/client/markdown-media-index.js'
import { fileText, sourceText, normalizedSource } from '../src/client/source-text.js'

const create = (raw: string) => EditorState.create({ doc: Text.of(normalizedSource(raw).split('\n')), extensions: [history(), sourceText(raw), markdown()] })
const href = 'https://images.example/picture?size=2&format=png#view'
const examples = [
  '![Description|160x80](<' + href + '> "Caption")',
  '![Description][shared]\n\n![Peer][shared]\n\n[shared]: <' + href + '> "Caption"',
  '[![Description](' + href + ')](https://example.com/keep)',
  '> - ![Description](' + href + ')',
  '| Image | Neighbor |\n| --- | --- |\n| ![Description\\|160x80](' + href + ') | **Keep** |',
  '> ![Multiple\n> lines](<' + href + '> "Caption")',
]
for (const [index, image] of examples.entries()) test(`remote occurrence ${index + 1} retains source, shared references, details and one replacement undo`, () => {
  const raw = '\ufeffBefore\r\n\n' + image.replaceAll('\n', '\r\n') + '\n\nAfter\r\n'
  let state = create(raw), target = markdownImageTarget(state, 'docs/writing.md', state.doc.toString().indexOf('!'))
  assert.equal(target.resource.remote, true); assert.equal(target.resource.path, undefined)
  assert.deepEqual(markdownResources('docs/writing.md', raw), [])
  assert.deepEqual(markdownAttachmentReferences('docs/writing.md', raw), [])
  assert.equal(state.update(markdownImageEdit(state, target, target.resource)).docChanged, false)
  const value = { alt: 'A [picture] | 中文', title: 'Caption & "detail"', width: 240, height: 120 }
  state = state.update(markdownImageEdit(state, target, value)).state
  const described = markdownMediaResources('docs/writing.md', state.doc.toString())[0]!
  assert.equal(described.href, href); assert.equal(described.remote, true); assert.equal(described.width, 240); assert.equal(described.alt, value.alt)
  assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw)
  target = markdownImageTarget(state, 'docs/writing.md', target.resource.from)
  const pending = markdownImageAttachment(state, target, value)
  const receipt = JSON.parse(JSON.stringify({ id: crypto.randomUUID(), name: 'picture.png', mediaType: 'image/png', at: pending.replace.to, ...pending }))
  assert.ok(validateSourceAttachments([receipt], state.doc.length)); assert.equal(receipt.image.previous.path, undefined)
  const path = 'Notes/assets/' + 'a'.repeat(64) + '/picture.png'
  state = state.update(markdownImageEdit(state, target, value, path)).state
  const saved = fileText(state), resources = markdownMediaResources('docs/writing.md', state.doc.toString())
  assert.equal(resources[0]!.path, path); assert.equal(resources[0]!.alt, value.alt); assert.equal(resources[0]!.height, 120)
  if (image.includes('[shared]')) { assert.ok(saved.includes('![Peer][shared]')); assert.equal(resources[1]!.href, href); assert.equal(resources[1]!.remote, true) }
  if (image.includes('Neighbor')) { assert.ok(saved.includes('| **Keep** |')); assert.equal(saved.split('\n').length, raw.split('\n').length) }
  if (image.startsWith('[!')) assert.ok(saved.includes('](https://example.com/keep)'))
  assert.equal(markdownAttachmentReferences('docs/writing.md', saved)[0]!.path, path)
  assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw)
  assert.ok(redo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), saved)
})

test('remote receipts cannot refer to unsupported, credential-bearing or missing destinations', () => {
  const state = create('![Remote](https://images.example/picture)'), target = markdownImageTarget(state, 'writing.md', 0)
  const pending = markdownImageAttachment(state, target, { alt: 'Remote' })
  const item = { id: crypto.randomUUID(), name: 'picture.png', mediaType: 'image/png', at: pending.replace.to, ...pending }
  for (const href of ['picture.png', 'file:///etc/passwd', 'data:image/png;base64,AA==', 'javascript:alert(1)', 'https://user:secret@example.com/picture', 'https://example.com/\0x']) {
    assert.equal(validateSourceAttachments([{ ...item, image: { ...item.image, previous: { href } } }], state.doc.length), false)
    if (href.includes(':') && !href.includes('\0')) assert.throws(() => markdownImageTarget(create('![Remote](<' + href + '>)'), 'writing.md', 0), /Markdown image/)
  }
})

test('changed remote reference definitions refuse stale details, and the original incremental index changes remote/local ownership', () => {
  let state = create('![Remote][shared]\n\n[shared]: https://images.example/picture.png')
  const target = markdownImageTarget(state, 'writing.md', 0), index = new MarkdownMediaIndex('writing.md')
  const inspect = () => { assert.ok(ensureSyntaxTree(state, state.doc.length, 2000)); state = state.update({}).state; index.update(state, 0); return index.image(state, 0, target.resource.to) }
  assert.equal(inspect()!.remote, true)
  const from = state.doc.toString().indexOf('https:')
  state = state.update({ changes: { from, to: state.doc.length, insert: 'media/picture.png' } }).state
  assert.equal(inspect()!.path, 'media/picture.png')
  assert.throws(() => markdownImageEdit(state, target, { alt: 'Stale' }), /image changed/)
  assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(inspect()!.remote, true)
})
