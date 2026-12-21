import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { createContentReference } from '../packages/editor/src/shared/document-embed.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json')), hash = (text: string) => createHash('sha256').update(text).digest('hex')
const words = (text: string, styles = {}) => [{ type: 'text', text, styles }]
test('native history compares rich frozen versions, restores and fully undoes local files across module and app lifetime', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-rich-history-desktop-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/document-history-desktop')
  for (const directory of [profile, artifacts, join(root, 'Notes')]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/history.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const picture = async (color: string, name: string) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="70"><rect width="120" height="70" fill="${color}"/></svg>`, folder = 'Notes/assets/' + hash(svg)
    await mkdir(join(root, folder), { recursive: true }); await writeFile(join(root, folder, name), svg)
    return 'rove-asset:' + encodeURIComponent(folder + '/' + name) + '#' + encodeURIComponent('image/svg+xml')
  }
  const oldImage = await picture('#36a18a', 'before.svg'), newImage = await picture('#ae7acb', 'after.svg')
  const id = crypto.randomUUID(), date = '2026-12-11T00:00:00.000Z'
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'Earlier rich note', createdAt: date, updatedAt: date,
    tags: ['earlier'], properties: { stage: 'Draft' }, reuse: 'fragment', blocks: [
      { id: 'intro', type: 'paragraph', content: words('Original rich paragraph.', { bold: true }) },
      { id: 'format', type: 'paragraph', content: words('Formatting only.', { italic: true }) },
      { id: 'picture', type: 'image', props: { url: oldImage, name: 'before.svg', alt: 'Saved picture', caption: 'Earlier illustration', previewWidth: 160, showPreview: true } },
      { id: 'table', type: 'table', content: { type: 'tableContent', columnWidths: [100, 100], rows: [{ cells: [words('Key'), words('Before')] }, { cells: [words('Value'), words('10')] }] } },
      { id: 'removed', type: 'paragraph', content: words('Removed paragraph.') },
      { id: 'moving', type: 'paragraph', content: words('Earlier moved words.') },
    ] }
  Object.assign(original, { extension: null })
  const source: NoteDocument = { ...structuredClone(original), id: crypto.randomUUID(), title: 'Linked source', blocks: [{ id: 'linked', type: 'paragraph', content: words('Captured reference words.', { bold: true }) }] }
  const nested: NoteDocument = { ...structuredClone(source), id: crypto.randomUUID(), title: 'Nested source', blocks: [{ id: 'nested-text', type: 'paragraph', content: words('Nested captured content.') }] }
  source.blocks.push(createContentReference({ path: 'Notes/nested.rove.json', version: 'fixture', document: nested }, { documentId: nested.id }, 'document'))
  await writeFile(join(root, 'Notes/nested.rove.json'), JSON.stringify({ ...nested, blocks: [{ id: 'nested-text', type: 'paragraph', content: words('Nested live content changed.') }] }))
  const embed = createContentReference({ path: 'Notes/source.rove.json', version: 'fixture', document: source }, { documentId: source.id }, 'document'); embed.id = 'reference'
  original.blocks.push(embed, { id: 'opaque', type: 'missing.example', props: { payload: ['original', { value: 7 }] }, content: words('Preserved extension content.') })
  await writeFile(join(root, 'Notes/source.rove.json'), JSON.stringify({ ...source, blocks: [{ id: 'linked', type: 'paragraph', content: words('Live source has changed.') }] }))
  const current = structuredClone(original); current.title = 'Current rich note'; current.tags = ['current']; current.properties = { stage: 'Ready' }; current.reuse = 'template'; current.updatedAt = '2026-12-11T01:00:00.000Z'
  Reflect.deleteProperty(current, 'extension')
  current.blocks = current.blocks.filter(block => block.id !== 'removed' && block.id !== 'moving')
  current.blocks[0]!.content = words('Revised rich paragraph.', { italic: true })
  current.blocks[1]!.content = words('Formatting only.', { bold: true })
  current.blocks[2]!.props = { ...current.blocks[2]!.props, url: newImage, name: 'after.svg', alt: 'Current picture', caption: 'Current illustration' }
  current.blocks[3]!.content = { type: 'tableContent', columnWidths: [100, 100], rows: [{ cells: [words('Key'), words('After')] }, { cells: [words('Value'), words('20')] }] }
  current.blocks.push({ id: 'parent', type: 'paragraph', content: words('New parent.'), children: [{ id: 'moving', type: 'paragraph', content: words('Changed and moved words.') }] })
  const directory = join(root, '.rove/documents/history', id), snapshot = JSON.stringify(original)
  await mkdir(directory, { recursive: true }); await writeFile(join(directory, hash(snapshot) + '.json'), snapshot); await writeFile(path, JSON.stringify(current))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true }), title = () => editor().getByRole('textbox', { name: 'Document title', exact: true })
  const history = () => page.getByRole('dialog', { name: 'Version history', exact: true })
  const read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const content = (note: NoteDocument) => ({ title: note.title, blocks: note.blocks, tags: note.tags, properties: note.properties, reuse: note.reuse, extension: Object.hasOwn(note, 'extension') ? (note as unknown as { extension: null }).extension : 'absent' })
  const actions = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  const selectOld = async () => { await history().getByRole('navigation', { name: 'Saved versions' }).getByRole('button').filter({ has: page.getByText('Earlier rich note', { exact: true }) }).last().click(); await expect(history().locator('[data-version=before] .bn-editor').first()).toBeVisible() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) }); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(title()).toHaveValue('Current rich note')
  }
  try {
    await launch(); await actions('Version history'); await selectOld()
    await history().getByText('Document details changed', { exact: true }).click()
    const extensionRow = history().getByRole('row').filter({ has: page.getByText('extension', { exact: true }) })
    await expect(extensionRow.getByRole('cell').nth(0)).toHaveText('null'); await expect(extensionRow.getByRole('cell').nth(1)).toHaveText('None')
    await history().getByText('Document details changed', { exact: true }).click()
    const before = history().locator('[data-version=before]'), after = history().locator('[data-version=after]')
    await expect(before.locator('[data-id=intro] strong')).toContainText('Original rich paragraph.')
    await expect(after.locator('[data-id=intro] em')).toContainText('Revised rich paragraph.')
    await expect(before.locator('[data-history-text=before]').first()).toContainText('Original')
    await expect(after.locator('[data-history-text=after]').first()).toContainText('Revised')
    await expect(before.locator('[data-id=format] em')).toHaveText('Formatting only.')
    await expect(after.locator('[data-id=format] strong')).toHaveText('Formatting only.')
    await expect(before.locator('[data-id=table] table')).toContainText('Before')
    await expect(after.locator('[data-id=table] table')).toContainText('After')
    for (const [panel, alt] of [[before, 'Saved picture'], [after, 'Current picture']] as const) await expect.poll(() => panel.getByRole('img', { name: alt }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(120)
    await expect(before.locator('[data-document-reference]')).toContainText('Captured reference words.')
    await expect(before.locator('[data-document-reference]')).not.toContainText('Live source has changed.')
    await expect(after.locator('[data-document-reference]')).toContainText('Captured reference words.')
    await expect(before).toContainText('Nested captured content.'); await expect(after).toContainText('Nested captured content.')
    await expect(before).not.toContainText('Nested live content changed.'); await expect(after).not.toContainText('Nested live content changed.')
    for (const editable of await history().locator('.bn-editor').all()) await expect(editable).toHaveAttribute('contenteditable', 'false')
    expect(content(await read())).toEqual(content(current))
    await history().getByLabel('Changed blocks', { exact: true }).selectOption({ label: await history().getByLabel('Changed blocks', { exact: true }).locator('option').filter({ hasText: 'Changed and moved words.' }).innerText() })
    await expect(history()).toContainText('Moved block: 6 → 7.1')
    await history().getByLabel('Changed blocks', { exact: true }).selectOption('0')
    await page.screenshot({ path: join(artifacts, '01-rich-dark.png') })
    // A comparison stays frozen while its restoration becomes stale.
    await writeFile(path, JSON.stringify({ ...current, title: 'Changed outside preview' }))
    await expect(history().getByRole('button', { name: 'Restore this version', exact: true })).toBeDisabled({ timeout: 10000 })
    await expect(after.getByRole('heading', { name: 'Current rich note', exact: true })).toHaveCount(1)
    await history().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await actions('Version history'); await selectOld()
    const displaced = content(await read())
    await history().getByRole('button', { name: 'Restore this version', exact: true }).click()
    await expect(history().getByRole('status')).toHaveText('Document version restored.')
    expect(content(await read())).toEqual(content(original))
    await history().getByRole('button', { name: 'Undo restoration', exact: true }).click()
    await expect.poll(async () => content(await read())).toEqual(displaced)
    await expect(history().getByRole('status')).toHaveText('Restoration undone.')
    await selectOld(); await history().getByRole('button', { name: 'Restore this version', exact: true }).click()
    await expect(history().getByRole('status')).toHaveText('Document version restored.')
    await history().getByRole('button', { name: 'Close document panel', exact: true }).click()
    // The restoration receipt remains available after dismissing its modal.
    await editor().getByRole('button', { name: 'Undo restoration', exact: true }).click()
    await expect.poll(async () => content(await read())).toEqual(displaced)
    await actions('Open in other pane'); await actions('Version history'); await selectOld()
    await history().getByRole('button', { name: 'Restore this version', exact: true }).click()
    await expect(history().getByRole('status')).toHaveText('Document version restored.')
    await history().getByRole('button', { name: 'Close document panel', exact: true }).click()
    for (const name of ['First editor pane', 'Second editor pane']) {
      const pane = editor().getByRole('group', { name, exact: true })
      await expect(pane.getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Earlier rich note')
      await expect(pane.locator('[data-id=intro] strong')).toHaveText('Original rich paragraph.')
    }
    await editor().getByRole('button', { name: 'Undo restoration', exact: true }).click()
    await expect.poll(async () => content(await read())).toEqual(displaced)
    for (const name of ['First editor pane', 'Second editor pane']) await expect(editor().getByRole('group', { name, exact: true }).locator('[data-id=intro] em')).toHaveText('Revised rich paragraph.')
    await editor().getByRole('group', { name: 'Second editor pane', exact: true }).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    await title().fill('Current rich note'); await expect.poll(async () => (await read()).title).toBe('Current rich note')
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable'); await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(title()).toHaveValue('Current rich note')
    await app!.close(); app = undefined; await launch(); await actions('Version history'); await selectOld()
    const config = JSON.parse(await readFile(settings, 'utf8')); config.locale = { preference: 'zh' }; config['ui-theme'] = { preference: 'light' }; await writeFile(settings, JSON.stringify(config))
    const translated = page.getByRole('dialog', { name: zh['Version history'], exact: true })
    await expect(translated).toBeVisible(); await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 780) }))
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(520)
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
    await expect(translated.getByRole('navigation').locator('[aria-current=true]')).toBeInViewport()
    const sides = translated.getByRole('group', { name: zh['Version comparison'], exact: true })
    await sides.getByRole('button', { name: zh['Saved version'], exact: true }).click()
    await expect(translated.locator('[data-version=before]')).toBeVisible(); await expect(translated.locator('[data-version=after]')).toBeHidden()
    await expect(translated.locator('[data-version=before] [data-id=intro] .bn-inline-content')).toBeInViewport()
    await sides.getByRole('button', { name: zh['Current document'], exact: true }).click()
    await expect(translated.locator('[data-version=after]')).toBeVisible()
    expect(await translated.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '02-rich-chinese-narrow.png') })
    await translated.getByRole('button', { name: zh['Close document panel'], exact: true }).click()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
