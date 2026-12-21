import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLibrary } from './editor-actions.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('document tabs preserve independent undo, caret, scroll, pins and local files across switching and restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-views-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-views-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  for (const title of ['Alpha', 'Beta']) {
    const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-11T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', tags: [], properties: {},
      blocks: Array.from({ length: title === 'Alpha' ? 60 : 3 }, (_, i) => ({ id: title + '-' + i, type: 'paragraph', content: [{ type: 'text', text: title + ' paragraph ' + i, styles: {} }] })) }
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
  const title = () => editor().getByRole('textbox', { name: 'Document title', exact: true })
  const body = () => editor().locator('.bn-editor')
  const block = (name: string) => editor().locator('[data-id="' + name + '"] .bn-inline-content').first()
  const disk = async (name: string) => JSON.parse(await readFile(join(root, 'Notes', name + '.rove.json'), 'utf8')) as NoteDocument
  const openNote = async (name: string) => (await documentLibrary(page)).getByRole('button').filter({ has: page.getByText(name, { exact: true }) }).click()
  const tab = (name: string) => editor().getByRole('tab', { name: new RegExp(name + '$') })
  const scroll = () => title().evaluate(node => node.closest('[role="tabpanel"]')!.scrollTop)
  try {
    await launch(); await openNote('Alpha')
    await block('Alpha-45').click(); await page!.keyboard.press('End'); await page!.keyboard.insertText(' retained-change')
    await expect.poll(async () => JSON.stringify(await disk('Alpha'))).toContain('retained-change')
    const beforeScroll = await scroll(); expect(beforeScroll).toBeGreaterThan(500)
    await openNote('Beta'); await expect(title()).toHaveValue('Beta')
    await block('Beta-1').click(); await page!.keyboard.press('End'); await page!.keyboard.insertText(' beta-edit')
    await expect.poll(async () => JSON.stringify(await disk('Beta'))).toContain('beta-edit')
    await tab('Alpha').click(); await expect(title()).toHaveValue('Alpha')
    await expect.poll(scroll).toBe(beforeScroll)
    await body().focus(); await page!.keyboard.press('Control+z')
    await expect(block('Alpha-45')).toHaveText('Alpha paragraph 45')
    await expect.poll(async () => JSON.stringify(await disk('Alpha'))).not.toContain('retained-change')
    expect(JSON.stringify(await disk('Beta'))).toContain('beta-edit')
    await page!.keyboard.press('Control+Shift+z'); await expect(block('Alpha-45')).toHaveText('Alpha paragraph 45 retained-change')
    await tab('Beta').click(); await expect(title()).toHaveValue('Beta'); await expect(title()).toBeEnabled()
    await expect(body()).toHaveAttribute('contenteditable', 'true'); await body().focus(); await page!.keyboard.insertText(' at-caret')
    await expect(block('Beta-1')).toHaveText('Beta paragraph 1 beta-edit at-caret')
    await expect.poll(async () => JSON.stringify(await disk('Beta'))).toContain('at-caret')
    await tab('Alpha').click()
    await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name: 'Pin document', exact: true }).click()
    await expect(editor().getByRole('button', { name: 'Close document Alpha', exact: true })).toHaveCount(0)
    await expect(editor().getByLabel('Pinned document', { exact: true })).toBeVisible()
    await page!.screenshot({ path: join(artifacts, '01-tabs-and-position.png') })
    const finalScroll = await scroll()
    await app!.close(); app = undefined; await launch()
    await expect(title()).toHaveValue('Alpha')
    await expect(editor().getByRole('tab')).toHaveCount(2)
    await expect(editor().getByLabel('Pinned document', { exact: true })).toBeVisible()
    await expect.poll(scroll).toBe(finalScroll)
    await body().focus(); await page!.keyboard.insertText(' after-restart')
    await expect(block('Alpha-45')).toContainText('retained-change after-restart')
    await expect.poll(async () => JSON.stringify(await disk('Alpha'))).toContain('after-restart')
    await tab('Beta').click(); await expect(block('Beta-1')).toHaveText('Beta paragraph 1 beta-edit at-caret')
    // Keyboard navigation and source-editor round trips retain editing state.
    await tab('Beta').focus(); await page!.keyboard.press('ArrowLeft'); await expect(title()).toHaveValue('Alpha')
    await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name: 'Open source editor', exact: true }).click()
    await page!.getByRole('region', { name: 'Text editor', exact: true }).getByRole('tab', { name: /Alpha$/ }).click()
    await body().focus(); await page!.keyboard.press('Control+z'); await expect(block('Alpha-45')).not.toContainText('after-restart')
    const outside = await disk('Beta')
    outside.blocks[1]!.content = [{ type: 'text', text: 'External beta version', styles: {} }]
    await writeFile(join(root, 'Notes/Beta.rove.json'), JSON.stringify(outside))
    await tab('Beta').click(); await expect(block('Beta-1')).toHaveText('External beta version')
    await block('Beta-1').click(); await page!.keyboard.press('End'); await page!.keyboard.insertText(' and new typing')
    await expect.poll(async () => JSON.stringify(await disk('Beta'))).toContain('External beta version and new typing')
    await page!.keyboard.press('Control+z'); await expect(block('Beta-1')).toHaveText('External beta version')
    await tab('Alpha').click()
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(920, 740)))
    const chinese = page!.getByRole('region', { name: '文档编辑器', exact: true })
    await expect(chinese).toBeVisible(); await expect(chinese.getByLabel('已固定文档', { exact: true })).toBeVisible()
    await chinese.getByLabel('文档操作', { exact: true }).click()
    await chinese.getByRole('button', { name: '取消固定文档', exact: true }).click()
    await chinese.getByLabel('文档操作', { exact: true }).click()
    await chinese.getByRole('button', { name: '固定文档', exact: true }).click()
    await page!.screenshot({ path: join(artifacts, '02-chinese-light-narrow.png') })
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(1440, 900)))
    await expect(editor()).toBeVisible()
    await editor().getByRole('button', { name: 'Close document Beta', exact: true }).click()
    await expect(editor().getByRole('tab')).toHaveCount(1)
    await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name: 'Unpin document', exact: true }).click()
    await editor().getByRole('button', { name: 'Close document Alpha', exact: true }).click()
    await expect(editor().getByRole('tab')).toHaveCount(0)
    await expect(title()).toHaveCount(0)
    await app!.close(); app = undefined; await launch()
    await expect(title()).toHaveCount(0)
    expect((await disk('Alpha')).title).toBe('Alpha'); expect((await disk('Beta')).title).toBe('Beta')
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) {
      await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {})
      await writeFile(join(artifacts, 'view-state.json'), JSON.stringify(await page.evaluate(() => ({
        views: Object.fromEntries(Object.keys(localStorage).filter(key => key.startsWith('rove.documents.views.')).map(key => [key, localStorage.getItem(key)])),
        selection: { text: window.getSelection()?.anchorNode?.textContent, offset: window.getSelection()?.anchorOffset },
      })), null, 2)).catch(() => {})
    }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
