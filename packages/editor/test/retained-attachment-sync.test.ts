import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { DocumentFiles } from '../src/host/document-files.js'
import { DocumentSyncFiles } from '../src/host/document-sync-files.js'

const signal = () => new AbortController().signal
const connection = 'a'.repeat(64)
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-retained-sync-files-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const retained = '.rove/documents/library-moves/retained.bin', path = 'Notes/original.bin', bytes = Buffer.from([0, 255, 1, 7])
  await mkdir(join(root, retained, '..'), { recursive: true }); await mkdir(join(root, 'Notes'))
  await writeFile(join(root, retained), bytes)
  const local = (fs = runtime.ctx.fs, store = runtime.ctx.attachments) => new DocumentSyncFiles(fs,
    new DocumentFiles(fs, root, async () => { throw new Error('Unexpected native read') }, () => runtime.ctx.sandboxPolicy.resolve()), store, root, () => ['Notes'],
    async () => { throw new Error('Unexpected document publication') }, async name => name === path || name.includes('/assets/') ? retained : undefined)
  return { root, runtime, retained, path, bytes, local }
}

test('retained resource snapshots preserve exact source and represent actual path absence without materializing it', async t => {
  const f = await fixture(t), local = f.local(), source = '\ufeff# Source\r\n[File](original.bin)\n'
  await writeFile(join(f.root, 'Notes/note.md'), source)
  const snapshot = await local.snapshot(signal()), file = snapshot.get(f.path)!
  assert.equal(file.version, null)
  assert.equal(file.entry.hash, createHash('sha256').update(f.bytes).digest('hex'))
  assert.equal(await readFile(join(f.root, 'Notes/note.md'), 'utf8'), source)
  await assert.rejects(stat(join(f.root, f.path)), { code: 'ENOENT' })
  assert.equal(await local.read('Notes/absent.md', signal(), 'markdown'), undefined)
  assert.equal(await local.read('Notes/unknown.bin', signal(), 'asset'), undefined)
})

test('an independent file at a former name wins over retained bytes and refuses stale incoming writes', async t => {
  const f = await fixture(t), local = f.local(), before = await local.read(f.path, signal(), 'asset')
  await writeFile(join(f.root, f.path), 'Independent local content')
  const current = await local.read(f.path, signal(), 'asset')
  assert.ok(current?.version); assert.notEqual(current.entry.hash, before!.entry.hash)
  await assert.rejects(local.apply(f.path, before, before!.entry, signal(), connection), /local file changed/)
  assert.equal(await readFile(join(f.root, f.path), 'utf8'), 'Independent local content')
})

test('a former name occupied during a retained read is not silently adopted', async t => {
  const f = await fixture(t)
  let once = true
  const fs = new Proxy(f.runtime.ctx.fs, { get(target, key) {
    if (key === 'readByteRange') return async (...args: Parameters<FileSystem['readByteRange']>) => {
      if (once && target.processPath(args[0]).endsWith('/' + f.retained)) { once = false; await writeFile(join(f.root, f.path), 'Outside writer') }
      return target.readByteRange(...args)
    }
    const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  await assert.rejects(f.local(fs).read(f.path, signal(), 'asset'), /local file changed/)
  assert.equal(await readFile(join(f.root, f.path), 'utf8'), 'Outside writer')
})

test('changed retained bytes and damaged managed resources are refused before publication', async t => {
  const f = await fixture(t), local = f.local(), before = await local.read(f.path, signal(), 'asset')
  await writeFile(join(f.root, f.retained), 'Different retained bytes')
  await assert.rejects(local.apply(f.path, before, before!.entry, signal(), connection), /local file changed/)
  await assert.rejects(stat(join(f.root, f.path)), { code: 'ENOENT' })
  const managed = 'Notes/assets/' + before!.entry.hash + '/original.bin'
  await assert.rejects(local.read(managed, signal(), 'asset'), /managed attachment is damaged/)
  const abort = new AbortController(); abort.abort(new Error('Stopped retained read'))
  await assert.rejects(local.read(f.path, abort.signal, 'asset'), /Stopped retained read/)
})

test('interrupted retained-original staging never exposes partial bytes as a recoverable captured original', async t => {
  const f = await fixture(t), original = f.local(), before = await original.read(f.path, signal(), 'asset')
  let interrupted = true
  const store = new Proxy(f.runtime.ctx.attachments, { get(target, key) {
    if (key === 'readFileStream') return async function* (...args: Parameters<AttachmentStore['readFileStream']>) {
      if (interrupted && args[0].attachmentId === 'sha256:' + before!.entry.hash) { yield f.bytes.subarray(0, 1); throw new Error('Injected staging interruption') }
      yield* target.readFileStream(...args)
    }
    const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value
  } })
  const local = f.local(f.runtime.ctx.fs, store), incoming = await f.runtime.ctx.attachments.saveFile({ data: Buffer.from('Incoming content'), name: 'sync-object' })
  const entry = { hash: incoming.attachmentId.slice(7), bytes: incoming.bytes, kind: 'asset' as const }
  await assert.rejects(local.apply(f.path, before, entry, signal(), connection), /Injected staging/)
  const records = await readdir(join(f.root, '.rove/documents/sync/originals'))
  assert.equal(records.length, 1)
  const directory = join(f.root, '.rove/documents/sync/originals', records[0]!)
  await assert.rejects(stat(join(directory, 'original')), { code: 'ENOENT' })
  await assert.rejects(stat(join(directory, 'incoming')), { code: 'ENOENT' })
  await local.recover(connection, signal())
  await assert.rejects(stat(join(f.root, f.path)), { code: 'ENOENT' })
  assert.equal((await local.originals()).filter(row => row.preserved).length, 0)
  interrupted = false
  await local.apply(f.path, before, entry, signal(), connection)
  assert.equal(await readFile(join(f.root, f.path), 'utf8'), 'Incoming content')
  const preserved = (await local.originals()).find(row => row.preserved)!
  assert.deepEqual(Buffer.from((await local.originalFile(preserved.key, preserved.preserved!.version, 0, 100, signal())).data, 'base64'), f.bytes)
})
