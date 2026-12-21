import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openModules, selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLibrary } from './editor-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('attachment renaming follows references in another editor module and its hidden library across restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-scopes-desktop-')), profile = join(root, '.profile'), settings = join(profile, 'settings.json')
  const artifacts = await mkdtemp(resolve('.artifacts/attachment-scopes-desktop-'))
  console.log('Attachment scope evidence: ' + artifacts)
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(join(root, '.writing/Research'), { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="260" height="120"><rect width="260" height="120" fill="#315466"/><text x="18" y="68" fill="white">Shared attachment</text></svg>')
  const path = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/original.svg', destination = path.replace('original.svg', 'shared image.svg')
  await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), bytes)
  const now = new Date().toISOString()
  const note = (title: string) => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: [
    { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(path) + '#image%2Fsvg%2Bxml', name: 'original.svg', previewWidth: 260 } },
    { id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Writing in ' + title + '.', styles: {} }] },
  ] })
  const firstPath = 'Notes/main.rove.json', secondPath = '.writing/Research/peer.rove.json', sourcePath = '.writing/Research/reference.md'
  await writeFile(join(root, firstPath), JSON.stringify(note('Main editor')))
  await writeFile(join(root, secondPath), JSON.stringify(note('Other editor')))
  const markdown = '\ufeff# Reference\r\n![Shared](../../' + path + ')\n\n`original.svg`\r\n'
  await writeFile(join(root, sourcePath), markdown)
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = []
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const library = () => page.getByRole('dialog', { name: 'Document attachments', exact: true })
  const rename = () => page.getByRole('dialog', { name: 'Rename attachment file', exact: true })
  const image = () => editor().locator('[data-id="image"] img').first()
  const action = async (name: string) => {
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().locator('details[open]').getByRole('button', { name, exact: true }).click()
  }
  const open = async (name: string) => { await selectModule(page, name); await page.getByRole('button', { name: 'Open view', exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (first) await page.getByRole('button', { name: 'Close Terminal 1', exact: true }).click()
    first = false
    await expect(editor().getByLabel('Document title', { exact: true })).toHaveValue('Main editor')
  }
  try {
    await launch()
    await openModules(page); await page.getByRole('button', { name: 'New module', exact: true }).click()
    await page.getByText('Start from a template', { exact: true }).click()
    await page.getByLabel('Module name', { exact: true }).fill('research-editor')
    await page.getByLabel('Module template', { exact: true }).selectOption('text-editor')
    await page.getByRole('button', { name: 'Create module', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await action('Editor settings')
    await editor().getByLabel('Library folders', { exact: true }).fill('.writing/Research')
    await editor().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(editor().getByText('Editor preferences applied.', { exact: true })).toBeVisible()
    await editor().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    const documents = await documentLibrary(page)
    await documents.getByRole('button').filter({ has: page.getByText('Other editor', { exact: true }) }).click()
    await expect(editor().getByLabel('Document title', { exact: true })).toHaveValue('Other editor')
    await expect.poll(() => image().evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true)
    await editor().locator('[data-id="body"] .bn-inline-content').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' Saved in the second module.')
    await expect.poll(async () => JSON.stringify(JSON.parse(await readFile(join(root, secondPath), 'utf8')).blocks)).toContain('Saved in the second module.')
    await open('Text editor')
    const mainLibrary = await documentLibrary(page)
    await expect(mainLibrary.getByText('Other editor', { exact: true })).toHaveCount(0)
    await action('Document attachments')
    await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
    await library().getByRole('button', { name: 'Rename attachment file', exact: true }).click()
    await rename().getByLabel('File name', { exact: true }).fill('shared image.svg')
    await rename().getByRole('button', { name: 'Preview rename', exact: true }).click()
    await expect(rename()).toContainText('3 affected files')
    await expect(rename()).toContainText(sourcePath)
    await expect(rename()).toContainText(secondPath)
    await page.screenshot({ path: join(artifacts, '01-shared-reference-review.png') })
    await rename().getByRole('button', { name: 'Rename and update links', exact: true }).click()
    await expect(rename()).toHaveCount(0)
    await expect(library().getByRole('status').filter({ hasText: 'Attachment file renamed.' })).toBeVisible()
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await expect(stat(join(root, path))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(join(root, destination))).toEqual(bytes)
    expect(await readFile(join(root, sourcePath), 'utf8')).toBe(markdown.replace('original.svg)', 'shared%20image.svg)'))
    for (const file of [firstPath, secondPath]) expect(JSON.parse(await readFile(join(root, file), 'utf8')).blocks[0].props.url).toContain(encodeURIComponent(destination))
    await open('research-editor')
    await expect(editor().getByLabel('Document title', { exact: true })).toHaveValue('Other editor')
    await expect.poll(() => image().evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true)
    await expect(editor().locator('[data-id="body"] .bn-inline-content').first()).toContainText('Saved in the second module.')
    await page.screenshot({ path: join(artifacts, '02-peer-document-updated.png') })
    const peerLibrary = await documentLibrary(page)
    await peerLibrary.getByRole('button').filter({ has: page.getByText('Reference', { exact: true }) }).click()
    const source = page.getByRole('region', { name: 'Text editor', exact: true })
    await source.getByLabel('Markdown view', { exact: true }).selectOption('source')
    await source.getByLabel('Editor actions', { exact: true }).click()
    await source.getByRole('button', { name: 'Editor settings', exact: true }).click()
    await source.getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await source.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(source.getByText('Editor preferences applied.', { exact: true })).toBeVisible()
    await source.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    const text = source.getByRole('textbox', { name: 'Editor text', exact: true })
    await text.click(); await text.press('Control+End'); await text.press('Enter'); await page.keyboard.type('Manual writing in another module.')
    await expect(source.getByText('Unsaved changes', { exact: true })).toBeVisible()
    const beforeDraft = await readFile(join(root, sourcePath), 'utf8')
    expect(beforeDraft).not.toContain('Manual writing')
    await open('Text editor'); await action('Document attachments')
    await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
    await library().getByRole('button', { name: 'Rename attachment file', exact: true }).click()
    await rename().getByLabel('File name', { exact: true }).fill('blocked.svg')
    await rename().getByRole('button', { name: 'Preview rename', exact: true }).click()
    await rename().getByRole('button', { name: 'Rename and update links', exact: true }).click()
    await expect(rename().getByRole('alert')).toContainText('Save or resolve')
    expect(await readFile(join(root, sourcePath), 'utf8')).toBe(beforeDraft)
    expect(await readFile(join(root, destination))).toEqual(bytes)
    await expect(stat(join(root, destination.replace('shared image.svg', 'blocked.svg')))).rejects.toMatchObject({ code: 'ENOENT' })
    await page.screenshot({ path: join(artifacts, '03-peer-draft-protected.png') })
    await rename().getByRole('button', { name: 'Cancel', exact: true }).click()
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await open('research-editor'); await expect(text).toContainText('Manual writing in another module.')
    await text.press('Control+s')
    await expect.poll(() => readFile(join(root, sourcePath), 'utf8')).toContain('Manual writing in another module.')
    await app!.close(); app = undefined; await launch(); await open('research-editor')
    const restoredLibrary = await documentLibrary(page)
    await restoredLibrary.getByRole('button').filter({ has: page.getByText('Other editor', { exact: true }) }).click()
    await expect(editor().getByLabel('Document title', { exact: true })).toHaveValue('Other editor')
    await expect.poll(() => image().evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true)
    const savedSettings = JSON.parse(await readFile(settings, 'utf8'))
    const builtin = Object.keys(savedSettings).find(key => key.startsWith('rove-builtin-editor-') && !key.endsWith('-sync'))!
    const peer = Object.keys(savedSettings).find(key => key.startsWith('rove-editor-') && key.endsWith('-research-editor'))!
    expect(savedSettings[builtin]?.libraryFolders ?? ['Notes']).toEqual(['Notes'])
    expect(savedSettings[peer].libraryFolders).toEqual(['.writing/Research'])
    await page.screenshot({ path: join(artifacts, '04-restarted-peer.png') })
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ path, destination, files: [firstPath, secondPath, sourcePath], errors }, null, 2))
  } catch (error) { await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); throw error }
  finally { await app?.close().catch(() => {}); await rm(root, { recursive: true, force: true }) }
})
