import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { documentLibrary, openSourceFile } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown properties stay compact while original properties, source, search, copy and local saves remain available', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-properties-')), profile = join(root, '.profile')
  const evidence = test.info().outputPath('evidence'), settings = join(profile, 'settings.json')
  await mkdir(profile); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'Notes'))
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff---\r\n# Keep this comment\ntitle: Hidden metadata\r\ntags: [writing]\ncomplex: {nested: [1, true]}\r\n---\n# Body first\r\n\nWrite here.\r\n'
  const path = join(root, 'Notes/writing.md'); await writeFile(path, original)
  const invalid = '---\nkey: [unfinished\n---\n# Recoverable\n'
  const empty = '\ufeff--- \t\r\n... \t\n# Empty properties\r\n'
  const headerOnly = '---\nkey: value\n---'
  await writeFile(join(root, 'Notes/invalid.md'), invalid); await writeFile(join(root, 'Notes/empty.md'), empty)
  await writeFile(join(root, 'Notes/header.md'), headerOnly)
  let app: ElectronApplication | undefined, page!: Page, succeeded = false
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const content = () => editor().locator('.cm-content')
  const entry = () => content().getByRole('button', { name: 'Document properties', exact: true })
  const properties = () => editor().getByRole('complementary', { name: 'Document properties', exact: true })
  const disk = () => readFile(path, 'utf8')
  const launch = async (first = false) => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
  }
  try {
    await launch(true)
    const library = await documentLibrary(page)
    await library.getByRole('button').filter({ has: page.getByText('Notes/writing.md', { exact: true }) }).click()
    await expect(entry()).toBeVisible()
    await expect(content()).not.toContainText('Hidden metadata')
    await expect(editor().locator('.rove-md-heading-1')).toHaveText('# Body first')
    expect(await disk()).toBe(original)
    await page.screenshot({ path: join(evidence, '01-compact-properties.png') })
    await content().press('Enter')
    await expect.poll(disk).toBe(original.replace('# Body first', '\r\n# Body first'))
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await entry().focus(); await page.keyboard.press('Enter')
    await expect(properties()).toBeVisible()
    await properties().getByLabel('Property title', { exact: true }).fill('Updated metadata')
    await expect.poll(disk).toBe(original.replace('Hidden metadata', '"Updated metadata"'))
    await properties().getByRole('button', { name: 'Undo', exact: true }).click(); await expect.poll(disk).toBe(original)
    await properties().getByRole('button', { name: 'Redo', exact: true }).click()
    await expect.poll(disk).toBe(original.replace('Hidden metadata', '"Updated metadata"'))
    await properties().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await expect(entry()).toBeVisible()
    await content().press('Control+f')
    const search = editor().getByRole('textbox', { name: 'Find', exact: true })
    await search.fill('Updated metadata'); await search.press('Enter')
    await expect(editor().locator('.cm-searchMatch-selected')).toHaveText('Updated metadata')
    await search.press('Escape'); await expect(content()).toContainText('title: "Updated metadata"')
    await content().press('Control+End'); await expect(entry()).toBeVisible()
    await content().press('Control+a'); await content().press('Control+c')
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(original.replace('Hidden metadata', '"Updated metadata"'))
    await content().press('ArrowRight'); await content().press('Control+Home')
    await expect(content()).toContainText('title: "Updated metadata"')
    await content().press('Control+End'); await expect(entry()).toBeVisible()
    await entry().click(); await properties().getByRole('button', { name: 'Edit YAML source', exact: true }).first().click()
    await expect(editor().getByLabel('Markdown view', { exact: true })).toHaveValue('source')
    await expect(content()).toContainText('title: "Updated metadata"')
    await content().press('Control+End')
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('live'); await expect(entry()).toBeVisible()
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('reading')
    await expect(entry()).toHaveCount(0); await expect(content()).not.toContainText('Updated metadata')
    await expect(editor().locator('.rove-md-heading-1')).toHaveText('# Body first')
    expect(await disk()).toBe(original.replace('Hidden metadata', '"Updated metadata"'))

    await editor().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await editor().getByLabel('Editor actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Open in other pane', exact: true }).click()
    const first = editor().getByRole('group', { name: 'First editor pane', exact: true })
    const second = editor().getByRole('group', { name: 'Second editor pane', exact: true })
    await second.locator('.cm-content').press('Control+Home')
    await expect(second.locator('.cm-content')).toContainText('title: "Updated metadata"')
    await first.locator('.cm-content').getByRole('button', { name: 'Document properties', exact: true }).click()
    const firstProperties = first.getByRole('complementary', { name: 'Document properties', exact: true })
    await expect(firstProperties).toBeVisible()
    await firstProperties.getByLabel('Property title', { exact: true }).fill('First pane update')
    await expect.poll(disk).toBe(original.replace('Hidden metadata', '"First pane update"'))
    await expect(second.locator('.cm-content')).toContainText('title: "First pane update"')
    await firstProperties.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect.poll(disk).toBe(original.replace('Hidden metadata', '"Updated metadata"'))
    await firstProperties.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await second.getByRole('button', { name: 'Close editor pane', exact: true }).click()
    await expect(content()).toHaveCount(1); await expect(entry()).toBeVisible()
    await app!.close(); app = undefined; await launch()
    await expect(entry()).toBeVisible(); await expect(content()).not.toContainText('Updated metadata')
    expect(await disk()).toBe(original.replace('Hidden metadata', '"Updated metadata"'))
    await entry().click(); await expect(properties().getByLabel('Property title', { exact: true })).toHaveValue('Updated metadata')
    await page.screenshot({ path: join(evidence, '02-compact-property-controls.png') })
    await properties().getByRole('button', { name: 'Close editor panel', exact: true }).click()

    await openSourceFile(page, 'Notes/invalid.md'); await entry().click()
    await expect(properties().getByRole('alert')).toContainText('Frontmatter could not be read safely.')
    await properties().getByRole('button', { name: 'Edit YAML source', exact: true }).click()
    await expect(content()).toContainText('key: [unfinished')
    expect(await readFile(join(root, 'Notes/invalid.md'), 'utf8')).toBe(invalid)
    await openSourceFile(page, 'Notes/header.md')
    await expect(entry()).toHaveCount(0); await expect(content()).toContainText('key: value')
    await content().press('Control+End'); await content().press('Enter'); await expect(entry()).toBeVisible()
    await page.keyboard.insertText('Body after metadata')
    await expect.poll(() => readFile(join(root, 'Notes/header.md'), 'utf8')).toBe(headerOnly + '\nBody after metadata')
    await openSourceFile(page, 'Notes/empty.md'); await expect(entry()).toBeVisible()
    await expect(editor().locator('.rove-md-heading-1')).toHaveText('# Empty properties')
    expect(await readFile(join(root, 'Notes/empty.md'), 'utf8')).toBe(empty)
    await openSourceFile(page, 'Notes/writing.md'); await expect(entry()).toBeVisible()
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const localized = page.getByRole('region', { name: zh['Text editor'], exact: true })
    const translatedEntry = localized.locator('.cm-content').getByRole('button', { name: zh['Document properties'], exact: true })
    await expect(translatedEntry).toBeVisible()
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(780, 800) }))
    await translatedEntry.focus(); await page.keyboard.press('Enter')
    const translatedProperties = localized.getByRole('complementary', { name: zh['Document properties'], exact: true })
    await expect(translatedProperties).toBeVisible()
    await expect.poll(() => translatedProperties.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '03-properties-chinese-light.png') })
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(errors).toEqual([]); succeeded = true
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')) }
    await app?.close().catch(() => {})
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, succeeded, errors }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
