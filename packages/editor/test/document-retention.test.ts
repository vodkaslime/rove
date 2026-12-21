import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { DocumentRepository } from '../src/host/documents.js'
import { defaultRetention, validateRetentionSettings } from '../src/shared/document-retention.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'
import { prepareRetentionLibrary } from '../../../tests/fixtures/retention-library.js'

const policy = { ...defaultRetention, historyEnabled: true, historyDays: 30, keepLatest: 1, trashEnabled: true, trashDays: 30 }
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-automatic-retention-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repository = () => new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const repo = repository(), library = await prepareRetentionLibrary(repo, root)
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  return { root, runtime, repository, repo, ...library, read: (path: string) => readFile(join(root, path), 'utf8') }
}

test('disabled defaults retain everything; an enabled background policy removes old native/Markdown copies and protects current writing', async t => {
  const f = await fixture(t), owner = f.repo.retentionScope(defaultRetention)
  t.after(() => owner.dispose())
  assert.equal((await owner.run()).phase, 'disabled')
  for (const path of f.histories.flat()) assert.ok(existsSync(join(f.root, path)))
  const before = await Promise.all([f.read(f.native.path), f.read(f.markdown), f.read('Notes/assets/keep.txt')])
  await owner.configure(policy)
  assert.equal(owner.getStatus().phase, 'waiting')
  const deadline = Date.now() + 10000
  while (['waiting', 'running'].includes(owner.getStatus().phase) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 40))
  const result = owner.getStatus(); assert.equal(result.phase, 'ready', JSON.stringify(result))
  assert.equal(result.historyVersions, f.histories.flat().length - 2); assert.equal(result.trashEntries, 2); assert.equal(result.protectedTrash, 3)
  assert.ok(result.bytes > 0); assert.ok(result.completedAt); assert.ok(result.nextRunAt)
  for (const namespace of f.namespaces) assert.equal((await readdir(join(f.root, namespace))).filter(name => /^[a-f\d]{64}\.json$/.test(name)).length, 1)
  for (const name of ['old-native', 'old-markdown']) assert.equal(existsSync(join(f.root, f.trash[name]!)), false)
  for (const name of ['legacy-native', 'changed-native', 'changed-markdown', 'recent-native']) assert.ok(existsSync(join(f.root, f.trash[name]!)))
  assert.deepEqual(await Promise.all([f.read(f.native.path), f.read(f.markdown), f.read('Notes/assets/keep.txt')]), before)
  assert.deepEqual(await f.repo.pendingHistoryCleanup(), { entries: [], errors: [] })
  assert.deepEqual(await f.repo.pendingTrashCleanup(), { entries: [], errors: [] })
})

test('unverifiable or later-written Trash copies stay available for explicit original review', async t => {
  const f = await fixture(t), result = await f.repo.runRetention({ ...policy, historyEnabled: false }, () => {}, () => {})
  assert.equal(result.trashEntries, 2); assert.equal(result.protectedTrash, 3)
  assert.equal(JSON.parse(await f.read(f.trash['changed-native'] + '/document.rove.json')).title, 'New writing after deletion')
  assert.equal(await f.read(f.trash['changed-markdown'] + '/captured.md'), '# New writing after deletion\n')
  const review = await f.repo.previewTrashRetention(30)
  assert.equal(review.entries.length, 3)
  const changed = review.entries.find(row => row.kind === 'markdown')!
  assert.equal(changed.capturedChanged, true)
  const kept = await f.read(f.native.path)
  const removed = await f.repo.cleanTrash(review, [changed.kind + ':' + changed.key])
  assert.equal(removed.deleted.length, 1); assert.equal(await f.read(f.native.path), kept)
})

test('interrupted automatic deletion survives a new owner and requires original explicit recovery', async t => {
  const f = await fixture(t), preview = await f.repo.previewHistoryRetention(f.native.path, { olderThanDays: 30, keepLatest: 1 })
  const first = preview.entries[0]!.files[0]!.path
  const result = await f.repo.runRetention(policy, () => { if (!existsSync(join(f.root, first))) throw new Error('Interrupted after deletion') }, () => {})
  assert.match(result.error!, /Interrupted/)
  const pending = await f.repo.pendingHistoryCleanup(); assert.equal(pending.entries.length, 1)
  const remaining = pending.entries[0]!.entries.flatMap(row => row.files).filter(row => existsSync(join(f.root, row.path)))
  const restarted = f.repository(), owner = restarted.retentionScope(policy); t.after(() => owner.dispose())
  const blocked = await owner.run(); assert.equal(blocked.phase, 'attention'); assert.match(blocked.error!, /Review interrupted/)
  for (const file of remaining) assert.ok(existsSync(join(f.root, file.path)))
  assert.ok(existsSync(join(f.root, f.trash['old-native']!)))
  const resumed = await restarted.resumeHistoryCleanup(pending.entries[0]!.key); assert.equal(resumed.pending, undefined)
  assert.equal((await owner.run()).phase, 'ready')
  assert.equal((await restarted.pendingHistoryCleanup()).entries.length, 0)
})

test('policy withdrawal drains admitted work, leaves its journal and allows ordinary local saves', async t => {
  const f = await fixture(t), owner = f.repo.retentionScope(policy); t.after(() => owner.dispose())
  const preview = await f.repo.previewHistoryRetention(f.native.path, { olderThanDays: 30, keepLatest: 1 }), first = preview.entries[0]!.files[0]!.path
  const original = f.repo.runRetention.bind(f.repo); let stopped: Promise<void> | undefined
  f.repo.runRetention = (settings, check, progress) => original(settings, () => {
    if (!existsSync(join(f.root, first)) && !stopped) stopped = owner.configure(defaultRetention)
    check()
  }, progress)
  await owner.run(); assert.ok(stopped); await stopped
  assert.equal(owner.getStatus().phase, 'disabled')
  const pending = await f.repo.pendingHistoryCleanup(); assert.equal(pending.entries.length, 1)
  assert.ok(existsSync(join(f.root, f.trash['old-native']!)))
  await f.repo.saveSourceFile('Notes/independent.md', '# Writing stays available\n', null)
  assert.equal(await f.read('Notes/independent.md'), '# Writing stays available\n')
  await owner.dispose(); assert.ok((await f.repo.pendingHistoryCleanup()).entries.length)
})

test('damaged history and read-only filesystem policy refuse automatic cleanup without deleting current files', async t => {
  const f = await fixture(t), original = await f.read(f.native.path)
  const denied = new DocumentRepository(f.runtime.ctx.fs, f.runtime.ctx.attachments, f.root, () => ({ mode: 'read-only', workspaceRoot: f.root, extraWriteRoots: [] }))
  const owner = denied.retentionScope(policy); t.after(() => owner.dispose())
  assert.equal((await owner.run()).phase, 'attention')
  for (const path of f.histories.flat()) assert.ok(existsSync(join(f.root, path)))
  await writeFile(join(f.root, f.histories[0]![0]!), '{damaged')
  const current = f.repo.retentionScope(policy); t.after(() => current.dispose())
  assert.equal((await current.run()).phase, 'attention')
  assert.equal(await f.read(f.native.path), original)
  assert.ok(existsSync(join(f.root, f.trash['old-native']!)))
})

test('ordinary saves join the existing queue between cleanup batches and a folder change stops further admission', async t => {
  const f = await fixture(t)
  let saving: ReturnType<DocumentRepository['saveSourceFile']> | undefined, batches = 0
  const result = await f.repo.runRetention({ ...policy, trashEnabled: false }, () => {}, () => {
    batches++
    if (!saving) saving = f.repo.saveSourceFile('Notes/during-cleanup.md', '# Saved between batches\n', null)
    else assert.ok(existsSync(join(f.root, 'Notes/during-cleanup.md')))
  })
  await saving; assert.ok(batches >= 2); assert.equal(result.error, '')
  assert.equal(await f.read('Notes/during-cleanup.md'), '# Saved between batches\n')
  const owner = f.repo.retentionScope({ ...policy, historyEnabled: false }); t.after(() => owner.dispose())
  const original = f.repo.runRetention.bind(f.repo)
  f.repo.runRetention = (settings, check, progress) => original(settings, () => {
    check(); f.repo.setLibraryFolders(['Other notes'])
  }, progress)
  const changed = await owner.run(); assert.equal(changed.phase, 'attention'); assert.match(changed.error!, /Library folders changed/)
  assert.ok(existsSync(join(f.root, f.trash['old-native']!)))
})

test('automatic policies require explicit enablement and positive age/latest bounds', () => {
  assert.equal(defaultRetention.historyEnabled, false); assert.equal(defaultRetention.trashEnabled, false)
  for (const patch of [{ historyDays: 0 }, { trashDays: -1 }, { historyDays: 1.5 }, { keepLatest: 0 }, { keepLatest: 1001 }, { trashDays: 36501 }])
    assert.throws(() => validateRetentionSettings({ ...policy, ...patch }), /retention age/)
})
