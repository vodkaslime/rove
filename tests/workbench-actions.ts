import { expect, type Locator, type Page } from '@playwright/test'

export async function saveWorkspaceLayout(page: Page) {
  const legacy = page.getByRole('button', { name: 'Save layout', exact: true })
  if (await legacy.count()) { await legacy.click(); return }
  const project = page.getByRole('button', { name: 'Workspace menu', exact: true })
  if (await project.count()) await project.click()
  else await page.getByRole('button', { name: 'Workspace layout', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Save layout', exact: true }).click()
}

/** Current workbench groups project actions; retained carriers open the picker directly. */
export async function openWorkspacePicker(page: Page) {
  // The initial frame can receive its project name while a click is waiting.
  // Let the locator follow either trigger until the application settles.
  await page.getByRole('button', { name: /^(Workspace menu|Open workspace)$/ }).click()
  const open = page.getByRole('menuitem', { name: /^Open workspace…/ })
  await expect(open.or(page.getByRole('dialog', { name: 'Workspaces', exact: true }))).toBeVisible()
  if (await open.count()) await open.click()
}

export async function terminalAction(page: Page, action: string, pane?: Locator) {
  const owner = pane ?? page.locator('.terminal-session:visible').first()
  const legacy = owner.getByRole('button', { name: action, exact: true })
  if (await legacy.count()) { await legacy.click(); return }
  await owner.getByRole('button', { name: /^Terminal actions for / }).click()
  await page.getByRole('menuitem', { name: action, exact: true }).click()
}

export async function agentAction(page: Page, action: string) {
  const legacy = page.getByRole('button', { name: action, exact: true })
  if (await legacy.count()) { await legacy.click(); return }
  await page.getByRole('button', { name: 'Agent options', exact: true }).click()
  await page.getByRole('menuitem', { name: action, exact: true }).click()
}

/** Source groups optional profile controls; retained carriers show them directly. */
export async function revealProfileSection(dialog: Locator, section: 'options' | 'actions' | 'default') {
  const selector = { options: '[data-model-options]', actions: '[data-profile-actions]', default: '.model-default' }[section]
  const disclosure = dialog.locator(`details${selector}`)
  if (await disclosure.count() && !await disclosure.evaluate(element => (element as HTMLDetailsElement).open)) {
    await disclosure.locator(':scope > summary').click()
  }
}

export async function moduleAction(page: Page, module: Locator, action: string) {
  await module.getByRole('button', { name: /^Actions for / }).click()
  await page.getByRole('menuitem', { name: action, exact: true }).click()
}

export async function paneAction(page: Page, paneName: string, action: string) {
  const legacy = page.getByRole('button', { name: action, exact: true })
  if (await legacy.count()) { await legacy.click(); return }
  await page.getByRole('button', { name: `Pane actions for ${paneName}`, exact: true }).click()
  await page.getByRole('menuitem', { name: new RegExp(`^${action}(?:$| )`) }).click()
}

/** Source uses contextual actions; retained release carriers still have row buttons. */
export async function conversationAction(dialog: Locator, id: string, action: 'Rename' | 'Delete') {
  const row = dialog.locator(`[data-session-id="${id}"]`)
  await row.waitFor({ state: 'visible' })
  const trigger = row.getByRole('button', { name: /^Actions for / })
  if (await trigger.count()) {
    await trigger.click()
    await dialog.getByRole('menuitem', { name: action === 'Delete' ? 'Delete…' : action, exact: true }).click()
  } else await row.getByRole('button', { name: new RegExp(`^${action} `) }).click()
}
