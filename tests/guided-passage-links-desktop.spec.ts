import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('guided links select exact Markdown and native passages through primary files and private drafts', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-guided-links-')), profile = join(root, '.profile'), settings = join(profile, 'settings.json')
  const evidence = test.info().outputPath('evidence'), path = join(root, 'writing.md'), targetPath = 'targets/中文 # %.md'
  await mkdir(profile); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'targets')); await mkdir(join(root, 'Notes'))
  const original = '\ufeff# Writer\r\n\r\nLink **this passage**.\n\nDraft anchor.\r\n'
  const targetOriginal = '# Destination\n\n## Repeated\n\nFirst destination.\n\n## Repeated\n\nSecond destination.\n\nNamed **paragraph**. ^chosen\n'
  const targetChanged = '# Repeated\n\nIntroduced before capture.\n\n' + targetOriginal
  const native = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native destination', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', tags: [], properties: {},
    blocks: [{ id: 'native-heading', type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: 'Overview', styles: {} }], children: [{ id: 'nested-stable', type: 'paragraph', content: [{ type: 'text', text: 'Nested destination', styles: {} }] }] }] }
  const nativeBytes = JSON.stringify(native)
  await writeFile(path, original); await writeFile(join(root, targetPath), targetOriginal); await writeFile(join(root, 'Notes/native.rove.json'), nativeBytes)
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const errors: string[] = [], stages: string[] = [], pids: number[] = []
  const t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const content = () => shell().locator('.cm-content').first(), disk = () => readFile(path, 'utf8')
  const panel = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const privateEditor = () => panel().locator('[data-markdown-suggestion-editor]')
  const replacement = () => privateEditor().getByRole('textbox', { name: t('Markdown replacement'), exact: true })
  const privateText = async () => (await replacement().locator('.cm-line').allTextContents()).join('\n')
  const dialog = () => page.getByRole('dialog', { name: new RegExp('^(' + t('Edit link') + '|' + t('Insert link') + ')$') })
  const privateForm = () => privateEditor().getByRole('form', { name: new RegExp('^(' + t('Edit link') + '|' + t('Insert link') + ')$') })
  const action = async (key: keyof typeof en) => { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t(key), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    const open = page.getByRole('button', { name: 'Open view', exact: true }); await expect(open).toBeEnabled(); await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (first) {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'writing.md')
    }
    first = false
  }
  const find = async (text: string) => {
    await shell().getByLabel(t('Markdown view'), { exact: true }).selectOption('source'); await content().press('Control+Home'); await content().press('Control+f')
    const search = shell().getByRole('textbox', { name: t('Find'), exact: true }); await search.fill(text); await search.press('Enter')
    await expect(shell().locator('.cm-searchMatch-selected')).toHaveText(text); await search.press('Escape')
  }
  const chooseDocument = async (form: Locator, name: string, passage = true) => {
    await form.getByRole('button', { name: t('Choose a document'), exact: true }).click()
    await form.getByLabel(t('Link to'), { exact: true }).selectOption(passage ? 'passage' : 'document')
    const query = form.getByRole('combobox', { name: t('Search documents'), exact: true })
    await query.fill(name); await expect(form.getByRole('listbox', { name: t('Documents'), exact: true }).getByRole('option')).toHaveCount(1)
    await query.press('Enter')
    if (passage) await expect(form.getByRole('combobox', { name: t('Search passages'), exact: true })).toBeFocused()
    else await expect(form.getByLabel(t('Link destination'), { exact: true })).toBeFocused()
  }
  const choosePassage = async (form: Locator, query: string, count = 1, last = false) => {
    const input = form.getByRole('combobox', { name: t('Search passages'), exact: true }); await input.fill(query)
    await expect(form.getByRole('listbox', { name: t('Source passages'), exact: true }).getByRole('option')).toHaveCount(count)
    if (last) await input.press('End')
    await input.press('Enter')
  }
  try {
    await launch(); await find('**this passage**'); await content().press('Control+k')
    await chooseDocument(dialog(), '中文 # %')
    const query = dialog().getByRole('combobox', { name: 'Search passages', exact: true }); await query.fill('Repeated')
    await expect(dialog().getByRole('listbox', { name: 'Source passages', exact: true }).getByRole('option')).toHaveCount(2)
    await query.press('End'); await page.screenshot({ path: join(evidence, '01-primary-passages.png') })
    await writeFile(join(root, targetPath), targetChanged); await query.press('Enter')
    await expect(dialog().getByRole('alert')).toContainText('The source document changed. Choose the passage again.')
    expect(await disk()).toBe(original); await expect(dialog().getByLabel('Link destination', { exact: true })).toHaveValue('')
    await choosePassage(dialog(), 'Repeated', 3, true)
    const href = 'targets/%E4%B8%AD%E6%96%87%20%23%20%25.md#repeated-2'
    await expect(dialog().getByLabel('Link destination', { exact: true })).toHaveValue(href)
    await expect(dialog().getByLabel('Link text', { exact: true })).toHaveValue('this passage')
    await dialog().getByRole('button', { name: 'Apply link', exact: true }).click(); await expect(content()).toBeFocused()
    const linked = original.replace('**this passage**', '[**this passage**](<' + href + '>)')
    await expect.poll(disk).toBe(linked); stages.push('primary-stale-source-and-rich-link')
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(linked)
    await find('this passage'); await content().press('Control+Enter'); await expect(content()).toContainText('Second destination.')
    await page.keyboard.press('End'); await page.keyboard.type(' reached')
    await expect.poll(() => readFile(join(root, targetPath), 'utf8')).toBe(targetChanged.replace('## Repeated\n\nSecond destination.', '## Repeated reached\n\nSecond destination.'))
    await content().press('Control+z'); await expect.poll(() => readFile(join(root, targetPath), 'utf8')).toBe(targetChanged); stages.push('exact-duplicate-heading-navigation')
    await openSourceFile(page, 'writing.md'); await find('Draft anchor.'); await content().press('Control+Alt+m')
    await panel().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
    await privateEditor().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source')
    const privateOriginal = 'Private **reference**.'; await replacement().fill(privateOriginal); await replacement().press('Control+a'); await replacement().press('Control+k')
    await chooseDocument(privateForm(), 'Native destination', false)
    await expect(privateForm().getByLabel('Link destination', { exact: true })).toHaveValue(documentLink({ documentId: native.id }))
    await chooseDocument(privateForm(), 'Native destination'); await choosePassage(privateForm(), 'Nested destination')
    const nativeHref = documentLink({ documentId: native.id, blockId: 'nested-stable' })
    await expect(privateForm().getByLabel('Link destination', { exact: true })).toHaveValue(nativeHref)
    await privateForm().getByRole('button', { name: 'Apply link', exact: true }).click()
    const privateLinked = '[' + privateOriginal + '](<' + nativeHref + '>)'
    await expect.poll(privateText).toBe(privateLinked); await expect(replacement()).toBeFocused(); expect(await disk()).toBe(linked)
    await replacement().press('Control+z'); await expect.poll(privateText).toBe(privateOriginal)
    await replacement().press('Control+Shift+z'); await expect.poll(privateText).toBe(privateLinked)
    await replacement().press('Control+a'); await replacement().press('Control+k'); await chooseDocument(privateForm(), '中文 # %')
    await privateForm().getByRole('combobox', { name: 'Search passages', exact: true }).fill('chosen')
    await expect(privateForm().getByRole('listbox', { name: 'Source passages', exact: true }).getByRole('option')).toHaveCount(1)
    await page.screenshot({ path: join(evidence, '02-private-passages.png') })
    await page.keyboard.press('Escape'); await expect(privateForm().getByRole('combobox', { name: 'Search documents', exact: true })).toBeFocused()
    await page.keyboard.press('Escape'); await expect(privateForm().getByLabel('Link destination', { exact: true })).toBeFocused()
    await page.keyboard.press('Escape'); await expect(privateForm()).toHaveCount(0); await expect(replacement()).toBeFocused()
    expect(await privateText()).toBe(privateLinked); expect(await disk()).toBe(linked); expect(await readFile(join(root, 'Notes/native.rove.json'), 'utf8')).toBe(nativeBytes)
    stages.push('private-picker-cancel-and-isolation')
    await app!.close(); app = undefined; await launch(); if (!await panel().isVisible()) await action('Document comments')
    await privateEditor().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source')
    await expect.poll(privateText).toBe(privateLinked); expect(await disk()).toBe(linked)
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.values(readMarkdownComments(await disk()).threads).length).toBe(1)
    const posted = await disk(); expect(posted.startsWith(linked)).toBe(true)
    await panel().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect.poll(disk).toContain(privateLinked); const accepted = await disk()
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await content().press('Control+z'); await expect.poll(disk).toBe(posted); await content().press('Control+Shift+z'); await expect.poll(disk).toBe(accepted)
    await find('reference'); await content().press('Control+Enter')
    const nativeView = page.getByRole('region', { name: 'Document editor', exact: true })
    await expect(nativeView.getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Native destination')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('[data-id]')?.getAttribute('data-id'))).toBe('nested-stable')
    expect(await readFile(join(root, 'Notes/native.rove.json'), 'utf8')).toBe(nativeBytes); stages.push('private-restart-acceptance-native-navigation')
    await nativeView.getByLabel('Document actions', { exact: true }).click(); await nativeView.getByRole('button', { name: 'Open source editor', exact: true }).click(); await openSourceFile(page, 'writing.md')
    await find('**this passage**'); await content().press('Control+k'); await chooseDocument(dialog(), '中文 # %')
    await dialog().getByRole('combobox', { name: 'Search passages', exact: true }).fill('chosen')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await expect(dialog().getByRole('combobox', { name: t('Search passages'), exact: true })).toHaveValue('chosen')
    await page.screenshot({ path: join(evidence, '03-chinese-passages.png') })
    expect(await dialog().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await choosePassage(dialog(), 'chosen')
    await expect(dialog().getByLabel(t('Link destination'), { exact: true })).toHaveValue('targets/%E4%B8%AD%E6%96%87%20%23%20%25.md#%5Echosen')
    await dialog().getByRole('button', { name: t('Apply link'), exact: true }).click(); await expect(content()).toBeFocused()
    await expect.poll(disk).toBe(accepted.replace(href, 'targets/%E4%B8%AD%E6%96%87%20%23%20%25.md#%5Echosen'))
    await content().press('Control+z'); await expect.poll(disk).toBe(accepted); stages.push('localized-named-paragraph-and-undo')
    expect(await readFile(join(root, targetPath), 'utf8')).toBe(targetChanged); expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, pids, stages, errors, original, linked, privateLinked, posted, accepted, targetChanged, nativeBytes }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
  }
})
