import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { paneAction, saveWorkspaceLayout } from './workbench-actions.js'

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
const pane = (page: Page, name: string) => page.getByRole('region', { name: `${name} terminal`, exact: true })
async function settings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
  await dialog.getByRole('button', { name: 'Terminal', exact: true }).click()
  return dialog
}

/** Exercise real keyboard input, retained PTYs and xterm's original accessibility manager. */
export function terminalAccessibilityScenarios(managed: boolean, executable?: string) {
  test('terminal keyboard escape preserves application input and returns to the correct pane tab', async () => {
    test.skip(process.platform !== 'linux', 'This raw terminal fixture is qualified on Linux')
    test.setTimeout(managed ? 180000 : 90000)
    const f = await attachmentFixture(managed, (_, response) => response.writeHead(500).end(), executable)
    f.env.SHELL = '/bin/bash'
    const received = join(f.root, 'received'), program = join(f.root, 'keyboard.cjs')
    await writeFile(program, `const fs = require('node:fs');
      process.stdin.setRawMode(true); process.stdin.resume();
      process.stdout.write('\\x1b[?1049hKEYBOARD-READY');
      process.stdin.on('data', bytes => fs.appendFileSync(${JSON.stringify(received)}, bytes));`)
    try {
      const page = await f.launch()
      const first = page.locator('.terminal-session').first(), tab = page.getByRole('tab', { name: 'Terminal 1', exact: true })
      await expect(first).toHaveAttribute('data-phase', 'ready')
      const id = (await first.getAttribute('data-terminal-id'))!
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id, command: `${quote(process.execPath)} ${quote(program)}\n` })
      await expect(first.locator('.xterm-rows')).toContainText('KEYBOARD-READY')
      const input = first.locator('.xterm-helper-textarea')
      await input.focus()
      await page.keyboard.press('Control+Shift+F6')
      await expect(tab).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(input).toBeFocused()
      await expect(input).toHaveAccessibleName('Terminal 1 terminal input')
      await expect(input).toHaveAccessibleDescription(/Ctrl\+Shift\+F6/)
      for (const key of ['Tab', 'Shift+Tab', 'Escape', 'Control+c', 'Control+f']) await page.keyboard.press(key)
      await expect.poll(() => readFile(received, 'utf8').catch(() => '')).toBe('\t\x1b[Z\x1b\x03\x06')
      await expect(input).toBeFocused()
      await page.keyboard.press('Control+Shift+F')
      await expect(first.getByRole('textbox', { name: 'Find in terminal', exact: true })).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(input).toBeFocused()
      await page.keyboard.press('Control+Shift+F6')
      await page.keyboard.press('F2')
      await page.getByRole('textbox', { name: 'Terminal name', exact: true }).fill('Build logs Ω')
      await page.keyboard.press('Enter')
      await expect(input).toBeFocused()
      await expect(input).toHaveAccessibleName('Build logs Ω terminal input')
      await page.keyboard.press('Control+Shift+D')
      const second = pane(page, 'Terminal 2')
      await expect(second).toHaveAttribute('data-phase', 'ready')
      await expect(second.getByRole('textbox', { name: 'Terminal 2 terminal input', exact: true })).toBeFocused()
      await page.keyboard.press('Control+Shift+F6')
      await expect(page.getByRole('tab', { name: 'Terminal 2', exact: true })).toBeFocused()
      await input.focus()
      await page.keyboard.press('Control+Shift+F6')
      await expect(page.getByRole('tab', { name: 'Build logs Ω', exact: true })).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      const project = page.getByRole('button', { name: 'Workspace menu', exact: true })
      if (await project.count()) {
        // Traverse out of the shell using only the keyboard, then reach the
        // relocated shortcut help through the project menu.
        for (let i = 0; i < 12 && !await project.evaluate(element => element === document.activeElement); i++) await page.keyboard.press('Shift+Tab')
        await expect(project).toBeFocused()
        await page.keyboard.press('ArrowDown')
        await expect(page.getByRole('menuitem', { name: /^Open workspace…/ })).toBeFocused()
        await page.keyboard.press('End')
        await expect(page.getByRole('menuitem', { name: 'Terminal shortcuts', exact: true })).toBeFocused()
      } else await expect(page.getByRole('button', { name: 'Terminal shortcuts', exact: true })).toBeFocused()
      await page.keyboard.press('Enter')
      const help = page.getByRole('dialog', { name: 'Terminal shortcuts', exact: true })
      await expect(help).toContainText('Focus the current terminal tab')
      await help.getByRole('button', { name: 'Close terminal dialog' }).click()
      expect(await readFile(received, 'utf8')).toBe('\t\x1b[Z\x1b\x03\x06')
      await expect(first).toHaveAttribute('data-terminal-id', id)
    } finally { await f.close() }
  })

  test('screen reader preference updates retained terminals, survives reload and restart, and resets live', async () => {
    test.skip(process.platform !== 'linux', 'This shell-state workflow is qualified on Linux')
    test.setTimeout(managed ? 180000 : 90000)
    let requests = 0
    const f = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
    f.env.SHELL = '/bin/bash'
    try {
      let page = await f.launch()
      let first = pane(page, 'Terminal 1')
      await expect(first).toHaveAttribute('data-phase', 'ready')
      const id = (await first.getAttribute('data-terminal-id'))!
      await page.evaluate(id => window.rove.terminal.write(id, 'stty -echo; export ROVE_A11Y=retained; printf "\\033[2J\\033[Hprocess-%s\\n" "$$"\n'), id)
      await expect(first.locator('.xterm-rows')).toContainText(/process-\d+/)
      const pid = /process-(\d+)/.exec(await first.locator('.xterm-rows').innerText())![1]!
      await expect(first.locator('.xterm-accessibility')).toHaveCount(0)
      const legacyNew = page.getByRole('button', { name: '+ New terminal', exact: true })
      if (await legacyNew.count()) await legacyNew.click()
      else {
        await page.getByRole('button', { name: 'Add to workspace', exact: true }).first().click()
        await page.getByRole('dialog', { name: 'Add to workspace', exact: true }).getByRole('button', { name: /^New terminal/ }).click()
      }
      const second = pane(page, 'Terminal 2')
      await expect(second).toHaveAttribute('data-phase', 'ready')
      let dialog = await settings(page)
      const checkbox = dialog.getByRole('checkbox', { name: 'Screen reader support', exact: true })
      await expect(checkbox).not.toBeChecked()
      await checkbox.check()
      await dialog.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
      await expect(dialog.getByRole('status')).toContainText('Terminal settings saved.')
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(second.locator('.xterm-accessibility-tree')).toHaveCount(1)
      await page.getByRole('tab', { name: 'Terminal 1', exact: true }).click()
      await expect(first.locator('.xterm-accessibility-tree')).toContainText(`process-${pid}`)
      await page.evaluate(id => window.rove.terminal.write(id, 'printf "accessible-%s-%s\\n" "$ROVE_A11Y" "$$"\n'), id)
      await expect(first.locator('.xterm-accessibility .live-region')).toContainText(`accessible-retained-${pid}`)
      await expect(first.locator('.xterm-accessibility-tree')).toContainText(`accessible-retained-${pid}`)
      await first.locator('.xterm-accessibility-tree [role="listitem"]').first().focus()
      await page.keyboard.press('Control+Shift+F6')
      await expect(page.getByRole('tab', { name: 'Terminal 1', exact: true })).toBeFocused()
      await paneAction(page, 'Terminal 1', 'Split right')
      await expect(pane(page, 'Terminal 3').locator('.xterm-accessibility-tree')).toHaveCount(1)
      await saveWorkspaceLayout(page)
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      await page.reload()
      await expect(first).toHaveAttribute('data-terminal-id', id)
      await expect(first.locator('.xterm-accessibility-tree')).toContainText(`accessible-retained-${pid}`)
      await first.getByRole('textbox', { name: 'Terminal 1 terminal input', exact: true }).focus()
      await page.keyboard.type('printf "typed-%s\\n" "$ROVE_A11Y"')
      await page.keyboard.press('Enter')
      await expect(first.locator('.xterm-accessibility-tree')).toContainText('typed-retained')
      const artifacts = resolve('.artifacts/terminal-accessibility', executable ? 'packaged' : managed ? 'managed' : 'source')
      await mkdir(artifacts, { recursive: true })
      await page.screenshot({ path: join(artifacts, 'retained.png') })
      await f.stop()
      page = await f.launch()
      first = pane(page, 'Terminal 1')
      await expect(first).toHaveAttribute('data-phase', 'ready')
      await expect(first).not.toHaveAttribute('data-terminal-id', id)
      await expect(first.locator('.xterm-accessibility-tree')).toHaveCount(1)
      dialog = await settings(page)
      await expect(dialog.getByRole('checkbox', { name: 'Screen reader support', exact: true })).toBeChecked()
      await page.screenshot({ path: join(artifacts, 'settings.png') })
      await dialog.getByRole('button', { name: 'Restore terminal defaults', exact: true }).click()
      await expect(dialog.getByRole('checkbox', { name: 'Screen reader support', exact: true })).not.toBeChecked()
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(page.locator('.xterm-accessibility')).toHaveCount(0)
      expect(requests).toBe(0)
    } finally { await f.close() }
  })
}
