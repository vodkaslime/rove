import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { createDesktopRuntime } from '../../../packages/runtime/test/desktop-runtime.js'
import { openApplicationData } from '@rove/runtime/application-data'
import { workspaceDomainSpec, type WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { legacyApplicationDataStatus, migrateApplicationData, type ApplicationDataMigrationOptions } from '../electron/application-data-migration.js'
import { dataInventory, legacyFamilies } from '../electron/application-data-files.js'
import { directoryHistorySpec, outputHistorySpec, terminalHistoryKey } from '../electron/terminal-history-domain.js'
import { workspaceLayouts } from '../electron/workspace-layouts.js'
import * as TerminalPreferences from '../electron/terminal-preferences.js'
import { terminalHistory } from '../electron/terminal-history.js'

const layout = JSON.stringify({ version: 1, hiddenViews: [], model: { version: 1, root: {
  type: 'tabset', id: 'main', tabs: [{ id: 'shared', title: 'Shell', data: { kind: 'terminal' } }],
} } })

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-data-migration-'))
  const a = join(root, 'a'), b = join(root, 'b'), c = join(root, 'c')
  for (const directory of [a, b, c]) await mkdir(directory)
  t.after(() => rm(root, { recursive: true, force: true }))
  const settingsPath = join(root, 'settings.json')
  const sources: ApplicationDataMigrationOptions['sources'][number][] = []
  const seed = async (project: string, other?: string) => {
    const runtime = await createDesktopRuntime({ rootDir: project, profile: null, composition: { settingsPath } })
    try {
      const { ctx } = runtime, agent = ctx.agent.native()
      agent.session.append('user/message', createUserMessage({ content: [{ type: 'text', text: `Remember ${project}` }], source: { kind: 'user' } }), { surfaceOp: 'append' })
      await ctx.agent.rename(agent.id, `Conversation ${project}`)
      await ctx.agents.withInitiator(agent, () => ctx.modules.createGenerated({ name: 'saved-module', description: `Module ${project}` }))
      const own = await ctx.workspaceRegistry.create(project)
      await own.attachSession(agent.id)
      await own.setTitle(`Workspace ${project}`)
      let related: WorkspaceId | undefined
      if (other) related = (await ctx.workspaceRegistry.create(other, 'Retained workspace name')).id
      await ctx.workspaceRegistry.archiveSession(agent.id)
      for (const spec of [outputHistorySpec, directoryHistorySpec]) {
        const domain = await ctx.storage.domain.open({ ...spec, version: 1, compatibleVersions: [] })
        const capturedAt = '2026-11-01T00:00:00.000Z'
        if (spec.name === outputHistorySpec.name) await domain.table('terminals').put('shared', { data: `Output ${project}\r\n`, cols: 80, rows: 24, capturedAt, truncated: false })
        else await domain.table('terminals').put('shared', { path: project, capturedAt })
        await domain.close()
      }
      const layouts = await workspaceLayouts(ctx, project)
      await layouts.save(layout, layouts.read().revision)
      const attachment = await ctx.attachments.saveFile({ data: Buffer.from('Shared immutable attachment'), name: 'shared.txt' })
      const source = { home: join(project, '.rove'), workspace: project }
      sources.push(source)
      return { source, id: agent.id, workspaceId: own.id, related, attachment }
    } finally { await runtime.dispose() }
  }
  const dataHome = join(root, 'application'), transactions = join(root, 'transactions')
  const options = (): ApplicationDataMigrationOptions => ({ dataHome, workspace: a, transactions, sources: [...sources] })
  return { root, a, b, c, dataHome, transactions, settingsPath, sources, seed, options }
}

test('transaction merges original workspaces, archives, same-tab terminal histories and immutable attachments while retaining all source homes', { timeout: 40000 }, async t => {
  const f = await fixture(t)
  const first = await f.seed(f.a, f.b), second = await f.seed(f.b)
  assert.equal(await legacyApplicationDataStatus(f.dataHome, f.a), 'import')
  assert.equal(await legacyApplicationDataStatus(f.dataHome, f.c), 'ready')
  const before = await Promise.all(f.sources.map(source => dataInventory(source.home, legacyFamilies)))
  const settings = await readFile(f.settingsPath)
  const migrated = await migrateApplicationData(f.options())
  assert.equal(migrated.changed, true)
  assert.equal(migrated.receipt?.sources.length, 2)
  assert.equal(await legacyApplicationDataStatus(f.dataHome, f.a), 'ready')
  assert.equal(await legacyApplicationDataStatus(f.dataHome, f.b), 'ready')
  assert.equal(migrated.receipt?.sources[1]?.workspaceIds[second.workspaceId], first.related)
  assert.deepEqual(await Promise.all(f.sources.map(source => dataInventory(source.home, legacyFamilies))), before)
  assert.deepEqual(await readFile(f.settingsPath), settings)
  assert.equal((await migrateApplicationData(f.options())).changed, false)
  const runtime = await createDesktopRuntime({ rootDir: f.b, dataHome: f.dataHome, profile: null, resumeSessionId: second.id, composition: { settingsPath: f.settingsPath } })
  try {
    const { ctx } = runtime
    assert.equal(ctx.agent.native().session.header.cwd, f.b)
    assert.equal(ctx.workspaceRegistry.list().find(row => row.path === f.b)?.id, first.related)
    assert.equal(ctx.workspaceRegistry.list().find(row => row.path === f.b)?.title, 'Retained workspace name')
    assert.ok(ctx.workspaceRegistry.archivedSessionIds.includes(first.id))
    assert.ok(ctx.workspaceRegistry.archivedSessionIds.includes(second.id))
    const rows = await ctx.session.list()
    assert.ok(rows.some(row => row.id === first.id)); assert.ok(rows.some(row => row.id === second.id))
    assert.equal(rows.find(row => row.id === first.id)?.title, `Conversation ${f.a}`, 'Cold titles are rebuilt without activating their Agents')
    assert.equal(rows.find(row => row.id === second.id)?.title, `Conversation ${f.b}`)
    const chunks: Uint8Array[] = []
    for await (const chunk of ctx.attachments.readFileStream(first.attachment)) chunks.push(chunk)
    assert.equal(Buffer.concat(chunks).toString(), 'Shared immutable attachment')
    await ctx.plugin(TerminalPreferences)
    await ctx.settings.update('rove-terminal', { restoreOutput: true, restoreDirectory: true })
    const history = await terminalHistory(ctx, await workspaceLayouts(ctx, f.b), f.b, () => {})
    for (const project of [f.a, f.b]) {
      const saved = await history.bind(`test-${project}`, 'shared', true, project)
      assert.equal(saved?.output?.data, `Output ${project}\r\n`)
      assert.equal(saved?.directory, project)
      await access(join(project, '.rove/modules/saved-module/index.js'))
    }
    await ctx.agent.select(first.id)
    assert.equal(ctx.agent.native().session.header.cwd, f.a)
  } finally { await runtime.dispose() }
})

test('import retains independent desktop terminal histories and compares timestamps within each owner', { timeout: 40000 }, async t => {
  const f = await fixture(t)
  const seeded = await f.seed(f.a)
  async function save(home: string, clientId: string, data: string, path: string, capturedAt: string) {
    const ctx = await openApplicationData(home)
    try {
      const owner = { workspace: f.a, tab: 'shared', clientId, capturedAt }
      const key = terminalHistoryKey(f.a, 'shared', clientId)
      const output = await ctx.storage.domain.open(outputHistorySpec)
      try { await output.table('terminals').put(key, { ...owner, data, cols: 80, rows: 24, truncated: false }) }
      finally { await output.close() }
      const directories = await ctx.storage.domain.open(directoryHistorySpec)
      try { await directories.table('terminals').put(key, { ...owner, path }) }
      finally { await directories.close() }
    } finally { await ctx.fiber.dispose() }
  }
  await save(seeded.source.home, 'desktop-a', 'Older first desktop output', f.a, '2026-11-02T00:00:00.000Z')
  await save(seeded.source.home, 'desktop-b', 'Imported second desktop output', f.b, '2026-11-03T00:00:00.000Z')
  await save(f.dataHome, 'desktop-a', 'Retained first desktop output', f.c, '2026-11-04T00:00:00.000Z')
  await save(f.dataHome, 'desktop-b', 'Older second desktop output', f.a, '2026-11-01T00:00:00.000Z')
  const before = await dataInventory(seeded.source.home, legacyFamilies)
  const result = await migrateApplicationData(f.options())
  assert.equal(result.changed, true)
  assert.ok('backup' in result && result.backup)
  assert.deepEqual(await dataInventory(seeded.source.home, legacyFamilies), before)
  const ctx = await openApplicationData(f.dataHome)
  try {
    const output = await ctx.storage.domain.open(outputHistorySpec)
    const directories = await ctx.storage.domain.open(directoryHistorySpec)
    try {
      const expected = [
        { clientId: undefined, data: `Output ${f.a}\r\n`, path: f.a },
        { clientId: 'desktop-a', data: 'Retained first desktop output', path: f.c },
        { clientId: 'desktop-b', data: 'Imported second desktop output', path: f.b },
      ]
      for (const { clientId, data, path } of expected) {
        const key = terminalHistoryKey(f.a, 'shared', clientId)
        assert.equal(output.table('terminals').get(key)?.data, data, `Output belongs to ${clientId ?? 'legacy shared desktop'}`)
        assert.equal(output.table('terminals').get(key)?.clientId, clientId)
        assert.equal(directories.table('terminals').get(key)?.path, path, `Directory belongs to ${clientId ?? 'legacy shared desktop'}`)
        assert.equal(directories.table('terminals').get(key)?.clientId, clientId)
      }
      assert.equal([...output.table('terminals').keys()].length, 3)
      assert.equal([...directories.table('terminals').keys()].length, 3)
    } finally { await output.close(); await directories.close() }
  } finally { await ctx.fiber.dispose() }
  assert.equal((await migrateApplicationData(f.options())).changed, false)
})

test('adding a legacy project preserves active data and rollback restores it after rejected activation', { timeout: 40000 }, async t => {
  const f = await fixture(t)
  const first = await f.seed(f.a)
  await migrateApplicationData(f.options())
  const before = await dataInventory(f.dataHome, path => path.endsWith('/session.lock'))
  const second = await f.seed(f.b)
  let activations = 0
  await assert.rejects(migrateApplicationData({ ...f.options(), hooks: {
    async beforeActivate() {},
    async afterActivate() { if (++activations === 1) throw new Error('Candidate health check failed') },
  } }), /Candidate health check failed/)
  assert.equal(activations, 2, 'The original transaction invokes recovery activation after rollback')
  assert.deepEqual(await dataInventory(f.dataHome, path => path.endsWith('/session.lock')), before)
  const result = await migrateApplicationData(f.options())
  assert.equal(result.changed, true)
  assert.ok('backup' in result && result.backup)
  await access(join(result.backup!, 'rove-data-migration.json'))
  const restored = await openApplicationData(f.dataHome)
  try {
    assert.ok(await restored.sessionPersistence.stat(first.id))
    assert.ok(await restored.sessionPersistence.stat(second.id))
  } finally { await restored.fiber.dispose() }
})

test('workspace identity collisions, differing plugin state and changed preparation sources do not publish a candidate', { timeout: 40000 }, async t => {
  const f = await fixture(t)
  const first = await f.seed(f.a)
  await migrateApplicationData(f.options())
  const second = await f.seed(f.b)
  const other = await openApplicationData(second.source.home)
  try {
    const domain = await other.storage.domain.open(workspaceDomainSpec)
    const record = domain.table('workspaces').get(second.workspaceId)!
    await domain.table('workspaces').delete(second.workspaceId)
    await domain.table('workspaces').put(first.workspaceId, record)
    const state = domain.global.get()
    await domain.global.set({ ...state, workspaceIds: [first.workspaceId] })
    await domain.close()
  } finally { await other.fiber.dispose() }
  const before = await readFile(join(f.dataHome, 'rove-data-migration.json'))
  await assert.rejects(migrateApplicationData(f.options()), /names different directories/)
  assert.deepEqual(await readFile(join(f.dataHome, 'rove-data-migration.json')), before)
  // Restore this source's original identity, then exercise an unrelated plugin's data collision.
  await writeFile(join(second.source.home, 'storage/workspace.json'), JSON.stringify({ unit: { name: 'workspace', version: 2 },
    global: { initialized: true, workspaceIds: [second.workspaceId], archivedSessionIds: [] },
    tables: { workspaces: { [second.workspaceId]: { path: f.b, title: 'Project B', sessionIds: [second.id], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } } },
  }))
  await writeFile(join(f.dataHome, 'storage/third-party.json'), 'retained application state')
  await writeFile(join(second.source.home, 'storage/third-party.json'), 'different project state')
  await assert.rejects(migrateApplicationData(f.options()), /Application data conflicts/)
  assert.equal(await readFile(join(f.dataHome, 'storage/third-party.json'), 'utf8'), 'retained application state')
  await rm(join(second.source.home, 'storage/third-party.json'))
  await assert.rejects(migrateApplicationData({ ...f.options(), hooks: {
    async beforeActivate() { await writeFile(join(second.source.home, 'storage/late-change.json'), 'New state during import') },
    async afterActivate() {},
  } }), /changed during migration/)
  assert.deepEqual(await readFile(join(f.dataHome, 'rove-data-migration.json')), before)
  assert.equal((await migrateApplicationData(f.options())).changed, true, 'An unpublished failed candidate is recoverable on retry')
})

test('an active source writer refuses migration and sources changed after a completed import require reconciliation', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  const first = await f.seed(f.a)
  const live = await openApplicationData(first.source.home)
  const writer = await live.sessionPersistence.open(first.id, 'write')
  try { await assert.rejects(migrateApplicationData(f.options()), /owned|writer|ownership/i) }
  finally { await writer.close(); await live.fiber.dispose() }
  await assert.rejects(access(f.dataHome), { code: 'ENOENT' })
  await migrateApplicationData(f.options())
  await writeFile(join(first.source.home, 'storage/later.json'), 'Written by an older application')
  await assert.rejects(legacyApplicationDataStatus(f.dataHome, f.a), /changed after migration/)
  await assert.rejects(migrateApplicationData(f.options()), /changed after migration/)
  assert.equal(JSON.parse(await readFile(join(f.dataHome, 'rove-data-migration.json'), 'utf8')).sources.length, 1)
})

test('real process interruption before activation, after moving the old home and after publication recovers through original journals', { timeout: 60000, skip: process.platform === 'win32' }, async t => {
  for (const phase of ['prepared', 'active-moved', 'staging-activated']) await t.test(phase, async t => {
    const f = await fixture(t)
    const first = await f.seed(f.a)
    await migrateApplicationData(f.options())
    const second = await f.seed(f.b)
    const input = join(f.root, 'child.json')
    await writeFile(input, JSON.stringify({ ...f.options(), phase }))
    const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/application-data-child.ts', import.meta.url)), input], { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', chunk => { stderr += chunk })
    const exited = await new Promise<{ code: number | null; signal: string | null }>((resolve, reject) => {
      child.once('error', reject); child.once('exit', (code, signal) => resolve({ code, signal }))
    })
    assert.equal(exited.signal, 'SIGKILL', stderr)
    await migrateApplicationData(f.options())
    const recovered = await openApplicationData(f.dataHome)
    try {
      assert.ok(await recovered.sessionPersistence.stat(first.id))
      assert.ok(await recovered.sessionPersistence.stat(second.id))
    } finally { await recovered.fiber.dispose() }
    assert.equal((await readdir(f.transactions, { recursive: true })).some(path => path.endsWith('pending.json')), false)
    assert.equal((await migrateApplicationData(f.options())).changed, false)
  })
})
