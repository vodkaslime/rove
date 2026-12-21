import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { registryFixture } from './registry-fixture.js'
import { terminalHistoryKey } from '../apps/desktop/electron/terminal-history.js'
import { recordDesktopLaunch } from './desktop-launch-receipt.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`

export function terminalDirectoryScenario(managed: boolean, executable?: string) {
  test('saved terminals restore independent local directories, recover unavailable paths and honor independent preferences', async () => {
    test.skip(process.platform !== 'linux', 'Kernel directory observation is currently Linux-only')
    test.setTimeout(managed ? 240000 : 150000)
    const root = await mkdtemp(join(tmpdir(), 'rove-terminal-directory-'))
    const workspace = join(root, 'workspace'), userData = join(root, 'profile')
    const firstDirectory = join(workspace, "space 中文 ' ; $(touch unexpected)"), secondDirectory = join(root, 'outside workspace')
    await mkdir(firstDirectory, { recursive: true }); await mkdir(secondDirectory)
    const registry = managed && !executable ? await registryFixture(root) : undefined
    const artifacts = resolve(process.env.ROVE_TEST_TERMINAL_DIRECTORY_ARTIFACTS ?? '.artifacts/terminal-directory')
    const suffix = executable ? '-packaged' : managed ? '-managed' : ''
    let passed = false
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_SETTINGS_PATH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    let applicationPath = resolve(process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop')
    const errors: string[] = []
    const region = (page: Page, name: string) => page.locator(`.terminal-session[aria-label="${name} terminal"]`)
    const idOf = async (page: Page, name = 'Terminal 1') => (await region(page, name).getAttribute('data-terminal-id'))!
    const start = async () => {
      app = await electron.launch({ executablePath: executable ?? require('electron'), args: ['--disable-gpu', `--user-data-dir=${userData}`, ...(executable ? [] : [applicationPath])],
        chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await expect(region(page, 'Terminal 1')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      return page
    }
    const launch = async () => {
      let page = await start()
      if (registry) {
        const installed = await realpath(join(userData, 'profiles/desktop/node_modules/@rove/desktop'))
        if (applicationPath !== installed) {
          await app!.close(); app = undefined
          applicationPath = installed
          page = await start()
        }
      }
      await recordDesktopLaunch(app!, executable ? undefined : applicationPath, Boolean(executable))
      return page
    }
    const cd = async (page: Page, id: string, path: string) => {
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id, command: `cd ${quote(path)}\n` })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.list()).find(row => row.id === id)?.observedDirectory?.path, id)).toBe(path)
    }
    const initialCwd = (page: Page, id: string) => page.evaluate(async id => (await window.rove.terminal.list()).find(row => row.id === id)?.initialCwd, id)
    const setting = async (page: Page, name: string, enabled: boolean) => {
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
      await settings.getByLabel(name, { exact: true }).setChecked(enabled)
      await settings.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
      await expect(settings.getByRole('status')).toContainText('Terminal settings saved.')
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(settings).not.toBeVisible()
    }
    const archive = join(userData, 'application-data/storage/rove_terminal_directory/terminals')
    try {
      let page = await launch(), first = await idOf(page)
      const firstTab = (await region(page, 'Terminal 1').getAttribute('data-terminal-tab'))!, firstFile = join(archive, terminalHistoryKey(workspace, firstTab) + '.json')
      await cd(page, first, firstDirectory)
      await page.getByRole('button', { name: '+ New terminal', exact: true }).click()
      await expect(region(page, 'Terminal 2')).toHaveAttribute('data-phase', 'ready')
      let second = await idOf(page, 'Terminal 2')
      const secondTab = (await region(page, 'Terminal 2').getAttribute('data-terminal-tab'))!, secondFile = join(archive, terminalHistoryKey(workspace, secondTab) + '.json')
      await cd(page, second, secondDirectory)
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      await expect.poll(async () => JSON.parse(await readFile(firstFile, 'utf8')).record.path).toBe(firstDirectory)
      expect(JSON.parse(await readFile(secondFile, 'utf8')).record.path).toBe(secondDirectory)
      await page.reload()
      await expect(region(page, 'Terminal 1')).toHaveAttribute('data-phase', 'ready')
      expect(await idOf(page)).toBe(first); expect(await idOf(page, 'Terminal 2')).toBe(second)
      expect(await initialCwd(page, first)).toBe(workspace)
      expect(await initialCwd(page, second)).toBe(workspace)
      // Reload keeps the live shell's directory; Host restart below restores a new shell there.
      await page.evaluate(id => window.rove.terminal.write(id, 'pwd > restored-directory\n'), second)
      await expect.poll(async () => readFile(join(secondDirectory, 'restored-directory'), 'utf8').catch(error => { if (error.code !== 'ENOENT') throw error })).toBe(secondDirectory + '\n')
      await setting(page, 'Restore output in saved terminal layouts', false)
      expect((await readdir(join(userData, 'application-data/storage/rove_terminal_output/terminals'))).filter(name => name.endsWith('.json'))).toEqual([])
      await app!.close(); app = undefined
      page = await launch(); first = await idOf(page); second = await idOf(page, 'Terminal 2')
      expect(await initialCwd(page, first)).toBe(firstDirectory)
      expect(await initialCwd(page, second)).toBe(secondDirectory)
      expect((await page.evaluate(id => window.rove.terminal.capture(id), first)).text).not.toContain('Previous terminal output restored')
      // Directory-only checkpoints track a later cd, with no layout save or output retention.
      await cd(page, second, workspace)
      await expect.poll(async () => JSON.parse(await readFile(secondFile, 'utf8')).record.path, { timeout: 12000 }).toBe(workspace)
      await cd(page, second, secondDirectory)
      await page.evaluate(id => window.rove.terminal.saveOutput(id), second)
      // A storage failure does not stop either shell and is recoverable through its existing retry.
      await rename(archive, archive + '.backup'); await writeFile(archive, 'blocked')
      await cd(page, second, workspace)
      await page.evaluate(id => window.rove.terminal.saveOutput(id), second)
      await expect(region(page, 'Terminal 2').getByRole('alert')).toContainText('Terminal working directory could not be saved')
      await rm(archive); await rename(archive + '.backup', archive)
      await page.getByRole('tab', { name: 'Terminal 2', exact: true }).click()
      await region(page, 'Terminal 2').getByRole('button', { name: 'Retry saving terminal history', exact: true }).click()
      await expect(region(page, 'Terminal 2').getByRole('alert')).toHaveCount(0)
      expect(await idOf(page, 'Terminal 2')).toBe(second)
      await cd(page, second, secondDirectory)
      await page.evaluate(id => window.rove.terminal.saveOutput(id), second)
      await app!.close(); app = undefined
      await rename(firstDirectory, firstDirectory + '-moved')
      page = await launch(); first = await idOf(page); second = await idOf(page, 'Terminal 2')
      expect(await initialCwd(page, first)).toBe(workspace)
      expect(await initialCwd(page, second)).toBe(secondDirectory)
      await page.getByRole('tab', { name: 'Terminal 1', exact: true }).click()
      await expect(region(page, 'Terminal 1').getByRole('alert')).toContainText('Could not restore working directory')
      await mkdir(artifacts, { recursive: true })
      await page.screenshot({ path: join(artifacts, `fallback${suffix}.png`) })
      await region(page, 'Terminal 1').getByRole('button', { name: 'Dismiss', exact: true }).click()
      await setting(page, 'Restore output in saved terminal layouts', true)
      await page.evaluate(id => window.rove.terminal.write(id, 'printf "independent-output\\n"\n'), first)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain('independent-output')
      await page.evaluate(id => window.rove.terminal.saveOutput(id), first)
      await setting(page, 'Restore working directories in saved terminal layouts', false)
      await expect.poll(async () => (await readdir(archive)).filter(name => name.endsWith('.json'))).toEqual([])
      expect(JSON.parse(await readFile(join(userData, 'application-data/storage/rove_terminal_output/terminals', terminalHistoryKey(workspace, firstTab) + '.json'), 'utf8')).record.data).toContain('independent-output')
      await app!.close(); app = undefined
      page = await launch()
      expect(await initialCwd(page, await idOf(page, 'Terminal 2'))).toBe(workspace)
      // Re-enabling creates only new observations; removing a tab prunes its directory record.
      await setting(page, 'Restore working directories in saved terminal layouts', true)
      await expect.poll(async () => (await readdir(archive)).includes(terminalHistoryKey(workspace, secondTab) + '.json')).toBe(true)
      await page.getByRole('tab', { name: 'Terminal 2', exact: true }).click()
      await page.getByRole('button', { name: 'Close terminal', exact: true }).click()
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect.poll(async () => (await readdir(archive)).includes(terminalHistoryKey(workspace, secondTab) + '.json')).toBe(false)
      await app!.close(); app = undefined
      const invalid = JSON.parse(await readFile(firstFile, 'utf8')); invalid.record.path = 'relative-directory'
      await writeFile(firstFile, JSON.stringify(invalid))
      page = await launch()
      expect(await initialCwd(page, await idOf(page))).toBe(workspace)
      expect((await readdir(archive)).some(name => name.includes('.bak.'))).toBe(true)
      expect((await page.evaluate(id => window.rove.terminal.capture(id), await idOf(page))).text).toContain('independent-output')
      expect(errors).toEqual([])
      passed = true
    } catch (error) {
      const page = app?.windows()[0]
      if (page && !page.isClosed()) {
        await mkdir(artifacts, { recursive: true })
        await page.screenshot({ path: join(artifacts, `failure${suffix}.png`) })
        await writeFile(join(artifacts, `failure${suffix}.json`), JSON.stringify(await page.evaluate(() => window.rove.terminal.list()).catch(String), null, 2))
      }
      throw error
    } finally {
      try { await app?.close() } finally {
        await registry?.close()
        if (passed) await rm(root, { recursive: true, force: true })
        else { await mkdir(artifacts, { recursive: true }); await writeFile(join(artifacts, `fixture${suffix}.txt`), root + '\n') }
      }
    }
  })
}
