import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { markdownResources, markdownResourceLink, resourceUrl, workspaceAsset, withMarkdownAttachmentDrafts } from '../src/shared/markdown-resources.js'
import { workspaceReference } from '../src/shared/source-files.js'
import { documentAsset } from '../src/shared/media.js'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
async function until(check: () => boolean) { for (let i = 0; i < 200 && !check(); i++) await pause(10); assert.ok(check(), 'the pending operation settled') }
function gate() { let release!: () => void; const promise = new Promise<void>(resolve => { release = resolve }); return { promise, release } }
const info: EditorInfo = { fileSync: true, name: 'resources', workspaceId: 'markdown-resources', root: '/workspace', maxBytes: 1048576,
  settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: true, tabSize: 2 } } }

function fixture(t: test.TestContext) {
  const storage = new Map<string, string>(), files = new Map<string, { text: string; version: string }>(), uploads: FileAttachmentRef[] = [], imports: FileAttachmentRef[] = []
  const destinations: unknown[] = []
  let version = 0, uploadGate: ReturnType<typeof gate> | undefined, importGate: ReturnType<typeof gate> | undefined, importName: string | undefined, importError = '', errorName: string | undefined
  const controllers: EditorController[] = []
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
  const put = (path: string, text: string) => files.set(path, { text, version: String(++version) })
  const request = (async (method, args) => {
    if (method === 'open') { const file = files.get(args!.path as string); if (!file) throw new Error('missing'); return { ...file, path: args!.path } }
    if (method === 'files.observe') return (args!.documents as { path: string; version: string }[]).map(row => ({ ...row, ...(files.get(row.path)?.version !== row.version ? { file: files.get(row.path) } : {}) }))
    if (method === 'save') {
      const path = args!.path as string, before = files.get(path)
      if (before ? before.version !== args!.version : args!.version !== null) throw new Error('FS_STALE_VERSION')
      put(path, args!.text as string); return { version: files.get(path)!.version }
    }
    if (method === 'notes.importAsset') {
      const ref = args!.ref as FileAttachmentRef; imports.push(ref); destinations.push(args!.folder)
      if (!importName || ref.name === importName) await importGate?.promise
      if (importError && (!errorName || ref.name === errorName)) throw new Error(importError)
      const path = `Notes/assets/${ref.attachmentId.slice(7)}/${ref.name}`
      return { path, name: ref.name, mediaType: args!.mediaType, bytes: ref.bytes, url: resourceUrl(path) }
    }
    throw new Error(method)
  }) as Request
  const upload = async (file: File): Promise<FileAttachmentRef> => {
    await uploadGate?.promise
    const ref = { attachmentId: 'sha256:' + createHash('sha256').update(new Uint8Array(await file.arrayBuffer())).digest('hex'), name: file.name, bytes: file.size } as FileAttachmentRef
    uploads.push(ref); return ref
  }
  const create = () => { const editor = new EditorController(info, request, () => {}, undefined, upload); controllers.push(editor); return editor }
  const editor = create()
  t.after(() => { uploadGate?.release(); importGate?.release(); for (const controller of controllers) controller.dispose(); Reflect.deleteProperty(globalThis, 'localStorage') })
  return { editor, create, files, imports, uploads, destinations, storage, put, holdUpload: () => uploadGate = gate(), holdImport: (name?: string) => { importName = name; return importGate = gate() }, failImport: (error: string, name?: string) => { importError = error; errorName = name },
    edit: (from: number, to: number, text: string) => editor.applyEdit({ ...editor.getSnapshot(), from, to, text }) }
}

test('image replacement waits for the original import, maps surrounding edits and saves one reversible occurrence', async t => {
  const f = fixture(t), held = f.holdImport(), original = '\ufeff# Images\r\n\n![First|160x80][shared]\r\n\n![Peer][shared]\n\n[shared]: media/old.png "Caption"\n'
  f.put('images.md', original); await f.editor.open('images.md')
  const captured = f.editor.captureMarkdownImage(f.editor.getSnapshot().text.indexOf('!'))
  await f.editor.applyMarkdownImage(captured, captured.target.resource, new File(['new image'], 'replacement.png', { type: 'image/png' }))
  await until(() => f.imports.length === 1)
  assert.equal(f.files.get('images.md')!.text, original)
  assert.equal(f.editor.attachmentImports()[0]!.image!.previous.path, 'media/old.png')
  f.edit(1, 1, 'Prelude\n'); const before = f.editor.recoveryDraft().text
  held.release(); await until(() => !f.editor.hasAttachmentImports()); await f.editor.save()
  const after = f.files.get('images.md')!.text, resources = markdownResources('images.md', after)
  assert.equal(resources.length, 2); assert.equal(resources[0]!.name, 'replacement.png')
  assert.equal(resources[0]!.alt, 'First'); assert.equal(resources[0]!.title, 'Caption'); assert.equal(resources[0]!.width, 160); assert.equal(resources[0]!.height, 80)
  assert.equal(resources[1]!.path, 'media/old.png'); assert.ok(after.includes('[shared]: media/old.png "Caption"'))
  f.editor.undo(); await f.editor.save(); assert.equal(f.files.get('images.md')!.text, before)
  f.editor.redo(); await f.editor.save(); assert.equal(f.files.get('images.md')!.text, after)
})
test('changed image definitions refuse queued replacement and explicit caret recovery retains the requested presentation', async t => {
  const f = fixture(t), held = f.holdImport(), original = '# Images\n\n![First][shared]\n\n[shared]: media/old.png "Caption"\n'
  f.put('images.md', original); await f.editor.open('images.md')
  const captured = f.editor.captureMarkdownImage(original.indexOf('!'))
  await f.editor.applyMarkdownImage(captured, { alt: 'Retained | description', title: 'Retained caption', width: 96 }, new File(['new'], 'replacement.png'))
  await until(() => f.imports.length === 1)
  const at = f.editor.getSnapshot().text.indexOf('old.png'); f.edit(at, at + 7, 'other.png')
  const before = f.editor.recoveryDraft().text
  held.release(); await until(() => !f.editor.attachmentImports()[0]!.busy)
  const pending = f.editor.attachmentImports()[0]!
  assert.equal(pending.at, null); assert.equal(pending.replace, undefined); assert.ok(pending.image); assert.equal(f.editor.recoveryDraft().text, before)
  f.editor['dispatch']({ selection: { anchor: f.editor['state'].doc.length } })
  await f.editor.retryAttachment(pending.id, undefined, true)
  assert.equal(f.editor.hasAttachmentImports(), false)
  const resources = markdownResources('images.md', f.editor.recoveryDraft().text)
  assert.equal(resources[0]!.path, 'media/other.png'); assert.equal(resources[1]!.alt, 'Retained | description'); assert.equal(resources[1]!.title, 'Retained caption'); assert.equal(resources[1]!.width, 96)
  assert.equal(f.uploads.length, 1); assert.equal(f.imports.length, 1)
})
test('failed image replacements recover durable metadata and receipts without uploading twice', async t => {
  const f = fixture(t), original = '> ![Multiple\n> lines](old.png "Caption")\n'
  f.put('images.md', original); await f.editor.open('images.md'); f.failImport('Write denied')
  const captured = f.editor.captureMarkdownImage(original.indexOf('!'))
  await f.editor.applyMarkdownImage(captured, { alt: captured.target.resource.alt, title: 'Recovered caption', width: 120 }, new File(['new'], 'replacement.png'))
  await until(() => !f.editor.attachmentImports()[0]!.busy)
  assert.equal(f.editor.recoveryDraft().text, original)
  assert.equal(f.editor.recoveryDraft().attachments![0]!.replace!.kind, 'image')
  f.editor.dispose(); f.failImport(''); const restored = f.create()
  await until(() => !restored.hasAttachmentImports()); await restored.save()
  const saved = f.files.get('images.md')!.text, image = markdownResources('images.md', saved)[0]!
  assert.equal(image.alt, 'Multiple\nlines'); assert.equal(image.title, 'Recovered caption'); assert.equal(image.width, 120); assert.equal(f.uploads.length, 1)
  restored.undo(); assert.equal(restored.recoveryDraft().text, original); restored.redo(); assert.equal(restored.recoveryDraft().text, saved)
})
test('cancelled image replacement never rewrites source and invalid retry files cannot erase its receipt', async t => {
  const f = fixture(t), held = f.holdUpload(), original = '![Image](old.png)\n'
  f.put('images.md', original); await f.editor.open('images.md')
  const captured = f.editor.captureMarkdownImage(0)
  await assert.rejects(f.editor.applyMarkdownImage(captured, captured.target.resource, new File(['bad'], 'file.txt')), /image file/)
  await f.editor.applyMarkdownImage(captured, captured.target.resource, new File(['new'], 'replacement.png'))
  f.editor.cancelAttachment(f.editor.attachmentImports()[0]!.id); held.release(); await pause(30)
  assert.equal(f.editor.recoveryDraft().text, original); assert.equal(f.editor.hasAttachmentImports(), false)
  f.failImport('Unavailable'); await f.editor.applyMarkdownImage(captured, captured.target.resource, new File(['new'], 'replacement.png'))
  await until(() => !f.editor.attachmentImports()[0]!.busy)
  const pending = f.editor.attachmentImports()[0]!
  assert.throws(() => f.editor.retryAttachment(pending.id, new File(['bad'], 'bad.txt')), /image file/)
  assert.deepEqual(f.editor.attachmentImports()[0]!.ref, pending.ref)
})

test('pending Markdown uploads retain their captured library destination after external settings change', async t => {
  const f = fixture(t), held = f.holdUpload()
  f.put('note.md', '# Note\n'); await f.editor.open('note.md')
  f.editor.adoptSettings({ ...info.settings, revision: 1, value: { ...info.settings.value, libraryFolders: ['Writing/Before'] } })
  f.editor.attachFiles([new File(['media'], 'picture.png', { type: 'image/png' })])
  f.editor.adoptSettings({ ...info.settings, revision: 2, value: { ...info.settings.value, libraryFolders: ['Writing/After'] } })
  held.release(); await until(() => !f.editor.hasAttachmentImports())
  assert.deepEqual(f.destinations, ['Writing/Before'])
  assert.equal(f.uploads.length, 1)
  assert.match(f.editor.getSnapshot().text, /picture\.png/)
})

test('resource discovery preserves source offsets and includes reference images, linked thumbnails and wiki media', () => {
  const source = '\ufeff---\r\nimage: "![hidden](header.png)"\r\n---\r\n# Resources\n\n![Photo][SHOT]\n\n[SHOT]: ../media/picture.png\n\n[![small](thumb.png)](large.png)\n\n![[movie.webm|320]] ![[report.pdf#page=2]]\n\n[file](../report.pdf) [note](other.md)\n\n`![hidden](code.png)`\n\n```md\n![hidden](fence.png)\n```\n\n<img src="html.png">\n\n![remote](https://example.com/a.png) \\![[escaped.png]]\n'
  const refs = markdownResources('docs/note.md', source)
  assert.deepEqual(refs.map(ref => ref.path), ['media/picture.png', 'docs/large.png', 'docs/thumb.png', 'docs/movie.webm', 'docs/report.pdf', 'report.pdf'])
  for (const ref of refs) assert.equal(source.slice(ref.from, ref.to), ref.text)
  assert.equal(refs[0]?.text, '![Photo][SHOT]')
})

test('portable links safely retain Unicode, brackets and URL punctuation in actual local filenames', () => {
  const path = "Notes/assets/" + 'a'.repeat(64) + "/图 [one] #100% (copy)!.png", name = '图 [one] \\ copy'
  const link = markdownResourceLink('writing/sub/note.md', path, name, true), ref = markdownResources('writing/sub/note.md', link)[0]!
  assert.equal(ref.path, path); assert.equal(workspaceReference('writing/sub/note.md', ref.href), path)
  assert.match(link, /^!\[图 \\\[one\\\]/)
  assert.equal(documentAsset(resourceUrl(path))?.path, path)
  assert.equal(workspaceAsset(resourceUrl('media/example.pdf'))?.path, 'media/example.pdf')
  for (const invalid of ['rove-file:/etc/passwd', 'rove-file:a%2F..%2Fx', 'rove-file:a%5Cb', 'rove-file:%00', 'rove-file:a//b', 'rove-file:%zz']) assert.equal(workspaceAsset(invalid), undefined)
  const overlay = withMarkdownAttachmentDrafts({ entries: [], errors: [] }, [{ path: 'writing/sub/note.md', text: link }])
  assert.equal(overlay.entries[0]?.status, 'unavailable'); assert.equal(overlay.entries[0]?.uses[0]?.source, 'draft')
  assert.equal(overlay.entries[0]?.uses[0]?.passage?.text, link)
})

test('delayed attachments follow typing in their original inactive buffer, autosave exact bytes and undo without another upload', async t => {
  const f = fixture(t), original = '\ufeff# Title\r\n\r\nBody\n', held = f.holdUpload()
  f.put('docs/one.md', original); f.put('two.md', '# Other\n'); await f.editor.open('docs/one.md')
  const origin = f.editor.getSnapshot(), at = origin.text.indexOf('Body')
  f.editor.attachFiles([new File(['image'], 'image.png', { type: 'image/png' }), new File(['file'], 'file.txt')], origin, at)
  f.edit(at, at, 'Before\n'); await f.editor.open('two.md'); held.release()
  await until(() => !f.editor.hasAttachmentImports())
  await until(() => f.files.get('docs/one.md')!.text.includes('[file.txt]'))
  assert.equal(f.editor.getSnapshot().path, 'two.md'); assert.equal(f.files.get('two.md')!.text, '# Other\n')
  const saved = f.files.get('docs/one.md')!.text
  assert.ok(saved.startsWith('\ufeff# Title\r\n\r\nBefore\r\n')); assert.ok(saved.endsWith('Body\n'))
  assert.ok(saved.indexOf('![image.png]') < saved.indexOf('[file.txt]'))
  assert.equal(f.uploads.length, 2); assert.equal(f.imports.length, 2)
  await f.editor.open('docs/one.md')
  assert.equal(f.editor.getSnapshot().lines, f.editor.getSnapshot().text.split('\n').length, 'inserted breaks are editor lines even in CRLF files')
  f.editor.undo(); await f.editor.save()
  assert.equal(f.files.get('docs/one.md')!.text, original.replace('Body', 'Before\r\nBody'))
  f.editor.redo(); await f.editor.save(); assert.equal(f.files.get('docs/one.md')!.text, saved)
  assert.equal(f.uploads.length, 2); assert.equal(f.editor.hasAttachmentImports(), false)
})

test('deleted insertion anchors retain uploaded receipts until an explicit caret is chosen', async t => {
  const f = fixture(t), held = f.holdUpload(); f.put('note.md', 'Before middle after'); await f.editor.open('note.md')
  f.editor.attachFiles([new File(['resource'], 'data.txt')], f.editor.getSnapshot(), 10)
  f.edit(7, 13, ''); held.release()
  await until(() => f.editor.attachmentImports()[0]?.busy === false)
  const pending = f.editor.attachmentImports()[0]!
  assert.equal(pending.at, null); assert.ok(pending.ref); assert.match(pending.error!, /insertion point/)
  assert.equal(f.imports.length, 0); assert.equal(f.editor.getSnapshot().text, 'Before  after')
  await f.editor.retryAttachment(pending.id, undefined, true); await f.editor.save()
  assert.equal(f.editor.hasAttachmentImports(), false); assert.equal(f.uploads.length, 1); assert.match(f.files.get('note.md')!.text, /\[data.txt\]/)
})

test('imported audio and video use editable embed syntax while ordinary files retain download links', async t => {
  const f = fixture(t); f.put('docs/media.md', '# Media\n'); await f.editor.open('docs/media.md')
  f.editor.attachFiles([new File(['audio'], 'voice.wav', { type: 'audio/wav' }), new File(['video'], 'clip.webm', { type: 'video/webm' }), new File(['file'], 'readme.txt', { type: 'text/plain' })])
  await until(() => !f.editor.hasAttachmentImports()); await f.editor.save()
  const saved = f.files.get('docs/media.md')!.text, resources = markdownResources('docs/media.md', saved)
  assert.deepEqual(resources.map(resource => [resource.name, resource.image]), [['voice.wav', true], ['clip.webm', true], ['readme.txt', false]])
  assert.match(saved, /!\[voice\.wav\]/); assert.match(saved, /!\[clip\.webm\]/)
  f.editor.undo(); await f.editor.save()
  assert.equal(f.files.get('docs/media.md')!.text, '# Media\n')
  f.editor.redo(); await f.editor.save(); assert.equal(f.files.get('docs/media.md')!.text, saved)
  assert.equal(f.uploads.length, 3)
})

test('dropping at the beginning preserves the BOM signature, heading and attachment order', async t => {
  const f = fixture(t), original = '\ufeff# Heading\r\n\r\nBody\n'; f.put('note.md', original); await f.editor.open('note.md')
  f.editor.attachFiles([new File(['one'], 'one.txt'), new File(['two'], 'two.txt')], f.editor.getSnapshot(), 0)
  await until(() => !f.editor.hasAttachmentImports()); await f.editor.save()
  const saved = f.files.get('note.md')!.text
  assert.ok(saved.startsWith('\ufeff\r\n\r\n[one.txt]')); assert.ok(saved.endsWith(original.slice(1)))
  assert.equal(saved.indexOf('\ufeff', 1), -1); assert.ok(saved.indexOf('[one.txt]') < saved.indexOf('[two.txt]'))
  assert.equal(f.editor.getSnapshot().lines, f.editor.getSnapshot().text.split('\n').length)
})

test('cancel during import prevents late insertion and receipt guards refuse close, discard and Save As', async t => {
  const f = fixture(t), held = f.holdImport(); f.put('note.md', '# Retained\n'); await f.editor.open('note.md')
  f.editor.attachFiles([new File(['resource'], 'data.txt')]); await until(() => f.imports.length === 1)
  assert.throws(() => f.editor.closeDocument(f.editor.getSnapshot().documentId, true), /Finish or cancel/)
  await assert.rejects(f.editor.save('copy.md'), /Finish or cancel/)
  f.editor.cancelAttachment(f.editor.attachmentImports()[0]!.id); held.release(); await pause(20)
  assert.equal(f.editor.hasAttachmentImports(), false); assert.equal(f.editor.getSnapshot().text, '# Retained\n')
  assert.equal(f.files.has('copy.md'), false)
})

test('failed import receipts recover through module restart without retaining or reuploading browser files', async t => {
  const f = fixture(t); f.put('note.md', '# Restart\n'); await f.editor.open('note.md'); f.failImport('Host unavailable')
  f.editor.attachFiles([new File(['durable'], 'resource.txt')]); await until(() => f.editor.attachmentImports()[0]?.busy === false)
  const pending = f.editor.recoveryDraft().attachments![0]!
  assert.ok(pending.ref); assert.match(pending.error!, /Host unavailable/)
  assert.equal(f.editor.getSnapshot().anyDirty, true); assert.equal(f.editor.getSnapshot().durable, true)
  await f.editor.prepareStop(); f.editor.dispose(); f.failImport('')
  const restored = f.create(); await until(() => !restored.hasAttachmentImports()); await restored.prepareStop()
  assert.equal(f.uploads.length, 1); assert.equal(f.imports.length, 2)
  assert.match(f.files.get('note.md')!.text, /\[resource.txt\]/)
  assert.equal(restored.getSnapshot().anyDirty, false)
})

test('module stop drains in-flight imports and writes their originating files', async t => {
  const f = fixture(t), held = f.holdImport(); f.put('note.md', '# Stop\n'); await f.editor.open('note.md')
  f.editor.attachFiles([new File(['durable'], 'resource.txt')]); await until(() => f.imports.length === 1)
  let stopped = false; const work = f.editor.prepareStop().then(() => { stopped = true })
  await pause(10); assert.equal(stopped, false); held.release(); await work
  assert.match(f.files.get('note.md')!.text, /\[resource.txt\]/)
  assert.equal(f.editor.hasAttachmentImports(), false); assert.equal(f.editor.getSnapshot().anyDirty, false)
})

test('unacknowledged browser files require reselection after restart and stale file pickers cannot target a different document', async t => {
  const f = fixture(t), held = f.holdUpload(); f.put('one.md', '# One\n'); f.put('two.md', '# Two\n'); await f.editor.open('one.md')
  const expected = f.editor.getSnapshot(); await f.editor.open('two.md')
  assert.throws(() => f.editor.attachFiles([new File(['bytes'], 'stale.txt')], expected), /document changed/)
  assert.equal(f.editor.hasAttachmentImports(), false)
  await f.editor.open('one.md'); f.editor.attachFiles([new File(['original'], 'pending.txt')]); await Promise.resolve()
  f.editor.dispose(); const restored = f.create(), pending = restored.attachmentImports()[0]!
  assert.equal(pending.ref, undefined); assert.equal(pending.busy, false)
  held.release(); await pause(20)
  assert.equal(f.files.get('one.md')!.text, '# One\n'); assert.equal(f.imports.length, 0)
  await restored.retryAttachment(pending.id, new File(['replacement'], 'selected.txt')); await restored.prepareStop()
  assert.match(f.files.get('one.md')!.text, /\[selected.txt\]/)
  assert.equal(f.files.get('two.md')!.text, '# Two\n'); assert.equal(f.imports.length, 1)
})

test('size failures retain receipts and retry inserts once space is available', async t => {
  const f = fixture(t); f.put('large.md', 'a'.repeat(1048500)); await f.editor.open('large.md')
  f.editor.attachFiles([new File(['bytes'], 'data.txt')]); await until(() => f.editor.attachmentImports()[0]?.busy === false)
  const pending = f.editor.attachmentImports()[0]!
  assert.match(pending.error!, /limited to 1 MiB/); assert.ok(pending.ref); assert.equal(f.editor.getSnapshot().text.length, 1048500)
  f.edit(0, f.editor.getSnapshot().text.length, '# Smaller\n')
  await f.editor.retryAttachment(pending.id, undefined, true); await f.editor.save()
  assert.equal(f.uploads.length, 1); assert.match(f.files.get('large.md')!.text, /\[data.txt\]/); assert.equal(f.editor.hasAttachmentImports(), false)
})

test('external changes map pending attachment positions and conflicts retain both versions', async t => {
  const f = fixture(t), held = f.holdUpload(); f.put('note.md', '# Original\n\nBody\n'); await f.editor.open('note.md')
  f.editor.attachFiles([new File(['resource'], 'data.txt')], f.editor.getSnapshot(), 12)
  f.put('note.md', '# Outside title\n\nBody\n'); await f.editor.observe(); held.release()
  await until(() => !f.editor.hasAttachmentImports()); await f.editor.save()
  assert.ok(f.files.get('note.md')!.text.startsWith('# Outside title\n\n[data.txt]'))
  const next = f.holdUpload(); f.editor.attachFiles([new File(['second'], 'other.txt')]); f.edit(0, 0, 'local\n')
  const outside = '# Concurrent outside\n'; f.put('note.md', outside); await f.editor.observe(); next.release()
  await until(() => !f.editor.hasAttachmentImports()); await f.editor.save()
  assert.equal(f.files.get('note.md')!.text, outside); assert.equal(f.editor.getSnapshot().conflict, true)
  assert.match(f.editor.getSnapshot().text, /\[other.txt\]/)
})

test('real Host inventory combines Markdown, native notes and external local resources with contained bounded reads', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-resources-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const bytes = new TextEncoder().encode('shared exact bytes'), ref = await runtime.ctx.attachments.saveFile({ data: bytes, name: 'shared.txt' }), asset = await repo.importAsset(ref, 'text/plain')
  const native = await repo.create('Native', { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'file', type: 'file', props: { url: resourceUrl(asset.path) } }] })
  await mkdir(join(root, 'docs')); await mkdir(join(root, 'media'))
  await writeFile(join(root, 'media/raw.bin'), bytes)
  const source = markdownResourceLink('docs/one.md', asset.path, asset.name, false) + '\n\n[raw](../media/raw.bin)\n\n![gone](missing.png)\n'
  await writeFile(join(root, 'docs/one.md'), source)
  const library = await repo.attachmentLibrary(), shared = library.entries.find(entry => entry.path === asset.path)!
  assert.deepEqual(library.errors, []); assert.equal(shared.status, 'present')
  assert.ok(shared.uses.some(use => use.documentId === native.document.id)); assert.ok(shared.uses.some(use => use.path === 'docs/one.md' && use.passage?.offset === 0))
  const raw = library.entries.find(entry => entry.path === 'media/raw.bin')!
  assert.equal(raw.status, 'present'); assert.ok(raw.url.startsWith('rove-file:'))
  assert.equal(library.entries.find(entry => entry.path === 'docs/missing.png')?.status, 'missing')
  const first = await repo.sourceResource('media/raw.bin', 0, 5), rest = await repo.sourceResource('media/raw.bin', 5, 512 * 1024)
  assert.equal(first.version, rest.version); assert.deepEqual(Buffer.concat([Buffer.from(first.data, 'base64'), Buffer.from(rest.data, 'base64')]), Buffer.from(bytes))
  await symlink(tmpdir(), join(root, 'outside'))
  for (const path of ['../private', '/etc/passwd', 'outside/private', 'media/../media/raw.bin', 'media\\raw.bin']) await assert.rejects(repo.sourceResource(path, 0, 1))
  await assert.rejects(repo.sourceResource('media/raw.bin', -1, 1)); await assert.rejects(repo.sourceResource('media/raw.bin', 0, 512 * 1024 + 1))
  const drafts = withMarkdownAttachmentDrafts(library, [{ path: 'docs/one.md', text: source + '\n[draft](draft.txt)' }])
  assert.ok(drafts.entries.find(entry => entry.path === 'docs/draft.txt')?.uses.some(use => use.source === 'draft'))
  assert.equal(library.entries.some(entry => entry.path === 'docs/draft.txt'), false)
})

test('slash attachment replacements survive cancellation, failures and restart; multiple imports consume one request', async t => {
  const f = fixture(t), original = '\ufeff# Title\r\n\n/image\r\n\nTail.\n'; f.put('note.md', original); await f.editor.open('note.md')
  const replacement = () => { const from = f.editor.getSnapshot().text.indexOf('/image'); return { from, to: from + 6, text: '/image' } }
  const held = f.holdUpload(), first = replacement()
  f.editor.attachFiles([new File(['cancel'], 'cancel.txt')], f.editor.getSnapshot(), first.to, first)
  f.editor.cancelAttachment(f.editor.attachmentImports()[0]!.id); held.release(); await pause(30)
  assert.equal(f.editor.recoveryDraft().text, original)
  f.failImport('Host unavailable'); const replace = replacement()
  f.editor.attachFiles([new File(['one'], 'one.png', { type: 'image/png' }), new File(['two'], 'two.txt')], f.editor.getSnapshot(), replace.to, replace)
  await until(() => f.editor.attachmentImports().every(item => !item.busy))
  assert.equal(f.editor.recoveryDraft().text, original); assert.equal(f.editor.attachmentImports().length, 2)
  assert.ok(f.editor.recoveryDraft().attachments!.every(item => item.replace?.text === '/image' && item.ref))
  await f.editor.prepareStop(); f.editor.dispose(); f.failImport('')
  const restored = f.create(); await until(() => !restored.hasAttachmentImports()); await restored.save()
  const text = f.files.get('note.md')!.text
  assert.ok(text.startsWith('\ufeff# Title\r\n\n')); assert.ok(text.endsWith('Tail.\n')); assert.ok(!text.includes('/image'))
  assert.deepEqual(markdownResources('note.md', text).map(item => item.name), ['one.png', 'two.txt'])
  const uploads = f.uploads.length
  restored.undo(); restored.undo(); assert.equal(restored.recoveryDraft().text, original)
  restored.redo(); restored.redo(); assert.equal(restored.recoveryDraft().text, text); assert.equal(f.uploads.length, uploads)
})
test('typing around a pending slash import maps its request, while touching it retains an explicit recovery receipt', async t => {
  const f = fixture(t); f.put('note.md', 'Before\n\n/image\n\nTail'); await f.editor.open('note.md')
  const held = f.holdUpload(), from = f.editor.getSnapshot().text.indexOf('/image'), replace = { from, to: from + 6, text: '/image' }
  f.editor.attachFiles([new File(['one'], 'one.txt')], f.editor.getSnapshot(), replace.to, replace)
  f.edit(0, 0, 'Added\n'); assert.equal(f.editor.recoveryDraft().attachments![0]!.replace!.from, from + 6)
  f.edit(from + 6, from + 6, 'Changed'); held.release(); await until(() => !f.editor.attachmentImports()[0]?.busy)
  const receipt = f.editor.attachmentImports()[0]!; assert.equal(receipt.at, null); assert.ok(receipt.ref)
  assert.equal(f.editor.getSnapshot().text, 'Added\nBefore\n\nChanged/image\n\nTail')
  await f.editor.retryAttachment(receipt.id, undefined, true)
  assert.equal(f.editor.hasAttachmentImports(), false); assert.equal(f.uploads.length, 1); assert.match(f.editor.getSnapshot().text, /Changed/)
})


test('multiple nested imports keep an unmoved caret after the complete batch and preserve a caret moved elsewhere', async t => {
  const f = fixture(t), original = '> - /image\n>   \n>   After\n\nTail'
  for (const moved of [false, true]) {
    const path = moved ? 'moved.md' : 'note.md'; f.put(path, original); await f.editor.open(path)
    const from = original.indexOf('/image'), to = from + 6, held = f.holdUpload()
    f.editor['dispatch']({ selection: { anchor: to } })
    f.editor.attachFiles([new File(['one'], 'one.png', { type: 'image/png' }), new File(['two'], 'two.txt')], f.editor.getSnapshot(), to, { from, to, text: '/image' })
    if (moved) f.editor['dispatch']({ selection: { anchor: 0 } })
    held.release(); await until(() => !f.editor.hasAttachmentImports())
    const snapshot = f.editor.getSnapshot()
    assert.equal(snapshot.from, snapshot.to)
    if (moved) assert.equal(snapshot.to, 0)
    else {
      assert.ok(snapshot.text.slice(0, snapshot.to).endsWith('\n>   '))
      assert.ok(snapshot.to > snapshot.text.indexOf('[two.txt]'))
      f.edit(snapshot.from, snapshot.to, 'Continue after media')
      assert.deepEqual(markdownResources('note.md', f.editor.getSnapshot().text).map(item => item.name), ['one.png', 'two.txt'])
    }
  }
})

test('queued mixed table files embed PDF through the original import, saving and undo owners', async t => {
  const f = fixture(t), original = '\ufeff| Files | Words |\r\n| --- | --- |\r\n| Before | Neighbor |\r\n'
  f.put('table.md', original); await f.editor.open('table.md')
  const at = f.editor.getSnapshot().text.indexOf('Before') + 'Before'.length
  f.editor.attachFiles([new File(['image'], 'picture.png', { type: 'image/png' }), new File(['pdf'], 'pages.pdf', { type: 'application/pdf' }), new File(['text'], 'notes.txt', { type: 'text/plain' })], f.editor.getSnapshot(), at)
  await until(() => !f.editor.hasAttachmentImports())
  const imported = f.editor.recoveryDraft().text, resources = markdownResources('table.md', imported)
  assert.deepEqual(resources.map(item => [item.name, item.image]), [['picture.png', true], ['pages.pdf', true], ['notes.txt', false]])
  assert.match(imported, /Before !\[picture\.png\]/); assert.match(imported, /\) !\[pages\.pdf\]/); assert.match(imported, /\) \[notes\.txt\]/)
  assert.equal(imported.split('\r\n').length, original.split('\r\n').length); assert.ok(imported.endsWith(' | Neighbor |\r\n'))
  await f.editor.save(); assert.equal(f.files.get('table.md')!.text, imported)
  f.editor.undo(); assert.equal(markdownResources('table.md', f.editor.getSnapshot().text).length, 0)
  assert.equal(f.editor.recoveryDraft().text, original)
  f.editor.redo(); assert.equal(markdownResources('table.md', f.editor.getSnapshot().text).length, 3)
  assert.equal(f.editor.recoveryDraft().text, imported); assert.equal(f.uploads.length, 3)
})

test('a prepared batch waits for failed peers, retries in admission order and keeps intervening writing outside its undo', async t => {
  const f = fixture(t), baseline = '\ufeff# Batch\r\n\nBody\n'; f.put('batch.md', baseline); await f.editor.open('batch.md')
  f.failImport('Write denied', 'two.txt')
  f.editor.attachFiles([new File(['one'], 'one.txt'), new File(['two'], 'two.txt'), new File(['three'], 'three.txt')])
  await until(() => f.editor.attachmentImports().every(row => !row.busy))
  const pending = f.editor.attachmentImports()
  assert.deepEqual(pending.map(row => [row.name, row.prepared, !!row.error]), [['one.txt', true, false], ['two.txt', false, true], ['three.txt', true, false]])
  assert.equal(new Set(pending.map(row => row.batch)).size, 1); assert.ok(pending[0]!.batch)
  assert.equal(f.editor.recoveryDraft().text, baseline); assert.equal(f.editor.getSnapshot().canUndo, false)
  f.edit(f.editor.getSnapshot().text.length, f.editor.getSnapshot().text.length, 'Typed while waiting.\n')
  const before = f.editor.recoveryDraft().text
  f.failImport(''); await f.editor.retryAttachment(pending[1]!.id); await f.editor.save()
  const imported = f.files.get('batch.md')!.text
  assert.deepEqual(markdownResources('batch.md', imported).map(row => row.name), ['one.txt', 'two.txt', 'three.txt'])
  assert.equal(f.uploads.length, 3); assert.equal(f.imports.length, 4)
  f.editor.undo(); assert.equal(f.editor.recoveryDraft().text, before)
  f.editor.redo(); assert.equal(f.editor.recoveryDraft().text, imported)
  assert.equal(f.editor.hasAttachmentImports(), false); assert.ok(pending.every(row => !f.editor.attachmentPrepared(row.id)))
})

test('batch cancellation removes prepared and in-flight members atomically while individual cancellation releases ready peers', async t => {
  const f = fixture(t), baseline = '# Cancel\n'; f.put('batch.md', baseline); await f.editor.open('batch.md')
  const held = f.holdImport('two.txt')
  f.editor.attachFiles([new File(['one'], 'one.txt'), new File(['two'], 'two.txt'), new File(['three'], 'three.txt')])
  await until(() => f.imports.length === 2)
  const pending = f.editor.attachmentImports(); assert.equal(pending[0]!.prepared, true)
  f.editor.cancelAttachment(pending[1]!.id, true); held.release(); await pause(30)
  assert.equal(f.editor.hasAttachmentImports(), false); assert.equal(f.uploads.length, 2)
  assert.equal(f.editor.recoveryDraft().text, baseline); assert.equal(f.editor.getSnapshot().canUndo, false)
  assert.ok(pending.every(row => !f.editor.attachmentPrepared(row.id)))
  f.failImport('Write denied', 'two.txt')
  f.editor.attachFiles([new File(['one'], 'one.txt'), new File(['two'], 'two.txt')])
  await until(() => f.editor.attachmentImports().every(row => !row.busy))
  f.editor.cancelAttachment(f.editor.attachmentImports()[1]!.id)
  assert.deepEqual(markdownResources('batch.md', f.editor.getSnapshot().text).map(row => row.name), ['one.txt'])
  f.editor.undo(); assert.equal(f.editor.recoveryDraft().text, baseline)
})

test('partially prepared batches recover from durable receipts after restart without uploading browser files again', async t => {
  const f = fixture(t), baseline = '# Restart\n'; f.put('batch.md', baseline); await f.editor.open('batch.md'); f.failImport('Write denied', 'two.txt')
  f.editor.attachFiles([new File(['one'], 'one.txt'), new File(['two'], 'two.txt')])
  await until(() => f.editor.attachmentImports().every(row => !row.busy))
  const pending = f.editor.recoveryDraft().attachments!
  assert.ok(pending.every(row => row.ref && row.batch === pending[0]!.batch)); assert.equal(f.editor.recoveryDraft().text, baseline)
  f.editor.dispose(); f.failImport(''); const restored = f.create()
  await until(() => !restored.hasAttachmentImports()); await restored.save()
  const saved = f.files.get('batch.md')!.text
  assert.deepEqual(markdownResources('batch.md', saved).map(row => row.name), ['one.txt', 'two.txt'])
  assert.equal(f.uploads.length, 2); assert.equal(f.imports.length, 4)
  restored.undo(); assert.equal(restored.recoveryDraft().text, baseline)
  restored.redo(); assert.equal(restored.recoveryDraft().text, saved)
})

test('explicit caret relocation separates one member without moving its prepared peers', async t => {
  const f = fixture(t), baseline = 'Start\n\nEnd\n'; f.put('batch.md', baseline); await f.editor.open('batch.md'); f.failImport('Write denied', 'two.txt')
  f.editor.attachFiles([new File(['one'], 'one.txt'), new File(['two'], 'two.txt')], f.editor.getSnapshot(), 0)
  await until(() => f.editor.attachmentImports().every(row => !row.busy))
  f.editor['dispatch']({ selection: { anchor: f.editor.getSnapshot().text.length } })
  f.failImport(''); await f.editor.retryAttachment(f.editor.attachmentImports()[1]!.id, undefined, true)
  const text = f.editor.getSnapshot().text
  assert.ok(text.indexOf('[one.txt]') < text.indexOf('Start')); assert.ok(text.indexOf('[two.txt]') > text.indexOf('End'))
  f.editor.undo(); assert.deepEqual(markdownResources('batch.md', f.editor.getSnapshot().text).map(row => row.name), ['one.txt'])
  f.editor.undo(); assert.equal(f.editor.recoveryDraft().text, baseline)
  assert.equal(f.uploads.length, 2)
})

test('source byte limits reject the entire prepared batch without adding partial content or history', async t => {
  const f = fixture(t), baseline = 'x'.repeat(1048576 - 150); f.put('batch.md', baseline); await f.editor.open('batch.md')
  f.editor.attachFiles([new File(['one'], 'one.txt'), new File(['two'], 'two.txt')])
  await until(() => f.editor.attachmentImports().every(row => !row.busy))
  assert.equal(f.editor.recoveryDraft().text, baseline); assert.equal(f.editor.getSnapshot().canUndo, false)
  assert.ok(f.editor.attachmentImports().every(row => row.prepared && row.error?.includes('1 MiB')))
  f.editor.cancelAttachment(f.editor.attachmentImports()[0]!.id, true)
  assert.equal(f.editor.hasAttachmentImports(), false); assert.equal(f.editor.recoveryDraft().text, baseline)
})

test('legacy independent recovered receipts retain their separate undo boundaries', async t => {
  const f = fixture(t), baseline = '# Legacy\n'; f.put('legacy.md', baseline); await f.editor.open('legacy.md'); f.failImport('Offline')
  f.editor.attachFiles([new File(['one'], 'one.txt'), new File(['two'], 'two.txt')])
  await until(() => f.editor.attachmentImports().every(row => !row.busy)); f.editor.dispose()
  for (const [key, json] of f.storage) f.storage.set(key, JSON.stringify(JSON.parse(json, (name, value) => name === 'batch' ? undefined : value)))
  f.failImport(''); const restored = f.create(); await until(() => !restored.hasAttachmentImports())
  restored.undo(); assert.deepEqual(markdownResources('legacy.md', restored.getSnapshot().text).map(row => row.name), ['one.txt'])
  restored.undo(); assert.equal(restored.recoveryDraft().text, baseline); assert.equal(f.uploads.length, 2)
})
