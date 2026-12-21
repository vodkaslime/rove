import { test, expect, _electron as electron, type Locator, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { planningFixture, planningReply } from './planning-fixture.js'
const require = createRequire(resolve('apps/desktop/package.json'))

async function launch(endpoint?: string) {
  const root = await mkdtemp(join(tmpdir(), 'rove-ui-content-'))
  const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: endpoint ? 'content-fixture' : '', ROVE_BASE_URL: endpoint ?? '', ROVE_API_KEY: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_RUNTIME_DIR', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID']) delete env[key]
  const app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
  const page = await app.firstWindow()
  await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  return { app, page, async close() { try { await app.close() } finally { await rm(root, { recursive: true, force: true }) } } }
}
async function contained(page: Page, dialog: Locator) {
  for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i < 24; i++) {
    await page.keyboard.press(key)
    expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true)
  }
}

test('original dialogs retain keyboard focus, preserve IME and close nested layers in order', async () => {
  test.setTimeout(90_000)
  const f = await launch(), { page, app } = f
  try {
    const settingsTrigger = page.getByRole('button', { name: 'Settings', exact: true })
    await settingsTrigger.click()
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await contained(page, settings)
    await settings.getByRole('button', { name: 'Compact', exact: true }).click()
    await expect(settings.getByRole('menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(settings.getByRole('menu')).toHaveCount(0)
    await expect(settings).toBeVisible()
    await expect(settings.getByRole('button', { name: 'Compact', exact: true })).toBeFocused()
    await settings.getByRole('button', { name: 'Agent presets', exact: true }).click()
    const viewTrigger = settings.getByRole('button', { name: 'View: Workspace', exact: true })
    await viewTrigger.click()
    const view = page.getByRole('dialog', { name: 'View · Workspace', exact: true })
    await expect(view.locator('pre')).toContainText('cordis:rove-module-tools')
    await expect(view.locator('pre')).toHaveCSS('border-radius', '6px')
    expect(await view.locator('pre').evaluate(node => getComputedStyle(node).color))
      .toBe(await view.evaluate(node => getComputedStyle(node).color))
    await contained(page, view)
    await page.evaluate(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })))
    await expect(view).toBeVisible()
    await view.locator('pre').focus()
    await expect(view.locator('pre')).toHaveCSS('outline-width', '1px')
    await page.screenshot({ path: test.info().outputPath('nested-preset-view.png') })
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.setZoomFactor(1.5))
    await contained(page, view)
    expect(await view.getByRole('button', { name: 'Close', exact: true }).last().evaluate(node => {
      const box = node.getBoundingClientRect()
      return box.top >= 0 && box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight
    })).toBe(true)
    const zoomed = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage()).toPNG().toString('base64'))
    await writeFile(test.info().outputPath('nested-preset-view-150.png'), Buffer.from(zoomed, 'base64'))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.setZoomFactor(1))
    await page.keyboard.press('Escape')
    await expect(view).toHaveCount(0)
    await expect(settings).toBeVisible()
    await expect(viewTrigger).toBeFocused()
    // The original Modal stays mounted while closed. Reopening must capture
    // the new trigger, not the now-detached button from its previous content.
    await viewTrigger.click()
    await expect(view).toBeVisible()
    await view.getByRole('button', { name: 'Close', exact: true }).last().click()
    await expect(viewTrigger).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(settings).toHaveCount(0)
    await expect(settingsTrigger).toBeFocused()
    const terminalId = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    await page.reload()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminalId!)
    await settingsTrigger.click()
    await contained(page, settings)
    await page.keyboard.press('Escape')
    await expect(settings).toHaveCount(0)
  } finally { await f.close() }
})

test('wide Agent content and long conversation results stay usable in both themes and narrow windows', async () => {
  test.setTimeout(120_000)
  const model = await planningFixture()
  const code = `const path = "${'long-project-name/'.repeat(15)}result.json";\nconsole.log(path);`
  const answer = `## Build review\n\nA readable result with **important details**, 日本語 and 中文.\n\n\`\`\`typescript\n${code}\n\`\`\`\n\n| Package | Build | Coverage | Duration | Notes |\n| --- | --- | --- | --- | --- |\n| ${'dependency-'.repeat(12)} | Passed | 97% | 12 s | A long row that stays inside its own table scroll area. |\n\n> Keep the working shell intact.\n\n- Inspect the result\n- Continue working\n\nEnd of the review.`
  model.respond((_request, response) => planningReply(response, answer))
  const f = await launch(model.endpoint), { page, app } = f
  try {
    await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Review the build.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    const reply = page.locator('[data-chat-flow-kind="assistant-step"]').last()
    await expect(reply).toContainText('End of the review.')
    const pty = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    const session = (await page.evaluate(() => window.rove.state())).sessionId
    await page.evaluate(id => window.rove.sessions.rename(id, 'Release investigation — ' + 'long project title / '.repeat(14)), session)
    for (const theme of ['Dark', 'Light']) {
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: theme, exact: true }).click()
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      const pre = reply.locator('pre').first()
      await pre.scrollIntoViewIfNeeded()
      expect(await pre.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true)
      expect(await page.locator('.original-conversation [data-conversation-scroll]').evaluate(node => node.scrollWidth <= node.clientWidth + 2)).toBe(true)
      await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async (text: string) => { Object.assign(window, { copiedCode: text }) } }))
      await reply.locator('[data-code-block-banner]').getByRole('button').click()
      expect(await page.evaluate(() => (window as unknown as { copiedCode: string }).copiedCode)).toBe(code)
      await page.screenshot({ path: test.info().outputPath(`rich-content-${theme.toLowerCase()}.png`) })
      const table = reply.locator('.md-table-wide')
      expect(await table.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true)
      await table.focus()
      await table.press('ArrowRight')
      await expect(table).toHaveCSS('outline-width', '1px')
      await expect(table).toHaveCSS('box-shadow', 'none')
      await expect.poll(() => table.evaluate(node => node.scrollLeft)).toBeGreaterThan(0)
      await page.screenshot({ path: test.info().outputPath(`wide-table-${theme.toLowerCase()}.png`) })
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(980, 620))
      await page.getByRole('button', { name: 'Conversations', exact: true }).click()
      const history = page.getByRole('dialog', { name: 'Conversations', exact: true })
      const row = history.locator(`[data-session-id="${session}"]`)
      await expect(row).toBeVisible()
      const action = row.getByRole('button', { name: /^Actions for / })
      await action.click()
      await expect(history.getByRole('menuitem', { name: 'Rename', exact: true })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(history).toBeVisible()
      await expect(action).toBeFocused()
      await action.click()
      await history.getByRole('menuitem', { name: 'Rename', exact: true }).click()
      await history.getByRole('textbox', { name: 'Conversation title', exact: true }).fill('Release investigation — ' + 'long project title / '.repeat(14))
      await history.getByRole('button', { name: 'Save title', exact: true }).click()
      await expect(action).toBeVisible()
      expect(await history.evaluate(node => node.scrollWidth <= node.clientWidth + 2)).toBe(true)
      await page.screenshot({ path: test.info().outputPath(`history-${theme.toLowerCase()}.png`) })
      await history.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', pty!)
    }
  } finally { try { await f.close() } finally { await model.close() } }
})
