import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile, chmod } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { markdownResources } from '../packages/editor/src/shared/markdown-resources.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

declare global { interface Window { markdownCommentStorage?: typeof Storage.prototype.setItem } }

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown structural suggestions edit tables, recover private media and review source independently', async () => {
  test.skip(process.platform !== 'linux' || process.getuid?.() === 0, 'Uses actual filesystem permissions')
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-structured-')), evidence = test.info().outputPath('evidence')
  await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'docs'))
  const path = join(root, 'docs/writing.md'), original = '\ufeff# Suggested edits\r\n\nFirst paragraph.\r\n\nSecond **paragraph**.\n\n' + 'Distant context. '.repeat(10) + '\r\nLast words.\n'
  await writeFile(path, original)
  let profile = join(root, '.profile-a'), app: ElectronApplication | undefined, page!: Page, succeeded = false, chinese = false
  const errors: string[] = [], disk = () => readFile(path, 'utf8')
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const panel = () => editor().getByRole('complementary', { name: t('Document comments'), exact: true })
  const content = () => editor().locator('.cm-content').first()
  const composer = () => panel().locator('[data-comment-composer] .bn-editor[contenteditable=true]')
  const action = async (name: keyof typeof en) => { await editor().getByLabel(t('Editor actions'), { exact: true }).click(); await editor().getByRole('button', { name: t(name), exact: true }).click() }
  const show = async () => { if (!await panel().isVisible()) await action('Document comments') }
  const close = async () => { if (await panel().isVisible()) await panel().getByRole('button', { name: t('Close document panel'), exact: true }).click() }
  const stop = async () => { await app!.close(); app = undefined }
  const launch = async (fresh = false) => {
    await mkdir(profile, { recursive: true }); const settings = join(profile, 'settings.json')
    if (fresh) await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page)
    if (fresh) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); const enable = page.getByRole('button', { name: 'Enable', exact: true })
    const open = page.getByRole('button', { name: 'Open view', exact: true })
    if (await enable.isVisible()) {
      try { await enable.click({ timeout: 3000 }) }
      catch (error) {
        // Startup can activate the module between observing and clicking Enable.
        if (!await open.isVisible() || !await open.isEnabled()) throw error
      }
    }
    await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (fresh) {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'docs/writing.md')
    }
    await expect(content()).toBeVisible()
  }
  const select = async (text: string) => {
    await close(); await content().press('Control+Home'); await content().press('Control+f')
    const find = editor().getByRole('textbox', { name: t('Find'), exact: true })
    await find.fill(''); await find.pressSequentially(text); await find.press('Enter')
    await expect(editor().locator('.cm-searchMatch-selected')).toHaveText(text)
    await find.press('Escape')
  }
  const replacement = () => panel().getByRole('textbox', { name: t('Markdown replacement'), exact: true })
  const suggestion = () => panel().getByRole('region', { name: t('Suggested edit'), exact: true })
  const replacementSource = async () => (await replacement().locator('.cm-line').allTextContents()).join('\n')
  const selectRange = async (text: string) => {
    await close(); await editor().getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
    await select(text.split('\n')[0]!); await content().press('Home')
    await page.keyboard.down('Shift')
    for (const _character of text) await page.keyboard.press('ArrowRight')
    await page.keyboard.up('Shift')
  }
  const propose = async (text: string, value: string) => {
    await selectRange(text); await page.keyboard.press('Control+Alt+m')
    await panel().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
    await panel().getByRole('combobox', { name: t('Suggested Markdown view'), exact: true }).selectOption('source')
    await replacement().fill(value)
  }
  const quoted = 'First paragraph.\n\nSecond **paragraph**.'
  const source = '# Replacement\n\n| Name | Value |\n| --- | --- |\n| Alpha | Original |\n\n- Parent\n  - **Child**\n\n```js\nconst result = 42\n```\n\nTail'
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="90"><rect width="180" height="90" fill="#37c6a3"/></svg>'
  const privateEditor = () => panel().locator('[data-markdown-suggestion-editor]')
  const viewMode = async (mode: 'source' | 'live') => privateEditor().getByRole('combobox', { name: t('Suggested Markdown view'), exact: true }).selectOption(mode)
  const imageReady = async (scope: ReturnType<typeof panel>) => {
    await expect.poll(() => scope.locator('img').evaluateAll(images => images.some(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth === 180 && image.naturalHeight === 90))).toBe(true)
  }
  try {
    await launch(true); await propose(quoted, source); await replacement().press('Control+End'); await viewMode('live')
    const resize = privateEditor().getByRole('separator', { name: 'Resize column 1', exact: true })
    await resize.press('ArrowRight'); await expect(resize).toHaveAttribute('aria-valuenow', '52'); expect(await disk()).toBe(original)
    await resize.press('Control+z'); await expect(resize).toHaveAttribute('aria-valuenow', '50'); expect(await disk()).toBe(original)
    await resize.press('Control+Shift+z'); await expect(resize).toHaveAttribute('aria-valuenow', '52')
    await viewMode('source'); await expect(replacement()).toContainText('| ' + '-'.repeat(52) + ' | ' + '-'.repeat(48) + ' |'); await viewMode('live')
    await privateEditor().getByRole('button', { name: 'Row 2, column 2', exact: true }).click()
    await privateEditor().getByRole('textbox', { name: 'Row 2, column 2', exact: true }).fill('Edited value')
    await privateEditor().getByRole('textbox', { name: 'Row 2, column 2', exact: true }).press('Control+z')
    await expect(privateEditor().getByRole('textbox', { name: 'Row 2, column 2', exact: true })).toHaveValue('Original')
    await privateEditor().getByRole('textbox', { name: 'Row 2, column 2', exact: true }).press('Control+Shift+z')
    await expect(privateEditor().getByRole('textbox', { name: 'Row 2, column 2', exact: true })).toHaveValue('Edited value')
    const cellInput = privateEditor().getByRole('textbox', { name: 'Row 2, column 2', exact: true })
    await cellInput.press('Control+a'); await cellInput.press('Control+b')
    await expect(cellInput).toHaveValue('**Edited value**'); expect(await disk()).toBe(original)
    await expect(privateEditor().locator('.cm-tooltip.rove-markdown-format')).toHaveCount(0)
    await cellInput.press('Control+z'); await expect(cellInput).toHaveValue('Edited value')
    await cellInput.press('Control+a'); await cellInput.press('Control+k')
    await privateEditor().getByLabel('Link destination', { exact: true }).fill('https://example.org/private')
    await privateEditor().getByRole('button', { name: 'Apply link', exact: true }).click()
    await expect(cellInput).toBeFocused(); await expect(cellInput).toHaveValue('[Edited value](<https://example.org/private>)'); expect(await disk()).toBe(original)
    await cellInput.press('Control+z'); await expect(cellInput).toHaveValue('Edited value'); expect(await disk()).toBe(original)
    await cellInput.press('Control+a'); await cellInput.press('Control+b'); await cellInput.press('Control+a'); await cellInput.press('Control+k')
    const linkForm = () => privateEditor().getByRole('form', { name: /^(Insert|Edit) link$/ })
    await expect(linkForm().getByLabel('Link text', { exact: true })).toHaveValue('Edited value')
    await linkForm().getByLabel('Link destination', { exact: true }).fill('./Target.md#Details')
    await linkForm().getByLabel('Link format', { exact: true }).selectOption('wiki'); await linkForm().getByRole('button', { name: 'Apply link', exact: true }).click()
    const privateWiki = '[[./Target.md#Details|**Edited value**]]', privateStandard = '[**Edited value**](<./Target.md#Details>)'
    await expect(cellInput).toBeFocused(); await expect(cellInput).toHaveValue(privateWiki); expect(await disk()).toBe(original)
    await cellInput.press('Control+k'); await expect(linkForm().getByLabel('Link format', { exact: true })).toHaveValue('wiki')
    await expect(linkForm().getByLabel('Link text', { exact: true })).toHaveValue('Edited value')
    await page.screenshot({ path: join(evidence, '04-private-table-wiki-edit.png') })
    await linkForm().getByLabel('Link format', { exact: true }).selectOption('markdown'); await linkForm().getByRole('button', { name: 'Apply link', exact: true }).click()
    await expect(cellInput).toHaveValue(privateStandard); await expect(cellInput).toBeFocused(); expect(await disk()).toBe(original)
    await cellInput.press('Control+z'); await expect(cellInput).toHaveValue(privateWiki)
    await cellInput.press('Control+k'); await linkForm().getByLabel('Link destination', { exact: true }).fill('./Retargeted.md')
    await linkForm().getByRole('button', { name: 'Apply link', exact: true }).click(); await expect(cellInput).toHaveValue(privateWiki.replace('./Target.md#Details', './Retargeted.md'))
    await cellInput.press('Control+k'); await linkForm().getByRole('button', { name: 'Remove link', exact: true }).click(); await expect(cellInput).toHaveValue('**Edited value**')
    await cellInput.press('Control+z'); await expect(cellInput).toHaveValue(privateWiki.replace('./Target.md#Details', './Retargeted.md'))
    await cellInput.press('Control+z'); await expect(cellInput).toHaveValue(privateWiki)
    await cellInput.press('Control+k'); await linkForm().getByLabel('Link destination', { exact: true }).fill('javascript:alert(1)')
    await linkForm().getByRole('button', { name: 'Apply link', exact: true }).click(); await expect(linkForm().getByRole('alert')).toContainText('Enter a supported web address')
    await linkForm().getByLabel('Link destination', { exact: true }).press('Escape'); await expect(linkForm()).toHaveCount(0)
    await expect(cellInput).toBeFocused(); await expect(cellInput).toHaveValue(privateWiki); expect(await disk()).toBe(original)
    await cellInput.press('Control+z'); await expect(cellInput).toHaveValue('**Edited value**')
    await cellInput.press('Control+z'); await expect(cellInput).toHaveValue('Edited value')
    // Cell intake belongs to this private draft, including its own exact undo.
    await cellInput.press('End')
    expect(await cellInput.evaluate(node => {
      const data = new DataTransfer(); data.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" width="71" height="35"/>'], 'private-cell.svg', { type: 'image/svg+xml' }))
      const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }); node.dispatchEvent(event); return event.defaultPrevented
    })).toBe(true)
    await expect(cellInput).toHaveValue(/private-cell\.svg/); expect(await disk()).toBe(original)
    await privateEditor().getByLabel('Suggested Markdown view', { exact: true }).focus()
    await expect.poll(() => privateEditor().locator('[data-markdown-table] img').evaluateAll(images => images.some(image => (image as HTMLImageElement).naturalWidth === 71))).toBe(true)
    await privateEditor().getByRole('button', { name: 'Edit image source', exact: true }).click()
    await cellInput.press('Control+z'); await expect(cellInput).toHaveValue('Edited value'); expect(await disk()).toBe(original)
    await privateEditor().getByText('Table actions', { exact: true }).click()
    await privateEditor().getByRole('button', { name: 'Insert row below', exact: true }).click()
    if (!await cellInput.isVisible()) await privateEditor().getByRole('button', { name: 'Row 2, column 2', exact: true }).click()
    await cellInput.click(); await cellInput.press('Control+a'); await cellInput.press('Control+b'); await cellInput.press('Control+a'); await cellInput.press('Control+k')
    await linkForm().getByLabel('Link destination', { exact: true }).fill('./Target.md#Details'); await linkForm().getByLabel('Link format', { exact: true }).selectOption('wiki')
    await linkForm().getByRole('button', { name: 'Apply link', exact: true }).click(); await expect(cellInput).toHaveValue(privateWiki)
    await viewMode('source'); await expect(replacement()).toContainText('Edited value'); await replacement().press('Control+End')
    const chooser = page.waitForEvent('filechooser')
    await privateEditor().getByRole('button', { name: 'Insert attachments', exact: true }).click()
    await (await chooser).setFiles({ name: 'visual.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) })
    await expect(privateEditor().getByText('Finish importing suggested attachments before posting.', { exact: true })).toHaveCount(0)
    await expect(replacement()).toContainText('visual.svg')
    const privateSource = await replacementSource()
    expect(privateSource).toContain('[[./Target.md#Details\\|**Edited value**]]')
    const asset = markdownResources('docs/writing.md', privateSource).find(resource => resource.mediaType === 'image/svg+xml')!
    expect(asset).toBeTruthy(); expect(await readFile(join(root, asset.path), 'utf8')).toBe(svg)
    expect(await disk()).toBe(original)
    await viewMode('live'); await imageReady(privateEditor()); await expect(privateEditor().locator('table tbody tr')).toHaveCount(2)
    await page.screenshot({ path: join(evidence, '01-private-rich-suggestion.png') })
    await stop(); await launch(); await show(); await imageReady(privateEditor()); await viewMode('source')
    expect(await replacementSource()).toBe(privateSource); expect(await disk()).toBe(original)
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys(readMarkdownComments(await disk()).threads).length).toBe(1)
    const posted = await disk(), data = readMarkdownComments(posted), thread = Object.values(data.threads)[0]!, proposal = thread.comments[thread.initialCommentId!]!.suggestion!
    expect(posted.slice(0, original.length)).toBe(original); expect(proposal.replacement).toBe(privateSource)
    await imageReady(suggestion()); await expect(suggestion().locator('table')).toHaveCount(1)
    await stop(); profile = join(root, '.profile-b'); await launch(true); await show(); await imageReady(suggestion())
    await expect(panel()).toContainText('Local author'); await expect(suggestion()).toContainText('Edited value')
    await page.screenshot({ path: join(evidence, '02-independent-rich-review.png') })
    await panel().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect.poll(async () => readMarkdownComments(await disk()).threads[thread.id]?.comments[thread.initialCommentId!]?.suggestion?.decision?.accepted).toBe(true)
    const accepted = await disk()
    expect(accepted.slice(0, readMarkdownComments(accepted).region!.from)).toBe(posted.slice(0, data.region!.from).replace('First paragraph.\r\n\nSecond **paragraph**.', privateSource.replace(/\n/g, '\r\n')))
    await close(); await content().press('Control+z'); await expect.poll(disk).toBe(posted)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(accepted)
    await stop(); await launch(); await show(); await imageReady(suggestion()); expect(await disk()).toBe(accepted)
    const settings = join(profile, 'settings.json'), prefs = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(520, 640); win.setSize(620, 900) }))
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(620)
    await expect(panel()).toBeVisible(); await expect(suggestion()).toContainText(zh['Suggestion accepted']); await imageReady(suggestion())
    await expect.poll(() => panel().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await suggestion().scrollIntoViewIfNeeded(); await page.screenshot({ path: join(evidence, '03-chinese-light-review.png') })
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, original, privateSource, asset, posted, accepted, viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight })) }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
