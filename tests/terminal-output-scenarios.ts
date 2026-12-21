import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { registryFixture } from './registry-fixture.js'
import { terminalHistoryKey } from '../apps/desktop/electron/terminal-history.js'

const require = createRequire(resolve('apps/desktop/package.json'))
async function command(page: Page, id: string, text: string, marker: string) {
  await page.evaluate(({ id, text }) => window.rove.terminal.write(id, text + '\n'), { id, text })
  await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain(marker)
}

export function terminalOutputScenario(managed: boolean) {
  test('saved terminal output survives reload and restart, retries failed writes and can be disabled without replaying commands', async () => {
    test.skip(process.platform === 'win32', 'The real PTY fixture uses Bash')
    test.setTimeout(managed ? 180000 : 100000)
    const root = await mkdtemp(join(tmpdir(), 'rove-terminal-output-'))
    const workspace = join(root, 'workspace'), userData = join(root, 'profile')
    await mkdir(workspace)
    const registry = managed ? await registryFixture(root) : undefined
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_SETTINGS_PATH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${userData}`, resolve('apps/desktop')], env })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      return page
    }
    const first = (page: Page) => page.getByRole('region', { name: 'Terminal 1 terminal', exact: true })
    const idOf = async (page: Page) => (await first(page).getAttribute('data-terminal-id'))!
    const archive = join(userData, 'application-data/storage/rove_terminal_output/terminals')
    try {
      let page = await launch(), id = await idOf(page)
      const tab = (await first(page).getAttribute('data-terminal-tab'))!
      const file = join(archive, terminalHistoryKey(workspace, tab) + '.json')
      await command(page, id, 'stty -echo; printf "\\033[2J\\033[3J\\033[Hready-to-record\\n"', 'ready-to-record')
      await command(page, id, 'export ROVE_HISTORY_ENV=old; printf x >> execution-count; printf "\\033[32mSaved 中文 😀\\033[0m\\n"', 'Saved 中文 😀')
      await page.getByRole('button', { name: '+ New terminal', exact: true }).click()
      const second = page.getByRole('region', { name: 'Terminal 2 terminal', exact: true })
      await expect(second).toHaveAttribute('data-phase', 'ready')
      const secondId = (await second.getAttribute('data-terminal-id'))!, secondTab = (await second.getAttribute('data-terminal-tab'))!
      await command(page, secondId, 'printf "second-tab-only\\n"', 'second-tab-only')
      await page.getByRole('tab', { name: 'Terminal 1', exact: true }).click()
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      await expect.poll(async () => JSON.parse(await readFile(file, 'utf8')).record.data).toContain('Saved 中文 😀')
      // Output arriving after Save layout is checkpointed without another layout mutation.
      await command(page, id, 'printf "after-save-checkpoint\\n"', 'after-save-checkpoint')
      await expect.poll(async () => JSON.parse(await readFile(file, 'utf8')).record.data, { timeout: 12000 }).toContain('after-save-checkpoint')
      const commandsBeforeReload = await page.evaluate(id => window.rove.terminal.commands(id), id)
      expect(commandsBeforeReload.length).toBeGreaterThan(0)
      await page.reload()
      await expect(first(page)).toHaveAttribute('data-phase', 'ready')
      const afterReload = await idOf(page)
      expect(afterReload).toBe(id)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, afterReload)).toContain('after-save-checkpoint')
      await page.getByRole('tab', { name: 'Terminal 2', exact: true }).click()
      const secondRestored = (await page.getByRole('region', { name: 'Terminal 2 terminal', exact: true }).getAttribute('data-terminal-id'))!
      expect(secondRestored).toBe(secondId)
      const secondScreen = (await page.evaluate(id => window.rove.terminal.capture(id), secondRestored)).text
      expect(secondScreen).toContain('second-tab-only')
      expect(secondScreen).not.toContain('Saved 中文')
      await page.getByRole('button', { name: 'Close terminal', exact: true }).click()
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      await expect.poll(async () => (await readdir(archive)).includes(terminalHistoryKey(workspace, secondTab) + '.json')).toBe(false)
      await command(page, afterReload, 'printf "retained-env-%s-end\\n" "${ROVE_HISTORY_ENV-unset}"', 'retained-env-old-end')
      expect(await readFile(join(workspace, 'execution-count'), 'utf8')).toBe('x')
      expect(await page.evaluate(id => window.rove.terminal.commands(id), afterReload)).toEqual(expect.arrayContaining(commandsBeforeReload))
      await app!.close(); app = undefined
      page = await launch(); id = await idOf(page)
      expect(id).not.toBe(afterReload)
      await command(page, id, 'printf "new-env-%s-end\\n" "${ROVE_HISTORY_ENV-unset}"', 'new-env-unset-end')
      const restartedCommands = await page.evaluate(async id => (await window.rove.terminal.commands(id)).map(command => command.id), id)
      for (const command of commandsBeforeReload) expect(restartedCommands).not.toContain(command.id)
      expect(await readFile(join(workspace, 'execution-count'), 'utf8')).toBe('x')
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain('Saved 中文')
      await expect(first(page).locator('.xterm-rows')).toContainText('A new shell starts below')
      await first(page).getByRole('button', { name: 'Find', exact: true }).click()
      await first(page).getByRole('textbox', { name: 'Find in terminal' }).fill('Saved 中文')
      await expect(first(page).getByRole('search').getByRole('status')).toHaveText('1 of 1 matches')
      await first(page).getByRole('textbox', { name: 'Find in terminal' }).press('Escape')
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-terminal-output${managed ? '-managed' : ''}.png` })
      // A real filesystem failure remains visible and a retry preserves the existing shell.
      await rename(archive, archive + '.backup')
      await writeFile(archive, 'blocked directory')
      await command(page, id, 'printf "retry-output\\n"', 'retry-output')
      await page.evaluate(id => window.rove.terminal.saveOutput(id), id)
      await expect(first(page).getByRole('alert')).toContainText('Terminal output could not be saved')
      await rm(archive); await rename(archive + '.backup', archive)
      await first(page).getByRole('button', { name: 'Retry saving terminal history', exact: true }).click()
      await expect(first(page).getByRole('alert')).toHaveCount(0)
      expect(await idOf(page)).toBe(id)
      await expect.poll(async () => JSON.parse(await readFile(file, 'utf8')).record.data).toContain('retry-output')
      await app!.close(); app = undefined
      // The original per-record domain backs up an invalid record and opens a usable shell.
      const invalid = JSON.parse(await readFile(file, 'utf8')); invalid.record.cols = 0
      await writeFile(file, JSON.stringify(invalid))
      page = await launch(); id = await idOf(page)
      expect((await page.evaluate(id => window.rove.terminal.capture(id), id)).text).not.toContain('retry-output')
      expect((await readdir(archive)).some(name => name.includes('.bak.'))).toBe(true)
      await command(page, id, 'printf "new-output-after-recovery\\n"', 'new-output-after-recovery')
      await page.evaluate(id => window.rove.terminal.saveOutput(id), id)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
      await settings.getByLabel('Restore output in saved terminal layouts', { exact: true }).uncheck()
      await settings.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
      await expect(settings.getByRole('status')).toContainText('Terminal settings saved.')
      await expect.poll(async () => (await readdir(archive)).includes(terminalHistoryKey(workspace, tab) + '.json')).toBe(false)
      await app!.close(); app = undefined
      page = await launch(); id = await idOf(page)
      expect((await page.evaluate(id => window.rove.terminal.capture(id), id)).text).not.toContain('new-output-after-recovery')
      expect(await readFile(join(workspace, 'execution-count'), 'utf8')).toBe('x')
      expect(errors).toEqual([])
    } catch (error) {
      const page = app?.windows()[0]
      if (page && !page.isClosed()) {
        await mkdir('.artifacts/terminal-output', { recursive: true })
        const captures = await page.evaluate(async () => ({ screen: document.querySelector('.xterm-rows')?.textContent,
          captures: await Promise.all((await window.rove.terminal.list()).map(row => window.rove.terminal.capture(row.id))) })).catch(String)
        await writeFile('.artifacts/terminal-output/failure.json', JSON.stringify(captures, null, 2))
        await page.screenshot({ path: '.artifacts/terminal-output/failure.png' })
      }
      throw error
    } finally {
      try { await app?.close() } finally { await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
