import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { prepareMarkdownCollection } from '../packages/editor/src/shared/markdown-collection.js'
import { encodeDocumentBundle } from '../packages/editor/src/shared/document-bundle.js'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { readdirSync, existsSync } from 'node:fs'
import type {} from '../vendor/harness-sandbox-policy/src/index.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const { zipSync } = createRequire(resolve('packages/editor/package.json'))('fflate') as { zipSync(files: Record<string, Uint8Array>): Uint8Array }
test('Markdown folders, ZIPs and multiple files keep editable local notes, media, scoped links and recoverable imports', async () => {
  test.setTimeout(300000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-markdown-collection-')), root = join(temporary, 'workspace'), vault = join(temporary, 'My Vault'), profile = join(root, '.profile')
  const evidence = test.info().outputPath('evidence'), settings = join(profile, 'settings.json')
  await mkdir(profile, { recursive: true }); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'Notes'))
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  await writeFile(join(root, 'Notes/Future.md'), '# Existing future\n')
  const original = '\ufeff--- \t\r\ntags: [imported]\nopaque: "[[Leave metadata]]"\r\n... \t\n# My notes\r\n\n[[Nested/Guide#Details|**Open guide**]]\r\n\n![[diagram.svg|160]]\n\n[[board.canvas|Saved canvas]]\n\n[[Future]] [[Duplicate]]\r\n'
  const files: Record<string, Buffer> = Object.fromEntries(Object.entries({
    'index.md': original,
    'Nested/Guide.md': '# Guide\n\n## Details\n\nYour imported guide.\n\n[[index|Back home]]\n\n![[diagram.svg|Diagram]]\n',
    'First/Duplicate.md': '# First duplicate\n', 'Second/Duplicate.md': '# Second duplicate\n',
    'Media/diagram.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="100"><rect width="240" height="100" fill="#4da8b7"/><circle cx="120" cy="50" r="25" fill="#13252d"/></svg>',
    'board.canvas': '{"nodes":[],"edges":[]}', '.obsidian/plugins/example/main.js': 'throw new Error("never execute")',
  }).map(([path, text]) => [path, Buffer.from(text)]))
  for (const [path, data] of Object.entries(files)) { await mkdir(dirname(join(vault, path)), { recursive: true }); await writeFile(join(vault, path), data) }
  const zipPath = join(temporary, 'notes.zip'); await writeFile(zipPath, zipSync(Object.fromEntries(Object.entries(files).map(([path, data]) => ['My Vault/' + path, data]))))
  let app: ElectronApplication | undefined, page!: Page, succeeded = false
  const errors: string[] = [], folders: string[] = []
  const source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const importAction = async () => {
    const editor = page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
    await editor.getByLabel(/^(Document actions|Editor actions)$/).click()
    await editor.getByRole('button', { name: 'Import document', exact: true }).click()
  }
  const launch = async (first = false) => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
  }
  const dialog = () => page.getByRole('dialog', { name: 'Import document', exact: true })
  const importedFolders = async () => (await readdir(join(root, 'Notes'))).filter(path => path.startsWith('Imported-'))
  const finish = async () => {
    const before = await importedFolders()
    await dialog().getByRole('button', { name: 'Import Markdown collection', exact: true }).click(); await expect(dialog()).toHaveCount(0)
    const next = (await importedFolders()).find(path => !before.includes(path))!
    expect(next).toBeTruthy(); folders.push(next)
    await expect(source()).toBeVisible()
    return 'Notes/' + next
  }
  try {
    await launch(true); await importAction()
    const chooser = page.waitForEvent('filechooser')
    await dialog().getByRole('button', { name: 'Choose Markdown folder', exact: true }).click(); await (await chooser).setFiles(vault)
    await expect(dialog().getByLabel('Included documents', { exact: true })).toContainText('4 documents included')
    const review = dialog().getByRole('region', { name: 'Markdown collection review', exact: true })
    await expect(review).toContainText('Ambiguous link'); await expect(review).toContainText('Future'); await expect(review).toContainText('.obsidian/plugins/example/main.js')
    await page.screenshot({ path: join(evidence, '01-folder-preview.png') })
    const reviewPath = join(temporary, 'review.json'), downloadWindow = await app!.browserWindow(page)
    await downloadWindow.evaluate((window, path) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, reviewPath)
    await review.getByRole('button', { name: 'Download import review', exact: true }).click()
    await expect.poll(async () => JSON.parse(await readFile(reviewPath, 'utf8').catch(() => '[]')).length).toBe(3)
    const imported = await finish(), importedIndex = join(root, imported, 'index.md')
    const expected = original.replace('Nested/Guide#', './Nested/Guide.md#').replace('diagram.svg|', './Media/diagram.svg|').replace('board.canvas|', './board.canvas|').replace('[[Future]]', '[[./Future|Future]]').replace('[[Duplicate]]', '[[./Duplicate|Duplicate]]')
    expect(await readFile(importedIndex, 'utf8')).toBe(expected)
    expect(await readFile(join(root, imported, 'Media/diagram.svg'))).toEqual(files['Media/diagram.svg'])
    expect(await readFile(join(root, imported, 'board.canvas'))).toEqual(files['board.canvas'])
    expect((await readdir(join(root, imported))).includes('.obsidian')).toBe(false)
    expect(await readFile(join(vault, 'index.md'), 'utf8')).toBe(original)
    await expect(source().locator('.rove-md-heading-1')).toHaveText('# My notes')
    await expect.poll(() => source().locator('.rove-markdown-image img').evaluateAll(nodes => nodes.length === 1 && (nodes[0] as HTMLImageElement).naturalWidth === 240)).toBe(true)
    await page.screenshot({ path: join(evidence, '02-imported-writing.png') })
    await source().locator('[data-markdown-wiki="./board.canvas"]').hover()
    await expect(page.getByRole('region', { name: 'Linked file', exact: true })).toContainText('board.canvas')
    await source().locator('[data-markdown-wiki="./board.canvas"]').click({ modifiers: ['Control'] })
    const attachments = page.getByRole('dialog', { name: 'Document attachments', exact: true })
    await expect(attachments).toContainText('board.canvas')
    await attachments.getByRole('button', { name: 'Close document panel', exact: true }).click()
    await source().locator('[data-markdown-wiki="./Nested/Guide.md#Details"]').click({ modifiers: ['Control'] })
    await expect(source().locator('.rove-md-heading-1')).toHaveText('# Guide')
    await expect.poll(() => source().locator('.rove-markdown-image img').evaluateAll(nodes => nodes.length === 1 && (nodes[0] as HTMLImageElement).naturalWidth === 240)).toBe(true)
    await source().locator('[data-markdown-wiki="../index.md"]').click({ modifiers: ['Control'] })
    await expect(source().locator('.rove-md-heading-1')).toHaveText('# My notes')
    const content = source().locator('.cm-content'); await content.press('Control+End'); await page.keyboard.type('Written after import.'); await content.press('Enter')
    await expect.poll(() => readFile(importedIndex, 'utf8')).toBe(expected + 'Written after import.\r\n')
    await content.press('Control+z'); await expect.poll(() => readFile(importedIndex, 'utf8')).toBe(expected + 'Written after import.')
    await content.press('Control+z'); await expect.poll(() => readFile(importedIndex, 'utf8')).toBe(expected)
    await content.press('Control+Shift+z'); await content.press('Control+Shift+z')
    await expect.poll(() => readFile(importedIndex, 'utf8')).toBe(expected + 'Written after import.\r\n')
    await source().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await source().locator('.cm-content').press('Control+Home'); await expect(source().locator('.cm-content')).toContainText('opaque: "[[Leave metadata]]"')
    await source().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await app!.close(); app = undefined; await launch()
    await expect(source().locator('.cm-content')).toContainText('Written after import.')
    await importAction(); await dialog().getByLabel('Document and attachments', { exact: true }).setInputFiles(zipPath)
    await expect(dialog().getByLabel('Included documents', { exact: true })).toContainText('4 documents included')
    const second = await finish(); expect(second).not.toBe(imported); expect(await readFile(join(root, second, 'index.md'), 'utf8')).toBe(expected)
    await importAction()
    await dialog().getByLabel('Document and attachments', { exact: true }).setInputFiles([
      { name: 'one.md', mimeType: 'text/markdown', buffer: Buffer.from('# One\n\n[[two]]\n') },
      { name: 'two.md', mimeType: 'text/markdown', buffer: Buffer.from('# Two\n') },
    ])
    await expect(dialog().getByLabel('Included documents', { exact: true })).toContainText('2 documents included')
    const third = await finish(); expect(await readFile(join(root, third, 'one.md'), 'utf8')).toBe('# One\n\n[[./two.md|two]]\n')
    await app!.close(); app = undefined

    // Stage a genuinely partial publication through the original Host, then let
    // a fresh desktop resume the same durable journal through its normal UI.
    const runtime = await createDesktopRuntime({ rootDir: root, profile: null, dataHome: join(temporary, 'recovery-host') })
    let pending!: { key: string; folder: string }
    try {
      const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
      const upload = await runtime.ctx.attachments.saveFile({ data: await encodeDocumentBundle(prepareMarkdownCollection(files).bundle), name: 'collection.zip' })
      const before = new Set(await importedFolders())
      const result = await repo.importBundle(upload, 'Notes', () => {
        if (readdirSync(join(root, 'Notes')).some(folder => !before.has(folder) && existsSync(join(root, 'Notes', folder, 'Media/diagram.svg')))) throw new Error('Interrupted after media publication')
      })
      expect(result.complete).toBe(false); pending = result
    } finally { await runtime.dispose() }
    await launch(); await importAction()
    await expect(dialog().getByLabel('Interrupted bundle imports', { exact: true })).toContainText(pending.folder)
    await dialog().getByRole('button', { name: 'Resume import', exact: true }).click(); await expect(dialog()).toHaveCount(0)
    expect(await readFile(join(root, pending.folder, 'index.md'), 'utf8')).toBe(expected)
    await expect(source().locator('.rove-md-heading-1')).toHaveText('# My notes')
    await expect.poll(() => source().locator('.rove-markdown-image img').evaluateAll(nodes => nodes.length === 1 && (nodes[0] as HTMLImageElement).naturalWidth === 240)).toBe(true)
    await importAction(); await dialog().getByLabel('Document and attachments', { exact: true }).setInputFiles(zipPath)
    await expect(dialog().getByRole('button', { name: 'Import Markdown collection', exact: true })).toBeEnabled()
    const preferences = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const win = await app!.browserWindow(page); await win.evaluate(window => { window.setMinimumSize(520, 640); window.setSize(620, 850) })
    const localized = page.getByRole('dialog', { name: zh['Import document'], exact: true })
    await expect(localized.getByRole('button', { name: zh['Import Markdown collection'], exact: true })).toBeVisible()
    await expect(localized).toContainText(zh['Ambiguous link'])
    await expect.poll(() => localized.evaluate(node => { const rect = node.getBoundingClientRect(); return node.scrollWidth <= node.clientWidth + 1 && rect.left >= 0 && rect.right <= innerWidth })).toBe(true)
    await page.screenshot({ path: join(evidence, '03-collection-chinese-light.png') })
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(await readFile(join(root, 'Notes/Future.md'), 'utf8')).toBe('# Existing future\n')
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ folders, recovered: pending, errors }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await rm(temporary, { recursive: true, force: true })
  }
})
