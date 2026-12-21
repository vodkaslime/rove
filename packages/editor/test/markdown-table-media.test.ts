import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { languageSupport } from '../src/client/languages.js'
import { MarkdownMediaIndex } from '../src/client/markdown-media-index.js'
import { markdownTables } from '../src/client/markdown-tables.js'
import { markdownAttachmentInsertion } from '../src/shared/markdown-attachment-insertion.js'
import { markdownResourceLink, markdownResources } from '../src/shared/markdown-resources.js'

const state = (doc: string) => EditorState.create({ doc, extensions: languageSupport('Notes/table.md', 'markdown') })
const resources = (source: EditorState, index = new MarkdownMediaIndex('Notes/table.md')) => markdownTables(source).flatMap(table => index.table(source, table.from, table.to))

test('table media resolves ordinary references, Wiki dimensions and media through the existing parser', () => {
  const source = '| Media | Other |\n|---|---|\n| before ![Alt][image] after | ![[clip.webm\\|180x90]] |\n| ![Music](../sound.wav) | ![Pages](../pages.pdf#page=2) |\n\n[image]: <../images/a%20b.svg> "Caption"\n'
  const current = state(source), result = resources(current)
  assert.deepEqual(result.map(item => item.path), ['images/a b.svg', 'Notes/clip.webm', 'sound.wav', 'pages.pdf'])
  assert.equal(result[0]!.alt, 'Alt'); assert.equal(result[0]!.title, 'Caption')
  assert.equal(result[1]!.width, 180); assert.equal(result[1]!.height, 90)
  assert.equal(result[3]!.fragment, 'page=2')
  for (const item of result) assert.equal(source.slice(item.from, item.to), item.text)
  assert.deepEqual(markdownResources('Notes/table.md', source).map(item => item.path), result.map(item => item.path))
})

test('changed outside definitions refresh an unchanged table and map offsets after preceding edits', () => {
  const index = new MarkdownMediaIndex('Notes/table.md')
  let current = state('# Heading\n\n| A | B |\n|---|---|\n| ![Image][ref] | text |\n\n[ref]: first.svg\n')
  assert.equal(resources(current, index)[0]!.path, 'Notes/first.svg')
  const at = current.doc.toString().indexOf('first.svg')
  current = current.update({ changes: { from: at, to: at + 9, insert: 'second.svg' } }).state
  assert.equal(resources(current, index)[0]!.path, 'Notes/second.svg')
  current = current.update({ changes: { from: 0, insert: 'Before.\n\n' } }).state
  const resource = resources(current, index)[0]!
  assert.equal(current.doc.sliceString(resource.from, resource.to), '![Image][ref]')
})

test('nested tables preserve context while code, raw HTML and remote resources do not acquire local media', () => {
  const source = '> | A | B |\n> |---|---|\n> | ![Local](image.svg) | `![Code](no.svg)` |\n> | <img src="outside.svg"> | ![Remote](https://example.org/image.svg) |\n\n````\n| A |\n|---|\n| ![Ignored](no.svg) |\n````\n'
  const result = resources(state(source))
  assert.deepEqual(result.map(item => item.path), ['Notes/image.svg', undefined])
  assert.equal(result[1]!.remote, true); assert.equal(result[1]!.href, 'https://example.org/image.svg')
  assert.deepEqual(markdownResources('Notes/table.md', source).map(item => item.path), ['Notes/image.svg'])
  assert.equal(source.slice(result[0]!.from, result[0]!.to), '![Local](image.svg)')
})

test('queued cell attachment insertion preserves table boundaries, escaped names and surrounding bytes', () => {
  for (const source of ['| A | B |\n|---|---|\n| here | other |\n', '> | A | B |\n> |---|---|\n> | here | other |\n']) {
    const at = source.indexOf('here') + 4, link = markdownResourceLink('Notes/table.md', 'Notes/assets/a.svg', 'a|b.svg', true)
    const insertion = markdownAttachmentInsertion(source, at, link), result = source.slice(0, at) + insertion + source.slice(at)
    assert.ok(!insertion.includes('\n')); assert.ok(insertion.includes('a\\|b.svg'))
    const table = markdownTables(state(result))[0]!
    assert.equal(table.columns, 2); assert.equal(table.rows.length, 3)
    assert.equal(table.rows[2]!.cells[1]!.text, 'other')
    assert.equal(resources(state(result))[0]!.path, 'Notes/assets/a.svg')
  }
})

test('empty visual cells accept queued media and ordinary prose retains block insertion', () => {
  const source = '| A | B |\n|---|---|\n| | |\n', current = state(source)
  const cell = markdownTables(current)[0]!.rows[2]!.cells[0]!, link = '![Image](image.svg)'
  assert.equal(markdownAttachmentInsertion(source, cell.contentTo, link), link)
  assert.equal(markdownAttachmentInsertion('before after', 6, link), '\n\n' + link + '\n\n')
  assert.equal(markdownAttachmentInsertion('', 0, link), link + '\n')
})

test('sequential file drops separate labels and prose without changing authored cell boundaries', () => {
  for (const quote of ['', '> ']) {
    let source = `${quote}| A | B |\n${quote}|---|---|\n${quote}| beforeafter | untouched |\n`, at = source.indexOf('after')
    const original = source, start = at
    for (const link of ['[One](one.txt)', '![PDF](pages.pdf)', '[Two](two.txt)']) {
      const insert = markdownAttachmentInsertion(source, at, link)
      assert.ok(!insert.includes('\n')); source = source.slice(0, at) + insert + source.slice(at); at += insert.length
    }
    assert.equal(source.slice(0, start), original.slice(0, start)); assert.equal(source.slice(at), original.slice(start))
    const table = markdownTables(state(source))[0]!
    assert.equal(table.columns, 2); assert.equal(table.rows[2]!.cells[1]!.text, 'untouched')
    assert.equal(table.rows[2]!.cells[0]!.text, 'before [One](one.txt) ![PDF](pages.pdf) [Two](two.txt) after')
    assert.deepEqual(markdownResources('Notes/table.md', source).map(ref => ref.path), ['Notes/one.txt', 'Notes/pages.pdf', 'Notes/two.txt'])
  }
})
