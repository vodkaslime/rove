import test from 'node:test'
import assert from 'node:assert/strict'
import { editMarkdownMetadata as edit, markdownMetadata as read } from '../src/shared/markdown-metadata.js'

const body = '# Visible heading\r\n\nUnknown ![[embed]] <custom />\n'
test('frontmatter reads core YAML without changing title policy, executing tags or expanding aliases', () => {
  const text = '\ufeff---\r\ntitle: Hidden\r\ntags: ["#dev", 中文, dev]\nnumber: 2.5\r\nactive: true\nempty:\ncomplex: {a: [1, false]}\nanchor: &a text\nref: *a\ncustom: !external payload\n---\r\n' + body
  const data = read(text)
  assert.deepEqual(data.tags, ['dev', '中文'])
  assert.equal(data.properties.number, 2.5); assert.equal(data.properties.empty, null)
  assert.deepEqual(data.properties.complex, { a: [1, false] })
  for (const key of ['complex', 'anchor', 'ref', 'custom']) assert.equal(data.fields.find(f => f.key === key)?.kind, 'source')
  assert.equal(Object.hasOwn(data.properties, 'ref'), false)
  assert.equal(read('---\ntags: "one two"\n---\n').tags[0], 'one two', 'a scalar is one tag, not arbitrary whitespace splitting')
  assert.deepEqual(read('---\n__proto__: {safe: true}\n---\n').properties.__proto__, { safe: true })
})

test('invalid, duplicate, excessive and non-map headers report a warning and refuse mutations', () => {
  for (const yaml of ['key: one\nkey: two\n', '[one, two]\n', 'key: [\n', 'key: ' + 'x'.repeat(65536) + '\n', 'a: ' + '['.repeat(30) + '1' + ']'.repeat(30) + '\n']) {
    const original = '---\n' + yaml + '---\n' + body
    assert.ok(read(original).warning)
    assert.throws(() => edit(original, { type: 'add', key: 'new', value: true }), /safely/)
  }
  assert.ok(read('---\nunclosed: true\n').warning)
  assert.equal(read('# heading\n---\nkey: body\n---\n').present, false)
})

test('scalar edits, empty values, rename and additions preserve unrelated bytes and comments', () => {
  let source = '\ufeff---\r\n# header\r\ntitle: \'Old\' # title comment\r\nempty: # keep\nnumber: 1\r\nuntouched: { a: 2 }\n...\r\n' + body
  const original = source
  source = edit(source, { type: 'set', key: 'title', value: "It's new" })
  assert.equal(source, original.replace("'Old'", "'It''s new'"))
  source = edit(source, { type: 'set', key: 'empty', value: 'filled' })
  assert.match(source, /empty: "filled" # keep/)
  source = edit(source, { type: 'rename', key: 'number', name: 'Score' })
  assert.match(source, /"Score": 1\r\nuntouched: \{ a: 2 \}/)
  source = edit(source, { type: 'add', key: 'tags', value: ['dev'] })
  assert.ok(source.endsWith('...\r\n' + body)); assert.deepEqual(read(source).tags, ['dev'])
  assert.throws(() => edit(source, { type: 'add', key: 'Score', value: 3 }), /already exists/)
  assert.throws(() => edit(source, { type: 'rename', key: 'Score', name: 'tags' }), /already exists/)
  assert.throws(() => edit(source, { type: 'set', key: 'untouched', value: 'no' }), /advanced YAML/)
})

test('multiline scalar edits and removals retain comments and exact remaining content', () => {
  const original = '---\ntext: | # keep this\n  first\n  second\n\nnext: true # other\n---\n' + body
  const changed = edit(original, { type: 'set', key: 'text', value: 'new\ntext\n' })
  assert.equal(read(changed).properties.text, 'new\ntext\n')
  assert.ok(changed.includes('# keep this\n\nnext: true # other\n'))
  const removed = edit(original, { type: 'remove', key: 'text' })
  assert.equal(read(removed).properties.text, undefined); assert.ok(removed.includes('# keep this'))
  assert.ok(removed.endsWith('next: true # other\n---\n' + body))
})

test('block string lists edit, add and remove items while preserving item comments', () => {
  let source = '---\r\ntags:\r\n  - one # first\r\n  # second intro\n  - \'two\' # second\nnext: true\r\n---\r\n' + body
  source = edit(source, { type: 'list-set', key: 'tags', index: 0, value: 'new' })
  assert.match(source, /- "new" # first\r\n/)
  source = edit(source, { type: 'list-add', key: 'tags', value: 'three' })
  assert.deepEqual(read(source).properties.tags, ['new', 'two', 'three'])
  source = edit(source, { type: 'list-remove', key: 'tags', index: 1 })
  assert.deepEqual(read(source).properties.tags, ['new', 'three']); assert.ok(source.includes('# second intro\n')); assert.ok(source.includes('# second\n'))
  source = edit(source, { type: 'list-remove', key: 'tags', index: 1 })
  source = edit(source, { type: 'list-remove', key: 'tags', index: 0 })
  assert.deepEqual(read(source).properties.tags, []); assert.ok(source.includes('# first'))
  source = edit(source, { type: 'list-add', key: 'tags', value: 'back' })
  assert.deepEqual(read(source).tags, ['back']); assert.ok(source.endsWith('next: true\r\n---\r\n' + body))
})

test('flow maps and lists preserve surrounding syntax through all collection positions', () => {
  for (const trailing of ['', ',']) {
    const original = '---\n{a: 1, tags: [one, two' + trailing + '], b: 2' + trailing + '} # keep\n---\n' + body
    for (const key of ['a', 'tags', 'b']) {
      const removed = edit(original, { type: 'remove', key })
      assert.equal(read(removed).warning, undefined); assert.equal(Object.hasOwn(read(removed).properties, key), false)
      assert.ok(removed.endsWith('} # keep\n---\n' + body))
    }
    let source = edit(original, { type: 'add', key: 'c', value: false })
    source = edit(source, { type: 'list-add', key: 'tags', value: 'three' })
    assert.deepEqual(read(source).properties.tags, ['one', 'two', 'three'])
    for (const index of [1, 1, 0]) source = edit(source, { type: 'list-remove', key: 'tags', index })
    assert.deepEqual(read(source).properties.tags, []); assert.equal(read(source).properties.c, false)
  }
})

test('absent and empty headers can gain properties without replacing any body byte', () => {
  for (const original of [body, '\ufeff' + body, '---\r\n# notes\r\n---\r\n' + body, '---\n{}\n---\n' + body, '---\n  first: 1\n---\n' + body]) {
    const added = edit(original, { type: 'add', key: 'tags', value: ['中文'] })
    assert.deepEqual(read(added).tags, ['中文']); assert.ok(added.endsWith(body))
    assert.equal(added.startsWith('\ufeff'), original.startsWith('\ufeff'))
  }
})

test('typed mutations retain neighboring fields across nulls, folds, comments and flow delimiters', () => {
  for (const value of ['null', '', '""', "'old'", 'old', '| # block\n  old\n', '>\n  old\n']) {
    for (const replacement of ['', 'a: # !\nnew', '中文', 0, false, null, ['x', 'y']]) {
      const original = '---\nfirst: true\nvalue: ' + value + '\nlast: &last kept\nalias: *last\n---\n' + body
      const next = edit(original, { type: 'set', key: 'value', value: replacement })
      assert.deepEqual(read(next).properties.value, replacement)
      assert.equal(read(next).properties.first, true); assert.ok(next.endsWith('last: &last kept\nalias: *last\n---\n' + body))
      const removed = edit(original, { type: 'remove', key: 'value' })
      assert.equal(Object.hasOwn(read(removed).properties, 'value'), false)
    }
  }
  let source = '---\n{ a: 1, # after first\n tags: [one, # after item\n two], b: true }\n---\n' + body
  source = edit(source, { type: 'list-remove', key: 'tags', index: 0 })
  assert.deepEqual(read(source).tags, ['two']); assert.ok(source.includes('# after item\n'))
  source = edit(source, { type: 'remove', key: 'tags' })
  assert.ok(source.includes('# after item\n')); assert.equal(read(source).properties.b, true)
  assert.throws(() => edit(body, { type: 'add', key: 'huge', value: 'a'.repeat(65536) }), /safely/)
})

test('shorthand flow nulls have usable controls while explicit YAML keys retain source editing', () => {
  for (const yaml of ['{empty, b: test}', '{b: test, empty}', '{empty}']) {
    const original = '---\n' + yaml + '\n---\n' + body
    assert.equal(read(original).fields.find(field => field.key === 'empty')?.kind, 'null')
    assert.equal(read(edit(original, { type: 'set', key: 'empty', value: 'filled' })).properties.empty, 'filled')
    const removed = edit(original, { type: 'remove', key: 'empty' })
    assert.equal(Object.hasOwn(read(removed).properties, 'empty'), false); assert.ok(removed.endsWith(body))
  }
  const explicit = '---\n? explicit\n: text\nregular: 1\n---\n' + body
  assert.equal(read(explicit).fields[0]?.kind, 'source')
  assert.ok(edit(explicit, { type: 'set', key: 'regular', value: 2 }).includes('? explicit\n: text\n'))
})
