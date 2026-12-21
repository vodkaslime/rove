import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { SessionId, SessionLogOffset, SessionSeq, SESSION_FORMAT_VERSION, type SessionHeader } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import { openApplicationData, reviewConversationDeletion } from '@rove/runtime/application-data'
import { workspaceDomainSpec, type WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { deleteConversationHistory, recoverConversationDeletions } from '../electron/conversation-deletion.js'
import { readConversationDeletions } from '../electron/conversation-deletion-record.js'
import { prepareDesktopApplicationData } from '../electron/application-data-startup.js'
import { dataInventory, legacyFamilies } from '../electron/application-data-files.js'
import { migrateApplicationData } from '../electron/application-data-migration.js'
import { createDesktopRuntime } from '../../../packages/runtime/test/desktop-runtime.js'

const event = (seq: number, text: string) => ({ seq: SessionSeq(seq), time: 1000 + seq, type: 'user/message' as const,
  surfaceOp: 'append' as const, data: createUserMessage({ content: [{ type: 'text' as const, text }], source: { kind: 'user' } }) })
const ignoreLocks = (path: string) => path.endsWith('/session.lock')

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-delete-history-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const home = join(root, 'application'), workspace = join(root, 'project'), transactions = join(root, 'transactions')
  await mkdir(workspace)
  const seed = async (id: string, fields: Partial<SessionHeader> = {}, target = home) => {
    const ctx = await openApplicationData(target)
    try {
      const handle = await ctx.sessionPersistence.create({ version: SESSION_FORMAT_VERSION, id: SessionId(id), createdAt: 1000,
        cwd: workspace, isSeeded: false, ...fields }, fields.isSeeded ? { inheritedEventCount: SessionLogOffset(1) } : undefined)
      try { await handle.append([event(0, `Canonical ${id} message`), ...(fields.isSeeded
        ? [{ seq: SessionSeq(1), time: 1001, type: 'session/end-seed' as const, data: { inherited: true as const } }] : [])]) } finally { await handle.close() }
    } finally { await ctx.fiber.dispose() }
  }
  const review = async () => {
    const ctx = await openApplicationData(home)
    try { return await reviewConversationDeletion(ctx.sessionPersistence, 'parent') } finally { await ctx.fiber.dispose() }
  }
  await seed('parent'); await seed('other')
  return { root, home, workspace, transactions, seed, review }
}

test('deletion removes canonical parent/child history and memberships while retaining branch bytes and shared data', async t => {
  const f = await fixture(t)
  await f.seed('child', { origin: 'subagent', parentSession: SessionId('parent') })
  await f.seed('branch', { parentSession: SessionId('parent'), isSeeded: true })
  const ctx = await openApplicationData(f.home)
  try {
    const domain = await ctx.storage.domain.open(workspaceDomainSpec)
    try {
      const id = 'workspace' as WorkspaceId
      await domain.table('workspaces').put(id, { path: f.workspace, title: 'Retained workspace', sessionIds: ['parent', 'child', 'branch', 'other'].map(SessionId), createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })
      await domain.global.set({ initialized: true, workspaceIds: [id], archivedSessionIds: [SessionId('parent')] })
    } finally { await domain.close() }
  } finally { await ctx.fiber.dispose() }
  await mkdir(join(f.home, 'attachments'), { recursive: true })
  await writeFile(join(f.home, 'attachments/shared'), 'Shared attachment bytes')
  await writeFile(join(f.home, 'search.sqlite'), 'Old derived search data')
  const before = await dataInventory(join(f.home, 'history'), ignoreLocks)
  const reviewed = await f.review()
  await deleteConversationHistory({ dataHome: f.home, transactions: f.transactions, review: reviewed })
  const after = await dataInventory(join(f.home, 'history'), ignoreLocks)
  assert.deepEqual(Object.entries(after), Object.entries(before).filter(([path]) => !/\/(parent|child)\//.test(path)))
  assert.equal(await readFile(join(f.home, 'attachments/shared'), 'utf8'), 'Shared attachment bytes')
  await assert.rejects(readFile(join(f.home, 'search.sqlite')), { code: 'ENOENT' })
  const reopened = await openApplicationData(f.home)
  try {
    assert.deepEqual((await reopened.sessionPersistence.list()).map(row => row.header.id).sort(), ['branch', 'other'])
    await assert.rejects(reopened.sessionPersistence.open(SessionId('parent'), 'read'), /not found|does not exist/i)
    const domain = await reopened.storage.domain.open(workspaceDomainSpec)
    try {
      assert.deepEqual(domain.global.get().archivedSessionIds, [])
      assert.deepEqual(domain.table('workspaces').get('workspace' as WorkspaceId)?.sessionIds, ['branch', 'other'])
    } finally { await domain.close() }
  } finally { await reopened.fiber.dispose() }
  assert.deepEqual((await readConversationDeletions(f.home))?.sessionIds, ['child', 'parent'])
  assert.equal((await readdir(f.transactions, { recursive: true })).some(path => path.includes('previous') || path.endsWith('deletion.json')), false)
  await recoverConversationDeletions(f.home, f.transactions)
})

test('a stale review and an active original writer both refuse deletion with histories retained', async t => {
  const f = await fixture(t)
  const review = await f.review()
  const ctx = await openApplicationData(f.home)
  const writer = await ctx.sessionPersistence.open(SessionId('parent'), 'write')
  try {
    await assert.rejects(deleteConversationHistory({ dataHome: f.home, transactions: f.transactions, review }), /writer|owned|ownership/i)
    await writer.append([event(1, 'Unreviewed work')]); await writer.flush()
  } finally { await writer.close(); await ctx.fiber.dispose() }
  const before = await dataInventory(f.home, ignoreLocks)
  await assert.rejects(deleteConversationHistory({ dataHome: f.home, transactions: f.transactions, review }), /changed after review/)
  assert.deepEqual(await dataInventory(f.home, ignoreLocks), before)
})

test('committed deletion retries exact project display cleanup before startup and removes derived backup copies', async t => {
  const f = await fixture(t)
  const displays = join(f.workspace, '.rove/sessions')
  await mkdir(displays, { recursive: true })
  await writeFile(join(displays, 'other.jsonl'), 'Retained display')
  const external = join(f.root, 'external.jsonl')
  await writeFile(external, 'External content must survive')
  await symlink(external, join(displays, 'parent.jsonl'))
  await mkdir(join(f.home, 'storage/session_projcache'), { recursive: true })
  await writeFile(join(f.home, 'storage/session_projcache/old.bak.json'), 'Removed derived transcript')
  await writeFile(join(f.home, 'storage/session_projcache.json.bak.1'), 'Older derived transcript')
  await writeFile(join(f.home, 'search.sqlite-journal'), 'Old search journal')
  await assert.rejects(deleteConversationHistory({ dataHome: f.home, transactions: f.transactions, review: await f.review() }), /history was deleted/)
  assert.deepEqual((await readConversationDeletions(f.home))?.sessionIds, ['parent'])
  assert.equal((await readConversationDeletions(f.home))?.pendingDisplayCaches?.[0]?.id, 'parent')
  await assert.rejects(prepareDesktopApplicationData({ userData: f.root, workspace: f.workspace, recent: [], dataHome: f.home }), /linked or special/)
  await rm(join(displays, 'parent.jsonl'))
  await writeFile(join(displays, 'parent.jsonl'), 'Retry this exact display')
  await prepareDesktopApplicationData({ userData: f.root, workspace: f.workspace, recent: [], dataHome: f.home })
  assert.equal((await readConversationDeletions(f.home))?.pendingDisplayCaches, undefined)
  assert.equal(await readFile(external, 'utf8'), 'External content must survive')
  assert.equal(await readFile(join(displays, 'other.jsonl'), 'utf8'), 'Retained display')
  for (const path of [join(displays, 'parent.jsonl'), join(f.home, 'storage/session_projcache/old.bak.json'), join(f.home, 'storage/session_projcache.json.bak.1'), join(f.home, 'search.sqlite-journal')]) {
    await assert.rejects(readFile(path), { code: 'ENOENT' })
  }
})

test('failed candidate activation restores the complete original home and can be retried', async t => {
  const f = await fixture(t)
  const review = await f.review(), before = await dataInventory(f.home, ignoreLocks)
  let activations = 0
  await assert.rejects(deleteConversationHistory({ dataHome: f.home, transactions: f.transactions, review, hooks: {
    async beforeActivate() {},
    async afterActivate() { if (++activations === 1) throw new Error('Candidate launch refused') },
  } }), /Candidate launch refused/)
  assert.equal(activations, 2)
  assert.deepEqual(await dataInventory(f.home, ignoreLocks), before)
  await recoverConversationDeletions(f.home, f.transactions)
  await deleteConversationHistory({ dataHome: f.home, transactions: f.transactions, review })
  await assert.rejects(f.review(), /not found/)
})

test('changing shared data during preparation refuses activation without losing the external change', async t => {
  const f = await fixture(t)
  const review = await f.review()
  await assert.rejects(deleteConversationHistory({ dataHome: f.home, transactions: f.transactions, review, hooks: {
    async beforeActivate() { await writeFile(join(f.home, 'external-change'), 'Retain this change') },
    async afterActivate() {},
  } }), /changed during conversation deletion/)
  await recoverConversationDeletions(f.home, f.transactions)
  assert.equal(await readFile(join(f.home, 'external-change'), 'utf8'), 'Retain this change')
  assert.equal((await f.review()).revision, review.revision)
})

test('reviewed legacy reimport cannot resurrect deleted history or dependent children', async t => {
  const f = await fixture(t)
  const legacy = join(f.workspace, '.rove')
  await f.seed('parent', {}, legacy)
  await deleteConversationHistory({ dataHome: f.home, transactions: f.transactions, review: await f.review() })
  await f.seed('late-child', { origin: 'subagent', parentSession: SessionId('parent') }, legacy)
  await f.seed('independent-branch', { isSeeded: true, parentSession: SessionId('parent') }, legacy)
  const original = await dataInventory(legacy, legacyFamilies)
  const imported = await migrateApplicationData({ dataHome: f.home, workspace: f.workspace, transactions: join(f.root, 'imports'), sources: [{ workspace: f.workspace, home: legacy }] })
  assert.equal(imported.receipt?.sources[0]?.sessions.excluded, 2)
  assert.deepEqual(await dataInventory(legacy, legacyFamilies), original)
  const reopened = await openApplicationData(f.home)
  try { assert.deepEqual((await reopened.sessionPersistence.list()).map(row => row.header.id).sort(), ['independent-branch', 'other']) }
  finally { await reopened.fiber.dispose() }
})

test('deletion exclusions follow dependent chains across imported homes and persist newly discovered child IDs', async t => {
  const f = await fixture(t)
  await deleteConversationHistory({ dataHome: f.home, transactions: f.transactions, review: await f.review() })
  const a = join(f.root, 'legacy-a'), b = join(f.root, 'legacy-b')
  await f.seed('grandchild', { origin: 'subagent', parentSession: SessionId('late-child') }, a)
  await f.seed('late-child', { origin: 'subagent', parentSession: SessionId('parent') }, b)
  await migrateApplicationData({ dataHome: f.home, workspace: f.workspace, transactions: join(f.root, 'imports'), sources: [
    { workspace: f.workspace, home: a }, { workspace: f.workspace, home: b },
  ] })
  assert.deepEqual((await readConversationDeletions(f.home))?.sessionIds, ['grandchild', 'late-child', 'parent'])
  const reopened = await openApplicationData(f.home)
  try { assert.deepEqual((await reopened.sessionPersistence.list()).map(row => row.header.id), ['other']) }
  finally { await reopened.fiber.dispose() }
})

test('the original desktop composition resumes a retained branch and searches without the deleted conversation', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  await f.seed('branch', { parentSession: SessionId('parent'), isSeeded: true })
  let runtime = await createDesktopRuntime({ rootDir: f.workspace, dataHome: f.home, profile: null, resumeSessionId: 'parent' })
  try {
    const result = await runtime.ctx.sessionController.search({ query: 'Canonical parent message' }, new AbortController().signal)
    assert.deepEqual(result.items.map(row => row.sessionId), ['parent'])
  } finally { await runtime.dispose() }
  await deleteConversationHistory({ dataHome: f.home, transactions: f.transactions, review: await f.review() })
  runtime = await createDesktopRuntime({ rootDir: f.workspace, dataHome: f.home, profile: null, resumeSessionId: 'branch' })
  try {
    assert.equal(runtime.ctx.agent.native().id, 'branch')
    assert.equal(runtime.ctx.agent.native().session.header.parentSession, 'parent')
    assert.equal((await runtime.ctx.sessionController.search({ query: 'Canonical parent message' }, new AbortController().signal)).items.length, 0)
    assert.deepEqual((await runtime.ctx.sessionController.search({ query: 'Canonical branch message' }, new AbortController().signal)).items.map(row => row.sessionId), ['branch'])
    assert.equal((await runtime.ctx.session.list()).some(row => row.id === 'parent'), false)
    await assert.rejects(runtime.ctx.agent.select('parent'), /not found/)
    assert.equal(runtime.ctx.agent.native().id, 'branch')
  } finally { await runtime.dispose() }
})

test('process death during each original transaction phase recovers an intact home and purges committed deletion copies', { timeout: 30000 }, async t => {
  for (const phase of ['prepared', 'active-moved', 'staging-activated']) await t.test(phase, async t => {
    const f = await fixture(t), review = await f.review()
    const before = await dataInventory(f.home, ignoreLocks)
    const options = join(f.root, 'operation.json')
    await writeFile(options, JSON.stringify({ dataHome: f.home, transactions: f.transactions, review, phase }))
    const child = spawn(process.execPath, ['--import', 'tsx/esm', fileURLToPath(new URL('./fixtures/conversation-deletion-child.ts', import.meta.url)), options], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.on('data', chunk => { output += chunk }); child.stderr.on('data', chunk => { output += chunk })
    const stopped = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
      child.once('error', reject); child.once('close', (code, signal) => resolve({ code, signal }))
    })
    assert.equal(stopped.signal, 'SIGKILL', output)
    await recoverConversationDeletions(f.home, f.transactions)
    await recoverConversationDeletions(f.home, f.transactions)
    const reopened = await openApplicationData(f.home)
    try {
      assert.deepEqual((await reopened.sessionPersistence.list()).map(row => row.header.id).sort(), phase === 'staging-activated' ? ['other'] : ['other', 'parent'])
    } finally { await reopened.fiber.dispose() }
    if (phase !== 'staging-activated') assert.deepEqual(await dataInventory(f.home, ignoreLocks), before)
    assert.equal((await readdir(f.transactions, { recursive: true })).some(path => path.includes('previous') || path.endsWith('deletion.json') || path.endsWith('pending.json')), false)
  })
})
