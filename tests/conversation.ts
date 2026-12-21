import { expect, type Page, type Locator } from '@playwright/test'

/** Original preset chip before a first turn, or the read-only session-header label. */
export function presetSurface(page: Page) {
  return page.locator('[data-slot="conversation.hero.agentPreset"]:visible, [data-slot="conversation.session.header.actions"]:visible')
}

/** Select through the user-facing flow, which opens the original Client Session. */
export async function selectConversation(page: Page, id: string) {
  await page.getByRole('button', { name: 'Conversations', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Conversations', exact: true })
  await dialog.locator('.session-row').filter({ has: page.getByText(id, { exact: true }) }).locator('.session-select').click()
  await expect(dialog).toBeHidden()
  await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).toBe(id)
}

/** Keep tool-focused scenarios expanded through the original durable preference. */
export async function normalTranscript(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
  await dialog.getByRole('button', { name: 'General', exact: true }).click()
  const compact = dialog.getByRole('button', { name: 'Compact', exact: true })
  if (await compact.count()) {
    await compact.click()
    await page.getByRole('menuitem', { name: 'Normal', exact: true }).click()
  }
  await expect(dialog.getByRole('button', { name: 'Normal', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
}

/** Expand the original ToolRow disclosure without activating its file link. */
export async function expandTool(row: Locator) {
  const disclosure = row.locator('[data-disclosure-row], [data-sample="bash"]').first()
  await expect(disclosure).toBeVisible()
  if (await disclosure.getAttribute('aria-expanded') !== 'true') await disclosure.press('Enter')
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true')
}
