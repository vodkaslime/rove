import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile, chmod } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

declare global { interface Window { markdownCommentStorage?: typeof Storage.prototype.setItem } }

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown suggestions recover private replacements, review independently and apply source with exact undo', async () => {
  test.skip(process.platform !== 'linux' || process.getuid?.() === 0, 'Uses actual filesystem permissions')
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-suggestions-')), evidence = test.info().outputPath('evidence')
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
  const replacementSource = async () => replacement().locator('.cm-line').evaluateAll(lines => lines.map(line => {
    const copy = line.cloneNode(true) as Element
    copy.querySelectorAll('.cm-placeholder').forEach(node => node.remove())
    return copy.textContent ?? ''
  }).join('\n'))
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
  const quoted = 'First paragraph.\n\nSecond **paragraph**.', revised = 'Revised *paragraph*.\n\n- One\n- Two'
  try {
    await launch(true); await propose(quoted, revised)
    await expect(panel().locator('[data-comment-composer] blockquote')).toHaveText(quoted)
    await expect(panel().getByRole('button', { name: 'Post suggestion', exact: true })).toBeEnabled()
    await expect(panel()).toContainText('Comment draft saved on this device.'); expect(await disk()).toBe(original)
    await stop(); await launch(); await show(); await panel().getByRole('combobox', { name: t('Suggested Markdown view'), exact: true }).selectOption('source'); await expect.poll(replacementSource).toBe(revised)
    expect(await disk()).toBe(original)
    await page.screenshot({ path: join(evidence, '01-private-markdown-suggestion.png') })
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys(readMarkdownComments(await disk()).threads).length).toBe(1)
    const posted = await disk(); expect(posted.slice(0, original.length)).toBe(original)
    await expect(suggestion()).toContainText(revised); await expect(panel().locator('[data-comment-id] > .bn-comment-editor .bn-editor')).toHaveCount(0)
    await stop(); profile = join(root, '.profile-b'); await launch(true); await show()
    await expect(suggestion()).toContainText(revised); await expect(panel()).toContainText('Local author')
    await close(); await editor().getByLabel('Markdown view', { exact: true }).selectOption('reading'); await show()
    await expect(panel().getByRole('button', { name: 'Apply suggested edit', exact: true })).toBeDisabled()
    await expect(panel().getByRole('button', { name: 'Reject suggestion', exact: true })).toBeDisabled()
    expect(await disk()).toBe(posted)
    await close(); await editor().getByLabel('Markdown view', { exact: true }).selectOption('live'); await show()
    await panel().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect(suggestion()).toContainText('Suggestion accepted')
    await expect.poll(async () => Object.values(readMarkdownComments(await disk()).threads)[0]!.comments[Object.values(readMarkdownComments(await disk()).threads)[0]!.initialCommentId!]!.suggestion!.decision?.accepted).toBe(true)
    const accepted = await disk(), region = readMarkdownComments(accepted).region!
    expect(accepted.slice(0, region.from)).toBe(posted.slice(0, readMarkdownComments(posted).region!.from).replace('First paragraph.\r\n\nSecond **paragraph**.', revised.replace(/\n/g, '\r\n')))
    await page.screenshot({ path: join(evidence, '02-independent-accepted-suggestion.png') })
    await close(); await content().press('Control+Home'); await content().press('Control+z'); await expect.poll(disk).toBe(posted)
    await show(); await expect(panel().getByRole('button', { name: 'Apply suggested edit', exact: true })).toBeEnabled()
    await close(); await content().press('Control+Shift+z'); await expect.poll(disk).toBe(accepted)
    await propose('Last words.', ''); await expect.poll(replacementSource).toBe('')
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys(readMarkdownComments(await disk()).threads).length).toBe(2)
    await expect(suggestion().last()).toContainText('Delete selected text')
    const deletionPosted = await disk()
    await panel().getByRole('button', { name: 'Reject suggestion', exact: true }).click()
    await expect(suggestion().last()).toContainText('Suggestion rejected')
    await expect.poll(async () => Object.values(readMarkdownComments(await disk()).threads).at(-1)!.comments[Object.values(readMarkdownComments(await disk()).threads).at(-1)!.initialCommentId!]!.suggestion!.decision?.accepted).toBe(false)
    expect((await disk()).slice(0, readMarkdownComments(await disk()).region!.from)).toBe(deletionPosted.slice(0, readMarkdownComments(deletionPosted).region!.from))
    await close(); await content().press('Control+z'); await expect.poll(disk).toBe(deletionPosted); await show()
    await chmod(join(root, 'docs'), 0o555)
    await panel().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect(suggestion().last()).toContainText('Suggestion accepted')
    await expect(editor().getByRole('button', { name: 'Retry file save', exact: true })).toBeVisible()
    expect(await disk()).toBe(deletionPosted)
    await chmod(join(root, 'docs'), 0o755); await editor().getByRole('button', { name: 'Retry file save', exact: true }).click()
    await expect.poll(async () => (await disk()).slice(0, readMarkdownComments(await disk()).region!.from)).not.toContain('Last words.')
    const deleted = await disk()
    await close(); await content().press('Control+z'); await expect.poll(disk).toBe(deletionPosted)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(deleted)
    // Keep an unposted replacement through outside file changes and denied recovery storage.
    await propose('Revised *paragraph*.', 'A private alternative')
    await page.evaluate(() => {
      window.markdownCommentStorage = Storage.prototype.setItem
      Storage.prototype.setItem = function(key, value) { if (key.startsWith('rove.editor.draft.v1.')) return; return window.markdownCommentStorage!.call(this, key, value) }
    })
    await replacement().fill('Retain this replacement')
    await expect(panel()).toContainText('Comment draft is not saved on this device. Keep Rove open.')
    await page.evaluate(() => { Storage.prototype.setItem = window.markdownCommentStorage!; delete window.markdownCommentStorage })
    await replacement().fill('Retain this replacement through outside changes')
    await expect(panel()).toContainText('Comment draft saved on this device.')
    const beforeOutside = await disk(); await writeFile(path, beforeOutside.replace('Revised *paragraph*.', 'An outside revision.'))
    await expect(panel()).toContainText('The selected passage changed. Select it again before commenting.')
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(replacementSource).toBe('Retain this replacement through outside changes')
    expect(await disk()).not.toContain('Retain this replacement')
    await panel().getByRole('button', { name: 'Discard comment', exact: true }).click()
    await propose('An outside revision.', 'A reviewed revision.')
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys(readMarkdownComments(await disk()).threads).length).toBe(3)
    await writeFile(path, (await disk()).replace('An outside revision.', 'Another outside revision.'))
    await expect(suggestion().last()).toContainText('The suggested passage changed. Post a new suggestion for the current text.')
    await expect(panel().getByRole('button', { name: 'Apply suggested edit', exact: true })).toBeDisabled()
    const settings = join(profile, 'settings.json'), prefs = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(520, 640); win.setSize(620, 900) }))
    await expect(panel()).toBeVisible(); await expect(suggestion().last()).toContainText(zh['The suggested passage changed. Post a new suggestion for the current text.'])
    await expect.poll(() => panel().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await suggestion().last().scrollIntoViewIfNeeded(); await page.screenshot({ path: join(evidence, '03-chinese-light-stale-suggestion.png') })
    await panel().getByRole('button', { name: t('Reject suggestion'), exact: true }).click()
    await expect(suggestion().last()).toContainText(zh['Suggestion rejected'])
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, original, posted, accepted, deletionPosted, deleted, final: await disk() }, null, 2)); succeeded = true
  } finally {
    await chmod(join(root, 'docs'), 0o755)
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}); await writeFile(join(evidence, 'failure.md'), await disk()).catch(() => {}) }
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
