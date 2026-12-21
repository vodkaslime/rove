import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { openSourceFile } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json')), hash = (value: string) => createHash('sha256').update(value).digest('hex')
test('historical Markdown media survives outside folder moves, manual restoration, undo, original downloads and module/application restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(resolve('.artifacts/history-location-workspace-')), profile = join(root, 'profile'), artifacts = test.info().outputPath('evidence')
  for (const directory of [profile, artifacts, join(root, 'Notes/Source')]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), originalPath = 'Notes/Source/note.md'
  const original = '# Historical picture\n\n![Earlier picture](image.svg)\n\nEarlier writing.\n'
  const current = '# Current writing\n\nThe picture is only in an earlier version.\n', draft = current + 'Manual draft.\n'
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="70"><rect width="140" height="70" fill="#81a04b"/></svg>'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  await writeFile(join(root, originalPath), original); await writeFile(join(root, 'Notes/Source/image.svg'), picture)
  const key = hash(originalPath + '\0' + original), snapshot = '.rove/documents/file-history/' + hash(originalPath) + '/' + key + '.json'
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false, chinese = false
  const errors: string[] = [], pids: number[] = [], label = (value: keyof typeof zh) => chinese ? zh[value] : value
  const shell = () => page.getByRole('region', { name: label('Text editor'), exact: true })
  const editor = () => shell().getByRole('textbox', { name: label('Editor text'), exact: true })
  const history = () => page.getByRole('dialog', { name: label('Version history'), exact: true })
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const action = async (name: keyof typeof zh) => {
    const button = shell().getByRole('button', { name: label(name), exact: true })
    if (!await button.isVisible()) await shell().getByLabel(label('Editor actions'), { exact: true }).click()
    await button.click()
  }
  const mode = async (value: 'live' | 'source') => shell().getByLabel(label('Markdown view'), { exact: true }).selectOption(value)
  const preference = async (enabled: boolean) => {
    await action('Editor settings')
    const panel = shell().getByRole('complementary', { name: label('Editor settings'), exact: true })
    await panel.getByLabel(label('Automatically save workspace files'), { exact: true }).setChecked(enabled)
    await panel.getByRole('button', { name: label('Apply editor preferences'), exact: true }).click()
    await expect(panel.getByRole('status')).toHaveText(label('Editor preferences applied.'))
    await panel.getByRole('button', { name: label('Close editor panel'), exact: true }).click()
  }
  const oldVersion = async () => {
    await action('Version history')
    await history().getByRole('navigation', { name: label('Saved versions'), exact: true }).getByRole('button').filter({ hasText: 'Earlier writing.' }).last().click()
    await expect(history().getByRole('textbox', { name: label('Saved version'), exact: true })).toContainText('![Earlier picture](image.svg)')
    await expect(history().getByText(label('This version predates a file move. Its links are unchanged.'), { exact: true })).toBeVisible()
  }
  const image = async () => {
    await mode('live')
    await expect.poll(() => shell().getByRole('img', { name: 'Earlier picture', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(140)
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.stack || error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (!await shell().isVisible()) {
      const note = page.getByRole('region', { name: 'Document editor', exact: true })
      await note.getByLabel('Document actions', { exact: true }).click(); await note.getByRole('button', { name: 'Open source editor', exact: true }).click()
    }
    first = false
  }
  try {
    await launch(); await openSourceFile(page, originalPath); await mode('source')
    await editor().fill(current); await expect.poll(() => read(originalPath)).toBe(current)
    const immutable = await read(snapshot)
    await preference(false); await editor().press('Control+End'); await page.keyboard.insertText('Manual draft.\n')
    await rename(join(root, 'Notes/Source'), join(root, 'Notes/Renamed'))
    await expect(shell().getByRole('tab').and(shell().getByTitle('Notes/Renamed/note.md', { exact: true }))).toHaveAttribute('aria-selected', 'true', { timeout: 15000 })
    await oldVersion(); await page.screenshot({ path: join(artifacts, '01-history-after-move.png') })
    await history().getByRole('button', { name: 'Restore this version', exact: true }).click()
    await expect(history()).toContainText('Version restored as an unsaved draft.')
    await history().getByRole('button', { name: 'Close version history', exact: true }).click()
    expect(await read('Notes/Renamed/note.md')).toBe(current); await image()
    await mode('source'); await editor().focus(); await page.keyboard.press('Control+z'); await expect(editor()).toContainText('Manual draft.')
    expect(await read('Notes/Renamed/note.md')).toBe(current)
    await page.keyboard.press('Control+Shift+z'); await image()
    await mode('source'); await editor().focus(); await page.keyboard.press('Control+z')
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(editor()).toContainText('Manual draft.')
    await app!.close(); app = undefined
    await rename(join(root, 'Notes/Renamed'), join(root, 'Notes/Final'))
    await launch()
    await expect(shell().getByRole('tab').and(shell().getByTitle('Notes/Final/note.md', { exact: true }))).toHaveAttribute('aria-selected', 'true', { timeout: 15000 })
    await expect(editor()).toContainText('Manual draft.')
    await oldVersion()
    const download = join(root, 'original-history.md')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, download))
    await history().getByRole('button', { name: 'Download saved source', exact: true }).click()
    await expect.poll(() => readFile(download, 'utf8').catch(() => '')).toBe(original)
    const prefs = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(600, 850) }))
    await expect(history().getByText(label('This version predates a file move. Its links are unchanged.'), { exact: true })).toBeVisible()
    await expect(history().getByRole('button', { name: label('Restore this version'), exact: true })).toBeVisible()
    await page.screenshot({ path: join(artifacts, '02-history-chinese.png') })
    await history().getByRole('button', { name: label('Restore this version'), exact: true }).click()
    await history().getByRole('button', { name: label('Close version history'), exact: true }).click()
    await image(); expect(await read('Notes/Final/note.md')).toBe(current)
    await editor().press('Control+s'); await expect.poll(() => read('Notes/Final/note.md')).toBe(original)
    await mode('source'); await editor().focus(); await page.keyboard.press('Control+z'); await expect(editor()).toContainText('Manual draft.')
    expect(await read('Notes/Final/note.md')).toBe(original)
    await preference(true); await expect.poll(() => read('Notes/Final/note.md')).toBe(draft)
    await editor().focus(); await page.keyboard.press('Control+Shift+z'); await expect.poll(() => read('Notes/Final/note.md')).toBe(original)
    await image(); await page.screenshot({ path: join(artifacts, '03-restored-picture.png') })
    expect(await read('Notes/Final/image.svg')).toBe(picture); expect(await read(snapshot)).toBe(immutable)
    await expect(read(originalPath)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(read('Notes/Renamed/note.md')).rejects.toMatchObject({ code: 'ENOENT' })
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'en' } })); chinese = false
    await app!.close(); app = undefined; await launch(); await image()
    expect(await read('Notes/Final/note.md')).toBe(original)

    const returning = '# Return location\n\n![Earlier picture](image.svg)\n'
    await mode('source'); await editor().fill(returning); await expect.poll(() => read('Notes/Final/note.md')).toBe(returning)
    await action('Move or rename Markdown')
    const move = page.getByRole('dialog', { name: 'Move or rename Markdown', exact: true })
    await move.getByRole('textbox', { name: 'New file location', exact: true }).fill('Notes/Reviewed/note.md')
    await move.getByRole('button', { name: 'Preview move', exact: true }).click()
    await move.getByRole('button', { name: 'Move and update links', exact: true }).click(); await expect(move).toHaveCount(0)
    await editor().press('Control+End'); await page.keyboard.insertText('Saved after reviewed move.\n')
    await expect.poll(() => read('Notes/Reviewed/note.md')).toContain('Saved after reviewed move.')
    await rename(join(root, 'Notes/Reviewed/note.md'), join(root, 'Notes/Final/note.md'))
    await expect(shell().getByRole('tab').and(shell().getByTitle('Notes/Final/note.md', { exact: true }))).toHaveAttribute('aria-selected', 'true', { timeout: 15000 })
    await editor().fill(returning); await expect.poll(() => read('Notes/Final/note.md')).toBe(returning)
    await action('Version history')
    await history().getByRole('navigation', { name: 'Saved versions', exact: true }).getByRole('button').filter({ hasText: '# Return location' }).filter({ hasText: '![Earlier picture](image.svg)' }).first().click()
    await expect(history().getByText('This version matches the current document.', { exact: true })).toBeVisible()
    await expect(history().getByRole('button', { name: 'Restore this version', exact: true })).toBeDisabled()
    await history().getByRole('button', { name: 'Close version history', exact: true }).click(); await image()
    expect(await read(snapshot)).toBe(immutable)
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    succeeded = true
  } finally {
    if (page && !page.isClosed() && !succeeded) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await writeFile(join(artifacts, 'result.json'), JSON.stringify({ root, succeeded, errors, pids }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
