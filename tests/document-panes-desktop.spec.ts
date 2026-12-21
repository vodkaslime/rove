import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('independent document panes save, undo and recover conflicting drafts without affecting each other', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-panes-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-panes-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  for (const title of ['Alpha', 'Beta']) {
    const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-11T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', tags: [], properties: {},
      blocks: Array.from({ length: 3 }, (_, i) => ({ id: title + '-' + i, type: 'paragraph', content: [{ type: 'text', text: title + ' paragraph ' + i, styles: {} }] })) }
    await writeFile(join(root, 'Notes', title + '.rove.json'), JSON.stringify(note))
  }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page, first = true
  const errors: string[] = [], consoleErrors: string[] = []; let stderr = ''
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor()).toBeVisible()
  }
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const pane = (index: number) => editor().getByRole('group', { name: index === 0 ? 'First editor pane' : 'Second editor pane', exact: true })
  const title = (index: number) => pane(index).getByRole('textbox', { name: 'Document title', exact: true })
  const block = (index: number, name: string) => pane(index).locator('[data-id="' + name + '"] .bn-inline-content').first()
  const disk = async (name: string) => JSON.parse(await readFile(join(root, 'Notes', name + '.rove.json'), 'utf8')) as NoteDocument
  const pending = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rove.documents.pending.v2.')).flatMap(key => JSON.parse(localStorage.getItem(key)!).documents ?? []))
  const open = async (name: string) => {
    await editor().getByRole('button', { name: 'Switch document', exact: true }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await dialog.getByRole('combobox').fill(name); await page.keyboard.press('Enter')
  }
  try {
    await launch(); await open('Alpha')
    await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Split editor', exact: true }).click()
    await expect(pane(1)).toBeVisible(); await open('Beta')
    await expect(title(0)).toHaveValue('Alpha'); await expect(title(1)).toHaveValue('Beta')
    await block(0, 'Alpha-1').click(); await page!.keyboard.press('End'); await page!.keyboard.insertText(' alpha-edit')
    await block(1, 'Beta-1').click(); await page!.keyboard.press('End'); await page!.keyboard.insertText(' beta-edit')
    await expect.poll(async () => JSON.stringify(await disk('Alpha'))).toContain('alpha-edit')
    await expect.poll(async () => JSON.stringify(await disk('Beta'))).toContain('beta-edit')
    await block(0, 'Alpha-1').click(); await page!.keyboard.press('Control+z')
    await expect(block(0, 'Alpha-1')).toHaveText('Alpha paragraph 1')
    await expect(block(1, 'Beta-1')).toHaveText('Beta paragraph 1 beta-edit')
    await page!.keyboard.press('Control+Shift+z')
    await expect.poll(async () => JSON.stringify(await disk('Alpha'))).toContain('alpha-edit')
    await page!.screenshot({ path: join(artifacts, '01-two-editors.png') })
    // Both documents become stale on disk, then receive distinct local drafts.
    for (const name of ['Alpha', 'Beta']) await writeFile(join(root, 'Notes', name + '.rove.json'), JSON.stringify({ ...await disk(name), title: 'Outside ' + name }))
    await title(0).fill('Pending Alpha'); await title(1).fill('Pending Beta')
    await expect.poll(async () => (await pending()).length).toBe(2)
    await expect.poll(() => editor().getByLabel('Document needs attention', { exact: true }).count()).toBe(2)
    expect((await disk('Alpha')).title).toBe('Outside Alpha'); expect((await disk('Beta')).title).toBe('Outside Beta')
    await selectModule(page!, 'Text editor')
    await moduleAction(page!, page!.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(title(0)).toHaveValue('Pending Alpha'); await expect(title(1)).toHaveValue('Pending Beta')
    await expect.poll(() => editor().getByLabel('Document needs attention', { exact: true }).count()).toBe(2)
    await app!.close(); app = undefined; await launch()
    await expect(title(0)).toHaveValue('Pending Alpha'); await expect(title(1)).toHaveValue('Pending Beta')
    await expect.poll(async () => (await pending()).length).toBe(2)
    await title(0).click()
    await editor().getByRole('button', { name: 'Save a separate copy', exact: true }).click()
    await expect(title(0)).toHaveValue('Pending Alpha (Copy)')
    await expect(title(1)).toHaveValue('Pending Beta')
    await expect.poll(async () => (await pending()).length).toBe(1)
    expect((await disk('Alpha')).title).toBe('Outside Alpha')
    await pane(1).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    await expect(pane(1)).toHaveCount(0)
    await expect.poll(async () => (await pending()).length).toBe(1)
    // Closing an inactive failed draft must focus that document, so recovery
    // actions cannot accidentally operate on the other pane's clean document.
    await editor().getByRole('button', { name: 'Close document Pending Beta', exact: true }).click()
    await expect(title(0)).toHaveValue('Pending Beta')
    await editor().getByRole('button', { name: 'Save a separate copy', exact: true }).click()
    await expect(title(0)).toHaveValue('Pending Beta (Copy)')
    await expect.poll(async () => (await pending()).length).toBe(0)
    expect((await disk('Beta')).title).toBe('Outside Beta')
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Split editor', exact: true }).click()
    await open('Pending Alpha (Copy)')
    await expect(title(0)).toHaveValue('Pending Beta (Copy)'); await expect(title(1)).toHaveValue('Pending Alpha (Copy)')
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(980, 800)))
    const chinese = page!.getByRole('region', { name: '文档编辑器', exact: true })
    const firstPane = chinese.getByRole('group', { name: '第一个编辑窗格', exact: true }), secondPane = chinese.getByRole('group', { name: '第二个编辑窗格', exact: true })
    await expect(firstPane).toBeVisible(); await expect(secondPane).toBeVisible()
    const firstBounds = (await firstPane.boundingBox())!, secondBounds = (await secondPane.boundingBox())!
    expect(secondBounds.y).toBeGreaterThan(firstBounds.y + 100)
    await page!.screenshot({ path: join(artifacts, '02-chinese-stacked-panes.png') })
    await secondPane.getByRole('button', { name: '关闭编辑窗格', exact: true }).click()
    await expect(secondPane).toHaveCount(0)
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
