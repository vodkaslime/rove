import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { encodeMarkdownPackage } from '../packages/editor/src/shared/markdown-export.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const { zipSync } = createRequire(resolve('packages/editor/package.json'))('fflate') as { zipSync(files: Record<string, Uint8Array>): Uint8Array }
test('single Markdown imports preserve original files, media and editing while native conversion stays an explicit choice', async ({}, testInfo) => {
  test.setTimeout(240000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-single-markdown-desktop-')), root = join(temporary, 'workspace'), profile = join(root, '.profile'), evidence = testInfo.outputPath('evidence')
  await mkdir(profile, { recursive: true }); await mkdir(join(root, 'Notes')); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Existing note', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: {}, blocks: [] }
  const nativeBytes = JSON.stringify(native); await writeFile(join(root, 'Notes/existing.rove.json'), nativeBytes)
  const original = '\ufeff---\r\naliases: [Other name]\nopaque: {keep: true}\r\n---\n# Incoming writing\r\n\nA **portable** paragraph.\n\n![Diagram](picture.svg)\n\n[Data](data.txt)\r\n\n```md\n[[Unconverted syntax]]\n```\r\n'
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="64"><rect width="120" height="64" fill="#8b9e46"/></svg>'
  const files = { 'note.md': Buffer.from(original), 'picture.svg': Buffer.from(picture), 'data.txt': Buffer.from('exact attachment\n') }
  for (const [path, bytes] of Object.entries(files)) await writeFile(join(temporary, path), bytes)
  const selection = Object.keys(files).map(path => join(temporary, path))
  const zipPath = join(temporary, 'one-page.zip'); await writeFile(zipPath, zipSync(Object.fromEntries(Object.entries(files).map(([path, bytes]) => ['Export/' + path, bytes]))))
  const hiddenPath = join(temporary, 'hidden-source.zip'); await writeFile(hiddenPath, zipSync(Object.fromEntries(Object.entries(files).map(([path, bytes]) => ['.drafts/' + path, bytes]))))
  const packagedSource = original.replaceAll('picture.svg', '../Media/picture.svg').replaceAll('data.txt', '../Media/data.txt')
  const packagePath = join(temporary, 'reading.zip'); await writeFile(packagePath, encodeMarkdownPackage('Writing/note.md', packagedSource, { 'Media/picture.svg': files['picture.svg'], 'Media/data.txt': files['data.txt'] }, ['Reading derivative'], '<h1>Never import this reading copy</h1>'))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const errors: string[] = [], pids: number[] = [], imported: string[] = []
  const t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: new RegExp('^(' + t('Text editor') + '|' + t('Document editor') + ')$') })
  const dialog = () => page.getByRole('dialog', { name: t('Import document'), exact: true })
  const input = () => dialog().getByLabel(t('Document and attachments'), { exact: true })
  const format = () => dialog().getByLabel(t('Import as'), { exact: true })
  const folders = async () => (await readdir(join(root, 'Notes'))).filter(path => path.startsWith('Imported-'))
  const action = async () => {
    await shell().getByLabel(new RegExp('^(' + t('Document actions') + '|' + t('Editor actions') + ')$')).click()
    await shell().getByRole('button', { name: t('Import document'), exact: true }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message)); await waitForNativeStartup(page)
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1280, 900)))
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    const terminal = page.getByRole('button', { name: 'Close Terminal 1', exact: true }); if (await terminal.isVisible()) await terminal.click()
    first = false
  }
  const finish = async () => {
    const before = await folders()
    await dialog().getByRole('button', { name: t('Import Markdown'), exact: true }).click(); await expect(dialog()).toHaveCount(0)
    const folder = (await folders()).find(name => !before.includes(name))!
    expect(folder).toBeTruthy(); imported.push(folder); return 'Notes/' + folder
  }
  const loaded = () => shell().getByRole('img', { name: 'Diagram', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)
  try {
    await launch(); await action(); await input().setInputFiles(selection)
    await expect(format()).toHaveValue('markdown')
    await expect(dialog().getByLabel(t('Included documents'), { exact: true })).toContainText(t('1 document included'))
    expect(await folders()).toEqual([])
    await format().selectOption('document'); await expect(dialog().getByLabel(t('Import preview'), { exact: true })).toContainText('portable')
    await page.screenshot({ path: join(evidence, '01-conversion-preview.png') })
    await format().selectOption('markdown'); await expect(dialog().getByRole('button', { name: t('Import Markdown'), exact: true })).toBeEnabled()
    await page.screenshot({ path: join(evidence, '02-original-preview.png') })
    await dialog().getByRole('button', { name: t('Cancel'), exact: true }).click(); expect(await folders()).toEqual([])
    await action(); await input().setInputFiles(hiddenPath)
    await expect(dialog().getByRole('alert')).toContainText(t('No importable Markdown files were found in this selection.'))
    await expect(format()).toBeEnabled()
    await expect(dialog().getByRole('button', { name: t('Import Markdown'), exact: true })).toBeDisabled()
    await page.screenshot({ path: join(evidence, '06-source-refusal.png') })
    await format().selectOption('document'); await expect(dialog().getByLabel(t('Import preview'), { exact: true })).toContainText('portable')
    await dialog().getByRole('button', { name: t('Cancel'), exact: true }).click(); expect(await folders()).toEqual([])
    await action(); await input().setInputFiles(selection); const firstFolder = await finish(), path = firstFolder + '/note.md'
    expect(await readFile(join(root, path), 'utf8')).toBe(original)
    for (const name of ['picture.svg', 'data.txt'] as const) expect(await readFile(join(root, firstFolder, name))).toEqual(files[name])
    await expect.poll(loaded).toBe(120)
    await shell().getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
    const content = () => shell().locator('.cm-content')
    await content().press('Control+End'); await page.keyboard.insertText('Authored after import.')
    await expect.poll(() => readFile(join(root, path), 'utf8')).toBe(original + 'Authored after import.')
    await content().press('Control+z'); await expect.poll(() => readFile(join(root, path), 'utf8')).toBe(original)
    await content().press('Control+Shift+z'); await expect.poll(() => readFile(join(root, path), 'utf8')).toBe(original + 'Authored after import.')
    await shell().getByLabel(t('Markdown view'), { exact: true }).selectOption('live')
    await page.screenshot({ path: join(evidence, '03-local-writing.png') })
    await app!.close(); app = undefined; await launch(); await expect(content()).toContainText('Authored after import.'); await expect.poll(loaded).toBe(120)
    await action(); await input().setInputFiles(zipPath); await expect(format()).toHaveValue('markdown')
    const second = await finish(); expect(await readFile(join(root, second, 'note.md'), 'utf8')).toBe(original)
    expect(await readFile(join(root, path), 'utf8')).toBe(original + 'Authored after import.')
    await action(); await input().setInputFiles(packagePath); const third = await finish()
    expect(await readFile(join(root, third, 'Writing/note.md'), 'utf8')).toBe(packagedSource)
    expect((await readdir(join(root, third))).sort()).toEqual(['Media', 'Writing'])
    await expect.poll(loaded).toBe(120)
    await action(); await input().setInputFiles(selection); await format().selectOption('document')
    await dialog().getByRole('button', { name: t('Import as new document'), exact: true }).click(); await expect(dialog()).toHaveCount(0)
    await expect(shell().getByLabel(t('Document title'), { exact: true })).toHaveValue('note')
    await expect(shell().locator('.bn-editor strong')).toContainText('portable')
    const nativeFiles = (await readdir(join(root, 'Notes'))).filter(name => name.endsWith('.rove.json'))
    expect(nativeFiles.length).toBe(2)
    await action(); await input().setInputFiles(selection)
    const configuration = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...configuration, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await expect(format()).toHaveValue('markdown')
    await page.screenshot({ path: join(evidence, '04-chinese-original.png') })
    expect(await dialog().evaluate(node => node.scrollWidth <= node.clientWidth + 2 && node.getBoundingClientRect().right <= innerWidth + 1)).toBe(true)
    await format().selectOption('document'); await expect(dialog().getByLabel(t('Import preview'), { exact: true })).toContainText('portable')
    await page.screenshot({ path: join(evidence, '05-chinese-conversion.png') })
    await dialog().getByRole('button', { name: t('Cancel'), exact: true }).click()
    for (const [name, bytes] of Object.entries(files)) expect(await readFile(join(temporary, name))).toEqual(bytes)
    expect(await readFile(join(root, 'Notes/existing.rove.json'), 'utf8')).toBe(nativeBytes)
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.some(event => event.type === 'model/request')).toBe(false)
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, pids, imported, exactSource: true, exactMedia: true, cancelledWithoutWriting: true, nativeConversion: true, explicitConversionAfterRefusal: true, autosaveUndoRestart: true, zipAndOriginalPackage: true, chineseNarrow: true }, null, 2))
    succeeded = true
  } finally {
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure-aria.txt'), await page.locator('body').ariaSnapshot().catch(() => 'unavailable')) }
    await app?.close().catch(() => {}); if (succeeded) await rm(temporary, { recursive: true, force: true })
  }
})
