import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile, symlink, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { DocumentRepository } from '../src/host/documents.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { preservedAttachment, preservedAttachmentUrl } from '../src/shared/attachment-repair.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { DocumentSession } from '../src/client/documents.js'
import type { EditorInfo, Request } from '../src/client/controller.js'

type Runtime = Awaited<ReturnType<typeof createDesktopRuntime>>
const repoFor = (runtime: Runtime, root: string, fs = runtime.ctx.fs) => new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
async function original(runtime: Runtime, root: string) {
  const repo = repoFor(runtime, root), bytes = Buffer.from('The exact original attachment.\n')
  const ref = await runtime.ctx.attachments.saveFile({ data: bytes, name: 'original.txt' })
  const asset = await repo.importAsset(ref, 'text/plain')
  await writeFile(join(root, asset.path), 'Damaged bytes')
  const inspection = await repo.inspectAsset(asset.path)
  assert.equal(inspection.status, 'corrupt')
  return { repo, bytes, ref, asset, inspection }
}

test('corruption repair preserves exact displaced bytes across restart without editing referencing documents', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-corruption-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const { repo, bytes, ref, asset, inspection } = await original(runtime, root)
  const note = await repo.create('Linked original')
  const linked = { ...note.document, blocks: [{ id: 'file', type: 'file', props: { url: 'rove-asset:' + encodeURIComponent(asset.path) + '#text%2Fplain' } }] }
  const saved = await repo.save(note.path, linked, note.version)
  await repo.save(note.path, { ...linked, title: 'Current linked original' }, saved.version)
  const histories = await repo.history(note.path)
  const before = await readFile(join(root, note.path))
  await repo.repairAsset(asset.path, inspection.version!, inspection.digest!, ref, 'text/plain')
  assert.deepEqual(await readFile(join(root, asset.path)), bytes)
  assert.deepEqual(await readFile(join(root, note.path)), before)
  assert.deepEqual(await repo.history(note.path), histories)
  const restarted = repoFor(runtime, root), checked = await restarted.inspectAsset(asset.path)
  assert.equal(checked.status, 'verified')
  const library = await restarted.attachmentLibrary()
  assert.deepEqual(library.errors, []); assert.equal(library.recoveries?.length, 1)
  const entry = library.recoveries![0]!
  await restarted.resumeAssetRepair(entry.key)
  assert.equal(entry.originalPath, asset.path); assert.equal(entry.resumable, false)
  assert.equal(entry.preserved?.bytes, 13)
  const stored = await restarted.preservedAsset(entry.key, 0, 512 * 1024)
  assert.equal(Buffer.from(stored.data, 'base64').toString(), 'Damaged bytes')
  assert.equal(preservedAttachment(preservedAttachmentUrl(entry))?.path, entry.key)
  assert.throws(() => preservedAttachment('rove-preserved:../secret'), /Invalid/)
  await assert.rejects(restarted.preservedAsset('../secret', 0, 100), /Invalid/)
})

test('wrong originals, stale inspections, read-only policy and failed staging never displace the existing file', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-corruption-refusal-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const { repo, ref, asset, inspection } = await original(runtime, root)
  const wrong = await runtime.ctx.attachments.saveFile({ data: Buffer.from('wrong'), name: ref.name })
  await assert.rejects(repo.repairAsset(asset.path, inspection.version!, inspection.digest!, wrong, 'text/plain'), /must match/)
  const readOnly = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => ({ mode: 'read-only', workspaceRoot: root }))
  await assert.rejects(readOnly.repairAsset(asset.path, inspection.version!, inspection.digest!, ref, 'text/plain'), /does not allow/)
  await assert.rejects(readOnly.importAsset(wrong, 'text/plain'), /does not allow/)
  const invalid = { ...ref, bytes: ref.bytes + 1 }
  await assert.rejects(repo.repairAsset(asset.path, inspection.version!, inspection.digest!, invalid, 'text/plain'), /verification|size/i)
  assert.equal(await readFile(join(root, asset.path), 'utf8'), 'Damaged bytes')
  assert.deepEqual((await repo.attachmentLibrary()).recoveries, [])
  await writeFile(join(root, asset.path), 'A newer outside edit')
  await assert.rejects(repo.repairAsset(asset.path, inspection.version!, inspection.digest!, ref, 'text/plain'), /changed after inspection/)
  assert.equal(await readFile(join(root, asset.path), 'utf8'), 'A newer outside edit')
  await rm(join(root, asset.path)); await symlink(join(root, 'elsewhere'), join(root, asset.path))
  await assert.rejects(repo.inspectAsset(asset.path), /symbolic/)
})

test('a competing publication remains at the original path and both the captured file and replacement remain recoverable', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-corruption-race-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const { repo, ref, asset, inspection } = await original(runtime, root)
  let competed = false
  const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
    if (property === 'readByteRange') return async (...args: Parameters<typeof target.readByteRange>) => {
      if (!competed && target.processPath(args[0]).endsWith('/original')) { competed = true; await writeFile(join(root, asset.path), 'Concurrent writer') }
      return target.readByteRange(...args)
    }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const competing = repoFor(runtime, root, fs)
  await assert.rejects(competing.repairAsset(asset.path, inspection.version!, inspection.digest!, ref, 'text/plain'), /interrupted/)
  assert.equal(competed, true); assert.equal(await readFile(join(root, asset.path), 'utf8'), 'Concurrent writer')
  const entry = (await repo.attachmentLibrary()).recoveries![0]!
  assert.equal(entry.resumable, true)
  assert.equal(Buffer.from((await repo.preservedAsset(entry.key, 0, 100)).data, 'base64').toString(), 'Damaged bytes')
  await assert.rejects(repo.resumeAssetRepair(entry.key), /interrupted/)
  assert.equal(await readFile(join(root, asset.path), 'utf8'), 'Concurrent writer')
  // A user can remove the competing destination after saving it elsewhere. Retry
  // then consumes the retained verified replacement, never the old corrupt file.
  await rm(join(root, asset.path))
  await repo.resumeAssetRepair(entry.key)
  assert.equal((await repo.inspectAsset(asset.path)).status, 'verified')
  assert.equal((await repo.attachmentLibrary()).recoveries![0]!.resumable, false)
})

test('outside edits during replacement staging are retained before any capture', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-corruption-staging-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const { repo, ref, asset, inspection } = await original(runtime, root)
  let changed = false
  const store = new Proxy(runtime.ctx.attachments, { get(target, property) {
    if (property === 'readFileStream') return async function* (...args: Parameters<typeof target.readFileStream>) {
      for await (const chunk of target.readFileStream(...args)) {
        if (!changed) { changed = true; await writeFile(join(root, asset.path), 'Changed during upload') }
        yield chunk
      }
    }
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const racing = new DocumentRepository(runtime.ctx.fs, store, root, () => runtime.ctx.sandboxPolicy.resolve())
  await assert.rejects(racing.repairAsset(asset.path, inspection.version!, inspection.digest!, ref, 'text/plain'), /changed after inspection/)
  assert.equal(changed, true)
  assert.equal(await readFile(join(root, asset.path), 'utf8'), 'Changed during upload')
  assert.deepEqual((await repo.attachmentLibrary()).recoveries, [])
})

test('repair reads reject tampered recovery paths and inventory keeps unrelated valid records visible', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-corruption-paths-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const { repo, ref, asset, inspection } = await original(runtime, root)
  await repo.repairAsset(asset.path, inspection.version!, inspection.digest!, ref, 'text/plain')
  const entry = (await repo.attachmentLibrary()).recoveries![0]!, directory = join(root, '.rove/documents/attachment-recovery', entry.key)
  const outside = join(root, 'outside.txt'); await writeFile(outside, 'unrelated bytes')
  await rm(join(directory, 'original')); await symlink(outside, join(directory, 'original'))
  await assert.rejects(repo.preservedAsset(entry.key, 0, 100), /symbolic/)
  await mkdir(join(root, '.rove/documents/attachment-recovery/invalid-record'))
  const inventory = await repo.attachmentLibrary()
  assert.ok(inventory.errors.some(error => error.message.includes('symbolic')))
  assert.ok(inventory.errors.some(error => error.path.endsWith('invalid-record')))
  assert.equal(await readFile(outside, 'utf8'), 'unrelated bytes')
})

test('a killed Host leaves the captured file visible and can finish repair from disk after restart', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-corruption-crash-'))
  let runtime: Runtime | undefined
  const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/attachment-repair-crash.ts', import.meta.url)), root], { stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostics = ''; child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject) })
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited; await runtime?.dispose(); await rm(root, { recursive: true, force: true }) })
  let checkpoint: { path: string } | undefined
  for (let attempt = 0; attempt < 300; attempt++) {
    try { checkpoint = JSON.parse(await readFile(join(root, 'captured.json'), 'utf8')); break } catch { /* Wait for the captured inode, not merely child startup. */ }
    if (child.exitCode !== null) throw new Error(diagnostics)
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.ok(checkpoint, diagnostics || 'The Host did not reach attachment capture.')
  child.kill('SIGKILL'); await exited
  runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = repoFor(runtime, root), inventory = await repo.attachmentLibrary(), entry = inventory.recoveries![0]!
  assert.ok(entry.preserved); assert.equal(entry.resumable, true)
  assert.equal(inventory.entries.find(item => item.path === checkpoint!.path)?.status, 'missing')
  assert.equal(Buffer.from((await repo.preservedAsset(entry.key, 0, 100)).data, 'base64').toString(), 'Captured damaged bytes')
  await repo.resumeAssetRepair(entry.key)
  assert.equal(await readFile(join(root, checkpoint.path), 'utf8'), 'Verified original bytes')
  assert.equal((await repo.attachmentLibrary()).recoveries![0]!.resumable, false)
})

test('continuing repair drains through session disposal and refreshes only after the Host completes', async () => {
  const info: EditorInfo = { name: 'repair', workspaceId: 'repair-lifetime', root: '/workspace', maxBytes: 1048576,
    settings: { revision: 0, writable: true, value: { fontFamily: 'sans-serif', fontSize: 16, lineNumbers: true, lineWrapping: true, tabSize: 2 } } }
  const path = 'Notes/assets/' + 'a'.repeat(64) + '/file.txt'
  let finish!: (value: { path: string }) => void, disposed = false, refreshed = 0
  const notes = new DocumentSession(info, ((method, args) => {
    assert.equal(method, 'notes.resumeAssetRepair'); assert.equal(args?.key, 'reviewed-repair')
    return new Promise<{ path: string }>(resolve => { finish = resolve })
  }) as Request)
  notes.onFileChange('rove-asset:' + encodeURIComponent(path), () => { refreshed++ })
  notes.onDispose(() => { disposed = true })
  const repair = notes.resumeAttachmentRepair('reviewed-repair'), stopping = notes.dispose()
  await Promise.resolve(); assert.equal(disposed, false); assert.equal(refreshed, 0)
  finish({ path }); await repair; await stopping
  assert.equal(disposed, true); assert.equal(refreshed, 1)
  await assert.rejects(notes.resumeAttachmentRepair('reviewed-repair'), /stopped/)
})
