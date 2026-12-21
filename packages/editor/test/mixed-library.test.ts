import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DocumentRepository } from '../src/host/documents.js'
import { DocumentIndex } from '../src/host/library-index.js'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { DocumentSession } from '../src/client/documents.js'
import { libraryFileId, libraryFilePath, markdownSummary } from '../src/shared/markdown-library.js'
import { validateNavigation } from '../src/shared/library.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import { EditorController } from '../src/client/controller.js'
import { openLibraryDocument } from '../src/client/library-navigation.js'
import type { NoteRecord } from '../src/shared/document.js'

test('one saved-content library discovers and searches exact Markdown alongside structured notes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-mixed-library-')), outside = await mkdtemp(join(tmpdir(), 'rove-mixed-outside-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root)
  const note = await repo.create('Shared title')
  const original = '\uFEFF---\r\ntitle: Unparsed metadata\r\n---\r\n# Shared **title**\r\n\r\nfirst paragraph\n' + 'retained content\n'.repeat(35) + 'needle-deep 中文\r\n[[unknown syntax]]\n'
  await mkdir(join(root, 'docs')); await writeFile(join(root, 'README.md'), original); await writeFile(join(root, 'docs/README.MARKDOWN'), '# Shared title\nother needle-deep\n')
  for (const folder of ['node_modules/pkg', '.rove', '.git', 'vendor/pkg', 'dist', 'Notes/assets']) {
    await mkdir(join(root, folder), { recursive: true }); await writeFile(join(root, folder, 'excluded.md'), '# Excluded needle-deep')
  }
  await writeFile(join(outside, 'outside.md'), '# Outside needle-deep')
  await symlink(outside, join(root, 'outside')); await symlink(join(root, 'docs'), join(root, 'alias'))
  await symlink(join(root, 'README.md'), join(root, 'alias.md')); await symlink(join(root, 'README.md'), join(root, 'docs/alias.md'))
  const listed = await repo.list(true)
  assert.deepEqual(listed.notes.map(row => row.id), [note.document.id])
  assert.deepEqual(listed.markdown?.map(row => row.path).sort(), ['README.md', 'docs/README.MARKDOWN'])
  assert.ok(listed.markdown?.every(row => row.title === 'Shared title'))
  const all = await repo.searchLibrary({ text: 'Shared title', limit: 1 })
  assert.equal(all.total, 3); assert.equal(all.notes[0]?.id, note.document.id)
  assert.notEqual((await repo.searchLibrary({ text: 'Shared title', limit: 1, offset: 1 })).notes[0]?.id, note.document.id)
  const deep = await repo.searchLibrary({ text: 'needle-deep 中文' })
  assert.deepEqual(deep.notes.map(row => row.path), ['README.md']); assert.match(deep.notes[0]!.excerpt, /needle-deep 中文/)
  assert.deepEqual((await repo.searchLibrary({ text: 'needle-deep', folder: 'docs' })).notes.map(row => row.path), ['docs/README.MARKDOWN'])
  assert.deepEqual((await repo.searchLibrary({ folder: '.' })).notes.map(row => row.path), ['README.md'])
  const order = [libraryFileId('docs/README.MARKDOWN'), note.document.id, libraryFileId('README.md')]
  assert.deepEqual((await repo.searchLibrary({ documentIds: order, order: 'given' })).notes.map(row => row.id), order)
  assert.equal((await repo.searchLibrary({ updatedBefore: '2099-01-01' })).total, 1, 'unknown file dates are not invented')
  assert.equal(await readFile(join(root, 'README.md'), 'utf8'), original)
  await writeFile(join(root, 'README.md'), '# Changed outside\nnew-search-token\n')
  assert.equal((await repo.searchLibrary({ text: 'new-search-token' })).notes[0]?.title, 'Changed outside')
  await rm(join(root, 'docs/README.MARKDOWN'))
  assert.equal((await repo.list(true)).markdown?.length, 1)
  await writeFile(join(root, 'binary.md'), Buffer.from([0xff, 0, 4]))
  await writeFile(join(root, 'large.md'), 'x'.repeat(1048577))
  const partial = await repo.list(true)
  assert.deepEqual(partial.markdown?.map(row => row.path), ['README.md'])
  assert.ok(partial.errors.some(row => row.path === 'binary.md')); assert.ok(partial.errors.some(row => row.path === 'large.md'))
  assert.equal(partial.notes[0]?.id, note.document.id)
})

test('Markdown summaries use visible headings without executing or rewriting source', () => {
  assert.equal(markdownSummary('docs/example.md', '---\ntitle: Hidden\n---\n```md\n# not a heading\n```\n# A [useful](https://example.com) title\n<script>unsafe()</script>').title, 'A useful title')
  assert.equal(markdownSummary('docs/fallback.md', '## only secondary heading').title, 'fallback')
  const path = 'docs/中文 # %.md'
  assert.equal(libraryFilePath(libraryFileId(path)), path)
  for (const bad of ['file:%', 'file:..%2Foutside.md', 'file:%2Fabsolute.md', 'file:folder%5Cescape.md', 'file:docs/alias.md']) assert.equal(libraryFilePath(bad), undefined)
})

test('invalid library queries fail before starting any filesystem traversal', async () => {
  let calls = 0
  const index = new DocumentIndex({} as FileSystem, async () => { calls++; throw new Error('Unexpected traversal') }, async () => { throw new Error('Unexpected read') })
  await assert.rejects(index.search({ limit: 201 }), /search page/)
  await assert.rejects(index.search({ updatedAfter: '2026-02-30' }), /ISO date/)
  await assert.rejects(index.search({ documentIds: ['file:..%2Foutside.md'] }), /search identities/)
  assert.equal(calls, 0)
})

test('mixed recents, favorites and history persist while failed navigation retains its cursor', async t => {
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const sessions: DocumentSession[] = []
  t.after(async () => { for (const session of sessions) await session.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  const info: EditorInfo = { name: 'mixed', workspaceId: 'mixed', root: '/workspace', maxBytes: 1048576, settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineNumbers: true, lineWrapping: true, tabSize: 2 } } }
  const first = markdownSummary('one.md', '# One'), second = markdownSummary('two.md', '# Two')
  const request = (async (method: string) => { if (method === 'notes.list') return { notes: [], markdown: [first, second], errors: [] }; throw new Error(method) }) as Request
  const notes = new DocumentSession(info, request); sessions.push(notes)
  await notes.initialize(); notes.visitFile(first.path); notes.toggleFavorite(first.id); notes.visitFile(second.path); notes.selectSurface('source')
  assert.equal(notes.canTravel(-1), true)
  await assert.rejects(notes.travel(-1, async () => { throw new Error('Missing file') }), /Missing file/)
  assert.equal(notes.getSnapshot().navigation.cursor, 1)
  let opened = ''
  await notes.travel(-1, async path => { opened = path; return true })
  assert.equal(opened, first.path); assert.equal(notes.getSnapshot().navigation.cursor, 0)
  assert.equal(notes.canTravel(1), true)
  await notes.dispose()
  const reopened = new DocumentSession(info, request)
  sessions.push(reopened)
  await reopened.initialize()
  assert.deepEqual(reopened.getSnapshot().navigation.favorites, [first.id])
  assert.deepEqual(reopened.getSnapshot().navigation.recents, [first.id, second.id])
  assert.equal(reopened.getSnapshot().navigation.cursor, 0)
  assert.equal(reopened.getSnapshot().navigation.surface, 'source')
  assert.deepEqual(validateNavigation({ favorites: [first.id, 'file:..%2Fbad.md'], recents: [], trail: [], cursor: -1 }).favorites, [first.id])
})

test('new search results route by format, retain source undo and refuse competing cross-format reads', async t => {
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const info: EditorInfo = { name: 'navigation-race', workspaceId: 'mixed', root: '/workspace', maxBytes: 1048576, settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineNumbers: true, lineWrapping: true, tabSize: 2 } } }
  const native: NoteRecord = { path: 'Notes/native.rove.json', version: 'v1', document: { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native', createdAt: '2026-12-11T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', blocks: [], tags: [], properties: {} } }
  let releaseFile: (() => void) | undefined, releaseNative: (() => void) | undefined, holdNative = false
  const request = (async (method: string) => {
    if (method === 'notes.list') return { notes: [], markdown: [], errors: [] }
    if (method === 'notes.open') { if (holdNative) await new Promise<void>(resolve => { releaseNative = resolve }); return structuredClone(native) }
    if (method === 'open') { await new Promise<void>(resolve => { releaseFile = resolve }); return { path: 'new.md', text: '# Newly discovered\n', version: 'f1' } }
    throw new Error(method)
  }) as Request
  const notes = new DocumentSession(info, request), editor = new EditorController(info, request, () => {})
  t.after(async () => { releaseFile?.(); releaseNative?.(); editor.dispose(); await notes.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await notes.initialize()
  const opening = openLibraryDocument(notes, editor, 'new.md')
  assert.equal(editor.getSnapshot().busy, true)
  await assert.rejects(openLibraryDocument(notes, editor, native.path), /Wait for the current document operation/)
  releaseFile!(); assert.equal(await opening, 'source')
  assert.equal(notes.libraryEntries()[0]?.title, 'Newly discovered')
  notes.toggleFavorite(libraryFileId('new.md')); assert.deepEqual(notes.getSnapshot().navigation.favorites, [libraryFileId('new.md')])
  const current = editor.getSnapshot()
  editor.applyEdit({ ...current, from: current.text.length, to: current.text.length, text: 'keep this draft' })
  holdNative = true
  const switching = openLibraryDocument(notes, editor, native.path)
  assert.equal(notes.getSnapshot().loading, true)
  await assert.rejects(openLibraryDocument(notes, editor, 'new.md'), /Wait for the current document operation/)
  releaseNative!(); assert.equal(await switching, 'document')
  assert.equal(await openLibraryDocument(notes, editor, 'new.md'), 'source')
  assert.match(editor.getSnapshot().text, /keep this draft/)
  editor.undo(); assert.equal(editor.getSnapshot().text, '# Newly discovered\n')
})

test('Markdown properties and tags share native filters while invalid metadata keeps files discoverable', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-frontmatter-index-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root)
  const original = '---\ntags: [dev, 中文]\nstatus: ready\nscore: 3\n---\n# Visible title\nbody needle\n'
  await writeFile(join(root, 'valid.md'), original)
  await writeFile(join(root, 'invalid.md'), '---\nstatus: one\nstatus: two\n---\n# Invalid metadata\nbody needle\n')
  assert.deepEqual((await repo.searchLibrary({ tag: '#DEV' })).notes.map(note => note.path), ['valid.md'])
  assert.equal((await repo.searchLibrary({ property: 'status', propertyValue: 'ready' })).total, 1)
  assert.equal((await repo.searchLibrary({ property: 'score', propertyValue: '3' })).total, 1)
  const all = await repo.searchLibrary({ text: 'body needle' })
  assert.equal(all.total, 2); assert.ok(all.errors.some(error => error.path === 'invalid.md' && /Frontmatter/.test(error.message)))
  assert.equal((await repo.searchLibrary({ text: 'body needle' })).errors.length, 1, 'cached warnings remain visible')
  assert.equal((await repo.searchLibrary({ updatedBefore: '2099-01-01' })).total, 0)
  await writeFile(join(root, 'valid.md'), original.replace('ready', 'changed').replace('dev, 中文', 'other'))
  assert.equal((await repo.searchLibrary({ tag: 'dev' })).total, 0)
  assert.equal((await repo.searchLibrary({ property: 'status', propertyValue: 'changed' })).total, 1)
  await writeFile(join(root, 'invalid.md'), '# Repaired\nbody needle\n')
  assert.equal((await repo.searchLibrary({ text: 'body needle' })).errors.length, 0)
})
