import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Text } from '@codemirror/state'
import { history, undo, redo } from '@codemirror/commands'
import { languageSupport } from '../src/client/languages.js'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'
import { markdownEmbedTarget, markdownEmbedEdit } from '../src/client/markdown-embed-edit.js'
import { markdownLinkTarget } from '../src/client/markdown-link-edit.js'
import { markdownReferences } from '../src/shared/markdown-links.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'

function create(raw: string, selected: string, empty = false) {
  const text = normalizedSource(raw), from = text.indexOf(selected)
  assert.ok(from >= 0)
  return EditorState.create({ doc: Text.of(text.split('\n')), selection: { anchor: from, head: empty ? from : from + selected.length },
    extensions: [languageSupport('note.md', 'markdown'), sourceText(raw), history()] })
}
const value = { label: 'Source', href: './source.md#section', wiki: false }
test('indented slash receipts consume their complete request while retaining exact undo', () => {
  for (const raw of ['  /embed  ', '\ufeff  /embed  ', '>   /embed  ']) {
    let state = create(raw, '/embed')
    const from = raw.startsWith('>') ? raw.indexOf('/') : Number(raw.startsWith('\ufeff'))
    const target = markdownEmbedTarget(state, undefined, { from, to: raw.length, text: raw.slice(from) })
    state = state.update(markdownEmbedEdit(state, target, value)).state
    const text = fileText(state), refs = markdownReferences(text)
    assert.equal(refs.length, 1); assert.equal(refs[0]!.sourceText, '![Source](<./source.md#section>)')
    assert.ok(!text.includes('/embed')); assert.ok(text.startsWith(raw.startsWith('>') ? '>   !' : (raw.startsWith('\ufeff') ? '\ufeff!' : '!')))
    assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw)
  }
})
test('new document embeds retain exact source boundaries, continued typing, undo and redo', () => {
  for (const raw of ['\ufeff/embed', '\ufeffBefore\r\n/embed\nAfter\r\n', 'Before\r\n\n/embed\r\n\nAfter\n']) {
    let state = create(raw, '/embed'), from = state.selection.main.from
    const target = markdownEmbedTarget(state, undefined, { from, to: from + 6, text: '/embed' })
    state = state.update(markdownEmbedEdit(state, target, value)).state
    const inserted = fileText(state), references = markdownReferences(inserted)
    assert.equal(references.length, 1); assert.equal(references[0]!.href, value.href); assert.equal(references[0]!.embed, true)
    assert.ok(inserted.includes('![Source](<./source.md#section>)'))
    const at = state.selection.main.head; assert.equal(state.doc.sliceString(at - 2, at), '\n\n')
    assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), raw)
    assert.ok(redo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), inserted)
    state = state.update({ changes: { from: at, insert: 'Continued' } }).state
    assert.equal(markdownReferences(fileText(state))[0]!.sourceText, '![Source](<./source.md#section>)')
    if (raw.includes('After')) assert.ok(fileText(state).endsWith('ContinuedAfter' + (raw.endsWith('\r\n') ? '\r\n' : '\n')))
  }
})
test('nested slash embeds preserve list and quote containers and leave a continuing paragraph', () => {
  for (const prefix of ['> ', '- ', '> - ', '1. > ']) {
    let state = create(prefix + '/embed', '/embed'), from = state.selection.main.from
    const target = markdownEmbedTarget(state, undefined, { from, to: from + 6, text: '/embed' })
    state = state.update(markdownEmbedEdit(state, target, value)).state
    const raw = fileText(state); assert.ok(raw.startsWith(prefix + '![Source]')); assert.equal(markdownReferences(raw).length, 1)
    const at = state.selection.main.head
    state = state.update({ changes: { from: at, insert: 'Continue inside' } }).state
    assert.ok(fileText(state).endsWith('Continue inside')); assert.equal(markdownReferences(fileText(state)).length, 1)
    assert.ok(undo({ state, dispatch: tr => { state = tr.state } }))
    assert.ok(undo({ state, dispatch: tr => { state = tr.state } })); assert.equal(fileText(state), prefix + '/embed')
  }
})
test('authored embeds retain no-op bytes, rich aliases, escaped brackets, titles and occurrence independence', () => {
  const examples = [
    ['![[old.md|**Rich** &amp; soft]]', '**Rich**'],
    ['![a \\[bracket\\]](old.md  \'original title\')', 'bracket'],
    ['![multiline\r\nlabel](old.md "Original")', 'multiline'],
    ['![label][shared]\n\n![peer][shared]\n\n[shared]: old.md "Keep"', 'label'],
  ]
  for (const [authored, selected] of examples) {
    const raw = '\ufeffBefore\r\n\n' + authored! + '\n\nAfter\r\n', initial = create(raw, selected!)
    const target = markdownEmbedTarget(initial)
    assert.throws(() => markdownLinkTarget(initial), /within one passage/)
    assert.equal(fileText(initial.update(markdownEmbedEdit(initial, target, { ...target })).state), raw)
    const changed = initial.update(markdownEmbedEdit(initial, target, { ...target, href: 'next.md' })).state
    const refs = markdownReferences(fileText(changed)); assert.equal(refs[0]!.href, 'next.md'); assert.equal(refs[0]!.embed, true)
    if (authored!.includes('[shared]')) { assert.equal(refs[1]!.href, 'old.md'); assert.ok(fileText(changed).includes('[shared]: old.md "Keep"')) }
    else assert.ok(fileText(changed).includes(target.wiki ? '**Rich** &amp; soft' : authored!.slice(0, authored!.indexOf(']('))))
    let removed = changed.update(markdownEmbedEdit(changed, markdownEmbedTarget(changed, changed.doc.toString().indexOf('!')), { ...target, remove: true })).state
    assert.equal(markdownReferences(fileText(removed)).length, refs.length - 1)
    assert.ok(undo({ state: removed, dispatch: tr => { removed = tr.state } })); assert.equal(fileText(removed), fileText(changed))
  }
})
test('unsafe insertion locations, media, changed targets, external destinations and size limits are refused', () => {
  for (const raw of ['Text /embed', '```md\n/embed\n```', '---\nkey: /embed\n---', '![picture](photo.png)', '$$\n/embed\n$$']) {
    const selected = raw.includes('/embed') ? '/embed' : 'picture', state = create(raw, selected)
    assert.throws(() => markdownEmbedTarget(state), /empty line|document embed/)
  }
  const state = create('![a](source.md)', 'a'), target = markdownEmbedTarget(state)
  for (const href of ['https://example.com/doc.md', 'javascript:alert(1)', '/absolute.md', 'photo.png', ''])
    assert.throws(() => markdownEmbedEdit(state, target, { ...value, href }), /local document/)
  assert.throws(() => markdownEmbedEdit(state.update({ changes: { from: 0, insert: 'Changed ' } }).state, target, value), /changed|within one passage/)
  assert.throws(() => markdownEmbedEdit(state, target, { ...value, label: '界'.repeat(400000) }), /1 MiB/)
  const locked = EditorState.create({ doc: state.doc, extensions: [EditorState.readOnly.of(true)] })
  assert.throws(() => markdownEmbedEdit(locked, target, value), /Switch to editing/)
})

async function fixture(t: test.TestContext) {
  const raw = '\ufeff# Owner\r\n\r\n/embed\n', from = normalizedSource(raw).indexOf('/embed'), path = 'owner.md'
  let disk = { text: raw, version: '1' }, writes = 0
  const request = (async (method, args) => {
    if (method === 'open') return { path, ...disk }
    if (method === 'files.observe') return []
    if (method === 'save') { assert.equal(args!.version, disk.version); disk = { text: String(args!.text), version: String(++writes + 1) }; return { version: disk.version } }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { fileSync: true, name: 'embeds', workspaceId: crypto.randomUUID(), root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave: true } } }
  const editor = new EditorController(info, request, () => {}, { path, text: raw, base: raw, version: '1', anchor: from, head: from + 6, eol: '\r\n' })
  t.after(() => editor.dispose())
  return { editor, raw, disk: () => disk.text, capture: () => editor.captureMarkdownEmbed(undefined, { from, to: from + 6, text: '/embed' }), outside: () => { disk = { text: raw + 'Outside', version: 'outside' } } }
}
test('primary controller keeps original autosave and exact undo, refusing stale selection/source and withdrawn owners', async t => {
  const f = await fixture(t)
  await f.editor.applyMarkdownEmbed(f.capture(), value); await f.editor.flushAll()
  assert.equal(markdownReferences(f.disk())[0]!.href, value.href)
  f.editor.undo(); await f.editor.flushAll(); assert.equal(f.disk(), f.raw)
  const capture = f.capture()
  const internal = f.editor as unknown as { dispatch(spec: { selection: { anchor: number } }): void }
  internal.dispatch({ selection: { anchor: 0 } }); await assert.rejects(f.editor.applyMarkdownEmbed(capture, value), /changed/)
  f.outside(); await assert.rejects(f.editor.applyMarkdownEmbed(f.capture(), value), /changed/)
  f.editor.dispose(); await assert.rejects(f.editor.applyMarkdownEmbed(capture, value), /no longer enabled/)
})

test('private preview links check the exact draft before and after reads without publishing or navigation from stale owners', async t => {
  const original = '# Original\n\nSelected paragraph.\n', paths: string[] = [], requests: string[] = [], failures: string[] = []
  let resolve: (() => void) | undefined
  const request = (async (method) => {
    requests.push(method)
    if (method === 'open') return { path: 'owner.md', text: original, version: '1' }
    if (method === 'library.resolveLink') {
      await new Promise<void>(done => { resolve = done })
      return { documentId: 'target', blockId: 'nested', summary: { id: 'target', path: 'target.md', title: 'Target' } }
    }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { name: 'private-preview', workspaceId: crypto.randomUUID(), root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { autoSave: false, fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2 } } }
  const from = original.indexOf('Selected paragraph.')
  const editor = new EditorController(info, request, () => {}, { path: 'owner.md', text: original, base: original, version: '1', anchor: from, head: from + 19, eol: '\n' })
  t.after(() => editor.dispose())
  editor.navigateLinks(async target => { paths.push(target.summary.path) }, error => failures.push(error))
  const initial = editor.beginMarkdownComment(editor.getSnapshot().documentId, 0, { body: [{ id: crypto.randomUUID(), type: 'paragraph', content: [] }] })
  let draft = editor.keepMarkdownCommentDraft({ ...initial, replacement: '![Reference](source.md)' }, initial)
  const input = { from: 'source.md', href: 'target.md#nested' }
  let pending = editor.followReferenceLink(input, draft); resolve!(); await pending
  assert.deepEqual(paths, ['target.md'])
  pending = editor.followReferenceLink(input, draft)
  const stale = draft; draft = editor.keepMarkdownCommentDraft({ ...draft, replacement: 'Changed private text' }, draft)
  resolve!(); await pending; assert.deepEqual(paths, ['target.md'])
  const reads = requests.length; await editor.followReferenceLink(input, stale); assert.equal(requests.length, reads)
  assert.match(failures.at(-1)!, /document changed/)
  assert.equal(editor.getSnapshot().text, original); assert.ok(!requests.includes('save'))
  pending = editor.followReferenceLink(input, draft); editor.dispose(); resolve!(); await pending
  assert.deepEqual(paths, ['target.md'])
})
