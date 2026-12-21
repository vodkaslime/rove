import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { EditorSnapshot } from '../packages/editor/src/client/controller.js'
import type { SavedDocument } from '../packages/editor/src/shared/document-discovery.js'
import type { LibraryResult } from '../packages/editor/src/shared/library.js'

interface LibraryFixture {
  search(): Promise<LibraryResult>
  read(path: string): Promise<SavedDocument>
  open(path: string): Promise<unknown>
  current(): { source: EditorSnapshot; native?: { documentId: string; title: string }; surface?: string }
  automatic(value: boolean): Promise<void>
}
declare global { interface Window { libraryAccessFixture?: LibraryFixture } }
const client = `return { inject: ['roveEditor', 'slots'], apply(ctx) {
  const service = ctx.roveEditor;
  let workspaceId;
  const selected = () => { workspaceId ??= service.getSnapshot()[0]?.workspaceId; return workspaceId && service.listEditors(workspaceId)[0]?.editorId; };
  const fixture = {
    search: () => service.searchDocuments(selected(), { text: 'Library sample', match: 'title' }),
    read: path => service.readSavedDocument(selected(), path),
    open: path => service.openDocument(selected(), path),
    current() { const editor = service.get(selected()), state = editor.documents.getSnapshot();
      return { source: editor.getSnapshot(), native: state.current && {documentId:state.current.document.id,title:state.current.document.title}, surface:state.navigation.surface }; },
    async automatic(value) { const editor = service.get(selected()), settings = await editor.reloadSettings(); await editor.configure({...settings.value,autoSave:value},settings.revision); },
  };
  window.libraryAccessFixture = fixture;
  ctx.effect(() => () => { if (window.libraryAccessFixture === fixture) delete window.libraryAccessFixture; });
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name:'rove.workspace', id:'library-access-fixture', label:'Library companion' }, function Companion() {
    const [rows,setRows] = React.useState([]), [status,setStatus] = React.useState('Ready');
    const run = async action => { try { await action(); } catch(error) { setStatus(error.message); } };
    return React.createElement('section', {'aria-label':'Library companion'},
      React.createElement('button', {onClick:() => run(async () => { const found=await fixture.search(); setRows(found.notes); setStatus(found.total+' saved notes'); })}, 'Find notes'),
      rows.map(row => React.createElement('button',{key:row.id,onClick:() => run(async () => {await fixture.open(row.path);setStatus('Opened '+row.path);})},'Open '+row.path)),
      React.createElement('output',null,status));
  }));
} }`
const require = createRequire(resolve('apps/desktop/package.json'))

test('an independent library module reads unopened notes and opens both surfaces while preserving editing and restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-library-access-')), profile = join(root, 'profile'), settings = join(profile, 'settings.json')
  const artifacts = await mkdtemp(resolve('.artifacts/document-library-access-desktop-'))
  console.log('Document library access evidence: ' + artifacts)
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(join(root, 'docs'))
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Write here', createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: [], properties: {},
    blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Keep my current writing.', styles: {} }] }] }
  const nativePath = 'Notes/sample.rove.json', markdownPath = 'docs/sample.md'
  const native = { ...note, id: crypto.randomUUID(), title: 'Library sample native', updatedAt: '2026-12-01T00:00:00Z' }
  const markdown = '\uFEFF# Library sample Markdown\r\n\r\nKeep exact source.\n'
  await writeFile(join(root, 'Notes/writing.rove.json'), JSON.stringify(note)); await writeFile(join(root, nativePath), JSON.stringify(native)); await writeFile(join(root, markdownPath), markdown)
  const module = join(root, '.rove/modules/library-companion'); await mkdir(module, { recursive: true })
  await writeFile(join(module, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'library-companion', version: '1.0.0', description: 'Independent saved-document library fixture', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(module, 'client.js'), client)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const showEditor = async () => { await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(shell()).toBeVisible() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) {
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click()
      await showEditor(); await expect(shell().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Write here')
      await selectModule(page, 'library-companion'); await moduleAction(page, page.getByRole('article', { name: 'Saved module library-companion', exact: true }), 'Review source')
      const review = page.getByRole('dialog', { name: 'Review module', exact: true })
      await review.getByRole('button', { name: 'Run and start with workspace', exact: true }).click(); await expect(review).toHaveCount(0)
      await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    } else await showEditor()
    await expect.poll(() => page.evaluate(() => !!window.libraryAccessFixture)).toBe(true)
  }
  try {
    await launch()
    const before = await page.evaluate(() => window.libraryAccessFixture!.current())
    const companion = page.getByRole('region', { name: 'Library companion', exact: true })
    await companion.getByRole('button', { name: 'Find notes', exact: true }).click(); await expect(companion).toContainText('2 saved notes')
    const savedNative = await page.evaluate(path => window.libraryAccessFixture!.read(path), nativePath)
    expect(savedNative.kind === 'document' && savedNative.document).toEqual(native)
    const savedSource = await page.evaluate(path => window.libraryAccessFixture!.read(path), markdownPath)
    expect(savedSource.kind === 'markdown' && savedSource.source).toBe(markdown)
    expect(await page.evaluate(() => window.libraryAccessFixture!.current())).toEqual(before)
    await companion.getByRole('button', { name: 'Open ' + markdownPath, exact: true }).click()
    await expect(companion).toContainText('Opened ' + markdownPath); await showEditor()
    await expect(shell().getByRole('textbox', { name: 'Editor text', exact: true })).toBeVisible()
    await page.evaluate(() => window.libraryAccessFixture!.automatic(false))
    const sourceBefore = (await page.evaluate(() => window.libraryAccessFixture!.current())).source
    const text = shell().getByRole('textbox', { name: 'Editor text', exact: true })
    await text.click(); await text.press('Control+End'); await text.pressSequentially('Retained manual draft')
    const dirty = (await page.evaluate(() => window.libraryAccessFixture!.current())).source
    expect(dirty.dirty).toBe(true); expect(dirty.canUndo).toBe(true)
    expect(await readFile(join(root, markdownPath), 'utf8')).toBe(markdown)
    await page.evaluate(path => window.libraryAccessFixture!.open(path), nativePath)
    await expect(shell().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(native.title)
    await shell().getByRole('textbox', { name: 'Document title', exact: true }).fill('Library sample native edited')
    await expect.poll(async () => JSON.parse(await readFile(join(root, nativePath), 'utf8')).title).toBe('Library sample native edited')
    await page.evaluate(path => window.libraryAccessFixture!.open(path), markdownPath)
    await expect(shell().getByRole('textbox', { name: 'Editor text', exact: true })).toContainText('Retained manual draft')
    expect((await page.evaluate(() => window.libraryAccessFixture!.current())).source.documentId).toBe(dirty.documentId)
    await shell().getByRole('textbox', { name: 'Editor text', exact: true }).press('Control+z')
    await expect.poll(async () => (await page.evaluate(() => window.libraryAccessFixture!.current())).source.text).toBe(sourceBefore.text)
    await shell().getByRole('textbox', { name: 'Editor text', exact: true }).press('Control+End')
    await shell().getByRole('textbox', { name: 'Editor text', exact: true }).pressSequentially('Retained manual draft')
    await page.screenshot({ path: join(artifacts, '01-opened-markdown-dark.png') })
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await expect.poll(() => page.evaluate(async path => { try { await window.libraryAccessFixture!.read(path); return '' } catch (error) { return String(error) } }, markdownPath)).toContain('unavailable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await showEditor()
    await page.evaluate(path => window.libraryAccessFixture!.open(path), markdownPath)
    await expect(shell().getByRole('textbox', { name: 'Editor text', exact: true })).toContainText('Retained manual draft')
    expect(await readFile(join(root, markdownPath), 'utf8')).toBe(markdown)
    await app!.close(); app = undefined; await launch()
    await page.evaluate(path => window.libraryAccessFixture!.open(path), markdownPath)
    await expect(shell().getByRole('textbox', { name: 'Editor text', exact: true })).toContainText('Retained manual draft')
    const savedAgain = await page.evaluate(path => window.libraryAccessFixture!.read(path), markdownPath)
    expect(savedAgain.kind === 'markdown' && savedAgain.source).toBe(markdown)
    await page.evaluate(() => window.libraryAccessFixture!.automatic(true))
    await expect.poll(() => readFile(join(root, markdownPath), 'utf8')).toContain('Retained manual draft')
    const finalSource = await readFile(join(root, markdownPath), 'utf8')
    expect(finalSource.startsWith('\uFEFF# Library sample Markdown\r\n')).toBe(true)
    await page.evaluate(path => window.libraryAccessFixture!.open(path), nativePath)
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 780) }))
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.getByRole('textbox', { name: zh['Document title'], exact: true })).toHaveValue('Library sample native edited')
    await page.screenshot({ path: join(artifacts, '02-opened-native-chinese-narrow.png') })
    await page.evaluate(path => window.libraryAccessFixture!.open(path), markdownPath)
    await expect(page.getByRole('textbox', { name: zh['Editor text'], exact: true })).toContainText('Retained manual draft')
    await page.screenshot({ path: join(artifacts, '03-opened-markdown-chinese-narrow.png') })
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ errors, originalSavedSource: markdown, finalSource, native: JSON.parse(await readFile(join(root, nativePath), 'utf8')),
      independentModule: true, undoRetained: true, moduleRestart: true, appRestart: true }, null, 2))
  } catch (error) { await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); throw error }
  finally { await app?.close().catch(() => {}); await rm(root, { recursive: true, force: true }) }
})
