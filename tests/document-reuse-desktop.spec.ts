import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('local properties, templates and selected fragments save, search, reuse rich content and survive restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-reuse-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-reuse-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/original.rove.json'), id = crypto.randomUUID()
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="70"><rect width="120" height="70" fill="#98aa21"/></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/reusable.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), bytes)
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'Original note', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: { preserved: { nested: [1, true, null] } }, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'Reusable rich paragraph', styles: { bold: true } }] },
    { id: 'reference', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: id, blockId: 'intro' }), content: [{ type: 'text', text: 'Jump to introduction', styles: {} }] }] },
    { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'reusable.svg', previewWidth: 120 } },
    { id: 'opaque', type: 'future-provider', props: { calibration: [1, 3, 8] }, content: [{ type: 'text', text: 'Retained provider content', styles: {} }] },
  ] }
  await writeFile(path, JSON.stringify(original))
  await writeFile(join(root, 'Notes/media-fragment.rove.json'), JSON.stringify({ ...original, id: crypto.randomUUID(), title: 'Media fragment', reuse: 'fragment', blocks: original.blocks.slice(2) }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const actions = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name, exact: true }).click() }
  const records = async () => Promise.all((await readdir(join(root, 'Notes'))).filter(name => name.endsWith('.rove.json')).map(async name => ({ path: join(root, 'Notes', name), document: JSON.parse(await readFile(join(root, 'Notes', name), 'utf8')) as NoteDocument })))
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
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
    await editor().getByRole('button', { name: 'Switch document', exact: true }).click()
    await page.getByRole('dialog', { name: 'Switch document', exact: true }).getByRole('option').filter({ hasText: 'Original note' }).click()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Original note')
    const metadata = editor().locator('[data-document-metadata]')
    await metadata.locator(':scope > summary').click()
    await metadata.getByRole('textbox', { name: 'New tag', exact: true }).fill('frontend'); await metadata.getByRole('button', { name: 'Add tag', exact: true }).click()
    const addProperty = async (name: string, type: string) => { if (!(await metadata.getByLabel('New property name', { exact: true }).isVisible())) await metadata.getByRole('button', { name: 'Add property', exact: true }).click(); await metadata.getByLabel('New property name', { exact: true }).fill(name); await metadata.getByRole('combobox', { name: 'Property type', exact: true }).selectOption(type); await metadata.getByRole('button', { name: 'Add property', exact: true }).click() }
    await addProperty('Language', 'text'); await metadata.getByRole('textbox', { name: 'Property Language', exact: true }).fill('TypeScript')
    await addProperty('Rating', 'number'); await metadata.getByRole('spinbutton', { name: 'Property Rating', exact: true }).fill('4.5')
    await metadata.getByRole('textbox', { name: 'Rename property Rating', exact: true }).fill('Score'); await metadata.getByRole('textbox', { name: 'Rename property Rating', exact: true }).press('Enter')
    await expect(metadata.getByRole('spinbutton', { name: 'Property Score', exact: true })).toHaveValue('4.5')
    await metadata.getByRole('button', { name: 'Undo properties', exact: true }).click()
    await expect(metadata.getByRole('spinbutton', { name: 'Property Rating', exact: true })).toHaveValue('4.5')
    await addProperty('Published', 'boolean'); await metadata.getByRole('checkbox', { name: 'Property Published', exact: true }).check()
    await expect.poll(async () => (await disk()).properties).toEqual({ ...original.properties, Language: 'TypeScript', Rating: 4.5, Published: true })
    await metadata.getByRole('button', { name: 'Remove property Published', exact: true }).click()
    await metadata.getByRole('button', { name: 'Undo properties', exact: true }).click(); await expect(metadata.getByRole('checkbox', { name: 'Property Published', exact: true })).toBeChecked()
    await metadata.getByRole('button', { name: 'Redo properties', exact: true }).click(); await expect(metadata.getByRole('checkbox', { name: 'Property Published', exact: true })).toHaveCount(0)
    await metadata.getByRole('button', { name: 'Undo properties', exact: true }).click()
    await addProperty('Language', 'text'); await expect(metadata.getByRole('alert')).toContainText('already exists')
    await page.screenshot({ path: join(artifacts, '01-properties-dark.png') })
    await metadata.locator(':scope > summary').click()
    await actions('Save as template')
    const save = page.getByRole('dialog', { name: 'Save as template', exact: true })
    await save.getByRole('textbox', { name: 'Reusable content name', exact: true }).fill('Technical note')
    await save.getByRole('button', { name: 'Save template', exact: true }).click(); await expect(save).toHaveCount(0)
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Original note')
    await expect.poll(async () => (await records()).filter(row => row.document.reuse === 'template').length).toBe(1)
    const template = (await records()).find(row => row.document.reuse === 'template')!
    expect(template.document.tags).toEqual(['frontend']); expect(template.document.properties.Language).toBe('TypeScript')
    expect(template.document.blocks[3]!.props).toEqual(original.blocks[3]!.props)
    await actions('New from template')
    let picker = page.getByRole('dialog', { name: 'New from template', exact: true })
    await picker.getByRole('searchbox', { name: 'Find reusable content', exact: true }).fill('Technical')
    await picker.getByRole('navigation', { name: 'Templates', exact: true }).getByRole('button').filter({ hasText: 'Technical note' }).click()
    await expect(picker).toContainText('Reusable rich paragraph')
    await expect(picker.locator('.bn-editor strong')).toHaveText('Reusable rich paragraph')
    await expect.poll(() => picker.locator('.bn-editor img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    expect(JSON.parse(await readFile(template.path, 'utf8'))).toEqual(template.document)
    await picker.getByRole('textbox', { name: 'New document title', exact: true }).fill('Instantiated note')
    await page.screenshot({ path: join(artifacts, '02-template-picker-dark.png') })
    await picker.getByRole('button', { name: 'Create document', exact: true }).click()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Instantiated note')
    const instance = (await records()).find(row => row.document.title === 'Instantiated note')!
    expect(instance.document.reuse).toBeUndefined(); expect(instance.document.blocks[0]!.id).not.toBe(template.document.blocks[0]!.id)
    expect(instance.document.properties).toEqual(template.document.properties)
    expect((instance.document.blocks[1]!.content as any)[0].href).toBe(documentLink({ documentId: instance.document.id, blockId: instance.document.blocks[0]!.id }))
    expect(await readFile(join(root, asset))).toEqual(bytes)
    await expect(editor().locator('.bn-editor img')).toBeVisible()
    const firstBlock = editor().locator('[data-id="' + instance.document.blocks[0]!.id + '"]').first()
    await firstBlock.locator('.bn-inline-content').hover(); await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Save as fragment', exact: true }).click()
    const fragmentDialog = page.getByRole('dialog', { name: 'Save as fragment', exact: true })
    await fragmentDialog.getByRole('textbox', { name: 'Reusable content name', exact: true }).fill('Rich snippet')
    await fragmentDialog.getByRole('button', { name: 'Save fragment', exact: true }).click(); await expect(fragmentDialog).toHaveCount(0)
    const fragment = (await records()).find(row => row.document.title === 'Rich snippet')!
    expect(fragment.document.blocks).toHaveLength(1)
    await actions('Insert fragment')
    let fragments = page.getByRole('dialog', { name: 'Insert fragment', exact: true })
    await fragments.getByRole('navigation', { name: 'Fragments', exact: true }).getByRole('button').filter({ hasText: 'Rich snippet' }).click()
    await fragments.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(fragments).toHaveCount(0)
    const instanceDisk = async () => JSON.parse(await readFile(instance.path, 'utf8')) as NoteDocument
    await expect.poll(async () => (await instanceDisk()).blocks.length).toBe(5)
    expect((await instanceDisk()).blocks[1]!.content).toEqual(fragment.document.blocks[0]!.content)
    await page.keyboard.press('Control+z'); await expect.poll(async () => (await instanceDisk()).blocks.length).toBe(4)
    await page.keyboard.press('Control+Shift+z'); await expect.poll(async () => (await instanceDisk()).blocks.length).toBe(5)
    await actions('Insert fragment'); fragments = page.getByRole('dialog', { name: 'Insert fragment', exact: true })
    await fragments.getByRole('navigation', { name: 'Fragments', exact: true }).getByRole('button').filter({ hasText: 'Media fragment' }).click()
    await expect(fragments.getByRole('button', { name: 'Insert fragment', exact: true })).toBeEnabled()
    await writeFile(instance.path, JSON.stringify({ ...await instanceDisk(), title: 'Changed insertion target' }))
    await expect(page.locator('textarea[aria-label="Document title"]')).toHaveValue('Changed insertion target', { timeout: 10000 })
    await fragments.getByRole('button', { name: 'Insert fragment', exact: true }).click()
    await expect(fragments.getByRole('alert')).toContainText('insertion document changed')
    expect((await instanceDisk()).blocks).toHaveLength(5)
    await fragments.getByRole('button', { name: 'Close reusable content', exact: true }).click()
    await editor().getByRole('textbox', { name: 'Document title', exact: true }).fill('Instantiated note')
    await expect.poll(async () => (await instanceDisk()).title).toBe('Instantiated note')
    await actions('Insert fragment'); fragments = page.getByRole('dialog', { name: 'Insert fragment', exact: true })
    await fragments.getByRole('navigation', { name: 'Fragments', exact: true }).getByRole('button').filter({ hasText: 'Media fragment' }).click()
    await fragments.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(fragments).toHaveCount(0)
    await expect.poll(async () => (await instanceDisk()).blocks.filter(block => block.type === 'image').length).toBe(2)
    const mediaCopy = await instanceDisk()
    expect(mediaCopy.blocks.filter(block => block.type === 'future-provider').map(block => block.props)).toEqual([original.blocks[3]!.props, original.blocks[3]!.props])
    expect(new Set(mediaCopy.blocks.map(block => block.id)).size).toBe(mediaCopy.blocks.length)
    await expect(editor().locator('.bn-editor img')).toHaveCount(2)
    expect(await readFile(join(root, asset))).toEqual(bytes)
    await page.keyboard.press('Control+z'); await expect.poll(async () => (await instanceDisk()).blocks.filter(block => block.type === 'image').length).toBe(1)
    await firstBlock.locator('.bn-inline-content').click(); await page.keyboard.press('End'); await page.keyboard.press('Enter')
    await page.keyboard.type('/fragment'); await expect(page.locator('.bn-suggestion-menu')).toBeVisible(); await page.keyboard.press('Enter')
    fragments = page.getByRole('dialog', { name: 'Insert fragment', exact: true }); await expect(fragments).toBeVisible()
    await fragments.getByRole('navigation', { name: 'Fragments', exact: true }).getByRole('button').filter({ hasText: 'Rich snippet' }).click()
    await fragments.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(fragments).toHaveCount(0)
    await expect.poll(async () => (await instanceDisk()).blocks.filter(block => JSON.stringify(block.content ?? '').includes('Reusable rich paragraph')).length).toBe(3)
    await actions('New from template'); picker = page.getByRole('dialog', { name: 'New from template', exact: true })
    await picker.getByRole('navigation', { name: 'Templates', exact: true }).getByRole('button').filter({ hasText: 'Technical note' }).click()
    await expect(picker.getByRole('textbox', { name: 'New document title', exact: true })).toBeVisible()
    const changed = { ...template.document, title: 'Updated template' }; await writeFile(template.path, JSON.stringify(changed))
    await picker.getByRole('button', { name: 'Create document', exact: true }).click(); await expect(picker.getByRole('alert')).toContainText('changed')
    await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click()
    await app!.close(); app = undefined; await launch()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Instantiated note')
    await expect(editor().locator('.bn-editor img')).toBeVisible()
    await actions('New from template'); picker = page.getByRole('dialog', { name: 'New from template', exact: true })
    await picker.getByRole('navigation', { name: 'Templates', exact: true }).getByRole('button').filter({ hasText: 'Updated template' }).click()
    await picker.getByRole('button', { name: 'Edit reusable content', exact: true }).click()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Updated template')
    await expect(editor()).toContainText('changes here affect future documents only')
    await editor().locator('[data-document-metadata] > summary').click()
    await expect(editor().getByRole('textbox', { name: 'Property Language', exact: true })).toHaveValue('TypeScript')
    await editor().getByRole('textbox', { name: 'Property Language', exact: true }).fill('Rust')
    await expect.poll(async () => JSON.parse(await readFile(template.path, 'utf8')).properties.Language).toBe('Rust')
    expect((await instanceDisk()).properties.Language).toBe('TypeScript')
    const library = editor().getByRole('navigation', { name: 'Document library', exact: true })
    if (!await library.isVisible()) await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    await library.getByRole('button', { name: 'Search filters', exact: true }).click()
    await library.getByRole('combobox', { name: 'Content type', exact: true }).selectOption('template')
    await library.getByLabel('Property name', { exact: true }).fill('Language')
    await library.getByRole('textbox', { name: 'Property contains', exact: true }).fill('Rust')
    await expect(library.getByRole('button').filter({ hasText: 'Updated template' })).toHaveCount(1)
    await library.getByRole('textbox', { name: 'Property contains', exact: true }).fill('Python')
    await expect(library).toContainText('No documents match.')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const native = await app!.browserWindow(page); await native.evaluate(win => win.setSize(980, 780))
    await expect(page.getByRole('textbox', { name: zh['Property {name}'].replace('{name}', 'Language'), exact: true })).toBeVisible()
    const localized = page.getByRole('region', { name: zh['Document editor'], exact: true })
    await expect.poll(() => localized.getByRole('tablist', { name: zh['Open documents'], exact: true }).evaluate(node => {
      const strip = node.getBoundingClientRect(), active = node.querySelector('[data-selected=true]')!.getBoundingClientRect()
      return active.left >= strip.left - 1 && active.right <= strip.right + 1
    })).toBe(true)
    await expect(localized.getByLabel(zh['New property name'], { exact: true })).toHaveCount(0)
    await page.screenshot({ path: join(artifacts, '03-properties-chinese-light.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors }, null, 2))
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
