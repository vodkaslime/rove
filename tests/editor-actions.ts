import { expect, type Page } from '@playwright/test'

/** Use the visible navigation entry points, including compact editor panes. */
export async function documentLibrary(page: Page) {
  const editor = page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const library = editor.getByRole('navigation', { name: 'Document library', exact: true })
  if (!(await library.isVisible())) await editor.getByRole('button', { name: 'Toggle document library', exact: true }).click()
  await expect(library).toBeVisible()
  return library
}

export async function libraryFilters(page: Page) {
  const library = await documentLibrary(page)
  const toggle = library.getByRole('button', { name: 'Search filters', exact: true })
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
  return library
}

export async function libraryAction(page: Page, name: string) {
  const library = await documentLibrary(page)
  await library.getByLabel('Document library actions', { exact: true }).click()
  await library.getByRole('button', { name, exact: true }).click()
}

/** File paths are contextual controls; writing keeps one compact navigation row. */
export async function openSourceFile(page: Page, path: string) {
  const editor = page.getByRole('region', { name: 'Text editor', exact: true })
  const browser = editor.getByRole('complementary', { name: 'Browse files', exact: true })
  if (!(await browser.isVisible())) {
    const action = editor.getByRole('button', { name: 'Browse files', exact: true })
    if (!(await action.isVisible())) await editor.getByLabel('Editor actions', { exact: true }).click()
    await action.click()
  }
  await browser.getByLabel('File path', { exact: true }).fill(path)
  await browser.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(browser).toHaveCount(0)
}

export async function saveSourceAs(page: Page, path: string) {
  await page.getByRole('region', { name: 'Text editor', exact: true }).getByRole('textbox', { name: 'Editor text', exact: true }).press('Control+Shift+s')
  const dialog = page.getByRole('dialog', { name: 'Save as…', exact: true })
  await dialog.getByRole('button', { name: 'Workspace root', exact: true }).click()
  const parts = path.split('/'), filename = parts.pop()!
  for (const folder of parts) await dialog.getByRole('list', { name: 'Files', exact: true }).getByRole('button', { name: folder, exact: true }).click()
  await dialog.getByLabel('File name', { exact: true }).fill(filename)
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
}
