import { en } from '../packages/runtime/src/i18n/en.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile, rename } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { moduleAction } from './workbench-actions.js'
import { createContentReference } from '../packages/editor/src/shared/document-embed.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('references author sections and block links, refresh without owner writes, retain rich fallback, export assets and survive module restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-references-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-references-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), ownerPath = join(root, 'Notes/alpha.rove.json')
  let sourcePath = join(root, 'Notes/beta.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note = (title: string): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [] })
  const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
  const alpha = note('Alpha notebook'), beta = note('Beta source')
  alpha.blocks = [paragraph('anchor', 'Independent writing.'), paragraph('insert', ''), paragraph('link', '')]
  const picture = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="48"><rect width="96" height="48" fill="#88a644"/></svg>')
  const assetPath = 'Notes/assets/' + createHash('sha256').update(picture).digest('hex') + '/picture.svg'
  await mkdir(join(root, assetPath, '..'), { recursive: true }); await writeFile(join(root, assetPath), picture)
  beta.blocks = [
    { ...paragraph('section', 'Useful section'), type: 'heading', props: { level: 2 } },
    { id: 'source-text', type: 'paragraph', content: [{ type: 'text', text: 'Original rich paragraph.', styles: { bold: true } }] },
    { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(assetPath) + '#image%2Fsvg%2Bxml', name: 'picture.svg', alt: 'Reference picture', previewWidth: 96 } },
    { ...paragraph('outside', 'Other section'), type: 'heading', props: { level: 2 } }, paragraph('outside-text', 'Not part of the selected section.'),
  ]
  await writeFile(ownerPath, JSON.stringify(alpha)); await writeFile(sourcePath, JSON.stringify(beta))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const title = () => editor().getByRole('textbox', { name: 'Document title', exact: true })
  const body = (id: string) => editor().locator('[data-id="' + id + '"] .bn-inline-content').first()
  const embedded = () => editor().locator('[data-document-reference]')
  const disk = async () => JSON.parse(await readFile(ownerPath, 'utf8')) as NoteDocument
  const actions = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  const choose = async (name: string) => {
    await title().press('Control+p'); const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(title()).toHaveValue(name); await expect(title()).toBeEnabled()
  }
  const openEditor = async () => { await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(editor()).toBeVisible() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) { await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click() }
    await openEditor(); first = false
  }
  const picker = () => page.getByRole('dialog', { name: 'Insert reference', exact: true })
  const openPicker = async (anchor: string) => {
    await body(anchor).click(); await page.keyboard.press('End'); await page.keyboard.type('/reference')
    await expect(page.locator('.bn-suggestion-menu').getByText('Insert reference', { exact: true })).toBeVisible(); await page.keyboard.press('Enter'); await expect(picker()).toBeVisible()
    await picker().getByLabel('Find source document', { exact: true }).fill('Beta')
    await picker().getByRole('navigation', { name: 'Source documents' }).getByRole('button').filter({ hasText: 'Beta source' }).click()
  }
  try {
    await launch(); await choose('Alpha notebook'); await openPicker('insert')
    await picker().getByLabel('Reference scope', { exact: true }).selectOption('section')
    await picker().getByLabel('Source passage', { exact: true }).selectOption('section')
    await picker().getByRole('button', { name: 'Embed content', exact: true }).click()
    await expect(embedded()).toHaveCount(1); await expect(embedded()).toContainText('Original rich paragraph.')
    await expect(embedded()).not.toContainText('Not part of the selected section.')
    await expect(embedded().locator('strong')).toContainText('Original rich paragraph.')
    await expect.poll(() => embedded().getByRole('img', { name: 'Reference picture' }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(96)
    await expect(embedded().locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
    await expect.poll(() => embedded().locator('.bn-editor > .bn-block-group > .bn-block-outer').first().evaluate(node => getComputedStyle(node, '::before').display)).toBe('none')
    await expect.poll(async () => (await disk()).blocks.filter(block => block.type === 'rove.reference').length).toBe(1)
    await body('anchor').click(); await page.keyboard.press('Control+z'); await expect(embedded()).toHaveCount(0)
    await page.keyboard.press('Control+Shift+z'); await expect(embedded()).toContainText('Original rich paragraph.')
    await expect.poll(async () => (await disk()).blocks.filter(block => block.type === 'rove.reference').length).toBe(1)
    await expect(editor().getByRole('status').filter({ hasText: /^Saved locally$/ })).toBeVisible()
    const saved = await readFile(ownerPath, 'utf8')
    beta.blocks[1]!.content = [{ type: 'text', text: 'Live source revision.', styles: { bold: true } }]
    await writeFile(sourcePath, JSON.stringify(beta)); await expect(embedded()).toContainText('Live source revision.', { timeout: 15000 })
    expect(await readFile(ownerPath, 'utf8')).toBe(saved)
    await page.screenshot({ path: join(artifacts, '01-live-reference-dark.png') })
    await actions('Export document'); const exportDialog = page.getByRole('dialog', { name: 'Export document', exact: true })
    await exportDialog.getByLabel('Export format', { exact: true }).selectOption('html')
    await expect(exportDialog).toContainText('Embedded references export their saved copies.')
    const destination = join(root, 'reference-export.zip'), native = await app!.browserWindow(page)
    await native.evaluate((window, path) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, destination)
    await exportDialog.getByRole('button', { name: 'Download package', exact: true }).click()
    await expect.poll(() => readFile(destination).then(bytes => bytes.length).catch(() => 0)).toBeGreaterThan(0)
    const exported = readDocumentArchive(new Uint8Array(await readFile(destination))), html = new TextDecoder().decode(exported['document.html'])
    expect(html).toContain('Original rich paragraph.'); expect(html).not.toContain('Live source revision.')
    expect(html).toMatch(/<(strong|b)>Original rich paragraph\.<\//)
    expect(Buffer.from(exported['assets/' + assetPath.slice('Notes/assets/'.length)]!)).toEqual(picture)
    expect(JSON.parse(new TextDecoder().decode(exported['document.rove.json']))).toEqual(JSON.parse(saved))
    await exportDialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    await embedded().getByRole('link', { name: 'Beta source', exact: true }).click(); await expect(title()).toHaveValue('Beta source')
    await actions('Backlinks'); await expect(editor().getByRole('complementary', { name: 'Backlinks', exact: true })).toContainText('1 linked passages')
    await editor().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await choose('Alpha notebook'); await openPicker('link')
    await picker().getByLabel('Reference display', { exact: true }).selectOption('link')
    await picker().getByLabel('Reference scope', { exact: true }).selectOption('block')
    await picker().getByLabel('Source passage', { exact: true }).selectOption('source-text')
    await picker().getByRole('button', { name: 'Insert link', exact: true }).click()
    await expect(body('link').getByRole('link')).toHaveAttribute('href', 'rove-note:' + beta.id + '#source-text')
    await body('link').getByRole('link').click(); await expect(title()).toHaveValue('Beta source')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('[data-id]')?.getAttribute('data-id'))).toBe('source-text')
    await choose('Alpha notebook')
    await expect(editor().getByRole('status').filter({ hasText: /^Saved locally$/ })).toBeVisible()
    const beforeMove = await readFile(ownerPath, 'utf8'), renamed = join(root, 'Notes/renamed.rove.json')
    await rename(sourcePath, renamed); sourcePath = renamed
    beta.title = 'Renamed source'; await writeFile(sourcePath, JSON.stringify(beta))
    await expect(embedded().getByRole('link', { name: 'Renamed source', exact: true })).toBeVisible({ timeout: 15000 })
    expect(await readFile(ownerPath, 'utf8')).toBe(beforeMove)
    await rm(sourcePath); await expect(embedded()).toContainText('Source unavailable.', { timeout: 15000 })
    await expect(embedded()).toContainText('Original rich paragraph.'); await expect(embedded()).not.toContainText('Live source revision.')
    await page.mouse.move(10, 10); await page.keyboard.press('ArrowUp')
    await expect(page.getByRole('region', { name: 'Linked document', exact: true })).toHaveCount(0)
    await page.screenshot({ path: join(artifacts, '02-missing-source.png') })
    await writeFile(sourcePath, JSON.stringify(beta)); await expect(embedded()).toContainText('Live source revision.', { timeout: 15000 })
    const cycle = createContentReference({ path: 'Notes/alpha.rove.json', version: 'fixture', document: await disk() }, { documentId: alpha.id }, 'document')
    beta.blocks.splice(2, 0, cycle); await writeFile(sourcePath, JSON.stringify(beta))
    // Reopening follows the original recovery owner: an observed deletion may
    // retain a draft, while a clean buffer may already follow the recreated file.
    await choose('Renamed source')
    await expect.poll(async () => await editor().getByRole('button', { name: en['Review disk version'], exact: true }).count()
      || await editor().getByRole('status').filter({ hasText: /^Saved locally$/ }).count()).toBeGreaterThan(0)
    const reviewDisk = editor().getByRole('button', { name: en['Review disk version'], exact: true })
    if (await reviewDisk.count()) {
      await reviewDisk.click()
      const comparison = page.getByRole('dialog', { name: en['Compare external changes'], exact: true })
      await expect(comparison.getByRole('button', { name: en['Refresh comparison'], exact: true })).toBeEnabled()
      for (const choice of await comparison.getByRole('button', { name: en['Use disk version'], exact: true }).all()) await choice.click()
      await comparison.getByRole('button', { name: en['Apply merge'], exact: true }).click()
    }
    await choose('Alpha notebook')
    await expect(embedded()).toContainText('A circular reference was stopped.', { timeout: 15000 })
    beta.blocks.splice(2, 1); await writeFile(sourcePath, JSON.stringify(beta)); await expect(embedded()).not.toContainText('A circular reference was stopped.', { timeout: 15000 })
    await actions('Reading mode'); await expect(embedded()).toContainText('Live source revision.')
    await expect(embedded().getByLabel('Reference actions', { exact: true })).toHaveCount(0)
    await expect(editor().getByRole('button', { name: 'Edit document', exact: true })).toBeVisible()
    await editor().getByRole('button', { name: 'Edit document', exact: true }).click()
    await embedded().getByLabel('Reference actions', { exact: true }).click()
    await embedded().getByRole('button', { name: 'Update saved copy', exact: true }).click()
    await expect.poll(async () => JSON.stringify((await disk()).blocks.find(block => block.type === 'rove.reference')?.props?.snapshot)).toContain('Live source revision.')
    await body('anchor').click(); await page.keyboard.press('Control+z')
    await expect.poll(async () => JSON.stringify((await disk()).blocks.find(block => block.type === 'rove.reference')?.props?.snapshot)).toContain('Original rich paragraph.')
    await expect(embedded()).toContainText('Live source revision.')
    await page.keyboard.press('Control+Shift+z')
    await expect.poll(async () => JSON.stringify((await disk()).blocks.find(block => block.type === 'rove.reference')?.props?.snapshot)).toContain('Live source revision.')
    await embedded().getByLabel('Reference actions', { exact: true }).click()
    await embedded().getByRole('button', { name: 'Make independent copy', exact: true }).click()
    await expect(embedded()).toHaveCount(0); await expect(editor().locator('.bn-editor')).toContainText('Live source revision.')
    await body('anchor').click(); await page.keyboard.press('Control+z'); await expect(embedded()).toContainText('Live source revision.')
    await expect.poll(async () => (await disk()).blocks.filter(block => block.type === 'rove.reference').length).toBe(1)
    await expect(editor().getByRole('status').filter({ hasText: /^Saved locally$/ })).toBeVisible()
    const beforeRestart = await readFile(ownerPath, 'utf8')
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await expect(page.getByRole('button', { name: 'Enable', exact: true })).toBeVisible(); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await openEditor()
    await expect(embedded()).toContainText('Live source revision.'); expect(await readFile(ownerPath, 'utf8')).toBe(beforeRestart)
    await app!.close(); app = undefined; await launch(); await expect(embedded()).toContainText('Live source revision.')
    const preferences = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const chinese = page.getByRole('region', { name: zh['Document editor'], exact: true })
    await expect(chinese.locator('[data-document-reference]')).toContainText(zh['Linked content'])
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }))
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
    const narrowReference = chinese.locator('[data-document-reference]')
    await expect.poll(() => narrowReference.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-reference-chinese-light.png') })
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
