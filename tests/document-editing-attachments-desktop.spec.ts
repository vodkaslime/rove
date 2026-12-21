import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openModules, selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { openSourceFile } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('storage review retains native undo, source undo and another module’s inactive draft without altering editing', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-editing-attachments-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/document-editing-attachments-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), nativePath = join(root, 'Notes/native.rove.json'), sourcePath = join(root, 'Notes/source.md'), peerPath = join(root, 'Notes/peer.md')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const assets = new Map<string, string>()
  for (const name of ['native.txt', 'source.txt', 'peer.txt']) {
    const bytes = Buffer.from('Retain ' + name), path = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/' + name
    await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), bytes); assets.set(name, path)
  }
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Editing attachments', createdAt: '2026-12-13T00:00:00Z', updatedAt: '2026-12-13T00:00:00Z', tags: [], properties: {}, blocks: [
    { id: 'resource', type: 'paragraph', content: [{ type: 'link', href: 'rove-asset:' + encodeURIComponent(assets.get('native.txt')!) + '#text%2Fplain', content: [{ type: 'text', text: 'Original attachment', styles: {} }] }] },
    { id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Keep writing here.', styles: {} }] },
  ] }
  await writeFile(nativePath, JSON.stringify(native)); await writeFile(sourcePath, '# Source\n'); await writeFile(peerPath, '# Peer\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const library = () => page.getByRole('dialog', { name: 'Document attachments', exact: true })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const action = async (name: string) => { await shell().getByLabel(/^(Document actions|Editor actions)$/).click(); await shell().getByRole('button', { name, exact: true }).click() }
  const review = async () => { await action('Document attachments'); await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled(); await library().getByLabel('Attachment scope', { exact: true }).selectOption('all') }
  const close = () => library().getByRole('button', { name: 'Close document panel', exact: true }).click()
  const choose = async (name: string) => {
    await shell().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
  }
  const openBuiltin = async () => { await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-14000) })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  const deleteNative = async () => {
    await shell().locator('[data-id="resource"] .bn-inline-content').hover()
    await page.getByRole('button', { name: 'Open block menu', exact: true }).click(); await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
    await expect.poll(async () => (JSON.parse(await readFile(nativePath, 'utf8')) as NoteDocument).blocks.some(block => block.id === 'resource')).toBe(false)
    // Remove saved history only in this private fixture to isolate the live undo owner.
    await rm(join(root, '.rove/documents/history'), { recursive: true, force: true })
  }
  try {
    await launch(); await deleteNative(); await review()
    await library().getByLabel('Search attachments', { exact: true }).fill('native.txt')
    await expect(library().getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Editing session')
    await library().getByLabel('Attachment usage', { exact: true }).selectOption('none'); await expect(library()).toContainText('No attachments match.')
    await library().getByLabel('Attachment usage', { exact: true }).selectOption('all')
    await page.screenshot({ path: join(artifacts, '01-native-undo-ownership.png') }); await close()
    await shell().locator('[data-id="body"] .bn-inline-content').click(); await page.keyboard.press('Control+z')
    await expect(shell().locator('[data-id="resource"]').first()).toContainText('Original attachment')
    await expect.poll(async () => (JSON.parse(await readFile(nativePath, 'utf8')) as NoteDocument).blocks.some(block => block.id === 'resource')).toBe(true)
    await deleteNative()

    await choose('source.md'); await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const linked = '# Source\n[Source](' + assets.get('source.txt')!.slice('Notes/'.length) + ')\n'
    await text().fill(linked); await expect.poll(() => readFile(sourcePath, 'utf8')).toBe(linked)
    await text().fill('# Source\n'); await expect.poll(() => readFile(sourcePath, 'utf8')).toBe('# Source\n')
    await rm(join(root, '.rove/documents/file-history'), { recursive: true, force: true })
    await review(); await library().getByLabel('Search attachments', { exact: true }).fill('source.txt')
    await expect(library().getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Editing session'); await close()
    await text().focus(); await text().press('Control+z'); await expect.poll(() => readFile(sourcePath, 'utf8')).toBe(linked)
    await text().press('Control+Shift+z'); await expect.poll(() => readFile(sourcePath, 'utf8')).toBe('# Source\n')
    await rm(join(root, '.rove/documents/file-history'), { recursive: true, force: true })

    await openModules(page); await page.getByRole('button', { name: 'New module', exact: true }).click()
    await page.getByText('Start from a template', { exact: true }).click(); await page.getByLabel('Module name', { exact: true }).fill('draft-holder')
    await page.getByLabel('Module template', { exact: true }).selectOption('text-editor'); await page.getByRole('button', { name: 'Create module', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await action('Open source editor')
    await shell().getByRole('button', { name: 'Editor settings', exact: true }).click(); await shell().getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await shell().getByRole('button', { name: 'Apply editor preferences', exact: true }).click(); await expect(shell()).toContainText('Editor preferences applied.')
    await shell().getByRole('button', { name: 'Close editor panel', exact: true }).click(); await openSourceFile(page, 'Notes/peer.md')
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await text().fill('# Peer\n[Peer](' + assets.get('peer.txt')!.slice('Notes/'.length) + ')\n')
    expect(await readFile(peerPath, 'utf8')).toBe('# Peer\n')
    await openBuiltin(); await review(); await library().getByLabel('Search attachments', { exact: true }).fill('peer.txt')
    await expect(library().getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Unsaved draft')
    await expect(library().getByText('peer.md', { exact: true })).toHaveCount(1)
    await expect(library().getByRole('button', { name: 'peer.md', exact: true })).toHaveCount(0)
    await page.screenshot({ path: join(artifacts, '02-peer-draft.png') }); await close()
    await selectModule(page, 'draft-holder'); await moduleAction(page, page.getByRole('article', { name: 'Saved module draft-holder', exact: true }), 'Disable')
    await openBuiltin(); await review(); await library().getByLabel('Search attachments', { exact: true }).fill('peer.txt')
    await expect(library().getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Unsaved draft'); await close()

    await app!.close(); app = undefined; await launch(); await review()
    await library().getByLabel('Search attachments', { exact: true }).fill('peer.txt')
    await expect(library().getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Unsaved draft')
    await library().getByLabel('Search attachments', { exact: true }).fill(''); await library().getByLabel('Attachment usage', { exact: true }).selectOption('none')
    await expect(library().getByRole('navigation', { name: 'Attachments', exact: true }).getByRole('button')).toHaveCount(2)
    expect(await readFile(peerPath, 'utf8')).toBe('# Peer\n')
    for (const [name, path] of assets) expect(await readFile(join(root, path), 'utf8')).toBe('Retain ' + name)
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const nativeWindow = await app!.browserWindow(page); await nativeWindow.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(520, 700) })
    const translated = page.getByRole('dialog', { name: zh['Document attachments'], exact: true })
    await translated.getByLabel(zh['Attachment storage'], { exact: true }).click()
    expect(await translated.evaluate(node => node.scrollWidth <= node.clientWidth && node.getBoundingClientRect().right <= innerWidth)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-restarted-chinese-light.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally {
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
