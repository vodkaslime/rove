import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { EditorService } from '../src/client/service.js'
import type { EditorInfo, Request } from '../src/client/controller.js'
import type { DocumentBlock } from '../src/shared/document.js'
import { MarkdownExportRun } from '../src/client/markdown-export-run.js'
import { encodeMarkdownPackage, markdownPackagePath, markdownPackageSource } from '../src/shared/markdown-export.js'
import { readDocumentArchive } from '../src/shared/document-portability.js'

const source = '\ufeff---\r\ntags: [portable]\n---\r\n# Portable\n\nBefore **bold text** after.\r\n\n![Image][shot]\n\n[shot]: ../media/图%20one.svg\n\n[Original](../files/data.txt)\n'
const path = 'docs/writing.md', image = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="green"/></svg>'
const signal = () => new AbortController().signal
const parse = (text: string): DocumentBlock[] => text.trim().split(/\n\s*\n/).map(text => ({ id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'text', text, styles: {} }] }))
const noRender = async () => { throw new Error('Markdown source export must not convert the file.') }
function gate() { let release!: () => void; const promise = new Promise<void>(resolve => { release = resolve }); return { promise, release } }

async function fixture(t: test.TestContext, initial = source) {
  const root = await mkdtemp(join(tmpdir(), 'rove-md-export-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, text: string) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), text) }
  await put(path, initial); await put('media/图 one.svg', image); await put('files/data.txt', 'Local attachment\n'); await put('other.md', 'Other note\n')
  let writes = 0, hold: { entered: ReturnType<typeof gate>; work: ReturnType<typeof gate> } | undefined
  const request = (async (method, args) => {
    if (method === 'open') {
      const location = await runtime.ctx.fs.resolve(String(args!.path), { cwd: root }), stat = await runtime.ctx.fs.stat(location)
      if (!stat) throw new Error('The file is missing.')
      return { path: args!.path, text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(await runtime.ctx.fs.readBytes(location, undefined, 1048576)), version: stat.version }
    }
    if (method === 'files.resource') { if (hold) { hold.entered.release(); await hold.work.promise }; return repo.sourceResource(String(args!.path), Number(args!.offset), Number(args!.length)) }
    if (method === 'notes.asset') return repo.asset(String(args!.path), Number(args!.offset), Number(args!.length))
    if (method === 'notes.resolveLink') return repo.resolveLink(String(args!.id))
    if (method === 'library.resolveLink') return repo.resolveLibraryLink({ from: String(args!.from), href: String(args!.href), wiki: args!.wiki === true })
    if (method === 'save') { writes++; throw new Error('Export cannot save the source.') }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { fileSync: true, name: 'exports', workspaceId: 'workspace', root, maxBytes: 1048576, settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineNumbers: true, lineWrapping: true, tabSize: 2, autoSave: false } } }
  const service = new EditorService(), editor = service.create(info, request), runs: MarkdownExportRun[] = []
  await editor.open(path)
  assert.equal(editor.getSnapshot().error, '')
  assert.equal(editor.getSnapshot().path, path)
  const create = () => { const run = new MarkdownExportRun(editor, editor.documents); runs.push(run); return run }
  t.after(async () => { hold?.work.release(); runs.forEach(run => run.dispose()); await service.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  return { root, editor, notes: editor.documents, create, put, writes: () => writes,
    hold() { hold = { entered: gate(), work: gate() }; return hold },
    edit(from: number, to: number, text: string) { editor.applyEdit({ ...editor.getSnapshot(), from, to, text }) } }
}

test('Markdown package preserves exact source bytes and nested relative resources, with an explicit import source', () => {
  const bytes = encodeMarkdownPackage(path, source, { 'media/图 one.svg': Buffer.from(image), 'files/data.txt': Buffer.from('data') }, [], '<h1>Reading copy</h1>')
  const files = readDocumentArchive(bytes)
  assert.equal(markdownPackageSource(files), 'files/docs/writing.md')
  assert.deepEqual(Buffer.from(files['files/docs/writing.md']!), Buffer.from(source))
  assert.equal(Buffer.from(files['files/media/图 one.svg']!).toString(), image)
  assert.equal(Buffer.from(files['document.html']!).toString(), '<h1>Reading copy</h1>')
  delete files['files/media/图 one.svg']; assert.throws(() => markdownPackageSource(files), /Invalid/)
})

test('Markdown archive paths and manifest validation reject collisions and unsafe destinations', () => {
  for (const path of ['../note.md', '/tmp/note.md', 'bad\\name.md', 'a//note.md', 'CON.md', 'a./note.md', 'a?.md']) assert.throws(() => markdownPackagePath(path), /path/)
  assert.throws(() => encodeMarkdownPackage(path, source, { [path]: Buffer.from('Other') }, []), /conflicts/)
  assert.throws(() => markdownPackageSource({ 'manifest.json': Buffer.from('null') }), /Invalid/)
  const files = readDocumentArchive(encodeMarkdownPackage(path, source, {}, []))
  const manifest = JSON.parse(Buffer.from(files['manifest.json']!).toString()); manifest.source = '../outside.md'
  files['manifest.json'] = Buffer.from(JSON.stringify(manifest)); assert.throws(() => markdownPackageSource(files), /Invalid/)
})

test('ordinary filesystem export retains relative attachments and manual drafts without saving or consuming undo', async t => {
  const f = await fixture(t), at = f.editor.getSnapshot().text.indexOf('bold text')
  f.edit(at, at + 9, 'manual draft')
  const run = f.create(), preview = await run.prepare('markdown', parse, signal())
  assert.deepEqual(preview.assets.sort(), ['files/data.txt', 'media/图 one.svg'])
  const files = readDocumentArchive(await run.package(noRender, signal()))
  assert.deepEqual(Buffer.from(files['files/docs/writing.md']!), Buffer.from(source.replace('bold text', 'manual draft')))
  assert.equal(await readFile(join(f.root, path), 'utf8'), source); assert.equal(f.writes(), 0)
  f.editor.undo(); assert.equal(f.editor.getSnapshot().dirty, false)
  assert.equal(await readFile(join(f.root, path), 'utf8'), source)
})

test('source typing and external writes invalidate captured exports without overwriting either file', async t => {
  const f = await fixture(t), first = f.create(); await first.prepare('markdown', parse, signal())
  f.edit(0, 0, 'New '); await assert.rejects(first.package(noRender, signal()), /changed/)
  f.editor.undo()
  const next = f.create(); await next.prepare('markdown', parse, signal())
  await f.put(path, source + '\nOutside edit.\n')
  await assert.rejects(next.package(noRender, signal()), /changed/)
  assert.match(await readFile(join(f.root, path), 'utf8'), /Outside edit/); assert.equal(f.writes(), 0)
})

test('changed and missing local attachments refuse export instead of using stale preview bytes', async t => {
  const f = await fixture(t), run = f.create(); await run.prepare('markdown', parse, signal())
  await f.put('files/data.txt', 'Other attachment\n'); await assert.rejects(run.package(noRender, signal()), /changed/)
  await rm(join(f.root, 'media/图 one.svg'))
  await assert.rejects(f.create().prepare('markdown', parse, signal()), /unavailable|missing|ENOENT/i)
  assert.equal(await readFile(join(f.root, path), 'utf8'), source)
})

test('navigation and editor module disposal withdraw an export even when the source bytes are unchanged', async t => {
  const f = await fixture(t), run = f.create(); await run.prepare('markdown', parse, signal())
  await f.editor.open('other.md'); assert.throws(() => run.check(), /changed/)
  await f.editor.open(path); const next = f.create(); await next.prepare('markdown', parse, signal())
  await f.notes.dispose(); assert.throws(() => next.check(), /changed/)
})

test('cancelled attachment reads settle without waiting for an unresponsive provider and cannot publish later', async t => {
  const f = await fixture(t), run = f.create(), held = f.hold(), controller = new AbortController()
  const work = run.prepare('markdown', parse, controller.signal)
  await held.entered.promise; controller.abort()
  await assert.rejects(work, /cancelled/); held.work.release()
  assert.equal(f.writes(), 0)
})

test('embedded Markdown is frozen for the reading copy and rechecked after rendering', async t => {
  const f = await fixture(t, '# Root\n\n![[../other.md]]\n'), run = f.create()
  const preview = await run.prepare('html', parse, signal())
  assert.match(JSON.stringify(preview.document), /Other note/)
  await assert.rejects(run.package(async () => { await f.put('other.md', 'Newer embedded note\n'); return '<p>Old reading copy</p>' }, signal()), /changed/)
  assert.equal(f.writes(), 0)
})

test('reading export refuses expansion truncation while the original Markdown package remains available', async t => {
  const f = await fixture(t, Array.from({ length: 1002 }, (_, i) => 'Paragraph ' + i).join('\n\n')), run = f.create()
  await assert.rejects(run.prepare('html', parse, signal()), /expansion limit/)
  const next = f.create(); await next.prepare('markdown', parse, signal())
  const files = readDocumentArchive(await next.package(noRender, signal()))
  assert.match(Buffer.from(files['files/docs/writing.md']!).toString(), /Paragraph 1001/)
})

test('original resource policy refuses a symlink escaping the workspace', async t => {
  const f = await fixture(t, '![Outside](../media/outside.txt)\n'), outside = await mkdtemp(join(tmpdir(), 'rove-md-export-outside-'))
  t.after(() => rm(outside, { recursive: true, force: true }))
  await writeFile(join(outside, 'outside.txt'), 'Outside original')
  await symlink(join(outside, 'outside.txt'), join(f.root, 'media/outside.txt'))
  await assert.rejects(f.create().prepare('markdown', parse, signal()))
  assert.equal(await readFile(join(outside, 'outside.txt'), 'utf8'), 'Outside original')
})

test('failed reading preparation releases frozen preview media and a retry can finish', async t => {
  const f = await fixture(t), run = f.create(), create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL)
  const allocated = new Set<string>(), released = new Set<string>()
  t.mock.method(URL, 'createObjectURL', (blob: Blob) => { const url = create(blob); allocated.add(url); return url })
  t.mock.method(URL, 'revokeObjectURL', (url: string) => { released.add(url); revoke(url) })
  await rm(join(f.root, 'files/data.txt'))
  await assert.rejects(run.prepare('html', parse, signal()))
  assert.ok(allocated.size > 0); assert.deepEqual(released, allocated)
  await f.put('files/data.txt', 'Restored attachment')
  await run.prepare('html', parse, signal())
  assert.ok(allocated.size > released.size)
  await f.notes.dispose(); assert.deepEqual(released, allocated)
})
