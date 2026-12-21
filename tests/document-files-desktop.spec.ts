import { libraryAction, libraryFilters } from './editor-actions.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('documents organize actual files and restore from Trash with media, history, favorites and collision protection', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-files-desktop-')), profile = join(root, 'profile'), artifacts = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'Notes'))
  const settingsPath = join(profile, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYZkAAAAASUVORK5CYII=', 'base64')
  const assetPath = 'Notes/assets/' + createHash('sha256').update(png).digest('hex') + '/image.png'
  await mkdir(join(root, assetPath, '..'), { recursive: true }); await writeFile(join(root, assetPath), png)
  const note = (title: string): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-10T00:00:00.000Z', tags: [], properties: {}, blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Writing that should travel with this document.', styles: {} }] }] })
  const alpha = note('Alpha'), beta = note('Beta')
  alpha.blocks.push({ id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(assetPath) + '#image%2Fpng', caption: 'Local picture', name: 'image.png', previewWidth: 120 } })
  await writeFile(join(root, 'Notes/alpha.rove.json'), JSON.stringify(alpha)); await writeFile(join(root, 'Notes/beta.rove.json'), JSON.stringify(beta))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page
  const errors: string[] = [], consoleErrors: string[] = []; let stderr = ''
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  }
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const library = () => editor().getByRole('navigation', { name: 'Document library', exact: true })
  const title = () => editor().getByRole('textbox', { name: 'Document title', exact: true })
  const action = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name, exact: true }).click() }
  const maximizeEditor = async () => {
    const button = page!.locator('.terminal-tabset').filter({ has: page!.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click()
  }
  const openEditor = async () => { await selectModule(page!, 'Text editor'); await page!.getByRole('button', { name: 'Open view', exact: true }).click(); await maximizeEditor() }
  const read = async (path: string) => JSON.parse(await readFile(join(root, path), 'utf8')) as NoteDocument
  const imageLoaded = () => editor().locator('[data-id=picture] img').evaluateAll(images => images.length === 1 && (images[0] as HTMLImageElement).naturalWidth > 0)
  try {
    await launch(); await page!.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page!, 'Text editor'); await page!.getByRole('button', { name: 'Enable', exact: true }).click(); await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await maximizeEditor()
    await expect(title()).toHaveValue('Alpha'); await expect.poll(imageLoaded).toBe(true)
    await expect(library()).toBeVisible()
    await app!.browserWindow(page!).then(window => window.evaluate(win => { win.setMinimumSize(600, 600); win.setContentSize(760, 740) }))
    await expect(library()).not.toBeVisible()
    await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    await expect(library()).toBeVisible()
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setContentSize(1440, 863)))
    await expect(library()).toBeVisible()
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Add to favorites', exact: true }).click()
    await libraryAction(page!, 'New document folder')
    const newFolder = page!.getByRole('dialog', { name: 'New document folder', exact: true })
    await newFolder.getByLabel('Folder name', { exact: true }).fill('Writing')
    await newFolder.getByRole('button', { name: 'Create folder', exact: true }).click()
    await expect(newFolder).not.toBeVisible(); await libraryFilters(page!); await expect(library().getByLabel('Folder', { exact: true })).toHaveValue('Notes/Writing')
    await editor().getByRole('button', { name: 'New document', exact: true }).click()
    await title().fill('In my folder')
    await expect.poll(async () => (await readdir(join(root, 'Notes/Writing'))).filter(path => path.endsWith('.rove.json')).length).toBe(1)
    const createdPath = 'Notes/Writing/' + (await readdir(join(root, 'Notes/Writing')))[0]!
    await expect.poll(async () => (await read(createdPath)).title).toBe('In my folder')
    await title().press('Control+p')
    const switcher = page!.getByRole('dialog', { name: 'Switch document', exact: true })
    await switcher.getByRole('combobox').fill('Alpha'); await switcher.getByRole('combobox').press('Enter')
    await expect(title()).toHaveValue('Alpha')
    await action('Move or rename document')
    const location = () => page!.getByRole('dialog', { name: 'Move or rename document', exact: true })
    await location().getByLabel('File name', { exact: true }).fill('renamed')
    await location().getByLabel('Location', { exact: true }).selectOption('Notes/Writing')
    await page!.screenshot({ path: join(artifacts, '01-location.png') })
    await location().getByRole('button', { name: 'Apply location', exact: true }).click(); await expect(location()).not.toBeVisible()
    const movedPath = 'Notes/Writing/renamed.rove.json'
    expect((await read(movedPath)).id).toBe(alpha.id)
    await expect.poll(async () => (await readdir(join(root, 'Notes'))).includes('alpha.rove.json')).toBe(false)
    await expect.poll(imageLoaded).toBe(true)
    await editor().locator('[data-id=body] .bn-inline-content').fill('Updated after moving. 中文内容。')
    await expect.poll(async () => JSON.stringify((await read(movedPath)).blocks)).toContain('Updated after moving.')
    await action('Duplicate document'); await expect(title()).toHaveValue('Alpha (Copy)')
    await expect.poll(async () => (await readdir(join(root, 'Notes/Writing'))).filter(path => path.endsWith('.rove.json')).length).toBe(3)
    await library().getByLabel('Show documents', { exact: true }).selectOption('favorites')
    await library().locator('button').filter({ has: page!.locator('strong').filter({ hasText: 'Alpha' }) }).click()
    await expect(title()).toHaveValue('Alpha')
    await action('Move to Trash')
    const trash = () => editor().getByRole('complementary', { name: 'Document Trash', exact: true })
    await expect(trash()).toBeVisible()
    await expect.poll(async () => (await readdir(join(root, 'Notes/Writing'))).includes('renamed.rove.json')).toBe(false)
    await trash().getByRole('button').filter({ has: page!.getByText('Alpha', { exact: true }) }).click()
    const occupant = note('New occupant')
    await writeFile(join(root, movedPath), JSON.stringify(occupant))
    await trash().getByRole('button', { name: 'Restore document', exact: true }).click()
    await expect(trash().getByRole('alert')).toContainText('already exists')
    expect((await read(movedPath)).id).toBe(occupant.id)
    const restoredPath = 'Notes/Writing/recovered.rove.json'
    await trash().getByLabel('Restore location', { exact: true }).fill(restoredPath)
    await page!.screenshot({ path: join(artifacts, '02-trash-collision.png') })
    await trash().getByRole('button', { name: 'Restore document', exact: true }).click()
    await expect(trash().getByRole('status')).toHaveText('Document restored.')
    await expect(title()).toHaveValue('Alpha'); await expect.poll(imageLoaded).toBe(true)
    expect((await read(restoredPath)).id).toBe(alpha.id)
    expect((await read(restoredPath)).blocks.some(block => block.id === 'picture')).toBe(true)
    expect(await readFile(join(root, assetPath))).toEqual(png)
    await trash().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await action('Version history')
    const history = editor().getByRole('dialog', { name: 'Version history', exact: true })
    await expect(history.getByRole('navigation').getByRole('button').first()).toBeVisible()
    await history.getByRole('button', { name: 'Close document panel', exact: true }).click()
    await app!.close(); app = undefined
    await launch(); await openEditor(); await expect(title()).toHaveValue('Alpha'); await expect.poll(imageLoaded).toBe(true)
    await library().getByLabel('Show documents', { exact: true }).selectOption('favorites')
    await expect(library().locator('strong')).toHaveText('☆ Alpha')
    await writeFile(join(root, restoredPath), JSON.stringify({ ...await read(restoredPath), title: 'Outside writer' }))
    await action('Move or rename document'); await location().getByLabel('File name', { exact: true }).fill('should-not-move')
    await location().getByRole('button', { name: 'Apply location', exact: true }).click()
    await expect(location().getByRole('alert')).toContainText('changed outside')
    expect((await read(restoredPath)).title).toBe('Outside writer')
    await location().getByRole('button', { name: 'Cancel', exact: true }).click()
    const settings = JSON.parse(await readFile(settingsPath, 'utf8')); settings.locale = { preference: 'zh' }; await writeFile(settingsPath, JSON.stringify(settings))
    const translated = page!.getByRole('region', { name: zh['Document editor'], exact: true })
    await translated.getByLabel(zh['Document library actions'], { exact: true }).click()
    await translated.getByRole('button', { name: zh['New document folder'], exact: true }).click()
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(980, 760)))
    const dialog = page!.getByRole('dialog', { name: zh['New document folder'], exact: true })
    await expect(dialog).toBeVisible(); await page!.screenshot({ path: join(artifacts, '03-chinese-narrow-folder.png') })
    await dialog.getByRole('button', { name: zh['Close document panel'], exact: true }).click()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
