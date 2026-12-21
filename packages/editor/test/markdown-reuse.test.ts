import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureMarkdownFragment, markMarkdownReuse, markdownReuse, copyMarkdownContent, type MarkdownReusable } from '../src/shared/markdown-reuse.js'
import { markdownMetadata, frontmatterRegion } from '../src/shared/markdown-metadata.js'
import { markdownSummary } from '../src/shared/markdown-library.js'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

test('Markdown reuse metadata preserves body, mixed endings, comments and advanced unrelated fields', () => {
  const original = '\ufeff---\r\n# Keep comment\ncomplex: { nested: [1, true] }\r\ntags: [writing]\n---\r\n# Body\n\n**Exact** bytes.\r\n'
  const marked = markMarkdownReuse(original, 'template', 'Starter')
  assert.deepEqual(markdownReuse(marked), { kind: 'template', title: 'Starter' })
  assert.deepEqual(markdownMetadata(marked).properties.complex, { nested: [1, true] })
  assert.equal(marked.slice(frontmatterRegion(marked).end), original.slice(frontmatterRegion(original).end)); assert.match(marked, /# Keep comment\n/)
  const plain = markMarkdownReuse(marked); assert.equal(markdownReuse(plain), undefined)
  assert.equal(plain.slice(frontmatterRegion(plain).end), original.slice(frontmatterRegion(original).end))
  assert.equal(markdownSummary('Notes/a.md', marked).title, 'Starter'); assert.equal(markdownSummary('Notes/a.md', marked).reuse, 'template')
  assert.throws(() => markMarkdownReuse('---\nkey: [broken\n---\nBody', 'template', 'Name'), /Frontmatter/)
})
test('selected references carry outside definitions and fresh names without serializing rich text or code', () => {
  const original = '\ufeff# Note\r\n\nKeep **bold** [photo][PIC] and ![alt][pic], [pic][] and [pic].\r\n\n`[pic]`\n\n[pic]: ./image.svg "Caption"\r\n'
  const from = original.indexOf('Keep'), to = original.indexOf('\r\n', from), fragment = captureMarkdownFragment(original, from, to, 'fixed')
  assert.equal(fragment, 'Keep **bold** [photo][rove-fixed-0] and ![alt][rove-fixed-0], [pic][rove-fixed-0] and [pic][rove-fixed-0].\r\n\r\n[rove-fixed-0]: ./image.svg "Caption"')
  const body = captureMarkdownFragment(original, 1, original.length, 'whole')
  assert.match(body, /`\[pic\]`/); assert.equal((body.match(/\[rove-whole-0\]:/g) ?? []).length, 1)
  const inserted = captureMarkdownFragment(fragment, 0, fragment.length, 'again')
  assert.match(inserted, /\[rove-again-0\]:/); assert.doesNotMatch(inserted, /rove-fixed/)
  assert.throws(() => captureMarkdownFragment(original, from + 15, to, 'partial'), /complete Markdown link/)
})
test('template copies keep self links local; fragments retain their original document targets', () => {
  const original = '# Body\n\n![Image](./image.svg "caption")\n[Other](other.md#heading) [Self](source.md#section) [Section](#section)\n'
  const summaries = [markdownSummary('docs/source.md', original), markdownSummary('docs/other.md', '# Other\n')]
  const template = copyMarkdownContent(original, 'docs/source.md', 'Notes/Templates/starter.md', summaries)
  assert.match(template, /\.\.\/\.\.\/docs\/image.svg/); assert.match(template, /\[Self\]\(starter.md#section\)/); assert.match(template, /\[Section\]\(#section\)/)
  const fragment = copyMarkdownContent(original, 'docs/source.md', 'Notes/Fragments/piece.md', summaries, true)
  assert.match(fragment, /\[Self\]\(\.\.\/\.\.\/docs\/source.md#section\)/); assert.match(fragment, /\[Section\]\(\.\.\/\.\.\/docs\/source.md#section\)/)
  assert.throws(() => copyMarkdownContent('[[Missing]]', 'docs/source.md', 'Notes/copy.md', summaries), /ambiguous/)
})

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-reuse-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, text: string) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), text) }
  const version = async (path: string) => (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve(path, { cwd: root })))!.version
  return { root, runtime, repo, put, version, read: (path: string) => readFile(join(root, path), 'utf8') }
}
test('ordinary files own Markdown templates/fragments, local resources, discovery and future instances', async t => {
  const f = await fixture(t), original = '\ufeff---\r\ntags: [reference]\n---\r\n# Original\n\n![Local](image.svg) [Other](other.md)\r\n'
  await f.put('docs/source.md', original); await f.put('docs/image.svg', '<svg/>'); await f.put('docs/other.md', '# Other\n')
  const version = await f.version('docs/source.md')
  const template = await f.repo.captureMarkdownReuse({ path: 'docs/source.md', text: original, version, from: 0, to: original.length, title: 'Starter', kind: 'template' })
  assert.ok(template.path.startsWith('Notes/Templates/')); assert.equal(await f.read('docs/source.md'), original); assert.equal(await f.read('docs/image.svg'), '<svg/>')
  assert.deepEqual((await f.repo.searchLibrary({ reuse: 'template' })).notes.map(note => note.path), [template.path])
  assert.equal((await f.repo.searchMarkdownReuse({ reuse: 'template', tag: 'reference' })).total, 1)
  const first = await f.repo.instantiateMarkdownTemplate(template.path, template.version, 'First')
  assert.equal(markdownReuse(first.text), undefined); assert.match(first.text, /!\[Local\]\(\.\.\/docs\/image.svg\)/)
  const updated = template.text.replace('Original', 'Updated'); await f.put(template.path, updated)
  await assert.rejects(f.repo.instantiateMarkdownTemplate(template.path, template.version, 'Stale'), /changed/)
  const second = await f.repo.instantiateMarkdownTemplate(template.path, await f.version(template.path), 'Second')
  assert.match(second.text, /Updated/); assert.match(await f.read(first.path), /Original/)
  const from = original.indexOf('![Local]'), to = original.indexOf('\r\n', from)
  const fragment = await f.repo.captureMarkdownReuse({ path: 'docs/source.md', version, text: original, from, to, kind: 'fragment', title: 'Media piece' })
  const prepared = await f.repo.prepareMarkdownFragment(fragment.path, fragment.version, 'target.md')
  assert.equal(prepared.text, '![Local](docs/image.svg) [Other](docs/other.md)')
  assert.equal((await f.repo.searchLibrary({ reuse: 'fragment' })).notes[0]!.title, 'Media piece')
  assert.equal(await f.read('docs/source.md'), original); assert.equal(await f.read('docs/image.svg'), '<svg/>')
  const fresh = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => f.runtime.ctx.sandboxPolicy.resolve())
  assert.equal((await fresh.searchMarkdownReuse({ reuse: 'template' })).total, 1); assert.equal((await fresh.openMarkdownReuse(fragment.path)).kind, 'fragment')
})
test('stale sources, symlink destinations and read-only policies refuse new reusable files', async t => {
  const f = await fixture(t), text = '# Source\n'; await f.put('source.md', text); const version = await f.version('source.md')
  const capture = { path: 'source.md', text, version, from: 0, to: text.length, kind: 'template' as const, title: 'Starter' }
  await f.put('source.md', text + 'Changed\n'); await assert.rejects(f.repo.captureMarkdownReuse(capture), /changed/)
  capture.version = await f.version('source.md')
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) { if (property === 'sandboxMode') return 'read-only'; const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } }) as FileSystem
  const protectedRepo = new DocumentRepository(fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(protectedRepo.captureMarkdownReuse(capture), /policy/)
  await mkdir(join(f.root, 'Notes')); await symlink(join(f.root, 'Notes'), join(f.root, 'Notes/Templates'))
  await assert.rejects(f.repo.captureMarkdownReuse(capture), /symbolic links/)
  assert.equal(await f.read('source.md'), text + 'Changed\n')
})

test('Markdown fragment insertion retains exact raw bytes, manual saves, complete undo and navigation guards', async t => {
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } })
  const original = '\ufeff# Note\r\n\nDestination\r\n', fragment: MarkdownReusable = { path: 'Notes/Fragments/piece.md', version: 'f1', text: 'fragment', title: 'Piece', kind: 'fragment' }
  const files = new Map([['target.md', { text: original, version: '1' }], ['other.md', { text: 'Other\n', version: '2' }]])
  let gate: Promise<void> | undefined, release!: () => void, writes = 0, captured: Record<string, unknown> | undefined
  const request = (async (method, args) => {
    if (method === 'open') return { ...files.get(String(args!.path)), path: args!.path }
    if (method === 'files.openReuse') { assert.deepEqual(JSON.parse(JSON.stringify(args)), args); return fragment }
    if (method === 'files.captureReuse') { assert.deepEqual(JSON.parse(JSON.stringify(args)), args); captured = args; return fragment }
    if (method === 'files.prepareFragment') { await gate; return { text: '**Reusable**\n\nContent\r\n' } }
    if (method === 'save') { writes++; const file = files.get(String(args!.path))!; file.text = String(args!.text); file.version = String(Number(file.version) + 1); return { version: file.version } }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { fileSync: true, name: 'reuse', workspaceId: 'reuse-fixture', root: '/workspace', maxBytes: 1048576, settings: { revision: 0, writable: true, value: { autoSave: false, fontFamily: 'monospace', fontSize: 14, lineNumbers: false, lineWrapping: true, tabSize: 2 } } }
  const editor = new EditorController(info, request, () => {}); t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await editor.open('target.md'); await editor.reusableFile(fragment.path)
  const state = editor.getSnapshot(), from = state.text.indexOf('Destination'), target = { ...state, from, to: from + 'Destination'.length }
  await editor.insertReusableFragment(fragment, target); assert.equal(writes, 0)
  const draft = original.replace('Destination', '**Reusable**\n\nContent\r\n')
  await editor.saveReusable('template', 'Unsaved starting point', editor.getSnapshot())
  assert.equal(captured!.text, draft); assert.equal(captured!.version, '1'); assert.equal(writes, 0)
  await editor.saveReusable('fragment', 'Whole draft body', editor.getSnapshot())
  assert.equal(captured!.from, 1); assert.equal(captured!.to, draft.length); assert.equal(writes, 0)
  await editor.save(); assert.equal(files.get('target.md')!.text, original.replace('Destination', '**Reusable**\n\nContent\r\n'))
  editor.undo(); await editor.save(); assert.equal(files.get('target.md')!.text, original)
  gate = new Promise<void>(resolve => { release = resolve }); const expected = editor.getSnapshot(), pending = editor.insertReusableFragment(fragment, { ...expected, from, to: from + 11 })
  await new Promise(resolve => setTimeout(resolve, 20)); await editor.open('other.md'); release()
  await assert.rejects(pending, /insertion document changed/); assert.equal(editor.getSnapshot().text, 'Other\n'); assert.equal(files.get('target.md')!.text, original)
})

test('converted native templates use guarded configured Markdown creation and retain original sources', async t => {
  const f = await fixture(t), initial = await f.repo.create('Native starter')
  const native = { ...initial.document, reuse: 'template' as const, tags: ['writing'] }
  await f.put(initial.path, JSON.stringify(native)); const version = await f.version(initial.path)
  const source = '---\ntags: [writing]\nrove-reuse: template\n---\n# Starter\n\n![Image](../media/image.svg)\n'
  await f.put('media/image.svg', '<svg/>')
  f.repo.setLibraryFolders(['Library/Personal', 'Notes'])
  const result = await f.repo.instantiateConvertedTemplate(initial.path, version, source, 'Converted')
  assert.ok(result.path.startsWith('Library/Personal/Converted-'))
  assert.equal(markdownReuse(result.text), undefined)
  assert.match(result.text, /\.\.\/\.\.\/media\/image.svg/)
  assert.deepEqual(markdownMetadata(result.text).tags, ['writing'])
  assert.deepEqual(JSON.parse(await f.read(initial.path)), native)
  assert.equal(await f.read(result.path), result.text)
  const next = await f.repo.instantiateConvertedTemplate(initial.path, version, source, 'Converted')
  assert.notEqual(next.path, result.path)
  await f.put(initial.path, JSON.stringify({ ...native, title: 'Changed' }))
  await assert.rejects(f.repo.instantiateConvertedTemplate(initial.path, version, source, 'Stale'), /changed/)
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) { if (property === 'sandboxMode') return 'read-only'; const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } }) as FileSystem
  const protectedRepo = new DocumentRepository(fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(protectedRepo.instantiateConvertedTemplate(initial.path, await f.version(initial.path), source, 'Denied'), /policy/)
  await assert.rejects(f.repo.instantiateConvertedTemplate(initial.path, await f.version(initial.path), 'x'.repeat(1048577), 'Too large'), /1 MiB/)
})

test('converted fragments retain raw Markdown bytes and reject a changed destination after source validation', async t => {
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } })
  const original = '\ufeff---\r\nkeep: yes\n---\r\nBefore **target** after.\r\n', files = new Map([['target.md', { text: original, version: '1' }], ['other.md', { text: 'Other\n', version: '2' }]])
  let writes = 0
  const request = (async (method, args) => {
    if (method === 'open') return { ...files.get(String(args!.path)), path: args!.path }
    if (method === 'save') { writes++; const file = files.get(String(args!.path))!; file.text = String(args!.text); file.version = String(Number(file.version) + 1); return { version: file.version } }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { fileSync: true, name: 'converted', workspaceId: 'converted-fixture', root: '/workspace', maxBytes: 1048576, settings: { revision: 0, writable: true, value: { autoSave: false, fontFamily: 'monospace', fontSize: 14, lineNumbers: false, lineWrapping: true, tabSize: 2 } } }
  const editor = new EditorController(info, request, () => {}); t.after(() => { editor.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  await editor.open('target.md')
  const state = editor.getSnapshot(), from = state.text.indexOf('**target**'), expected = { ...state, from, to: from + 10 }
  const converted = '**Copied** [attachment](media/file.pdf)'
  await editor.insertConvertedFragment(converted, expected, async () => {})
  assert.equal(writes, 0); await editor.save(); assert.equal(files.get('target.md')!.text, original.replace('**target**', converted))
  editor.undo(); await editor.save(); assert.equal(files.get('target.md')!.text, original)
  await assert.rejects(editor.insertConvertedFragment('Never inserted', { ...editor.getSnapshot(), from, to: from + 10 }, async () => { await editor.open('other.md') }), /insertion document changed|selection changed|document changed/)
  assert.equal(editor.getSnapshot().text, 'Other\n'); assert.equal(files.get('target.md')!.text, original)
})
