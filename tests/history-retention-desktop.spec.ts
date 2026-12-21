import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createHash, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rename, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json')), hash = (value: string) => createHash('sha256').update(value).digest('hex')
test('native and Markdown history cleanup preserves writing and media, confirms deletion and resumes a killed Host through settings', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(resolve('.artifacts/history-retention-workspace-')), profile = join(root, 'profile'), artifacts = test.info().outputPath('evidence')
  for (const directory of [profile, artifacts, join(root, 'Notes')]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), id = randomUUID(), nativePath = 'Notes/retention.rove.json', markdownPath = 'Notes/retention.md'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const now = Date.now(), date = (days: number) => new Date(now - days * 86400000).toISOString()
  const native = { format: 'rove-document', schemaVersion: 1, id, title: 'Current retained note', createdAt: date(150), updatedAt: date(0), tags: [], properties: {}, blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Current writing stays intact.', styles: {} }] }] }
  const namespace = '.rove/documents/history/' + id, nativeFiles: string[] = []
  for (const [index, age] of [90, 60, 1].entries()) {
    const content = JSON.stringify({ ...native, title: 'Earlier note ' + index, updatedAt: date(age) }), key = hash(content), path = namespace + '/' + key + '.json'
    await mkdir(join(root, namespace), { recursive: true }); await writeFile(join(root, path), content); nativeFiles.push(path)
  }
  await writeFile(join(root, nativePath), JSON.stringify(native))
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#d7f064"/></svg>'
  await writeFile(join(root, 'Notes/image.svg'), picture)
  const markdown = '# Markdown current\n\n![Retained image](image.svg)\n\nCurrent Markdown writing.\n'
  await writeFile(join(root, markdownPath), markdown)
  const sourceNamespace = '.rove/documents/file-history/' + hash(markdownPath), sourceFiles: string[] = []
  await mkdir(join(root, sourceNamespace), { recursive: true })
  for (const [index, age] of [90, 60, 1].entries()) {
    const text = '# Earlier Markdown ' + index + '\n\n![Historical image](image.svg)\n', key = hash(markdownPath + '\0' + text), path = sourceNamespace + '/' + key + '.json'
    await writeFile(join(root, path), JSON.stringify({ format: 'rove-source-history', schemaVersion: 1, path: markdownPath, text, sourceVersion: 'fixture-' + index, capturedAt: date(age), reason: 'save' })); sourceFiles.push(path)
  }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const errors: string[] = [], pids: number[] = [], label = (value: keyof typeof zh) => chinese ? zh[value] : value
  const nativeEditor = () => page.getByRole('region', { name: label('Document editor'), exact: true })
  const sourceEditor = () => page.getByRole('region', { name: label('Text editor'), exact: true })
  const history = () => page.getByRole('dialog', { name: label('Version history'), exact: true })
  const cleanup = () => history().getByRole('region', { name: label('Manage version history'), exact: true })
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const sourceAction = async (name: keyof typeof zh) => {
    const button = sourceEditor().getByRole('button', { name: label(name), exact: true })
    if (!await button.isVisible()) await sourceEditor().getByLabel(label('Editor actions'), { exact: true }).click()
    await button.click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.stack || error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  const review = async () => {
    await history().getByRole('button', { name: label('Manage version history'), exact: true }).click()
    await cleanup().getByLabel(label('Keep latest versions'), { exact: true }).fill('1')
    await cleanup().getByRole('button', { name: label('Review old versions'), exact: true }).click()
    await expect(cleanup().getByRole('checkbox')).toHaveCount(3)
    await cleanup().getByLabel(label('Select reviewed versions'), { exact: true }).check()
  }
  const confirm = async () => {
    await cleanup().getByRole('button', { name: label('Delete selected versions…'), exact: true }).click()
    await cleanup().getByRole('button', { name: label('Delete versions permanently'), exact: true }).click()
    await expect(cleanup().getByRole('status').filter({ hasText: chinese ? '已删除' : 'Removed' })).toBeVisible()
  }
  try {
    await launch()
    await expect(nativeEditor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(native.title)
    await nativeEditor().getByLabel('Document actions', { exact: true }).click(); await nativeEditor().getByRole('button', { name: 'Version history', exact: true }).click()
    await review()
    await cleanup().getByRole('button', { name: 'Delete selected versions…', exact: true }).click()
    const rowGeometry = await cleanup().locator('label').filter({ hasText: 'Earlier note 1' }).evaluate(row => {
      const box = row.querySelector('input')!.getBoundingClientRect(), title = row.querySelector('span')!.getBoundingClientRect(), rect = row.getBoundingClientRect()
      return { checkboxWidth: box.width, ordered: box.right <= title.left, inset: box.left - rect.left, overflow: row.scrollWidth > row.clientWidth + 1 }
    })
    expect(rowGeometry.checkboxWidth).toBeLessThan(30); expect(rowGeometry.ordered).toBe(true); expect(rowGeometry.inset).toBeLessThan(30); expect(rowGeometry.overflow).toBe(false)
    await page.screenshot({ path: join(artifacts, '01-native-review.png') })
    await cleanup().getByRole('button', { name: 'Cancel', exact: true }).click()
    expect(nativeFiles.every(path => existsSync(join(root, path)))).toBe(true)
    await confirm(); expect(nativeFiles.slice(0, 2).some(path => existsSync(join(root, path)))).toBe(false)
    expect(await read(nativePath)).toBe(JSON.stringify(native)); expect(await read('Notes/image.svg')).toBe(picture)
    await history().getByRole('button', { name: 'Back to version history', exact: true }).click()
    await expect(history().getByRole('button', { name: 'Manage version history', exact: true })).toBeFocused()
    await expect(history().getByRole('navigation', { name: 'Saved versions' }).getByRole('button')).toHaveCount(1)
    await history().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await nativeEditor().getByLabel('Document actions', { exact: true }).click(); await nativeEditor().getByRole('button', { name: 'Open source editor', exact: true }).click()
    await openSourceFile(page, markdownPath)
    await sourceAction('Editor settings')
    const preferences = () => sourceEditor().getByRole('complementary', { name: label('Editor settings'), exact: true })
    await preferences().getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await preferences().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(preferences().getByRole('status')).toHaveText('Editor preferences applied.')
    await preferences().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await sourceEditor().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const editorText = () => sourceEditor().getByRole('textbox', { name: label('Editor text'), exact: true })
    await editorText().click(); await editorText().press('Control+End'); await page.keyboard.insertText('Unsaved writing stays.\n')
    await sourceAction('Version history'); await review()
    // An outside change after review must leave every selected file untouched.
    const stale = sourceFiles[0]!, originalSnapshot = await read(stale)
    await writeFile(join(root, stale), originalSnapshot + ' ')
    await cleanup().getByRole('button', { name: 'Delete selected versions…', exact: true }).click()
    await cleanup().getByRole('button', { name: 'Delete versions permanently', exact: true }).click()
    await expect(cleanup().getByRole('alert')).toContainText('selection changed')
    expect(sourceFiles.every(path => existsSync(join(root, path)))).toBe(true)
    await cleanup().getByRole('button', { name: 'Review old versions', exact: true }).click()
    await cleanup().getByLabel('Select reviewed versions', { exact: true }).check(); await confirm()
    expect(await read(markdownPath)).toBe(markdown); expect(await read('Notes/image.svg')).toBe(picture)
    await history().getByRole('button', { name: 'Close version history', exact: true }).click()
    await expect(editorText()).toContainText('Unsaved writing stays.')
    await editorText().press('Control+z'); await expect(editorText()).not.toContainText('Unsaved writing stays.')
    await editorText().press('Control+Shift+z'); await expect(editorText()).toContainText('Unsaved writing stays.')
    await app!.close(); app = undefined
    const killed = await new Promise<{ code: number | null; signal: string | null; stderr: string }>((done, reject) => {
      const child = spawn(process.execPath, ['--import', 'tsx/esm', resolve('tests/fixtures/history-retention-killed-host.ts'), root], { cwd: resolve('.'), env: process.env, stdio: ['ignore', 'ignore', 'pipe'] })
      let stderr = ''; child.stderr!.on('data', chunk => { stderr += chunk }); child.on('error', reject); child.on('close', (code, signal) => done({ code, signal, stderr }))
    })
    await writeFile(join(artifacts, 'killed-host.json'), JSON.stringify(killed)); expect(killed.signal).toBe('SIGKILL')
    const interrupted = JSON.parse(await read('interrupted-fixture.json'))
    await rename(join(root, interrupted.path), join(root, 'Notes/interrupted-moved.md'))
    await launch(); if (!await sourceEditor().isVisible()) {
      await nativeEditor().getByLabel('Document actions', { exact: true }).click(); await nativeEditor().getByRole('button', { name: 'Open source editor', exact: true }).click()
    }
    await expect(editorText()).toContainText('Unsaved writing stays.')
    await sourceAction('Editor settings')
    const pending = () => preferences().getByRole('region', { name: label('Interrupted history cleanup'), exact: true })
    await expect(pending().getByText(interrupted.path, { exact: true })).toBeVisible()
    expect(existsSync(join(root, interrupted.selected[1].files[0].path))).toBe(true)
    await pending().getByText(interrupted.path, { exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(artifacts, '02-interrupted-cleanup.png') })
    await pending().getByRole('button', { name: 'Resume history cleanup…', exact: true }).click()
    await pending().getByRole('button', { name: 'Continue deleting versions', exact: true }).click()
    await expect(pending().getByRole('status')).toHaveText('History cleanup finished.')
    expect(existsSync(join(root, interrupted.selected[1].files[0].path))).toBe(false)
    await preferences().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await sourceEditor().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await expect.poll(() => sourceEditor().getByRole('img', { name: 'Retained image', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    const preferencesOnDisk = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferencesOnDisk, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(window => { window.setMinimumSize(360, 480); window.setSize(620, 760) }))
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
    await sourceAction('Version history'); await history().getByRole('button', { name: zh['Manage version history'], exact: true }).click()
    await cleanup().getByLabel(zh['Review versions older than'], { exact: true }).selectOption('0')
    await cleanup().getByLabel(zh['Keep latest versions'], { exact: true }).fill('1')
    await cleanup().getByRole('button', { name: zh['Review old versions'], exact: true }).click()
    await expect(cleanup().getByRole('status').filter({ hasText: zh['No old versions match this review.'] })).toBeVisible()
    await page.screenshot({ path: join(artifacts, '03-chinese-light.png') })
    expect(await read(markdownPath)).toBe(markdown); expect(errors).toEqual([]); succeeded = true
  } finally {
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failed.png') }).catch(() => {}); await writeFile(join(artifacts, 'failed.html'), await page.content()).catch(() => {}) }
    if (app) await app.close().catch(() => {})
    await writeFile(join(artifacts, 'result.json'), JSON.stringify({ root, succeeded, errors, pids }, null, 2))
  }
})
