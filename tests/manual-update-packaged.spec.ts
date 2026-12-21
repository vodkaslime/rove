import { test, expect } from '@playwright/test'
import { join, resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { attachmentFixture } from './attachment-scenarios.js'

test('a manual-download release explains updates without disturbing the current terminal or draft', async () => {
  if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('Select the packaged manual-download application')
  let requests = 0
  const f = await attachmentFixture(true, (_, response) => { requests++; response.writeHead(500).end() }, resolve(process.env.ROVE_TEST_EXECUTABLE))
  try {
    const page = await f.launch()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const id = (await page.evaluate(() => window.rove.terminal.list()))[0]!.id
    const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
    await input.fill('Keep this work while checking for a new release.')
    await f.app.evaluate(({ dialog, Menu }) => {
      dialog.showMessageBox = async options => {
        ;(globalThis as unknown as { manualUpdateDialog: unknown }).manualUpdateDialog = options
        return { response: 0, checkboxChecked: false }
      }
      Menu.getApplicationMenu()!.getMenuItemById('rove-check-updates')!.click()
    })
    const prompt = () => f.app.evaluate(() => (globalThis as unknown as { manualUpdateDialog?: { type: string; message: string } }).manualUpdateDialog)
    await expect.poll(prompt).toMatchObject({ type: 'info', message: 'This build has no automatic update source. Install a newer Rove release manually.' })
    expect((await page.evaluate(() => window.rove.terminal.list()))[0]!.id).toBe(id)
    await expect(input).toHaveText('Keep this work while checking for a new release.')
    await page.evaluate(id => window.rove.terminal.write(id, 'printf "manual-update-%s\\n" ready\n'), id)
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain('manual-update-ready')
    expect(requests).toBe(0)
    const artifacts = process.env.ROVE_TEST_DESKTOP_UPDATE_ARTIFACTS ?? '.artifacts/manual-update'
    await mkdir(artifacts, { recursive: true })
    await writeFile(join(artifacts, 'manual-update.json'), JSON.stringify(await prompt(), null, 2) + '\n')
    await page.screenshot({ path: join(artifacts, 'manual-update.png') })
  } finally { await f.close() }
})
