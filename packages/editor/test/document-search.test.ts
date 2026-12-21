import test from 'node:test'
import assert from 'node:assert/strict'
import { Schema } from 'prosemirror-model'
import { EditorState, TextSelection } from 'prosemirror-state'
import { history, redo, undo } from 'prosemirror-history'
import { replaceAll, replaceNext, search, setSearchState } from 'prosemirror-search'
import { DocumentSearchQuery, documentSearchMatches } from '../src/client/document-search-query.js'
import { selectedDocumentSearchText } from '../src/client/document-search-text.js'

const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} }, marks: { link: { attrs: { href: {} }, inclusive: false }, strong: {}, em: {} } })
const link = (href: string) => schema.mark('link', { href })
test('replacing complete linked text retains its address and formatting, with one undoable transaction', () => {
  const original = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('alpha', [link('https://example.com/alpha'), schema.mark('em')])])])
  const query = new DocumentSearchQuery({ search: 'alpha', replace: 'omega' })
  let state = EditorState.create({ schema, doc: original, plugins: [search({ initialQuery: query }), history()] })
  const dispatch = (tr: Parameters<typeof state.apply>[0]) => { state = state.apply(tr) }
  assert.ok(replaceAll(state, dispatch))
  assert.equal(state.doc.textContent, 'omega')
  assert.deepEqual(state.doc.firstChild!.firstChild!.marks, original.firstChild!.firstChild!.marks)
  assert.ok(undo(state, dispatch)); assert.ok(state.doc.eq(original))
})

test('replacement does not extend a partial link or combine distinct addresses, and regex captures retain their marks', () => {
  const a = link('https://example.com/a'), b = link('https://example.com/b')
  const original = schema.node('doc', null, [
    schema.node('paragraph', null, [schema.text('alpha', [a]), schema.text(' beta', [b])]),
    schema.node('paragraph', null, [schema.text('alpha', [a]), schema.text(' beta')]),
    schema.node('paragraph', null, [schema.text('code-12', [a, schema.mark('strong')])]),
  ])
  let state = EditorState.create({ schema, doc: original, plugins: [search()] })
  for (const query of [new DocumentSearchQuery({ search: 'alpha beta', replace: 'joined' }), new DocumentSearchQuery({ search: 'code-(\\d+)', regexp: true, replace: 'item-$1' })]) {
    state = state.apply(setSearchState(state.tr, query))
    assert.ok(replaceAll(state, tr => { state = state.apply(tr) }))
  }
  assert.equal(state.doc.child(0).textContent, 'joined'); assert.equal(state.doc.child(0).firstChild!.marks.length, 0)
  assert.equal(state.doc.child(1).textContent, 'joined'); assert.equal(state.doc.child(1).firstChild!.marks.length, 0)
  assert.equal(state.doc.child(2).textContent, 'item-12')
  assert.deepEqual(state.doc.child(2).firstChild!.marks, original.child(2).firstChild!.marks)
})

test('zero-width search results remain countable and invalid queries cannot produce replacements', () => {
  const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('item-12 item-34')])])
  const state = EditorState.create({ schema, doc })
  const matches = documentSearchMatches(new DocumentSearchQuery({ search: '(?=item-)', regexp: true }), state)
  assert.deepEqual(matches.map(({ from, to }) => [from, to]), [[1, 1], [9, 9]])
  assert.deepEqual(documentSearchMatches(new DocumentSearchQuery({ search: '[', regexp: true }), state), [])
  assert.deepEqual(documentSearchMatches(new DocumentSearchQuery({ search: '' }), state), [])
})

test('replacement parser retains leading literal dollars in plain text and regular expression replacements', () => {
  for (const [replace, expected, regexp] of [['$$& literal', '$& literal', false], ['$$$1', '$needle', true], ['$$$$', '$$', true]] as const) {
    const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('needle')])])
    const query = new DocumentSearchQuery({ search: regexp ? '(needle)' : 'needle', replace, regexp, literal: true })
    let state = EditorState.create({ schema, doc, plugins: [search({ initialQuery: query })] })
    assert.ok(replaceAll(state, tr => { state = state.apply(tr) }))
    assert.equal(state.doc.textContent, expected)
  }
})

const native = new Schema({ nodes: {
  doc: { content: 'blockGroup' }, blockGroup: { content: '(blockContainer|columns)+' },
  blockContainer: { content: '(paragraph|heading|code|media|table) blockGroup?', attrs: { id: { default: null }, retained: { default: null } } },
  paragraph: { content: '(text|hardBreak)*' }, heading: { content: '(text|hardBreak)*', attrs: { level: { default: 2 } } },
  code: { content: 'text*', code: true }, hardBreak: { inline: true }, media: { atom: true, attrs: { payload: { default: '' } } },
  table: { content: 'row+' }, row: { content: 'cell+' }, cell: { content: 'paragraph+', tableRole: 'cell', isolating: true },
  columns: { content: 'column+', blockConfig: { layoutOnly: true } }, column: { content: 'blockContainer+', blockConfig: { layoutOnly: true } }, text: {},
}, marks: { strong: {}, link: { attrs: { href: {} }, inclusive: false } } })
const nativeText = (id: string, text: string, options: { type?: string; marks?: ReturnType<typeof native.mark>[]; children?: ReturnType<typeof native.node>[] } = {}) => native.node('blockContainer', { id, retained: id + '-metadata' }, [native.node(options.type ?? 'paragraph', null, text ? native.text(text, options.marks) : undefined), ...(options.children ? [native.node('blockGroup', null, options.children)] : [])])
const nativeDoc = (...blocks: ReturnType<typeof native.node>[]) => native.node('doc', null, native.node('blockGroup', null, blocks))
const searchState = (doc: ReturnType<typeof native.node>, query: DocumentSearchQuery) => EditorState.create({ schema: native, doc, plugins: [search({ initialQuery: query }), history()] })

test('multiline literal search maps partial paragraphs and retains untouched blocks with one-step undo and redo', () => {
  const original = nativeDoc(nativeText('a', 'Before alpha', { marks: [native.mark('strong')] }), nativeText('b', 'beta after'), nativeText('keep', 'Keep me'))
  const query = new DocumentSearchQuery({ search: 'alpha\nbeta', replace: 'joined', literal: true })
  let state = searchState(original, query)
  const [match] = documentSearchMatches(query, state)
  assert.ok(match); assert.equal(state.doc.textBetween(match.from, match.to, '\n'), 'alpha\nbeta')
  assert.deepEqual(query.findPrev(state), match)
  assert.equal(query.findNext(state, match.from + 1), null)
  assert.equal(query.findNext(state, 0, match.to - 1), null)
  assert.equal(selectedDocumentSearchText(state.doc, match.from, match.to), 'alpha\nbeta')
  const dispatch = (tr: Parameters<typeof state.apply>[0]) => { state = state.apply(tr) }
  assert.ok(replaceAll(state, dispatch)); state.doc.check()
  assert.equal(state.doc.firstChild!.firstChild!.textContent, 'Before joined after')
  assert.equal(state.doc.firstChild!.firstChild!.attrs.id, 'a')
  assert.ok(state.doc.firstChild!.lastChild!.eq(original.firstChild!.lastChild!))
  const replaced = state.doc
  assert.ok(undo(state, dispatch)); assert.ok(state.doc.eq(original))
  assert.ok(redo(state, dispatch)); assert.ok(state.doc.eq(replaced))
})

test('multiline regex captures retain original marks, links, heading attributes and saved block identities', () => {
  const address = native.mark('link', { href: 'https://example.com/alpha' })
  const original = nativeDoc(nativeText('a', 'alpha', { type: 'heading', marks: [address, native.mark('strong')] }), nativeText('b', 'beta'), nativeText('c', 'alpha'), nativeText('d', 'beta'))
  const query = new DocumentSearchQuery({ search: '^(alpha)\n(beta)$', replace: '$1\n$2!', regexp: true, literal: true })
  let state = searchState(original, query)
  assert.equal(documentSearchMatches(query, state).length, 2)
  assert.ok(replaceAll(state, tr => { state = state.apply(tr) })); state.doc.check()
  const blocks = state.doc.firstChild!
  assert.deepEqual(Array.from({ length: blocks.childCount }, (_, index) => blocks.child(index).attrs.id), ['a', 'b', 'c', 'd'])
  assert.ok(blocks.child(0).eq(original.firstChild!.child(0)))
  assert.equal(blocks.child(1).textContent, 'beta!')
  assert.equal(blocks.child(3).textContent, 'beta!')
})

test('search matches soft line breaks and preserves code newlines during multiline replacement', () => {
  const prose = native.node('blockContainer', { id: 'prose' }, native.node('paragraph', null, [native.text('hello'), native.node('hardBreak'), native.text('world')]))
  const original = nativeDoc(prose, nativeText('code', 'hello\nworld', { type: 'code' }))
  const query = new DocumentSearchQuery({ search: 'hello\nworld', replace: 'one\ntwo', literal: true })
  let state = searchState(original, query)
  assert.equal(documentSearchMatches(query, state).length, 2)
  assert.ok(replaceAll(state, tr => { state = state.apply(tr) })); state.doc.check()
  assert.equal(state.doc.firstChild!.firstChild!.firstChild!.child(1).type.name, 'hardBreak')
  assert.equal(state.doc.firstChild!.lastChild!.textContent, 'one\ntwo')
  assert.equal(documentSearchMatches(new DocumentSearchQuery({ search: 'one\ntwo' }), state).length, 2)
})

test('empty blocks, nested text and Unicode remain searchable across actual paragraph boundaries', () => {
  const original = nativeDoc(nativeText('parent', '😀开头', { children: [nativeText('empty', ''), nativeText('child', '结尾é')] }), nativeText('tail', 'Tail'))
  const query = new DocumentSearchQuery({ search: '😀开头\n\n结尾é', replace: '中文', literal: true })
  let state = searchState(original, query)
  const [match] = documentSearchMatches(query, state)
  assert.ok(match); assert.equal(selectedDocumentSearchText(original, match.from, match.to), query.search)
  assert.ok(replaceAll(state, tr => { state = state.apply(tr) })); state.doc.check()
  assert.equal(state.doc.textContent, '中文Tail')
  assert.ok(undo(state, tr => { state = state.apply(tr) })); assert.ok(state.doc.eq(original))
})

test('media, module data, table cells and separate columns are search boundaries', () => {
  const media = native.node('blockContainer', { id: 'media' }, native.node('media', { payload: 'keep opaque data' }))
  const table = native.node('blockContainer', { id: 'table' }, native.node('table', null, native.node('row', null, ['alpha', 'beta'].map(text => native.node('cell', null, native.node('paragraph', null, native.text(text)))))))
  const columns = native.node('columns', null, [native.node('column', null, nativeText('left', 'alpha')), native.node('column', null, nativeText('right', 'beta'))])
  const doc = nativeDoc(nativeText('a', 'alpha'), media, nativeText('b', 'beta'), table, columns)
  const state = searchState(doc, new DocumentSearchQuery({ search: '' }))
  assert.equal(documentSearchMatches(new DocumentSearchQuery({ search: 'alpha' }), state).length, 3)
  assert.equal(documentSearchMatches(new DocumentSearchQuery({ search: 'beta' }), state).length, 3)
  assert.equal(documentSearchMatches(new DocumentSearchQuery({ search: 'alpha\nbeta' }), state).length, 0)
  assert.equal(documentSearchMatches(new DocumentSearchQuery({ search: 'alpha[\\s\\S]*beta', regexp: true }), state).length, 0)
})

test('whole-word matching, anchors, reverse lookup, filtering and zero-width matches retain original coordinates', () => {
  const doc = nativeDoc(nativeText('one', 'alphabet alpha'), nativeText('two', 'alpha'), nativeText('three', 'alpha'))
  const state = searchState(doc, new DocumentSearchQuery({ search: '' }))
  const query = new DocumentSearchQuery({ search: '^alpha$', regexp: true })
  const matches = documentSearchMatches(query, state)
  assert.equal(matches.length, 2)
  assert.deepEqual(query.findPrev(state), matches[1])
  assert.equal(query.findPrev(state, matches[1]!.from)?.from, matches[0]!.from)
  assert.equal(documentSearchMatches(new DocumentSearchQuery({ search: 'alpha', wholeWord: true }), state).length, 3)
  const zero = documentSearchMatches(new DocumentSearchQuery({ search: '^', regexp: true }), state)
  assert.equal(zero.length, 3); assert.ok(zero.every(match => match.from === match.to))
  const filtered = new DocumentSearchQuery({ search: 'alpha', filter: (original, result) => original.doc === doc && result.from === matches[1]!.from })
  assert.deepEqual(documentSearchMatches(filtered, state).map(match => match.from), [matches[1]!.from])
})

test('regex replacement can reorder marked captures from separate blocks without flattening their formatting', () => {
  const doc = nativeDoc(nativeText('a', 'alpha', { marks: [native.mark('strong')] }), nativeText('b', 'beta', { marks: [native.mark('link', { href: 'https://example.com/beta' })] }))
  const query = new DocumentSearchQuery({ search: '(alpha)\n(beta)', replace: '$2 / $1', regexp: true, literal: true })
  let state = searchState(doc, query)
  assert.ok(replaceAll(state, tr => { state = state.apply(tr) })); state.doc.check()
  assert.equal(state.doc.textContent, 'beta / alpha')
  const text: { text: string; marks: string[] }[] = []
  state.doc.descendants(node => { if (node.isText) text.push({ text: node.text!, marks: node.marks.map(mark => mark.type.name) }) })
  // New literal text follows the original insertion marks; captures retain
  // their own formatting even when reordered across a paragraph boundary.
  assert.deepEqual(text, [{ text: 'beta', marks: ['link'] }, { text: ' / alpha', marks: ['strong'] }])
  assert.ok(undo(state, tr => { state = state.apply(tr) })); assert.ok(state.doc.eq(doc))
})

test('case-insensitive literal matches preserve offsets after Unicode case expansion and escape regex syntax', () => {
  const doc = nativeDoc(nativeText('a', 'İ literal [x]'), nativeText('b', '😀 END'))
  const query = new DocumentSearchQuery({ search: 'literal [x]\n😀 end', replace: 'kept', literal: true })
  let state = searchState(doc, query)
  const [match] = documentSearchMatches(query, state)
  assert.ok(match); assert.equal(selectedDocumentSearchText(doc, match.from, match.to), 'literal [x]\n😀 END')
  assert.ok(replaceAll(state, tr => { state = state.apply(tr) })); assert.equal(state.doc.textContent, 'İ kept')
})

test('duplicating a multiline capture retains text and a valid native tree with exact undo', () => {
  const doc = nativeDoc(nativeText('a', 'alpha', { marks: [native.mark('strong')] }), nativeText('b', 'beta'))
  const copies = new Map<string, string>()
  const query = new DocumentSearchQuery({ search: '(alpha\nbeta)', replace: '$1 / $1', regexp: true, literal: true }, (source, id) => copies.set(id, source))
  let state = searchState(doc, query)
  assert.ok(replaceAll(state, tr => { state = state.apply(tr) })); state.doc.check()
  assert.equal(state.doc.textContent, 'alphabeta / alphabeta')
  const ids: string[] = []
  state.doc.descendants(node => { if (typeof node.attrs.id === 'string') { ids.push(node.attrs.id); if (copies.has(node.attrs.id)) assert.equal(node.attrs.retained, copies.get(node.attrs.id) + '-metadata') } })
  assert.equal(new Set(ids).size, ids.length); assert.equal(copies.size, 2)
  assert.ok(undo(state, tr => { state = state.apply(tr) })); assert.ok(state.doc.eq(doc))
})

test('zero-width Unicode matches advance across surrogate pairs in both directions', () => {
  const doc = nativeDoc(nativeText('emoji', '😀a😀'))
  const query = new DocumentSearchQuery({ search: '(?=.)', regexp: true })
  const state = searchState(doc, query), matches = documentSearchMatches(query, state)
  assert.equal(matches.length, 3)
  assert.deepEqual(matches.map(match => match.from - matches[0]!.from), [0, 2, 3])
  assert.equal(query.findPrev(state)?.from, matches[2]!.from)
  assert.equal(query.findPrev(state, matches[2]!.from)?.from, matches[1]!.from)
  let edited = state.apply(setSearchState(state.tr, new DocumentSearchQuery({ search: '(?=.)', replace: '#', regexp: true })))
  assert.ok(replaceAll(edited, tr => { edited = edited.apply(tr) }))
  assert.equal(edited.doc.textContent, '#😀#a#😀')
  edited = state.apply(setSearchState(state.tr.setSelection(TextSelection.create(state.doc, matches[0]!.from)), new DocumentSearchQuery({ search: '(?=.)', replace: '#', regexp: true })))
  assert.ok(replaceNext(edited, tr => { edited = edited.apply(tr) }))
  assert.equal(edited.doc.textContent, '#😀a😀'); assert.equal(edited.selection.from, matches[1]!.from + 1)
})
