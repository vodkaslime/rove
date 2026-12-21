import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLink, documentReferences } from '../packages/editor/src/shared/document-links.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('document links autocomplete, preview, navigate, retain aliases after moves, show backlinks and survive restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-links-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-links-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes/Moved'), { recursive: true }); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note = (title: string): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-11T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', tags: [], properties: {}, blocks: [] })
  const paragraph = (id: string, text: string) => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
  const alpha = note('Alpha'), beta = note('Beta')
  alpha.blocks = [paragraph('first-link', 'First reference '), ...Array.from({ length: 35 }, (_, i) => paragraph('body-' + i, 'Paragraph ' + i + ': ' + 'Working notes. '.repeat(5))), paragraph('deep-link', 'Deep reference '), paragraph('slash-link', ''), paragraph('paste-link', '')]
  beta.blocks = [paragraph('beta-content', 'A preview of Beta with useful linked information.')]
  await writeFile(join(root, 'Notes/alpha.rove.json'), JSON.stringify(alpha)); await writeFile(join(root, 'Notes/beta.rove.json'), JSON.stringify(beta))
  await writeFile(join(root, 'Notes/z-beta.rove.json'), JSON.stringify({ ...note('Beta'), blocks: [paragraph('other-beta', 'A separate note with the same title.')] }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page, first = true
  const errors: string[] = [], consoleErrors: string[] = []; let stderr = ''
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const title = () => editor().getByRole('textbox', { name: 'Document title', exact: true })
  const body = (id: string) => editor().locator('[data-id="' + id + '"] .bn-inline-content').first()
  const link = (id: string) => editor().locator('[data-id="' + id + '"] a').first()
  const readAlpha = async () => JSON.parse(await readFile(join(root, 'Notes/alpha.rove.json'), 'utf8')) as NoteDocument
  const actions = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name, exact: true }).click() }
  const choose = async (name: string) => {
    await expect(title()).toBeEnabled()
    await title().press('Control+p'); const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(title()).toHaveValue(name); await expect(title()).toBeEnabled()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(title()).toBeEnabled()
  }
  const insert = async (id: string, slash = false) => {
    await body(id).click(); await page.keyboard.press('End')
    if (slash) {
      await page.keyboard.type('/link to document'); await expect(page.locator('.bn-suggestion-menu')).toContainText('Link to document'); await page.keyboard.press('Enter')
      await page.keyboard.type('Beta')
    } else await page.keyboard.type('[[Beta')
    await expect(page.locator('.bn-suggestion-menu')).toHaveCount(1)
    await expect(page.locator('.bn-suggestion-menu [role=option]').first()).toContainText('Beta')
    await page.keyboard.press('Enter')
    await expect(link(id)).toHaveAttribute('href', documentLink({ documentId: beta.id }))
    await expect.poll(async () => documentReferences((await readAlpha()).blocks).some(ref => ref.sourceBlockId === id)).toBe(true)
  }
  try {
    await launch(); await expect(title()).toHaveValue('Alpha')
    await insert('first-link')
    await page!.keyboard.press('Control+z'); await expect(link('first-link')).toHaveCount(0)
    await page!.keyboard.press('Control+Shift+z'); await expect(link('first-link')).toHaveAttribute('href', documentLink({ documentId: beta.id }))
    await insert('deep-link'); await insert('slash-link', true)
    await expect.poll(async () => documentReferences((await readAlpha()).blocks).length).toBe(3)
    const previousClipboard = await app!.evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length > 0).map(async item =>
      new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
    try {
      await body('first-link').click(); await page!.keyboard.press('Home'); await page!.keyboard.press('Shift+End'); await page!.keyboard.press('Control+c')
      await body('paste-link').click(); await page!.keyboard.press('Control+v')
      await expect.poll(async () => documentReferences((await readAlpha()).blocks).length).toBe(4)
      await expect(editor().locator('[data-id="paste-link"] a').first()).toHaveAttribute('href', documentLink({ documentId: beta.id }))
      await page!.keyboard.press('Control+z')
      await expect.poll(async () => documentReferences((await readAlpha()).blocks).length).toBe(3)
    } finally { await app!.evaluate(({ clipboard }, items) => items.length ? clipboard.write(items) : clipboard.clear(), previousClipboard); await previousClipboard.dispose() }
    await title().click(); await link('first-link').hover()
    const preview = () => page!.getByRole('region', { name: 'Linked document', exact: true })
    await expect(preview()).toContainText('A preview of Beta')
    await expect.poll(() => preview().evaluate(node => { let opacity = 1; for (let element: Element | null = node; element; element = element.parentElement) opacity *= Number(getComputedStyle(element).opacity); return opacity })).toBe(1)
    await page!.screenshot({ path: join(artifacts, '01-link-preview.png') })
    await preview().getByRole('button', { name: 'Open document', exact: true }).click(); await expect(title()).toHaveValue('Beta'); await expect(title()).toBeEnabled()
    await actions('Backlinks')
    const backlinks = () => editor().getByRole('complementary', { name: 'Backlinks', exact: true })
    await expect(backlinks().getByRole('status')).toHaveText('3 linked passages')
    await backlinks().getByRole('navigation', { name: 'Linked passages', exact: true }).getByRole('button').filter({ hasText: 'Deep reference' }).click()
    await expect(title()).toHaveValue('Alpha'); await expect(body('deep-link')).toBeInViewport()
    await expect.poll(() => page!.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('[data-id]')?.getAttribute('data-id'))).toBe('deep-link')
    await link('deep-link').click({ modifiers: ['Control'] })
    const panes = editor().getByRole('group', { name: /editor pane/ })
    await expect(panes).toHaveCount(2)
    await expect(panes.nth(0).getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Alpha')
    await expect(panes.nth(1).getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Beta')
    await panes.nth(0).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    await title().fill('Beta revised')
    await expect.poll(async () => JSON.parse(await readFile(join(root, 'Notes/beta.rove.json'), 'utf8')).title).toBe('Beta revised')
    await actions('Move or rename document')
    const move = page!.getByRole('dialog', { name: 'Move or rename document', exact: true })
    await move.getByLabel('File name', { exact: true }).fill('renamed'); await move.getByLabel('Location', { exact: true }).selectOption('Notes/Moved')
    await move.getByRole('button', { name: 'Apply location', exact: true }).click()
    const targetPath = join(root, 'Notes/Moved/renamed.rove.json')
    await expect.poll(async () => readFile(targetPath, 'utf8').then(data => JSON.parse(data).id).catch(() => '')).toBe(beta.id)
    await expect(move).toHaveCount(0)
    await choose('Alpha'); await title().click(); await link('first-link').hover()
    await expect(preview()).toContainText('Beta revised'); await expect(preview()).toContainText('Notes/Moved/renamed.rove.json')
    await expect(link('first-link')).toHaveText('Beta')
    await link('first-link').click(); await expect(title()).toHaveValue('Beta revised')
    await actions('Backlinks'); await expect(backlinks().getByRole('status')).toHaveText('3 linked passages')
    await page!.screenshot({ path: join(artifacts, '02-backlinks-after-move.png') })
    await app!.close(); app = undefined; await launch()
    await choose('Alpha'); await link('first-link').click(); await expect(title()).toHaveValue('Beta revised')
    const targetBytes = await readFile(targetPath)
    await choose('Alpha'); await rm(targetPath)
    await link('first-link').click(); await expect(editor().getByRole('alert')).toContainText('linked document is unavailable')
    await expect(editor().getByRole('alert')).toBeVisible()
    await expect(title()).toHaveValue('Alpha')
    await writeFile(targetPath, targetBytes); await link('first-link').click(); await expect(title()).toHaveValue('Beta revised')
    await choose('Alpha'); await writeFile(join(root, 'Notes/duplicate.rove.json'), targetBytes)
    await link('first-link').click(); await expect(editor().getByRole('alert')).toContainText('identity is ambiguous')
    await expect(editor().getByRole('alert')).toBeVisible()
    await expect(title()).toHaveValue('Alpha')
    await rm(join(root, 'Notes/duplicate.rove.json')); await link('first-link').click(); await expect(title()).toHaveValue('Beta revised')
    expect(documentReferences((await readAlpha()).blocks).map(ref => ref.documentId)).toEqual([beta.id, beta.id, beta.id])
    await actions('Backlinks'); await expect(backlinks().getByRole('status')).toHaveText('3 linked passages')
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const chinese = page!.getByRole('region', { name: '文档编辑器', exact: true })
    await expect(chinese.getByRole('complementary', { name: '反向链接', exact: true })).toBeVisible()
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(980, 800)))
    await page!.screenshot({ path: join(artifacts, '03-links-chinese-light.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
