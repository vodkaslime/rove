import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown and structured documents complete, preview and follow links with shared backlinks and exact local files', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-links-desktop-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/document-markdown-links-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'Notes')); await mkdir(join(root, 'docs'))
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', blocks: [{ id: 'native-link', type: 'paragraph', content: [{ type: 'text', text: 'A native reference: ', styles: {} }] }], tags: [], properties: {} }
  const nativeHref = documentLink({ documentId: native.id }), fileHref = documentLink({ documentId: libraryFileId('docs/target.md') })
  const original = '\ufeff# Source\r\n\r\nSee standard [Target](target.md#details).\n\nSee wiki [[target#Details|details alias]].\r\n\nSee reference [Target][destination].\n\n[destination]: target.md\n\nSee native [Native](' + nativeHref + ').\n\n```md\n[[Target]]\n```\n'
  const target = '# Target\n\n' + 'A paragraph before the section.\n\n'.repeat(30) + '## Details\n\nDeep target content.\n'
  await writeFile(join(root, 'Notes/native.rove.json'), JSON.stringify(native)); await writeFile(join(root, 'docs/source.md'), original); await writeFile(join(root, 'docs/target.md'), target)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const title = () => shell().getByRole('textbox', { name: 'Document title', exact: true })
  const action = async (name: string) => { await shell().getByLabel(/^(Document actions|Editor actions)$/).click(); await shell().getByRole('button', { name, exact: true }).click() }
  const backlinks = () => shell().getByRole('complementary', { name: 'Backlinks', exact: true })
  const choose = async (name: string) => {
    await shell().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  try {
    await launch(); await expect(title()).toHaveValue('Native')
    const body = shell().locator('[data-id="native-link"] .bn-inline-content').first()
    await body.click(); await page.keyboard.press('End'); await page.keyboard.type('[[Target')
    await expect(page.locator('.bn-suggestion-menu [role=option]').first()).toContainText('Target'); await page.keyboard.press('Enter')
    const nativeLink = () => shell().locator('[data-id="native-link"] a')
    await expect(nativeLink()).toHaveAttribute('href', fileHref)
    await expect.poll(async () => (await readFile(join(root, 'Notes/native.rove.json'), 'utf8')).includes(fileHref)).toBe(true)
    await title().click(); await nativeLink().hover()
    await expect(page.getByRole('region', { name: 'Linked document', exact: true })).toContainText('A paragraph before')
    await nativeLink().click()
    await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    // CodeMirror only mounts the visible lines of a long document.
    await text().press('Control+Home'); await expect(text()).toContainText('# Target')
    await action('Backlinks'); await expect(backlinks().getByRole('status')).toHaveText('4 linked passages')
    await backlinks().getByRole('navigation', { name: 'Linked passages', exact: true }).getByRole('button').filter({ hasText: 'See standard' }).click()
    await expect(text()).toContainText('# Source')
    expect(await readFile(join(root, 'docs/source.md'), 'utf8')).toBe(original)
    await expect(text().locator('.cm-specialChar:visible')).toHaveCount(0)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await expect(text().locator('.cm-specialChar:visible')).toHaveCount(1)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await expect(text().locator('.cm-specialChar:visible')).toHaveCount(0)
    expect(await readFile(join(root, 'docs/source.md'), 'utf8')).toBe(original)
    await text().locator('[data-markdown-wiki="target#Details"]').click({ modifiers: ['Control'] })
    await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(text().locator('.cm-line').filter({ hasText: '## Details' })).toBeInViewport()
    await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    await choose('source.md'); await expect(text()).toContainText('# Source')
    await text().press('Control+End'); await page.keyboard.insertText('\n\n')
    await expect.poll(async () => (await readFile(join(root, 'docs/source.md'), 'utf8')).length).toBeGreaterThan(original.length)
    const prefix = await readFile(join(root, 'docs/source.md'), 'utf8')
    expect(prefix.startsWith(original)).toBe(true)
    await page.keyboard.type('[[Native')
    const options = page.locator('.cm-tooltip-autocomplete [role=option]')
    await expect(options).toHaveCount(1); await expect(options.first()).toContainText('Native'); await page.keyboard.press('Enter')
    await expect.poll(() => readFile(join(root, 'docs/source.md'), 'utf8')).toBe(prefix + '[Native](' + nativeHref + ')')
    await text().press('Control+z'); await expect.poll(() => readFile(join(root, 'docs/source.md'), 'utf8')).toBe(prefix + '[[Native')
    await text().press('Control+Shift+z'); await expect.poll(() => readFile(join(root, 'docs/source.md'), 'utf8')).toBe(prefix + '[Native](' + nativeHref + ')')
    await text().press('Control+Enter'); await expect(title()).toHaveValue('Native')
    await action('Backlinks'); await expect(backlinks().getByRole('status')).toHaveText('2 linked passages')
    await page.screenshot({ path: join(artifacts, '01-native-backlinks-dark.png') })
    await backlinks().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await choose('source.md'); await expect(text()).toContainText('# Source')
    await text().press('Control+Home')
    const wiki = text().locator('[data-markdown-wiki="target#Details"]')
    await wiki.hover(); await expect(page.getByRole('region', { name: 'Linked document', exact: true })).toContainText('docs/target.md')
    await page.screenshot({ path: join(artifacts, '02-markdown-preview-dark.png') })
    await page.getByRole('region', { name: 'Linked document', exact: true }).getByRole('button', { name: 'Open document', exact: true }).click()
    await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    await app!.close(); app = undefined; await launch(); await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    expect(await readFile(join(root, 'docs/target.md'), 'utf8')).toBe(target)
    await action('Backlinks'); await expect(backlinks().getByRole('status')).toHaveText('4 linked passages')
    await writeFile(join(root, 'docs/source.md'), '# Changed outside\nNo links here.\n')
    await backlinks().getByRole('button', { name: 'Refresh', exact: true }).click(); await expect(backlinks().getByRole('status')).toHaveText('1 linked passages')
    await backlinks().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await choose('Native'); await expect(title()).toHaveValue('Native')
    await rm(join(root, 'docs/target.md')); await nativeLink().click(); await expect(shell().getByRole('alert')).toContainText('linked document is unavailable'); await expect(title()).toHaveValue('Native')
    await writeFile(join(root, 'docs/target.md'), target); await nativeLink().click()
    await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    await text().press('Control+Home'); await expect(text()).toContainText('# Target')
    await choose('source.md'); await text().press('Control+End'); await page.keyboard.insertText('\n[Missing](missing.md)')
    await text().press('Control+Enter')
    const linkError = shell().locator('[data-document-link-error]')
    await expect(linkError).toContainText('This note does not exist yet.')
    await expect(linkError.getByRole('button', { name: 'Create and open note', exact: true })).toBeVisible()
    expect(await readFile(join(root, 'docs/missing.md'), 'utf8').catch(() => null)).toBeNull()
    await expect(shell().getByRole('button', { name: 'Retry file save', exact: true })).toHaveCount(0)
    await expect(text()).toContainText('[Missing](missing.md)')
    await linkError.getByRole('button', { name: 'Close', exact: true }).click()
    await choose('target.md'); await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    await action('Backlinks')
    const config = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...config, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.evaluate(({ BrowserWindow }) => { const win = BrowserWindow.getAllWindows()[0]!; win.setMinimumSize(320, 360); win.setContentSize(1040, 780) })
    const localized = page.getByRole('region', { name: '文本编辑器', exact: true })
    await expect(localized.getByRole('complementary', { name: '反向链接', exact: true })).toBeVisible()
    const close = localized.getByRole('button', { name: '关闭文档面板', exact: true }); await expect(close).toBeInViewport()
    await page.screenshot({ path: join(artifacts, '03-markdown-links-chinese-light.png') }); await close.click()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    console.error({ errors, consoleErrors, stderr }); throw error
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
