import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('visible writing controls preserve typing, selection, local saves, panes and compact themed layout', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-writing-toolbar-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json'), notePath = join(root, 'Notes/writing.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Writing with Rove', createdAt: '2026-12-18T00:00:00.000Z', updatedAt: '2026-12-18T00:00:00.000Z', tags: [], properties: {},
    blocks: [{ id: 'first', type: 'paragraph', content: [{ type: 'text', text: 'A clearer writing experience', styles: {} }] }, { id: 'empty', type: 'paragraph', content: [] }] }
  await writeFile(notePath, JSON.stringify(note)); await writeFile(join(root, 'writing.md'), 'Alpha\n\nBeta\n'); await writeFile(join(root, 'other.md'), 'Independent\n'); await writeFile(join(root, 'code.ts'), 'const value = 1\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, succeeded = false
  const errors: string[] = []
  const disk = async () => JSON.parse(await readFile(notePath, 'utf8')) as NoteDocument
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const pane = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) })
    await pane.getByRole('button', { name: 'Maximize pane', exact: true }).click()
    const native = page.getByRole('region', { name: 'Document editor', exact: true }), bar = native.getByRole('toolbar', { name: 'Writing tools', exact: true })
    await expect(bar).toBeVisible()
    const first = native.locator('[data-id="first"] .bn-inline-content').first(), empty = native.locator('[data-id="empty"] .bn-inline-content').first()
    await first.click(); await page.waitForTimeout(220); await page.keyboard.press('Home')
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await page.keyboard.press('Shift+End')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('A clearer writing experience')
    await bar.getByRole('button', { name: 'Bold', exact: true }).click()
    await expect.poll(async () => JSON.stringify((await disk()).blocks[0]?.content)).toContain('"bold":true')
    await expect(native.locator('.bn-editor')).toBeFocused()
    await bar.getByRole('combobox', { name: 'Text style', exact: true }).selectOption('h2')
    await expect.poll(async () => (await disk()).blocks[0]?.type).toBe('heading')
    await expect.poll(async () => (await disk()).blocks[0]?.props?.level).toBe(2)
    await empty.click(); await bar.getByRole('button', { name: 'Checklist', exact: true }).click(); await page.keyboard.insertText('Try the writing tools')
    await expect.poll(async () => (await disk()).blocks[1]?.type).toBe('checkListItem')
    await expect.poll(async () => JSON.stringify((await disk()).blocks[1]?.content)).toContain('Try the writing tools')
    await bar.getByRole('button', { name: 'Insert or edit link', exact: true }).click()
    const link = page.getByRole('dialog', { name: 'Insert link', exact: true })
    await link.getByLabel('Link URL', { exact: true }).fill('https://example.com'); await link.getByLabel('Link text', { exact: true }).fill('Reference')
    await link.getByRole('button', { name: 'Apply link', exact: true }).click(); await expect(link).toHaveCount(0)
    await expect.poll(async () => JSON.stringify((await disk()).blocks)).toContain('https://example.com')
    await expect(native.locator('.bn-editor')).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await bar.getByRole('button', { name: 'Insert or edit link', exact: true }).click()
    const editingLink = page.getByRole('dialog', { name: 'Edit link', exact: true })
    await expect(editingLink.getByLabel('Link text', { exact: true })).toHaveValue('Reference')
    await editingLink.getByLabel('Link URL', { exact: true }).fill('https://example.org')
    await editingLink.getByRole('button', { name: 'Apply link', exact: true }).click()
    await expect.poll(async () => JSON.stringify((await disk()).blocks)).toContain('https://example.org')
    await expect(native.locator('[data-id="empty"] a')).toHaveText('Reference')
    await bar.getByRole('button', { name: 'Insert content', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Table', exact: true }).click()
    await expect.poll(async () => (await disk()).blocks.some(block => block.type === 'table')).toBe(true)
    await page.screenshot({ path: join(evidence, '01-document-dark.png') })
    await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
    await openSourceFile(page, 'writing.md')
    const source = page.getByRole('region', { name: 'Text editor', exact: true }), tools = source.getByRole('toolbar', { name: 'Writing tools', exact: true }), content = source.locator('.cm-content').first()
    await expect(tools).toBeVisible(); await content.press('Control+Home'); await content.press('Shift+End')
    await tools.getByRole('button', { name: 'Bold', exact: true }).click()
    await expect.poll(() => readFile(join(root, 'writing.md'), 'utf8')).toBe('**Alpha**\n\nBeta\n')
    await expect(content).toBeFocused(); await content.press('Control+z')
    await expect.poll(() => readFile(join(root, 'writing.md'), 'utf8')).toBe('Alpha\n\nBeta\n')
    await tools.getByRole('combobox', { name: 'Text style', exact: true }).selectOption('h2')
    await expect.poll(() => readFile(join(root, 'writing.md'), 'utf8')).toBe('## Alpha\n\nBeta\n')
    await content.press('Control+End'); await tools.getByRole('button', { name: 'Checklist', exact: true }).click(); await page.keyboard.insertText('A quick note')
    await expect.poll(() => readFile(join(root, 'writing.md'), 'utf8')).toContain('- [ ] A quick note')
    await tools.getByRole('button', { name: 'Insert content', exact: true }).click(); await page.getByRole('menuitem', { name: 'Code block', exact: true }).click()
    await expect(content).toBeFocused(); await page.keyboard.insertText('echo hello')
    await expect.poll(() => readFile(join(root, 'writing.md'), 'utf8')).toContain('```\necho hello\n```')
    await source.getByLabel('Markdown view', { exact: true }).selectOption('reading'); await expect(tools).toHaveCount(0)
    await source.getByLabel('Markdown view', { exact: true }).selectOption('live'); await expect(tools).toBeVisible()
    await openSourceFile(page, 'code.ts'); await expect(tools).toHaveCount(0)
    await openSourceFile(page, 'writing.md')
    await source.getByLabel('Editor actions', { exact: true }).click(); await source.getByRole('button', { name: 'Open in other pane', exact: true }).click()
    const panes = page.locator('[data-source-pane]'); await expect(panes).toHaveCount(2)
    const otherContent = panes.nth(1).locator('.cm-content')
    await otherContent.focus(); await openSourceFile(page, 'other.md'); await otherContent.press('Control+Home'); await otherContent.press('Shift+End')
    await panes.nth(1).getByRole('toolbar', { name: 'Writing tools', exact: true }).getByRole('button', { name: 'Italic', exact: true }).click()
    await expect.poll(() => readFile(join(root, 'other.md'), 'utf8')).toBe('*Independent*\n')
    expect(await readFile(join(root, 'writing.md'), 'utf8')).toContain('## Alpha')
    await panes.nth(1).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    const saved = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    const chineseBar = page.getByRole('toolbar', { name: '写作工具', exact: true })
    await expect(chineseBar).toBeVisible()
    await chineseBar.getByRole('button', { name: '插入内容', exact: true }).click()
    await expect(page.getByRole('menuitem', { name: '插入附件', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowDown'); await expect(page.getByRole('menuitem', { name: '插入表格', exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(chineseBar.getByRole('button', { name: '插入内容', exact: true })).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('menuitem', { name: '插入表格', exact: true })).toHaveCount(0)
    await expect(chineseBar.getByRole('button', { name: '插入内容', exact: true })).toBeFocused()
    const bounds = await chineseBar.boundingBox(); expect(bounds!.height).toBeLessThan(40); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(521)
    await page.screenshot({ path: join(evidence, '02-markdown-light-narrow.png') })
    expect(errors).toEqual([]); succeeded = true
  } finally {
    const page = app && (await app.windows())[0]
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
