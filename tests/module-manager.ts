import { expect, type Page } from '@playwright/test'

/** Follow the visible Modules entry when a scenario needs source or lifecycle controls. */
export async function openModules(page: Page) {
  const button = page.getByRole('button', { name: 'Modules', exact: true })
  await expect(button).toBeVisible({ timeout: 60000 })
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click()
  await expect(page.getByRole('region', { name: 'Workspace modules', exact: true })).toBeVisible()
}

/** Select a capability in the application library; its instances remain in Workspace. */
export async function selectModule(page: Page, name: string) {
  await openModules(page)
  const library = page.getByRole('navigation', { name: 'Choose a module', exact: true })
  await library.getByRole('button').filter({ has: page.getByText(name, { exact: true }) }).click()
}
export async function returnToWorkspace(page: Page) {
  await page.getByRole('navigation', { name: 'Application', exact: true }).getByRole('button', { name: 'Workspace', exact: true }).click()
}

/** Current library groups management actions; retained release carriers show buttons. */
export async function libraryAction(page: Page, action: string) {
  const menu = page.getByRole('button', { name: 'Library actions', exact: true })
  if (await menu.count()) {
    await menu.click()
    await page.getByRole('menuitem', { name: action, exact: true }).click()
  } else await page.getByRole('button', { name: action, exact: true }).click()
}
