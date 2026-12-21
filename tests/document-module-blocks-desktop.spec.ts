import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile, cp } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import type { DocumentBlockRenderProps } from '../packages/editor/src/client/document-block-providers.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

interface Probe {
  latest: Record<string, DocumentBlockRenderProps>
  mounted: Record<string, DocumentBlockRenderProps>
  propose(): void
  read(): NoteDocument
  unregister(): void
}
declare global { interface Window { documentBlockProbe?: Probe; staleBlockUpdate?: () => boolean } }
const require = createRequire(resolve('apps/desktop/package.json'))
const client = `return { inject: ['roveEditor'], apply(ctx) {
  const service = ctx.roveEditor, selected = () => service.getSnapshot()[0].id;
  const workspaceId = service.getSnapshot()[0].workspaceId;
  const probe = { latest: {}, mounted: {}, read: () => service.readDocument(selected()).document,
    propose() { const read = service.readDocument(selected()); service.proposeDocumentEdit(selected(), { ...read, summary: 'Review module block read-only behavior', operations: [{ kind: 'title', title: 'Reviewed blocks' }] }); },
  };
  function Counter(props) {
    const { block, editable, mode, update } = props;
    const [failed, fail] = React.useState(false);
    const identity = React.useRef(crypto.randomUUID()).current;
    React.useLayoutEffect(() => { probe.latest[mode] = props; probe.mounted[identity] = props; return () => { delete probe.mounted[identity]; }; });
    if (failed) throw new Error('Expected document block renderer failure');
    return React.createElement('section', { 'aria-label': 'Counter control', 'data-probe-id': identity },
      React.createElement('output', null, 'Count: ' + block.props.value),
      React.createElement('button', { disabled: !editable, onClick: () => update({ props: { value: block.props.value + 1 }, text: 'Count: ' + (block.props.value + 1) }) }, 'Increment'),
      React.createElement('button', { disabled: !editable, onClick: () => update({ props: { value: 999 }, text: '' }) }, 'Invalid update'),
      React.createElement('button', { onClick: () => fail(true) }, 'Throw renderer'));
  }
  ctx.effect(() => { probe.unregister = service.registerDocumentBlock({ workspaceId, type: 'test.counter', label: 'Counter control',
    create: () => ({ props: { value: 0 }, text: 'Count: 0' }), render: Counter }); return probe.unregister; });
  ctx.effect(() => service.registerDocumentBlock({ workspaceId, type: 'test.invalid', label: 'Invalid factory', create: () => ({ text: '', props: { invalid: true } }), render: () => null }));
  ctx.effect(() => service.registerDocumentBlock({ workspaceId: 'other-workspace', type: 'test.other', label: 'Other workspace control', create: () => ({ text: 'Other' }), render: () => null }));
  window.documentBlockProbe = probe;
  ctx.effect(() => () => { if (window.documentBlockProbe === probe) delete window.documentBlockProbe; });
} }`

test('independent document blocks retain data, autosave, undo, pane history, read-only review, module lifetime and portable fallback', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-blocks-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-module-blocks-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/blocks.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Module notebook', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: ['modules'], properties: { keep: { exact: [true, null, 7] } }, blocks: [
    { id: 'counter', type: 'test.counter', props: { value: 4, opaque: { retained: [1, true, null] } }, content: [{ type: 'text', text: 'Count: 4', styles: {} }], children: [{ id: 'nested', type: 'paragraph', content: [{ type: 'text', text: 'Nested content stays intact.', styles: { bold: true } }] }] },
    { id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Outside text stays intact.', styles: {} }] },
    { id: 'insert', type: 'paragraph', content: [] },
    { id: 'bad-insert', type: 'paragraph', content: [] },
  ] }
  await writeFile(path, JSON.stringify(original))
  const modules = join(root, '.rove/modules'), probeDir = join(modules, 'block-probe')
  await mkdir(probeDir, { recursive: true })
  await cp(resolve('examples/modules/document-chart'), join(modules, 'document-chart'), { recursive: true })
  await writeFile(join(probeDir, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'block-probe', version: '1.0.0', description: 'Independent document block lifecycle fixture', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(probeDir, 'client.js'), client)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const pane = (index = 0) => editor().getByRole('group', { name: index === 0 ? 'First editor pane' : 'Second editor pane', exact: true })
  const counter = (index = 0) => pane(index).locator('[data-id="counter"] [data-module-block]')
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const actions = async (label: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name: label, exact: true }).click() }
  const openEditor = async () => { await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(editor()).toBeVisible() }
  const enable = async (name: string) => { await selectModule(page, name); const button = page.getByRole('button', { name: 'Enable', exact: true }); if (await button.count()) await button.click() }
  const disable = async (name: string) => { await selectModule(page, name); await moduleAction(page, page.getByRole('article', { name: 'Saved module ' + name, exact: true }), 'Disable'); await expect(page.getByRole('button', { name: 'Enable', exact: true })).toBeVisible() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-18000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) { await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await enable('Text editor') }
    await openEditor(); first = false
  }
  const insert = async (id: string, label: string) => {
    await pane().locator('[data-id="' + id + '"] .bn-inline-content').click()
    const before = await page.evaluate(() => ({ focus: document.activeElement?.outerHTML.slice(0, 600), selection: window.getSelection()?.anchorNode?.parentElement?.outerHTML.slice(0, 600) }))
    await page.keyboard.type('/' + label)
    await writeFile(join(artifacts, 'insert-' + id + '.json'), JSON.stringify({ before, after: await page.evaluate(() => ({ focus: document.activeElement?.outerHTML.slice(0, 600), selection: window.getSelection()?.anchorNode?.parentElement?.outerHTML.slice(0, 600), content: window.documentBlockProbe!.read() })) }, null, 2))
    await expect(page.locator('.bn-suggestion-menu')).toBeVisible(); await page.keyboard.press('Enter')
  }
  try {
    await launch()
    await expect(pane().locator('[data-preserved-block]')).toContainText('Count: 4')
    const originalBytes = await readFile(path, 'utf8')
    await enable('block-probe'); await enable('document-chart'); await openEditor()
    await expect(counter()).toContainText('Count: 4'); expect(await readFile(path, 'utf8')).toBe(originalBytes)
    await page.evaluate(() => { const { update } = window.documentBlockProbe!.latest.edit!; window.staleBlockUpdate = () => update({ props: { value: 999 }, text: 'Count: 999' }) })
    await counter().getByRole('button', { name: 'Increment', exact: true }).click()
    await expect.poll(async () => (await disk()).blocks[0]!.props!.value).toBe(5)
    expect(await page.evaluate(() => window.staleBlockUpdate!())).toBe(false)
    expect((await disk()).blocks[0]!.props!.opaque).toEqual(original.blocks[0]!.props!.opaque)
    // Native child blocks may acquire the engine's explicit default props on first edit.
    expect((await disk()).blocks[0]!.children).toMatchObject(original.blocks[0]!.children!)
    expect((await disk()).blocks[0]!.children).toHaveLength(1)
    await pane().locator('[data-id="paragraph"] .bn-inline-content').click(); await page.keyboard.press('Control+z')
    await expect(counter()).toContainText('Count: 4')
    expect(await page.evaluate(() => window.staleBlockUpdate!())).toBe(false)
    await page.keyboard.press('Control+Shift+z'); await expect(counter()).toContainText('Count: 5')
    await counter().getByRole('button', { name: 'Invalid update', exact: true }).click()
    await expect(counter().getByRole('alert')).toContainText('readable text summary')
    expect((await disk()).blocks[0]!.props!.value).toBe(5)
    await insert('insert', 'rove-example.chart')
    await expect(pane().locator('[data-module-block="rove-example.chart"]')).toBeVisible()
    const chart = () => pane().locator('[data-module-block="rove-example.chart"]')
    await chart().getByRole('button', { name: 'Edit chart', exact: true }).click()
    await chart().getByLabel('Chart title', { exact: true }).fill('Local latency')
    await chart().getByLabel('Chart values', { exact: true }).fill('Parse, 8\nRender, 12\nSave, 4')
    await chart().getByRole('button', { name: 'Apply chart', exact: true }).click()
    await expect(chart().getByRole('img')).toHaveAccessibleName('Local latency Parse: 8 Render: 12 Save: 4')
    await expect.poll(async () => (await disk()).blocks.find(block => block.type === 'rove-example.chart')?.props?.title).toBe('Local latency')
    await insert('bad-insert', 'invalid factory')
    await expect(editor().getByRole('alert').filter({ hasText: 'could not insert' })).toBeVisible()
    expect((await disk()).blocks.some(block => block.type === 'test.invalid')).toBe(false)
    await editor().getByRole('button', { name: 'Dismiss', exact: true }).click()
    await actions('Open in other pane')
    await expect(counter(1)).toContainText('Count: 5')
    const otherChart = pane(1).locator('[data-module-block="rove-example.chart"]')
    await chart().getByRole('button', { name: 'Edit chart', exact: true }).click()
    await chart().getByLabel('Chart title', { exact: true }).fill('Stale chart draft')
    await otherChart.getByRole('button', { name: 'Edit chart', exact: true }).click()
    await otherChart.getByLabel('Chart title', { exact: true }).fill('Newer chart title')
    await otherChart.getByRole('button', { name: 'Apply chart', exact: true }).click()
    await chart().getByRole('button', { name: 'Apply chart', exact: true }).click()
    await expect(chart().getByRole('alert')).toContainText('chart changed')
    await chart().getByRole('button', { name: 'Cancel', exact: true }).click()
    await otherChart.getByRole('button', { name: 'Edit chart', exact: true }).click()
    await otherChart.getByLabel('Chart title', { exact: true }).fill('Local latency')
    await otherChart.getByRole('button', { name: 'Apply chart', exact: true }).click()
    await counter(0).getByRole('button', { name: 'Increment', exact: true }).click(); await expect(counter(1)).toContainText('Count: 6')
    await counter(1).getByRole('button', { name: 'Increment', exact: true }).click(); await expect(counter(0)).toContainText('Count: 7')
    await pane(0).locator('[data-id="paragraph"] .bn-inline-content').click(); await page.keyboard.press('Control+z')
    // The second pane's newer update owns the same atomic block payload.
    await expect(counter(1)).toContainText('Count: 7')
    await pane(1).locator('[data-id="paragraph"] .bn-inline-content').click(); await page.keyboard.press('Control+z')
    await expect(counter(0)).toContainText('Count: 6')
    await page.keyboard.press('Control+Shift+z'); await expect(counter(0)).toContainText('Count: 7')
    await actions('Reading mode'); await expect(counter(1).getByRole('button', { name: 'Increment', exact: true })).toBeDisabled()
    expect(await page.evaluate(() => window.documentBlockProbe!.latest.read!.update({ props: { value: 999 }, text: 'Read-only mutation' }))).toBe(false)
    await actions('Edit document')
    await page.evaluate(() => window.documentBlockProbe!.propose())
    await editor().getByRole('button', { name: 'Review changes (1)', exact: true }).click()
    const review = page.getByRole('dialog', { name: 'Review proposed changes', exact: true })
    await expect(review.locator('[data-module-block="test.counter"]')).toHaveCount(2)
    expect(await page.evaluate(() => window.documentBlockProbe!.latest.review!.update({ props: { value: 999 }, text: 'Review mutation' }))).toBe(false)
    await review.getByRole('button', { name: 'Reject proposal', exact: true }).click()
    const secondCounter = await counter(1).locator('[data-probe-id]').getAttribute('data-probe-id')
    await page.evaluate(identity => { const { update } = window.documentBlockProbe!.mounted[identity!]!; window.staleBlockUpdate = () => update({ props: { value: 999 }, text: 'Stopped renderer' }) }, secondCounter)
    await counter(1).getByRole('button', { name: 'Throw renderer', exact: true }).click()
    await expect(pane(1).locator('[data-id="counter"] [data-preserved-block]')).toContainText('Count: 7')
    expect(await page.evaluate(() => window.staleBlockUpdate!())).toBe(false)
    await pane(1).getByRole('button', { name: 'Retry module content', exact: true }).click(); await expect(counter(1)).toContainText('Count: 7')
    await page.screenshot({ path: join(artifacts, '01-charts-dark.png') })
    await expect.poll(async () => (await disk()).blocks[0]!.props!.value).toBe(7)
    const beforeDisable = await readFile(path, 'utf8')
    await page.evaluate(() => { const { update } = window.documentBlockProbe!.latest.edit!; window.staleBlockUpdate = () => update({ props: { value: 999 }, text: 'Disabled provider' }) })
    await disable('block-probe'); await disable('document-chart'); await openEditor()
    expect(await page.evaluate(() => window.staleBlockUpdate!())).toBe(false)
    await expect(editor().locator('[data-module-block]')).toHaveCount(0)
    await expect(pane(0).locator('[data-id="counter"] [data-preserved-block]')).toContainText('Count: 7')
    await expect(pane(0).locator('[data-preserved-block]').filter({ hasText: 'Local latency' }).locator('p')).toHaveText('Local latency Parse: 8 Render: 12 Save: 4')
    expect(await readFile(path, 'utf8')).toBe(beforeDisable)
    await page.screenshot({ path: join(artifacts, '03-disabled-dark.png') })
    await enable('block-probe'); await enable('document-chart'); await openEditor()
    await expect(counter()).toContainText('Count: 7'); await expect(chart().getByRole('img')).toBeVisible()
    expect(await page.evaluate(() => window.staleBlockUpdate!())).toBe(false)
    expect(await readFile(path, 'utf8')).toBe(beforeDisable)
    await actions('Export document'); const transfer = page.getByRole('dialog', { name: 'Export document', exact: true })
    await transfer.getByLabel('Export format', { exact: true }).selectOption('html')
    const exported = join(artifacts, 'module-blocks.zip'), native = await app!.browserWindow(page)
    await rm(exported, { force: true })
    await native.evaluate((window, path) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, exported)
    await transfer.getByRole('button', { name: 'Download package', exact: true }).click()
    await expect(transfer.getByRole('status')).toContainText('package is ready')
    await expect.poll(async () => { try { return !!readDocumentArchive(new Uint8Array(await readFile(exported)))['document.rove.json'] } catch { return false } }).toBe(true)
    const archive = readDocumentArchive(new Uint8Array(await readFile(exported))), html = Object.entries(archive).find(([name]) => name.endsWith('.html'))![1]
    expect(new TextDecoder().decode(html)).toContain('Local latency'); expect(new TextDecoder().decode(html)).toContain('Count: 7')
    expect(new TextDecoder().decode(html).match(/Local latency/g)).toHaveLength(1)
    expect(JSON.parse(new TextDecoder().decode(archive['document.rove.json']!)).blocks).toEqual((await disk()).blocks)
    await transfer.getByRole('button', { name: 'Close document panel', exact: true }).click()
    await app!.close(); app = undefined; await launch(); await enable('block-probe'); await enable('document-chart'); await openEditor()
    await expect(counter()).toContainText('Count: 7'); await expect(chart().getByRole('img')).toBeVisible()
    expect((await disk()).properties).toEqual(original.properties)
    await page.evaluate(() => { const { update } = window.documentBlockProbe!.latest.edit!; window.staleBlockUpdate = () => update({ props: { value: 999 }, text: 'Stopped editor' }) })
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await expect(page.getByRole('button', { name: 'Enable', exact: true })).toBeVisible()
    expect(await page.evaluate(() => window.staleBlockUpdate!())).toBe(false)
    await enable('Text editor'); await openEditor(); await expect(counter()).toContainText('Count: 7'); await expect(chart().getByRole('img')).toBeVisible()
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const nativeWindow = await app!.browserWindow(page); await nativeWindow.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) })
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
    const chineseEditor = page.getByRole('region', { name: zh['Document editor'], exact: true })
    await expect(chineseEditor).toBeVisible(); await expect(chineseEditor.getByRole('button', { name: '编辑图表', exact: true })).toHaveCount(2)
    expect(await chineseEditor.getByRole('button', { name: '编辑图表', exact: true }).first().evaluate(button => { const text = document.createRange(); text.selectNodeContents(button); return text.getClientRects().length })).toBe(1)
    await chineseEditor.getByRole('button', { name: '编辑图表', exact: true }).first().click()
    await expect(chineseEditor.getByLabel('图表标题', { exact: true })).toHaveValue('Local latency')
    expect(await chineseEditor.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '02-charts-chinese-light.png') })
    expect(errors.filter(error => !error.includes('Expected document block renderer failure'))).toEqual([])
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.txt'), (await page.locator('body').innerText().catch(() => '')) + '\n' + stderr) }
    throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
