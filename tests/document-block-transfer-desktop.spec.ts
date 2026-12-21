import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { createContentReference } from '../packages/editor/src/shared/document-embed.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const words = (text: string) => [{ type: 'text', text, styles: {} }]
const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: words(text) })
test('block transfers move actual mixed content and backlinks, recover failed writes, undo after restart and retain module data', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-block-transfer-ui-')), profile = join(root, 'profile'), artifacts = test.info().outputPath('evidence')
  for (const folder of [profile, artifacts, join(root, 'Notes/Destination')]) await mkdir(folder, { recursive: true })
  const settingsPath = join(profile, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#5d86b8"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(svg).digest('hex') + '/sample.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), svg)
  const note = (title: string, blocks: DocumentBlock[]): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
    createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: ['preserved'], properties: { retained: { exact: true } }, blocks })
  const source = note('Transfer source', [paragraph('intro', 'This paragraph stays here.'), { ...paragraph('group', 'Selected mixed content'), children: [
    paragraph('nested', 'A nested passage.'), { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', alt: 'Transferred image', name: 'sample.svg', showPreview: true, previewWidth: 120 } },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [words('Language'), words('Runtime')] }, { cells: [words('TypeScript'), words('Node')] }] } },
    { id: 'module', type: 'example.chart', props: { values: [2, 5, 9], precision: { keep: true } }, content: words('Preserved chart values') },
  ] }])
  const sourcePath = 'Notes/source.rove.json', targetPath = 'Notes/Destination/target.rove.json', watcherPath = 'Notes/watcher.rove.json'
  const href = documentLink({ documentId: source.id, blockId: 'nested' })
  source.blocks[1]!.children!.push(createContentReference({ path: sourcePath, version: 'fixture', document: source }, { documentId: source.id, blockId: 'nested' }, 'block'))
  const destination = note('Transfer destination', [paragraph('target', 'Existing target content.')])
  const watcher = note('Transfer watcher', [{ id: 'backlink', type: 'paragraph', content: [{ type: 'link', href, content: words('Follow the moved passage') }] }])
  const originalMarkdown = '\ufeff# References\r\n[Passage](' + href + ')\r\n'
  for (const [path, document] of [[sourcePath, source], [targetPath, destination], [watcherPath, watcher]] as const) await writeFile(join(root, path), JSON.stringify(document))
  await writeFile(join(root, 'references.md'), originalMarkdown)
  const read = async (path: string) => JSON.parse(await readFile(join(root, path), 'utf8')) as NoteDocument
  const original = new Map(await Promise.all([sourcePath, targetPath, watcherPath, 'references.md'].map(async path => [path, await readFile(join(root, path), 'utf8')] as const)))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const open = async (title: string) => {
    await page.getByRole('button', { name: 'Switch document', exact: true }).first().click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(title); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
  }
  const action = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  const blockAction = async (kind: 'copy' | 'move') => {
    await editor().locator('[data-id=group] .bn-inline-content').first().hover()
    await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
    await page.getByRole('menuitem', { name: kind === 'copy' ? 'Copy to document…' : 'Move to document…', exact: true }).click()
    return page.getByRole('dialog', { name: kind === 'copy' ? 'Copy blocks to document' : 'Move blocks to document', exact: true })
  }
  const prepare = async (kind: 'copy' | 'move') => {
    const dialog = await blockAction(kind)
    await dialog.getByRole('searchbox', { name: 'Destination document', exact: true }).fill('Transfer destination')
    await dialog.getByRole('navigation', { name: 'Destination documents', exact: true }).getByRole('button').filter({ hasText: 'Transfer destination' }).click()
    await expect(dialog.getByRole('button', { name: kind === 'copy' ? 'Copy blocks' : 'Move blocks', exact: true })).toBeEnabled()
    return dialog
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (first && await maximize.count()) await maximize.click()
    first = false
  }
  try {
    await launch(); await open('References'); await expect(page.locator('.cm-editor')).toContainText('Passage')
    await open('Transfer source'); await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(source.title)
    if (await editor().getByRole('button', { name: 'Toggle document library', exact: true }).getAttribute('aria-expanded') === 'true') await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    await test.step('copy keeps source files and rich data; complete undo uses the original files', async () => {
      const dialog = await prepare('copy')
      await dialog.getByText('Preview selected content', { exact: true }).click()
      const selected = dialog.locator('details').filter({ has: page.locator('summary').filter({ hasText: /^Preview selected content$/ }) })
      await expect.poll(() => selected.getByRole('img', { name: 'Transferred image' }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(120)
      const destinationPreview = dialog.getByRole('region', { name: 'Destination preview', exact: true })
      await expect(destinationPreview).toContainText('Existing target content.')
      await expect.poll(() => destinationPreview.getByRole('img', { name: 'Transferred image' }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(120)
      await page.screenshot({ path: join(artifacts, '01-copy-preview-dark.png') })
      await dialog.getByRole('button', { name: 'Copy blocks', exact: true }).click(); await expect(dialog.getByRole('status')).toHaveText('Transfer complete')
      const copied = (await read(targetPath)).blocks[1]!
      expect(copied.id).not.toBe('group'); expect(copied.children![3]!.props).toEqual(source.blocks[1]!.children![3]!.props)
      expect(copied.children!.at(-1)!.props!.href).toBe(documentLink({ documentId: destination.id, blockId: copied.children![0]!.id }))
      expect(await readFile(join(root, sourcePath), 'utf8')).toBe(original.get(sourcePath)); expect(await readFile(join(root, 'references.md'), 'utf8')).toBe(originalMarkdown)
      await dialog.getByRole('button', { name: 'Undo transfer', exact: true }).click(); await expect(dialog.getByRole('status')).toHaveText('Transfer undone')
      expect(await readFile(join(root, targetPath), 'utf8')).toBe(original.get(targetPath))
      await dialog.getByRole('button', { name: 'Done', exact: true }).click()
      await action('Document attachments')
      const attachments = page.getByRole('dialog', { name: 'Document attachments', exact: true })
      await expect(attachments.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
      await attachments.getByLabel('Attachment usage', { exact: true }).selectOption('recovery')
      await expect(attachments.getByRole('navigation', { name: 'Attachments', exact: true }).getByRole('button')).toHaveCount(1)
      await expect(attachments.getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Recovery record')
      await page.screenshot({ path: join(artifacts, '05-recovery-attachment-uses.png') })
      await attachments.getByRole('button', { name: 'Close document panel', exact: true }).click()
    })
    await test.step('an outside destination edit invalidates the reviewed copy without replacing newer writing', async () => {
      const dialog = await prepare('copy')
      const changed = JSON.stringify({ ...destination, title: 'Newer destination writing' })
      await writeFile(join(root, targetPath), changed)
      await dialog.getByRole('button', { name: 'Copy blocks', exact: true }).click()
      await expect(dialog.getByRole('alert')).toContainText('Preview the transfer again.')
      expect(await readFile(join(root, targetPath), 'utf8')).toBe(changed)
      expect(await readFile(join(root, sourcePath), 'utf8')).toBe(original.get(sourcePath))
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      await writeFile(join(root, targetPath), original.get(targetPath)!)
    })
    await test.step('a real target write failure retains source and resumes without duplicating content', async () => {
      const dialog = await prepare('move')
      await chmod(join(root, 'Notes/Destination'), 0o500)
      await dialog.getByRole('button', { name: 'Move blocks', exact: true }).click()
      await expect(dialog.getByRole('status')).toHaveText('Transfer needs attention')
      expect(await readFile(join(root, sourcePath), 'utf8')).toBe(original.get(sourcePath))
      expect(await readFile(join(root, targetPath), 'utf8')).toBe(original.get(targetPath))
      await page.screenshot({ path: join(artifacts, '02-transfer-failure.png') })
      await chmod(join(root, 'Notes/Destination'), 0o700)
      await dialog.getByRole('button', { name: 'Continue transfer', exact: true }).click(); await expect(dialog.getByRole('status')).toHaveText('Transfer complete')
      expect((await read(sourcePath)).blocks.map(block => block.id)).toEqual(['intro'])
      expect((await read(targetPath)).blocks.filter(block => block.id === 'group')).toHaveLength(1)
      const targetHref = documentLink({ documentId: destination.id, blockId: 'nested' })
      expect(await readFile(join(root, 'references.md'), 'utf8')).toBe(originalMarkdown.replace(href, targetHref))
      expect(JSON.stringify((await read(watcherPath)).blocks)).toContain(targetHref)
      await dialog.getByRole('button', { name: 'Open destination', exact: true }).click()
      await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(destination.title)
      await expect.poll(() => editor().getByRole('img', { name: 'Transferred image' }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(120)
      await expect(editor().locator('[data-id=table] table')).toContainText('TypeScript')
      await expect(editor()).toContainText('Preserved chart values')
      await page.screenshot({ path: join(artifacts, '03-transferred-document.png') })
      await open('References'); await expect(page.locator('.cm-editor')).toContainText(destination.id)
      await open('Transfer destination')
    })
    await test.step('module and app restart retain transfer history and a complete undo', async () => {
      await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
      await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await app!.close(); app = undefined; await launch(); await open('Transfer destination')
      await action('Open in other pane')
      for (const name of ['First editor pane', 'Second editor pane']) await expect(editor().getByRole('group', { name, exact: true }).locator('[data-id=group]').first()).toBeVisible()
      await action('Block transfers')
      const dialog = page.getByRole('dialog', { name: 'Block transfers', exact: true })
      await dialog.getByRole('navigation', { name: 'Recent block transfers', exact: true }).getByRole('button').filter({ hasText: 'Transfer complete' }).first().click()
      await dialog.getByRole('button', { name: 'Undo transfer', exact: true }).click()
      await expect(dialog.getByRole('navigation').getByRole('button').filter({ hasText: 'Transfer complete' })).toHaveCount(0)
      for (const [path, text] of original) expect(await readFile(join(root, path), 'utf8')).toBe(text)
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      for (const name of ['First editor pane', 'Second editor pane']) {
        const pane = editor().getByRole('group', { name, exact: true })
        await expect(pane.locator('[data-id=group]')).toHaveCount(0)
        await expect(pane.locator('[data-id=target] .bn-inline-content').first()).toHaveText('Existing target content.')
      }
      await editor().getByRole('group', { name: 'Second editor pane', exact: true }).getByRole('button', { name: 'Close editor pane', exact: true }).click()
      await open('Transfer source'); await expect(editor().locator('[data-id=group] .bn-inline-content').first()).toHaveText('Selected mixed content')
      expect(await readFile(join(root, asset), 'utf8')).toBe(svg)
    })
    await test.step('Chinese light transfer history fits a real narrow native window', async () => {
      await app!.close(); app = undefined
      const settings = JSON.parse(await readFile(settingsPath, 'utf8')); await writeFile(settingsPath, JSON.stringify({ ...settings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
      page = await app.firstWindow(); await waitForNativeStartup(page)
      const native = await app.browserWindow(page); await native.evaluate(window => { window.unmaximize(); window.setMinimumSize(420, 500); window.setContentSize(520, 740) })
      await page.getByLabel(zh['Document actions'], { exact: true }).click(); await page.getByRole('button', { name: zh['Block transfers'], exact: true }).click()
      const dialog = page.getByRole('dialog', { name: zh['Block transfers'], exact: true })
      await expect(dialog.getByRole('navigation').getByRole('button').first()).toBeVisible()
      expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      const close = dialog.getByRole('button', { name: zh['Close block transfer'], exact: true }), bounds = (await close.boundingBox())!
      expect(bounds.width).toBeGreaterThanOrEqual(28); expect(bounds.height).toBeLessThan(40)
      await page.screenshot({ path: join(artifacts, '04-history-chinese-narrow.png') }); await close.click(); await expect(dialog).toHaveCount(0)
    })
    expect(errors).toEqual([])
    succeeded = true
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }); await writeFile(join(artifacts, 'failure.html'), await page.content()) }
    throw error
  } finally {
    await chmod(join(root, 'Notes/Destination'), 0o700)
    await app?.close(); await writeFile(join(artifacts, 'errors.json'), JSON.stringify(errors, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true }); else await writeFile(join(artifacts, 'workspace.txt'), root)
  }
})
