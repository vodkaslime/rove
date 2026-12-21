import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { respondCompletion } from './model-fixture.js'
import { documentText, type NoteDocument } from '../packages/editor/src/shared/document.js'
import type { EditorSelection } from '../packages/editor/src/shared/editor-selection.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

declare global { interface Window { editorSelectionFixture?: { editorId(): string; read(): EditorSelection | null } } }
const require = createRequire(resolve('apps/desktop/package.json'))
const probe = `return { inject:['roveEditor'], apply(ctx) {
  const service=ctx.roveEditor, fixture={editorId:()=>service.getSnapshot()[0].id,read:()=>service.readSelection(fixture.editorId())};
  window.editorSelectionFixture=fixture;
  ctx.effect(()=>()=>{if(window.editorSelectionFixture===fixture) delete window.editorSelectionFixture;});
} }`

test('writing-tools captures real selections in its own view with original review, Inspect, exact saves, undo and restart', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-selection-companion-')), profile = join(root, 'profile')
  const artifacts = await mkdtemp(resolve('.artifacts/editor-selection-access-desktop-'))
  await mkdir(profile); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json'), nativePath = join(root, 'Notes/selection.rove.json'), sourcePath = join(root, 'selection.md')
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Selection companion', createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: ['retained'], properties: { keep: { values: [true, 7] } }, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'Before selected prose after.', styles: { bold: true } }] },
    { id: 'opaque', type: 'future.chart', props: { values: [4, 2] }, content: [{ type: 'text', text: 'Keep this opaque block.', styles: {} }] },
  ] }
  const markdown = '\uFEFF---\r\nkeep: [true, 7]\n---\r\n# Source selection\n\nBefore **selected prose** after.\r\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(nativePath, JSON.stringify(native)); await writeFile(sourcePath, markdown)
  const modules = join(root, '.rove/modules'), fixture = join(modules, 'selection-probe')
  await mkdir(fixture, { recursive: true }); await cp(resolve('examples/modules/writing-tools'), join(modules, 'writing-tools'), { recursive: true })
  await writeFile(join(fixture, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'selection-probe', version: '1.0.0', description: 'Read-only selection observation', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(fixture, 'client.js'), probe)
  let targetId = '', step = 0
  const inspected: unknown[] = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body), call = step++ % 2 === 0
    if (!call) inspected.push(JSON.parse(payload.messages.findLast((message: { role: string }) => message.role === 'tool').content))
    respondCompletion(response, { choices: [{ message: call ? { tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: {
      name: 'cordis_inspect_query', arguments: JSON.stringify({ platform: 'client', provider: 'RoveEditor', method: 'readSelection', input: { editorId: targetId } }),
    } }] } : { content: 'Selection inspection complete.' } }] })
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done)); const address = server.address() as { port: number }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: 'selection-inspect-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}` }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const companion = () => page.getByRole('region', { name: 'Writing tools', exact: true })
  const dialog = () => page.getByRole('dialog', { name: 'Selection extensions', exact: true })
  const disk = async () => JSON.parse(await readFile(nativePath, 'utf8')) as NoteDocument
  const enable = async (name: string) => { await selectModule(page, name); const button = page.getByRole('button', { name: 'Enable', exact: true }); if (await button.count()) await button.click() }
  const open = async (name: string) => { await selectModule(page, name); await page.getByRole('button', { name: 'Open view', exact: true }).click() }
  const switchTo = async (name: string) => {
    await page.getByRole('region', { name: /^(Document editor|Text editor)$/ }).getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter')
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-18000) }); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) { await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await enable('Text editor') }
    await open('Text editor'); await enable('writing-tools'); await enable('selection-probe'); await open('Text editor'); first = false
  }
  const selectNative = async () => {
    await editor().locator('[data-id="intro"] .bn-inline-content').scrollIntoViewIfNeeded()
    const points = await editor().locator('[data-id="intro"] .bn-inline-content').evaluate(element => {
      const node = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()!
      return [7, 21].map(offset => { const range = document.createRange(); range.setStart(node, offset); range.collapse(true); const rect = range.getBoundingClientRect(); return { x: rect.x + .2, y: rect.y + rect.height / 2 } })
    })
    await page.mouse.move(points[0]!.x, points[0]!.y); await page.mouse.down(); await page.mouse.move(points[1]!.x, points[1]!.y, { steps: 8 }); await page.mouse.up()
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('selected prose')
  }
  const capture = async () => {
    await open('writing-tools'); await companion().getByRole('button', { name: 'Capture selection', exact: true }).click()
    await expect(companion().getByRole('blockquote', { name: 'Selected text', exact: true })).toHaveText('selected prose')
    expect(await page.evaluate(() => window.editorSelectionFixture!.read()?.parts)).toEqual([{ id: 'part-1', text: 'selected prose' }])
  }
  const review = async () => {
    await companion().getByRole('button', { name: 'Uppercase selection', exact: true }).click()
    await expect(dialog().getByRole('button', { name: 'Accept changes', exact: true })).toBeEnabled()
    await expect(dialog()).toContainText('SELECTED PROSE')
  }
  const close = async () => { await dialog().getByRole('button', { name: 'Close document panel', exact: true }).click(); await expect(dialog()).toHaveCount(0) }
  const inspect = async (expected: EditorSelection | null) => {
    const count = inspected.length; targetId = await page.evaluate(() => window.editorSelectionFixture!.editorId())
    await page.getByRole('button', { name: 'Show Agent sidebar', exact: true }).click()
    await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Read the selected passages without changing anything.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => inspected.length).toBe(count + 1)
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
    expect((inspected[count] as { data: unknown }).data).toEqual(expected)
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
  }
  try {
    await launch(); await switchTo(native.title)
    await inspect(null); expect(await disk()).toEqual(native)
    await selectNative(); const selected = await page.evaluate(() => window.editorSelectionFixture!.read())
    expect(selected?.surface).toBe('document'); await capture(); await inspect(selected)
    await review(); await page.screenshot({ path: join(artifacts, '01-native-review-dark.png') })
    expect(await disk()).toEqual(native)
    await dialog().getByRole('button', { name: 'Reject proposal', exact: true }).click(); await expect(dialog()).toHaveCount(0)
    expect(await disk()).toEqual(native)
    await review(); await dialog().getByRole('button', { name: 'Accept changes', exact: true }).click()
    await expect.poll(async () => documentText((await disk()).blocks)).toContain('Before SELECTED PROSE after.')
    expect((await disk()).blocks[1]).toEqual(native.blocks[1]); expect((await disk()).properties).toEqual(native.properties)
    expect((await disk()).blocks[0]!.content).toEqual([{ type: 'text', text: 'Before SELECTED PROSE after.', styles: { bold: true } }])
    await dialog().getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(async () => (await disk()).blocks).toEqual(native.blocks); await close()
    await capture(); await companion().getByRole('button', { name: 'Selection length', exact: true }).click(); await expect(dialog()).toContainText('14 characters selected.'); await close()
    console.log('Companion native selection, original review/rejection/acceptance/undo and read-only Inspect passed')
    // A captured passage cannot silently retarget after another user edit.
    await open('Text editor'); await editor().getByRole('textbox', { name: 'Document title', exact: true }).fill('Changed after capture')
    await expect.poll(async () => (await disk()).title).toBe('Changed after capture')
    await open('writing-tools'); await companion().getByRole('button', { name: 'Uppercase selection', exact: true }).click()
    await expect(dialog().getByRole('alert')).toContainText('document changed'); await expect(dialog().getByRole('button', { name: 'Accept changes', exact: true })).toHaveCount(0); await close()
    await expect(companion().getByRole('button', { name: 'Uppercase selection', exact: true })).toBeFocused()
    await open('Text editor'); await switchTo('selection.md')
    await source().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const text = source().getByRole('textbox', { name: 'Editor text', exact: true }); await text.click(); await page.keyboard.press('Control+Home')
    for (let i = 0; i < markdown.slice(0, markdown.indexOf('selected prose')).replace(/\r\n/g, '\n').length; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.down('Shift'); for (let i = 0; i < 14; i++) await page.keyboard.press('ArrowRight'); await page.keyboard.up('Shift')
    const sourceSelection = await page.evaluate(() => window.editorSelectionFixture!.read()); expect(sourceSelection?.surface).toBe('markdown')
    await capture(); await inspect(sourceSelection); expect(await readFile(sourcePath, 'utf8')).toBe(markdown)
    await review(); await page.screenshot({ path: join(artifacts, '02-markdown-review-dark.png') })
    await dialog().getByRole('button', { name: 'Accept changes', exact: true }).click(); await expect.poll(() => readFile(sourcePath, 'utf8')).toBe(markdown.replace('selected prose', 'SELECTED PROSE'))
    await dialog().getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(() => readFile(sourcePath, 'utf8')).toBe(markdown); await close()
    await capture(); await review()
    await writeFile(sourcePath, markdown + 'External text.\n')
    await expect(dialog().getByRole('button', { name: 'Accept changes', exact: true })).toBeDisabled(); await expect(dialog().getByRole('alert')).toContainText('changed'); await close()
    expect(await readFile(sourcePath, 'utf8')).toBe(markdown + 'External text.\n')
    console.log('Companion Markdown exact-source saving/undo, Inspect and outside-write refusal passed')
    await open('Text editor'); await switchTo('Changed after capture'); await selectNative(); await capture(); await review()
    await dialog().getByRole('button', { name: 'Accept changes', exact: true }).click(); await expect.poll(async () => documentText((await disk()).blocks)).toContain('SELECTED PROSE'); await close()
    await selectModule(page, 'writing-tools'); await moduleAction(page, page.getByRole('article', { name: 'Saved module writing-tools', exact: true }), 'Disable')
    expect(documentText((await disk()).blocks)).toContain('SELECTED PROSE')
    await enable('writing-tools'); await selectModule(page, 'writing-tools'); await moduleAction(page, page.getByRole('article', { name: 'Saved module writing-tools', exact: true }), 'Review source')
    const moduleReview = page.getByRole('dialog', { name: 'Review module', exact: true }); await moduleReview.getByRole('button', { name: 'Run and start with workspace', exact: true }).click(); await expect(moduleReview).toHaveCount(0)
    await app!.close(); app = undefined; await launch(); await switchTo('Changed after capture')
    await expect(editor().locator('[data-id="intro"] .bn-inline-content')).toHaveText('Before SELECTED PROSE after.')
    await open('writing-tools'); await expect(companion().getByRole('blockquote')).toHaveCount(0)
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const nativeWindow = await app!.browserWindow(page); await nativeWindow.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }); await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
    const chinese = page.getByRole('region', { name: zh['Writing tools'], exact: true }); await expect(chinese).toBeVisible()
    await chinese.getByRole('button', { name: zh['Capture selection'], exact: true }).click()
    await page.screenshot({ path: join(artifacts, '03-companion-chinese-narrow.png') }); expect(await chinese.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await chinese.getByRole('button', { name: zh['Selection length'], exact: true }).click()
    const chineseReview = page.getByRole('dialog', { name: zh['Selection extensions'], exact: true })
    await expect(chineseReview).toContainText(zh['{count} characters selected.'].replace('{count}', '14'))
    await expect.poll(() => chineseReview.evaluate(node => node.contains(document.activeElement))).toBe(true)
    expect(await chineseReview.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '04-review-chinese-narrow.png') })
    await page.keyboard.press('Escape'); await expect(chineseReview).toHaveCount(0)
    await expect(chinese.getByRole('button', { name: zh['Selection length'], exact: true })).toBeFocused()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ root, inspected, errors, consoleErrors, native: await disk(), markdown: await readFile(sourcePath, 'utf8') }, null, 2))
    console.log('Module/app restart and Chinese narrow companion passed; evidence: ' + artifacts)
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.txt'), (await page.locator('body').innerText().catch(() => '')) + '\n' + stderr + '\n' + JSON.stringify({ errors, consoleErrors, inspected })) }
    console.error('Retained failure: ' + artifacts); throw error
  } finally { await app?.close(); await new Promise<void>(done => server.close(() => done())); await rm(root, { recursive: true, force: true }) }
})
