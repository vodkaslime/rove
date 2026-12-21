import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { openSourceFile, saveSourceAs } from './editor-actions.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json')), hash = (value: string) => createHash('sha256').update(value).digest('hex')
test('Markdown history compares real saved bytes, restores with undo, retains manual drafts and follows file moves and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-history-desktop-')), profile = join(root, '.profile'), artifacts = test.info().outputPath('evidence')
  for (const path of [profile, artifacts, join(root, 'docs')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json'), originalPath = 'docs/note.md'
  const original = '\ufeff# History\r\n\nOriginal prose.\r\n\n![Picture](picture.svg)\n', picture = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="70"><rect width="120" height="70" fill="#48a0bd"/></svg>'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(join(root, originalPath), original); await writeFile(join(root, 'docs/picture.svg'), picture)
  await writeFile(join(root, 'docs/endings.md'), 'Same\r\ntext\r\n')
  const pagedPath = 'docs/paged.md', pageDirectory = join(root, '.rove/documents/file-history', hash(pagedPath))
  await writeFile(join(root, pagedPath), '# Paged\n'); await mkdir(pageDirectory, { recursive: true })
  const checkpoint = async (index: number) => {
    const text = 'Revision ' + index + '\n'
    await writeFile(join(pageDirectory, hash(pagedPath + '\0' + text) + '.json'), JSON.stringify({ format: 'rove-source-history', schemaVersion: 1, path: pagedPath, text, sourceVersion: 'fixture-' + index, capturedAt: new Date(Date.UTC(2026, 11, 1, 0, 0, index)).toISOString(), reason: 'save' }) + '\n')
  }
  for (let index = 0; index < 53; index++) await checkpoint(index)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = [], shell = () => page.getByRole('region', { name: 'Text editor', exact: true }), text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const keyboardComparison = async (owner: Locator, target: Locator) => {
    await owner.getByRole('button').first().focus()
    for (let index = 0; index < 40 && !await target.evaluate(node => node === document.activeElement); index++) await page.keyboard.press('Tab')
    await expect(target).toBeFocused()
    await expect(target).toHaveCSS('outline-style', 'solid')
  }
  const read = (path = originalPath) => readFile(join(root, path), 'utf8')
  const action = async (name: string) => { const trigger = shell().getByLabel('Editor actions', { exact: true }); await trigger.click(); await trigger.locator('..').getByRole('button', { name, exact: true }).click() }
  const dialog = () => page.getByRole('dialog', { name: 'Version history', exact: true })
  const closeHistory = async () => { await dialog().getByRole('button', { name: 'Close version history', exact: true }).click(); await expect(dialog()).toHaveCount(0) }
  const history = async () => { await action('Version history'); await expect(dialog()).toBeVisible(); await expect(dialog().getByText('Loading…', { exact: true })).toHaveCount(0) }
  const selectOriginal = async () => { await dialog().getByRole('navigation', { name: 'Saved versions', exact: true }).getByRole('button').filter({ hasText: 'Before file change' }).last().click(); await expect(dialog().getByRole('textbox', { name: 'Saved version', exact: true })).toContainText('Original prose.') }
  const preference = async (enabled: boolean) => {
    await shell().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const panel = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await panel.getByLabel('Automatically save workspace files', { exact: true }).setChecked(enabled)
    await panel.getByRole('button', { name: 'Apply editor preferences', exact: true }).click(); await expect(panel).toContainText('Editor preferences applied.')
    await panel.getByRole('button', { name: 'Close editor panel', exact: true }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) }); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (!(await shell().isVisible())) {
      const note = page.getByRole('region', { name: 'Document editor', exact: true }); await note.getByLabel('Document actions', { exact: true }).click(); await note.getByRole('button', { name: 'Open source editor', exact: true }).click()
    }
    await expect(shell()).toBeVisible(); first = false
  }
  try {
    await launch(); await openSourceFile(page, originalPath); await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await text().press('Control+End'); await page.keyboard.insertText('\nAdded current content.\n')
    await expect.poll(() => read()).toContain('Added current content.'); const current = await read()
    await history(); await selectOriginal()
    await expect(dialog().getByRole('textbox', { name: 'Current document', exact: true })).toContainText('Added current content.')
    await expect(dialog().getByRole('textbox', { name: 'Saved version', exact: true })).toHaveAttribute('contenteditable', 'false')
    await expect(dialog().locator('.cm-merge-b .cm-changedText').first()).toBeVisible()
    await keyboardComparison(dialog(), dialog().getByRole('textbox', { name: 'Current document', exact: true }))
    await page.screenshot({ path: join(artifacts, '01-comparison-dark.png') })
    await dialog().getByRole('button', { name: 'Restore this version', exact: true }).click(); await expect(dialog()).toContainText('Document version restored.')
    await expect.poll(() => read()).toBe(original); await closeHistory()
    await text().press('Control+z'); await expect.poll(() => read()).toBe(current)

    await openSourceFile(page, 'docs/endings.md'); await history()
    await dialog().getByRole('button', { name: 'Keep current content', exact: true }).click(); await expect(dialog()).toContainText('Current content kept in version history.'); await closeHistory()
    await writeFile(join(root, 'docs/endings.md'), 'Same\ntext\n'); await action('Reload from disk'); await history()
    await dialog().getByRole('navigation', { name: 'Saved versions', exact: true }).getByRole('button').first().click()
    await expect(dialog()).toContainText('Only line endings differ.')
    await dialog().getByRole('button', { name: 'Restore this version', exact: true }).click(); await expect.poll(() => read('docs/endings.md')).toBe('Same\r\ntext\r\n'); await closeHistory()
    await text().press('Control+z'); await expect.poll(() => read('docs/endings.md')).toBe('Same\ntext\n')
    await openSourceFile(page, pagedPath); await history()
    const versions = dialog().getByRole('navigation', { name: 'Saved versions', exact: true })
    await expect(versions.locator('time')).toHaveCount(50); await checkpoint(53)
    await dialog().getByRole('button', { name: 'Load more versions', exact: true }).click()
    await expect(versions.locator('time')).toHaveCount(53); await expect(dialog().getByRole('button', { name: 'Load more versions', exact: true })).toHaveCount(0)
    await dialog().getByRole('button', { name: 'Refresh', exact: true }).click(); await expect(versions.locator('time')).toHaveCount(50)
    await expect(versions.getByText('Revision 53', { exact: true })).toBeVisible()
    await dialog().getByRole('button', { name: 'Load more versions', exact: true }).click(); await expect(versions.locator('time')).toHaveCount(54); await closeHistory()
    await openSourceFile(page, originalPath)

    await preference(false); await text().press('Control+End'); await page.keyboard.insertText('\nManual unsaved content.\n')
    await history(); await dialog().getByRole('button', { name: 'Keep current content', exact: true }).click(); await expect(dialog()).toContainText('Current content kept in version history.')
    expect(await read()).toBe(current); await selectOriginal()
    await expect(dialog().getByRole('textbox', { name: 'Current document', exact: true })).toContainText('Manual unsaved content.')
    await dialog().getByRole('button', { name: 'Restore this version', exact: true }).click(); await expect(dialog()).toContainText('Version restored as an unsaved draft.')
    expect(await read()).toBe(current); await closeHistory(); await expect(text()).not.toContainText('Manual unsaved content.')
    await text().press('Control+z'); await expect(text()).toContainText('Manual unsaved content.'); expect(await read()).toBe(current)
    await text().press('Control+s'); await expect.poll(() => read()).toContain('Manual unsaved content.'); const manual = await read()

    await history(); await selectOriginal()
    const snapshot = join(root, '.rove/documents/file-history', hash(originalPath), hash(originalPath + '\0' + original) + '.json'), savedSnapshot = await readFile(snapshot, 'utf8')
    await writeFile(snapshot, savedSnapshot + ' ')
    await dialog().getByRole('button', { name: 'Restore this version', exact: true }).click(); await expect(dialog().getByRole('alert')).toContainText('comparison changed')
    expect(await read()).toBe(manual); await writeFile(snapshot, savedSnapshot); await closeHistory()
    await history(); await selectOriginal(); await writeFile(join(root, originalPath), manual + 'External edit.\n')
    // The original file observer can invalidate a comparison before a click.
    // Exercise that visible refusal deterministically, without racing observation.
    await expect(dialog().getByRole('alert')).toContainText('comparison changed')
    await expect(dialog().getByRole('button', { name: 'Restore this version', exact: true })).toBeDisabled()
    expect(await read()).toBe(manual + 'External edit.\n'); await closeHistory(); await expect(text()).toContainText('External edit.')

    await action('Move or rename Markdown')
    const move = page.getByRole('dialog', { name: 'Move or rename Markdown', exact: true })
    await move.getByRole('textbox', { name: 'New file location', exact: true }).fill('moved/note.md')
    await move.getByRole('button', { name: 'Preview move', exact: true }).click(); await move.getByRole('button', { name: 'Move and update links', exact: true }).click(); await expect(move).toHaveCount(0)
    await history(); await selectOriginal(); await expect(dialog()).toContainText('This version predates a file move.')
    await expect(dialog().getByRole('textbox', { name: 'Saved version', exact: true })).toContainText('../docs/picture.svg')
    const downloadPath = join(root, 'saved-source.md'), native = await app!.browserWindow(page)
    await native.evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, downloadPath)
    await dialog().getByRole('button', { name: 'Download saved source', exact: true }).click()
    await expect.poll(() => readFile(downloadPath, 'utf8').catch(() => '')).toBe(original)
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }))
    const localized = page.getByRole('dialog', { name: zh['Version history'], exact: true }); await expect(localized).toBeVisible()
    await expect.poll(() => localized.evaluate(node => { const r = node.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && node.scrollWidth <= node.clientWidth + 1 })).toBe(true)
    await expect(localized.getByRole('button', { name: zh['Restore this version'], exact: true })).toBeVisible()
    await expect(localized.getByText(zh['Changes from saved version'], { exact: true })).toBeVisible()
    await expect(localized.locator('.cm-mergeView')).toHaveCount(0)
    await expect(localized.locator('.cm-mergeSpacer')).toHaveCount(0)
    await expect(localized.getByRole('textbox', { name: zh['Current document'], exact: true })).toContainText('External edit.')
    await expect.poll(() => localized.getByRole('navigation').locator('button[aria-current=true]').evaluate(node => { const a = node.parentElement!.getBoundingClientRect(), b = node.getBoundingClientRect(); return b.left >= a.left - 1 && b.right <= a.right + 1 })).toBe(true)
    await keyboardComparison(localized, localized.getByRole('textbox', { name: zh['Current document'], exact: true }))
    await page.screenshot({ path: join(artifacts, '02-comparison-chinese-light.png') })
    await localized.getByRole('button', { name: zh['Close version history'], exact: true }).click()
    await writeFile(settings, JSON.stringify(prefs)); await app!.browserWindow(page).then(window => window.evaluate(win => win.setSize(1440, 900))); await expect(shell()).toBeVisible()
    await history(); await selectOriginal(); await dialog().getByRole('button', { name: 'Restore this version', exact: true }).click(); await expect(dialog()).toContainText('Version restored as an unsaved draft.'); await closeHistory()
    await text().press('Control+s'); const relocated = original.replace('picture.svg', '../docs/picture.svg'); await expect.poll(() => read('moved/note.md')).toBe(relocated)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await expect.poll(() => shell().locator('.cm-content [data-markdown-embed] img').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    expect(await read('docs/picture.svg')).toBe(picture)

    // A blocked history namespace must not misreport the successful first save.
    const warningPath = 'history-warning.md', blockedHistory = join(root, '.rove/documents/file-history', hash(warningPath))
    await writeFile(blockedHistory, 'Occupied history location')
    await action('New code file'); await text().fill('Saved despite unavailable history.\n'); await saveSourceAs(page, warningPath)
    await expect.poll(() => read(warningPath)).toBe('Saved despite unavailable history.\n')
    const warning = 'File saved, but its latest history snapshot could not be kept. Open version history to keep it again.'
    await expect(shell().getByRole('status').filter({ hasText: warning, has: page!.getByRole('button', { name: 'Version history', exact: true }) })).toBeVisible()
    await openSourceFile(page, 'moved/note.md'); await expect(shell().getByRole('status').filter({ hasText: warning, has: page!.getByRole('button', { name: 'Version history', exact: true }) })).toHaveCount(0)
    await openSourceFile(page, warningPath); await expect(shell().getByRole('status').filter({ hasText: warning, has: page!.getByRole('button', { name: 'Version history', exact: true }) })).toBeVisible()
    await rm(blockedHistory); await history(); await dialog().getByRole('button', { name: 'Keep current content', exact: true }).click()
    await expect(dialog()).toContainText('Current content kept in version history.'); await closeHistory(); await expect(shell().getByRole('status').filter({ hasText: warning, has: page!.getByRole('button', { name: 'Version history', exact: true }) })).toHaveCount(0)
    expect(await read(warningPath)).toBe('Saved despite unavailable history.\n'); await openSourceFile(page, 'moved/note.md')

    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await history(); await selectOriginal(); await expect(dialog()).toContainText('This version matches the current document.'); await closeHistory()
    await app!.close(); app = undefined; await launch(); await history(); await selectOriginal(); await expect(dialog()).toContainText('This version matches the current document.'); await closeHistory()
    expect(await read('moved/note.md')).toBe(relocated); expect(await read('docs/picture.svg')).toBe(picture)
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([]); expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ exactRestore: true, exactUndo: true, manualDraftKept: true, staleSnapshotRefused: true, staleDiskRefused: true, movedHistoryRetained: true, savedWithHistoryWarning: true, checkpointRetry: true, snapshots: (await readdir(join(root, '.rove/documents/file-history', hash('moved/note.md')))).length, errors, consoleErrors }, null, 2))
  } catch (error) {
    const run = Date.now().toString()
    await page?.screenshot({ path: join(artifacts, 'failure-' + run + '.png') }).catch(() => {})
    if (page) await writeFile(join(artifacts, 'failure-' + run + '.txt'), await page.locator('body').innerText().catch(() => ''))
    await writeFile(join(artifacts, 'failure-' + run + '.json'), JSON.stringify({ error: String(error), errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
