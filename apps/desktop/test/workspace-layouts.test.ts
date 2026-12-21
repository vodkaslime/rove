import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Context } from '@deepseek-ai/cordis'
import FileSettingsProvider from '@deepseek-ai/dsh-settings-file'
import { workspaceLayouts } from '../electron/workspace-layouts.js'
import { parseLayout, serializeLayout, type LayoutModel } from '../../../packages/desktop-terminal/src/client/workspace-layout.js'

test('workspace layouts preserve other projects, reject stale writes and reopen through original settings', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-layout-settings-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const path = join(root, 'settings.json')
  const model: LayoutModel = { version: 1, root: { type: 'tabset', id: 'main', tabs: [
    { id: 'shell', title: 'Build', data: { kind: 'terminal', phase: 'exited', label: 'Exited · 7' } },
    { id: 'panel', title: 'Dashboard', data: { kind: 'slot', key: 'dashboard', titleFromSource: true } },
  ], selectedId: 'panel' } }
  const saved = serializeLayout(model, ['module:hidden'])
  const mount = async (workspace: string) => {
    const ctx = new Context()
    await ctx.plugin(FileSettingsProvider, { path, watch: false })
    return { ctx, layouts: await workspaceLayouts(ctx, workspace) }
  }
  let host = await mount('/workspace/a')
  try {
    const before = host.layouts.read()
    assert.equal(before.layout, null)
    const after = await host.layouts.save(saved, before.revision)
    assert.equal(after.layout, saved)
    await assert.rejects(host.layouts.save(saved + ' ', before.revision), /revision|conflict/i)
    await assert.rejects(host.layouts.save('{"version":2}', after.revision), /Invalid workspace/)
    assert.equal(host.layouts.read().layout, saved)
    const other = host.layouts.read('/workspace/b')
    await host.layouts.save(saved.replace('Build', 'Other build'), other.revision, '/workspace/b')
    assert.equal(host.layouts.read('/workspace/a').layout, saved)
    assert.match(host.layouts.read('/workspace/b').layout!, /Other build/)
    await assert.rejects(host.layouts.save(saved, after.revision, '/workspace/a'), /revision|conflict/i)
  } finally { await host.ctx.fiber.dispose() }
  host = await mount('/workspace/b')
  try {
    assert.match(host.layouts.read().layout!, /Other build/)
    await host.layouts.save(serializeLayout({ version: 1, root: { type: 'tabset', id: 'empty', tabs: [] } }, []), host.layouts.read().revision)
  } finally { await host.ctx.fiber.dispose() }
  host = await mount('/workspace/a')
  try { assert.equal(host.layouts.read().layout, saved) } finally { await host.ctx.fiber.dispose() }
  assert.equal(Object.keys(JSON.parse(await readFile(path, 'utf8'))['rove-layouts'].workspaces).length, 2)
  const restored = parseLayout(saved)
  assert.equal(restored.model.root.type, 'tabset')
  if (restored.model.root.type === 'tabset') {
    assert.equal(restored.model.root.selectedId, 'panel')
    assert.deepEqual(restored.model.root.tabs[0]!.data, { kind: 'terminal', phase: 'starting', label: 'Starting shell…' })
    assert.deepEqual(restored.model.root.tabs[1]!.data, { kind: 'slot', key: 'dashboard', titleFromSource: true })
  }
  assert.deepEqual(restored.hiddenViews, ['module:hidden'])
  assert.doesNotMatch(saved, /Exited|exited/)
  assert.throws(() => parseLayout('{"version":2}'), /Unsupported/)
  assert.throws(() => parseLayout(saved.replace('"kind":"slot"', '"kind":"executable"')), /Unknown saved/)
})

test('independent project saves merge through the original queue while competing edits to one project conflict', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-layout-windows-'))
  const ctx = new Context()
  t.after(async () => { await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  await ctx.plugin(FileSettingsProvider, { path: join(root, 'settings.json'), watch: false })
  const layouts = await workspaceLayouts(ctx, '/workspace/a')
  const document = (id: string) => serializeLayout({ version: 1, root: { type: 'tabset', id, tabs: [] } }, [])
  const a = layouts.read('/workspace/a'), b = layouts.read('/workspace/b')
  await Promise.all([
    layouts.save(document('a'), a.revision, '/workspace/a', { layout: a.layout }),
    layouts.save(document('b'), b.revision, '/workspace/b', { layout: b.layout }),
  ])
  assert.equal(layouts.read('/workspace/a').layout, document('a'))
  assert.equal(layouts.read('/workspace/b').layout, document('b'))
  const opened = layouts.read('/workspace/a')
  const results = await Promise.allSettled([
    layouts.save(document('first'), opened.revision, '/workspace/a', { layout: opened.layout }),
    layouts.save(document('second'), opened.revision, '/workspace/a', { layout: opened.layout }),
  ])
  assert.equal(results[0]!.status, 'fulfilled')
  assert.equal(results[1]!.status, 'rejected')
  if (results[1]!.status === 'rejected') assert.match(String(results[1]!.reason), /layout conflict/i)
  assert.equal(layouts.read('/workspace/a').layout, document('first'))
  assert.equal(layouts.read('/workspace/b').layout, document('b'))
  await ctx.settings.mutate('rove-layouts', [{ op: 'set', path: ['workspaces', '/workspace/a'], value: document('settings-edit') }])
  await assert.rejects(layouts.save(document('stale'), opened.revision, '/workspace/a', { layout: document('first') }), /layout conflict/i)
  const reviewed = layouts.read('/workspace/a')
  await layouts.save(document('replacement'), reviewed.revision, '/workspace/a', { layout: reviewed.layout })
  assert.equal(layouts.read('/workspace/a').layout, document('replacement'))
  await assert.rejects(layouts.save(document('invalid'), reviewed.revision, '/workspace/a', { layout: 42 }), /Invalid saved layout/)
})

test('independent desktop profiles retain their own copied layouts and window drafts across restart', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-layout-clients-'))
  const path = join(root, 'settings.json'), project = '/workspace/shared'
  const contexts: Context[] = []
  t.after(async () => { for (const ctx of contexts) await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  const open = async () => {
    const ctx = new Context(); contexts.push(ctx)
    await ctx.plugin(FileSettingsProvider, { path, watch: false })
    return { ctx, layouts: await workspaceLayouts(ctx, project) }
  }
  const document = (id: string) => serializeLayout({ version: 1, root: { type: 'tabset', id, tabs: [] } }, [])
  let { ctx, layouts } = await open()
  await layouts.save(document('legacy'), layouts.read().revision)
  await Promise.all([layouts.openClient('first'), layouts.openClient('second'), layouts.openClient('first')])
  for (const client of ['first', 'second']) assert.equal(layouts.read(project, client).layout, document('legacy'))
  const first = layouts.read(project, 'first'), second = layouts.read(project, 'second')
  await Promise.all([
    layouts.save(document('first-saved'), first.revision, project, { layout: first.layout }, 'first'),
    layouts.save(document('second-saved'), second.revision, project, { layout: second.layout }, 'second'),
  ])
  layouts.remember(document('first-draft'), project, 'first-window')
  layouts.remember(document('second-draft'), project, 'second-window')
  assert.equal(layouts.read(project, 'first', 'first-window').draft, document('first-draft'))
  assert.equal(layouts.read(project, 'second', 'second-window').draft, document('second-draft'))
  layouts.releaseWindow('first-window')
  assert.equal(layouts.read(project, 'first', 'first-window').draft, undefined)
  assert.equal(layouts.read(project, 'second', 'second-window').draft, document('second-draft'))
  await ctx.fiber.dispose()
  ;({ ctx, layouts } = await open())
  await layouts.openClient('first')
  assert.equal(layouts.read().layout, document('legacy'))
  assert.equal(layouts.read(project, 'first').layout, document('first-saved'))
  assert.equal(layouts.read(project, 'second').layout, document('second-saved'))
  assert.equal(layouts.read(project, 'second', 'second-window').draft, undefined)
})
