import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openModules, selectModule } from './module-manager.js'
import { moduleAction, saveWorkspaceLayout } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('optional modules preserve terminal settings and compose real output across restart and provider withdrawal', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-composition-desktop-'))
  const artifacts = resolve('.artifacts/module-composition'); await mkdir(artifacts, { recursive: true })
  const settingsPath = join(root, 'profile/settings.json'); await mkdir(join(root, 'profile'))
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' }, 'rove-terminal': { scrollback: 4200, colors: { red: '#aabbcc' } } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: '', ROVE_SETTINGS_PATH: settingsPath }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page | undefined
  const errors: string[] = []; let diagnostics = ''
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    return page
  }
  const stored = async () => JSON.parse(await readFile(settingsPath, 'utf8'))
  const expectNoModelRequests = async () => {
    const state = await page!.evaluate(() => window.rove.state())
    expect(state.events.filter(event => event.type === 'model/request')).toEqual([])
    await expect(page!.getByText('NO_ADAPTER', { exact: true })).toHaveCount(0)
  }
  const create = async (name: string, template: string) => {
    await openModules(page!)
    await page!.getByRole('button', { name: 'New module', exact: true }).click()
    await page!.getByText('Start from a template', { exact: true }).click()
    await page!.getByLabel('Module name', { exact: true }).fill(name)
    await page!.getByLabel('Module template', { exact: true }).selectOption(template)
    await page!.getByRole('button', { name: 'Create module', exact: true }).click()
    await expect(page!.getByRole('region', { name: 'Workspace modules', exact: true }).getByRole('button', { name: 'Open view', exact: true })).toBeVisible()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
  }
  const open = async (name: string) => {
    await selectModule(page!, name)
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
  }
  const disable = async (name: string) => {
    await selectModule(page!, name)
    await moduleAction(page!, page!.getByRole('article', { name: `Saved module ${name}`, exact: true }), 'Disable')
  }
  try {
    await launch()
    const terminal = (await page!.evaluate(root => window.rove.terminal.list(root), root))[0]!.id
    await page!.evaluate(id => window.rove.terminal.write(id, 'export ROVE_COMPOSITION_KEPT=yes\n'), terminal)
    await create('my-presets', 'terminal-presets')
    let presets = page!.getByRole('region', { name: 'Terminal presets', exact: true })
    await expect(presets.getByLabel('Preset name', { exact: true })).toBeVisible()
    await presets.getByLabel('Preset name', { exact: true }).fill('Night')
    await presets.getByRole('checkbox', { name: 'Include Font size', exact: true }).check()
    await presets.getByRole('spinbutton', { name: 'Font size', exact: true }).fill('18')
    await presets.getByRole('checkbox', { name: 'Include Background', exact: true }).check()
    await presets.getByRole('textbox', { name: 'Background', exact: true }).fill('#101820')
    await presets.getByRole('button', { name: 'Save preset', exact: true }).click()
    await expect(presets.getByRole('status')).toHaveText('Preset saved.')
    expect((await stored())['rove-terminal'].fontSize).toBeUndefined()
    await presets.getByRole('button', { name: 'Apply preset', exact: true }).click()
    await expect(presets.getByRole('status')).toHaveText('Preset applied.')
    await expect.poll(async () => (await stored())['rove-terminal']).toMatchObject({ fontSize: 18, scrollback: 4200, colors: { red: '#aabbcc', background: '#101820' } })
    expect((await page!.evaluate(root => window.rove.terminal.list(root), root))[0]!.id).toBe(terminal)
    await page!.screenshot({ path: join(artifacts, '01-terminal-presets.png') })
    await app!.evaluate(({ BrowserWindow }) => { const window = BrowserWindow.getAllWindows()[0]!; window.setMinimumSize(320, 360); window.setContentSize(620, 640) })
    await presets.getByRole('button', { name: 'Apply preset', exact: true }).scrollIntoViewIfNeeded()
    await expect(presets.getByRole('button', { name: 'Apply preset', exact: true })).toBeInViewport()
    await page!.screenshot({ path: join(artifacts, '02-terminal-presets-narrow.png') })
    await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1100, 760))

    // An outside writer changes the actual provider while this view keeps its old revision.
    await writeFile(settingsPath, JSON.stringify({ ...await stored(), 'rove-terminal': { ...(await stored())['rove-terminal'], fontSize: 20 } }))
    await selectModule(page!, 'Terminal')
    await page!.getByRole('button', { name: 'Configure', exact: true }).click()
    await expect(page!.getByLabel('Terminal font size', { exact: true })).toHaveValue('20')
    await open('my-presets')
    await presets.getByRole('button', { name: 'Apply preset', exact: true }).click()
    await expect(presets.getByRole('alert')).toContainText('Could not finish')
    expect((await stored())['rove-terminal'].fontSize).toBe(20)
    const changed = await stored()
    const presetNamespace = Object.keys(changed).find(key => key.startsWith('rove-presets-my-presets-'))!
    const savedPreset = Object.values(changed[presetNamespace].presets)[0] as { values: { fontSize: number } }
    savedPreset.values.fontSize = 17
    await writeFile(settingsPath, JSON.stringify(changed))
    // The original Settings file watcher reloads asynchronously.
    await expect(async () => {
      await presets.getByRole('button', { name: 'Reload', exact: true }).click()
      await expect(presets.getByRole('spinbutton', { name: 'Font size', exact: true })).toHaveValue('17', { timeout: 500 })
    }).toPass({ timeout: 5000 })
    await presets.getByRole('button', { name: 'Apply preset', exact: true }).click()
    await expect(presets.getByRole('status')).toHaveText('Preset applied.')

    await create('errors-only', 'output-filter')
    const filter = () => page!.getByRole('region', { name: 'Output filter', exact: true })
    await filter().getByRole('textbox', { name: 'Include text', exact: true }).fill('error')
    await filter().getByRole('textbox', { name: 'Exclude text', exact: true }).fill('ignored')
    await filter().getByRole('button', { name: 'Save filter', exact: true }).click()
    await expect(filter().getByRole('status')).toHaveText('Filter saved.')
    await filter().getByRole('textbox', { name: 'Sample text', exact: true }).fill('ok\nERROR retained\nerror ignored')
    await filter().getByRole('button', { name: 'Try saved filter', exact: true }).click()
    await expect(filter().getByRole('status')).toHaveText('1 matching lines out of 3')
    await page!.screenshot({ path: join(artifacts, '03-output-filter.png') })
    await create('output-view', 'output-inspector')
    const inspector = () => page!.getByRole('region', { name: 'Output inspector', exact: true })
    await page!.evaluate(id => window.rove.terminal.write(id, "printf 'ok\\nerror first\\nERROR second\\nerror ignored\\nkept-%s\\n' \"$ROVE_COMPOSITION_KEPT\"\n"), terminal)
    await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.commands(id)).some(row => row.command.includes('error first') && row.status !== 'running'), terminal)).toBe(true)
    await inspector().getByRole('button', { name: 'Reload sources', exact: true }).click()
    await inspector().getByLabel('Terminal source', { exact: true }).selectOption(terminal)
    const command = (await page!.evaluate(id => window.rove.terminal.commands(id), terminal)).find(row => row.command.includes('error first'))!
    await inspector().getByLabel('Command', { exact: true }).selectOption(command.id)
    await inspector().getByLabel('Output filter', { exact: true }).selectOption({ label: 'errors-only' })
    await inspector().getByRole('button', { name: 'Read output', exact: true }).click()
    await expect(inspector().getByRole('status')).toContainText('2 matching lines')
    await expect(inspector().locator('[data-output-lines]')).toContainText('error first')
    await inspector().getByText('Original output', { exact: true }).click()
    await expect(inspector()).toContainText('kept-yes')
    await page!.screenshot({ path: join(artifacts, '04-output-inspector.png') })
    await writeFile(settingsPath, JSON.stringify({ ...await stored(), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page!.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(page!.locator('body')).not.toHaveAttribute('data-ds-dark-theme', '')
    const translated = page!.getByRole('region', { name: '输出查看器', exact: true })
    await expect(translated.getByLabel('命令', { exact: true })).toHaveValue(command.id)
    await expect(translated.getByRole('status')).toContainText('匹配 2 行')
    await expect(page!.getByRole('tab', { name: '输出查看器 · output-view', exact: true })).toBeVisible()
    await page!.screenshot({ path: join(artifacts, '05-output-zh-light.png') })
    await page!.getByRole('tab', { name: '输出查看器 · output-view', exact: true }).press('F2')
    await page!.getByRole('dialog').getByRole('textbox').fill('My output')
    await page!.getByRole('dialog').getByRole('textbox').press('Enter')
    await writeFile(settingsPath, JSON.stringify({ ...await stored(), locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
    await expect(page!.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page!.locator('body')).toHaveAttribute('data-ds-dark-theme', '')
    await expect(page!.getByRole('tab', { name: 'My output', exact: true })).toBeVisible()
    await saveWorkspaceLayout(page!)
    await expect(page!.locator('.layout-save-status')).toHaveText('Layout saved')
    await disable('errors-only')
    await open('output-view')
    await inspector().getByRole('button', { name: 'Read output', exact: true }).click()
    await expect(inspector().getByRole('alert')).toContainText('enabled output filter')
    await selectModule(page!, 'errors-only')
    await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await open('output-view')
    await inspector().getByRole('button', { name: 'Read output', exact: true }).click()
    await expect(inspector().getByRole('status')).toContainText('2 matching lines')

    await expectNoModelRequests()
    await app!.close(); app = undefined
    await launch()
    await open('my-presets')
    presets = page!.getByRole('region', { name: 'Terminal presets', exact: true })
    await presets.getByLabel('Saved preset', { exact: true }).selectOption({ label: 'Night' })
    await expect(presets.getByRole('spinbutton', { name: 'Font size', exact: true })).toHaveValue('17')
    await presets.getByRole('button', { name: 'Apply preset', exact: true }).click()
    await expect(presets.getByRole('status')).toHaveText('Preset applied.')
    await open('errors-only')
    await expect(filter().getByRole('textbox', { name: 'Include text', exact: true })).toHaveValue('error')
    await open('output-view')
    await expect(inspector().getByLabel('Terminal source', { exact: true })).toHaveValue('')
    await expect(inspector().getByLabel('Command', { exact: true })).toHaveValue('')
    await expect(page!.getByRole('tab', { name: 'My output', exact: true })).toBeVisible()
    await disable('my-presets')
    expect((await stored())['rove-terminal'].fontSize).toBe(17)
    await expectNoModelRequests()
    await app!.close(); app = undefined
    await launch()
    await selectModule(page!, 'my-presets')
    await expect(page!.getByRole('button', { name: 'Enable', exact: true })).toBeVisible()
    expect((await stored())['rove-terminal'].fontSize).toBe(17)
    await expectNoModelRequests()
    expect(errors).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: join(artifacts, 'failure.png') }) }
    console.error({ errors, diagnostics }); throw error
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
