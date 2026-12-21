import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { Context } from '@deepseek-ai/cordis'
import FileSettingsProvider from '@deepseek-ai/dsh-settings-file'
import { SessionId, SessionSeq, SESSION_FORMAT_VERSION } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { openApplicationData } from '@rove/runtime/application-data'
import { legacyDataDecisions } from '../electron/application-data-decisions.js'
import { reviewApplicationData, reviewedLegacyRevisions } from '../electron/application-data-review.js'
import { dataInventory, legacyFamilies } from '../electron/application-data-files.js'
import { prepareDesktopApplicationData } from '../electron/application-data-startup.js'
import { legacyApplicationDataStatus, migrateApplicationData } from '../electron/application-data-migration.js'

const event = (seq: number, text: string) => ({ seq: SessionSeq(seq), time: 1000 + seq, type: 'user/message' as const, surfaceOp: 'append' as const,
  data: createUserMessage({ content: [{ type: 'text' as const, text }], source: { kind: 'user' as const } }) })
async function append(home: string, text: string) {
  const ctx = await openApplicationData(home)
  try {
    const writer = await ctx.sessionPersistence.open(SessionId('legacy-session'), 'write')
    try { await writer.append([event((await writer.read()).events.length, text)]) }
    finally { await writer.close() }
  } finally { await ctx.fiber.dispose() }
}
async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-data-review-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const workspace = join(root, 'project'), userData = join(root, 'native'), source = join(workspace, '.rove'), home = join(userData, 'application-data')
  await mkdir(workspace); await mkdir(userData)
  const ctx = await openApplicationData(source)
  try {
    const writer = await ctx.sessionPersistence.create({ id: SessionId('legacy-session'), version: SESSION_FORMAT_VERSION,
      createdAt: 1000, cwd: workspace, isSeeded: false, delegationDepth: 0 })
    await writer.append([event(0, 'Shared beginning')]); await writer.close()
  } finally { await ctx.fiber.dispose() }
  const options = { userData, workspace, recent: [] }
  await prepareDesktopApplicationData(options)
  const reviewOptions = { userData, workspaces: [workspace], deferred: [] }
  const review = () => reviewApplicationData(reviewOptions)
  const revisions = async () => (await review()).sources.filter(row => row.status === 'changed').map(row => row.revision!)
  return { root, workspace, userData, source, home, options, reviewOptions, review, revisions }
}

test('reviewed compatible history and new Sessions import atomically, replace the source receipt and retain the originals', async t => {
  const f = await fixture(t)
  await append(f.source, 'Continuation in the old application')
  const ctx = await openApplicationData(f.source)
  try {
    const writer = await ctx.sessionPersistence.create({ id: SessionId('later-session'), version: SESSION_FORMAT_VERSION,
      createdAt: 2000, cwd: f.workspace, isSeeded: false, delegationDepth: 0 })
    await writer.append([event(0, 'New legacy conversation')]); await writer.close()
  } finally { await ctx.fiber.dispose() }
  const before = await dataInventory(f.source, legacyFamilies), review = await f.review()
  assert.equal(review.sources[0]!.status, 'changed')
  assert.equal(review.canContinue, true)
  const reconcile = reviewedLegacyRevisions([review.sources[0]!.revision], review)
  const imported = await prepareDesktopApplicationData({ ...f.options, reconcile })
  assert.equal(imported.changed, true)
  assert.deepEqual(await dataInventory(f.source, legacyFamilies), before)
  const receipt = JSON.parse(await readFile(join(f.home, 'rove-data-migration.json'), 'utf8'))
  assert.equal(receipt.sources.length, 1)
  assert.deepEqual(receipt.sources[0].sessions, { created: 1, extended: 1, unchanged: 0 })
  assert.equal(receipt.sources[0].digest, reconcile[0]!.digest)
  const shared = await openApplicationData(f.home)
  try {
    const reader = await shared.sessionPersistence.open(SessionId('legacy-session'), 'read')
    try { assert.match(JSON.stringify((await reader.read()).events), /Continuation in the old application/) }
    finally { await reader.close() }
    assert.ok(await shared.sessionPersistence.stat(SessionId('later-session')))
  } finally { await shared.fiber.dispose() }
  assert.equal((await f.review()).sources[0]!.status, 'unchanged')
})

test('stale reviews, source writers and changes during staging cannot publish reviewed data', async t => {
  const f = await fixture(t)
  await append(f.source, 'Reviewed continuation')
  const reconcile = await f.revisions(), before = await dataInventory(f.home, legacyFamilies)
  await append(f.source, 'Unreviewed continuation')
  assert.throws(() => reviewedLegacyRevisions(reconcile, { home: f.home, explicit: false, canContinue: true, sources: [] }), /changed after review/)
  await assert.rejects(prepareDesktopApplicationData({ ...f.options, reconcile }), /changed after review/)
  const current = await f.revisions(), source = await openApplicationData(f.source)
  const writer = await source.sessionPersistence.open(SessionId('legacy-session'), 'write')
  try { await assert.rejects(prepareDesktopApplicationData({ ...f.options, reconcile: current }), /writer|owned|ownership/i) }
  finally { await writer.close(); await source.fiber.dispose() }
  await assert.rejects(migrateApplicationData({ dataHome: f.home, workspace: f.workspace, transactions: join(f.userData, 'data-migrations'),
    sources: [{ workspace: f.workspace, home: f.source }], reconcile: current, hooks: {
      async beforeActivate() { await append(f.source, 'Changed while the candidate was staged') }, async afterActivate() {},
    } }), /changed during migration/)
  assert.deepEqual(await dataInventory(f.home, legacyFamilies), before)
  await assert.rejects(prepareDesktopApplicationData({ ...f.options, reconcile: [{ ...current[0]!, home: join(f.root, 'unrelated') }] }), /changed after migration|no longer available/)
})

test('divergent history and plugin storage conflicts preserve both source and shared data', async t => {
  for (const kind of ['history', 'plugin']) await t.test(kind, async t => {
    const f = await fixture(t)
    if (kind === 'history') {
      await append(f.source, 'Old application branch')
      await append(f.home, 'Current application branch')
    } else {
      for (const [home, value] of [[f.source, 'Old plugin state'], [f.home, 'Current plugin state']]) {
        await mkdir(join(home!, 'storage'), { recursive: true })
        await writeFile(join(home!, 'storage/plugin.json'), value!)
      }
    }
    const source = await dataInventory(f.source), shared = await dataInventory(f.home)
    await assert.rejects(prepareDesktopApplicationData({ ...f.options, reconcile: await f.revisions() }), kind === 'history' ? /history diverges at event 1/ : /Application data conflicts.*plugin.json/)
    assert.deepEqual(await dataInventory(f.source), source)
    assert.deepEqual(await dataInventory(f.home), shared)
  })
})

test('explicit continuation persists in native Settings, finds forgotten sources and expires when the source changes', async t => {
  const f = await fixture(t)
  const other = join(f.root, 'other'); await mkdir(other)
  await append(f.source, 'Deferred history')
  const mount = async () => {
    const ctx = new Context()
    await ctx.plugin(FileSettingsProvider, { path: join(f.userData, 'settings.json'), watch: false })
    return { ctx, decisions: legacyDataDecisions(ctx) }
  }
  let native = await mount()
  try { await native.decisions.defer(await f.revisions()) } finally { await native.ctx.fiber.dispose() }
  native = await mount()
  try {
    const deferred = native.decisions.read()
    assert.equal((await prepareDesktopApplicationData({ ...f.options, workspace: other, deferred })).changed, false)
    assert.equal(await legacyApplicationDataStatus(f.home, f.workspace, deferred), 'ready')
    const review = await reviewApplicationData({ ...f.reviewOptions, workspaces: [other], deferred })
    assert.equal(review.sources.find(row => row.home === f.source)?.status, 'deferred')
    const unchanged = await dataInventory(f.home)
    await append(f.source, 'A later change needs a new decision')
    await assert.rejects(prepareDesktopApplicationData({ ...f.options, workspace: other, deferred }), /changed after deferral/)
    await assert.rejects(legacyApplicationDataStatus(f.home, f.workspace, deferred), /changed after deferral/)
    assert.equal((await prepareDesktopApplicationData({ ...f.options, existingOnly: true })).changed, false)
    assert.deepEqual(await dataInventory(f.home), unchanged)
    assert.equal((await reviewApplicationData({ ...f.reviewOptions, deferred })).sources[0]!.status, 'changed')
    const before = native.decisions.read()
    await rm(join(f.userData, 'settings.json')); await mkdir(join(f.userData, 'settings.json'))
    await assert.rejects(native.decisions.defer(await f.revisions()))
    assert.deepEqual(native.decisions.read(), before)
  } finally { await native.ctx.fiber.dispose() }
})

test('a deferred first-visit source stays discoverable, requires review after changes and can be imported without a stale decision blocking later startup', async t => {
  const f = await fixture(t)
  const other = join(f.root, 'not-recent'); await mkdir(join(other, '.rove/storage'), { recursive: true })
  const path = join(other, '.rove/storage/new-plugin.json'); await writeFile(path, '{"revision":1}')
  const initial = await reviewApplicationData({ ...f.reviewOptions, workspaces: [other] })
  const deferred = [initial.sources.find(row => row.workspace === other)!.revision!]
  const options = { ...f.options, deferred }
  assert.equal((await prepareDesktopApplicationData(options)).changed, false)
  assert.equal((await reviewApplicationData({ ...f.reviewOptions, deferred })).sources.find(row => row.workspace === other)!.status, 'deferred')
  await writeFile(path, '{"revision":2}')
  const review = await reviewApplicationData({ ...f.reviewOptions, deferred }), changed = review.sources.find(row => row.workspace === other)!
  assert.equal(changed.status, 'changed')
  await assert.rejects(prepareDesktopApplicationData(options), /changed after deferral/)
  await assert.rejects(legacyApplicationDataStatus(f.home, other, deferred), /changed after deferral/)
  assert.equal((await prepareDesktopApplicationData({ ...options, reconcile: [changed.revision!] })).changed, true)
  assert.equal((await prepareDesktopApplicationData(options)).changed, false)
  assert.equal(await legacyApplicationDataStatus(f.home, other, deferred), 'ready')
  assert.equal((await reviewApplicationData({ ...f.reviewOptions, deferred })).sources.find(row => row.workspace === other)!.status, 'unchanged')
})

test('review reports unreadable sources and does not offer existing-data continuation before first import', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-data-review-error-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const workspace = join(root, 'project'); await mkdir(workspace)
  await writeFile(join(workspace, '.rove'), 'Invalid legacy directory')
  const options = { userData: join(root, 'native'), workspaces: [workspace], deferred: [] }
  const review = await reviewApplicationData(options)
  assert.equal(review.canContinue, false)
  assert.equal(review.sources[0]!.status, 'error')
  assert.match(review.sources[0]!.error!, /not a directory/)
  assert.deepEqual(await reviewApplicationData({ ...options, dataHome: join(root, 'explicit') }), {
    home: join(root, 'explicit'), explicit: true, canContinue: false, sources: [],
  })
})

test('startup discovers receipt sources after recovering an interrupted activation even when Recent no longer names them', { skip: process.platform === 'win32', timeout: 30000 }, async t => {
  const f = await fixture(t)
  const other = join(f.root, 'other'); await mkdir(join(other, '.rove/storage'), { recursive: true })
  await writeFile(join(other, '.rove/storage/later.json'), '{}')
  const input = join(f.root, 'interrupted.json')
  await writeFile(input, JSON.stringify({ dataHome: f.home, workspace: f.workspace, transactions: join(f.userData, 'data-migrations'),
    sources: [{ home: join(other, '.rove'), workspace: other }], phase: 'active-moved' }))
  const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/application-data-child.ts', import.meta.url)), input], { stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''; child.stderr.on('data', chunk => { stderr += chunk })
  const signal = await new Promise<string | null>((resolve, reject) => { child.once('error', reject); child.once('exit', (_code, signal) => resolve(signal)) })
  assert.equal(signal, 'SIGKILL', stderr)
  await append(f.source, 'Source changed after the interrupted application stopped')
  await assert.rejects(prepareDesktopApplicationData({ ...f.options, workspace: other }), /changed after migration/)
  assert.ok(await readFile(join(f.home, 'rove-data-migration.json')), 'Original transaction restored the shared home before checking source changes')
  assert.equal((await prepareDesktopApplicationData({ ...f.options, workspace: other, existingOnly: true })).changed, false)
})
