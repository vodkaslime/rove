import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('document source round-trips exact rich and opaque content, guards invalid/stale edits and recovers unfinished drafts', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-source-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-source-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/source.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const picture = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#98aa21"/></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(picture).digest('hex') + '/source.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), picture)
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Source qualification', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: ['original'], properties: { preserved: { nested: [1, true, null] } }, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'Rich original paragraph.', styles: { bold: true } }] },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'Original cell', styles: {} }]] }] } },
    { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'source.svg', alt: 'Original image', previewWidth: 120 } },
    { id: 'opaque', type: 'future-measurement', props: { calibration: { values: [2, 5, 7] } }, content: [{ type: 'text', text: 'Preserved future content', styles: {} }] },
  ] }
  await writeFile(path, JSON.stringify(original))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const dialog = () => page.getByRole('dialog', { name: 'Document source', exact: true })
  const source = () => dialog().getByRole('textbox', { name: 'Document source text', exact: true })
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const actions = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name, exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false; await expect(editor()).toBeVisible()
  }
  try {
    await launch()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(original.title)
    await actions('Open in other pane'); await actions('Edit document source')
    await expect(source()).toContainText('Source qualification')
    await expect(dialog().getByRole('button', { name: 'Apply source', exact: true })).toBeDisabled()
    const changed = structuredClone(original); changed.title = 'Applied source'; changed.tags.push('source'); changed.properties.added = { retained: true }
    changed.blocks[0]!.content = [{ type: 'text', text: 'Updated through document source.', styles: { bold: true, italic: true } }]
    await source().fill(JSON.stringify(changed, null, 2))
    await expect(dialog()).toContainText('Source draft kept on this device.')
    expect(await disk()).toEqual(original)
    await page!.screenshot({ path: join(artifacts, '01-source-dark.png') })
    await dialog().getByRole('button', { name: 'Apply source', exact: true }).click()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true }).first()).toHaveValue('Applied source')
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true }).nth(1)).toHaveValue('Applied source')
    await expect(editor().locator('[data-id="intro"] strong')).toHaveCount(2)
    await expect(editor().locator('[data-id="intro"] em')).toHaveCount(2)
    await expect.poll(async () => (await disk()).title).toBe('Applied source')
    const actual = await disk(); expect(actual.blocks).toEqual(changed.blocks); expect(actual.properties).toEqual(changed.properties); expect(actual.tags).toEqual(changed.tags)
    expect(await readFile(join(root, asset))).toEqual(picture)
    await editor().getByRole('button', { name: 'Undo source changes', exact: true }).click()
    await expect.poll(async () => (await disk()).properties).toEqual(original.properties)
    expect((await disk()).blocks).toEqual(original.blocks); expect((await disk()).tags).toEqual(original.tags)
    await actions('Edit document source')
    const unfinished = '{\n  "unfinished": "kept across restart"'
    await source().fill(unfinished)
    await expect(dialog().getByRole('alert')).toContainText('Complete valid JSON')
    await dialog().getByRole('button', { name: 'Close document source', exact: true }).click()
    await expect(editor()).toContainText('This document has a retained source draft.')
    const savedBytes = await readFile(path, 'utf8')
    await app!.close(); app = undefined; await launch()
    expect(await readFile(path, 'utf8')).toBe(savedBytes)
    await editor().getByRole('button', { name: 'Resume source editing', exact: true }).click()
    await expect(source()).toContainText('kept across restart')
    const native = await app!.browserWindow(page!), download = join(artifacts, 'retained.source-draft.json')
    await native.evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, download)
    await dialog().getByRole('button', { name: 'Download source draft', exact: true }).click()
    await expect.poll(() => readFile(download, 'utf8').catch(error => { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error })).toBe(unfinished)
    const outside = await disk(); outside.title = 'Changed by another editor'; await writeFile(path, JSON.stringify(outside))
    await expect(dialog()).toContainText('The document changed. Reopen its source before applying changes.', { timeout: 10000 })
    await source().fill(JSON.stringify({ ...original, title: 'Stale source must not win' }))
    await expect(dialog().getByRole('button', { name: 'Apply source', exact: true })).toBeDisabled()
    await page!.keyboard.press('Control+s'); expect((await disk()).title).toBe('Changed by another editor')
    await dialog().getByRole('button', { name: 'Reload source', exact: true }).click()
    await dialog().getByRole('button', { name: 'Discard source draft', exact: true }).click()
    await expect(source()).toContainText('Changed by another editor')
    await source().press('Control+z'); await expect(source()).not.toContainText('Stale source must not win')
    const invalid = await disk(); invalid.blocks[1] = { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: null }] } }
    await source().fill(JSON.stringify(invalid)); await dialog().getByRole('button', { name: 'Apply source', exact: true }).click()
    await expect(dialog().getByRole('alert')).toContainText('invalid block data')
    expect((await disk()).blocks).toEqual(original.blocks)
    await source().fill(JSON.stringify({ ...outside, id: crypto.randomUUID() }))
    await expect(dialog().getByRole('alert')).toContainText('Document identity and creation time cannot be changed')
    await expect(dialog().getByRole('button', { name: 'Apply source', exact: true })).toBeDisabled()
    await source().fill(JSON.stringify({ ...outside, title: 'Final source' }, null, 2))
    await dialog().getByRole('button', { name: 'Find and replace', exact: true }).click()
    await dialog().locator('.cm-search input[name="search"]').pressSequentially('Final source')
    await dialog().locator('.cm-search input[name="search"]').press('Enter')
    await expect(dialog().locator('.cm-searchMatch')).toHaveCount(1)
    await expect(dialog().locator('.cm-searchMatch')).toBeInViewport()
    await page!.screenshot({ path: join(artifacts, '03-source-search-dark.png') })
    await source().press('Escape')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await native.evaluate(win => win.setSize(980, 780))
    const translated = page!.getByRole('dialog', { name: zh['Document source'], exact: true })
    await expect(translated).toBeVisible()
    await translated.getByRole('textbox', { name: zh['Document source text'], exact: true }).press('Control+Home')
    await expect(translated.getByRole('textbox', { name: zh['Document source text'], exact: true })).toContainText('Final source')
    await page!.screenshot({ path: join(artifacts, '02-source-chinese-light.png') })
    await translated.getByRole('button', { name: zh['Apply source'], exact: true }).click()
    await expect.poll(async () => (await disk()).title).toBe('Final source')
    expect((await disk()).blocks).toEqual(original.blocks)
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors }, null, 2))
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
