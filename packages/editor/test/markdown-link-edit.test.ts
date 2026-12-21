import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorSelection, EditorState, Text } from '@codemirror/state'
import { history, undo, redo } from '@codemirror/commands'
import { markdownLinkTarget, markdownLinkTransaction, type MarkdownLinkValue } from '../src/client/markdown-link-edit.js'
import { languageSupport } from '../src/client/languages.js'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'
import { markdownReferences } from '../src/shared/markdown-links.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'

function state(source: string, selected: string, caret = false) {
  const text = normalizedSource(source), from = text.indexOf(selected)
  assert.notEqual(from, -1)
  return EditorState.create({ doc: Text.of(text.split('\n')), selection: EditorSelection.range(from, caret ? from : from + selected.length),
    extensions: [languageSupport('note.md', 'auto'), sourceText(source), history()] })
}
function edit(source: string, selected: string, value: Partial<MarkdownLinkValue>, caret = false) {
  const current = state(source, selected, caret), target = markdownLinkTarget(current)
  return current.update(markdownLinkTransaction(current, target, { label: target.label, href: target.href, wiki: target.wiki, ...value })).state
}

test('insertion retains styled multiline labels and exact BOM/mixed endings through undo and redo', () => {
  const original = '\ufeff# Title\r\n\r\n**one\r\ntwo** and plain\nend\r\n'
  let current = edit(original, '**one\ntwo**', { href: './文档 name.md#section' })
  assert.equal(fileText(current), original.replace('**one\r\ntwo**', '[**one\r\ntwo**](<./文档%20name.md#section>)'))
  const written = fileText(current)
  assert.ok(undo({ state: current, dispatch: transaction => { current = transaction.state } })); assert.equal(fileText(current), original)
  assert.ok(redo({ state: current, dispatch: transaction => { current = transaction.state } })); assert.equal(fileText(current), written)
})
test('direct URL editing retains exact title, rich label and surrounding source', () => {
  const source = 'Before [**bold** and `code`](old.md  \'Original title\') after'
  assert.equal(fileText(edit(source, 'bold', { href: 'new.md' })), source.replace('old.md', '<new.md>'))
  assert.equal(fileText(edit(source, 'bold', { remove: true })), 'Before **bold** and `code` after')
  assert.equal(fileText(edit(source, 'bold', { remove: true, label: 'Unapplied text' })), 'Before **bold** and `code` after')
})
test('explicit, collapsed and shortcut references retarget only the selected occurrence', () => {
  for (const link of ['[label][ref]', '[ref][]', '[ref]']) {
    const source = `${link} and [other][ref]\n\n[ref]: original.md "Keep title"\n`
    const selected = link === '[label][ref]' ? 'label' : 'ref'
    const result = fileText(edit(source, selected, { href: 'next.md' }))
    assert.equal(result, source.replace(link, `[${selected}](<next.md> "Keep title")`))
    assert.deepEqual(markdownReferences(result).map(link => link.href), ['next.md', 'original.md'])
    assert.equal(fileText(edit(source, selected, { remove: true })), source.replace(link, selected))
  }
})
test('Wiki aliases retain their resolution model and can become explicit file or native links', () => {
  const source = 'See [[Old note|**label**]] and [[Old note]].'
  assert.equal(fileText(edit(source, '**label**', { href: 'New note' })), 'See [[New note|**label**]] and [[Old note]].')
  assert.equal(markdownLinkTarget(state(source, '**label**')).label, 'label')
  assert.equal(fileText(edit(source, '**label**', { href: '../new.md', wiki: false })), 'See [**label**](<../new.md>) and [[Old note]].')
  assert.equal(fileText(edit(source, '**label**', { remove: true })), 'See **label** and [[Old note]].')
  assert.throws(() => edit(source, '**label**', { href: 'Bad|alias' }), /Wiki links/)
})
test('table links create, retarget, convert and unlink without changing rich labels or neighboring cells', () => {
  const original = '\ufeff# Table\r\n\n| Name | Value |\r\n| --- | --- |\n| **Bold** and *soft* and ~~old~~ | untouched |\r\n'
  const rich = '**Bold** and *soft* and ~~old~~'
  const linked = original.replace(rich, '[[./Target.md#Details\\|' + rich + ']]')
  let current = edit(original, rich, { href: './Target.md#Details', wiki: true })
  assert.equal(fileText(current), linked)
  assert.deepEqual(markdownReferences(fileText(current)).map(link => [link.href, link.wiki]), [['./Target.md#Details', true]])
  const target = markdownLinkTarget(current)
  assert.equal(target.label, 'Bold and soft and old')
  assert.equal(fileText(edit(linked, 'Bold', { href: '../Other.md' })), linked.replace('./Target.md#Details', '../Other.md'))
  const ordinary = original.replace(rich, '[' + rich + '](<./Target.md#Details>)')
  assert.equal(fileText(edit(linked, 'Bold', { wiki: false })), ordinary)
  assert.equal(fileText(edit(ordinary, 'Bold', { wiki: true })), linked)
  assert.equal(fileText(edit(linked, 'Bold', { remove: true })), original)
  assert.ok(undo({ state: current, dispatch: transaction => { current = transaction.state } })); assert.equal(fileText(current), original)
  assert.ok(redo({ state: current, dispatch: transaction => { current = transaction.state } })); assert.equal(fileText(current), linked)
})
test('unaliased Wiki links in cells gain escaped aliases and preserve authored source on no-op', () => {
  const original = '| Link | Other |\n| --- | --- |\n| [[Old note]] | unchanged |\n'
  assert.equal(fileText(edit(original, 'Old note', {})), original)
  assert.equal(fileText(edit(original, 'Old note', { href: 'New note' })), original.replace('[[Old note]]', '[[New note\\|Old note]]'))
  assert.equal(fileText(edit(original, 'Old note', { wiki: false })), original.replace('[[Old note]]', '[Old note](<Old%20note>)'))
})
test('Wiki label fields expose display text and treat typed formatting as literal text', () => {
  const original = '| Link |\n| --- |\n| [[./A.md\\|**Bold** &amp; *soft*]] |\n'
  assert.equal(markdownLinkTarget(state(original, 'Bold')).label, 'Bold & soft')
  assert.equal(fileText(edit(original, 'Bold', {})), original)
  assert.equal(fileText(edit(original, 'Bold', { label: '*literal*' })), original.replace('**Bold** &amp; *soft*', '\\*literal\\*'))
  assert.equal(fileText(edit('Before **rich** after', '**rich**', { href: './A.md', wiki: true })), 'Before [[./A.md|**rich**]] after')
  assert.equal(fileText(edit('[**rich**][id]\n\n[id]: ./A.md', 'rich', { wiki: true })), '[[./A.md|**rich**]]\n\n[id]: ./A.md')
})
test('Wiki conversion refuses unsupported aliases and cross-cell selections without changing the source', () => {
  for (const label of ['`code`', 'first<br>last', 'first\\|last']) {
    const original = `| Name | Value |\n| --- | --- |\n| [${label}](./A.md) | untouched |\n`
    assert.throws(() => edit(original, label, { wiki: true }), /Select text|Wiki links/)
  }
  assert.throws(() => edit('| A | B |\n| --- | --- |\n| one | two |', 'one | two', { href: './A.md', wiki: true }), /Select text/)
})
test('label editing escapes literal syntax and URL escaping preserves entities and parentheses', () => {
  const result = fileText(edit('[old](before)', 'old', { label: 'A [literal] & text', href: 'https://example.com/a(b)?x=&copy;&v=1' }))
  assert.equal(result, '[A \\[literal\\] \\& text](<https://example.com/a(b)?x=&amp;copy;&amp;v=1>)')
  assert.equal(markdownReferences(result)[0]?.href, 'https://example.com/a(b)?x=&copy;&v=1')
})
test('caret insertion, empty labels and autolink editing remain usable', () => {
  assert.equal(fileText(edit('A paragraph', 'paragraph', { href: 'https://example.com', label: 'Visit' }, true)), 'A [Visit](<https://example.com>)paragraph')
  assert.equal(fileText(edit('\n\n', '', { href: 'next.md', label: 'Next' }, true)), '[Next](<next.md>)\n\n')
  assert.equal(fileText(edit('[](/old)', '[]', { href: '/new', label: 'Name' }, true)), '[Name](</new>)')
  assert.equal(fileText(edit('<https://example.com>', 'example', { href: 'https://next.example' }, true)), '[https\\:\\/\\/example\\.com](<https://next.example>)')
  assert.equal(fileText(edit('Before prose', 'Before', { href: 'https://example.com' }, true)), '[https\\:\\/\\/example\\.com](<https://example.com>)Before prose')
  for (const text of ['# heading', '- item', '1. item', '---']) {
    const current = state('Before ' + text + ' after', text)
    assert.equal(markdownLinkTarget(current).label, text)
  }
})
test('unlinking URL-shaped labels removes implicit links while retaining their prose and styles', () => {
  for (const [label, expected] of [['https://www.example.com', 'https\\://www.example.com'], ['**www.example.com**', '**www\\.example.com**'], ['user@example.com', 'user\\@example.com']]) {
    const original = `Before [${label}](other.md) after\r\n`
    let result = edit(original, label!, { remove: true })
    assert.equal(fileText(result), `Before ${expected} after\r\n`)
    assert.ok(undo({ state: result, dispatch: transaction => { result = transaction.state } })); assert.equal(fileText(result), original)
  }
  assert.throws(() => edit('[[label]](other.md)\n\n[label]: target.md', 'label', { remove: true }), /Select text/)
})
test('linked images retain actual resource syntax when retargeting or removing only their wrapper', () => {
  const original = 'Before [![picture](image.png "Caption")](first.md) after'
  assert.equal(fileText(edit(original, 'picture', { href: 'second.md' })), original.replace('first.md', '<second.md>'))
  assert.equal(fileText(edit(original, 'picture', { remove: true })), 'Before ![picture](image.png "Caption") after')
})
test('editing refuses protected syntax, cross-passage ranges, partial marks and nested links', () => {
  for (const [source, selected] of [
    ['---\nname: secret\n---\n\nProse', 'secret'], ['```\nliteral\n```', 'literal'], ['`literal`', 'literal'],
    ['![image](pic.png)', 'image'], ['![[note]]', 'note'], ['<div>raw</div>', 'raw'],
    ['one\n\ntwo', 'one\n\ntwo'], ['**alpha beta** tail', 'beta** tail'],
    ['before [link](url) after', 'before [link]'], ['Formula $x+y$ here', 'x+y'],
    ['[ref]: file.md', 'file'], ['!word', 'word'], ['# Header ##', '# Header'], ['paragraph ^identity', 'identity'], ['![[image.svg|**alt**]]', 'alt'],
  ]) assert.throws(() => edit(source!, selected!, { href: 'next.md' }), /Select text/, source)
})
test('reading, unsupported protocols and stale captures never create transactions', () => {
  const original = state('A phrase', 'phrase'), target = markdownLinkTarget(original)
  const readonly = EditorState.create({ doc: original.doc, selection: original.selection, extensions: [languageSupport('note.md', 'auto'), EditorState.readOnly.of(true)] })
  assert.throws(() => markdownLinkTarget(readonly), /Switch to editing/)
  assert.throws(() => markdownLinkTransaction(readonly, target, { label: 'phrase', href: 'next.md' }), /Switch to editing/)
  for (const href of ['javascript:alert(1)', 'data:text/html,x', 'https://example.com\nx', '']) assert.throws(() => edit('A phrase', 'phrase', { href }), /supported/)
  assert.throws(() => markdownLinkTransaction(original.update({ changes: { from: 0, insert: 'Changed ' } }).state, target, { label: 'phrase', href: 'next.md' }), /changed/)
})

async function fixture(t: test.TestContext, autoSave = true) {
  const original = '\ufeff# Note\r\n\r\nA **selected phrase** here.\n', path = 'note.md'
  let disk = { text: original, version: '1' }, counter = 1, writes = 0
  const request = (async (method, args) => {
    if (method === 'open') return { path, ...disk }
    if (method === 'files.observe') return []
    if (method === 'save') { assert.equal(args!.version, disk.version); disk = { text: String(args!.text), version: String(++counter) }; writes++; return { version: disk.version } }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { fileSync: true, name: 'links', workspaceId: crypto.randomUUID(), root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2, autoSave } } }
  const from = normalizedSource(original).indexOf('selected phrase')
  const editor = new EditorController(info, request, () => {}, { path, text: original, base: original, version: disk.version, anchor: from, head: from + 15, eol: '\r\n' })
  t.after(() => editor.dispose())
  return { editor, original, disk: () => disk.text, writes: () => writes, outside() { disk = { text: original + 'External\n', version: String(++counter) } } }
}
test('controller shares actual-file autosave, one-step undo and manual draft preferences', async t => {
  const f = await fixture(t), target = f.editor.captureMarkdownLink()
  await f.editor.applyMarkdownLink(target, { label: target.target.label, href: 'next.md' }); await f.editor.flushAll()
  assert.equal(f.disk(), f.original.replace('selected phrase', '[selected phrase](<next.md>)'))
  f.editor.undo(); await f.editor.flushAll(); assert.equal(f.disk(), f.original)
  const manual = await fixture(t, false), capture = manual.editor.captureMarkdownLink()
  await manual.editor.applyMarkdownLink(capture, { label: capture.target.label, href: 'next.md' })
  await new Promise(resolve => setTimeout(resolve, 450)); assert.equal(manual.writes(), 0); assert.equal(manual.disk(), manual.original)
  await manual.editor.save(); assert.equal(manual.disk(), manual.original.replace('selected phrase', '[selected phrase](<next.md>)'))
})
test('controller refuses outside edits, changed selections, reading and withdrawn owners', async t => {
  const f = await fixture(t), target = f.editor.captureMarkdownLink(), value = { label: target.target.label, href: 'next.md' }
  f.editor.setReading(true); await assert.rejects(f.editor.applyMarkdownLink(target, value), /Switch to editing/)
  f.editor.setReading(false)
  f.outside(); await assert.rejects(f.editor.applyMarkdownLink(f.editor.captureMarkdownLink(), value), /changed/); assert.equal(f.writes(), 0)
  const changed = await fixture(t), capture = changed.editor.captureMarkdownLink()
  const internal = changed.editor as unknown as { dispatch(spec: { selection: { anchor: number } }): void }
  internal.dispatch({ selection: { anchor: 0 } }); await assert.rejects(changed.editor.applyMarkdownLink(capture, value), /changed/)
  changed.editor.dispose(); await assert.rejects(changed.editor.applyMarkdownLink(capture, value), /no longer enabled/)
})

test('web navigation uses the original external boundary without resolving a local note or writing source', async t => {
  const f = await fixture(t), target = f.editor.captureMarkdownLink(), opened: string[] = [], failures: string[] = []
  await f.editor.applyMarkdownLink(target, { label: target.target.label, href: 'https://example.com/中文' }); await f.editor.flushAll()
  const saved = f.disk(), detach = f.editor.navigateLinks(async () => { assert.fail('Web links must not resolve as local notes') }, error => failures.push(error), href => opened.push(href))
  await f.editor.followMarkdownLink(f.editor.getSnapshot().text.indexOf('selected phrase'))
  assert.deepEqual(opened, ['https://example.com/%E4%B8%AD%E6%96%87']); assert.equal(f.disk(), saved); assert.deepEqual(failures, [])
  detach(); await f.editor.followMarkdownLink(f.editor.getSnapshot().text.indexOf('selected phrase'))
  assert.equal(opened.length, 1); assert.match(failures.join(''), /^$/)
})
