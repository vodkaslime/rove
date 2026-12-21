import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { createRoveRuntime } from '../dist/index.js'
import { createDesktopRuntime } from './desktop-runtime.js'

test('shared application providers reopen both workspaces from a different launch directory with one global module catalog', { timeout: 30000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-application-data-'))
  const a = join(root, 'project-a'), b = join(root, 'project-b'), dataHome = join(root, 'application data')
  await mkdir(a); await mkdir(b)
  let runtime = await createDesktopRuntime({ rootDir: a, dataHome, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const { ctx } = runtime
  const first = ctx.agent.native()
  first.session.append('user/message', createUserMessage({ content: [{ type: 'text', text: 'Shared cobalt orchard' }], source: { kind: 'user' } }), { surfaceOp: 'append' })
  await ctx.agent.rename(first.id, 'Project A conversation')
  await ctx.agents.withInitiator(first, () => ctx.modules.createGenerated({ name: 'status', template: 'note', description: 'Project A module' }))
  const workspace = await ctx.workspaceRegistry.create(b, 'Project B workspace')
  const secondId = (await ctx.sessionController.create({ workspaceId: workspace.id })).sessionId
  await ctx.agent.select(secondId)
  const second = ctx.agent.native()
  second.session.append('user/message', createUserMessage({ content: [{ type: 'text', text: 'Shared amber harbor' }], source: { kind: 'user' } }), { surfaceOp: 'append' })
  await ctx.agent.rename(second.id, 'Project B conversation')
  // Module source is global to the application data home. A second workspace
  // sees the same saved module instead of creating a workspace-local copy.
  assert.equal((await ctx.modules.inspect('status')).manifest.description, 'Project A module')
  const bytes = Buffer.from('A durable attachment shared across launch directories\n')
  const attachment = await ctx.attachments.saveFile({ data: bytes, name: 'shared.txt' })
  const spill = await ctx.spillStore.saveText({ owner: { sessionId: first.id }, source: { kind: 'session-reference', sessionId: first.id, label: 'Retained reference' }, suggestedName: 'reference.txt', content: 'Shared spill marker' })
  assert.ok(spill.locator.startsWith(join(dataHome, 'spill')))
  assert.equal(await readFile(spill.locator, 'utf8'), 'Shared spill marker')
  const theme = ctx.settings.describe().find(row => row.ns === 'ui-theme')!
  await ctx.settings.mutate('ui-theme', [{ op: 'set', path: ['preference'], value: 'dark' }], theme.revision)
  assert.deepEqual((await ctx.sessionController.search({ query: 'cobalt orchard' }, new AbortController().signal)).items.map(row => row.sessionId), [first.id])
  await access(join(dataHome, 'search.sqlite'))
  await runtime.dispose()

  runtime = await createDesktopRuntime({ rootDir: b, dataHome, resumeSessionId: second.id, profile: null })
  const reopened = runtime.ctx
  assert.equal(reopened.workspace.rootDir, b)
  assert.equal(reopened.agent.native().session.header.cwd, b)
  assert.equal(reopened.workspaceRegistry.list().find(row => row.id === workspace.id)?.title, 'Project B workspace')
  const sessions = await reopened.session.list()
  assert.equal(sessions.find(row => row.id === first.id)?.title, 'Project A conversation')
  assert.equal(sessions.find(row => row.id === second.id)?.title, 'Project B conversation')
  assert.equal(reopened.agents.get(first.id), undefined, 'Listing shared history keeps other Agents cold')
  assert.equal((reopened.settings.get('ui-theme') as { preference: string }).preference, 'dark')
  const restoredBytes: Uint8Array[] = []
  for await (const chunk of reopened.attachments.readFileStream(attachment)) restoredBytes.push(chunk)
  assert.deepEqual(Buffer.concat(restoredBytes), bytes)
  assert.deepEqual((await reopened.sessionController.search({ query: 'amber harbor' }, new AbortController().signal)).items.map(row => row.sessionId), [second.id])
  assert.equal((await reopened.modules.inspect('status')).manifest.description, 'Project A module')
  await reopened.agent.select(first.id)
  assert.equal(reopened.agent.native().session.header.cwd, a)
  await reopened.agents.withInitiator(reopened.agent.native(), async () => {
    assert.equal(reopened.workspace.rootDir, a)
    assert.equal((await reopened.modules.inspect('status')).manifest.description, 'Project A module')
  })
  await access(join(dataHome, 'modules/status/index.js'))
  for (const project of [a, b]) {
    await assert.rejects(access(join(project, '.rove/modules/status/index.js')), { code: 'ENOENT' })
    await assert.rejects(access(join(project, '.rove/history')), { code: 'ENOENT' })
    await assert.rejects(access(join(project, '.rove/storage')), { code: 'ENOENT' })
    await assert.rejects(access(join(project, '.rove/attachments')), { code: 'ENOENT' })
  }
})

test('omitting dataHome retains legacy history and selecting a different home does not move or rewrite it', { timeout: 30000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-legacy-data-home-'))
  let runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const id = runtime.ctx.agent.native().id
  await runtime.ctx.agent.rename(id, 'Legacy project history')
  await runtime.dispose()
  const history = join(root, '.rove/history')
  const files = (await readdir(history, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name))
  const before = await Promise.all(files.map(path => readFile(path)))
  runtime = await createDesktopRuntime({ rootDir: root, dataHome: join(root, 'new-home'), profile: null })
  assert.equal((await runtime.ctx.session.list()).some(row => row.id === id), false)
  await runtime.dispose()
  assert.deepEqual(await Promise.all(files.map(path => readFile(path))), before)
  runtime = await createDesktopRuntime({ rootDir: root, resumeSessionId: id, profile: null })
  assert.equal(runtime.ctx.agent.native().id, id)
  assert.equal((await runtime.ctx.session.list()).find(row => row.id === id)?.title, 'Legacy project history')
})

test('application data home rejects relative or invalid deployment paths before boot', async () => {
  for (const dataHome of ['', 'relative/home', '/invalid\0directory']) {
    await assert.rejects(createRoveRuntime({ dataHome, profile: null }), /absolute directory/)
  }
})
