import { openWorkspacePicker } from './workbench-actions.js'
import { terminalAction } from './workbench-actions.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { nativePickerEnvironment } from './native-picker-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

async function write(page: Page, id: string, command: string, marker: string) {
  await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command + '\n'), { id, command })
  await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain(marker)
}

/** The same visible-shell search/settings journey runs against source and the independently installed Host. */
export function terminalPreferenceScenario(managed: boolean) {
  test('terminal search, live preferences and restart retain the correct buffers and shells', async () => {
    test.skip(process.platform === 'win32', 'This PTY scenario uses Bash and stty')
    test.setTimeout(managed ? 180000 : 90000)
    const root = await mkdtemp(join(tmpdir(), 'rove-terminal-preferences-'))
    const registry = managed ? await registryFixture(root) : undefined
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: '' }
    if (process.platform === 'linux') Object.assign(env, await nativePickerEnvironment(root))
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    const userData = join(root, 'profile')
    let app: ElectronApplication | undefined
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${userData}`, resolve('apps/desktop')], env })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await waitForNativeStartup(page)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      return page
    }
    try {
      let page = await launch()
      let first = page.getByRole('region', { name: 'Terminal 1 terminal', exact: true })
      const id = (await first.getAttribute('data-terminal-id'))!
      await write(page, id, 'stty -echo; export ROVE_PREFERENCE_PROOF=retained; printf "\\033[2J\\033[3J\\033[Hshell-%s\\nRoveNeedle red\\nroveneedle blue\\nRoveNeedles green\\nRoveNeedle gold\\n" "$$"', 'RoveNeedle gold')
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toMatch(/shell-\d+\n/)
      const before = await page.evaluate(id => window.rove.terminal.capture(id), id)
      const pid = /shell-(\d+)/.exec(before.text)![1]!
      await first.locator('.xterm-helper-textarea').focus()
      await terminalAction(page, 'Advanced find', first)
      let search = first.getByRole('search', { name: 'Terminal search' })
      let input = search.getByRole('textbox', { name: 'Find in terminal' })
      await expect(input).toBeFocused()
      await input.fill('RoveNeedle')
      await expect(search.getByRole('status')).toContainText('of 4 matches')
      await search.getByRole('button', { name: 'Match case', exact: true }).click()
      await expect(search.getByRole('status')).toContainText('of 3 matches')
      await search.getByRole('button', { name: 'Match whole word', exact: true }).click()
      await expect(search.getByRole('status')).toContainText('of 2 matches')
      const initialMatch = await search.getByRole('status').textContent()
      await input.press('Enter')
      await expect(search.getByRole('status')).not.toHaveText(initialMatch!)
      await input.press('Shift+Enter')
      await expect(search.getByRole('status')).toHaveText(initialMatch!)
      await search.getByRole('button', { name: 'Use regular expression', exact: true }).click()
      await input.fill('RoveNeedle (red|gold)')
      await expect(search.getByRole('status')).toContainText('of 2 matches')
      await input.fill('[')
      await expect(search.getByRole('status')).toHaveText('Invalid regular expression')
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await input.fill('NoMatchingTerminalOutput')
      await expect(search.getByRole('status')).toHaveText('No matches')
      await search.getByRole('button', { name: 'Use regular expression', exact: true }).click()
      await input.fill('RoveNeedle')
      await write(page, id, 'printf "RoveNeedle live\\n"', 'RoveNeedle live')
      await expect(search.getByRole('status')).toContainText('of 3 matches')
      await input.press('Escape')
      await expect(search).toHaveCount(0)
      await expect(first.locator('.xterm-helper-textarea')).toBeFocused()
      await page.keyboard.press('Control+f')
      await expect(first.getByRole('search')).toHaveCount(0)
      await expect(page.locator('[data-application-search]')).toBeVisible()
      await page.keyboard.press('Escape')

      // A hidden pane keeps its query and real shell while preferences change.
      await terminalAction(page, 'Advanced find', first)
      await expect(input).toHaveValue('RoveNeedle')
      await input.press('Control+Shift+T')
      const second = page.getByRole('region', { name: 'Terminal 2 terminal', exact: true })
      await expect(second).toHaveAttribute('data-phase', 'ready')
      const secondId = (await second.getAttribute('data-terminal-id'))!
      await write(page, secondId, 'stty -echo; printf "\\033[2J\\033[3J\\033[HSecondOnly\\n"', 'SecondOnly')
      await terminalAction(page, 'Advanced find', second)
      await second.getByRole('textbox', { name: 'Find in terminal' }).fill('SecondOnly')
      await expect(second.getByRole('search').getByRole('status')).toHaveText('1 of 1 matches')

      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      let settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
      const colors = !managed || await settings.getByText('Colors', { exact: true }).count() > 0
      if (colors) {
        await settings.getByText('Colors', { exact: true }).click()
        await settings.getByLabel('Terminal background', { exact: true }).fill('#101820')
        await settings.getByLabel('Terminal text', { exact: true }).fill('#e7ebe8')
        await settings.getByLabel('Terminal cursor', { exact: true }).fill('#d7f064')
        await settings.getByText('ANSI palette', { exact: true }).click()
        await settings.getByLabel('Terminal red', { exact: true }).fill('#f07178')
        await settings.getByText('ANSI palette', { exact: true }).click()
      }
      await settings.getByLabel('Terminal font size', { exact: true }).fill('18')
      await settings.getByLabel('Font family', { exact: true }).fill('monospace')
      await settings.getByRole('combobox', { name: 'Cursor style', exact: true }).selectOption('bar')
      await settings.getByLabel('Blink cursor', { exact: true }).uncheck()
      await settings.getByRole('checkbox', { name: 'Screen reader support', exact: true }).check()
      await settings.getByLabel('Scrollback lines', { exact: true }).fill('50')
      await settings.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
      await expect(settings.getByRole('status')).toContainText('Terminal settings saved.')
      await expect.poll(async () => JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8'))['rove-terminal']).toMatchObject({
        fontFamily: 'monospace', fontSize: 18, minimumContrastRatio: 4.5, cursorStyle: 'bar', cursorBlink: false, screenReaderMode: true, scrollback: 50, restoreOutput: true, restoreDirectory: true,
        ...(colors ? { colors: { background: '#101820', foreground: '#e7ebe8', cursor: '#d7f064', red: '#f07178' } } : {}),
      })
      await mkdir(test.info().outputPath(''), { recursive: true })
      await page.screenshot({ path: test.info().outputPath(`rove-terminal-settings${managed ? '-managed' : ''}.png`) })
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(second.locator('.xterm-rows')).toHaveCSS('font-size', '18px')
      if (colors) await expect(second.locator('.xterm-viewport')).toHaveCSS('background-color', 'rgb(16, 24, 32)')
      await expect(second.locator('.xterm-accessibility-tree')).toHaveCount(1)
      await expect(second).toHaveAttribute('data-terminal-id', secondId)
      await page.getByRole('tab', { name: 'Terminal 1', exact: true }).click()
      await expect(first).toHaveAttribute('data-terminal-id', id)
      await expect(first.locator('.xterm-rows')).toHaveCSS('font-size', '18px')
      if (colors) {
        await expect(first.locator('.xterm-viewport')).toHaveCSS('background-color', 'rgb(16, 24, 32)')
        await write(page, id, "printf '\\033[31mROVE_PALETTE_PROOF\\033[0m\\n'", 'ROVE_PALETTE_PROOF')
        await expect(first.locator('.xterm-rows span').filter({ hasText: /^ROVE_PALETTE_PROOF$/ })).toHaveCSS('color', 'rgb(240, 113, 120)')
      }
      await expect(input).toHaveValue('RoveNeedle')
      await expect(search.getByRole('status')).toContainText('of 3 matches')
      await input.press('Escape')
      await write(page, id, 'printf "state-%s-%s\\n" "$ROVE_PREFERENCE_PROOF" "$$"', `state-retained-${pid}`)
      const resized = await page.evaluate(id => window.rove.terminal.capture(id), id)
      expect(resized.cols).toBeLessThan(before.cols)
      await expect.poll(async () => {
        // Closing search schedules another fit. Query the real shell again
        // until its observed geometry agrees with the current display.
        await page.evaluate(id => window.rove.terminal.write(id, 'printf "geometry-"; stty size\n'), id)
        const snapshot = await page.evaluate(id => window.rove.terminal.capture(id), id)
        return snapshot.text.includes(`geometry-${snapshot.rows} ${snapshot.cols}`)
      }).toBe(true)

      // Search includes off-screen retained output, then follows real buffer eviction.
      await write(page, id, 'printf "ScrollbackProof\\n"; for n in {1..90}; do printf "filler-%s\\n" "$n"; done', 'filler-90')
      await terminalAction(page, 'Advanced find', first)
      await input.fill('ScrollbackProof')
      await expect(search.getByRole('status')).toHaveText('No matches')
      await write(page, id, 'printf "RetainedProof\\n"; for n in {1..30}; do printf "recent-%s\\n" "$n"; done', 'recent-30')
      await input.fill('RetainedProof')
      await expect(search.getByRole('status')).toHaveText('1 of 1 matches')
      await page.screenshot({ path: test.info().outputPath(`rove-terminal-search${managed ? '-managed' : ''}.png`) })
      await input.press('Escape')
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
      await settings.getByLabel('Terminal font size', { exact: true }).fill('0')
      await settings.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
      expect(await settings.getByLabel('Terminal font size', { exact: true }).evaluate((input: HTMLInputElement) => input.validity.valid)).toBe(false)
      expect(JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8'))['rove-terminal'].fontSize).toBe(18)
      await settings.getByLabel('Terminal font size', { exact: true }).fill('19')
      const external = JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8'))
      external['rove-terminal'].fontSize = 17
      await writeFile(join(userData, 'terminal-settings.tmp'), JSON.stringify(external))
      await rename(join(userData, 'terminal-settings.tmp'), join(userData, 'settings.json'))
      await expect(settings.getByRole('alert')).toContainText('changed elsewhere')
      await expect(settings.getByLabel('Terminal font size', { exact: true })).toHaveValue('19')
      await expect(settings.getByRole('button', { name: 'Save terminal settings', exact: true })).toBeDisabled()
      await settings.getByRole('button', { name: 'Reload saved settings', exact: true }).click()
      await expect(settings.getByLabel('Terminal font size', { exact: true })).toHaveValue('17')
      await settings.getByLabel('Terminal font size', { exact: true }).fill('18')
      await settings.getByLabel('Scrollback lines', { exact: true }).fill('0')
      await settings.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
      await expect(settings.getByRole('status')).toContainText('Terminal settings saved.')
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      await terminalAction(page, 'Advanced find', first)
      await expect(search.getByRole('status')).toHaveText('No matches')
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), id)).text.includes('RetainedProof')).toBe(false)

      await app!.close()
      page = await launch()
      first = page.getByRole('region', { name: 'Terminal 1 terminal', exact: true })
      await expect(first.locator('.xterm-rows')).toHaveCSS('font-size', '18px')
      await expect(first).not.toHaveAttribute('data-terminal-id', id)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
      await expect(settings.getByLabel('Font family', { exact: true })).toHaveValue('monospace')
      await expect(settings.getByRole('combobox', { name: 'Cursor style', exact: true })).toHaveValue('bar')
      await expect(settings.getByLabel('Blink cursor', { exact: true })).not.toBeChecked()
      await expect(settings.getByRole('checkbox', { name: 'Screen reader support', exact: true })).toBeChecked()
      await expect(settings.getByLabel('Scrollback lines', { exact: true })).toHaveValue('0')
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      const otherWorkspace = join(root, 'another-workspace')
      await mkdir(otherWorkspace)
      if (env.ROVE_TEST_PICKER_FILE) await writeFile(env.ROVE_TEST_PICKER_FILE, JSON.stringify(otherWorkspace))
      await app!.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
        dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false })
      }, otherWorkspace)
      await openWorkspacePicker(page)
      await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
      await expect(page.locator('.workspace-location')).toHaveAttribute('title', otherWorkspace, { timeout: 60000 })
      await expect(first).toHaveAttribute('data-phase', 'ready')
      await expect(first.locator('.xterm-accessibility-tree')).toHaveCount(1)
      await expect(first.locator('.xterm-rows')).toHaveCSS('font-size', '18px')
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
      await expect(settings.getByLabel('Scrollback lines', { exact: true })).toHaveValue('0')
      await settings.getByRole('button', { name: 'Restore terminal defaults', exact: true }).click()
      await expect(settings.getByLabel('Terminal font size', { exact: true })).toHaveValue('13')
      await expect(settings.getByLabel('Scrollback lines', { exact: true })).toHaveValue('10000')
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(first.locator('.xterm-rows')).toHaveCSS('font-size', '13px')
      if (colors) await expect(first.locator('.xterm-viewport')).not.toHaveCSS('background-color', 'rgb(16, 24, 32)')
      await expect(first.locator('.xterm-accessibility')).toHaveCount(0)

      const freshId = (await first.getAttribute('data-terminal-id'))!
      await write(page, freshId, 'stty -echo; printf "\\033[2J\\033[3J\\033[H\\033[?1049h\\033[2J\\033[HAlternateScreenProof\\n"', 'AlternateScreenProof')
      // A fresh shell can echo the command before it processes the screen switch.
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), freshId)).buffer).toBe('alternate')
      await terminalAction(page, 'Advanced find', first)
      search = first.getByRole('search', { name: 'Terminal search' })
      input = search.getByRole('textbox', { name: 'Find in terminal' })
      await input.fill('AlternateScreenProof')
      await expect(search.getByRole('status')).toHaveText('1 of 1 matches')
      await page.evaluate(id => window.rove.terminal.write(id, 'printf "\\033[?1049l"\n'), freshId)
      await expect(search.getByRole('status')).toHaveText('No matches')
      const columns = (await page.evaluate(id => window.rove.terminal.capture(id), freshId)).cols
      await write(page, freshId, `printf '%*s%s\\n' ${columns - 3} '' '跨行查找🙂完成'`, '完成')
      await input.fill('跨行查找🙂完成')
      await expect(search.getByRole('status')).toHaveText('1 of 1 matches')
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'General', exact: true }).click()
      await settings.getByRole('button', { name: 'Dark', exact: true }).click()
      await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
      await page.screenshot({ path: test.info().outputPath(`rove-terminal-settings-dark${managed ? '-managed' : ''}.png`) })
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(search.getByRole('status')).toHaveText('1 of 1 matches')
      await page.screenshot({ path: test.info().outputPath(`rove-terminal-search-dark${managed ? '-managed' : ''}.png`) })
      await input.press('Escape')
      expect(errors).toEqual([])
    } finally {
      try { await app?.close() } finally { await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
