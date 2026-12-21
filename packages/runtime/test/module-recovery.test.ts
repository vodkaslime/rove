import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRoveRuntime } from '../dist/index.js'
import { crashClient, crashHost, crashModuleInstall, moduleCrashFixture, pauseModuleInstall } from '../../../tests/module-crash-fixture.js'

async function workspace(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-module-recovery-'))
  const runtimes: Awaited<ReturnType<typeof createRoveRuntime>>[] = []
  t.after(async () => {
    for (const runtime of runtimes) await runtime.dispose()
    await rm(rootDir, { recursive: true, force: true })
  })
  return { rootDir, open: async () => {
    const runtime = await createRoveRuntime({ rootDir, profile: null })
    runtimes.push(runtime)
    return runtime
  } }
}
async function transaction(root: string) {
  const names = await readdir(join(root, '.rove/module-transactions'))
  const id = names.find(name => name !== 'lock')
  assert.ok(id)
  return join(root, '.rove/module-transactions', id)
}

for (const [checkpoint, installed] of [
  ['before-receipt', false], ['after-receipt', false], ['partial-stage', false],
  ['journal-prepared', false], ['before-backup', false], ['after-backup', false],
  ['before-activate', false], ['after-activate', true], ['before-draft', true],
  ['after-draft', true], ['before-journal-remove', true], ['after-journal-remove', true],
  ['after-stage-remove', true], ['before-receipt-remove', true], ['after-receipt-remove', true],
] as const) {
  test(`SIGKILL at ${checkpoint} recovers complete source and reviewed draft without running it`, { timeout: 45000 }, async t => {
    const { rootDir, open } = await workspace(t)
    const { draftId } = await moduleCrashFixture(rootDir)
    await crashModuleInstall(rootDir, checkpoint, draftId)
    let runtime = await open()
    const module = await runtime.ctx.modules.inspect('crash-module')
    const version = installed ? 'new' : 'old'
    assert.equal(module.source, crashHost(version))
    assert.equal(module.clientSource, crashClient(version))
    assert.equal(await readFile(join(rootDir, '.rove/modules/crash-module/README.md'), 'utf8'), 'Keep the user documentation.\n')
    const review = await runtime.ctx.modules.inspectDraft(draftId)
    assert.equal(review.status, installed ? 'applied' : 'pending')
    const completed = checkpoint === 'after-receipt-remove'
    if (checkpoint !== 'before-receipt' && !completed) assert.match(review.recovery!, installed ? /Recovered saved files/ : /did not replace/)
    if (installed) {
      assert.ok(review.backupPath)
      assert.equal(await readFile(join(review.backupPath, 'index.js'), 'utf8'), crashHost('old'))
      assert.equal(await readFile(join(review.backupPath, 'client.js'), 'utf8'), crashClient('old'))
      assert.equal(await readFile(join(review.backupPath, 'README.md'), 'utf8'), 'Keep the user documentation.\n')
    }
    const entry = runtime.ctx.modules.list().find(item => item.name === 'crash-module')!
    assert.equal(entry.status, installed && !completed ? 'disabled' : 'available')
    assert.equal(entry.pluginId, undefined)
    assert.deepEqual(await readdir(join(rootDir, '.rove/module-transactions')), [])
    await runtime.dispose()
    runtime = await open()
    assert.equal((await runtime.ctx.modules.inspectDraft(draftId)).status, review.status)
    assert.equal(runtime.ctx.modules.list().find(item => item.name === 'crash-module')?.status, entry.status)
    if (installed) assert.equal(runtime.ctx.modules.list().find(item => item.name === 'crash-module')?.recovery, entry.recovery)
    if (!installed) {
      const retry = await runtime.ctx.modules.inspectDraft(draftId)
      await runtime.ctx.modules.applyDraft(draftId, retry.digest, 'prepare')
      assert.equal((await runtime.ctx.modules.inspect('crash-module')).source, crashHost('new'))
      assert.equal((await runtime.ctx.modules.inspectDraft(draftId)).status, 'applied')
    }
  })
}

test('recovery releases its file lock before awaiting a plugin disposer that reads saved source', { timeout: 10000 }, async t => {
  const { rootDir, open } = await workspace(t)
  const runtime = await open()
  let cleaned = false
  runtime.ctx.provide('recoveryProbe', { done: () => { cleaned = true } })
  const draft = await runtime.ctx.modules.proposeSource({ name: 'crash-module', description: 'Read files during disposal', summary: 'Exercise cooperative cleanup',
    capabilities: [], baseDigest: null, source: `return { inject: ['modules', 'recoveryProbe'], apply(ctx) {
      ctx.effect(() => async () => { await ctx.modules.inspect('crash-module'); ctx.recoveryProbe.done(); });
    } }` })
  await runtime.ctx.modules.applyDraft(draft.id, (await runtime.ctx.modules.inspectDraft(draft.id)).digest)
  const current = await runtime.ctx.modules.inspect('crash-module')
  const id = randomUUID()
  const directory = join(rootDir, '.rove/module-transactions', id)
  await mkdir(directory)
  await writeFile(join(directory, 'operation.json'), JSON.stringify({ schemaVersion: 1, id, name: 'crash-module', baseDigest: null, installedDigest: current.digest }))
  await runtime.ctx.modules.inspect('crash-module')
  assert.equal(cleaned, true)
  assert.equal(runtime.ctx.modules.list().find(item => item.name === 'crash-module')?.status, 'disabled')
  await runtime.ctx.modules.mountManifest('crash-module')
  assert.equal(runtime.ctx.modules.list().find(item => item.name === 'crash-module')?.recovery, undefined)
  await runtime.dispose()
  const restarted = await open()
  assert.equal(restarted.ctx.modules.list().find(item => item.name === 'crash-module')?.recovery, undefined)
})

test('an activation callback write failure rolls files and draft status back together', async t => {
  const { rootDir, open } = await workspace(t)
  const { draftId } = await moduleCrashFixture(rootDir)
  await crashModuleInstall(rootDir, 'fail-draft-write', draftId)
  const runtime = await open()
  assert.equal((await runtime.ctx.modules.inspect('crash-module')).source, crashHost('old'))
  const review = await runtime.ctx.modules.inspectDraft(draftId)
  assert.equal(review.status, 'pending')
  assert.match(review.recovery!, /did not replace/)
  await runtime.ctx.modules.applyDraft(draftId, review.digest, 'prepare')
  assert.equal((await runtime.ctx.modules.inspect('crash-module')).clientSource, crashClient('new'))
})

test('a living writer retains its lock; restart reclaims the killed owner', async t => {
  const { rootDir, open } = await workspace(t)
  const { draftId } = await moduleCrashFixture(rootDir)
  const worker = await pauseModuleInstall(rootDir, 'journal-prepared', draftId)
  try {
    assert.equal(Number(await readFile(join(rootDir, '.rove/module-transactions/lock'), 'utf8')), worker.pid)
    await assert.rejects(open(), /another package transaction is active/)
    process.kill(worker.pid, 0)
  } finally { await worker.kill() }
  const runtime = await open()
  assert.equal((await runtime.ctx.modules.inspectDraft(draftId)).status, 'pending')
})

for (const filename of ['operation.json', 'pending.json']) {
  test(`a corrupt ${filename} retains files and records until repaired`, async t => {
    const { rootDir, open } = await workspace(t)
    const { draftId } = await moduleCrashFixture(rootDir)
    await crashModuleInstall(rootDir, 'after-backup', draftId)
    const directory = await transaction(rootDir)
    const path = join(directory, filename)
    const original = await readFile(path, 'utf8')
    const receipt = JSON.parse(await readFile(join(directory, 'operation.json'), 'utf8'))
    const backup = join(rootDir, '.rove/module-history', `crash-module-${receipt.id}`)
    await writeFile(path, '{')
    await assert.rejects(open(), /files.*retained/i)
    assert.equal(await readFile(join(backup, 'index.js'), 'utf8'), crashHost('old'))
    assert.equal(await readFile(join(directory, 'staging/module/client.js'), 'utf8'), crashClient('new'))
    assert.equal(await readFile(path, 'utf8'), '{')
    await writeFile(path, original)
    const runtime = await open()
    assert.equal((await runtime.ctx.modules.inspect('crash-module')).source, crashHost('old'))
    assert.equal((await runtime.ctx.modules.inspectDraft(draftId)).status, 'pending')
  })
}

test('recovery preserves external source and draft edits and keeps the module stopped', async t => {
  const { rootDir, open } = await workspace(t)
  const { draftId } = await moduleCrashFixture(rootDir)
  await crashModuleInstall(rootDir, 'after-activate', draftId)
  const edited = crashHost('user-edited')
  await writeFile(join(rootDir, '.rove/modules/crash-module/index.js'), edited)
  const path = join(rootDir, '.rove/module-drafts', `${draftId}.json`)
  const draft = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(path, JSON.stringify({ ...draft, source: crashHost('new-draft') }))
  const retained = await readFile(path, 'utf8')
  const runtime = await open()
  assert.equal((await runtime.ctx.modules.inspect('crash-module')).source, edited)
  assert.equal(await readFile(path, 'utf8'), retained)
  const entry = runtime.ctx.modules.list().find(item => item.name === 'crash-module')!
  assert.equal(entry.status, 'disabled')
  assert.match(entry.recovery!, /Files changed/)
  const history = join(rootDir, '.rove/module-history')
  const reportName = (await readdir(history)).find(name => name.endsWith('.recovery.json'))!
  const report = JSON.parse(await readFile(join(history, reportName), 'utf8'))
  assert.equal(report.outcome, 'conflict')
  assert.equal(await readFile(join(report.backupPath, 'index.js'), 'utf8'), crashHost('old'))
})

for (const checkpoint of ['partial-stage', 'after-activate']) {
  test(`template creation interrupted at ${checkpoint} never leaves an auto-running partial module`, async t => {
    const { rootDir, open } = await workspace(t)
    await crashModuleInstall(rootDir, checkpoint)
    const runtime = await open()
    assert.deepEqual(runtime.ctx.moduleViews.list(), [])
    const entry = runtime.ctx.modules.list().find(item => item.name === 'crash-module')
    if (checkpoint === 'after-activate') {
      assert.equal(entry?.status, 'disabled')
      await runtime.ctx.modules.mountManifest('crash-module')
    } else {
      assert.equal(entry, undefined)
      await runtime.ctx.modules.createGenerated({ name: 'crash-module', template: 'note', description: 'Recovered note' })
    }
    assert.equal(runtime.ctx.moduleViews.list()[0]?.text, 'Recovered note')
  })
}

test('a missing receipt with unknown files and an ambiguous owner lock preserve their contents', async t => {
  const { rootDir, open } = await workspace(t)
  const { draftId } = await moduleCrashFixture(rootDir)
  await crashModuleInstall(rootDir, 'before-receipt', draftId)
  const directory = await transaction(rootDir)
  await writeFile(join(directory, 'notes.txt'), 'Retain this unrecognized file')
  await assert.rejects(open(), /Incomplete module installation receipt; files were retained/)
  assert.equal(await readFile(join(directory, 'notes.txt'), 'utf8'), 'Retain this unrecognized file')
  // Repair only the test-owned addition; the valid atomic-write temp is known.
  await rm(join(directory, 'notes.txt'))
  const lock = join(rootDir, '.rove/module-transactions/lock')
  await writeFile(lock, '')
  await assert.rejects(open(), /another package transaction is active/)
  assert.equal(await readFile(lock, 'utf8'), '')
  await rm(lock)
  const runtime = await open()
  assert.equal((await runtime.ctx.modules.inspectDraft(draftId)).status, 'pending')
  const modules = runtime.ctx.modules
  await runtime.dispose()
  await assert.rejects(modules.listDrafts(), /transactions have stopped/)
})
