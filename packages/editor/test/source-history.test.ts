import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../src/host/documents.js'
import { EditorController, type EditorInfo, type Request } from '../src/client/controller.js'
import { normalizedSource } from '../src/client/source-text.js'
import { markdownGfmTree } from '../src/shared/markdown-links.js'
import type { SourceHistoryRevision } from '../src/shared/source-history.js'

const hash = (text: string) => createHash('sha256').update(text).digest('hex')
const snapshotPath = (path: string, key: string) => '.rove/documents/file-history/' + hash(path) + '/' + key + '.json'
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-source-history-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repository = (fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const put = async (path: string, text: string) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), text) }
  const version = async (path: string) => (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve(path, { cwd: root })))!.version
  return { root, runtime, repository, repo: repository(), put, version, read: (path: string) => readFile(join(root, path), 'utf8') }
}
function intercept(fs: FileSystem, overrides: Partial<FileSystem>): FileSystem {
  return new Proxy(fs, { get(target, property) { const value = Reflect.get(overrides, property) ?? Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } })
}
test('source saves retain exact previous and new file bytes, deduplicate snapshots and preserve non-Markdown saves', async t => {
  const f = await fixture(t), original = '\ufeff# Initial\r\n\n**Before**\r\n', next = original.replace('Before', 'After')
  await f.put('note.md', original)
  await f.repo.saveSourceFile('note.md', next, await f.version('note.md'))
  const history = await f.repo.sourceFileHistory('note.md')
  assert.equal(history.total, 2); assert.deepEqual(history.errors, [])
  const revisions = await Promise.all(history.entries.map(entry => f.repo.sourceFileRevision('note.md', entry.key)))
  assert.deepEqual(new Set(revisions.map(entry => entry.text)), new Set([original, next]))
  await f.repo.checkpointSourceFile('./note.md'); assert.equal((await f.repo.sourceFileHistory('note.md')).total, 2)
  const initial = revisions.find(entry => entry.text === original)!
  const draft = next + 'Unsaved draft\r\n'
  const proposal = await f.repo.prepareSourceRestore({ path: 'note.md', key: initial.key, historyVersion: initial.version, version: await f.version('note.md'), text: draft, expectedText: original })
  assert.equal(proposal.text, original); assert.equal(await f.read('note.md'), next)
  assert.equal((await f.repo.sourceFileHistory('note.md')).entries.find(entry => entry.reason === 'draft')?.excerpt, draft.replace(/^\ufeff/, ''))
  const saved = await f.repo.saveSourceFile('settings.json', '{"test":true}', null)
  assert.equal(saved.version, await f.version('settings.json')); assert.equal(saved.historyWarning, undefined)
  await assert.rejects(f.repo.sourceFileHistory('settings.json'), /Markdown/)
  assert.equal((await f.repository().sourceFileHistory('note.md')).total, 3)
})
test('history pages are complete and immutable snapshots reject tampering, stale disk and stale comparison text', async t => {
  const f = await fixture(t); await f.put('note.md', 'Initial\n')
  for (let i = 0; i < 53; i++) await f.repo.checkpointSourceFile('note.md', 'Version ' + i + '\n', await f.version('note.md'))
  const first = await f.repo.sourceFileHistory('note.md'), second = await f.repo.sourceFileHistory('note.md', 50)
  assert.equal(first.total, 53); assert.equal(first.entries.length, 50); assert.equal(second.entries.length, 3)
  assert.equal(new Set([...first.entries, ...second.entries].map(entry => entry.key)).size, 53)
  const revision = await f.repo.sourceFileRevision('note.md', first.entries[0]!.key)
  const input = { path: 'note.md', key: revision.key, historyVersion: revision.version, version: await f.version('note.md'), text: 'Draft', expectedText: revision.text }
  await assert.rejects(f.repo.prepareSourceRestore({ ...input, expectedText: 'Wrong preview' }), /changed/)
  await f.put('note.md', 'Outside\n'); await assert.rejects(f.repo.prepareSourceRestore(input), /changed/)
  input.version = await f.version('note.md')
  const path = snapshotPath('note.md', revision.key), bytes = await f.read(path)
  await f.put(path, bytes + ' '); await assert.rejects(f.repo.prepareSourceRestore(input), /changed/)
  await f.put(path, bytes.replace('Version ', 'Changed '))
  await assert.rejects(f.repo.sourceFileRevision('note.md', revision.key), /damaged/)
  assert.equal((await f.repo.sourceFileHistory('note.md')).errors.length, 1)
  assert.equal(await f.read('note.md'), 'Outside\n')
  await assert.rejects(f.repo.sourceFileRevision('note.md', '../outside'), /Invalid/)
  await assert.rejects(f.repo.sourceFileHistory('../outside.md'), /workspace/)
})
test('a pre-save history failure keeps the original; a post-save failure reports the successful version and can be retried', async t => {
  const f = await fixture(t); await f.put('note.md', 'Original\n')
  let failure = true, published = false
  const fs = intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    const path = f.runtime.ctx.fs.processPath(args[0])
    if (failure && path.includes('/file-history/')) throw new Error('History disk unavailable')
    const result = await f.runtime.ctx.fs.writeText(...args)
    if (path.endsWith('/note.md')) { published = true; failure = true }
    return result
  } })
  const repo = f.repository(fs)
  await assert.rejects(repo.saveSourceFile('note.md', 'Updated\n', await f.version('note.md')), /History disk/)
  assert.equal(published, false); assert.equal(await f.read('note.md'), 'Original\n')
  failure = false
  const result = await repo.saveSourceFile('note.md', 'Updated\n', await f.version('note.md'))
  assert.equal(published, true); assert.equal(result.version, await f.version('note.md')); assert.match(result.historyWarning!, /File saved/)
  assert.equal(await f.read('note.md'), 'Updated\n'); assert.equal((await repo.sourceFileHistory('note.md')).total, 1)
  failure = false; await repo.checkpointSourceFile('note.md'); assert.equal((await repo.sourceFileHistory('note.md')).total, 2)
})

test('editor save failures produce bounded observations without document content', async t => {
  const f = await fixture(t), events: any[] = []
  await f.put('note.md', 'Original\n')
  const repo = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => f.runtime.ctx.sandboxPolicy.resolve(), undefined, input => events.push(input))
  await assert.rejects(repo.saveSourceFile('note.md', 'Updated\n', 'stale-version'))
  assert.equal(events[0]?.type, 'editor.document-conflict')
  assert.equal(events[0]?.context?.path, 'note.md')
  assert.equal(events[0]?.context?.text, undefined)
})

test('history locations reject symlinks and reuse original read-only policy', async t => {
  const f = await fixture(t); await f.put('note.md', 'Original\n')
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, property) { if (property === 'sandboxMode') return 'read-only'; const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value } }) as FileSystem
  const protectedRepo = new DocumentRepository(fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root }))
  await assert.rejects(protectedRepo.checkpointSourceFile('note.md'), /policy/)
  await mkdir(join(f.root, '.rove/documents'), { recursive: true }); await mkdir(join(f.root, 'outside'))
  await symlink(join(f.root, 'outside'), join(f.root, '.rove/documents/file-history'))
  await assert.rejects(f.repo.sourceFileHistory('note.md'), /symbolic links/)
  assert.equal(await f.read('note.md'), 'Original\n')
})
test('moves carry old history and resource targets, checkpoint backlinks, resume failures and retain historical attachment uses', async t => {
  const f = await fixture(t), original = '# Old\n\n![Image](picture.svg) [Self](guide.md#old) [[Missing note]]\n', current = '# Current\n'
  await f.put('docs/guide.md', original); await f.put('docs/picture.svg', '<svg/>'); await f.put('index.md', '[Guide](docs/guide.md)\n')
  await f.repo.saveSourceFile('docs/guide.md', current, await f.version('docs/guide.md'))
  let failed = false
  const fs = intercept(f.runtime.ctx.fs, { writeText: async (...args) => {
    if (!failed && f.runtime.ctx.fs.processPath(args[0]).includes('/file-history/' + hash('moved/guide.md') + '/')) { failed = true; throw new Error('History move interrupted') }
    return f.runtime.ctx.fs.writeText(...args)
  } })
  const repo = f.repository(fs), preview = await repo.previewMarkdownMove('docs/guide.md', await f.version('docs/guide.md'), 'moved/guide.md')
  assert.equal((await repo.applyMarkdownMove(preview.key)).complete, false)
  assert.equal(await f.read('moved/guide.md'), current)
  const restarted = f.repository(); assert.equal((await restarted.resumeMarkdownMove(preview.key)).complete, true)
  const history = await restarted.sourceFileHistory('moved/guide.md'), old = history.entries.find(entry => entry.excerpt.startsWith('# Old'))!
  const restored = await restarted.sourceFileRevision('moved/guide.md', old.key)
  assert.equal(restored.originalText, original); assert.equal(restored.text, original.replace('picture.svg', '../docs/picture.svg'))
  assert.equal(restored.unresolved.length, 1); assert.match(restored.unresolved[0]!, /Missing note/)
  const backlinks = await restarted.sourceFileHistory('index.md')
  assert.equal((await restarted.sourceFileRevision('index.md', backlinks.entries[0]!.key)).text, '[Guide](docs/guide.md)\n')
  const assets = await restarted.attachmentLibrary(), image = assets.entries.find(entry => entry.path === 'docs/picture.svg')
  assert.ok(image?.uses.some(use => use.source === 'history')); assert.ok(image?.uses.every(use => use.source !== 'document'))
})

async function controllerFixture(t: test.TestContext, autoSave: boolean, lineEndingsOnly = false) {
  const original = '\ufeff# Current\r\n\nText\r\n', historical = lineEndingsOnly ? original.replace(/\r\n/g, '\n') : '\ufeff# Earlier\n\nPrior\r\n'
  let disk = { text: original, version: '1' }, writes = 0, checkpoint: Record<string, unknown> | undefined, restore: Record<string, unknown> | undefined
  let gate: Promise<void> | undefined, failSave = false, historyWarning: string | undefined
  const revision: SourceHistoryRevision = { key: 'a'.repeat(64), version: 'history-1', text: historical, originalText: historical, unresolved: [], path: 'note.md', capturedAt: new Date().toISOString(), reason: 'save', bytes: historical.length, excerpt: historical }
  const request = (async (method, args) => {
    if (method === 'open') return { path: args!.path, ...disk }
    if (method === 'files.observe') return []
    if (method === 'files.historyRevision') { await gate; return revision }
    if (method === 'files.checkpointHistory') { checkpoint = args; return null }
    if (method === 'files.prepareHistoryRestore') { restore = args; await gate; if (args!.version !== disk.version) throw new Error('Disk changed'); return { text: historical } }
    if (method === 'save') { if (failSave) throw new Error('Disk full'); assert.equal(args!.version, disk.version); writes++; disk = { text: String(args!.text), version: String(Number(disk.version) + 1) }; return { version: disk.version, ...(historyWarning ? { historyWarning } : {}) } }
    throw new Error(method)
  }) as Request
  const info: EditorInfo = { fileSync: true, name: 'history', workspaceId: crypto.randomUUID(), root: '/workspace', maxBytes: 1048576, settings: { revision: 0, writable: true, value: { fontFamily: 'monospace', fontSize: 14, lineNumbers: true, lineWrapping: true, tabSize: 2, autoSave } } }
  const editor = new EditorController(info, request, () => {}, { path: 'note.md', text: original, base: original, version: '1', anchor: 0, head: 0, eol: '\r\n' })
  t.after(() => editor.dispose())
  return { editor, original, historical, revision, disk: () => disk, writes: () => writes, checkpoint: () => checkpoint, restore: () => restore,
    wait(promise: Promise<void>) { gate = promise }, fail() { failSave = true }, warning() { historyWarning = 'History warning' }, outside() { disk = { text: 'External', version: 'outside' } } }
}
test('history restore autosaves exact raw bytes and retains complete ordinary undo', async t => {
  const f = await controllerFixture(t, true), selected = await f.editor.historyRevision(f.revision.key)
  await f.editor.restoreHistory(selected.revision, selected.expected)
  assert.equal(f.disk().text, f.historical); assert.equal(f.restore()!.text, f.original)
  f.editor.undo(); await f.editor.flushDocument(f.editor.getSnapshot().documentId); assert.equal(f.disk().text, f.original)
  f.editor.redo(); await f.editor.flushDocument(f.editor.getSnapshot().documentId); assert.equal(f.disk().text, f.historical)
})
test('native multiline string input keeps CRLF documents logically split, autosaves raw endings and undoes exactly', async t => {
  for (const separator of ['\n', '\r\n']) {
    const f = await controllerFixture(t, true), logical = '\n| First | Second |\n| --- | --- |\n| One | Two |\n'
    const insert = logical.replaceAll('\n', separator), at = f.editor.getSnapshot().text.length
    // Native CodeMirror input supplies a string, unlike structured commands
    // which already supply Text. Exercise the actual controller's extensions.
    f.editor['dispatch']({ changes: { from: at, insert }, userEvent: 'input.paste' })
    const state = f.editor['state'], expected = f.original + logical.replaceAll('\n', '\r\n')
    assert.equal(state.doc.lines, normalizedSource(expected).split('\n').length)
    assert.equal(state.doc.toString(), normalizedSource(expected))
    assert.ok(markdownGfmTree(state.doc.toString()).children?.some(node => node.type === 'table'))
    for (let i = 0; i < 100 && f.disk().text !== expected; i++) await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(f.disk().text, expected, 'automatic saving preserves existing BOM/mixed endings and writes logical new lines as CRLF')
    f.editor.undo(); await f.editor.flushDocument(f.editor.getSnapshot().documentId)
    assert.equal(f.disk().text, f.original)
    f.editor.redo(); await f.editor.flushDocument(f.editor.getSnapshot().documentId)
    assert.equal(f.disk().text, expected)
    f.editor.dispose()
  }
})
test('line-ending-only restoration and undo advance revisions and automatically save raw bytes', async t => {
  const f = await controllerFixture(t, true, true), selected = await f.editor.historyRevision(f.revision.key), before = f.editor.getSnapshot().revision
  await f.editor.restoreHistory(selected.revision, selected.expected)
  assert.equal(f.disk().text, f.historical); assert.ok(f.editor.getSnapshot().revision > before)
  assert.equal(f.editor.matchesHistory(selected.expected), false)
  f.editor.undo()
  for (let i = 0; i < 100 && f.disk().text !== f.original; i++) await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(f.disk().text, f.original); assert.equal(f.editor.getSnapshot().dirty, false)
})
test('manual drafts can be checkpointed and restored without writing their source', async t => {
  const f = await controllerFixture(t, false)
  f.editor.applyEdit({ ...f.editor.getSnapshot(), from: 0, to: 0, text: 'Draft\n' })
  const draft = f.editor.recoveryDraft().text
  await f.editor.keepHistory(); assert.equal(f.checkpoint()!.text, draft); assert.equal(f.writes(), 0)
  const selected = await f.editor.historyRevision(f.revision.key); await f.editor.restoreHistory(selected.revision, selected.expected)
  assert.equal(f.restore()!.text, draft); assert.equal(f.editor.recoveryDraft().text, f.historical); assert.equal(f.writes(), 0); assert.equal(f.disk().text, f.original)
  f.editor.undo(); assert.equal(f.editor.recoveryDraft().text, draft); await f.editor.save(); assert.equal(f.disk().text, draft)
})
test('typing, navigation, external writes and module stop invalidate asynchronous history actions', async t => {
  for (const change of ['typing', 'navigation', 'external', 'stop']) {
    const f = await controllerFixture(t, false), selected = await f.editor.historyRevision(f.revision.key)
    let release!: () => void; f.wait(new Promise<void>(resolve => { release = resolve }))
    const pending = f.editor.restoreHistory(selected.revision, selected.expected)
    if (change === 'typing') f.editor.applyEdit({ ...f.editor.getSnapshot(), from: 0, to: 0, text: 'New\n' })
    if (change === 'navigation') f.editor.newDocument()
    if (change === 'external') f.outside()
    if (change === 'stop') f.editor.dispose()
    release(); await assert.rejects(pending, /changed|stopped|no longer enabled/)
    assert.equal(f.writes(), 0)
    if (change !== 'external') assert.equal(f.disk().text, f.original)
  }
})
test('restored content survives a failed save and successful saves expose a history warning independently', async t => {
  const f = await controllerFixture(t, true), selected = await f.editor.historyRevision(f.revision.key)
  f.fail(); await assert.rejects(f.editor.restoreHistory(selected.revision, selected.expected), /saving failed/)
  assert.equal(f.editor.getSnapshot().text, normalizedSource(f.historical)); assert.equal(f.editor.recoveryDraft().text, f.historical); assert.equal(f.disk().text, f.original)
  f.editor.undo(); assert.equal(f.editor.recoveryDraft().text, f.original)
  const other = await controllerFixture(t, true); other.warning()
  other.editor.applyEdit({ ...other.editor.getSnapshot(), from: 0, to: 0, text: 'Saved\n' }); await other.editor.save()
  assert.equal(other.editor.getSnapshot().dirty, false); assert.equal(other.editor.getSnapshot().historyWarning, 'History warning')
  await other.editor.keepHistory(); assert.equal(other.editor.getSnapshot().historyWarning, undefined)
})
