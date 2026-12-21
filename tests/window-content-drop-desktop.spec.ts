import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { documentLibrary } from './editor-actions.js'
import { moduleAction, openWorkspacePicker } from './workbench-actions.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryReference, markdownAnchors, markdownReferences } from '../packages/editor/src/shared/markdown-links.js'
import { markdownSummary } from '../packages/editor/src/shared/markdown-library.js'
import { markdownResources } from '../packages/editor/src/shared/markdown-resources.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const blockZh = createRequire(resolve('packages/editor/package.json'))('@blocknote/core/locales').zh
const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
const note = (title: string, blocks: DocumentBlock[]): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
  createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z', tags: [], properties: {}, blocks })
type Window = { app: ElectronApplication; page: Page; index: number }

test('independent desktop windows transfer native and Markdown content through original guards and undo', async () => {
  test.setTimeout(360000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-window-drop-')), root = join(directory, 'workspace'), evidence = test.info().outputPath('evidence')
  await mkdir(join(root, 'Notes'), { recursive: true }); await mkdir(evidence, { recursive: true })
  const media = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#50cabb"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(media).digest('hex') + '/sample.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), media)
  const donor = note('Window donor', [paragraph('intro', 'Keep this opening.'), paragraph('selected', 'Move this across windows.'),
    { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'sample.svg', alt: 'Window media', previewWidth: 120 } },
    { ...paragraph('callout', 'Review this callout.'), type: 'callout', props: { tone: 'warning' } }, paragraph('tail', 'Keep this ending.')])
  const target = note('Window destination', [paragraph('pivot', 'Destination pivot.'), paragraph('last', 'Destination ending.')])
  const markdown = '\ufeff# Markdown donor\r\n\r\nMarkdown **selected** paragraph. ^selected\r\n\r\n![Window media](' + asset + ')\r\n\r\nRetained ending.\n'
  const mdTarget = '\ufeff# Markdown destination\r\n\r\nMarkdown pivot.\r\n\r\nDestination ending.\n'
  const originals = new Map([['Notes/donor.rove.json', JSON.stringify(donor)], ['Notes/target.rove.json', JSON.stringify(target)], ['source.md', markdown], ['destination.md', mdTarget]])
  const mixed = note('Mixed native', [paragraph('mixed-intro', 'Mixed beginning.'), paragraph('mixed-text', 'Mixed paragraph.'),
    { ...donor.blocks[2]!, id: 'mixed-image' },
    { ...paragraph('mixed-list', 'Parent choice'), type: 'checkListItem', props: { checked: true }, children: [
      { ...paragraph('mixed-child', 'Nested choice'), type: 'bulletListItem' }] },
    { ...paragraph('mixed-code', 'const exact = "retained"'), type: 'codeBlock', props: { language: 'javascript' } },
    paragraph('mixed-tail', 'Mixed ending.')])
  mixed.blocks[1]!.content = [{ type: 'text', text: 'Mixed paragraph. ', styles: { bold: true } },
    { type: 'link', href: documentLink({ documentId: mixed.id, blockId: 'mixed-child' }), content: [{ type: 'text', text: 'Nested link', styles: {} }] }]
  const mixedMarkdown = '\ufeff---\r\nretain: exact\r\n---\r\n\r\n# Mixed Markdown\r\n\r\nMixed beginning.\r\n\r\n'
    + 'Mixed **paragraph**. [Nested link](#^mixed-child) ^mixed-text\r\n\r\n![Mixed image](' + asset + ')\r\n\r\n^mixed-image\r\n\r\n'
    + '- [x] Parent choice ^mixed-list\r\n  - Nested choice ^mixed-child\r\n\r\n```js\r\nconst exact = "retained"\r\n```\r\n\r\n^mixed-code\r\n\r\nMixed ending.\n'
  originals.set('Notes/mixed.rove.json', JSON.stringify(mixed)); originals.set('mixed.md', mixedMarkdown)
  for (const [path, text] of originals) await writeFile(join(root, path), text)
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const readNative = async (path: string) => JSON.parse(await read(path)) as NoteDocument
  const apps: ElectronApplication[] = [], errors: string[] = [], pids: number[] = []
  let pointerProcess: ReturnType<typeof spawn> | undefined, sequence = 0, pointerReady: Promise<void> | undefined
  const pending = new Map<number, { done(value: unknown): void; fail(error: Error): void }>()
  const pointerEvidence: unknown[] = []
  const pointerInput = async (args: string[]) => {
    if (!pointerProcess) {
      pointerProcess = spawn('python3', [resolve('tests/fixtures/editor-pointer.py')], { stdio: ['pipe', 'pipe', 'pipe'] })
      pointerReady = new Promise<void>((resolve, reject) => {
        let output = '', diagnostics = ''
        pointerProcess!.stderr!.on('data', data => { diagnostics += data })
        pointerProcess!.stdout!.on('data', data => {
          output += data
          for (;;) {
            const newline = output.indexOf('\n'); if (newline < 0) break
            const frame = JSON.parse(output.slice(0, newline)); output = output.slice(newline + 1)
            if (frame.ready) { resolve(); continue }
            const request = pending.get(frame.id); pending.delete(frame.id)
            if (frame.error) request?.fail(new Error(frame.error)); else request?.done(frame)
          }
        })
        pointerProcess!.once('error', reject)
        pointerProcess!.once('exit', () => { const error = new Error('Native input stopped: ' + diagnostics); reject(error); for (const row of pending.values()) row.fail(error); pending.clear() })
      })
    }
    await pointerReady
    const id = ++sequence
    const result = await new Promise((done, fail) => { pending.set(id, { done, fail }); pointerProcess!.stdin!.write(JSON.stringify({ id, args }) + '\n') })
    pointerEvidence.push({ args, result }); return result
  }

  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined, chinese = false
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = (page: Page) => page.locator('[data-editor-toolbar]').locator('..')
  const pane = (page: Page) => editor(page).getByRole('group', { name: t('First editor pane'), exact: true })
  const notice = (page: Page) => editor(page).getByRole('region', { name: t('Block drop'), exact: true })
  const open = async (page: Page, title: string, markdown = false) => {
    await editor(page).getByRole('button', { name: t('Switch document'), exact: true }).first().click()
    const picker = page.getByRole('dialog', { name: t('Switch document'), exact: true })
    await picker.getByRole('combobox').fill(title); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
    if (markdown) {
      await expect(pane(page).locator('.cm-content')).toContainText(title)
      await pane(page).getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
    } else await expect(pane(page).getByRole('textbox', { name: t('Document title'), exact: true })).toHaveValue(title)
  }
  const position = async (window: Window, locator: Locator, bottom = false) => {
    await locator.scrollIntoViewIfNeeded()
    const box = (await locator.boundingBox())!, bounds = await (await window.app.browserWindow(window.page)).evaluate(win => win.getContentBounds())
    return { x: Math.round(bounds.x + box.x + Math.min(45, box.width / 2)), y: Math.round(bounds.y + box.y + (bottom ? box.height - 3 : box.height / 2)) }
  }
  const pointer = async (point: { x: number; y: number }, ...commands: string[]) => { await pointerInput(['mousemove', '--sync', String(point.x), String(point.y), ...commands]) }
  const drag = async (from: Window, to: Window, source: string, destination: Locator, options: { markdown?: boolean; copy?: boolean; partial?: boolean; library?: boolean; width?: number; until?: string; reverse?: boolean } = {}) => {
    for (const window of [from, to]) await (await window.app.browserWindow(window.page)).evaluate((win, bounds) => win.setBounds(bounds), { x: window.index * 720, y: 0, width: options.width ?? 710, height: 950 })
    await from.page.bringToFront()
    let start: { x: number; y: number }
    if (options.markdown) {
      await pane(from.page).locator('.cm-content').focus()
      await from.page.keyboard.press('Escape')
      const line = pane(from.page).locator('.cm-line').filter({ hasText: source }).first()
      await line.click({ position: { x: 42, y: 5 } })
      if (options.until) {
        await from.page.keyboard.press('Home')
        if (options.partial) await from.page.keyboard.press('ArrowRight')
        await pane(from.page).locator('.cm-line').filter({ hasText: options.until }).first().click({ position: { x: 0, y: 2 }, modifiers: ['Shift'] })
        const selected = await from.page.evaluate(() => getSelection()?.toString() ?? '')
        expect(selected).toContain('Nested choice'); expect(selected).toContain('const exact'); expect(selected).not.toContain(options.until)
      } else if (options.partial) await line.dblclick({ position: { x: 42, y: 5 } })
      else { await from.page.keyboard.press('Home'); await from.page.keyboard.press('Shift+End') }
      if (!options.until) await from.page.keyboard.press('Escape')
      start = await position(from, line)
    } else {
      if (options.until) {
        const first = options.reverse ? options.until : source, last = options.reverse ? source : options.until
        await pane(from.page).locator('[data-id="' + first + '"] .bn-inline-content').first().click({ position: { x: 2, y: 5 } })
        await from.page.keyboard.press('Home')
        await pane(from.page).locator('[data-id="' + last + '"] .bn-inline-content').first().click({ position: { x: 0, y: 5 }, modifiers: ['Shift'] })
        const selected = await from.page.evaluate(() => getSelection()?.toString() ?? '')
        expect(selected).toContain('Mixed paragraph'); expect(selected).toContain('Nested choice'); expect(selected).toContain('const exact'); expect(selected).not.toContain('Mixed ending.')
        await from.page.keyboard.press('Escape')
      }
      await pane(from.page).locator('[data-id="' + source + '"] .bn-block-content').first().hover()
      start = await position(from, from.page.getByRole('button', { name: chinese ? blockZh.side_menu.drag_handle_label : 'Open block menu', exact: true }))
    }
    let end = await position(to, options.library ? to.page.getByRole('button', { name: t('Toggle document library'), exact: true }) : destination, !options.library)
    const selectionEvidence = async (phase: string) => {
      if (!options.until) return
      const selection = await pane(from.page).evaluate(area => {
        // Passive diagnostics only; all selection and dragging use real input.
        const view = Reflect.get(area.querySelector('.cm-content') ?? {}, 'cmTile')?.view
        const range = view?.state.selection.main
        return { dom: getSelection()?.toString() ?? '', source: range && { from: range.from, to: range.to, text: view.state.doc.sliceString(range.from, range.to) } }
      })
      pointerEvidence.push({ phase, markdown: options.markdown, copy: options.copy, selection })
      if (options.markdown) {
        expect(selection.source?.text).toContain('Nested choice')
        expect(selection.source?.text).toContain('const exact')
        expect(selection.source?.text).not.toContain(options.until)
      }
    }
    if (options.copy) await pointerInput(['keydown', 'ctrl'])
    try {
      await selectionEvidence('before-pointer')
      await pointer(start, 'mousedown', '1')
      await selectionEvidence('pointer-down')
      // Cross Chromium's native drag threshold before making a large move.
      // A single coarse jump can instead extend CodeMirror's text selection.
      await pointer({ x: start.x + 5, y: start.y })
      await selectionEvidence('pointer-moved')
      await pointer({ x: Math.round((start.x + end.x) / 2), y: Math.round((start.y + end.y) / 2) })
      await pointer(end)
      if (options.library) {
        await expect(destination).toBeVisible()
        end = await position(to, destination)
        await pointer(end)
        await expect(destination).toHaveAttribute('data-document-drop', options.copy ? 'copy' : 'move')
      }
      await expect(to.page.getByRole('status').filter({ hasText: t(options.copy ? 'Copy blocks here' : 'Move blocks here') })).toBeVisible()
      await pointerInput(['mouseup', '1'])
    } finally { await pointerInput(['mouseup', '1', 'keyup', 'ctrl']) }
  }
  const launch = async (index: number): Promise<Window> => {
    const profile = join(directory, 'profile-' + index), workspace = join(profile, 'workspace'), settings = join(profile, 'settings.json')
    await mkdir(workspace, { recursive: true }); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
    const app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    apps.push(app); pids.push(app.process().pid!)
    const local = await app.firstWindow(); await waitForNativeStartup(local)
    await openWorkspacePicker(local)
    await local.getByRole('dialog', { name: en['Workspaces'], exact: true }).getByRole('button', { name: en['Connect to Host'], exact: true }).click()
    const dialog = local.getByRole('dialog', { name: en['Connect to Host'], exact: true })
    await dialog.getByLabel(en['Host sign-in URL'], { exact: true }).fill(host!.loginUrl)
    const opening = app.waitForEvent('window'); await dialog.getByRole('button', { name: en['Connect'], exact: true }).click()
    const page = await opening; page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.message))
    await expect(page.getByRole('button', { name: en['Modules'], exact: true })).toBeVisible({ timeout: 45000 })
    await (await app.browserWindow(local)).evaluate(win => win.hide())
    await (await app.browserWindow(page)).evaluate((win, index) => { win.setMinimumSize(480, 600); win.setBounds({ x: index * 720, y: 0, width: 710, height: 950 }) }, index)
    const hide = page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }); if (await hide.isVisible()) await hide.click()
    await selectModule(page, en['Text editor'])
    const enable = page.getByRole('button', { name: en['Enable'], exact: true }); if (await enable.isVisible()) await enable.click()
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: en['Pane actions for {value}'].replace('{value}', en['Text editor']), exact: true }) }).getByRole('button', { name: en['Maximize pane'], exact: true })
    if (await maximize.isVisible()) await maximize.click()
    const nav = await documentLibrary(page)
    await nav.getByRole('button').filter({ has: page.getByText(index ? 'Notes/target.rove.json' : 'Notes/donor.rove.json', { exact: true }) }).click()
    await expect(pane(page).locator('.bn-editor')).toBeVisible()
    await page.evaluate(() => { const events: unknown[] = []; (window as unknown as { pointerEvents: unknown[] }).pointerEvents = events; for (const type of ['dragstart', 'dragenter', 'drop', 'dragend']) document.addEventListener(type, event => { const e = event as DragEvent; if (events.length < 100) events.push({ type, x: e.clientX, y: e.clientY, trusted: e.isTrusted, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey, types: [...e.dataTransfer?.types ?? []] }) }, true) })
    return { app, page, index }
  }
  const finished = async (page: Page) => { await expect(notice(page)).toContainText(t('Transfer complete'), { timeout: 20000 }) }
  const savedState = async (path: string) => ({ text: await read(path), version: (await stat(join(root, path), { bigint: true })).mtimeNs.toString(),
    history: (await readdir(join(root, '.rove/documents/block-transfers'))).sort() })
  const unchanged = async (page: Page, path: string, before: Awaited<ReturnType<typeof savedState>>) => {
    await expect(notice(page)).toContainText(t('Content is already at this position.'))
    await expect(notice(page).getByRole('button', { name: t('Undo transfer'), exact: true })).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: t('Move blocks to document'), exact: true })).toHaveCount(0)
    expect(await savedState(path)).toEqual(before)
  }
  const undo = async (window: Window, path: string, original: string) => {
    await window.page.bringToFront()
    await pane(window.page).locator('.bn-editor, .cm-content').first().focus()
    await window.page.keyboard.press('Control+z')
    await expect.poll(() => read(path), { timeout: 15000 }).toBe(original)
    await expect(notice(window.page)).toContainText(t('Transfer undone'))
  }
  const autosave = async (page: Page, enabled: boolean) => {
    await pane(page).locator('.cm-content').focus()
    const direct = editor(page).getByRole('button', { name: t('Editor settings'), exact: true }).first()
    if (!await direct.isVisible()) await editor(page).getByLabel(t('Editor actions'), { exact: true }).click()
    await direct.click()
    const preferences = editor(page).getByRole('complementary', { name: t('Editor settings'), exact: true })
    await preferences.getByLabel(t('Automatically save workspace files'), { exact: true }).setChecked(enabled)
    await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
  }
  try {
    host = await remoteWorkspaceHost(root)
    const a = await launch(0), b = await launch(1)
    expect(a.app.process().pid).not.toBe(b.app.process().pid)
    await drag(a, b, 'selected', pane(b.page).locator('[data-id="pivot"] .bn-block-content'))
    await finished(b.page)
    await expect.poll(async () => (await readNative('Notes/donor.rove.json')).blocks.some(block => block.id === 'selected')).toBe(false)
    await expect(pane(a.page).locator('[data-id="selected"]')).toHaveCount(0)
    await expect(pane(b.page).locator('[data-id="selected"]').first()).toContainText('Move this across windows.')
    await a.page.screenshot({ path: join(evidence, 'native-source-after-move.png') }); await b.page.screenshot({ path: join(evidence, 'native-destination-after-move.png') })
    await undo(a, 'Notes/donor.rove.json', originals.get('Notes/donor.rove.json')!)
    await expect.poll(() => read('Notes/target.rove.json')).toBe(originals.get('Notes/target.rove.json'))
    await a.page.keyboard.press('Control+Shift+z'); await finished(a.page)
    await undo(b, 'Notes/target.rove.json', originals.get('Notes/target.rove.json')!)

    await drag(a, b, 'picture', pane(b.page).locator('[data-id="pivot"] .bn-block-content'), { copy: true })
    await finished(b.page)
    expect(await read('Notes/donor.rove.json')).toBe(originals.get('Notes/donor.rove.json'))
    await expect.poll(async () => (await readNative('Notes/target.rove.json')).blocks.some(block => block.type === 'image')).toBe(true)
    const picture = pane(b.page).locator('.bn-editor img')
    await expect.poll(() => picture.evaluateAll(images => images.some(image => (image as HTMLImageElement).naturalWidth === 120))).toBe(true)
    expect(await read(asset)).toBe(media)
    await undo(b, 'Notes/target.rove.json', originals.get('Notes/target.rove.json')!)

    await open(a.page, 'Markdown donor', true); await open(b.page, 'Markdown destination', true)
    await drag(a, b, 'Markdown **selected** paragraph.', pane(b.page).locator('.cm-line').filter({ hasText: /^Markdown pivot\./ }), { markdown: true, partial: true })
    const markdownReview = b.page.getByRole('dialog', { name: en['Move blocks to document'], exact: true })
    await expect(markdownReview).toContainText(en['The selection expands to complete Markdown blocks. Review the included content before transferring.'])
    expect(await read('source.md')).toBe(markdown); expect(await read('destination.md')).toBe(mdTarget)
    await markdownReview.getByRole('button', { name: en['Move blocks'], exact: true }).click()
    await expect(markdownReview).toContainText(en['Transfer complete'])
    await markdownReview.getByRole('button', { name: en['Done'], exact: true }).click()
    await expect.poll(() => read('source.md')).not.toContain('Markdown **selected** paragraph.')
    await expect(pane(a.page).locator('.cm-content')).not.toContainText('Markdown **selected** paragraph.')
    await expect(pane(b.page).locator('.cm-content')).toContainText('Markdown **selected** paragraph.')
    await undo(a, 'source.md', markdown); await expect.poll(() => read('destination.md')).toBe(mdTarget)

    await open(a.page, 'Window donor'); await open(b.page, 'Markdown destination', true)
    await drag(a, b, 'callout', pane(b.page).locator('.cm-line').filter({ hasText: /^Markdown pivot\./ }))
    const review = b.page.getByRole('dialog', { name: en['Move blocks to document'], exact: true })
    await expect(review).toBeVisible(); await expect(review).toContainText(en['Conversion details'])
    expect(await read('Notes/donor.rove.json')).toBe(originals.get('Notes/donor.rove.json')); expect(await read('destination.md')).toBe(mdTarget)
    await b.page.screenshot({ path: join(evidence, 'cross-window-conversion-review.png') })
    await review.getByRole('button', { name: en['Move blocks'], exact: true }).click()
    await expect(review).toContainText(en['Transfer complete'])
    await review.getByRole('button', { name: en['Done'], exact: true }).click()
    await expect.poll(() => read('destination.md')).toContain('Review this callout.')
    await undo(a, 'Notes/donor.rove.json', originals.get('Notes/donor.rove.json')!); await expect.poll(() => read('destination.md')).toBe(mdTarget)

    await test.step('Markdown converts into native blocks', async () => {
      await open(a.page, 'Markdown donor', true); await open(b.page, 'Window destination')
      await drag(a, b, 'Markdown **selected** paragraph.', pane(b.page).locator('[data-id="pivot"] .bn-block-content'), { markdown: true, partial: true })
      await expect(review).toBeVisible()
      await review.getByRole('button', { name: en['Move blocks'], exact: true }).click()
      await expect(review).toContainText(en['Transfer complete'])
      await review.getByRole('button', { name: en['Done'], exact: true }).click()
      await expect(pane(b.page).locator('.bn-editor')).toContainText('Markdown selected paragraph.')
      await undo(a, 'source.md', markdown); await expect.poll(() => read('Notes/target.rove.json')).toBe(originals.get('Notes/target.rove.json'))
    })

    await test.step('same native document moves and copies across independent windows with shared exact undo', async () => {
      await open(a.page, 'Window donor'); await open(b.page, 'Window donor')
      await drag(a, b, 'selected', pane(b.page).locator('[data-id="tail"] .bn-block-content'))
      await finished(b.page)
      await expect.poll(async () => (await readNative('Notes/donor.rove.json')).blocks.map(block => block.id)).toEqual(['intro', 'picture', 'callout', 'tail', 'selected'])
      for (const window of [a, b]) await expect(pane(window.page).locator('.bn-editor > .bn-block-group > .bn-block-outer').last()).toHaveAttribute('data-id', 'selected')
      await b.page.screenshot({ path: join(evidence, 'same-native-moved.png') })
      const moved = await savedState('Notes/donor.rove.json')
      await drag(a, b, 'selected', pane(b.page).locator('[data-id="selected"] .bn-block-content'))
      await unchanged(b.page, 'Notes/donor.rove.json', moved)
      await b.page.screenshot({ path: join(evidence, 'same-native-unchanged.png') })
      await undo(a, 'Notes/donor.rove.json', originals.get('Notes/donor.rove.json')!)
      const restored = await savedState('Notes/donor.rove.json')
      await drag(a, b, 'selected', pane(b.page).locator('[data-id="intro"] .bn-block-content'))
      await unchanged(b.page, 'Notes/donor.rove.json', restored)
      await pane(a.page).locator('.bn-editor').focus()
      await a.page.keyboard.press('Control+Shift+z'); await finished(a.page)
      await undo(b, 'Notes/donor.rove.json', originals.get('Notes/donor.rove.json')!)
      await drag(a, b, 'picture', pane(b.page).locator('[data-id="tail"] .bn-block-content'), { copy: true })
      await finished(b.page)
      await expect.poll(async () => (await readNative('Notes/donor.rove.json')).blocks.filter(block => block.type === 'image').length).toBe(2)
      const copied = (await readNative('Notes/donor.rove.json')).blocks.at(-1)!
      expect(copied.id).not.toBe('picture'); expect(copied.props).toEqual(donor.blocks[2]!.props)
      for (const window of [a, b]) await expect.poll(() => pane(window.page).locator('.bn-editor img').evaluateAll(images => images.filter(image => (image as HTMLImageElement).naturalWidth === 120).length)).toBe(2)
      expect(await read(asset)).toBe(media)
      await b.page.screenshot({ path: join(evidence, 'same-native-copied-media.png') })
      await undo(b, 'Notes/donor.rove.json', originals.get('Notes/donor.rove.json')!)
    })

    await test.step('same Markdown document retains media and block identity through reviewed move, copy and undo', async () => {
      await open(a.page, 'Markdown donor', true); await open(b.page, 'Markdown donor', true)
      for (const view of ['source', 'live']) for (const copy of [false, true]) {
        for (const window of [a, b]) await pane(window.page).getByLabel(en['Markdown view'], { exact: true }).selectOption(view)
        await drag(a, b, 'selected', pane(b.page).locator('.cm-line').filter({ hasText: /^Retained ending\./ }), { markdown: true, copy, partial: true })
        const dialog = b.page.getByRole('dialog', { name: en[copy ? 'Copy blocks to document' : 'Move blocks to document'], exact: true })
        await expect(dialog).toBeVisible(); expect(await read('source.md')).toBe(markdown)
        await dialog.getByRole('button', { name: en[copy ? 'Copy blocks' : 'Move blocks'], exact: true }).click()
        await expect(dialog).toContainText(en['Transfer complete'])
        await dialog.getByRole('button', { name: en['Done'], exact: true }).click()
        const current = await read('source.md')
        expect(current.startsWith('\ufeff# Markdown donor\r\n')).toBe(true)
        expect(current.match(/Markdown \*\*selected\*\* paragraph\./g)).toHaveLength(copy ? 2 : 1)
        expect(current.lastIndexOf('Markdown **selected** paragraph.')).toBeGreaterThan(current.indexOf('Retained ending.'))
        expect(current.match(/\^selected/g)).toHaveLength(1)
        for (const window of [a, b]) {
          await expect(pane(window.page).locator('.cm-content')).toContainText('selected')
          if (view === 'source') await expect(pane(window.page).locator('.cm-content')).toContainText(copy ? '^rove-' : '^selected')
          else await expect.poll(() => pane(window.page).getByRole('img', { name: 'Window media', exact: true }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(120)
        }
        expect(await read(asset)).toBe(media)
        await b.page.screenshot({ path: join(evidence, `same-markdown-${view}-${copy ? 'copied' : 'moved'}.png`) })
        if (!copy) {
          const moved = await savedState('source.md')
          await drag(a, b, 'selected', pane(b.page).locator('.cm-line').filter({ hasText: 'selected' }).first(), { markdown: true })
          await unchanged(b.page, 'source.md', moved)
          await b.page.screenshot({ path: join(evidence, `same-markdown-${view}-unchanged.png`) })
        }
        await undo(a, 'source.md', markdown)
        const restored = await savedState('source.md')
        await drag(a, b, 'selected', pane(b.page).locator('.cm-line').filter({ hasText: 'selected' }).first(), { markdown: true })
        await unchanged(b.page, 'source.md', restored)
        await pane(a.page).locator('.cm-content').focus()
        await a.page.keyboard.press('Control+Shift+z'); await finished(a.page)
        await expect.poll(() => read('source.md')).toBe(current)
        await undo(b, 'source.md', markdown)
      }
      await open(a.page, 'Window donor'); await open(b.page, 'Window donor')
    })

    await test.step('mixed native selection retains media, nested checklists, code and internal references across windows', async () => {
      await open(a.page, 'Mixed native'); await open(b.page, 'Mixed native')
      for (const copy of [false, true]) {
        await drag(a, b, 'mixed-text', pane(b.page).locator('[data-id="mixed-tail"] .bn-block-content'), { until: 'mixed-tail', copy, reverse: copy })
        await finished(b.page)
        const current = await readNative('Notes/mixed.rove.json'), inserted = current.blocks.slice(-4)
        expect(current.blocks).toHaveLength(copy ? 10 : 6)
        expect(inserted.map(row => row.type)).toEqual(['paragraph', 'image', 'checkListItem', 'codeBlock'])
        expect(inserted[1]!.props).toEqual(mixed.blocks[2]!.props)
        expect(inserted[2]!.props?.checked).toBe(true); expect(inserted[2]!.children?.[0]?.type).toBe('bulletListItem')
        expect(inserted[3]!.content).toEqual(mixed.blocks[4]!.content)
        const child = inserted[2]!.children![0]!
        expect((inserted[0]!.content as { type: string; href?: string }[])[1]!.href).toBe(documentLink({ documentId: mixed.id, blockId: child.id }))
        if (copy) {
          expect(inserted[0]!.id).not.toBe('mixed-text'); expect(child.id).not.toBe('mixed-child')
          expect(current.blocks.slice(0, 6)).toEqual(mixed.blocks)
        } else expect(current.blocks.map(row => row.id)).toEqual(['mixed-intro', 'mixed-tail', 'mixed-text', 'mixed-image', 'mixed-list', 'mixed-code'])
        for (const window of [a, b]) {
          await expect(pane(window.page).locator('.bn-editor')).toContainText('Nested choice')
          await expect.poll(() => pane(window.page).locator('.bn-editor img').evaluateAll(images => images.filter(image => (image as HTMLImageElement).naturalWidth === 120).length)).toBe(copy ? 2 : 1)
        }
        expect(await read(asset)).toBe(media)
        await b.page.screenshot({ path: join(evidence, `mixed-native-${copy ? 'copied' : 'moved'}.png`) })
        const transferred = await read('Notes/mixed.rove.json')
        await undo(a, 'Notes/mixed.rove.json', originals.get('Notes/mixed.rove.json')!)
        await a.page.keyboard.press('Control+Shift+z'); await finished(a.page)
        await expect.poll(() => read('Notes/mixed.rove.json')).toBe(transferred)
        await undo(b, 'Notes/mixed.rove.json', originals.get('Notes/mixed.rove.json')!)
      }
    })

    await test.step('mixed visual Markdown selection preserves raw content, anchors and decoded media through move and copy', async () => {
      await open(a.page, 'Mixed Markdown', true); await open(b.page, 'Mixed Markdown', true)
      for (const view of ['source', 'live']) for (const copy of [false, true]) {
        for (const window of [a, b]) await pane(window.page).getByLabel(en['Markdown view'], { exact: true }).selectOption(view)
        const drop = () => drag(a, b, 'paragraph', pane(b.page).locator('.cm-line').filter({ hasText: /^Mixed ending\./ }), { markdown: true, until: 'Mixed ending.', copy, partial: view === 'source' && !copy })
        await drop()
        const review = b.page.getByRole('dialog', { name: en[copy ? 'Copy blocks to document' : 'Move blocks to document'], exact: true })
        await expect(review.or(notice(b.page).getByRole('status').filter({ hasText: en['Transfer complete'] }))).toBeVisible()
        if (view === 'source' && !copy) {
          await expect(review).toBeVisible(); expect(await read('mixed.md')).toBe(mixedMarkdown)
          await b.page.screenshot({ path: join(evidence, 'mixed-markdown-review.png') })
          await review.getByRole('button', { name: en['Cancel'], exact: true }).click()
          await expect(review).toHaveCount(0); expect(await read('mixed.md')).toBe(mixedMarkdown)
          await drop(); await expect(review).toBeVisible()
        }
        if (await review.isVisible()) {
          expect(await read('mixed.md')).toBe(mixedMarkdown)
          await review.getByRole('button', { name: en[copy ? 'Copy blocks' : 'Move blocks'], exact: true }).click()
          await expect(review).toContainText(en['Transfer complete'])
          await review.getByRole('button', { name: en['Done'], exact: true }).click()
        } else await finished(b.page)
        const current = await read('mixed.md')
        expect(current.startsWith('\ufeff---\r\nretain: exact\r\n---\r\n\r\n# Mixed Markdown\r\n')).toBe(true)
        for (const part of ['Mixed **paragraph**.', '![Mixed image]', '- [x] Parent choice', '  - Nested choice', '```js', 'const exact = "retained"'])
          expect(current.lastIndexOf(part), part).toBeGreaterThan(current.indexOf('Mixed ending.'))
        expect(current.match(/const exact = "retained"/g)).toHaveLength(copy ? 2 : 1)
        const anchors = markdownAnchors(current).filter(row => row.anchor.startsWith('^'))
        expect(new Set(anchors.map(row => row.anchor)).size).toBe(copy ? 10 : 5)
        expect(anchors).toHaveLength(copy ? 10 : 5)
        const links = markdownReferences(current).map(row => libraryReference({ from: 'mixed.md', href: row.href, wiki: row.wiki }, [markdownSummary('mixed.md', current)]))
        expect(links).toHaveLength(copy ? 2 : 1)
        expect(new Set(links.map(row => row?.blockId)).size).toBe(copy ? 2 : 1)
        expect(links.some(row => row?.blockId === '^mixed-child')).toBe(true)
        const resources = markdownResources('mixed.md', current)
        expect(resources).toHaveLength(copy ? 2 : 1); expect(resources.every(row => row.path === asset)).toBe(true)
        for (const window of [a, b]) {
          await expect(pane(window.page).locator('.cm-content')).toContainText('Nested choice')
          if (view === 'live') {
            // Live Markdown reveals selected media as source. Leave the
            // transferred range before checking its rendered images.
            await pane(window.page).locator('.cm-line').filter({ hasText: /^Mixed beginning\./ }).click()
            await expect.poll(() => pane(window.page).getByRole('img', { name: 'Mixed image', exact: true }).evaluateAll(images => images.filter(image => (image as HTMLImageElement).naturalWidth === 120).length)).toBe(copy ? 2 : 1)
          }
        }
        expect(await read(asset)).toBe(media)
        await b.page.screenshot({ path: join(evidence, `mixed-markdown-${view}-${copy ? 'copied' : 'moved'}.png`) })
        await undo(a, 'mixed.md', mixedMarkdown)
        await a.page.keyboard.press('Control+Shift+z'); await finished(a.page)
        await expect.poll(() => read('mixed.md')).toBe(current)
        await undo(b, 'mixed.md', mixedMarkdown)
      }
      await open(a.page, 'Window donor'); await open(b.page, 'Window donor')
    })

    await test.step('trusted foreign drag reveals compact library and cancel preserves both files', async () => {
      const row = b.page.getByRole('navigation', { name: en['Document library'], exact: true }).getByRole('button').filter({ has: b.page.getByText('destination.md', { exact: true }) })
      await drag(a, b, 'callout', row, { library: true })
      await expect(review).toBeVisible()
      await expect(review.getByRole('button', { name: en['Move blocks'], exact: true })).toBeEnabled()
      await b.page.screenshot({ path: join(evidence, 'cross-window-library-review.png') })
      await review.getByRole('button', { name: en['Cancel'], exact: true }).click()
      expect(await read('Notes/donor.rove.json')).toBe(originals.get('Notes/donor.rove.json')); expect(await read('destination.md')).toBe(mdTarget)
    })

    await test.step('a dirty third independent window guards the destination', async () => {
      const c = await launch(2)
      await open(c.page, 'Markdown destination', true); await autosave(c.page, false)
      await pane(c.page).locator('.cm-content').press('Control+End'); await c.page.keyboard.insertText('Retained third-window draft.')
      await expect(pane(c.page).locator('.cm-content')).toContainText('Retained third-window draft.')
      expect(await read('destination.md')).toBe(mdTarget)
      await (await c.app.browserWindow(c.page)).evaluate(win => win.hide())
      await open(b.page, 'Markdown destination', true)
      await drag(a, b, 'callout', pane(b.page).locator('.cm-line').filter({ hasText: /^Markdown pivot\./ }))
      await expect(review.getByRole('button', { name: en['Move blocks'], exact: true })).toBeEnabled()
      await review.getByRole('button', { name: en['Move blocks'], exact: true }).click()
      await expect(review.getByRole('alert')).toBeVisible()
      await expect(review.getByRole('alert')).toBeInViewport()
      expect(await read('Notes/donor.rove.json')).toBe(originals.get('Notes/donor.rove.json')); expect(await read('destination.md')).toBe(mdTarget)
      await expect(pane(c.page).locator('.cm-content')).toContainText('Retained third-window draft.')
      await b.page.screenshot({ path: join(evidence, 'third-window-draft-refusal.png') })
      await review.getByRole('button', { name: en['Close block transfer'], exact: true }).click()
      await (await c.app.browserWindow(c.page)).evaluate(win => win.show())
      await pane(c.page).locator('.cm-content').press('Control+z'); await autosave(c.page, true)
      await c.app.close(); apps.splice(apps.indexOf(c.app), 1)
      await drag(a, b, 'callout', pane(b.page).locator('.cm-line').filter({ hasText: /^Markdown pivot\./ }))
      await review.getByRole('button', { name: en['Move blocks'], exact: true }).click()
      await expect(review).toContainText(en['Transfer complete'])
      await review.getByRole('button', { name: en['Done'], exact: true }).click()
      await undo(a, 'Notes/donor.rove.json', originals.get('Notes/donor.rove.json')!); await expect.poll(() => read('destination.md')).toBe(mdTarget)
    })

    await test.step('module stop retires old owners and fresh windows can transfer after enable', async () => {
      await selectModule(a.page, en['Text editor'])
      await moduleAction(a.page, a.page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), en['Disable'])
      await a.page.getByRole('button', { name: en['Enable'], exact: true }).click()
      for (const window of [a, b]) {
        await selectModule(window.page, en['Text editor'])
        await window.page.getByRole('button', { name: en['Open view'], exact: true }).click()
      }
      await open(a.page, 'Window donor'); await open(b.page, 'Window destination')
      await drag(a, b, 'selected', pane(b.page).locator('[data-id="pivot"] .bn-block-content'))
      await finished(b.page)
      await undo(a, 'Notes/donor.rove.json', originals.get('Notes/donor.rove.json')!); await expect.poll(() => read('Notes/target.rove.json')).toBe(originals.get('Notes/target.rove.json'))
      expect(errors).toEqual([])
    })

    await open(b.page, 'Markdown destination', true)
    // A changed original remains guarded throughout an independent review.
    await drag(a, b, 'callout', pane(b.page).locator('.cm-line').filter({ hasText: /^Markdown pivot\./ }))
    await expect(review).toBeVisible()
    await pane(a.page).locator('[data-id="tail"] .bn-inline-content').click(); await a.page.keyboard.press('End'); await a.page.keyboard.insertText(' New source edit.')
    await expect.poll(() => read('Notes/donor.rove.json')).toContain('New source edit.')
    await review.getByRole('button', { name: en['Move blocks'], exact: true }).click()
    await expect(review.getByRole('alert')).toContainText(en['The document changed. Preview the transfer again.'])
    expect(await read('destination.md')).toBe(mdTarget)
    await review.getByRole('button', { name: en['Close block transfer'], exact: true }).click()
    await pane(a.page).locator('[data-id=tail] .bn-inline-content').focus(); await a.page.keyboard.press('Control+z')
    await expect.poll(() => read('Notes/donor.rove.json')).not.toContain('New source edit.')

    // Unknown MIME tokens must be consumed, never interpreted as upstream HTML moves.
    await pane(b.page).locator('.cm-content').evaluate(element => {
      const transfer = new DataTransfer(); transfer.setData('application/x-rove-document-blocks', crypto.randomUUID()); transfer.setData('text/plain', 'Forged incoming content')
      const box = element.getBoundingClientRect(); element.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: box.x + 40, clientY: box.y + 40 }))
    })
    await expect(notice(b.page)).toContainText(en['The source editor window is unavailable. Drag the content again.'])
    expect(await read('destination.md')).toBe(mdTarget)

    await test.step('Chinese light compact review survives dragend but refuses a closed source window', async () => {
      const preferences = join(root, '.rove-data/settings.json'), saved = JSON.parse(await readFile(preferences, 'utf8'))
      await writeFile(preferences, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
      for (const window of [a, b]) await expect(window.page.getByRole('button', { name: zh['Modules'], exact: true })).toBeVisible()
      await drag(a, b, 'callout', pane(b.page).locator('.cm-line').filter({ hasText: /^Markdown pivot\./ }), { width: 520 })
      const compact = b.page.getByRole('dialog', { name: zh['Move blocks to document'], exact: true })
      await expect(compact.getByRole('button', { name: zh['Move blocks'], exact: true })).toBeEnabled()
      expect(await b.page.evaluate(() => innerWidth)).toBeLessThanOrEqual(520)
      expect(await compact.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      await b.page.screenshot({ path: join(evidence, 'chinese-light-compact-review.png') })
      const source = await read('Notes/donor.rove.json')
      await a.app.close(); apps.splice(apps.indexOf(a.app), 1)
      await compact.getByRole('button', { name: zh['Move blocks'], exact: true }).click()
      await expect(compact.getByRole('alert')).toContainText(zh['The source editor window is unavailable. Drag the content again.'])
      await expect(compact.getByRole('alert')).toBeInViewport()
      await b.page.screenshot({ path: join(evidence, 'chinese-light-source-closed.png') })
      expect(await read('Notes/donor.rove.json')).toBe(source); expect(await read('destination.md')).toBe(mdTarget)
      await compact.getByRole('button', { name: zh['Close block transfer'], exact: true }).click()
    })
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'qualification.json'), JSON.stringify({ processIds: pids, actualOSPointer: 'Mutter RemoteDesktop in private session', independentProfiles: true, mediaHash: createHash('sha256').update(await readFile(join(root, asset))).digest('hex'), errors, retainedWorkspace: root }, null, 2))
  } finally {
    if (pointerProcess?.exitCode === null) await pointerInput(['mouseup', '1', 'keyup', 'ctrl']).catch(() => {})
    if (pointerProcess?.exitCode === null) { const exited = new Promise<void>(resolve => pointerProcess!.once('exit', () => resolve())); pointerProcess.stdin!.write(JSON.stringify({ close: true }) + '\n'); await exited }
    await writeFile(join(evidence, 'pointer.json'), JSON.stringify(pointerEvidence, null, 2))
    for (const app of [...apps].reverse()) { for (const [index, page] of app.windows().entries()) { const visible = await (await app.browserWindow(page)).evaluate(win => win.isVisible()).catch(() => false); if (visible) await page.screenshot({ path: join(evidence, 'final-' + app.process().pid + '-' + index + '.png'), timeout: 5000 }).catch(() => {}); const events = await page.evaluate(() => (window as unknown as { pointerEvents: unknown[] }).pointerEvents).catch(() => []); if (events) await writeFile(join(evidence, 'events-' + app.process().pid + '-' + index + '.json'), JSON.stringify(events, null, 2)) } await app.close().catch(() => {}) }
    await host?.stop()
    await writeFile(join(evidence, 'cleanup.json'), JSON.stringify({ processes: pids.map(pid => { try { process.kill(pid, 0); return { pid, running: true } } catch { return { pid, running: false } } }), errors }, null, 2))
  }
})
