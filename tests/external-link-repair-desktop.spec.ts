import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { MessageKey } from '../packages/runtime/src/i18n/index.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('outside-move link repair preserves exact files, native backlinks, media, restart hints and reviewed originals', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(resolve('.artifacts/external-links-workspace-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, evidence, join(root, 'docs'), join(root, 'Notes/Moved')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json'), old = 'docs/writing.md', path = 'Notes/Moved/writing.md', nativePath = 'Notes/native.rove.json'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff# Moving writing\r\n\n![Local picture](image.svg)\n\n[Peer](peer.md)\r\n\nKeep this exact source.\n'
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#7d9b51"/></svg>'
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native reference', createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'p', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId(old) }), content: [{ type: 'text', text: 'Read writing', styles: {} }] }] }] }
  await writeFile(join(root, nativePath), JSON.stringify(native)); await writeFile(join(root, old), original)
  await writeFile(join(root, 'docs/peer.md'), '# Peer\n'); await writeFile(join(root, 'docs/image.svg'), svg)
  await writeFile(join(root, 'index.md'), '# Index\n[Writing](docs/writing.md)\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false, chinese = false
  const errors: string[] = [], pids: number[] = [], tr = (key: MessageKey) => chinese ? zh[key] : key
  const source = () => page.getByRole('region', { name: tr('Text editor'), exact: true })
  const repair = () => page.getByRole('dialog', { name: tr('Repair moved-file links'), exact: true })
  const action = async (name: MessageKey) => {
    const shell = source().or(page.getByRole('region', { name: tr('Document editor'), exact: true }))
    const button = shell.getByRole('button', { name: tr(name), exact: true })
    if (!await button.isVisible()) await shell.getByLabel(tr('Document actions'), { exact: true }).or(shell.getByLabel(tr('Editor actions'), { exact: true })).click()
    await button.click()
  }
  const read = (file: string) => readFile(join(root, file), 'utf8')
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.stack || error.message))
    await waitForNativeStartup(page)
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1180, 850)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  try {
    await launch(); await action('Open source editor'); await openSourceFile(page, old)
    await expect.poll(() => source().getByRole('img', { name: 'Local picture' }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await rename(join(root, old), join(root, path))
    await expect(source().getByRole('tab', { name: 'writing.md', exact: true })).toHaveAttribute('title', path, { timeout: 15000 })
    await app!.close(); app = undefined; await launch()
    await action('Repair moved-file links')
    await expect(repair().getByLabel('Former file location', { exact: true })).toHaveValue(old)
    await repair().getByRole('button', { name: 'Preview link repair', exact: true }).click()
    await expect(repair().getByRole('button', { name: 'Apply link repair', exact: true })).toBeEnabled()
    const changes = repair().getByRole('region', { name: 'Proposed link changes', exact: true })
    await changes.locator('summary').filter({ hasText: path }).click()
    await changes.locator('summary').filter({ hasText: nativePath }).click()
    await expect(changes).toContainText('../../docs/image.svg')
    await expect(changes).toContainText(documentLink({ documentId: libraryFileId(path) }))
    await page.screenshot({ path: join(evidence, '01-review-dark.png') })
    await writeFile(join(root, old), '# Reused former path\n')
    await repair().getByRole('button', { name: 'Apply link repair', exact: true }).click()
    await expect(repair().getByRole('alert')).toContainText('former file location is occupied')
    expect(await read(old)).toBe('# Reused former path\n'); expect(await read(path)).toBe(original)
    await rm(join(root, old))
    await repair().getByRole('button', { name: 'Preview link repair', exact: true }).click()
    await repair().getByRole('button', { name: 'Apply link repair', exact: true }).click()
    await expect(repair()).toHaveCount(0)
    const repaired = original.replace('(image.svg)', '(../../docs/image.svg)').replace('(peer.md)', '(../../docs/peer.md)')
    expect(await read(path)).toBe(repaired); expect(await read('index.md')).toBe('# Index\n[Writing](Notes/Moved/writing.md)\n')
    expect(await read(nativePath)).toContain(documentLink({ documentId: libraryFileId(path) })); expect(await read('docs/image.svg')).toBe(svg)
    await expect.poll(() => source().getByRole('img', { name: 'Local picture' }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await source().getByRole('combobox', { name: 'Markdown view', exact: true }).selectOption('source')
    const editor = source().getByRole('textbox', { name: 'Editor text', exact: true })
    await editor.press('Control+End'); await page.keyboard.insertText('Continue writing.\n')
    await expect.poll(() => read(path)).toContain('Continue writing.')
    await editor.press('Control+z'); await expect.poll(() => read(path)).toBe(repaired)
    await source().getByRole('combobox', { name: 'Markdown view', exact: true }).selectOption('live')
    await page.screenshot({ path: join(evidence, '02-media-after-repair.png') })
    await app!.close(); app = undefined; await launch()
    await action('Repair moved-file links'); await expect(repair().getByLabel('Former file location', { exact: true })).toHaveValue('')
    await page.keyboard.press('Escape'); await expect(repair()).toHaveCount(0)
    await action('File move recovery')
    const recovery = page.getByRole('dialog', { name: 'File move recovery', exact: true })
    await recovery.getByRole('button').filter({ hasText: old + ' → ' + path }).click()
    await expect(recovery).toContainText('Link repair completed')
    const savedOriginal = join(root, '.downloaded-original.md')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), savedOriginal))
    await recovery.getByRole('listitem').filter({ has: page.getByText(path, { exact: true }) }).filter({ has: page.getByRole('button', { name: 'Download original', exact: true }) }).getByRole('button', { name: 'Download original', exact: true }).click()
    await expect.poll(() => readFile(savedOriginal, 'utf8').catch(() => null)).toBe(original)
    await recovery.getByRole('button', { name: 'Close', exact: true }).click()
    await mkdir(join(root, 'bundle')); await writeFile(join(root, 'bundle/a.md'), '# Bundle\n![Bundled image](image.svg)\n')
    await writeFile(join(root, 'bundle/image.svg'), svg); await writeFile(join(root, 'bundle-link.md'), '[Bundle](bundle/a.md)\n')
    await openSourceFile(page, 'bundle/a.md')
    await rename(join(root, 'bundle'), join(root, 'Notes/Bundle'))
    await expect(source().getByRole('tab', { name: 'a.md', exact: true })).toHaveAttribute('title', 'Notes/Bundle/a.md', { timeout: 15000 })
    const currentSettings = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...currentSettings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(source()).toBeVisible()
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(620, 850) }))
    await action('Repair moved-file links')
    await expect(repair().getByLabel(tr('Former file location'), { exact: true })).toHaveValue('bundle/a.md')
    await repair().getByRole('checkbox').uncheck()
    await repair().getByRole('button', { name: tr('Preview link repair'), exact: true }).click()
    await expect(repair().getByRole('button', { name: tr('Apply link repair'), exact: true })).toBeEnabled()
    expect(await repair().evaluate(node => node.scrollWidth <= node.clientWidth + 1 && node.getBoundingClientRect().bottom <= innerHeight)).toBe(true)
    await page.screenshot({ path: join(evidence, '03-folder-chinese-light.png') })
    await repair().getByRole('button', { name: tr('Apply link repair'), exact: true }).focus(); await page.keyboard.press('Enter')
    await expect(repair()).toHaveCount(0)
    expect(await read('Notes/Bundle/a.md')).toBe('# Bundle\n![Bundled image](image.svg)\n')
    expect(await read('bundle-link.md')).toBe('[Bundle](Notes/Bundle/a.md)\n')
    await expect.poll(() => source().getByRole('img', { name: 'Bundled image' }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    succeeded = true
  } finally {
    if (page && !page.isClosed() && !succeeded) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, succeeded, errors, pids }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
