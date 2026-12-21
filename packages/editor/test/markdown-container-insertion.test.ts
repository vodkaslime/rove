import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, Text } from '@codemirror/state'
import { history, redo, undo } from '@codemirror/commands'
import { languageSupport } from '../src/client/languages.js'
import { sourceText, normalizedSource, fileText } from '../src/client/source-text.js'
import { markdownBlockRequest, markdownBlockTransaction } from '../src/client/markdown-block-menu.js'
import { markdownFragmentEdit, markdownWebEdit } from '../src/client/markdown-content-insertion.js'
import { markdownLinkTarget, markdownLinkTransaction } from '../src/client/markdown-link-edit.js'
import { markdownContainerLine } from '../src/shared/markdown-container-insertion.js'
import { markdownAttachmentInsertion } from '../src/shared/markdown-attachment-insertion.js'
import { markdownGfmTree, type MarkdownNode } from '../src/shared/markdown-links.js'
import { markdownWebCards, markdownWebTarget, type MarkdownWebDetails } from '../src/shared/markdown-web.js'
import { markdownTechnical } from '../src/shared/markdown-technical.js'

const create = (raw: string, at = normalizedSource(raw).length) => EditorState.create({ doc: Text.of(normalizedSource(raw).split('\n')), selection: { anchor: at },
  extensions: [languageSupport('note.md', 'auto'), sourceText(raw), history()] })
function nodes(source: string) {
  const result: { node: MarkdownNode & { checked?: boolean | null }; parents: string[] }[] = []
  const visit = (node: MarkdownNode, parents: string[]) => { result.push({ node, parents }); node.children?.forEach(child => visit(child, [...parents, node.type])) }
  visit(markdownGfmTree(source), []); return result
}
const contexts = [
  '> ', '- ', '> - ', '- > ', '0002) ', '> 12. [x] ', '-\t', '>\t', '- a\n  > - ',
  '- first\n  ', '> text\n> ', '> - first\n>   ', '- a\n\n  ', '- a\n  > text\n  > ',
]
for (const prefix of contexts) test(`all fifteen snippets keep their parent containers: ${JSON.stringify(prefix)}`, () => {
  for (const id of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'bullet', 'number', 'check', 'quote', 'divider', 'code', 'table', 'math', 'mermaid']) {
    const raw = '\ufeffBefore\r\n\n' + prefix.replaceAll('\n', '\r\n') + '/insert\n\nAfter.\r\n'
    const at = normalizedSource(raw).indexOf('/insert') + 7
    let state = create(raw, at), request = markdownBlockRequest(state); assert.ok(request, id)
    assert.equal(request.from, state.doc.toString().indexOf('/insert')); assert.ok(request.container)
    const spec = markdownBlockTransaction(state, id, request.slash, request.query); assert.ok(spec)
    state = state.update(spec).state
    const inserted = fileText(state); assert.ok(inserted.startsWith(raw.slice(0, raw.indexOf('/insert')))); assert.ok(inserted.endsWith('\n\nAfter.\r\n'))
    assert.ok(!inserted.includes('/insert')); assert.ok(!inserted.includes('\r\r'))
    const after = state.selection.main.head
    assert.ok(after >= request.from && after <= state.doc.length)
    const typed = state.update({ changes: { from: after, insert: 'Written' } }).state
    const tree = nodes(fileText(typed)), actual = id === 'code' || id === 'mermaid' ? 'code' : id === 'table' ? 'table' : id === 'divider' ? 'thematicBreak' : /^h/.test(id) ? 'heading' : undefined
    if (actual) assert.ok(tree.some(row => row.node.type === actual && row.parents.some(parent => ['listItem', 'blockquote'].includes(parent))), id + ': ' + fileText(typed))
    if (id === 'math') assert.ok(markdownTechnical(fileText(typed)).some(entry => entry.source === 'Written'))
    if (prefix.includes('[x]')) assert.ok(tree.some(row => row.node.type === 'listItem' && row.node.checked === true), id)
    assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), raw)
    assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), inserted)
  }
})

test('nested literal code, math, HTML, headings, table rows and lazy continuations remain ordinary source', () => {
  for (const raw of ['> ```\n> /code\n> ```', '- ```\n  /code\n  ```', '> $$\n> /code\n> $$', '- $$\n\n  /code\n  $$',
    '> <div>\n> /code\n> </div>', '- <!--\n  /code\n  -->', '> # /code', '- ## /code', '> | A |\n> | --- |\n> | /code |',
    '- text\n/code', '> text\n/code', '- /code\nlazy tail', '> /code\nlazy tail', '- text\n /code', '> > text\n> /code', '- [x] text /code', '> /code\n> ---'])
    assert.equal(markdownBlockRequest(create(raw, raw.indexOf('/code') + 5)), null, raw)
  for (const raw of ['> $$\n> x\n> $$\n> \n> /code', '- price $5\n  /code']) assert.ok(markdownBlockRequest(create(raw)), raw)
})

test('inline links replace only the request and preserve checkboxes, ordinals and original link history', () => {
  for (const prefix of ['> - [x] ', '002) ', '> > ']) {
    const raw = prefix + '/link', initial = create(raw), request = markdownBlockRequest(initial)!; assert.ok(request)
    let state = initial.update({ selection: { anchor: request.from, head: request.to } }).state
    const target = markdownLinkTarget(state)
    state = state.update(markdownLinkTransaction(state, target, { label: 'Example', href: 'https://example.com/' })).state
    assert.equal(fileText(state), prefix + '[Example](<https://example.com/>)')
    assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), raw)
  }
})

const details: MarkdownWebDetails = { href: 'https://example.com/', title: 'Nested card', description: 'Portable details', siteName: '', display: 'bookmark' }
for (const prefix of contexts) test(`media, reuse and web cards continue inside ${JSON.stringify(prefix)}`, () => {
  const raw = '\ufeffBefore\r\n\n' + prefix.replaceAll('\n', '\r\n') + '/request', initial = create(raw), from = initial.doc.toString().indexOf('/request'), to = from + 8
  for (const kind of ['media', 'fragment', 'web']) {
    let state = initial
    if (kind === 'media') {
      const destination = state.doc.toString().slice(0, from), insert = markdownAttachmentInsertion(destination, from, '![Picture](picture.svg)')
      state = state.update({ changes: { from, to, insert: Text.of(insert.split('\n')) }, selection: { anchor: from + insert.length } }).state
    } else state = state.update(kind === 'web' ? markdownWebEdit(state, { from, to, existing: false, details }, details)
      : markdownFragmentEdit(state, from, to, '| A | B |\r\n| --- | --- |\n| One | Two |')).state
    const saved = fileText(state), at = state.selection.main.head
    assert.ok(saved.startsWith(raw.slice(0, raw.indexOf('/request')))); assert.ok(!saved.includes('/request'))
    const continuation = markdownContainerLine(initial.doc.toString(), from)!.continuation
    assert.ok(state.doc.sliceString(0, at).endsWith('\n' + continuation), kind)
    const continued = state.update({ changes: { from: at, insert: 'Continue here' } }).state
    const parsed = nodes(fileText(continued)), expected = kind === 'media' ? 'image' : kind === 'fragment' ? 'table' : 'html'
    const row = parsed.find(row => row.node.type === expected); assert.ok(row, kind)
    assert.ok(row.parents.includes('listItem') || row.parents.includes('blockquote'), kind)
    const following = parsed.find(row => row.node.type === 'paragraph' && row.node.children?.some(child => child.value === 'Continue here'))!
    assert.ok(following); assert.deepEqual(following.parents, row.parents.filter(parent => parent !== 'paragraph'))
    if (prefix.includes('[x]')) assert.ok(parsed.some(row => row.node.type === 'listItem' && row.node.checked === true), kind)
    if (kind === 'web') {
      const card = markdownWebCards(saved)[0]!; assert.deepEqual(card.details, details)
      const target = markdownWebTarget(state.doc.toString(), state.doc.toString().indexOf('<figure'), state.doc.toString().indexOf('<figure'))
      const changed = state.update(markdownWebEdit(state, target, { ...details, title: 'Updated card' })).state
      assert.equal(markdownWebCards(fileText(changed))[0]!.details.title, 'Updated card')
      assert.equal(fileText(changed).split(/\r?\n/).length, saved.split(/\r?\n/).length, 'editing does not accumulate blank lines')
    }
    assert.ok(undo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), raw)
    assert.ok(redo({ state, dispatch: transaction => { state = transaction.state } })); assert.equal(fileText(state), saved)
  }
})

test('sequential attachments keep their original parent and safe continuation point', () => {
  let source = '> 12. [x] \n>     \n>     After\n\nUnchanged tail', at = '> 12. [x] '.length
  for (const link of ['![Picture](picture.svg)', '[File](file.txt)', '![Audio](audio.wav)']) {
    const insert = markdownAttachmentInsertion(source, at, link)
    source = source.slice(0, at) + insert + source.slice(at); at += insert.length
  }
  const parsed = nodes(source)
  assert.deepEqual(parsed.filter(row => ['image', 'link'].includes(row.node.type)).map(row => row.node.url), ['picture.svg', 'file.txt', 'audio.wav'])
  assert.equal(parsed.filter(row => row.node.type === 'listItem').length, 1)
  assert.equal(parsed.find(row => row.node.type === 'listItem')!.node.checked, true)
  assert.ok(source.endsWith('>     After\n\nUnchanged tail'))
})

test('nested blank paragraphs and standalone links use the original web authoring target', () => {
  for (const source of ['> ', '- ', '> - ']) assert.equal(markdownWebTarget(source, source.length, source.length).from, source.length)
  for (const source of ['> https://example.com/', '- [Example](https://example.com/)']) {
    const target = markdownWebTarget(source, 5, 5); assert.equal(target.details.href, 'https://example.com/'); assert.equal(target.from, 2)
  }
})
