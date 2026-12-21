import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { markMarkdownReuse } from '../packages/editor/src/shared/markdown-reuse.js'
import { markdownResources } from '../packages/editor/src/shared/markdown-resources.js'
import { markdownWebCards } from '../packages/editor/src/shared/markdown-web.js'
import { note, paragraph } from './native-document-fixture.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
const require = createRequire(resolve('apps/desktop/package.json'))

test('content insertion keeps requests on cancel, imports local media, reuses both formats and isolates private suggestions', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-content-insertion-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, evidence, join(root, 'docs'), join(root, 'Notes/Fragments')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'docs/writing.md'), original = '\ufeff# Content insertion\r\n\nOriginal paragraph.\r\n\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, original)
  const fragment = markMarkdownReuse('| A | B |\n| --- | --- |\n| One | Two |', 'fragment', 'Reusable table')
  await writeFile(join(root, 'Notes/Fragments/table.md'), fragment)
  const native = { ...note([paragraph('native', 'Native fragment text')]), title: 'Native fragment', reuse: 'fragment' }
  await writeFile(join(root, 'Notes/Fragments/native.rove.json'), JSON.stringify(native))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const errors: string[] = [], pids: number[] = [], disk = () => readFile(path, 'utf8')
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true }), text = () => shell().locator('.cm-content').first()
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const replacement = () => comments().getByRole('textbox', { name: t('Markdown replacement'), exact: true })
  const action = async (key: keyof typeof en) => { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t(key), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true }), open = page.getByRole('button', { name: 'Open view', exact: true })
    if (await enable.isVisible()) { try { await enable.click({ timeout: 3000 }) } catch (error) { if (!await open.isEnabled()) throw error } }
    await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (first) {
      const document = page.getByRole('region', { name: 'Document editor', exact: true })
      await document.getByLabel('Document actions', { exact: true }).click(); await document.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'docs/writing.md')
    }
    first = false; await expect(text()).toBeVisible()
  }
  const choose = async (target: Locator, query: string, label: keyof typeof en, append = true) => {
    if (append) { await target.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter') }
    else { await target.press('End'); await target.press('Home'); await target.press('Shift+End') }
    await target.pressSequentially('/' + query)
    const option = page.getByRole('listbox', { name: t('Completions'), exact: true }).getByRole('option').filter({ has: page.locator('.cm-completionLabel').filter({ hasText: new RegExp('^' + t(label) + '$') }) })
    await expect(option).toBeVisible(); await option.click()
  }
  const reuse = async (name: string) => {
    const dialog = page.getByRole('dialog', { name: t('Insert fragment'), exact: true })
    await dialog.getByRole('searchbox', { name: t('Find reusable content'), exact: true }).fill(name)
    await dialog.getByRole('navigation', { name: t('Fragments'), exact: true }).getByRole('button').filter({ hasText: name }).click()
    return dialog
  }
  const web = async (title: string) => {
    const dialog = page.getByRole('dialog', { name: t('Link card'), exact: true })
    await dialog.getByLabel(t('Web address'), { exact: true }).fill('https://example.com/')
    await dialog.getByLabel(t('Link title'), { exact: true }).fill(title)
    await dialog.getByRole('button', { name: t('Apply link card'), exact: true }).click(); await expect(dialog).toHaveCount(0)
  }
  try {
    await launch(); await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await choose(text(), 'link', 'Insert link')
    let link = page.getByRole('dialog', { name: 'Insert link', exact: true })
    await expect(link.getByLabel('Link text', { exact: true })).toHaveValue('')
    await link.getByRole('button', { name: 'Cancel', exact: true }).click(); await expect.poll(disk).toMatch(/\/link$/)
    await choose(text(), 'link', 'Insert link', false)
    link = page.getByRole('dialog', { name: 'Insert link', exact: true })
    await link.getByLabel('Link text', { exact: true }).fill('External link'); await link.getByLabel('Link destination', { exact: true }).fill('https://example.com/')
    await link.getByRole('button', { name: 'Apply link', exact: true }).click(); await expect.poll(disk).toContain('[External link](<https://example.com/>)')
    await choose(text(), 'web', 'Link card'); await page.getByRole('dialog', { name: 'Link card', exact: true }).getByRole('button', { name: 'Close link card', exact: true }).click()
    await expect.poll(disk).toMatch(/\/web$/); await choose(text(), 'web', 'Link card', false); await expect(text().locator('.cm-line').first()).toContainText('# Content insertion'); await expect.poll(disk).toMatch(/\/web$/); const beforeWeb = await disk(); await web('Main card')
    await expect.poll(async () => markdownWebCards(await disk()).map(card => card.details.title)).toEqual(['Main card'])
    const afterWeb = await disk(); expect(afterWeb.startsWith(original)).toBe(true); expect(afterWeb).not.toMatch(/\/web$/)
    await text().press('Control+z'); await expect.poll(disk).toBe(beforeWeb); await text().press('Control+Shift+z'); await expect.poll(disk).toBe(afterWeb)
    await choose(text(), 'fragment', 'Insert fragment'); let picker = await reuse('Reusable table')
    await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click(); await expect.poll(disk).toMatch(/\/fragment$/)
    await choose(text(), 'fragment', 'Insert fragment', false); picker = await reuse('Reusable table')
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker).toHaveCount(0)
    await expect.poll(disk).toMatch(/\| One \| Two \|\r\n\r\n$/)
    await expect(text()).toBeFocused(); await page.keyboard.insertText('After table'); await expect.poll(disk).toContain('| One | Two |\r\n\r\nAfter table')
    const chooser = page.waitForEvent('filechooser'); await choose(text(), 'image', 'Insert attachments')
    await (await chooser).setFiles([{ name: 'picture.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="48"><rect width="96" height="48" fill="#36b5a3"/></svg>') }, { name: 'readme.txt', mimeType: 'text/plain', buffer: Buffer.from('Exact attachment bytes') }])
    await expect.poll(async () => markdownResources('docs/writing.md', await disk()).map(item => item.name)).toEqual(['picture.svg', 'readme.txt'])
    const saved = await disk(); expect(saved.startsWith(original)).toBe(true); expect(saved).not.toMatch(/^\/(?:link|web|fragment|image)$/m)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live'); await text().press('Control+Home')
    await expect(shell().locator('[data-markdown-table]')).toHaveCount(1); await expect(shell().locator('[data-markdown-web-card]')).toHaveCount(1)
    await expect.poll(() => shell().locator('[data-markdown-embed] img').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(96)
    await page.screenshot({ path: join(evidence, '01-main-content.png') })
    await app!.close(); app = undefined; await launch(); expect(await disk()).toBe(saved)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source'); await text().press('Control+Home'); await text().press('Control+f')
    const find = shell().getByRole('textbox', { name: 'Find', exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
    await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
    await comments().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source'); await replacement().fill('')
    await choose(replacement(), 'link', 'Insert link', false)
    await expect(comments().getByLabel('Link text', { exact: true })).toHaveValue(''); await comments().getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(replacement()).toHaveText('/link'); await choose(replacement(), 'link', 'Insert link', false)
    await comments().getByLabel('Link text', { exact: true }).fill('Private link'); await comments().getByLabel('Link destination', { exact: true }).fill('https://example.com/private')
    await comments().getByRole('button', { name: 'Apply link', exact: true }).click(); await expect(replacement()).toHaveText('[Private link](<https://example.com/private>)')
    await choose(replacement(), 'web', 'Link card'); await web('Private card'); await expect(replacement()).toContainText('Private card')
    await replacement().press('Control+z'); await expect(replacement()).toContainText('/web'); await replacement().press('Control+Shift+z')
    await choose(replacement(), 'fragment', 'Insert fragment'); picker = await reuse('Reusable table')
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker).toHaveCount(0); await expect(replacement()).toContainText('| One | Two |')
    await choose(replacement(), 'fragment', 'Insert fragment'); picker = await reuse('Native fragment')
    await expect(picker.getByText('Preview as Markdown', { exact: true })).toBeVisible(); await expect(picker.getByRole('list', { name: 'Conversion details', exact: true })).toBeVisible()
    await page.screenshot({ path: join(evidence, '02-private-conversion.png') })
    await writeFile(join(root, 'Notes/Fragments/native.rove.json'), JSON.stringify({ ...native, title: 'Changed source' }))
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker.getByRole('alert')).toContainText('changed')
    await expect(replacement()).toContainText('/fragment'); expect(await disk()).toBe(saved)
    await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click()
    await writeFile(join(root, 'Notes/Fragments/native.rove.json'), JSON.stringify(native))
    await choose(replacement(), 'fragment', 'Insert fragment', false); picker = await reuse('Native fragment')
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker).toHaveCount(0); await expect(replacement()).toContainText('Native fragment text')
    const privateChooser = page.waitForEvent('filechooser'); await choose(replacement(), 'file', 'Insert attachments')
    await (await privateChooser).setFiles([{ name: 'private.txt', mimeType: 'text/plain', buffer: Buffer.from('Private bytes') }])
    await expect(replacement()).toContainText('[private.txt]'); await expect(replacement()).not.toContainText('/file'); expect(await disk()).toBe(saved)
    await page.screenshot({ path: join(evidence, '03-private-content.png') })
    await app!.close(); app = undefined; await launch(); if (!await comments().isVisible()) await action('Document comments')
    await comments().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source')
    await expect(replacement()).toContainText('Private card'); await expect(replacement()).toContainText('Native fragment text'); await expect(replacement()).toContainText('[private.txt]'); expect(await disk()).toBe(saved)
    const configured = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...configured, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await choose(replacement(), '片段', 'Insert fragment'); picker = await reuse('Reusable table')
    await expect(picker).toBeVisible(); await page.screenshot({ path: join(evidence, '04-chinese-fragment.png') }); await picker.getByRole('button', { name: t('Close reusable content'), exact: true }).click()
    await expect(replacement()).toContainText('/片段'); expect(await disk()).toBe(saved)
    await comments().getByRole('button', { name: t('Close document panel'), exact: true }).click()
    await action('Open in other pane')
    const panes = page.locator('[data-source-pane]'); await expect(panes).toHaveCount(2)
    const right = panes.nth(1).locator('.cm-content').first(), left = panes.nth(0).locator('.cm-content').first()
    const sharedChooser = page.waitForEvent('filechooser'); await choose(right, 'file', 'Insert attachments')
    await expect.poll(disk).toMatch(/\/file$/); const beforeShared = await disk()
    await (await sharedChooser).setFiles({ name: 'shared.txt', mimeType: 'text/plain', buffer: Buffer.from('Shared pane bytes') })
    await expect(left).toContainText('[shared.txt]'); await expect(right).toContainText('[shared.txt]')
    await expect.poll(async () => markdownResources('docs/writing.md', await disk()).map(item => item.name)).toEqual(['picture.svg', 'readme.txt', 'shared.txt'])
    const shared = await disk(); await right.press('Control+z'); await expect.poll(disk).toBe(beforeShared); await expect(left).not.toContainText('[shared.txt]')
    await right.press('Control+Shift+z'); await expect.poll(disk).toBe(shared); await expect(left).toContainText('[shared.txt]')
    await writeFile(join(evidence, 'shared-source.md'), shared)
    expect(await readFile(join(root, 'Notes/Fragments/table.md'), 'utf8')).toBe(fragment)
    expect(errors).toEqual([]); await writeFile(join(evidence, 'saved-source.md'), saved); succeeded = true
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
