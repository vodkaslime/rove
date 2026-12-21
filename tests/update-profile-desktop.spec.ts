import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('an AppImage restart restores the native profile before single-instance and browser storage ownership', async () => {
  test.skip(process.platform !== 'linux')
  test.setTimeout(120_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-update-profile-'))
  const workspace = join(root, 'workspace'), custom = join(root, 'profile with spaces Ω'), explicit = join(root, 'explicit')
  await mkdir(workspace)
  const artifacts = resolve('.artifacts/update-profile/source')
  await mkdir(artifacts, { recursive: true })
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)),
    XDG_CONFIG_HOME: join(root, 'config'), XDG_CACHE_HOME: join(root, 'cache'), ROVE_WORKSPACE: workspace, ROVE_MODEL: '', SHELL: '/bin/bash' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'NODE_PATH', 'APPIMAGE', 'APPDIR', 'APPIMAGE_SILENT_INSTALL', 'ROVE_API_KEY', 'ROVE_BASE_URL', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
  let app: ElectronApplication | undefined, diagnostics = ''
  const close = async () => { await app?.close(); app = undefined }
  const launch = async (path?: string, inherited: Record<string, string> = {}) => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', ...(path ? [`--user-data-dir=${path}`] : []), resolve('apps/desktop')], cwd: workspace, env: { ...env, ...inherited } })
    app.process().stderr?.on('data', chunk => { diagnostics += chunk.toString() })
    const page = await app.firstWindow()
    await waitForNativeStartup(page, 60_000)
    return page
  }
  try {
    let page = await launch(custom)
    await page.evaluate(async () => {
      const profiles = await window.rove.model.profiles()
      const saved = await window.rove.model.save({ revision: profiles.revision, name: 'Retained native profile', provider: 'openai', model: 'profile-fixture', imageInput: false,
        endpoint: 'https://model.example.invalid', key: { action: 'remove' } })
      await window.rove.model.select(saved.id, saved.snapshot.revision)
      localStorage.setItem('rove-update-profile-proof', 'Original browser storage')
    })
    const model = (await page.evaluate(() => window.rove.model.profiles())).active.profile
    const session = (await page.evaluate(() => window.rove.state())).sessionId
    await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Keep this custom-profile draft.')
    const settings = await app!.evaluate(() => process.env.ROVE_SETTINGS_PATH!)
    expect(settings).toBe(join(custom, 'settings.json'))
    await close()

    // These are the original updater's actual marker and the native setting
    // path already exported by its parent. There is no application argument.
    const inherited = { APPIMAGE_SILENT_INSTALL: 'true', ROVE_SETTINGS_PATH: settings }
    page = await launch(undefined, inherited)
    expect(await app!.evaluate(({ app }) => ({ userData: app.getPath('userData'), sessionData: app.getPath('sessionData'), marker: process.env.APPIMAGE_SILENT_INSTALL })))
      .toEqual({ userData: custom, sessionData: custom, marker: undefined })
    expect((await page.evaluate(() => window.rove.model.profiles())).active.profile).toEqual(model)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
    expect(await page.evaluate(() => localStorage.getItem('rove-update-profile-proof'))).toBe('Original browser storage')
    await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toHaveText('Keep this custom-profile draft.')

    const owner = app!.process().pid
    const second = spawn(require('electron'), ['--disable-gpu', resolve('apps/desktop')], { cwd: workspace, env: { ...env, ...inherited }, stdio: 'ignore', timeout: 30_000 })
    const exit = await new Promise<{ code: number | null; signal: string | null }>((done, reject) => {
      second.once('error', reject)
      second.once('exit', (code, signal) => done({ code, signal }))
    })
    expect(exit).toEqual({ code: 0, signal: null })
    expect(await app!.evaluate(() => process.pid)).toBe(owner)
    await page.screenshot({ path: join(artifacts, 'restored.png') })
    await close()
    const retainedSettings = await readFile(settings)

    await launch(explicit, inherited)
    expect(await app!.evaluate(({ app }) => app.getPath('userData'))).toBe(explicit)
    expect(await app!.evaluate(() => process.env.APPIMAGE_SILENT_INSTALL)).toBeUndefined()
    await close()

    await launch(undefined, { ROVE_SETTINGS_PATH: settings })
    expect(await app!.evaluate(({ app }) => app.getPath('userData'))).toBe(join(env.XDG_CONFIG_HOME!, '@rove/desktop'))
    await close()
    expect(await readFile(settings)).toEqual(retainedSettings)
    await writeFile(join(artifacts, 'result.json'), JSON.stringify({ status: 'passed', nativeProfile: true, browserStorage: true, draft: true, singleInstance: true, explicitSelection: true, ordinaryLaunch: true }, null, 2) + '\n')
  } catch (error) { console.error(diagnostics); throw error }
  finally {
    await close()
    await writeFile(join(artifacts, 'stderr.log'), diagnostics)
    await rm(root, { recursive: true, force: true })
  }
})
