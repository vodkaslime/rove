import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'
import { resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { MessageKey } from '../packages/runtime/src/i18n/index.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('outside folder repair keeps mixed notes and media connected through reviewed writes, originals, undo and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(resolve('.artifacts/external-folder-workspace-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, evidence, join(root, 'Notes/Old/nested'), join(root, 'Notes/Old/empty'), join(root, 'Notes/Deep')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json'), old = 'Notes/Old', current = 'Notes/Deep/Moved'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff# Folder writing\r\n\n![Local picture](image.svg)\n\n[B](nested/b.md) [Outside](../../outside.md)\r\n\nKeep this source.\n'
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="64"><rect width="128" height="64" fill="#6e9252"/></svg>', bytes = Buffer.from([0, 255, 2, 0])
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Folder media', createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'image', type: 'image', props: { url: resourceUrl(old + '/image.svg'), caption: 'Native folder picture' } }, { id: 'p', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId(old + '/a.md') }), content: [{ type: 'text', text: 'Read writing', styles: {} }] }] }] }
  await writeFile(join(root, old, 'native.rove.json'), JSON.stringify(native)); await writeFile(join(root, old, 'a.md'), original)
  await writeFile(join(root, old, 'nested/b.md'), '# B\n[A](../a.md)\n'); await writeFile(join(root, old, 'image.svg'), svg)
  await writeFile(join(root, old, 'data.bin'), bytes); await writeFile(join(root, 'outside.md'), '# Outside\n[A](Notes/Old/a.md) ![Picture](Notes/Old/image.svg)\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false, chinese = false
  const errors: string[] = [], pids: number[] = [], tr = (key: MessageKey) => chinese ? zh[key] : key
  const source = () => page.getByRole('region', { name: tr('Text editor'), exact: true })
  const shell = () => source().or(page.getByRole('region', { name: tr('Document editor'), exact: true }))
  const repair = () => page.getByRole('dialog', { name: tr('Repair moved-folder links'), exact: true })
  const action = async (name: MessageKey) => {
    const button = shell().getByRole('button', { name: tr(name), exact: true })
    if (!await button.isVisible()) await shell().getByLabel(tr('Document actions'), { exact: true }).or(shell().getByLabel(tr('Editor actions'), { exact: true })).click()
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
    await launch(); await action('Open source editor'); await openSourceFile(page, old + '/nested/b.md'); await openSourceFile(page, old + '/a.md')
    await expect.poll(() => source().getByRole('img', { name: 'Local picture' }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(128)
    await rename(join(root, old), join(root, current))
    await expect(source().getByRole('tab', { name: 'a.md', exact: true })).toHaveAttribute('title', current + '/a.md', { timeout: 15000 })
    await action('Repair moved-folder links')
    await repair().getByLabel('Former folder location', { exact: true }).fill(old)
    await repair().getByLabel('Current folder location', { exact: true }).fill(current)
    await repair().getByRole('button', { name: 'Preview link repair', exact: true }).click()
    await expect(repair().getByRole('button', { name: 'Apply link repair', exact: true })).toBeEnabled()
    const changes = repair().getByRole('region', { name: 'Proposed link changes', exact: true })
    await changes.locator('summary').filter({ hasText: current + '/native.rove.json' }).click()
    await changes.locator('summary').filter({ hasText: current + '/a.md' }).click()
    await expect(changes).toContainText(resourceUrl(current + '/image.svg')); await expect(changes).toContainText('../../../outside.md')
    await page.screenshot({ path: join(evidence, '01-folder-review.png') })
    await writeFile(join(root, current, 'image.svg'), '<svg>Outside bytes</svg>')
    await repair().getByRole('button', { name: 'Apply link repair', exact: true }).click()
    await expect(repair().getByRole('alert')).toContainText('folder changed')
    expect(await read(current + '/a.md')).toBe(original)
    await writeFile(join(root, current, 'image.svg'), svg)
    await repair().getByRole('button', { name: 'Preview link repair', exact: true }).click()
    await repair().getByRole('button', { name: 'Apply link repair', exact: true }).focus(); await page.keyboard.press('Enter')
    await expect(repair()).toHaveCount(0)
    const repaired = original.replace('(../../outside.md)', '(../../../outside.md)')
    expect(await read(current + '/a.md')).toBe(repaired); expect(await read(current + '/nested/b.md')).toBe('# B\n[A](../a.md)\n')
    expect(await read('outside.md')).toBe('# Outside\n[A](Notes/Deep/Moved/a.md) ![Picture](Notes/Deep/Moved/image.svg)\n')
    expect(await readFile(join(root, current, 'data.bin'))).toEqual(bytes); expect((await stat(join(root, current, 'empty'))).isDirectory()).toBe(true)
    await expect(readFile(join(root, old, 'a.md'))).rejects.toMatchObject({ code: 'ENOENT' })
    const repairedNative = JSON.parse(await read(current + '/native.rove.json')) as NoteDocument
    expect(repairedNative.id).toBe(native.id); expect(repairedNative.blocks[0]?.props?.url).toBe(resourceUrl(current + '/image.svg'))
    await source().getByRole('combobox', { name: 'Markdown view', exact: true }).selectOption('source')
    const editor = source().getByRole('textbox', { name: 'Editor text', exact: true })
    await editor.press('Control+End'); await page.keyboard.insertText('Continue writing.\n')
    await expect.poll(() => read(current + '/a.md')).toContain('Continue writing.')
    await editor.press('Control+z'); await expect.poll(() => read(current + '/a.md')).toBe(repaired)
    await shell().getByRole('tab', { name: 'Folder media', exact: true }).click()
    await expect.poll(() => shell().locator('[data-id="image"] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(128)
    await page.screenshot({ path: join(evidence, '02-native-media.png') })
    await app!.close(); app = undefined; await launch()
    await expect.poll(() => shell().locator('[data-id="image"] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(128)
    await action('File move recovery')
    const recovery = page.getByRole('dialog', { name: 'File move recovery', exact: true })
    await recovery.getByRole('button').filter({ hasText: old + ' → ' + current }).click()
    await expect(recovery).toContainText('Link repair completed')
    const originalPath = join(root, '.original.md')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), originalPath))
    await recovery.getByRole('listitem').filter({ has: page.getByText(current + '/a.md', { exact: true }) }).filter({ has: page.getByRole('button', { name: 'Download original', exact: true }) }).getByRole('button', { name: 'Download original', exact: true }).click()
    await expect.poll(() => readFile(originalPath, 'utf8').catch(() => null)).toBe(original)
    const configuration = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...configuration, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(620, 850) }))
    const localized = page.getByRole('dialog', { name: tr('File move recovery'), exact: true })
    await expect(localized).toBeVisible()
    expect(await localized.evaluate(node => node.scrollWidth <= node.clientWidth + 1 && node.getBoundingClientRect().bottom <= innerHeight)).toBe(true)
    await page.screenshot({ path: join(evidence, '03-recovery-chinese.png') })
    await localized.getByRole('button', { name: tr('Close'), exact: true }).click()
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    succeeded = true
  } finally {
    if (page && !page.isClosed() && !succeeded) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, succeeded, errors, pids }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
