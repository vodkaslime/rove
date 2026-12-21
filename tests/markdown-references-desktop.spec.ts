import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown document embeds preserve authored files, show rich live passages and survive source and module changes', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-references-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/markdown-references-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'docs')); await mkdir(join(root, 'media')); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json'), owner = join(root, 'docs/notebook.md'), target = join(root, 'docs/target.md')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff# Notebook\r\n\r\n![[target#Details]]\r\n\r\nIndependent writing.\r\n'
  let content = '[shot]: ../media/picture.svg "Local picture"\n\n# Target\n\n## Details\n\n**Original rich passage.**\n\n![Section picture][shot]\n\n## Other\n\nOutside the chosen section.\n\nStable paragraph. ^stable\n'
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native source', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [
    { id: 'section', type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'Native section', styles: {} }] },
    { id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Native rich body.', styles: { bold: true } }] },
  ] }
  await writeFile(owner, original); await writeFile(target, content)
  await writeFile(join(root, 'Notes/native.rove.json'), JSON.stringify(native))
  await writeFile(join(root, 'docs/block.md'), '# Block reference\n\n![[target#^stable]]\n')
  await writeFile(join(root, 'docs/standard.md'), '# Standard reference\n\n![Details][target]\n\n[target]: target.md#details\n')
  await writeFile(join(root, 'docs/native.md'), '# Native reference\n\n![Native](' + documentLink({ documentId: native.id, blockId: 'section' }) + ')\n')
  await writeFile(join(root, 'docs/author.md'), '# Authoring\n\n')
  await writeFile(join(root, 'media/picture.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="#16c466"/></svg>')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const mode = () => shell().getByLabel('Markdown view', { exact: true })
  const embedded = () => shell().locator('[data-markdown-reference]')
  const choose = async (name: string) => {
    await shell().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0); await mode().focus()
  }
  const openEditor = async () => { await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1040, 950)))
    if (first) { await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click() }
    await openEditor()
    if (first) await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click()
    first = false
  }
  try {
    await launch(); await choose('notebook.md')
    await expect(embedded()).toContainText('Original rich passage.')
    await expect(embedded().locator('strong')).toContainText('Original rich passage.')
    await expect(embedded()).not.toContainText('Outside the chosen section.')
    await expect(embedded()).not.toContainText('[shot]:')
    await expect(embedded().locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
    const picture = embedded().getByRole('img', { name: 'Section picture', exact: true })
    await expect.poll(() => picture.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(160)
    expect(await picture.evaluate((node: HTMLImageElement) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; const context = canvas.getContext('2d')!; context.drawImage(node, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data] })).toEqual([22, 196, 102, 255])
    expect(await readFile(owner, 'utf8')).toBe(original)
    await page.screenshot({ path: join(artifacts, '01-live-markdown-dark.png') })
    content = content.replace('Original rich passage.', 'Updated rich passage.')
    await writeFile(target, content); await expect(embedded()).toContainText('Updated rich passage.')
    expect(await readFile(owner, 'utf8')).toBe(original)
    // Unchanged refreshes must retain the actual rendered editor/media DOM.
    const preview = await embedded().locator('.bn-editor').elementHandle()
    await expect.poll(async () => { await new Promise(resolve => setTimeout(resolve, 2100)); return preview!.evaluate(node => node.isConnected) }).toBe(true)
    await embedded().getByRole('button', { name: 'Edit embed source', exact: true }).click()
    await expect(embedded()).toHaveCount(0)
    await expect(text()).toContainText('![[target#Details]]')
    await text().press('Control+End'); await page.keyboard.insertText('A new sentence.')
    await expect.poll(() => readFile(owner, 'utf8')).toContain('A new sentence.')
    await text().press('Control+z'); await expect.poll(() => readFile(owner, 'utf8')).toBe(original)
    await text().press('Control+Shift+z'); await expect.poll(() => readFile(owner, 'utf8')).toContain('A new sentence.')
    const edited = await readFile(owner, 'utf8')
    await mode().selectOption('source'); await expect(embedded()).toHaveCount(0)
    await mode().selectOption('live'); await expect(embedded()).toContainText('Updated rich passage.')
    expect(await readFile(owner, 'utf8')).toBe(edited)
    await embedded().getByRole('button', { name: 'Target', exact: true }).click()
    await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(text().locator('.cm-line').filter({ hasText: '## Details' })).toBeInViewport()
    await choose('block.md'); await expect(embedded()).toContainText('Stable paragraph.')
    await expect(embedded()).not.toContainText('Updated rich passage.'); await expect(embedded()).not.toContainText('^stable')
    await choose('standard.md'); await expect(embedded()).toContainText('Updated rich passage.')
    await choose('native.md'); await expect(embedded().locator('strong')).toContainText('Native rich body.')
    await choose('author.md'); await text().press('Control+End'); await page.keyboard.type('![[Target')
    await expect(page.locator('.cm-tooltip-autocomplete [role=option]').first()).toContainText('Target'); await page.keyboard.press('Enter')
    await expect.poll(() => readFile(join(root, 'docs/author.md'), 'utf8')).toContain('![Target](target.md)')
    await mode().focus(); await expect(embedded()).toContainText('Updated rich passage.')
    await choose('notebook.md')
    // Returning to a note mounts a new preview; establish its displayed content
    // before deleting the source and asserting that this content is retained.
    await expect(embedded()).toContainText('Updated rich passage.')
    await rm(target); await expect(embedded()).toContainText('Source unavailable. Showing the last displayed content.')
    await expect(embedded()).toContainText('Updated rich passage.'); expect(await readFile(owner, 'utf8')).toBe(edited)
    await page.screenshot({ path: join(artifacts, '02-missing-markdown-source.png') })
    await choose('block.md'); await expect(embedded()).toContainText('The embedded source could not be opened.')
    await choose('notebook.md'); await expect(embedded()).toContainText('The embedded source could not be opened.')
    await expect(embedded()).not.toContainText('Updated rich passage.')
    expect(await readFile(owner, 'utf8')).toBe(edited)
    await writeFile(target, content); await expect(embedded()).not.toContainText('Source unavailable.')
    await expect(embedded()).toContainText('Updated rich passage.')
    await writeFile(target, content.replace('## Other', '![[notebook]]\n\n## Other'))
    await expect(embedded()).toContainText('A circular reference was stopped.')
    await writeFile(target, content); await expect(embedded()).not.toContainText('A circular reference was stopped.')
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await openEditor(); await mode().focus()
    await expect(embedded()).toContainText('Updated rich passage.'); expect(await readFile(owner, 'utf8')).toBe(edited)
    await app!.close(); app = undefined; await launch(); await mode().focus(); await expect(embedded()).toContainText('Updated rich passage.')
    expect(await readFile(owner, 'utf8')).toBe(edited)
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const chinese = page.getByRole('region', { name: zh['Text editor'], exact: true }).locator('[data-markdown-reference]')
    await expect(chinese).toContainText(zh['Linked content'])
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }))
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
    await expect.poll(() => chinese.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-markdown-reference-chinese-light.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
