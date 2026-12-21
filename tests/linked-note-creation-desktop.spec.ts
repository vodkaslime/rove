import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('new linked notes use exact local destinations, native suggestions, autosave, undo and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-linked-creation-desktop-')), profile = join(root, '.profile')
  const evidence = test.info().outputPath('evidence'), settings = join(profile, 'settings.json')
  await mkdir(profile); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'Notes/Imported'), { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native source', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-15T00:00:00.000Z', blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'A useful reference: ', styles: {} }] }], tags: [], properties: {} }
  const original = '\ufeff--- \t\r\n... \n# Source\r\n\n[[./Future|Future alias]]\r\n\n[Create nested note](nested/New%20idea.md)\n\n[[./Later|Later]]\n\n'
  await writeFile(join(root, 'Notes/native.rove.json'), JSON.stringify(native)); await writeFile(join(root, 'Notes/Imported/source.md'), original)
  await writeFile(join(root, 'Notes/Future.md'), '# Unrelated future\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, succeeded = false
  const errors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const content = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const title = () => shell().getByRole('textbox', { name: 'Document title', exact: true })
  const choose = async (name: string) => {
    await shell().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
  }
  const launch = async (first = false) => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
  }
  try {
    await launch(true); await expect(title()).toHaveValue('Native source')
    const body = () => shell().locator('[data-id="body"] .bn-inline-content').first()
    await body().click(); await page.keyboard.press('End'); await page.keyboard.type('[[Fresh native')
    await expect(page.locator('.bn-suggestion-menu [role=option]').first()).toContainText('Create note: Fresh native')
    await page.screenshot({ path: join(evidence, '01-native-creation.png') })
    await page.keyboard.press('Enter')
    const nativeLink = () => shell().locator('[data-id="body"] a')
    await expect(nativeLink()).toHaveText('Fresh native'); const href = await nativeLink().getAttribute('href')
    await expect.poll(async () => (await readFile(join(root, 'Notes/native.rove.json'), 'utf8')).includes(href!)).toBe(true)
    const linked = (await readdir(join(root, 'Notes'))).find(path => path.endsWith('.rove.json') && path !== 'native.rove.json')!
    expect(JSON.parse(await readFile(join(root, 'Notes', linked), 'utf8')).title).toBe('Fresh native')
    await title().click(); await nativeLink().click(); await expect(title()).toHaveValue('Fresh native')
    await choose('Native source'); await expect(nativeLink()).toHaveText('Fresh native')
    await body().click(); await page.keyboard.press('Control+z'); await expect(nativeLink()).toHaveCount(0)
    expect(JSON.parse(await readFile(join(root, 'Notes', linked), 'utf8')).title).toBe('Fresh native')
    await page.keyboard.press('Control+Shift+z'); await expect(nativeLink()).toHaveText('Fresh native')
    await choose('source.md'); await expect(content()).toContainText('# Source')
    await shell().locator('[data-markdown-wiki="./Future"]').hover()
    const preview = page.getByRole('region', { name: 'Linked document', exact: true })
    await expect(preview).toContainText('Notes/Imported/Future.md')
    await preview.getByRole('button', { name: 'Create and open note', exact: true }).click()
    await expect(shell().getByRole('tab', { name: 'Future.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    await content().press('Control+End'); await page.keyboard.type('A local future.')
    await expect.poll(() => readFile(join(root, 'Notes/Imported/Future.md'), 'utf8')).toBe('A local future.')
    await content().press('Control+z'); await expect.poll(() => readFile(join(root, 'Notes/Imported/Future.md'), 'utf8')).toBe('')
    await content().press('Control+Shift+z'); await expect.poll(() => readFile(join(root, 'Notes/Imported/Future.md'), 'utf8')).toBe('A local future.')
    await choose('source.md'); expect(await readFile(join(root, 'Notes/Imported/source.md'), 'utf8')).toBe(original)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await content().press('Control+Home'); await content().press('ArrowDown'); await content().press('ArrowDown'); await content().press('ArrowDown'); await content().press('ArrowDown'); await content().press('ArrowDown'); await content().press('ArrowDown'); await content().press('ArrowRight')
    await content().press('Control+Enter')
    const prompt = () => shell().locator('[data-document-link-error]')
    await expect(prompt()).toContainText('Notes/Imported/nested/New idea.md')
    await page.screenshot({ path: join(evidence, '02-keyboard-creation.png') })
    await prompt().getByRole('button', { name: 'Create and open note', exact: true }).click()
    await expect(shell().getByRole('tab', { name: 'New idea.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    expect(await readFile(join(root, 'Notes/Imported/nested/New idea.md'), 'utf8')).toBe('')
    await choose('source.md'); await content().press('Control+End'); await page.keyboard.type('[[./From completion')
    await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('Create and open note')
    await page.keyboard.press('Enter'); await expect(shell().getByRole('tab', { name: 'From completion.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect.poll(() => readFile(join(root, 'Notes/Imported/source.md'), 'utf8')).toBe(original + '[[./From completion]]')
    await app!.close(); app = undefined; await launch()
    await choose('Notes/Imported/Future.md'); await expect(content()).toContainText('A local future.')
    await choose('source.md'); await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await shell().locator('[data-markdown-wiki="./Later"]').click({ modifiers: ['Control'] })
    await expect(prompt()).toContainText('Notes/Imported/Later.md')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const win = await app!.browserWindow(page); await win.evaluate(window => { window.setMinimumSize(520, 640); window.setSize(620, 850) })
    const localized = page.locator('[data-document-link-error]')
    await expect(localized.getByRole('button', { name: zh['Create and open note'], exact: true })).toBeVisible()
    await expect.poll(() => localized.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '03-chinese-light-creation.png') })
    await localized.getByRole('button', { name: zh['Create and open note'], exact: true }).click()
    await expect.poll(() => readFile(join(root, 'Notes/Imported/Later.md'), 'utf8').catch(() => null)).toBe('')
    expect(await readFile(join(root, 'Notes/Future.md'), 'utf8')).toBe('# Unrelated future\n')
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, nativeHref: href }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
