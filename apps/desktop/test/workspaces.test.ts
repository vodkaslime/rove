import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import FileSettingsProvider from '@deepseek-ai/dsh-settings-file'
import { workspaceDirectory, workspaceHistory } from '../electron/workspaces.js'

test('workspace navigation uses canonical folders and preserves independent sessions across restart', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-workspaces-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const a = join(root, 'a'), b = join(root, 'b'), alias = join(root, 'alias')
  await mkdir(a); await mkdir(b); await symlink(a, alias, 'junction')
  await writeFile(join(a, 'keep.txt'), 'Project data')
  const first = await workspaceDirectory(a), second = await workspaceDirectory(b)
  assert.equal(await workspaceDirectory(alias), first)
  await assert.rejects(workspaceDirectory('relative'), /fully qualified/)
  await assert.rejects(workspaceDirectory(join(a, 'keep.txt')), /not a folder/)
  await assert.rejects(workspaceDirectory(join(root, 'missing')), /ENOENT/)
  const path = join(root, 'settings.json')
  const mount = async () => {
    const ctx = new Context()
    await ctx.plugin(FileSettingsProvider, { path, watch: false })
    return { ctx, history: workspaceHistory(ctx) }
  }
  let app = await mount()
  try {
    await app.history.opened(first, 'first-session')
    await app.history.opened(second, 'second-session')
    await app.history.opened(second)
    assert.equal(app.history.session(second), 'second-session', 'Terminal-only navigation preserves the real selected conversation')
    await app.history.opened(root)
    assert.equal(app.history.session(root), undefined, 'Opening a terminal-only project creates no conversation reference')
    await app.history.opened(await workspaceDirectory(alias), 'first-session')
    await Promise.all([app.history.rememberSession(first, '../selected:session'), app.history.rememberSession(second, 'other-session')])
    assert.deepEqual((await app.history.snapshot(first)).recent.map(row => row.path), [first, root, second])
    await assert.rejects(app.history.forget(first, first), /Switch to another/)
  } finally { await app.ctx.fiber.dispose() }
  app = await mount()
  try {
    assert.equal(app.history.last(), first)
    assert.equal(app.history.session(first), '../selected:session')
    assert.equal(app.history.session(second), 'other-session')
    assert.equal(app.history.session(root), undefined)
    await app.history.forgetSessions(new Set(['../selected:session']))
    assert.equal(app.history.session(first), undefined)
    assert.equal(app.history.session(second), 'other-session')
    assert.equal(app.history.last(), first, 'Deleting a conversation retains the project')
    await rm(b, { recursive: true })
    const snapshot = await app.history.snapshot(first)
    assert.equal(snapshot.recent[2]!.available, false)
    assert.match(snapshot.recent[2]!.error!, /ENOENT/)
    await app.history.forget(second, first)
    assert.equal(app.history.session(second), undefined)
    await app.history.forget(first, second)
    assert.equal(app.history.last(), null)
    assert.equal(await readFile(join(a, 'keep.txt'), 'utf8'), 'Project data')
  } finally { await app.ctx.fiber.dispose() }
})

test('a failed settings write does not advance the recent workspace or selected session', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-workspace-save-error-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const parent = join(root, 'data'), path = join(parent, 'settings.json')
  await mkdir(parent)
  const ctx = new Context()
  await ctx.plugin(FileSettingsProvider, { path, watch: false })
  const history = workspaceHistory(ctx)
  try {
    await history.opened(root, 'original')
    await rm(parent, { recursive: true }); await writeFile(parent, 'Cannot create a settings directory here')
    await assert.rejects(history.opened(tmpdir(), 'failed'))
    assert.equal(history.last(), root)
    assert.equal(history.session(root), 'original')
    assert.equal(history.session(tmpdir()), undefined)
  } finally { await ctx.fiber.dispose() }
})
