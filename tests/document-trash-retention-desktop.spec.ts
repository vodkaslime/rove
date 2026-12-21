import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLibrary, libraryAction } from './editor-actions.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import type { TrashRetentionEntry } from '../packages/editor/src/shared/trash-retention.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('document Trash reviews native and Markdown copies, refuses stale deletion and preserves restoration, files and history', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-trash-retention-desktop-')), profile = join(root, '.profile'), settings = join(profile, 'settings.json')
  const evidence = test.info().outputPath('evidence'); await mkdir(evidence, { recursive: true }); await mkdir(profile); await mkdir(join(root, 'Notes'))
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note = (title: string): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
    createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z', tags: [], properties: {},
    blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Keep local writing.', styles: {} }] }] })
  const native = note('Native removal'), restore = note('Restore this note'), keep = note('Keep writing')
  const nativePath = 'Notes/native.rove.json', restorePath = 'Notes/restore.rove.json', keepPath = 'Notes/keep.rove.json', markdownPath = 'Notes/exact.md'
  const original = '\ufeff# Exact source\r\n\n[Attachment](keep.txt)\n', files = { [nativePath]: JSON.stringify(native), [restorePath]: JSON.stringify(restore), [keepPath]: JSON.stringify(keep), [markdownPath]: original }
  for (const [path, text] of Object.entries(files)) await writeFile(join(root, path), text)
  await writeFile(join(root, 'Notes/keep.txt'), 'Retain these attachment bytes')
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], t = (key: keyof typeof zh) => chinese ? zh[key] : key
  const shell = () => page.getByRole('region', { name: new RegExp('^(' + t('Document editor') + '|' + t('Text editor') + ')$') })
  const trash = () => shell().getByRole('complementary', { name: t('Document Trash'), exact: true })
  const cleanup = () => trash().getByRole('region', { name: t('Manage document Trash'), exact: true })
  const action = async (name: keyof typeof zh) => { await shell().getByLabel(new RegExp('^(' + t('Document actions') + '|' + t('Editor actions') + ')$')).click(); await shell().getByRole('button', { name: t(name), exact: true }).click() }
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const nativeTrash = async () => {
    const directory = join(root, '.rove/documents/trash'), result = []
    for (const key of await readdir(directory).catch(() => [] as string[])) {
      const value = JSON.parse(await readFile(join(directory, key, 'entry.json'), 'utf8'))
      result.push({ key, path: '.rove/documents/trash/' + key + '/document.rove.json', originalPath: value.originalPath })
    }
    return result
  }
  const launch = async () => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.stack ?? error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true }), open = page.getByRole('button', { name: 'Open view', exact: true })
    if (await enable.isVisible()) { try { await enable.click({ timeout: 3000 }) } catch (error) { if (!await open.isVisible() || !await open.isEnabled()) throw error } }
    await open.click(); first = false
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
  }
  const review = async () => { await cleanup().getByRole('button', { name: t('Review document Trash'), exact: true }).click(); await expect(cleanup()).toHaveAttribute('aria-busy', 'false') }
  const select = async (path: string) => { await cleanup().getByRole('checkbox', { name: t('Select Trash copy of {path}').replace('{path}', path), exact: true }).check() }
  const confirm = async () => { await cleanup().getByRole('button', { name: t('Delete selected document copies…'), exact: true }).click() }
  const remove = async () => { await cleanup().getByRole('button', { name: t('Delete document copies permanently'), exact: true }).click() }
  try {
    await launch(); const library = await documentLibrary(page); await libraryAction(page, 'Select documents')
    for (const path of [nativePath, restorePath, markdownPath]) await library.getByRole('checkbox', { name: 'Select ' + path, exact: true }).check()
    await library.getByRole('button', { name: 'Move selected to Trash', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Move selected documents to Trash', exact: true })
    await expect(dialog.getByRole('button', { name: 'Move selected to Trash', exact: true })).toBeEnabled()
    await dialog.getByRole('button', { name: 'Move selected to Trash', exact: true }).click(); await expect(dialog).toHaveCount(0)
    await expect(trash()).toBeVisible(); await library.getByRole('button', { name: 'Done selecting', exact: true }).click()
    expect(await read(markdownPath).catch(() => null)).toBe(null)
    const markdownKeys = await readdir(join(root, '.rove/documents/markdown-trash'))
    expect(markdownKeys).toHaveLength(1)
    const capturedPath = '.rove/documents/markdown-trash/' + markdownKeys[0] + '/captured.md'
    await writeFile(join(root, capturedPath), original + '\nLater outside writing to preserve.\n')
    const retained = (await nativeTrash()).find(entry => entry.originalPath === nativePath)!
    const history = join(root, '.rove/documents/history', native.id), historyNames = await readdir(history)
    const historyBytes = await Promise.all(historyNames.map(name => readFile(join(history, name))))
    await trash().getByRole('button', { name: 'Manage document Trash', exact: true }).click()
    await review(); await expect(cleanup()).toContainText('No document Trash copies match this review.')
    await cleanup().getByLabel('Review Trash entries older than', { exact: true }).selectOption('0'); await review()
    await expect(cleanup()).toContainText('The captured file contains later outside changes.')
    await expect(cleanup()).toContainText('Return to document Trash to download these changes before deleting.')
    await trash().getByRole('button', { name: 'Back to document Trash', exact: true }).click()
    await trash().getByRole('button').filter({ has: page.getByText(markdownPath, { exact: true }) }).click()
    const downloaded = join(root, '.downloaded-capture.md')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), downloaded))
    await trash().getByRole('button', { name: 'Download captured original', exact: true }).click()
    await expect.poll(() => readFile(downloaded, 'utf8').catch(() => null)).toBe(await read(capturedPath))
    await trash().getByRole('button', { name: 'Manage document Trash', exact: true }).click()
    await cleanup().getByLabel('Review Trash entries older than', { exact: true }).selectOption('0'); await review()
    await select(nativePath); await select(markdownPath); await confirm()
    await page.screenshot({ path: join(evidence, '01-trash-deletion-review.png') })
    await cleanup().getByRole('button', { name: 'Cancel', exact: true }).click(); expect(await read(retained.path)).toBe(files[nativePath])
    await confirm(); await writeFile(join(root, retained.path), JSON.stringify({ ...native, title: 'Outside changes retained' }))
    await remove(); await expect(cleanup().getByRole('alert')).toContainText('selection changed')
    expect(await read(retained.path)).toContain('Outside changes retained')
    await review(); await select(nativePath); await select(markdownPath); await confirm(); await remove()
    await expect(cleanup().getByRole('status')).toContainText('Removed 2 document Trash entries')
    expect(await read(retained.path).catch(() => null)).toBe(null)
    expect(await read(keepPath)).toBe(files[keepPath]); expect(await read('Notes/keep.txt')).toBe('Retain these attachment bytes')
    expect(await Promise.all(historyNames.map(name => readFile(join(history, name))))).toEqual(historyBytes)
    await trash().getByRole('button', { name: 'Back to document Trash', exact: true }).click()
    await trash().getByRole('button').filter({ has: page.getByText(restorePath, { exact: true }) }).click()
    await trash().getByRole('button', { name: 'Restore document', exact: true }).click()
    await expect.poll(() => read(restorePath).catch(() => '')).toBe(files[restorePath])
    await app!.close(); app = undefined
    const interrupted = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolveExit, reject) => {
      const child = spawn(process.execPath, ['--import', 'tsx/esm', 'tests/fixtures/trash-retention-killed-host.ts', root], { stdio: ['ignore', 'pipe', 'pipe'] })
      let output = ''; child.stdout.on('data', data => { output += data }); child.stderr.on('data', data => { output += data })
      const timeout = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Trash interruption fixture timed out.\n' + output)) }, 30000)
      child.on('error', error => { clearTimeout(timeout); reject(error) })
      child.on('exit', (code, signal) => { clearTimeout(timeout); resolveExit({ code, signal }) })
    })
    expect(interrupted).toEqual({ code: null, signal: 'SIGKILL' })
    const { entry }: { entry: TrashRetentionEntry } = JSON.parse(await read('interrupted-fixture.json'))
    expect(await read(entry.files[0]!.path).catch(() => null)).toBe(null)
    const remaining = entry.files[1]!.path, retainedBytes = await read(remaining)
    await launch(); await action('Document Trash')
    await trash().getByRole('button', { name: 'Manage document Trash', exact: true }).click()
    await expect(cleanup()).toHaveAttribute('aria-busy', 'false')
    const pending = cleanup().getByRole('region', { name: 'Interrupted document Trash cleanup', exact: true })
    await expect(pending).toContainText(entry.originalPath)
    await expect(pending).toContainText('The captured file contains later outside changes.')
    expect(await read(remaining)).toBe(retainedBytes)
    await pending.getByRole('button', { name: 'Resume document Trash cleanup…', exact: true }).click()
    await pending.getByRole('button', { name: 'Cancel', exact: true }).click()
    expect(await read(remaining)).toBe(retainedBytes)
    await page.screenshot({ path: join(evidence, '03-interrupted-trash-cleanup.png') })
    await pending.getByRole('button', { name: 'Resume document Trash cleanup…', exact: true }).click()
    await pending.getByRole('button', { name: 'Continue deleting document copies', exact: true }).click()
    await expect(pending).toContainText('No interrupted document Trash cleanup.')
    expect(await read(remaining).catch(() => null)).toBe(null)
    expect(await readdir(join(root, '.rove/documents/trash-cleanup'))).toEqual([])
    expect(await read(restorePath)).toBe(files[restorePath]); expect(await read(keepPath)).toBe(files[keepPath])
    const config = JSON.parse(await readFile(settings, 'utf8')); config.locale = { preference: 'zh' }; config['ui-theme'] = { preference: 'light' }
    await writeFile(settings, JSON.stringify(config)); chinese = true; await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(700, 820) }))
    await expect(cleanup()).toBeVisible(); await review()
    await expect(cleanup()).toContainText(t('No document Trash copies match this review.'))
    expect(await trash().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '02-trash-chinese-light.png') })
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, historyVersionsRetained: historyNames.length, nativeRestored: true, attachmentRetained: true, interrupted, resumedAfterHostTermination: true }, null, 2))
  } catch (error) { await page?.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}); throw error }
  finally { await app?.close().catch(() => {}); await rm(root, { recursive: true, force: true }) }
})
