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
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { markdownWebCards } from '../packages/editor/src/shared/markdown-web.js'
import { note, paragraph } from './native-document-fixture.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
const require = createRequire(resolve('apps/desktop/package.json'))

test('nested insertion preserves containers across writing, local media, reuse, web cards and private review', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-container-insertion-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, evidence, join(root, 'docs'), join(root, 'Notes/Fragments')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'docs/writing.md'), original = '\ufeff# Nested insertion\r\n\nOriginal paragraph.\r\n\n'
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
  const append = async (target: Locator, prefix: string) => {
    await target.press('Control+End'); await page.keyboard.insertText('\n\n' + prefix)
  }
  const insert = async (target: Locator, query: string, label: keyof typeof en, pointer = true) => {
    await target.pressSequentially('/' + query)
    const option = page.getByRole('listbox', { name: t('Completions'), exact: true }).getByRole('option').filter({ has: page.locator('.cm-completionLabel').filter({ hasText: new RegExp('^' + t(label) + '$') }) })
    await expect(option).toBeVisible()
    if (pointer) await option.click(); else await target.press('Enter')
  }
  const select = async (value: string) => {
    await text().press('Control+Home'); await text().press('Control+f')
    const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill(value); await find.press('Enter'); await find.press('Escape')
  }
  try {
    await launch(); await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await append(text(), '> - '); await insert(text(), 'code', 'Code block', false)
    await page.keyboard.insertText('const nested = true')
    await expect.poll(disk).toContain('> - ```\r\n>   const nested = true\r\n>   ```')
    await text().press('Control+z'); await text().press('Control+z'); await expect.poll(disk).toMatch(/> - \/code$/)
    await text().press('Control+Shift+z'); await text().press('Control+Shift+z'); await expect.poll(disk).toContain('const nested = true')
    await append(text(), '- > '); await insert(text(), 'table', 'Insert table'); await page.keyboard.insertText('Name')
    await expect.poll(disk).toContain('- > | Name  |   |\r\n  > | --- | --- |')
    await append(text(), '> 12. [x] '); await insert(text(), 'h2', 'Heading 2'); await page.keyboard.insertText('Checked heading')
    await expect.poll(disk).toContain('> 12. [x] &#32;\r\n>     \r\n>     ## Checked heading')
    await append(text(), '> - [ ] '); await insert(text(), 'link', 'Insert link')
    let link = page.getByRole('dialog', { name: 'Insert link', exact: true })
    await link.getByRole('button', { name: 'Cancel', exact: true }).click(); await expect.poll(disk).toMatch(/> - \[ \] \/link$/)
    await text().press('End'); for (let index = 0; index < 5; index++) await text().press('Shift+ArrowLeft')
    await insert(text(), 'link', 'Insert link')
    link = page.getByRole('dialog', { name: 'Insert link', exact: true })
    await link.getByLabel('Link text', { exact: true }).fill('Nested link'); await link.getByLabel('Link destination', { exact: true }).fill('https://example.com/')
    await link.getByRole('button', { name: 'Apply link', exact: true }).click(); await expect.poll(disk).toContain('> - [ ] [Nested link](<https://example.com/>)')
    await append(text(), '> 42. [x] ')
    const chooser = page.waitForEvent('filechooser'); await insert(text(), 'image', 'Insert attachments')
    await (await chooser).setFiles([{ name: 'nested.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="48"><rect width="96" height="48" fill="#36b5a3"/></svg>') }, { name: 'nested.txt', mimeType: 'text/plain', buffer: Buffer.from('Nested attachment bytes') }])
    await expect.poll(async () => markdownResources('docs/writing.md', await disk()).map(item => item.name)).toEqual(['nested.svg', 'nested.txt'])
    await expect.poll(disk).toContain('> 42. [x] ![nested.svg]')
    await page.keyboard.insertText('After attachments'); await expect.poll(disk).toMatch(/>     After attachments$/)
    await append(text(), '- fragment parent\n  '); await insert(text(), 'fragment', 'Insert fragment'); let picker = await reuse('Reusable table')
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker).toHaveCount(0)
    await page.keyboard.insertText('After fragment'); await expect.poll(disk).toContain('  | One | Two |\r\n  \r\n  After fragment')
    await append(text(), '> - '); await insert(text(), 'web', 'Link card'); await expect.poll(disk).toMatch(/\/web$/); const beforeWeb = await disk(); await web('Nested main card')
    await expect.poll(async () => markdownWebCards(await disk()).map(card => card.details.title)).toEqual(['Nested main card'])
    const afterWeb = await disk(); await text().press('Control+z'); await expect.poll(disk).toBe(beforeWeb)
    await text().press('Control+Shift+z'); await expect.poll(disk).toBe(afterWeb)
    await page.keyboard.insertText('After card'); await expect.poll(disk).toMatch(/>   After card$/)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live'); await text().press('Control+Home')
    await expect(shell().locator('[data-markdown-web-card]')).toHaveCount(1)
    await expect(shell().locator('[data-markdown-empty-checkbox]')).toHaveCSS('font-size', '0px')
    const checked = shell().getByRole('checkbox', { name: 'Toggle Markdown checkbox', exact: true }).first()
    await expect(checked).toBeChecked(); await checked.uncheck(); await expect.poll(disk).toContain('> 12. [ ] &#32;')
    await checked.check(); await expect.poll(disk).toContain('> 12. [x] &#32;')
    await expect.poll(() => shell().locator('[data-markdown-embed] img').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(96)
    await shell().locator('[data-markdown-web-card]').getByRole('button', { name: 'Edit link card', exact: true }).click()
    await page.getByRole('dialog', { name: 'Link card', exact: true }).getByLabel('Link title', { exact: true }).fill('Edited nested card')
    await page.getByRole('dialog', { name: 'Link card', exact: true }).getByRole('button', { name: 'Apply link card', exact: true }).click()
    await expect.poll(async () => markdownWebCards(await disk())[0]!.details.title).toBe('Edited nested card')
    await page.screenshot({ path: join(evidence, '01-nested-writing.png') })
    const saved = await disk(); expect(saved.startsWith(original)).toBe(true)
    await writeFile(join(evidence, 'saved-source.md'), saved)
    await app!.close(); app = undefined; await launch(); expect(await disk()).toBe(saved)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source'); await select('Original paragraph.')
    await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
    await comments().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source'); await replacement().fill('> - ')
    await replacement().press('Control+End'); await insert(replacement(), 'code', 'Code block'); await page.keyboard.insertText('Private code')
    await append(replacement(), '> - '); await insert(replacement(), 'web', 'Link card'); await web('Private nested card')
    await page.keyboard.insertText('Private continuation'); await expect(replacement()).toContainText('>   Private continuation')
    await append(replacement(), '- > '); await insert(replacement(), 'fragment', 'Insert fragment'); picker = await reuse('Reusable table')
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker).toHaveCount(0)
    await append(replacement(), '> - [x] '); const privateChooser = page.waitForEvent('filechooser'); await insert(replacement(), 'image', 'Insert attachments')
    await (await privateChooser).setFiles([{ name: 'private.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="71" height="35"/>') }])
    await expect(replacement()).toContainText('> - [x] ![private.svg]'); await page.keyboard.insertText('After private media'); await expect(replacement()).toContainText('>   After private media'); expect(await disk()).toBe(saved)
    await page.screenshot({ path: join(evidence, '02-private-nesting.png') })
    await app!.close(); app = undefined; await launch(); if (!await comments().isVisible()) await action('Document comments')
    await comments().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source')
    await expect(replacement()).toContainText('Private nested card'); await expect(replacement()).toContainText('> - [x] ![private.svg]'); expect(await disk()).toBe(saved)
    const privateSource = (await replacement().locator('.cm-line').allTextContents()).join('\n')
    await comments().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    const review = comments().getByRole('region', { name: 'Suggested edit', exact: true })
    await expect(review.locator('[data-web-link]')).toContainText('Private nested card')
    await expect(review.locator('table')).toHaveCount(1)
    await expect.poll(() => review.locator('img').evaluateAll(images => images.some(image => (image as HTMLImageElement).naturalWidth === 71))).toBe(true)
    await page.screenshot({ path: join(evidence, '03-nested-review.png') })
    await expect.poll(async () => Object.keys(readMarkdownComments(await disk()).threads).length).toBe(1)
    const posted = await disk(); expect(posted.startsWith(saved)).toBe(true)
    const postedData = readMarkdownComments(posted), thread = Object.values(postedData.threads)[0]!
    expect(thread.comments[thread.initialCommentId!]!.suggestion!.replacement).toBe(privateSource)
    await comments().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect.poll(async () => readMarkdownComments(await disk()).threads[thread.id]?.comments[thread.initialCommentId!]?.suggestion?.decision?.accepted).toBe(true)
    const accepted = await disk(), acceptedData = readMarkdownComments(accepted)
    expect(accepted.slice(0, acceptedData.region!.from)).toBe(posted.slice(0, postedData.region!.from).replace('Original paragraph.', privateSource.replaceAll('\n', '\r\n')))
    await comments().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await text().press('Control+z'); await expect.poll(disk).toBe(posted); await text().press('Control+Shift+z'); await expect.poll(disk).toBe(accepted)
    await app!.close(); app = undefined; await launch(); expect(await disk()).toBe(accepted)
    const configured = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...configured, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    if (await comments().isVisible()) await comments().getByRole('button', { name: t('Close document panel'), exact: true }).click()
    await append(text(), '> - '); await text().pressSequentially('/片段')
    const option = page.getByRole('listbox', { name: t('Completions'), exact: true }).getByRole('option').filter({ hasText: t('Insert fragment') })
    await expect(option).toBeVisible(); await page.screenshot({ path: join(evidence, '04-chinese-nested-menu.png'), caret: 'initial' })
    await option.click(); picker = await reuse('Reusable table'); await picker.getByRole('button', { name: t('Close reusable content'), exact: true }).click()
    await expect.poll(disk).toMatch(/> - \/片段$/)
    expect(errors).toEqual([]); succeeded = true
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
