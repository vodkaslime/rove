import { test, expect, _electron as electron, type Locator, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))

// Visibility and bounding boxes alone do not detect overflow/paint clipping.
async function reachable(locator: Locator) {
  await expect(locator).toBeVisible()
  await expect.poll(() => locator.evaluate(element => {
    const r = element.getBoundingClientRect()
    return [0.15, 0.5, 0.85].every(x => [0.2, 0.5, 0.8].every(y => {
      const hit = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)
      return !!hit && (element === hit || element.contains(hit))
    }))
  })).toBe(true)
}
async function selectLine(page: Page, content: Locator) {
  await content.click(); await page.waitForTimeout(220); await page.keyboard.press('Home')
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await page.keyboard.press('Shift+End')
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString().length ?? 0)).toBeGreaterThan(0)
}

for (const scenario of ['document', 'markdown', 'menus', 'memos'] as const) test(`${scenario} floating controls escape pane clipping and stay usable at viewport edges`, async () => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-overlay-edges-')), profile = join(root, 'profile')
  await mkdir(profile); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  await writeFile(join(root, 'edges.md'), 'Select this text\n\nAnother line\n')
  await writeFile(join(root, 'Notes/edges.rove.json'), JSON.stringify({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Floating controls', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tags: [], properties: {}, blocks: [
    { id: 'first', type: 'paragraph', content: [{ type: 'text', text: 'Select this text', styles: {} }] },
    ...Array.from({ length: 25 }, (_, i) => ({ id: `line-${i}`, type: 'paragraph', content: [{ type: 'text', text: `Another line ${i}`, styles: {} }] })),
  ] }))
  const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined && !key.startsWith('ROVE_'))) as Record<string, string>
  Object.assign(env, { SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }); delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
  const page = await app.firstWindow(), errors: string[] = []
  page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message))
  let succeeded = false
  try {
    await waitForNativeStartup(page)
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await app.browserWindow(page).then(win => win.evaluate(win => { win.setMinimumSize(360, 400); win.setContentSize(760, 620) }))
    await selectModule(page, scenario === 'memos' ? 'Memos' : 'Text editor')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (scenario === 'document') {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await selectLine(page, native.locator('[data-id="first"] .bn-inline-content').first())
      const floating = page.locator('.bn-formatting-toolbar')
      await expect(floating).toBeVisible()
      await expect.poll(() => floating.locator('button:visible').count()).toBeGreaterThan(5)
      await page.screenshot({ path: test.info().outputPath('document-edge.png') })
      for (const button of await floating.locator('button:visible').all()) await reachable(button)
      await app.browserWindow(page).then(win => win.evaluate(win => win.setContentSize(520, 620)))
      await selectLine(page, native.locator('[data-id="first"] .bn-inline-content').first())
      await expect(floating).toBeVisible()
      await expect.poll(() => floating.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
      for (const button of await floating.locator('button:visible').all()) await reachable(button)
      await page.screenshot({ path: test.info().outputPath('document-narrow.png') })
      await floating.getByRole('button', { name: 'Bold', exact: true }).click()
      await expect.poll(async () => (await readFile(join(root, 'Notes/edges.rove.json'), 'utf8')).includes('"bold": true')).toBe(true)
      await expect(native.locator('.bn-editor[contenteditable=true]')).toBeFocused()
      await page.keyboard.press('ArrowRight'); await page.keyboard.insertText('!')
      await expect(native.locator('[data-id="first"] .bn-inline-content').first()).toContainText('text!')
      await selectLine(page, native.locator('[data-id="first"] .bn-inline-content').first())
      await floating.getByRole('button', { name: 'Create link', exact: true }).click()
      const url = page.getByPlaceholder('Edit URL', { exact: true })
      await reachable(url); await url.fill('https://example.com/edges'); await url.press('Enter')
      await expect(native.locator('[data-id="first"] a').first()).toHaveAttribute('href', 'https://example.com/edges')
      await expect(native.locator('.bn-editor[contenteditable=true]')).toBeFocused()
      await selectLine(page, native.locator('[data-id="first"] .bn-inline-content').first())
      await floating.getByRole('button', { name: 'Colors', exact: true }).click()
      const palette = page.locator('.bn-color-picker-dropdown')
      await expect(palette).toHaveCSS('opacity', '1')
      const color = page.locator('[data-test="background-color-yellow"]')
      await palette.hover(); await page.mouse.wheel(0, 500)
      await reachable(color); await color.click()
      await expect.poll(async () => JSON.stringify(JSON.parse(await readFile(join(root, 'Notes/edges.rove.json'), 'utf8')).blocks[0])).toContain('"backgroundColor":"yellow"')
      await native.getByRole('textbox', { name: 'Document title', exact: true }).click()
      await expect(floating).toHaveCount(0)
      const preferences = JSON.parse(await readFile(settings, 'utf8'))
      await writeFile(settings, JSON.stringify({ ...preferences, 'ui-theme': { preference: 'light' } }))
      await expect(native.locator('.bn-root[data-color-scheme=light]').first()).toBeVisible()
      await selectLine(page, native.locator('[data-id="first"] .bn-inline-content').first())
      await expect(floating).toBeVisible()
      for (const button of await floating.locator('button:visible').all()) await reachable(button)
      await expect(floating).toHaveCSS('background-color', await page.evaluate(() => {
        const probe = document.createElement('span'); probe.style.backgroundColor = 'var(--dsw-alias-bg-base)'; document.body.append(probe)
        const color = getComputedStyle(probe).backgroundColor; probe.remove(); return color
      }))
      await page.screenshot({ path: test.info().outputPath('document-light.png') })
    } else if (scenario === 'markdown') {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'edges.md')
      const content = page.locator('.cm-content').first(), floating = page.locator('.rove-markdown-format')
      await content.press('Control+Home'); await content.press('Shift+End')
      await expect(floating).toBeVisible()
      await expect(floating.getByRole('button')).toHaveCount(6)
      for (const button of await floating.getByRole('button').all()) await reachable(button)
      await app.browserWindow(page).then(win => win.evaluate(win => win.setContentSize(520, 620)))
      await expect(floating).toBeVisible()
      for (const button of await floating.getByRole('button').all()) await reachable(button)
      await content.press('Alt+F10'); await expect(floating.getByRole('button').first()).toBeFocused()
      await page.keyboard.press('Enter'); await expect(content).toBeFocused()
      await expect.poll(() => readFile(join(root, 'edges.md'), 'utf8')).toContain('**Select this text**')
      await page.screenshot({ path: test.info().outputPath('markdown-narrow.png') })
    } else if (scenario === 'menus') {
      await page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }).click()
      await page.getByRole('menuitem', { name: /^Split down/ }).click()
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click()
      const last = native.getByRole('button', { name: 'Refresh library', exact: true })
      await last.scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath('short-pane-menu.png') })
      await reachable(last)
      await reachable(native.getByLabel('Document actions', { exact: true }))
      await last.focus(); await page.keyboard.press('Escape')
      await expect(last).toBeHidden(); await expect(native.getByLabel('Document actions', { exact: true })).toBeFocused()
      await native.getByLabel('Document actions', { exact: true }).click()
      await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'edges.md')
      const source = page.getByRole('region', { name: 'Text editor', exact: true })
      await source.getByLabel('Editor actions', { exact: true }).click()
      const sourceLast = source.locator('details[open] > div > button').last()
      await sourceLast.scrollIntoViewIfNeeded(); await reachable(sourceLast)
      await reachable(source.getByLabel('Editor actions', { exact: true }))
      await page.screenshot({ path: test.info().outputPath('short-pane-source-menu.png') })
    } else {
      const view = page.locator('.rove-memos')
      await view.getByRole('button', { name: 'New memo', exact: true }).click()
      const composer = view.locator('.memo-composer')
      await composer.getByRole('textbox', { name: /memo text$/i }).fill(Array.from({ length: 12 }, (_, i) => `A thought ${i}`).join('\n'))
      await composer.locator('.memo-reminder-picker > summary').click()
      const popover = composer.locator('.memo-popover-body')
      await page.screenshot({ path: test.info().outputPath('memo-reminder-edge.png') })
      await reachable(popover.getByRole('button', { name: 'Choose date and time…', exact: true }))
      await popover.getByRole('button', { name: 'Choose date and time…', exact: true }).click()
      await reachable(popover.getByRole('button', { name: 'Apply', exact: true }))
      await page.screenshot({ path: test.info().outputPath('memo-custom-reminder.png') })
      await popover.getByLabel('Memo date', { exact: true }).fill('2027-01-08')
      await popover.getByRole('button', { name: 'Apply', exact: true }).click()
      await expect(popover).toBeHidden()
      await composer.getByRole('button', { name: 'Create memo', exact: true }).click()
      const card = view.locator('.memo-card').first()
      await card.hover(); await card.getByLabel('Memo actions', { exact: true }).click()
      await reachable(card.getByRole('button', { name: 'Delete memo', exact: true }))
      await card.getByRole('button', { name: 'Edit memo', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Edit memo', exact: true })
      await dialog.locator('.memo-reminder-picker > summary').click()
      await reachable(dialog.getByRole('button', { name: 'Choose date and time…', exact: true }))
      await dialog.getByRole('button', { name: 'Choose date and time…', exact: true }).click()
      await reachable(dialog.getByRole('button', { name: 'Apply', exact: true }))
      await dialog.getByLabel('Memo date', { exact: true }).focus(); await page.keyboard.press('Escape')
      await expect(dialog).toBeVisible(); await expect(dialog.locator('.memo-popover-body')).toBeHidden()
      await expect(dialog.locator('.memo-reminder-picker > summary')).toBeFocused()
      await page.screenshot({ path: test.info().outputPath('memo-dialog.png') })
    }
    expect(errors).toEqual([]); succeeded = true
  } finally {
    await page.screenshot({ path: test.info().outputPath('final.png') }).catch(() => {})
    await writeFile(test.info().outputPath('final.txt'), await page.locator('body').innerText().catch(() => ''))
    await app.close().catch(() => {})
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
