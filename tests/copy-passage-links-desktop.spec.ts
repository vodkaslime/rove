import { test, expect, _electron as electron, type ElectronApplication, type Page, type JSHandle } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { documentLink, documentReferences, parseDocumentLink } from '../packages/editor/src/shared/document-links.js'
import { markdownReferences } from '../packages/editor/src/shared/markdown-links.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('copied passage identities survive real clipboard paste, navigation, history, embeds and restart', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-passage-copy-')), profile = join(root, '.profile'), settings = join(profile, 'settings.json')
  const evidence = test.info().outputPath('evidence'), sourcePath = 'Notes/中文 # %.md', sourceFile = join(root, sourcePath), writingFile = join(root, 'drafts/links.md'), nativeFile = join(root, 'Notes/native.rove.json')
  await mkdir(profile); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'Notes')); await mkdir(join(root, 'drafts'))
  const original = '\ufeff# Source\r\n\r\nParagraph **worth keeping**.\n\nUnlinked passage.\r\n', id = crypto.randomUUID()
  const native = { format: 'rove-document', schemaVersion: 1, id, title: 'Native destination', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', tags: [], properties: {},
    blocks: [{ id: 'parent', type: 'paragraph', content: [{ type: 'text', text: 'Parent', styles: {} }], children: [{ id: 'nested-stable', type: 'paragraph', content: [{ type: 'text', text: 'Nested destination', styles: {} }] }] },
      { id: 'paste-here', type: 'paragraph', content: [] }] }
  const nativeOriginal = JSON.stringify(native), writingOriginal = '# Links\n\n[Open native](<' + documentLink({ documentId: id }) + '>)\n\n'
  await writeFile(sourceFile, original); await writeFile(writingFile, writingOriginal); await writeFile(nativeFile, nativeOriginal)
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  let clipboard: JSHandle | undefined
  const errors: string[] = [], stages: string[] = [], pids: number[] = []
  const t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true }), content = () => shell().locator('.cm-content').first()
  const nativeView = () => page.getByRole('region', { name: t('Document editor'), exact: true })
  const sourceDisk = () => readFile(sourceFile, 'utf8'), writingDisk = () => readFile(writingFile, 'utf8')
  const copied = () => app!.evaluate(({ clipboard }) => clipboard.readText())
  const action = async (key: keyof typeof en) => { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t(key), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    clipboard = await app.evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length > 0).map(async item =>
      new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (first) {
      await nativeView().getByLabel('Document actions', { exact: true }).click(); await nativeView().getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, sourcePath)
    }
    first = false
  }
  const close = async () => { if (!app) return; if (clipboard) { await app.evaluate(({ clipboard }, previous) => previous.length ? clipboard.write(previous) : clipboard.clear(), clipboard); await clipboard.dispose(); clipboard = undefined }; await app.close(); app = undefined }
  const find = async (text: string) => {
    await shell().getByLabel(t('Markdown view'), { exact: true }).selectOption('source'); await content().press('Control+Home'); await content().press('Control+f')
    const search = shell().getByRole('textbox', { name: t('Find'), exact: true }); await search.fill(text); await search.press('Enter')
    await expect(shell().locator('.cm-searchMatch-selected')).toHaveText(text); await search.press('Escape')
  }
  const sourceFromNative = async () => { await nativeView().getByLabel(t('Document actions'), { exact: true }).click(); await nativeView().getByRole('button', { name: t('Open source editor'), exact: true }).click() }
  try {
    await launch(); await find('worth keeping'); await action('Copy link to passage')
    await expect.poll(copied).toMatch(/^rove-file:.*#%5Erove-/)
    const href = await copied(), anchor = parseDocumentLink(href)!.blockId!, saved = original.replace('Paragraph **worth keeping**.', 'Paragraph **worth keeping**. ' + anchor)
    await expect.poll(sourceDisk).toBe(saved); expect(await app!.evaluate(async ({ clipboard }) => { const item = (await clipboard.read()).find(item => item.types.includes('text/html')); return item ? (await item.getType('text/html')).text() : '' })).toContain('Paragraph worth keeping.')
    await expect(content()).toBeFocused(); await content().press('Control+z'); await expect.poll(sourceDisk).toBe(original)
    await content().press('Control+Shift+z'); await expect.poll(sourceDisk).toBe(saved)
    await action('Copy link to passage'); await expect.poll(copied).toBe(href); expect(await sourceDisk()).toBe(saved)
    stages.push('exact-marker-save-copy-and-history')
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live'); await content().press('Control+Home')
    await expect(shell().locator('[data-markdown-block-marker]')).toHaveCount(1)
    expect(await shell().locator('[data-markdown-block-marker]').evaluate(node => getComputedStyle(node).fontSize)).toBe('0px')
    await page.screenshot({ path: join(evidence, '01-live-marker.png') })
    await openSourceFile(page, 'drafts/links.md'); await content().press('Control+End'); await content().press('Control+v')
    await expect.poll(async () => markdownReferences(await writingDisk()).some(row => row.href === href)).toBe(true)
    const markdownPasted = await writingDisk(); await content().press('Control+z'); await expect.poll(writingDisk).toBe(writingOriginal)
    await content().press('Control+Shift+z'); await expect.poll(writingDisk).toBe(markdownPasted)
    await find('Paragraph worth keeping.'); await content().press('Control+Enter'); await expect(content()).toContainText('Unlinked passage.')
    await page.keyboard.type('Reached '); await expect.poll(sourceDisk).toBe(saved.replace('Paragraph', 'Reached Paragraph'))
    await content().press('Control+z'); await expect.poll(sourceDisk).toBe(saved)
    stages.push('markdown-rich-paste-and-exact-navigation')
    await openSourceFile(page, 'drafts/links.md'); await find('Open native'); await content().press('Control+Enter')
    await expect(nativeView().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Native destination')
    const nativeBeforePaste = JSON.parse(await readFile(nativeFile, 'utf8'))
    await nativeView().locator('[data-id="paste-here"] .bn-inline-content').click(); await page.keyboard.press('Control+v')
    await expect.poll(async () => documentReferences(JSON.parse(await readFile(nativeFile, 'utf8')).blocks).some(row => row.documentId === parseDocumentLink(href)!.documentId && row.blockId === anchor)).toBe(true)
    await expect(nativeView().locator('[data-id="paste-here"] a')).toHaveAttribute('href', href)
    const nativePasted = await readFile(nativeFile, 'utf8'); await page.keyboard.press('Control+z')
    await expect.poll(async () => JSON.parse(await readFile(nativeFile, 'utf8')).blocks).toEqual(nativeBeforePaste.blocks)
    await page.keyboard.press('Control+Shift+z'); await expect.poll(async () => documentReferences(JSON.parse(await readFile(nativeFile, 'utf8')).blocks).length).toBe(1)
    const restoredNative = JSON.parse(await readFile(nativeFile, 'utf8')); expect(restoredNative.blocks).toEqual(JSON.parse(nativePasted).blocks); expect(restoredNative.blocks[0]).toEqual(native.blocks[0])
    await nativeView().getByRole('textbox', { name: 'Document title', exact: true }).click(); await page.keyboard.press('Escape')
    await nativeView().locator('[data-id="nested-stable"] .bn-inline-content').hover()
    await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
    const nativeCopy = page.getByRole('menuitem', { name: 'Copy link to passage', exact: true }); await expect(nativeCopy).toBeVisible()
    await expect.poll(() => nativeCopy.evaluate(node => { let opacity = 1; for (let element: Element | null = node; element; element = element.parentElement) opacity *= Number(getComputedStyle(element).opacity); return opacity })).toBe(1)
    await page.screenshot({ path: join(evidence, '02-native-copy-menu.png') })
    await page.getByRole('menuitem', { name: 'Copy link to passage', exact: true }).click()
    const nativeHref = documentLink({ documentId: id, blockId: 'nested-stable' }); await expect.poll(copied).toBe(nativeHref)
    const nativeCopied = await readFile(nativeFile, 'utf8'); expect(JSON.parse(nativeCopied).blocks).toEqual(restoredNative.blocks)
    await sourceFromNative(); await openSourceFile(page, 'drafts/links.md'); await content().press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await content().press('Control+v')
    await expect.poll(async () => markdownReferences(await writingDisk()).some(row => row.href === nativeHref)).toBe(true)
    await find('Nested destination'); await content().press('Control+Enter')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('[data-id]')?.getAttribute('data-id'))).toBe('nested-stable')
    stages.push('native-rich-paste-copy-and-nested-navigation')
    await sourceFromNative(); await openSourceFile(page, 'drafts/links.md'); await content().press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter')
    await action('Embed document')
    const dialog = page.getByRole('dialog', { name: 'Embed document', exact: true })
    await dialog.getByLabel('Link to', { exact: true }).selectOption('passage')
    const query = dialog.getByRole('combobox', { name: 'Search documents', exact: true }); await query.fill('中文 # %')
    await expect(dialog.getByRole('listbox', { name: 'Documents', exact: true }).getByRole('option')).toHaveCount(1); await query.press('Enter')
    const passages = dialog.getByRole('combobox', { name: 'Search passages', exact: true }); await passages.fill('worth keeping')
    await expect(dialog.getByRole('listbox', { name: 'Source passages', exact: true }).getByRole('option')).toHaveCount(1); await passages.press('Enter')
    await dialog.getByRole('button', { name: 'Apply embed', exact: true }).click()
    await expect.poll(async () => markdownReferences(await writingDisk()).some(row => row.embed && row.href.endsWith(encodeURIComponent(anchor)))).toBe(true)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live'); await content().press('Control+Home')
    await expect(shell().locator('.rove-markdown-reference')).toContainText('Paragraph worth keeping.')
    const writingFinal = await writingDisk(); expect(await sourceDisk()).toBe(saved)
    await page.screenshot({ path: join(evidence, '03-copied-passage-embed.png') }); stages.push('new-anchor-discovery-and-rich-embed')
    await close(); await launch()
    await expect(shell().locator('.rove-markdown-reference')).toContainText('Paragraph worth keeping.')
    expect(await writingDisk()).toBe(writingFinal); expect(await sourceDisk()).toBe(saved); expect(await readFile(nativeFile, 'utf8')).toBe(nativeCopied)
    await openSourceFile(page, sourcePath); await find('worth keeping')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await shell().getByLabel(t('Editor actions'), { exact: true }).click()
    const copyButton = shell().getByRole('button', { name: t('Copy link to passage'), exact: true }); await expect(copyButton).toBeVisible()
    expect(await copyButton.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await expect.poll(() => copyButton.evaluate(node => { const button = node.getBoundingClientRect(), menu = node.parentElement!.getBoundingClientRect(); return button.top >= Math.max(0, menu.top) && button.bottom <= Math.min(innerHeight, menu.bottom) })).toBe(true)
    await page.screenshot({ path: join(evidence, '04-chinese-copy-menu.png') }); await copyButton.click(); await expect.poll(copied).toBe(href)
    expect(await sourceDisk()).toBe(saved); stages.push('restart-and-localized-narrow-copy')
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, pids, stages, errors, original, saved, href, nativeHref, markdownPasted, nativeCopied, writingFinal }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await close(); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
  }
})
