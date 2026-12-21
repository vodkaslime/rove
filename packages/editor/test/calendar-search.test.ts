import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { searchDocuments, type SearchDocument } from '../src/shared/library-search.js'
import type { LibraryQuery } from '../src/shared/library.js'
import type { Json } from '../src/shared/document.js'
import { DocumentIndex } from '../src/host/library-index.js'
import { DocumentRepository } from '../src/host/documents.js'
import { libraryFileId } from '../src/shared/markdown-library.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../../runtime/test/editor-host-fixture.js'
import { DocumentSession } from '../src/client/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import { isJsonValue } from '../../../vendor/harness-util-values/src/index.js'

const corpus = (values: (Json | undefined)[]) => ({ errors: [], notes: values.map((value, index): SearchDocument => ({
  summary: { id: libraryFileId(index + '.md'), path: index + '.md', title: 'Calendar note', tags: [], updatedAt: '', excerpt: '' },
  properties: value === undefined ? {} : { recorded: value }, text: '', folded: '',
})) })

test('calendar property ranges use valid exact dates, inclusive bounds and no value coercion', () => {
  const documents = corpus(['2024-02-28', '2024-02-29', '2024-03-01', '2026-02-29', '1900-02-29', '2000-02-29',
    '0000-01-01', '0001-01-01', '9999-12-31', '2024-02-29T00:00:00Z', 20240229, ['2024-02-29'], { date: '2024-02-29' }, null, '', undefined])
  const result = (date: NonNullable<LibraryQuery['propertyDate']>) => searchDocuments(documents, { property: 'recorded', propertyDate: date }).notes.map(note => note.path).sort()
  assert.deepEqual(result({}), ['0.md', '1.md', '2.md', '5.md', '7.md', '8.md'])
  assert.deepEqual(result({ after: '2024-02-28', before: '2024-02-29' }), ['0.md', '1.md'])
  assert.deepEqual(result({ after: '2024-02-29', before: '2024-02-29' }), ['1.md'])
  assert.deepEqual(result({ after: '9999-12-31' }), ['8.md'])
  assert.deepEqual(result({ before: '0001-01-01' }), ['7.md'])
  assert.deepEqual(result({ after: '', before: '' }), result({}))
  assert.equal(searchDocuments(documents, { property: 'recorded', propertyValue: '2024-02-29' }).total, 4, 'legacy substring searches remain available for non-calendar values')
  assert.equal(searchDocuments(documents, { property: 'recorded' }).total, 15)
})

test('invalid property calendars fail before any original filesystem traversal', async () => {
  let calls = 0
  const index = new DocumentIndex({} as FileSystem, async () => { calls++; throw new Error('Unexpected traversal') }, async () => { throw new Error('Unexpected read') })
  const invalid: unknown[] = [null, [], true, '2024-02-29', { after: 2 }, { before: null }, { after: '2026-02-29' },
    { before: '2026-04-31' }, { after: '0000-01-01' }, { after: '2026-01-01T00:00:00Z' }, { unexpected: '2026-01-01' },
    { after: '2026-12-16', before: '2026-12-15' }]
  for (const propertyDate of invalid) await assert.rejects(index.search({ property: 'recorded', propertyDate } as LibraryQuery))
  await assert.rejects(index.search({ propertyDate: {} }), /Choose a property/)
  await assert.rejects(index.search({ property: 'recorded', propertyValue: '2026', propertyDate: {} }), /without a text filter/)
  assert.equal(calls, 0)
})

test('saved native and exact Markdown calendars share filters, pagination and external updates', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-calendar-search-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root)
  await mkdir(join(root, 'Notes'), { recursive: true })
  const original = '\ufeff---\r\nrecorded: 2024-02-29 # keep this comment\nlabels: [local]\ntags: [journal]\n---\r\n# Leap note\r\nExact mixed source.\n'
  await writeFile(join(root, 'Notes/leap.md'), original)
  await writeFile(join(root, 'Notes/old.md'), original.replace('2024-02-29', '2024-02-28'))
  await writeFile(join(root, 'Notes/invalid.md'), original.replace('2024-02-29', '2024-02-30'))
  await writeFile(join(root, 'Notes/native.rove.json'), JSON.stringify({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(),
    title: 'Native leap', createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z', tags: ['journal'], properties: { recorded: '2024-02-29' },
    blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Exact mixed source.', styles: {} }] }] }))
  const query: LibraryQuery = { property: 'recorded', propertyDate: { after: '2024-02-29', before: '2024-02-29' }, text: 'mixed source', tag: 'journal', folder: 'Notes' }
  const found = await repo.searchLibrary(query)
  assert.equal(found.total, 2); assert.deepEqual(found.notes.map(note => note.path), ['Notes/native.rove.json', 'Notes/leap.md'])
  assert.equal((await repo.searchLibrary({ ...query, limit: 1, offset: 1 })).notes[0]?.path, 'Notes/leap.md')
  assert.equal((await repo.searchLibrary({ ...query, documentIds: [libraryFileId('Notes/leap.md')] })).total, 1)
  assert.equal((await repo.searchLibrary({ ...query, updatedAfter: '2026-01-01' })).total, 1, 'property dates never invent file modification dates')
  assert.equal(await readFile(join(root, 'Notes/leap.md'), 'utf8'), original)
  const changed = original.replace('2024-02-29', '2024-03-01')
  await writeFile(join(root, 'Notes/leap.md'), changed)
  assert.equal((await repo.searchLibrary(query)).total, 1)
  assert.equal((await repo.searchLibrary({ property: 'recorded', propertyDate: { after: '2024-03-01' } })).notes[0]?.path, 'Notes/leap.md')
  assert.equal(await readFile(join(root, 'Notes/leap.md'), 'utf8'), changed)
  const host = await editorHostFixture(runtime.ctx, 'calendar-search')
  const bridged = await host<{ total: number }>('library.search', { text: '', folder: '', property: 'recorded', propertyValue: undefined, propertyDate: {}, offset: 0 })
  assert.equal(bridged.total, 3, 'the original Host bridge retains an unbounded calendar filter')
  const info = await host<EditorInfo>('info')
  const request: Request = async (method, args = {}) => {
    assert.equal(isJsonValue(args), true, 'original Client transport admits JSON only')
    return host(method, args)
  }
  const client = new DocumentSession(info, request)
  try {
    assert.equal((await client.searchLibrary({ property: 'recorded', propertyValue: undefined, reuse: undefined, propertyDate: { after: undefined, before: undefined } })).total, 3)
    assert.equal((await client.searchLibrary({ property: 'recorded', propertyValue: '2024-02', propertyDate: undefined })).total, 3)
    assert.equal((await client.search({ property: 'recorded', propertyValue: undefined, propertyDate: {} })).total, 1)
  } finally { await client.dispose() }
})
