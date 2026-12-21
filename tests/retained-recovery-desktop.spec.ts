import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { prepareRetainedRecovery } from './fixtures/retained-recovery.js'
import { selectModule } from './module-manager.js'
import { documentLibrary } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { MessageKey } from '../packages/runtime/src/i18n/index.js'
import type {} from '../vendor/harness-sandbox-policy/src/index.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const kind of ['native', 'markdown'] as const) test(`retained ${kind} recovers rich local content from Trash history and remains editable after restart`, async () => {
  test.setTimeout(180000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-retained-recovery-desktop-')), root = join(directory, 'workspace'), profile = join(directory, 'profile')
  const settings = join(profile, 'settings.json'), evidence = test.info().outputPath('evidence')
  for (const path of [root, profile, evidence]) await mkdir(path, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const seed = await createDesktopRuntime({ rootDir: root, profile: null, dataHome: join(directory, 'seed') })
  const repo = new DocumentRepository(seed.ctx.fs, seed.ctx.attachments, root, () => seed.ctx.sandboxPolicy.resolve())
  const data = await prepareRetainedRecovery(repo, root, seed), namespace = kind === 'native' ? data.nativeNamespace : data.sourceNamespace, key = kind === 'native' ? data.nativeKey : data.sourceKey
  const historyTitle = (await repo.retainedHistories()).entries.find(row => row.namespace === namespace)!.title
  const destination = 'Notes/Recovered/recovered' + (kind === 'native' ? '.rove.json' : '.md')
  const expected = await repo.previewRetainedVersion({ namespace, key, destination }); await seed.dispose()
  const snapshot = namespace + '/' + key + '.json', originalSnapshot = await readFile(join(root, snapshot), 'utf8')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[name as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const pids: number[] = [], errors: string[] = [], consoleErrors: string[] = [], read = (path: string) => readFile(join(root, path), 'utf8')
  const label = (message: MessageKey) => chinese ? zh[message] : message
  const editor = () => page.getByRole('region', { name: label('Document editor'), exact: true }).or(page.getByRole('region', { name: label('Text editor'), exact: true }))
  const trash = () => editor().getByRole('complementary', { name: label('Document Trash'), exact: true })
  const dialog = () => page.getByRole('dialog', { name: label('Recover saved history'), exact: true })
  const preview = () => dialog().getByRole('region', { name: label('Recovery preview'), exact: true })
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 920)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.isVisible()) await maximize.click()
  }
  const openHistory = async () => {
    const nav = await documentLibrary(page)
    await nav.getByLabel('Document library actions', { exact: true }).click()
    await nav.getByRole('button', { name: 'Document Trash', exact: true }).click()
    await trash().locator('summary').filter({ hasText: 'Retained version history' }).click()
    const histories = trash().getByRole('region', { name: 'Retained version history', exact: true })
    await histories.getByRole('button').filter({ has: page.locator('strong').filter({ hasText: historyTitle }) }).click()
    await histories.getByRole('button', { name: 'Browse saved versions', exact: true }).click()
    await dialog().getByLabel('Recovery file path', { exact: true }).fill(destination)
    await dialog().getByRole('navigation', { name: 'Saved versions', exact: true }).getByRole('button').filter({ has: page.locator('span').filter({ hasText: kind === 'native' ? 'Historical native' : 'Historical Markdown' }) }).click()
  }
  try {
    await launch(); await openHistory()
    await expect(preview()).toContainText(kind === 'native' ? 'Retained native writing.' : 'Exact writing')
    await expect.poll(() => preview().locator('img:not(.ProseMirror-separator)').evaluateAll(nodes => nodes.some(node => (node as HTMLImageElement).complete && (node as HTMLImageElement).naturalWidth === 160))).toBe(true)
    await page.screenshot({ path: join(evidence, '01-preview-dark.png') })
    const download = join(directory, 'download' + (kind === 'native' ? '.json' : '.md'))
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, download))
    await dialog().getByRole('button', { name: 'Download saved source', exact: true }).click()
    await expect.poll(() => readFile(download, 'utf8').catch(() => '')).toBe(expected.originalText)
    await dialog().getByRole('button', { name: 'Close version history', exact: true }).click()
    expect(existsSync(join(root, destination))).toBe(false)
    await trash().getByRole('button', { name: 'Browse saved versions', exact: true }).click()
    await dialog().getByLabel('Recovery file path', { exact: true }).fill(destination)
    await dialog().getByRole('navigation', { name: 'Saved versions', exact: true }).getByRole('button').filter({ has: page.locator('span').filter({ hasText: kind === 'native' ? 'Historical native' : 'Historical Markdown' }) }).click()
    await expect(dialog().getByRole('button', { name: 'Recover as new note', exact: true })).toBeEnabled()
    await writeFile(join(root, snapshot), originalSnapshot + ' ')
    await dialog().getByRole('button', { name: 'Recover as new note', exact: true }).click()
    await expect(dialog().getByRole('alert')).toContainText('The history revision changed')
    expect(existsSync(join(root, destination))).toBe(false)
    await writeFile(join(root, snapshot), originalSnapshot)
    await dialog().getByRole('button', { name: 'Preview version', exact: true }).click()
    await mkdir(join(root, 'Notes/Recovered'), { recursive: true }); await writeFile(join(root, destination), 'Existing content must stay')
    await dialog().getByRole('button', { name: 'Recover as new note', exact: true }).click()
    await expect(dialog().getByRole('alert')).toContainText('already exists')
    expect(await read(destination)).toBe('Existing content must stay'); await rm(join(root, destination))
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(620, 840) }))
    await expect.poll(() => dialog().evaluate(node => { const r = node.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && node.scrollWidth <= node.clientWidth + 1 })).toBe(true)
    await page.screenshot({ path: join(evidence, '02-preview-chinese-light-narrow.png') })
    await dialog().getByRole('button', { name: label('Recover as new note'), exact: true }).click()
    await expect(dialog().getByRole('status')).toContainText(destination)
    const recovered = await read(destination)
    if (expected.kind === 'markdown') expect(recovered).toBe(expected.text)
    else { const content = JSON.parse(recovered); expect(content.id).not.toBe(expected.document.id); expect(content.properties).toEqual(expected.document.properties); expect(content.blocks.at(-1)).toEqual(expected.document.blocks.at(-1)) }
    await dialog().getByRole('button', { name: label('Open recovered note'), exact: true }).click()
    await expect(dialog()).toHaveCount(0)
    await trash().getByRole('button', { name: label('Close document panel'), exact: true }).click()
    const preferences = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'en'); chinese = false
    await app!.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 920)))
    let written: string
    if (kind === 'markdown') {
      await editor().getByLabel('Markdown view', { exact: true }).selectOption('source')
      const text = editor().getByRole('textbox', { name: 'Editor text', exact: true })
      await text.click(); await page.keyboard.press('Control+End'); await app!.evaluate(({ clipboard }) => clipboard.writeText('\nContinued after recovery.\n')); await page.keyboard.press('Control+v')
      await expect.poll(() => read(destination)).toContain('Continued after recovery.')
      written = await read(destination)
      await page.keyboard.press('Control+z'); await expect.poll(() => read(destination)).toBe(recovered)
      await page.keyboard.press('Control+Shift+z'); await expect.poll(() => read(destination)).toBe(written)
    } else {
      const body = editor().locator('[data-id="historical-paragraph"] .bn-inline-content').first()
      await body.click(); await page.keyboard.press('End'); await page.keyboard.type(' Continued after recovery.')
      await expect.poll(() => read(destination)).toContain('Continued after recovery.')
      written = await read(destination)
      await page.keyboard.press('Control+z'); await expect.poll(async () => JSON.parse(await read(destination)).blocks).toEqual(JSON.parse(recovered).blocks)
      await page.keyboard.press('Control+Shift+z'); await expect.poll(async () => JSON.parse(await read(destination)).blocks).toEqual(JSON.parse(written).blocks)
      written = await read(destination)
    }
    await app!.close(); app = undefined; await launch()
    await expect(editor()).toContainText('Continued after recovery.')
    expect(await read(destination)).toBe(written)
    expect(await read(snapshot)).toBe(originalSnapshot)
    expect(await readFile(join(root, data.asset))).toEqual(data.png); expect(await readFile(join(root, 'Notes/Previous/picture.png'))).toEqual(data.png)
    await page.screenshot({ path: join(evidence, '03-reopened-writing.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'original-snapshot.json'), originalSnapshot); await writeFile(join(evidence, 'saved-source'), await readFile(download))
    await writeFile(join(evidence, 'recovered-document'), recovered); await writeFile(join(evidence, 'after-restart'), written); await writeFile(join(evidence, 'image.png'), data.png)
    await writeFile(join(evidence, 'evidence.json'), JSON.stringify({ kind, pids, errors, consoleErrors, destination, expected, namespace, key, originalSnapshotUnchanged: true, currentAssetsUnchanged: true }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'geometry.json'), JSON.stringify(await dialog().evaluateAll(nodes => nodes.map(node => ({ rect: node.getBoundingClientRect().toJSON(), scrollWidth: node.scrollWidth, clientWidth: node.clientWidth, viewport: [innerWidth, innerHeight] }))).catch(() => null))).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally { await app?.close(); await rm(directory, { recursive: true, force: true }) }
})
