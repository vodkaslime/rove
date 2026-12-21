import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { healProfilesModuleFallback, initProfile, renderConfigDump, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import { createRoveRuntime, type RoveRuntime } from '../dist/index.js'

async function fixture(t: test.TestContext, patchReload: 'startup' | 'live' = 'startup') {
  const root = await mkdtemp(join(tmpdir(), 'rove-core-profile-'))
  const rootDir = join(root, 'workspace')
  const profileDir = join(root, 'profiles', 'custom')
  await mkdir(rootDir)
  await healProfilesModuleFallback({ home: root, installAnchor: fileURLToPath(new URL('../package.json', import.meta.url)) })
  initProfile(profileDir, ['@rove/runtime'], patchReload)
  const patchPath = join(profileDir, 'cordis.patch.yml')
  // Publish a complete editor save. Async truncation can notify the original
  // watcher before the body is written; Chokidar can coalesce the later write.
  const savePatch = async (source: string) => {
    const next = `${patchPath}.next`
    await writeFile(next, source)
    await rename(next, patchPath)
  }
  let runtime: RoveRuntime | undefined
  t.after(async () => { try { await runtime?.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  return { rootDir, profileDir, patchPath,
    savePatch,
    patch: (rows: object[]) => savePatch(JSON.stringify(rows)),
    async start(patches?: string[]) {
      runtime = await createRoveRuntime({ rootDir, profile: null, composition: { profileDir, patches } })
      return runtime
    },
  }
}

async function until(predicate: () => boolean, diagnostics?: () => unknown) {
  const deadline = Date.now() + 8000
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`Profile update did not settle: ${JSON.stringify(diagnostics?.())}`)
    await delay(20)
  }
}

test('bundle, profile and explicit overlay layers configure core providers in the original order', async t => {
  const f = await fixture(t)
  const bundle = join(f.profileDir, 'node_modules', '@rove-fixture', 'defaults')
  await mkdir(bundle, { recursive: true })
  await writeFile(join(bundle, 'package.json'), JSON.stringify({ name: '@rove-fixture/defaults', dsh: { bundle: { patch: './cordis.patch.yml' } } }))
  await writeFile(join(bundle, 'cordis.patch.yml'), JSON.stringify([{ id: 'bash', config: { cwd: f.rootDir, timeoutMs: 4321 } }]))
  const manifestPath = join(f.profileDir, 'package.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  manifest.dsh.profile.bundles.push('@rove-fixture/defaults')
  await writeFile(manifestPath, JSON.stringify(manifest))
  await f.patch([{ id: 'bash', config: { cwd: f.rootDir, timeoutMs: 3210 } }, { id: 'system', disabled: true }])
  const overlay = join(f.rootDir, 'override.yml')
  await writeFile(overlay, JSON.stringify([{ id: 'bash', config: { cwd: f.rootDir, timeoutMs: 2345 } }]))
  const { ctx } = await f.start([overlay])
  assert.equal(ctx.shell.resolve({ command: 'pwd' }).timeoutMs, 2345)
  assert.equal((await ctx.shell.run(ctx.shell.resolve({ command: 'pwd' }))).stdout.text.trim(), f.rootDir)
  assert.equal(ctx.get('system'), undefined)
  assert.equal(ctx.loader.resolve('include:bash').options.name, '@deepseek-ai/dsh-bash-sandbox')
  const base = fileURLToPath(new URL('../config/base.cordis.patch.yml', import.meta.url))
  const dump = renderConfigDump('rove', join(f.profileDir, 'cordis.yml'), [{ label: 'base', patches: loadOverlayPatches('rove', base) }])
  assert.match(dump, /!!js.*roveLaunch/)
  assert.doesNotMatch(dump, new RegExp(f.rootDir))
})

test('a user patch replaces a core provider and resolves inserted relative modules beside the patch', async t => {
  const f = await fixture(t)
  const alternate = join(f.rootDir, 'alternate')
  await mkdir(alternate)
  await writeFile(join(f.profileDir, 'probe.mjs'), 'export function apply(ctx) { ctx.provide("profileProbe", "from user patch") }\n')
  await f.patch([
    { id: 'bash', disabled: true },
    { insert: [
      { id: 'replacement-bash', name: '@deepseek-ai/dsh-bash-sandbox', config: { cwd: alternate } },
      { id: 'probe', name: './probe.mjs' },
    ] },
  ])
  const { ctx } = await f.start()
  assert.equal(ctx.loader.resolve('include:bash').disabled, true)
  assert.equal(ctx.get('profileProbe'), 'from user patch')
  assert.equal((await ctx.shell.run(ctx.shell.resolve({ command: 'pwd' }))).stdout.text.trim(), alternate)
  assert.equal(ctx.agent.native().id, ctx.session.sessionId)
})

test('live profile patches apply, revert to bundle defaults, and retain the working tree after failure', { timeout: 20000 }, async t => {
  const f = await fixture(t, 'live')
  const { ctx } = await f.start()
  const native = ctx.agent.native()
  const failures: Error[] = []
  ctx.on('hmr/config-update-failed', (_path, error) => { failures.push(error) })
  const diagnostics = () => ({ failures: failures.map(error => error.message),
    terminal: ctx.loader.resolve('include:terminal').options.config, system: !!ctx.get('system') })
  await f.patch([{ id: 'system', disabled: true }, { id: 'terminal', config: { maxOutputBytes: 16 } }])
  await until(() => !ctx.get('system') && ctx.loader.resolve('include:terminal').options.config.maxOutputBytes === 16, diagnostics)
  assert.equal(failures.length, 0)
  assert.equal((await ctx.terminal.run('printf', ['abcdefghijklmnopqrstuvwxyz'])).truncated, true)
  await delay(150) // Keep this editor save outside Chokidar's change coalescing window too.
  await f.savePatch('invalid: [')
  await until(() => failures.length === 1, diagnostics)
  assert.match(failures[0].message, /failed to parse patches/)
  assert.equal(ctx.get('system'), undefined)
  await delay(150) // Separate editor saves beyond Chokidar's change coalescing window.
  await f.patch([{ id: 'terminal', config: { maxOutputBytes: -1 } }])
  await until(() => failures.length === 2, diagnostics)
  assert.match(failures[1].message, /maxOutputBytes must be a positive integer/)
  assert.equal((await ctx.terminal.run('printf', ['abcdefghijklmnopqrstuvwxyz'])).truncated, true)
  await delay(150) // The reset is another editor save, outside the same change-coalescing window.
  await f.patch([])
  await until(() => !!ctx.get('system') && ctx.loader.resolve('include:terminal').options.config.__jsExpr !== undefined, diagnostics)
  assert.equal((await ctx.terminal.run('printf', ['abcdefghijklmnopqrstuvwxyz'])).truncated, false)
  assert.equal(ctx.agent.native(), native)
})

test('startup-only profiles do not watch patches and bad startup diagnostics identify the entry', async t => {
  const f = await fixture(t)
  const runtime = await f.start()
  await f.patch([{ id: 'terminal', config: { maxOutputBytes: -1 } }])
  assert.equal(runtime.ctx.get('hmr'), undefined)
  assert.equal((await runtime.ctx.terminal.run('printf', ['still running'])).stdout, 'still running')
  await runtime.dispose()
  await assert.rejects(f.start(), /terminal[\s\S]*maxOutputBytes must be a positive integer/)
  await f.patch([])
  const recovered = await f.start()
  assert.equal((await recovered.ctx.terminal.run('printf', ['recovered'])).stdout, 'recovered')
})
