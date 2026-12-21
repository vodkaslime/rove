import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, open, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('attachments retain exact recovery copies and support reviewed permanent deletion through restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-cleanup-')), profile = join(root, 'profile'), settings = join(profile, 'settings.json')
  const artifacts = await mkdtemp(resolve('.artifacts/attachment-cleanup-desktop-'))
  console.log('Attachment cleanup evidence: ' + artifacts)
  await mkdir(profile); await mkdir(join(root, 'Notes')); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const asset = async (name: string) => {
    const path = 'Notes/assets/' + createHash('sha256').update(name).digest('hex') + '/' + name
    await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), name); return path
  }
  const unused = await asset('unused.txt'), used = await asset('used.txt'), stale = await asset('stale.txt')
  const note = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Attachments', createdAt: '2026-12-13T00:00:00Z', updatedAt: '2026-12-13T00:00:00Z', tags: [], properties: {},
    blocks: [{ id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Keep this document intact.', styles: {} }] }, { id: 'file', type: 'file', props: { url: 'rove-asset:' + encodeURIComponent(used) + '#text%2Fplain', name: 'used.txt' } }] }
  const notePath = join(root, 'Notes/attachments.rove.json'); await writeFile(notePath, JSON.stringify(note))
  const held = await open(join(root, unused), 'r+')
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = []
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  const library = () => page.getByRole('dialog', { name: 'Document attachments', exact: true })
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const openLibrary = async () => {
    await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name: 'Document attachments', exact: true }).click()
    await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
  }
  const launch = async (expectedTitle = 'Attachments') => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(expectedTitle)
  }
  const checkPreview = async () => {
    await library().getByRole('button', { name: 'Review unused files', exact: true }).click()
    await expect(library().getByRole('button', { name: 'Review unused files', exact: true })).toBeEnabled()
    await expect(library().getByRole('checkbox', { name: 'Select reviewed files', exact: true })).toBeVisible()
  }
  const download = async (name: string) => {
    const target = join(artifacts, name.replaceAll(' ', '-') + '.txt')
    await app!.browserWindow(page).then(window => window.evaluate((win, destination) => {
      win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(destination))
    }, target))
    await library().getByRole('link', { name, exact: true }).click()
    await expect.poll(async () => readFile(target, 'utf8').catch(() => undefined)).not.toBeUndefined()
    return readFile(target, 'utf8')
  }
  try {
    await launch(); await openLibrary()
    await library().getByRole('button', { name: 'Unused attachments', exact: true }).click(); await checkPreview()
    const unusedPanel = library().getByRole('region', { name: 'Unused attachments', exact: true })
    await expect(unusedPanel.getByRole('checkbox')).toHaveCount(3)
    await expect(unusedPanel.getByRole('checkbox', { name: /^used\.txt/ })).toHaveCount(0)
    await unusedPanel.getByRole('checkbox', { name: /^stale\.txt/ }).check()
    await writeFile(join(root, stale), 'Outside edit after preview')
    await unusedPanel.getByRole('button', { name: 'Move selected files to attachment Trash', exact: true }).click()
    await expect(unusedPanel.getByRole('alert')).toContainText('changed')
    expect(await readFile(join(root, stale), 'utf8')).toBe('Outside edit after preview')
    expect(await readFile(join(root, unused), 'utf8')).toBe('unused.txt')
    await checkPreview(); await unusedPanel.getByRole('checkbox', { name: /^unused\.txt/ }).check()
    await page.screenshot({ path: join(artifacts, '01-review-dark.png') })
    await unusedPanel.getByRole('button', { name: 'Move selected files to attachment Trash', exact: true }).click()
    await expect(unusedPanel.getByRole('status')).toContainText('Files moved to attachment Trash.')
    await expect.poll(async () => readFile(join(root, unused)).then(() => false, error => error.code === 'ENOENT')).toBe(true)
    expect(await readFile(join(root, used), 'utf8')).toBe('used.txt')
    await held.truncate(0); await held.writeFile('Late outside content'); await held.sync()
    await library().getByRole('button', { name: 'Back to attachments', exact: true }).click()
    await library().getByRole('button', { name: 'Attachment Trash', exact: true }).click()
    await library().getByText(/^unused\.txt ·/).click()
    await expect(library().getByRole('link', { name: 'Download captured file', exact: true })).toBeVisible()
    expect(await download('Download reviewed copy')).toBe('unused.txt')
    expect(await download('Download captured file')).toBe('Late outside content')
    await writeFile(join(root, unused), 'Competing path')
    await library().getByRole('button', { name: 'Restore captured file', exact: true }).click()
    await expect(library().getByRole('alert')).toContainText('occupied')
    expect(await readFile(join(root, unused), 'utf8')).toBe('Competing path')
    await rm(join(root, unused)); await page.screenshot({ path: join(artifacts, '02-trash-dark.png') })
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await app!.close(); app = undefined; await launch(); await openLibrary()
    await library().getByRole('button', { name: 'Attachment Trash', exact: true }).click(); await library().getByText(/^unused\.txt ·/).click()
    await library().getByRole('button', { name: 'Restore reviewed copy', exact: true }).click()
    await expect.poll(() => readFile(join(root, unused), 'utf8').catch(error => { if (error.code === 'ENOENT') return undefined; throw error })).toBe('unused.txt')
    await expect(library().getByText(/^unused\.txt ·.*Restored/)).toBeVisible()
    const trashDirectory = join(root, '.rove/documents/attachment-trash'), key = (await readdir(trashDirectory))[0]!, retainedPath = join(trashDirectory, key)
    await library().getByRole('button', { name: 'Manage retained copies', exact: true }).click()
    const retention = library().getByRole('region', { name: 'Attachment retention', exact: true })
    await retention.getByRole('button', { name: 'Review retained copies', exact: true }).click()
    await expect(retention.getByRole('status')).toHaveText('No retained copies match this review.')
    await retention.getByLabel('Review copies older than', { exact: true }).selectOption('0')
    await retention.getByRole('button', { name: 'Review retained copies', exact: true }).click()
    await retention.getByRole('checkbox', { name: /^unused\.txt/ }).check()
    await retention.getByRole('button', { name: 'Delete selected copies…', exact: true }).click()
    await expect(retention).toContainText('This cannot be undone.')
    await page.screenshot({ path: join(artifacts, '04-delete-review-dark.png') })
    await retention.getByRole('button', { name: 'Cancel', exact: true }).click()
    expect(await readFile(join(retainedPath, 'reviewed'), 'utf8')).toBe('unused.txt')
    expect(await readFile(join(retainedPath, 'captured'), 'utf8')).toBe('Late outside content')
    await retention.getByRole('button', { name: 'Delete selected copies…', exact: true }).click()
    await held.truncate(0); await held.write('Changed after deletion preview', 0, 'utf8'); await held.sync()
    await retention.getByRole('button', { name: 'Delete copies permanently', exact: true }).click()
    await expect(retention.getByRole('alert')).toContainText('The retained copies changed.')
    expect(await readFile(join(retainedPath, 'reviewed'), 'utf8')).toBe('unused.txt')
    expect(await readFile(join(retainedPath, 'captured'), 'utf8')).toBe('Changed after deletion preview')
    await retention.getByRole('button', { name: 'Back to retained copies', exact: true }).click()
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    const title = editor().getByRole('textbox', { name: 'Document title', exact: true })
    await title.fill('Continue after cleanup')
    await expect.poll(async () => JSON.parse(await readFile(notePath, 'utf8')).title).toBe('Continue after cleanup')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 780) }))
    await writeFile(settings, JSON.stringify({ locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const native = page.getByRole('region', { name: zh['Document editor'], exact: true })
    await native.getByLabel(zh['Document actions'], { exact: true }).click(); await native.getByRole('button', { name: zh['Document attachments'], exact: true }).click()
    const translated = page.getByRole('dialog', { name: zh['Document attachments'], exact: true })
    await expect(translated.getByRole('button', { name: zh.Refresh, exact: true })).toBeEnabled()
    await translated.getByRole('button', { name: zh['Attachment Trash'], exact: true }).click()
    await translated.getByText(/^unused\.txt ·/).click(); await expect(translated.getByRole('link', { name: zh['Download reviewed copy'], exact: true })).toBeVisible()
    await page.screenshot({ path: join(artifacts, '03-trash-chinese-narrow.png') })
    await expect.poll(() => translated.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await translated.getByRole('button', { name: zh['Manage retained copies'], exact: true }).click()
    const nativeRetention = translated.getByRole('region', { name: zh['Attachment retention'], exact: true })
    await nativeRetention.getByLabel(zh['Review copies older than'], { exact: true }).selectOption('0')
    await nativeRetention.getByRole('button', { name: zh['Review retained copies'], exact: true }).click()
    await nativeRetention.getByRole('checkbox', { name: /^unused\.txt/ }).check()
    await nativeRetention.getByRole('button', { name: zh['Delete selected copies…'], exact: true }).click()
    await nativeRetention.getByRole('button', { name: zh['Delete copies permanently'], exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(artifacts, '05-delete-review-chinese-narrow.png') })
    expect(await translated.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await nativeRetention.getByRole('button', { name: zh['Delete copies permanently'], exact: true }).click()
    await expect(nativeRetention.getByRole('status')).toContainText(zh['Removed {size} of retained copies from Trash.'].split('{size}')[0]!)
    expect(await readdir(trashDirectory)).toEqual([])
    expect(await readFile(join(root, unused), 'utf8')).toBe('unused.txt')
    expect(await readFile(join(root, used), 'utf8')).toBe('used.txt')
    await held.truncate(0); await held.write('Outside writer still owns its unlinked inode', 0, 'utf8'); await held.sync()
    expect(await readFile(join(root, unused), 'utf8')).toBe('unused.txt')
    await translated.getByRole('button', { name: zh['Close document panel'], exact: true }).click()
    await app!.close(); app = undefined
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'en' } }))
    await launch('Continue after cleanup'); await openLibrary()
    await library().getByRole('button', { name: 'Attachment Trash', exact: true }).click()
    await expect(library()).toContainText('Attachment Trash is empty.')
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await editor().getByRole('textbox', { name: 'Document title', exact: true }).fill('Continue after retention')
    await expect.poll(async () => JSON.parse(await readFile(notePath, 'utf8')).title).toBe('Continue after retention')
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ errors, note: JSON.parse(await readFile(notePath, 'utf8')), original: await readFile(join(root, unused), 'utf8') }, null, 2))
  } catch (error) {
    await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {})
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify(errors)); throw error
  } finally { await held.close(); await app?.close().catch(() => {}); await rm(root, { recursive: true, force: true }) }
})
