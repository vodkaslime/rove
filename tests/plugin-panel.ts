import { expect, type Page } from '@playwright/test'

/** Open the original global panel and find the named fixture's live row. */
export async function pluginRow(page: Page, name: string) {
  let id = ''
  await expect.poll(async () => {
    id = (await page.evaluate(() => window.rove.state())).plugins.find(plugin => plugin.name === name)?.pluginId ?? ''
    return id
  }).not.toBe('')
  const badge = page.getByRole('button', { name: 'Cordis plugins', exact: true })
  await expect(badge).toBeVisible()
  if (await badge.getAttribute('aria-expanded') !== 'true') await badge.click()
  const row = page.locator(`[data-cordis-panel] [data-cordis-row="${id}"]`)
  await expect(row).toBeVisible()
  return row
}

export async function pluginAction(page: Page, name: string, action: string, version?: string) {
  const row = await pluginRow(page, name)
  if (version) await row.getByRole('combobox').selectOption(version)
  await row.getByRole('button', { name: action, exact: true }).click()
  if (action === 'Remove') await expect(row).toHaveCount(0)
  const badge = page.getByRole('button', { name: 'Cordis plugins', exact: true })
  // Removing the last plugin removes the badge in the same render as its row.
  // Read presence and expansion together; getAttribute would wait for a retired badge.
  if (await badge.evaluateAll(elements => elements.some(element => element.getAttribute('aria-expanded') === 'true'))) await badge.click()
}
