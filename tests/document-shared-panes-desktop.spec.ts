import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('same-document panes synchronize edits, keep independent undo and positions, and retain delayed attachments', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-shared-panes-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-shared-panes-desktop')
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
  const actions = async (name: string) => {
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().locator('details[open]').getByRole('button', { name, exact: true }).click()
  }
  const scroll = (index: number) => pane(index).getByRole('tabpanel').evaluate(node => node.scrollTop)
  let release: (() => Promise<void>) | undefined
  try {
    await launch(); await open('Alpha')
    await actions('Open in other pane')
    await expect(title(0)).toHaveValue('Alpha'); await expect(title(1)).toHaveValue('Alpha')
    await expect(editor().getByRole('tab')).toHaveCount(1)
    await block(0, 'Alpha-1').click(); await page!.keyboard.press('End'); await page!.keyboard.insertText(' left-edit')
    await expect(block(1, 'Alpha-1')).toHaveText('Alpha paragraph 1 left-edit')
    await block(1, 'Alpha-2').click(); await page!.keyboard.press('End'); await page!.keyboard.insertText(' right-edit')
    await expect(block(0, 'Alpha-2')).toHaveText('Alpha paragraph 2 right-edit')
    await block(0, 'Alpha-1').click(); await page!.keyboard.press('Control+z')
    await expect(block(1, 'Alpha-1')).toHaveText('Alpha paragraph 1')
    await expect(block(1, 'Alpha-2')).toHaveText('Alpha paragraph 2 right-edit')
    await page!.keyboard.press('Control+Shift+z'); await expect(block(1, 'Alpha-1')).toContainText('left-edit')
    await block(1, 'Alpha-2').click(); await page!.keyboard.press('Control+z')
    await expect(block(0, 'Alpha-2')).toHaveText('Alpha paragraph 2')
    await expect(block(0, 'Alpha-1')).toContainText('left-edit')
    await page!.keyboard.press('Control+Shift+z')
    await block(0, 'Alpha-6').click(); await page!.keyboard.press('Home'); await page!.keyboard.press('Shift+End'); await page!.keyboard.press('Control+b')
    await expect(block(1, 'Alpha-6').locator('strong')).toHaveText('Alpha paragraph 6')
    await block(0, 'Alpha-59').click(); await page!.keyboard.press('End'); await page!.keyboard.press('Enter')
    await page!.keyboard.type('/table'); await page!.keyboard.press('Enter')
    await expect(pane(1).locator('.bn-editor table')).toHaveCount(1)
    await pane(1).locator('.bn-editor table tr').first().locator('td, th').first().click()
    await page!.keyboard.insertText('Shared table cell')
    await expect(pane(0).locator('.bn-editor table')).toContainText('Shared table cell')
    await page!.keyboard.press('Control+z')
    await expect(pane(0).locator('.bn-editor table')).not.toContainText('Shared table cell')
    await expect(pane(0).locator('.bn-editor table')).toHaveCount(1)
    await page!.keyboard.press('Control+Shift+z')
    await expect(pane(0).locator('.bn-editor table')).toContainText('Shared table cell')
    // The unfocused pane's caret follows edits before it without adopting the
    // other pane's selection or including that edit in its own undo history.
    await block(1, 'Alpha-4').click(); await page!.keyboard.press('End')
    await block(0, 'Alpha-0').click(); await page!.keyboard.press('Home'); await page!.keyboard.insertText('Prefix ')
    await pane(1).locator('.bn-editor').focus(); await page!.keyboard.insertText(' retained-caret')
    await expect(block(0, 'Alpha-4')).toHaveText('Alpha paragraph 4 retained-caret')
    await block(0, 'Alpha-45').click()
    const leftScroll = await scroll(0), rightScroll = await scroll(1)
    expect(leftScroll).toBeGreaterThan(rightScroll + 500)
    await page!.screenshot({ path: join(artifacts, '01-same-document-independent-positions.png') })
    // Close the active scrolled pane through its persistent action menu without
    // scrolling back to its title and replacing the remembered reading position.
    await actions('Close editor pane')
    await expect(pane(1)).toHaveCount(0); await expect.poll(() => scroll(0)).toBe(rightScroll)
    await pane(0).locator('.bn-editor').focus(); await page!.keyboard.press('Control+z')
    await expect(block(0, 'Alpha-4')).not.toContainText('retained-caret')
    await expect(block(0, 'Alpha-0')).toHaveText('Prefix Alpha paragraph 0')
    await page!.keyboard.press('Control+Shift+z')
    await actions('Open in other pane')
    await expect.poll(() => scroll(1)).toBe(leftScroll)
    // Qualify pixel restoration with the same text-only document and layout.
    // Media layout shifts and changed library widths belong to D18's remaining
    // semantic reading-position work, recorded separately in the capability audit.
    const textPositions = [await scroll(0), await scroll(1)]
    await app!.close(); app = undefined; await launch()
    await expect(title(0)).toHaveValue('Alpha'); await expect(title(1)).toHaveValue('Alpha')
    await expect.poll(() => scroll(0)).toBe(textPositions[0]); await expect.poll(() => scroll(1)).toBe(textPositions[1])
    await expect(block(1, 'Alpha-6').locator('strong')).toHaveText('Alpha paragraph 6')
    await expect(pane(0).locator('.bn-editor table')).toContainText('Shared table cell')
    await pane(0).locator('.bn-editor').focus(); await page!.keyboard.insertText(' restored-text-caret')
    await expect(block(1, 'Alpha-4')).toContainText('restored-text-caret')
    // Real upload carrier, held at its original Worker send entry. The source
    // editor becomes headless while its other pane remains editable.
    const png = await title(0).screenshot()
    await page!.evaluate(() => {
      const original = Worker.prototype.postMessage
      const state = window as unknown as { uploadWaiting: boolean; releaseUpload?: () => void }
      state.uploadWaiting = false
      Worker.prototype.postMessage = function(message: unknown, ...rest: unknown[]) {
        const request = message as { url?: string }
        if (request?.url && new URL(request.url).searchParams.get('name') === 'shared.png') {
          state.uploadWaiting = true
          state.releaseUpload = () => { Worker.prototype.postMessage = original; Reflect.apply(original, this, [message, ...rest]); delete state.releaseUpload }
        } else Reflect.apply(original, this, [message, ...rest])
      }
    })
    release = () => page!.evaluate(() => (window as unknown as { releaseUpload?: () => void }).releaseUpload?.())
    const data = await page!.evaluateHandle(base64 => {
      const transfer = new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], 'shared.png', { type: 'image/png' })); return transfer
    }, png.toString('base64'))
    const target = block(0, 'Alpha-0'); await target.scrollIntoViewIfNeeded(); const rect = (await target.boundingBox())!
    await target.dispatchEvent('drop', { dataTransfer: data, clientX: rect.x + 6, clientY: rect.y + 8 }); await data.dispose()
    await expect.poll(() => page!.evaluate(() => (window as unknown as { uploadWaiting: boolean }).uploadWaiting)).toBe(true)
    await title(0).click(); await open('Beta')
    await expect(title(0)).toHaveValue('Beta'); await expect(title(1)).toHaveValue('Alpha')
    await block(1, 'Alpha-3').click()
    await expect.poll(() => page!.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('[data-id]')?.getAttribute('data-id'))).toBe('Alpha-3')
    await page!.keyboard.press('End'); await page!.keyboard.insertText(' during-upload')
    await release!()
    await expect.poll(async () => JSON.stringify(await disk('Alpha'))).toContain('rove-asset:')
    expect(JSON.stringify(await disk('Alpha'))).toContain('during-upload')
    expect(JSON.stringify(await disk('Beta'))).not.toContain('rove-asset:')
    const url = String((await disk('Alpha')).blocks.find(block => block.type === 'image')!.props!.url)
    expect(await readFile(join(root, decodeURIComponent(url.slice('rove-asset:'.length).split('#')[0]!)))).toEqual(png)
    await title(0).click(); await open('Alpha')
    await expect(block(0, 'Alpha-3')).toContainText('during-upload')
    await expect(pane(0).locator('.bn-editor img')).toHaveCount(1); await expect(pane(1).locator('.bn-editor img')).toHaveCount(1)
    await title(0).fill('Shared Alpha')
    await expect(title(1)).toHaveValue('Shared Alpha')
    await expect.poll(async () => (await disk('Alpha')).title).toBe('Shared Alpha')
    await block(0, 'Alpha-1').click(); await block(1, 'Alpha-45').click()
    await app!.close(); app = undefined; await launch()
    await expect(title(0)).toHaveValue('Shared Alpha'); await expect(title(1)).toHaveValue('Shared Alpha')
    await expect.poll(() => editor().locator('.bn-editor img').evaluateAll(images => images.length === 2 && images.every(image => (image as HTMLImageElement).naturalWidth > 0))).toBe(true)
    await pane(1).locator('.bn-editor').focus(); await page!.keyboard.insertText(' after-restart')
    await expect(block(0, 'Alpha-45')).toContainText('after-restart')
    await expect.poll(async () => JSON.stringify(await disk('Alpha'))).toContain('after-restart')
    await writeFile(join(root, 'Notes/Alpha.rove.json'), JSON.stringify({ ...await disk('Alpha'), title: 'Outside Alpha' }))
    await title(1).fill('Pending shared Alpha')
    await expect.poll(async () => (await pending()).length).toBe(1)
    await expect(editor().getByLabel('Document needs attention', { exact: true })).toHaveCount(1)
    await editor().getByRole('button', { name: 'Save a separate copy', exact: true }).click()
    await expect(title(0)).toHaveValue('Pending shared Alpha (Copy)'); await expect(title(1)).toHaveValue('Pending shared Alpha (Copy)')
    expect((await disk('Alpha')).title).toBe('Outside Alpha')
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(980, 800)))
    const chinese = page!.getByRole('region', { name: '文档编辑器', exact: true })
    await expect(chinese.getByRole('textbox', { name: '文档标题', exact: true })).toHaveCount(2)
    await page!.screenshot({ path: join(artifacts, '02-shared-chinese-stacked.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await release?.().catch(() => {}); await app?.close(); await rm(root, { recursive: true, force: true }) }
})
