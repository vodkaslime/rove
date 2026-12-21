import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, writeFile, rename } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { decodeDocumentBundle } from '../packages/editor/src/shared/document-bundle.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('table collections retain readable links, backlinks and editing through import and ordinary folder relocation', async () => {
  test.setTimeout(240000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-table-library-')), evidence = test.info().outputPath('evidence')
  const original = '\ufeff---\r\nexample: \'[[target\\|Metadata]]\'\r\n---\r\n# Library table\n\n'
    + '| Links | Media |\r\n| --- | --- |\n'
    + '| [[target\\|**Wiki alias**]]<br>[[target#Details\\|Section alias]]<br>[[target]]<br>[Reference][ref] | [![Diagram](media/image.png)](target.md#details) |\r\n\n'
    + '[ref]: target.md#details "Shared title"\r\n\n```md\n[[target|Code]]\n```\n'
  const target = '# Target\n\n## Details\n\nA linked passage.\n', image = clipboardPng()
  const moved = original.replace('[[target\\|**Wiki alias**]]', '[[Writing/renamed.md\\|**Wiki alias**]]')
    .replace('[[target#Details\\|', '[[Writing/renamed.md#Details\\|').replace('[[target]]<br>', '[[Writing/renamed.md]]<br>')
    .replace('(target.md#details)', '(Writing/renamed.md#details)').replace('[ref]: target.md#details', '[ref]: Writing/renamed.md#details')
  let root = join(temporary, 'origin'), profile = join(root, '.profile'), settings = join(profile, 'settings.json'), fresh = true, chinese = false
  let app: ElectronApplication | undefined, page!: Page
  const errors: string[] = [], stages: string[] = []
  const t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const table = () => shell().locator('[data-markdown-table]')
  const link = (name: string) => table().getByRole('link', { name, exact: true })
  const action = async (key: keyof typeof en) => { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t(key), exact: true }).click() }
  const prepare = async () => {
    await mkdir(profile, { recursive: true }); await mkdir(join(root, 'Notes')); await mkdir(join(root, 'media'))
    await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  }
  const launch = async () => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page)
    if (fresh) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, 'Text editor')
    if (fresh) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    const open = page.getByRole('button', { name: t('Open view'), exact: true }); await expect(open).toBeEnabled(); await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await (await app.browserWindow(page)).evaluate(win => win.setContentSize(1450, 1050))
    if (fresh && !await shell().isVisible()) {
      const native = page.getByRole('region', { name: t('Document editor'), exact: true })
      await native.getByLabel(t('Document actions'), { exact: true }).click(); await native.getByRole('button', { name: t('Open source editor'), exact: true }).click()
    }
    fresh = false
  }
  const checkTable = async () => {
    await expect(link('Wiki alias')).toBeVisible(); await expect(link('Wiki alias').locator('strong')).toHaveText('Wiki alias')
    await expect(table().getByRole('row')).toHaveCount(2)
    await expect.poll(() => table().locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
  }
  const followAndReturn = async (targetName: string, unaliased = targetName === 'target.md' ? 'target' : 'renamed.md') => {
    await checkTable(); await link('Section alias').focus(); await link('Section alias').press('Enter')
    await expect(shell().getByRole('tab', { name: targetName, exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(shell().locator('.cm-line').filter({ hasText: '## Details' })).toBeInViewport()
    await action('Backlinks')
    const panel = shell().getByRole('complementary', { name: t('Backlinks'), exact: true })
    await expect(panel.getByRole('status')).toHaveText(t('{count} linked passages').replace('{count}', '5'))
    const passages = panel.getByRole('navigation', { name: t('Linked passages'), exact: true }).getByRole('button')
    await expect(passages).toHaveCount(5)
    await expect(passages.locator('span')).toHaveText(['Wiki alias', 'Section alias', unaliased, 'Reference', 'Diagram'])
    await page.screenshot({ path: join(evidence, `backlinks-${stages.length}.png`) })
    await passages.first().click(); await expect(shell().getByRole('tab', { name: 'index.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    if (await panel.isVisible()) await panel.getByRole('button', { name: t('Close document panel'), exact: true }).click()
    await shell().locator('.cm-content').press('Control+End'); await checkTable()
  }
  await mkdir(evidence, { recursive: true }); await prepare()
  await writeFile(join(root, 'index.md'), original); await writeFile(join(root, 'target.md'), target); await writeFile(join(root, 'media/image.png'), image)
  try {
    await launch(); await openSourceFile(page, 'index.md'); await shell().locator('.cm-content').press('Control+End')
    await followAndReturn('target.md'); stages.push('original-backlinks')
    await link('Wiki alias').click(); await action('Move or rename Markdown')
    const move = page.getByRole('dialog', { name: t('Move or rename Markdown'), exact: true })
    await move.getByLabel(t('New file location'), { exact: true }).fill('Writing/renamed.md')
    await move.getByRole('button', { name: t('Preview move'), exact: true }).click()
    await expect(move.getByRole('button', { name: t('Move and update links'), exact: true })).toBeEnabled()
    await expect(move).toContainText('index.md'); await page.screenshot({ path: join(evidence, 'reviewed-rename.png') })
    await move.getByRole('button', { name: t('Move and update links'), exact: true }).click(); await expect(move).toHaveCount(0)
    await expect.poll(() => readFile(join(root, 'index.md'), 'utf8')).toBe(moved)
    expect(await readFile(join(root, 'Writing/renamed.md'), 'utf8')).toBe(target)
    expect(await readFile(join(root, 'target.md')).catch(() => null)).toBeNull()
    expect(await readFile(join(root, 'media/image.png'))).toEqual(image)
    await shell().getByRole('tab', { name: 'index.md', exact: true }).click(); await followAndReturn('renamed.md'); stages.push('reviewed-rename')
    const source = shell().locator('.cm-content'); await source.press('Control+End'); await page.keyboard.insertText('\nContinued writing.'); await expect.poll(() => readFile(join(root, 'index.md'), 'utf8')).toContain('Continued writing.')
    await source.press('Control+z'); await expect.poll(() => readFile(join(root, 'index.md'), 'utf8')).toBe(moved)
    await action('Export document')
    const dialog = page.getByRole('dialog', { name: t('Export document'), exact: true })
    await dialog.getByLabel(t('Export format'), { exact: true }).selectOption('bundle')
    await expect(dialog.getByLabel(t('Included documents'), { exact: true })).toContainText('2 documents included')
    const zip = join(temporary, 'table-library.zip')
    await (await app!.browserWindow(page)).evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), zip)
    await dialog.getByRole('button', { name: t('Download bundle'), exact: true }).click(); await expect(dialog.getByRole('status')).toContainText('package is ready')
    await expect.poll(() => readFile(zip).then(bytes => bytes.length).catch(() => 0)).toBeGreaterThan(500)
    const bundle = (await decodeDocumentBundle(readDocumentArchive(new Uint8Array(await readFile(zip)))))!
    expect(bundle.notes.map(note => note.path).sort()).toEqual(['Writing/renamed.md', 'index.md'])
    expect(bundle.notes.find(note => note.path === 'index.md')!.source).toBe(moved); expect(bundle.assets.size).toBe(1)
    await page.screenshot({ path: join(evidence, 'exported-collection.png') }); await app!.close(); app = undefined
    const origin = root
    root = join(temporary, 'recipient'); profile = join(root, '.profile'); settings = join(profile, 'settings.json'); fresh = true; await prepare(); await launch()
    await action('Import document')
    const intake = page.getByRole('dialog', { name: t('Import document'), exact: true })
    await intake.getByLabel(t('Document and attachments'), { exact: true }).setInputFiles(zip)
    await expect(intake.getByLabel(t('Included documents'), { exact: true })).toContainText('2 documents included')
    await intake.getByRole('button', { name: t('Import linked documents'), exact: true }).click(); await expect(intake).toHaveCount(0)
    let folder = 'Notes/' + (await readdir(join(root, 'Notes'))).find(name => name.startsWith('Imported-'))!
    const imported = moved.replaceAll('[[Writing/renamed.md', '[[./Writing/renamed.md').replace('[[./Writing/renamed.md]]', '[[./Writing/renamed.md\\|Writing/renamed.md]]')
    expect(await readFile(join(root, folder, 'index.md'), 'utf8')).toBe(imported)
    expect(await readFile(join(root, folder, 'Writing/renamed.md'), 'utf8')).toBe(target)
    expect(await readFile(join(root, folder, 'media/image.png'))).toEqual(image)
    await shell().locator('.cm-content').press('Control+End'); await followAndReturn('renamed.md', 'Writing/renamed.md'); stages.push('imported-backlinks')
    await app!.close(); app = undefined; await launch(); await followAndReturn('renamed.md', 'Writing/renamed.md'); stages.push('recipient-restart')
    await expect(link('Writing/renamed.md')).toBeVisible()
    await page.screenshot({ path: join(evidence, 'imported-readable-links.png') })
    await app!.close(); app = undefined
    const recipient = root, previousFolder = folder
    root = join(temporary, 'portable'); profile = join(root, '.profile'); settings = join(profile, 'settings.json'); fresh = true
    await prepare(); await mkdir(join(root, 'Shared')); folder = 'Shared/Portable'
    await rename(join(recipient, previousFolder), join(root, folder))
    await writeFile(join(root, 'renamed.md'), '# Target\n\n## Details\n\nUnrelated same-name note.\n')
    await launch(); await openSourceFile(page, folder + '/index.md'); await shell().locator('.cm-content').press('Control+End')
    await checkTable(); await link('Writing/renamed.md').click()
    await expect(shell().getByRole('tab', { name: 'renamed.md', exact: true })).toHaveAttribute('title', folder + '/Writing/renamed.md')
    await expect(shell().locator('.cm-content')).toContainText('A linked passage.')
    await shell().getByRole('tab', { name: 'index.md', exact: true }).click(); await followAndReturn('renamed.md', 'Writing/renamed.md')
    stages.push('ordinary-folder-relocation')
    const portableSource = shell().locator('.cm-content'); await portableSource.press('Control+End'); await page.keyboard.insertText('\nPortable writing.')
    await expect.poll(() => readFile(join(root, folder, 'index.md'), 'utf8')).toContain('Portable writing.')
    await portableSource.press('Control+z'); await expect.poll(() => readFile(join(root, folder, 'index.md'), 'utf8')).toBe(imported)
    expect(await readFile(join(root, folder, 'media/image.png'))).toEqual(image)
    await app!.close(); app = undefined; await launch(); await followAndReturn('renamed.md', 'Writing/renamed.md'); stages.push('portable-restart')
    const saved = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await (await app!.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(680, 900) })
    await checkTable(); await link('Reference').click(); await expect(shell().getByRole('tab', { name: 'renamed.md', exact: true })).toHaveAttribute('aria-selected', 'true')
    await action('Backlinks'); const panel = shell().getByRole('complementary', { name: t('Backlinks'), exact: true })
    await expect(panel.getByRole('navigation', { name: t('Linked passages'), exact: true }).getByRole('button')).toHaveCount(5)
    await expect(panel.getByRole('navigation', { name: t('Linked passages'), exact: true }).getByRole('button').locator('span')).toHaveText(['Wiki alias', 'Section alias', 'Writing/renamed.md', 'Reference', 'Diagram'])
    await expect(panel.getByRole('button', { name: t('Close document panel'), exact: true })).toBeInViewport()
    await page.screenshot({ path: join(evidence, 'recipient-chinese.png') })
    expect(await readFile(join(origin, 'index.md'), 'utf8')).toBe(moved); expect(await readFile(join(root, folder, 'index.md'), 'utf8')).toBe(imported)
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ origin, recipient, previousFolder, root, folder, original, moved, imported, target, stages, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, stages }, null, 2))
  }
})
