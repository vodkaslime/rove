import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'
import { createDesktopRuntime } from '../../../packages/runtime/test/desktop-runtime.js'
import { terminalHistory, terminalHistoryKey } from '../electron/terminal-history.js'
import { outputHistorySpec, directoryHistorySpec } from '../electron/terminal-history-domain.js'
import { workspaceLayouts } from '../electron/workspace-layouts.js'
import * as TerminalPreferences from '../electron/terminal-preferences.js'

const layout = (tab?: string) => JSON.stringify({ version: 1, hiddenViews: [], model: { version: 1,
  root: { type: 'tabset', id: 'main', tabs: tab ? [{ id: tab, title: 'Shell', data: { kind: 'terminal' } }] : [] },
} })

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-history-ownership-'))
  const a = join(root, 'a'), b = join(root, 'b')
  await mkdir(a); await mkdir(b)
  const runtime = await createDesktopRuntime({ rootDir: a, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const { ctx } = runtime
  await ctx.plugin(TerminalPreferences)
  const layouts = await workspaceLayouts(ctx, a)
  for (const dir of [a, b]) await layouts.save(layout('shared'), layouts.read(dir).revision, dir)
  const recordPath = (kind: string, key: string) => join(a, '.rove/storage', `rove_terminal_${kind}`, 'terminals', key + '.json')
  return { ctx, a, b, layouts, recordPath }
}

test('desktop history copies version-two shared records without moving or overwriting another desktop', async t => {
  const { ctx, a, layouts, recordPath } = await fixture(t)
  for (const kind of ['output', 'directory'] as const) {
    const old = await ctx.storage.domain.open(defineDomain({ name: `rove_terminal_${kind}`, version: 2, compatibleVersions: [1], layout: 'per-record', tables: { terminals: domainTable(z.unknown()) } }))
    await old.table('terminals').put(terminalHistoryKey(a, 'shared'), { workspace: a, tab: 'shared',
      ...(kind === 'output' ? { data: 'legacy saved screen', cols: 80, rows: 24, truncated: false } : { path: a }),
      capturedAt: new Date().toISOString(),
    })
    await old.close()
  }
  await Promise.all([layouts.openClient('first'), layouts.openClient('second')])
  const history = await terminalHistory(ctx, layouts, a, () => {})
  for (const client of ['first', 'second']) {
    const restored = await history.bind(client, 'shared', true, a, client)
    assert.equal(restored?.output?.data, 'legacy saved screen')
    assert.equal(restored?.directory, a)
    const copy = JSON.parse(await readFile(recordPath('output', terminalHistoryKey(a, 'shared', client)), 'utf8'))
    assert.equal(copy.record.clientId, client)
  }
  await layouts.save(layout(), layouts.read(a, 'first').revision, a, undefined, 'first')
  await history.checkpoint()
  await assert.rejects(readFile(recordPath('output', terminalHistoryKey(a, 'shared', 'first'))), { code: 'ENOENT' })
  for (const client of [undefined, 'second']) {
    assert.equal(JSON.parse(await readFile(recordPath('output', terminalHistoryKey(a, 'shared', client)), 'utf8')).record.data, 'legacy saved screen')
  }
})

test('version-three process directories retain ownership while PowerShell provenance survives writes, reopening and Client adoption', async t => {
  const { ctx, a, layouts, recordPath } = await fixture(t)
  const key = terminalHistoryKey(a, 'shared')
  const previous = { workspace: a, tab: 'shared', path: a, capturedAt: new Date().toISOString() }
  const old = await ctx.storage.domain.open(defineDomain({ name: 'rove_terminal_directory', version: 3,
    compatibleVersions: [1, 2], layout: 'per-record', tables: { terminals: domainTable(z.unknown()) },
  }))
  await old.table('terminals').put(key, previous)
  await old.close()
  const upgraded = await ctx.storage.domain.open(directoryHistorySpec)
  assert.deepEqual(upgraded.table('terminals').get(key), previous)
  const reported = { ...previous, source: 'powershell' as const }
  await upgraded.table('terminals').put(key, reported)
  await upgraded.close()
  const saved = JSON.parse(await readFile(recordPath('directory', key), 'utf8'))
  assert.equal(saved.version, 4)
  assert.deepEqual(saved.record, reported)

  await layouts.openClient('powershell-client')
  const history = await terminalHistory(ctx, layouts, a, () => {})
  assert.equal((await history.bind('restored', 'shared', true, a, 'powershell-client'))?.directory, a)
  const adoptedKey = terminalHistoryKey(a, 'shared', 'powershell-client')
  assert.deepEqual(JSON.parse(await readFile(recordPath('directory', adoptedKey), 'utf8')).record,
    { ...reported, clientId: 'powershell-client' })
  assert.deepEqual(JSON.parse(await readFile(recordPath('directory', key), 'utf8')).record, reported)
})

for (const provider of ['settings', 'storage-json', 'storage-domain']) test(`new terminals retain their history bindings while ${provider} is withdrawn`, { skip: process.platform !== 'linux', timeout: 30000 }, async t => {
  const { ctx, a, layouts, recordPath } = await fixture(t)
  const statuses = new Map<string, string | undefined>()
  const history = await terminalHistory(ctx, layouts, a, (id, error) => statuses.set(id, error))
  const entry = ctx.loader.resolve(`include:${provider}`)
  await entry.update({ disabled: true }); await ctx.loader.await()
  assert.equal(await history.bind('late', 'shared', true, a), undefined)
  assert.match(statuses.get('late')!, /This shell starts without restored output or directory/)
  await ctx.terminal.openSession({ id: 'late', workspaceRoot: a })
  await ctx.terminal.writeSession('late', "printf '\\154ate-provider-output\\n'\n")
  const deadline = Date.now() + 5000
  while (!(await ctx.terminal.readSession('late')).text.includes('late-provider-output')) {
    assert.ok(Date.now() < deadline); await delay(20)
  }
  await assert.rejects(history.retry('late'), /Terminal history storage is unavailable/)
  await history.checkpointIfAvailable()
  if (provider === 'settings') {
    assert.throws(() => layouts.read(a), /Workspace layout settings are unavailable/)
    await assert.rejects(layouts.save(layout('shared'), 0, a), /Workspace layout settings are unavailable/)
  } else {
    const before = layouts.read(a)
    await layouts.save(before.layout!, before.revision, a)
  }
  await entry.update({ disabled: false }); await ctx.loader.await()
  await history.checkpoint()
  assert.equal(statuses.get('late'), undefined)
  const saved = JSON.parse(await readFile(recordPath('output', terminalHistoryKey(a, 'shared')), 'utf8'))
  assert.match(saved.record.data, /late-provider-output/)
  await history.release('late')
  await ctx.terminal.closeSession('late')
})

for (const provider of ['settings', 'storage-json', 'storage-domain']) test(`terminal history and layouts recover after original ${provider} replacement`, { skip: process.platform !== 'linux', timeout: 30000 }, async t => {
  const f = await fixture(t), { ctx, a, layouts } = f
  const session = ctx.agent.native().id
  const errors: Array<{ id: string; error: string }> = []
  const statuses = new Map<string, string | undefined>()
  const history = await terminalHistory(ctx, layouts, a, (id, error) => {
    statuses.set(id, error)
    if (error) errors.push({ id, error })
  })
  await history.bind('retained', 'shared', false, a)
  await ctx.terminal.openSession({ id: 'retained', workspaceRoot: a })
  for (let cycle = 0; cycle < 2; cycle++) {
    const entry = ctx.loader.resolve(`include:${provider}`)
    await entry.update({ disabled: true }); await ctx.loader.await()
    assert.match(statuses.get('retained')!, /Terminal history is unavailable/)
    await assert.rejects(history.checkpoint(), /Terminal history storage is unavailable/)
    await history.checkpointIfAvailable()
    await ctx.terminal.writeSession('retained', `printf '\\162etained-history-${cycle}\\n'\n`)
    await entry.update({ disabled: false }); await ctx.loader.await()
    await ctx.agent.select(session)
    assert.equal(layouts.read(a).layout, layout('shared'))
    await layouts.save(layout('shared'), layouts.read(a).revision, a)
    const deadline = Date.now() + 5000
    while (!(await ctx.terminal.readSession('retained')).text.includes(`retained-history-${cycle}`)) {
      assert.ok(Date.now() < deadline); await delay(20)
    }
    await history.checkpoint()
    assert.equal(statuses.get('retained'), undefined)
    const saved = JSON.parse(await readFile(f.recordPath('output', terminalHistoryKey(a, 'shared')), 'utf8'))
    assert.match(saved.record.data, new RegExp(`retained-history-${cycle}`))
    assert.equal((await history.bind(`restored-${cycle}`, 'shared', true, a))?.directory, a)
  }
  assert.equal(errors.filter(row => row.id === 'retained').length, 2)
  assert.ok(errors.every(row => row.error === 'Terminal history is unavailable. New output cannot be saved until storage returns.'))
})

test('same tab IDs retain separate output and directories; saving or pruning one project preserves the other', { skip: process.platform !== 'linux', timeout: 30000 }, async t => {
  const f = await fixture(t), { ctx, a, b, layouts } = f
  const errors: string[] = []
  const history = await terminalHistory(ctx, layouts, a, (_id, error) => { if (error) errors.push(error) })
  for (const [id, workspace] of [['a', a], ['b', b]]) {
    await history.bind(id!, 'shared', false, workspace!)
    await ctx.terminal.openSession({ id, workspaceRoot: workspace })
    await ctx.terminal.writeSession(id!, `printf 'project-%s\\n' ${id}\n`)
    const end = Date.now() + 8000
    while (!(await ctx.terminal.readSession(id!)).text.includes(`project-${id}`)) {
      assert.ok(Date.now() < end); await delay(20)
    }
  }
  await history.checkpoint()
  for (const [id, workspace] of [['a', a], ['b', b]]) {
    const restored = await history.bind(`restored-${id}`, 'shared', true, workspace!)
    assert.ok(restored?.output?.data.includes(`project-${id}`))
    assert.equal(restored?.directory, workspace)
    const doc = JSON.parse(await readFile(f.recordPath('output', terminalHistoryKey(workspace!, 'shared')), 'utf8'))
    assert.equal(doc.record.workspace, workspace)
    assert.equal(doc.record.tab, 'shared')
  }
  await layouts.save(layout(), layouts.read(a).revision, a)
  // Every layout rejected by the shared UI parser preserves history while recovery is offered.
  for (const broken of [
    { version: 1, model: { version: 1 }, hiddenViews: [] },
    { version: 1, model: { version: 1, root: { type: 'unknown', children: [] } }, hiddenViews: [] },
    { version: 1, model: { version: 1, root: { type: 'tabset', id: 'main', tabs: 'invalid' } }, hiddenViews: [] },
    JSON.parse(layout('shared').replace('"terminal"', '"unknown-view"')),
  ]) {
    await layouts.save(JSON.stringify(broken), layouts.read(b).revision, b)
    await history.checkpoint()
    assert.ok((await readFile(f.recordPath('output', terminalHistoryKey(b, 'shared')), 'utf8')).includes('project-b'))
    assert.equal(JSON.parse(await readFile(f.recordPath('directory', terminalHistoryKey(b, 'shared')), 'utf8')).record.path, b)
  }
  await assert.rejects(readFile(f.recordPath('output', terminalHistoryKey(a, 'shared'))), { code: 'ENOENT' })
  assert.ok((await readFile(f.recordPath('output', terminalHistoryKey(b, 'shared')), 'utf8')).includes('project-b'))
  await layouts.save(layout('shared'), layouts.read(b).revision, b)
  const restored = await history.bind('b-again', 'shared', true, b)
  assert.ok(restored?.output?.data.includes('project-b'))
  assert.equal(restored?.directory, b)
  assert.equal((await history.bind('no-output', 'shared', false, b))?.output, undefined)
  assert.deepEqual(errors, [])
})

for (const interruption of ['copy', 'delete'] as const) test(`legacy terminal history retries an interrupted ${interruption} through original storage without losing either project`, async t => {
  const f = await fixture(t), { ctx, a, b, layouts } = f
  const values = {
    output: { data: 'legacy-output', cols: 80, rows: 24, capturedAt: new Date().toISOString(), truncated: false },
    directory: { path: a, capturedAt: new Date().toISOString() },
  }
  for (const kind of ['output', 'directory'] as const) {
    const domain = await ctx.storage.domain.open(defineDomain({ name: `rove_terminal_${kind}`, version: 1, layout: 'per-record', tables: { terminals: domainTable(z.unknown()) } }))
    await domain.table('terminals').put('shared', values[kind])
    await domain.close()
  }
  // Inject the interruption at the real backend write boundary, after schema validation.
  const kv = ctx.storage.backend.get('json').kv!, open = kv.open.bind(kv)
  const patched = t.mock.method(kv, 'open', async (...args: Parameters<typeof open>) => {
    const unit = await open(...args)
    if (args[0].name === 'rove_terminal_output') {
      if (interruption === 'copy') unit.putRecord = async () => { throw new Error('Interrupted history copy') }
      else unit.deleteRecord = async () => { throw new Error('Interrupted history delete') }
    }
    return unit
  })
  await assert.rejects(terminalHistory(ctx, layouts, a, () => {}), /Interrupted history/)
  patched.mock.restore()
  assert.equal(JSON.parse(await readFile(f.recordPath('output', 'shared'), 'utf8')).record.data, 'legacy-output')
  if (interruption === 'delete') {
    // A later durable scoped record wins over the leftover legacy copy on retry.
    const domain = await ctx.storage.domain.open(outputHistorySpec)
    await domain.table('terminals').put(terminalHistoryKey(a, 'shared'), { ...values.output, data: 'already-scoped', workspace: a, tab: 'shared' })
    await domain.close()
  }
  const history = await terminalHistory(ctx, layouts, a, () => {})
  const restored = await history.bind('a', 'shared', true, a)
  assert.equal(restored?.output?.data, interruption === 'delete' ? 'already-scoped' : 'legacy-output')
  assert.equal(restored?.directory, a)
  assert.equal((await history.bind('b', 'shared', true, b))?.output, undefined)
  for (const kind of ['output', 'directory']) {
    await assert.rejects(readFile(f.recordPath(kind, 'shared')), { code: 'ENOENT' })
    assert.deepEqual(await readdir(join(a, '.rove/storage', `rove_terminal_${kind}`, 'terminals')), [terminalHistoryKey(a, 'shared') + '.json'])
  }
})
