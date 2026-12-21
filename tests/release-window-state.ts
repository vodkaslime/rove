import { expect, type Page } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'

/** Retain a second project's actual work before an update or ordinary restart. */
export async function retainUpgradeWindow(from: Page, workspace: string) {
  await mkdir(workspace)
  const opened = from.context().waitForEvent('page')
  await from.evaluate(path => window.rove.workspaces.openWindow(path), workspace)
  const page = await opened
  await waitForNativeStartup(page, 60000)
  await expect(page.locator('.workspace-chip')).toHaveText(workspace)
  await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  const sessionId = (await page.evaluate(() => window.rove.state())).sessionId
  const draft = 'Keep the second project draft through the application update.'
  await page.getByRole('textbox', { name: 'Message to agent' }).fill(draft)
  await page.evaluate(description => window.rove.modules.create({ name: 'upgrade-window-note', description, template: 'note' }), workspace)
  await expect(page.getByRole('region', { name: 'upgrade-window-note view', exact: true })).toContainText(workspace)
  const module = await page.evaluate(() => window.rove.modules.inspect('upgrade-window-note'))
  const terminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
  const proof = join(workspace, 'before-update.pid')
  await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), {
    id: terminal, command: `printf '%s' "$$" > '${proof.replaceAll("'", "'\\''")}'\n`,
  })
  await expect.poll(() => readFile(proof, 'utf8').catch(() => '')).not.toBe('')
  const pid = Number(await readFile(proof, 'utf8'))
  await page.getByRole('button', { name: 'Save layout', exact: true }).click()
  await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
  const layout = (await page.evaluate(() => window.rove.layout.read())).layout
  return { workspace, sessionId, draft, module, layout, terminal, pid }
}

/** Locate by native project ownership, independent of startup focus and page order. */
export async function releaseProjectPage(pages: () => Page[], workspace: string) {
  let selected: Page | undefined
  await expect.poll(async () => {
    for (const page of pages()) {
      if (!page.url().startsWith('rove-plugin://app/')) continue
      const current = await page.evaluate(() => window.rove.workspaces.list()).catch(() => undefined)
      if (current?.current === workspace) { selected = page; return true }
    }
    return false
  }, { timeout: 120000 }).toBe(true)
  await waitForNativeStartup(selected!, 120000)
  return selected!
}

/** Verify source, draft and layout retention and a usable fresh shell after restart. */
export async function verifyUpgradeWindow(pages: () => Page[], saved: Awaited<ReturnType<typeof retainUpgradeWindow>>) {
  const page = await releaseProjectPage(pages, saved.workspace)
  await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(saved.sessionId)
  await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveText(saved.draft)
  expect(await page.evaluate(() => window.rove.modules.inspect('upgrade-window-note'))).toEqual(saved.module)
  expect((await page.evaluate(() => window.rove.layout.read())).layout).toBe(saved.layout)
  await page.getByRole('tab', { name: 'upgrade-window-note', exact: true }).click()
  await expect(page.getByRole('region', { name: 'upgrade-window-note view', exact: true })).toContainText(saved.workspace)
  const terminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
  expect(terminal).not.toBe(saved.terminal)
  const proof = join(saved.workspace, `after-update-${crypto.randomUUID()}.txt`)
  await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), {
    id: terminal, command: `pwd > '${proof.replaceAll("'", "'\\''")}'\n`,
  })
  await expect.poll(() => readFile(proof, 'utf8').catch(() => '')).toBe(saved.workspace + '\n')
  return page
}
