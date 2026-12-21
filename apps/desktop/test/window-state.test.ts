import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Context } from '@deepseek-ai/cordis'
import FileSettingsProvider from '@deepseek-ai/dsh-settings-file'
import { fitWindowBounds, workspaceWindowState, type SavedWorkspaceWindow } from '../electron/window-state.js'

test('saved window groups survive restart; rejected data and failed writes preserve the last usable set', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-window-state-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const directory = join(root, 'native'), path = join(directory, 'settings.json')
  await mkdir(directory)
  // Existing profiles have no native-window namespace.
  await writeFile(path, JSON.stringify({ 'rove-workspaces': { last: root, recent: [root], sessions: {} } }))
  const mount = async () => {
    const ctx = new Context()
    await ctx.plugin(FileSettingsProvider, { path, watch: false })
    return { ctx, state: workspaceWindowState(ctx) }
  }
  const first: SavedWorkspaceWindow = { workspace: join(root, 'a'), sessionId: 'conversation-a', projects: [join(root, 'hidden')], bounds: { x: -1000, y: 10, width: 1000, height: 700 }, maximized: false }
  const second: SavedWorkspaceWindow = { ...first, workspace: join(root, 'b'), sessionId: 'conversation-b', projects: [], maximized: true }
  let app = await mount()
  try {
    assert.deepEqual(app.state.read(), [])
    await Promise.all([app.state.save([first]), app.state.save([second, first])])
    assert.deepEqual(app.state.read(), [second, first])
    await assert.rejects(app.state.save([first, { ...second, projects: first.projects }]), /only one window/)
    await assert.rejects(app.state.save([{ ...first, workspace: 'relative' }]), /absolute/)
    await assert.rejects(app.state.save([{ ...first, sessionId: '' }]), /conversation/)
    assert.deepEqual(app.state.read(), [second, first])
  } finally { await app.ctx.fiber.dispose() }
  app = await mount()
  try {
    assert.deepEqual(app.state.read(), [second, first])
    await rm(directory, { recursive: true }); await writeFile(directory, 'Not a settings directory')
    await assert.rejects(app.state.save([first]))
    assert.deepEqual(app.state.read(), [second, first])
  } finally { await app.ctx.fiber.dispose() }
})

test('restored bounds stay reachable across negative-coordinate, disconnected and smaller monitors', () => {
  const primary = { x: 0, y: 24, width: 1920, height: 1056 }
  const left = { x: -1600, y: 0, width: 1600, height: 900 }
  assert.deepEqual(fitWindowBounds({ x: -1500, y: 50, width: 1200, height: 700 }, [primary, left]), { x: -1500, y: 50, width: 1200, height: 700 })
  const detached = fitWindowBounds({ x: -1500, y: 50, width: 1200, height: 700 }, [primary])
  assert.ok(detached.x >= primary.x && detached.x + detached.width <= primary.x + primary.width)
  assert.ok(detached.y >= primary.y && detached.y + detached.height <= primary.y + primary.height)
  const small = { x: 20, y: 30, width: 800, height: 500 }
  assert.deepEqual(fitWindowBounds({ x: 750, y: 450, width: 1440, height: 900 }, [small]), small)
})
