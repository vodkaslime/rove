import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { respondCompletion } from './model-fixture.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import type { DocumentRead, DocumentProposal, DocumentEditReceipt, DocumentEditRequest } from '../packages/editor/src/shared/document-edits.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

interface Fixture {
  read(): DocumentRead
  propose(title: string): DocumentProposal
  list(): DocumentProposal[]
  accept(id: string): Promise<DocumentEditReceipt>
  undo(receipt: DocumentEditReceipt): Promise<void>
  invalid(): string
  request(request: DocumentEditRequest): DocumentProposal
}
declare global { interface Window { documentProposalFixture?: Fixture } }
const require = createRequire(resolve('apps/desktop/package.json'))
const client = `return { inject: ['roveEditor', 'slots'], apply(ctx) {
  const service = ctx.roveEditor;
  ctx.effect(() => service.registerDocumentBlock({ workspaceId: service.getSnapshot()[0].workspaceId, type: 'fixture.inspected', label: 'Inspected block',
    create() { throw new Error('Read-only Inspect must not invoke factories'); }, render() { throw new Error('Read-only Inspect must not render providers'); } }));
  ctx.effect(() => service.registerEditorExtension({ workspaceId: service.getSnapshot()[0].workspaceId, id: 'fixture.inspected-action', kind: 'action', label: 'Inspected action', surfaces: ['document', 'markdown'],
    run() { throw new Error('Read-only Inspect must not invoke editor extensions'); } }));
  const selected = () => { const found = service.getSnapshot()[0]; if (!found) throw new Error('No live editor'); return found.id; };
  const fixture = {
    read: () => service.readDocument(selected()),
    list: () => service.listDocumentProposals(selected()),
    propose(title) {
      const read = fixture.read();
      return service.proposeDocumentEdit(selected(), { instanceId: read.instanceId, documentId: read.documentId, epoch: read.epoch, revision: read.revision,
        summary: 'Improve the introduction and label this note', operations: [
          { kind: 'title', title }, { kind: 'tags', tags: ['reviewed'] }, { kind: 'properties', values: { audience: 'Developers' } },
          { kind: 'update', id: 'intro', content: [{ type: 'text', text: 'Reviewed introduction with preserved formatting.', styles: { bold: true, italic: true } }] },
          { kind: 'insert', blocks: [{ id: 'inserted', type: 'callout', props: { tone: 'tip' }, content: [{ type: 'text', text: 'A module suggested this passage.', styles: {} }] }], after: 'intro' },
        ] });
    },
    request: request => service.proposeDocumentEdit(selected(), request),
    accept: id => service.acceptDocumentEdit(selected(), id),
    undo: receipt => service.undoDocumentEdit(selected(), receipt),
    invalid() {
      const read = fixture.read();
      try { service.proposeDocumentEdit(selected(), { ...read, summary: 'Invalid table', operations: [{ kind: 'update', id: 'table', content: { type: 'tableContent', rows: [{ cells: null }] } }] }); return 'invalid proposal accepted'; }
      catch (error) { return error.message; }
    },
  };
  window.documentProposalFixture = fixture;
  ctx.effect(() => () => { if (window.documentProposalFixture === fixture) delete window.documentProposalFixture; });
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'document-review-fixture', label: 'Document companion' }, function Companion() {
    const [status, setStatus] = React.useState('Ready');
    return React.createElement('section', { 'aria-label': 'Document companion' },
      React.createElement('button', { onClick: () => { try { fixture.propose('Reviewed document'); setStatus('Proposal ready'); } catch (error) { setStatus(error.message); } } }, 'Suggest document changes'),
      React.createElement('output', null, status));
  }));
} }`

test('independent modules propose structured edits with native review, stale refusal, complete undo, Inspect and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-proposals-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-proposals-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/review.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="140" height="50"><rect width="140" height="50" fill="#3691b0"/></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/review.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), bytes)
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Original document', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: ['original'], properties: { preserved: { exact: [1, true, null] } }, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'Original introduction.', styles: { bold: true } }] },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'Original cell', styles: {} }]] }] } },
    { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'review.svg', alt: 'Review image', previewWidth: 140 } },
    { id: 'opaque', type: 'future-chart', props: { values: [1, 2, 3] }, content: [{ type: 'text', text: 'Preserved future content', styles: {} }] },
  ] }
  await writeFile(path, JSON.stringify(original))
  const unopenedPath = 'Notes/unopened.rove.json', unopened = { ...original, id: crypto.randomUUID(), title: 'Discovery-only native', updatedAt: '2026-12-01T00:00:00Z' }
  const unopenedMarkdown = '\uFEFF# Discovery-only Markdown\r\nExact saved source\n'
  await writeFile(join(root, unopenedPath), JSON.stringify(unopened)); await mkdir(join(root, 'docs'))
  await writeFile(join(root, 'docs/discovery.md'), unopenedMarkdown)
  const moduleDir = join(root, '.rove/modules/document-companion'); await mkdir(moduleDir, { recursive: true })
  await writeFile(join(moduleDir, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'document-companion', version: '1.0.0', description: 'Independent document API acceptance fixture', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(moduleDir, 'client.js'), client)
  let inspectTarget: DocumentRead | undefined, inspectStep = 0
  const replies: string[] = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body), last = payload.messages.findLast((message: { role: string }) => message.role === 'tool')?.content
    if (typeof last === 'string') replies.push(last)
    const methods = ['contract', 'listDocuments', 'readDocument', 'listDocumentBlocks', 'listEditorExtensions', 'searchDocuments', 'readSavedDocument', 'readSavedDocument', 'listEditors'], index = inspectStep++, method = methods[index]
    const input = method === 'listDocuments' || method === 'listDocumentBlocks' || method === 'listEditorExtensions' || method === 'listEditors' ? { workspaceId: inspectTarget!.workspaceId }
      : method === 'readDocument' ? { editorId: inspectTarget!.editorId, documentId: inspectTarget!.documentId }
      : method === 'searchDocuments' ? { editorId: inspectTarget!.editorId, query: { text: 'Discovery-only', match: 'title', limit: 10 } }
      : method === 'readSavedDocument' ? { editorId: inspectTarget!.editorId, path: index === 6 ? unopenedPath : 'docs/discovery.md' } : {}
    respondCompletion(response, { choices: [{ message: method ? { tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name: 'cordis_inspect_query', arguments: JSON.stringify({ platform: 'client', provider: 'RoveEditor', method, input }) } }] } : { content: 'Read-only document discovery complete.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); const address = server.address() as { port: number }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: 'document-contract-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}` }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, first = true, stderr = ''
  let page!: Page
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const dialog = () => page.getByRole('dialog', { name: 'Review proposed changes', exact: true })
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const actions = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name, exact: true }).click() }
  const openEditor = async () => { await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(editor()).toBeVisible() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-18000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) { await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click() }
    await openEditor(); first = false
  }
  try {
    await launch()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(original.title)
    await actions('Open in other pane')
    await selectModule(page, 'document-companion'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await page.getByRole('region', { name: 'Document companion', exact: true }).getByRole('button', { name: 'Suggest document changes', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Document companion', exact: true })).toContainText('Proposal ready')
    expect(await disk()).toEqual(original)
    expect(await page.evaluate(() => window.documentProposalFixture!.invalid())).toContain('invalid block data')
    await openEditor(); await editor().getByRole('button', { name: 'Review changes (1)', exact: true }).click()
    await expect(dialog().getByRole('region', { name: 'Before proposed changes' })).toContainText('Original introduction.')
    await expect(dialog().getByRole('region', { name: 'After proposed changes' })).toContainText('Reviewed introduction')
    await expect(dialog().locator('img[alt="Review image"]')).toHaveCount(2)
    await expect.poll(() => dialog().locator('img').evaluateAll(images => images.every(image => (image as HTMLImageElement).naturalWidth > 0))).toBe(true)
    expect(await disk()).toEqual(original)
    await page.screenshot({ path: join(artifacts, '01-review-dark.png') })
    await dialog().getByRole('button', { name: 'Accept changes', exact: true }).click()
    await expect(dialog()).toHaveCount(0)
    await expect(editor().locator('[data-id="inserted"] .rove-callout')).toHaveCount(2)
    await expect(editor().locator('[data-id="intro"] em')).toHaveCount(2)
    await expect.poll(async () => (await disk()).title).toBe('Reviewed document')
    const accepted = await disk(); expect(accepted.blocks.at(-1)).toEqual(original.blocks.at(-1)); expect(accepted.properties.preserved).toEqual(original.properties.preserved)
    await editor().getByRole('button', { name: 'Undo accepted changes', exact: true }).click()
    await expect.poll(async () => (await disk()).blocks).toEqual(original.blocks)
    expect((await disk()).tags).toEqual(original.tags); expect((await disk()).properties).toEqual(original.properties)
    await page.evaluate(() => window.documentProposalFixture!.propose('Rejected'))
    await editor().getByRole('button', { name: 'Review changes (1)', exact: true }).click(); await dialog().getByRole('button', { name: 'Reject proposal', exact: true }).click()
    expect((await disk()).title).toBe(original.title)
    await page.evaluate(() => window.documentProposalFixture!.propose('Stale suggestion'))
    await editor().getByRole('textbox', { name: 'Document title', exact: true }).first().fill('Newer local title')
    await expect.poll(async () => (await disk()).title).toBe('Newer local title')
    await editor().getByRole('button', { name: 'Review changes (1)', exact: true }).click()
    await expect(dialog().getByRole('button', { name: 'Accept changes', exact: true })).toBeDisabled()
    await expect(dialog()).toContainText('The document changed. Request a new proposal')
    await dialog().getByRole('button', { name: 'Reject proposal', exact: true }).click()
    const target = await page.evaluate(() => window.documentProposalFixture!.read())
    const proposal = await page.evaluate(() => window.documentProposalFixture!.propose('Final accepted document'))
    const receipt = await page.evaluate(id => window.documentProposalFixture!.accept(id), proposal.id)
    await expect.poll(async () => (await disk()).title).toBe('Final accepted document')
    expect(receipt.documentId).toBe(target.documentId)
    inspectTarget = await page.evaluate(() => window.documentProposalFixture!.read())
    await page.getByRole('button', { name: 'Show Agent sidebar', exact: true }).click()
    await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Inspect the document contract and read this note. Do not edit it.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => inspectStep).toBe(10)
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
    await writeFile(join(artifacts, 'inspect.json'), JSON.stringify(replies, null, 2))
    expect(replies).toHaveLength(9)
    const inspected = replies.map(reply => JSON.parse(reply))
    expect(inspected[0].data.apiVersion).toBe(8); expect(inspected[0].data.structured.methods.join(' ')).toContain('proposeDocumentEdit')
    expect(inspected[0].data.structured.blocks.methods.join(' ')).toContain('registerDocumentBlock')
    expect(inspected[0].data.extensions.methods.join(' ')).toContain('registerEditorExtension')
    expect(inspected[3].data).toEqual([{ workspaceId: target.workspaceId, type: 'fixture.inspected', label: 'Inspected block', description: '' }])
    expect(inspected[4].data).toEqual([{ workspaceId: target.workspaceId, id: 'fixture.inspected-action', kind: 'action', label: 'Inspected action', surfaces: ['document', 'markdown'] }])
    expect(inspected[1].data[0].documentId).toBe(target.documentId); expect(inspected[2].data.document.title).toBe('Final accepted document')
    expect(inspected[0].data.library.methods.join(' ')).toContain('readSavedDocument')
    expect(inspected[5].data.total).toBe(2)
    expect(inspected[5].data.notes.map((note: { path: string }) => note.path).sort()).toEqual([unopenedPath, 'docs/discovery.md'].sort())
    expect(inspected[6].data.origin).toBe('saved'); expect(inspected[6].data.document).toEqual(unopened)
    expect(inspected[7].data.origin).toBe('saved'); expect(inspected[7].data.source).toBe(unopenedMarkdown)
    expect(inspected[6].data.instanceId).toBeUndefined(); expect(inspected[7].data.revision).toBeUndefined()
    expect(inspected[8].data).toHaveLength(1); expect(inspected[8].data[0].editorId).toBe(target.editorId)
    expect(inspected[8].data[0].libraryFolders).toEqual(['Notes']); expect(inspected[8].data[0].text).toBeUndefined()
    expect(await page.evaluate(() => window.documentProposalFixture!.read().documentId)).toBe(target.documentId)
    expect(JSON.parse(await readFile(join(root, unopenedPath), 'utf8'))).toEqual(unopened)
    expect(await readFile(join(root, 'docs/discovery.md'), 'utf8')).toBe(unopenedMarkdown)
    expect((await disk()).title).toBe('Final accepted document')
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    // Ordinary typing invalidates complete proposal undo without overwriting the new text.
    await editor().getByRole('textbox', { name: 'Document title', exact: true }).first().fill('Kept through restart')
    await expect.poll(async () => (await disk()).title).toBe('Kept through restart')
    expect(await page.evaluate(async receipt => { try { await window.documentProposalFixture!.undo(receipt); return 'unexpected undo' } catch (error) { return String(error) } }, receipt)).toContain('document changed')
    const nextRead = await page.evaluate(() => window.documentProposalFixture!.read())
    // A fresh proposal changes existing blocks only, because the insertion ID is already present.
    const request: DocumentEditRequest = { ...nextRead, summary: 'Review a title change', operations: [{ kind: 'title', title: 'Reviewed after restart' }] }
    await page.evaluate(value => window.documentProposalFixture!.request(JSON.parse(value)).id, JSON.stringify(request))
    await app!.close(); app = undefined; await launch()
    await selectModule(page, 'document-companion')
    const enableCompanion = page.getByRole('button', { name: 'Enable', exact: true })
    if (await enableCompanion.count()) await enableCompanion.click()
    await openEditor()
    await expect.poll(() => page.evaluate(() => !!window.documentProposalFixture)).toBe(true)
    expect(await page.evaluate(() => window.documentProposalFixture!.list())).toEqual([])
    expect(await page.evaluate(value => { try { window.documentProposalFixture!.request(JSON.parse(value)); return 'unexpected acceptance' } catch (error) { return String(error) } }, JSON.stringify(request))).toContain('document changed')
    expect((await disk()).title).toBe('Kept through restart')
    await expect(editor().locator('[data-id="inserted"] .rove-callout')).toHaveCount(2)
    const fresh = await page.evaluate(() => window.documentProposalFixture!.read())
    await page.evaluate(value => window.documentProposalFixture!.request(JSON.parse(value)).id, JSON.stringify({ ...request, ...fresh, summary: 'Review a title change', operations: request.operations }))
    await editor().getByRole('button', { name: 'Review changes (1)', exact: true }).click()
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const native = await app!.browserWindow(page); await native.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) })
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(520)
    const chinese = page.getByRole('dialog', { name: zh['Review proposed changes'], exact: true })
    await expect(chinese).toBeVisible(); await expect(chinese.getByRole('button', { name: zh['Accept changes'], exact: true })).toBeVisible()
    expect(await chinese.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '02-review-chinese-light.png') })
    await chinese.getByRole('button', { name: zh['Reject proposal'], exact: true }).click()
    await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
    await native.evaluate(win => win.setSize(1200, 900))
    await expect(editor()).toBeVisible()
    const pending = await page.evaluate(() => window.documentProposalFixture!.read())
    await page.evaluate(value => window.documentProposalFixture!.request(JSON.parse(value)).id, JSON.stringify({ ...pending, summary: 'Stop removes pending suggestions', operations: [{ kind: 'title', title: 'Must not apply' }] }))
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await openEditor()
    expect(await page.evaluate(() => window.documentProposalFixture!.list())).toEqual([])
    expect((await disk()).title).toBe('Kept through restart'); expect(await readFile(join(root, asset))).toEqual(bytes)
    expect(errors).toEqual([])
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.txt'), (await page.locator('body').innerText().catch(() => '')) + '\n' + stderr) }
    throw error
  } finally { await app?.close(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(root, { recursive: true, force: true }) }
})
