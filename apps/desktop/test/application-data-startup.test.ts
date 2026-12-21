import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { prepareDesktopApplicationData } from '../electron/application-data-startup.js'
import { openApplicationData } from '@rove/runtime/application-data'
import { createDesktopRuntime } from '../../../packages/runtime/test/desktop-runtime.js'

test('desktop startup imports known project homes once and leaves native settings, presets and project sources in place', { timeout: 30000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-data-startup-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const a = join(root, 'a'), b = join(root, 'b'), userData = join(root, 'native')
  for (const path of [a, b, userData]) await mkdir(path)
  const settingsPath = join(userData, 'settings.json'), ids: string[] = []
  await writeFile(settingsPath, '{}\n')
  for (const project of [a, b]) {
    const runtime = await createDesktopRuntime({ rootDir: project, profile: null, composition: { settingsPath } })
    try {
      ids.push(runtime.ctx.agent.native().id)
      await runtime.ctx.modules.createGenerated({ name: 'project-note', description: project })
    } finally { await runtime.dispose() }
  }
  const settings = await readFile(settingsPath)
  const presets = join(userData, 'agent-presets-v2', 'custom')
  await mkdir(presets, { recursive: true })
  await writeFile(join(presets, 'agent.cordis.yml'), '# Native preset\n[]\n')
  const options = { userData, workspace: a, recent: [a, b, join(root, 'unavailable')] }
  const prepared = await prepareDesktopApplicationData(options)
  assert.equal(prepared.home, join(userData, 'application-data'))
  assert.equal(prepared.changed, true)
  const shared = await openApplicationData(prepared.home)
  try {
    assert.deepEqual((await shared.sessionPersistence.list()).map(row => row.header.id).sort(), [...ids].sort())
  } finally { await shared.fiber.dispose() }
  for (const project of [a, b]) {
    await access(join(project, '.rove/modules/project-note/index.js'))
    await access(join(project, '.rove/history'))
  }
  assert.deepEqual(await readFile(settingsPath), settings)
  assert.equal(await readFile(join(presets, 'agent.cordis.yml'), 'utf8'), '# Native preset\n[]\n')
  assert.equal((await prepareDesktopApplicationData({ ...options, workspace: b })).changed, false)
})

test('explicit desktop data homes keep deployment selection semantics and never import a legacy project implicitly', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-explicit-data-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const workspace = join(root, 'project'), userData = join(root, 'native'), dataHome = join(root, 'explicit')
  await mkdir(workspace)
  await writeFile(join(workspace, '.rove'), 'An invalid legacy home must not affect explicit deployment data')
  assert.deepEqual(await prepareDesktopApplicationData({ userData, workspace, recent: [], dataHome }), { home: dataHome, changed: false })
  await assert.rejects(access(userData), { code: 'ENOENT' })
  await assert.rejects(prepareDesktopApplicationData({ userData, workspace, recent: [], dataHome: 'relative' }), /absolute/)
  await assert.rejects(prepareDesktopApplicationData({ userData, workspace, recent: [] }), /not a directory|ENOTDIR/)
})
