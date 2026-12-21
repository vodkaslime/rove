import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { createColumns } from '../packages/editor/src/shared/document-columns.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const { zh: editorZh } = await import(createRequire(resolve('packages/editor/package.json')).resolve('@blocknote/core/locales'))
const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
test('actual native block dragging preserves files, media, references, cancellation and complete undo between panes', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-drag-')), profile = join(root, 'profile'), artifacts = test.info().outputPath('evidence')
  for (const folder of [profile, artifacts, join(root, 'Notes')]) await mkdir(folder, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const image = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><rect width="100" height="60" fill="#5987b9"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(image).digest('hex') + '/sample.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), image)
  const note = (title: string, blocks: DocumentBlock[]): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
    createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: [], properties: {}, blocks })
  const source = note('Drag source', [paragraph('intro', 'Keep this introduction.'), { ...paragraph('group', 'Move this mixed group.'), children: [
    paragraph('nested', 'Nested writing.'), { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', alt: 'Dragged image', name: 'sample.svg', showPreview: true, previewWidth: 100 } },
    { id: 'module', type: 'example.chart', props: { data: [1, 3, 8], retained: { exact: true } }, content: [{ type: 'text', text: 'Readable chart', styles: {} }] },
  ] }, paragraph('end', 'Source ending.')])
  const target = note('Drag destination', [paragraph('before', 'Existing destination start.'), { ...paragraph('parent', 'Destination group.'), children: [paragraph('child', 'Nested destination.')] }, paragraph('after', 'Existing destination end.')])
  const empty = note('Empty destination', [])
  const columns = note('Columns destination', [createColumns([paragraph('column-first', 'Left column.'), paragraph('column-second', 'Right column.')])])
  const paths = ['Notes/source.rove.json', 'Notes/target.rove.json', 'Notes/empty.rove.json', 'Notes/columns.rove.json']
  for (const [index, doc] of [source, target, empty, columns].entries()) await writeFile(join(root, paths[index]!), JSON.stringify(doc))
  const reference = '[Follow nested writing](' + documentLink({ documentId: source.id, blockId: 'nested' }) + ')\n'
  await writeFile(join(root, 'references.md'), reference)
  const originals = new Map(await Promise.all([...paths, 'references.md', asset].map(async path => [path, await readFile(join(root, path), 'utf8')] as const)))
  const read = async (path: string) => JSON.parse(await readFile(join(root, path), 'utf8')) as NoteDocument
  const exact = async () => { for (const [path, content] of originals) expect(await readFile(join(root, path), 'utf8'), path).toBe(content) }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false, stderr = '', drags = 0
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const pane = (index: number) => editor().getByRole('group', { name: index === 0 ? 'First editor pane' : 'Second editor pane', exact: true })
  const content = (index: number, id: string) => pane(index).locator('[data-id="' + id + '"] .bn-block-content').first()
  const notice = () => editor().getByRole('region', { name: 'Block drop', exact: true })
  const open = async (name: string, index: number) => {
    await editor().getByRole('button', { name: 'Switch document', exact: true }).first().click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
    await expect(pane(index).getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(name)
  }
  const action = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (first && await maximize.count()) await maximize.click()
    first = false
  }
  const startDrag = async (id: string) => {
    await content(0, id).hover()
    const button = page.getByRole('button', { name: 'Open block menu', exact: true })
    await expect(button).toHaveCount(1)
    const handle = (await button.boundingBox())!
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down()
    await page.mouse.move(handle.x + handle.width / 2 + 12, handle.y + handle.height / 2 - 12, { steps: 5 })
  }
  const over = async (id: string | undefined, copy = false) => {
    if (copy) await page.keyboard.down('Control')
    const box = (await (id ? content(1, id) : pane(1).locator('.bn-editor')).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + 2, { steps: 12 }); await page.mouse.move(box.x + box.width / 2 + 1, box.y + 2)
  }
  const drop = async (id: string | undefined, copy = false, sameDocument = false) => {
    await over(id, copy)
    await expect(page.getByRole('status').filter({ hasText: copy ? 'Copy blocks here' : 'Move blocks here' })).toBeVisible()
    await page.screenshot({ path: join(artifacts, `${++drags}-${copy ? 'copy' : 'move'}-marker.png`) })
    await page.mouse.up(); if (copy) await page.keyboard.up('Control')
    if (sameDocument) await expect(editor().getByRole('button', { name: 'Undo accepted changes', exact: true })).toBeVisible()
    else await expect(notice().getByRole('status')).toHaveText('Transfer complete')
    await expect(pane(1).locator('.bn-editor')).toBeFocused()
  }
  const undo = async () => { await notice().getByRole('button', { name: 'Undo transfer', exact: true }).click(); await expect(notice().getByRole('status')).toHaveText('Transfer undone'); await exact() }
  try {
    await launch(); await open(source.title, 0)
    if (await editor().getByRole('button', { name: 'Toggle document library', exact: true }).getAttribute('aria-expanded') === 'true') await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    await action('Split editor'); await open(target.title, 1)
    await test.step('mixed blocks move at the pointer and undo restores exact files and backlink targets', async () => {
      await startDrag('group'); await drop('after')
      expect((await read(paths[0]!)).blocks.map(block => block.id)).toEqual(['intro', 'end'])
      expect((await read(paths[1]!)).blocks.map(block => block.id)).toEqual(['before', 'parent', 'group', 'after'])
      expect((await read(paths[1]!)).blocks[2]!.children).toEqual(source.blocks[1]!.children)
      expect(await readFile(join(root, 'references.md'), 'utf8')).toContain(target.id)
      await expect.poll(() => pane(1).getByRole('img', { name: 'Dragged image' }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(100)
      await page.screenshot({ path: join(artifacts, '03-moved-content.png') }); await undo()
    })
    await test.step('modifier-copy inserts into an existing nested group and keyboard undo restores the action', async () => {
      await startDrag('group'); await drop('child', true)
      const copied = (await read(paths[1]!)).blocks[1]!.children![0]!
      expect(copied.id).not.toBe('group'); expect(copied.children![2]!.props).toEqual(source.blocks[1]!.children![2]!.props)
      expect(await readFile(join(root, paths[0]!), 'utf8')).toBe(originals.get(paths[0]!))
      await expect(pane(1).locator('.bn-editor')).toBeFocused()
      await page.keyboard.insertText('Temporary writing ')
      await expect.poll(async () => JSON.stringify((await read(paths[1]!)).blocks)).toContain('Temporary writing ')
      await notice().getByRole('button', { name: 'Dismiss transfer notice', exact: true }).click()
      await content(1, copied.id).click()
      await page.keyboard.press('Control+z')
      await expect.poll(async () => JSON.stringify((await read(paths[1]!)).blocks)).not.toContain('Temporary writing ')
      await page.keyboard.press('Control+z')
      await expect(notice().getByRole('status')).toHaveText('Transfer undone'); await exact()
      await page.keyboard.press('Control+Shift+z')
      await expect(notice().getByRole('status')).toHaveText('Transfer complete')
      await expect.poll(async () => (await read(paths[1]!)).blocks[1]!.children![0]!.id).toBe(copied.id)
      await page.keyboard.press('Control+Shift+z')
      await expect.poll(async () => JSON.stringify((await read(paths[1]!)).blocks)).toContain('Temporary writing ')
      await page.keyboard.press('Control+z'); await expect.poll(async () => JSON.stringify((await read(paths[1]!)).blocks)).not.toContain('Temporary writing ')
      await page.keyboard.press('Control+z'); await expect(notice().getByRole('status')).toHaveText('Transfer undone'); await exact()
    })
    await test.step('successive transfers undo and redo in their original order', async () => {
      await startDrag('intro'); await drop('after', true)
      const firstCopy = await readFile(join(root, paths[1]!), 'utf8')
      await startDrag('end'); await drop('after', true)
      const secondCopy = await readFile(join(root, paths[1]!), 'utf8')
      await page.keyboard.press('Control+z')
      await expect(notice().getByRole('status')).toHaveText('Transfer undone')
      expect(await readFile(join(root, paths[1]!), 'utf8')).toBe(firstCopy)
      await page.keyboard.press('Control+z')
      await expect.poll(() => readFile(join(root, paths[1]!), 'utf8')).toBe(originals.get(paths[1]!)); await exact()
      await page.keyboard.press('Control+Shift+z')
      await expect.poll(() => readFile(join(root, paths[1]!), 'utf8')).toBe(firstCopy)
      await page.keyboard.press('Control+y')
      await expect.poll(() => readFile(join(root, paths[1]!), 'utf8')).toBe(secondCopy)
      await page.keyboard.press('Control+z')
      await expect.poll(() => readFile(join(root, paths[1]!), 'utf8')).toBe(firstCopy)
      await page.keyboard.press('Control+z')
      await expect.poll(() => readFile(join(root, paths[1]!), 'utf8')).toBe(originals.get(paths[1]!)); await exact()
    })
    await test.step('typing before a move retains its native undo and redo across the transfer', async () => {
      await content(0, 'intro').click(); await page.keyboard.press('Home'); await page.keyboard.insertText('Earlier writing ')
      await expect.poll(async () => JSON.stringify((await read(paths[0]!)).blocks)).toContain('Earlier writing ')
      const beforeMove = await readFile(join(root, paths[0]!), 'utf8')
      await startDrag('group'); await drop('after')
      await page.keyboard.press('Control+z')
      await expect(notice().getByRole('status')).toHaveText('Transfer undone')
      expect(await readFile(join(root, paths[0]!), 'utf8')).toBe(beforeMove)
      await content(0, 'intro').click(); await page.keyboard.press('Control+z')
      await expect.poll(async () => (await read(paths[0]!)).blocks).toEqual(source.blocks)
      await page.keyboard.press('Control+Shift+z')
      await expect.poll(async () => JSON.stringify((await read(paths[0]!)).blocks)).toContain('Earlier writing ')
      await page.keyboard.press('Control+Shift+z')
      await expect(notice().getByRole('status')).toHaveText('Transfer complete')
      expect((await read(paths[0]!)).blocks.map(block => block.id)).toEqual(['intro', 'end'])
      await page.keyboard.press('Control+z')
      await expect(notice().getByRole('status')).toHaveText('Transfer undone')
      await page.keyboard.press('Control+z')
      await expect.poll(async () => (await read(paths[0]!)).blocks).toEqual(source.blocks)
      originals.set(paths[0]!, await readFile(join(root, paths[0]!), 'utf8')); await exact()
    })
    await test.step('new writing clears the affected transfer redo branch without losing native redo', async () => {
      await startDrag('intro'); await drop('after', true)
      await page.keyboard.press('Control+z'); await expect(notice().getByRole('status')).toHaveText('Transfer undone')
      await content(1, 'before').click(); await page.keyboard.press('Home'); await page.keyboard.insertText('New branch ')
      await expect.poll(async () => JSON.stringify((await read(paths[1]!)).blocks)).toContain('New branch ')
      await page.keyboard.press('Control+z')
      await expect.poll(async () => (await read(paths[1]!)).blocks).toEqual(target.blocks)
      await page.keyboard.press('Control+Shift+z')
      await expect.poll(async () => JSON.stringify((await read(paths[1]!)).blocks)).toContain('New branch ')
      expect((await read(paths[1]!)).blocks.map(block => block.id)).toEqual(target.blocks.map(block => block.id))
      await page.keyboard.press('Control+z')
      await expect.poll(async () => (await read(paths[1]!)).blocks).toEqual(target.blocks)
      originals.set(paths[1]!, await readFile(join(root, paths[1]!), 'utf8')); await exact()
    })
    await test.step('cancelled and readonly drops cannot fall through to upstream source deletion', async () => {
      await startDrag('group'); await over('after'); await page.keyboard.press('Escape'); await page.mouse.up(); await exact()
      await content(1, 'before').click(); await action('Reading mode')
      await startDrag('group'); await over('after')
      await expect(page.getByRole('status').filter({ hasText: 'Move blocks here' })).toHaveCount(0)
      await page.mouse.up(); await expect(content(0, 'group')).toBeVisible(); await exact()
      await pane(1).getByRole('textbox', { name: 'Document title', exact: true }).click(); await action('Edit document')
    })
    await test.step('an outside edit during dragging refuses the stale selection without changing other files', async () => {
      await startDrag('group'); await over('after')
      const outside = JSON.stringify({ ...source, title: 'Outside source title' })
      await writeFile(join(root, paths[0]!), outside); await page.mouse.up()
      await expect(notice().getByRole('alert')).toContainText(/changed|again/)
      expect(await readFile(join(root, paths[0]!), 'utf8')).toBe(outside)
      for (const path of [paths[1]!, 'references.md', asset]) expect(await readFile(join(root, path), 'utf8')).toBe(originals.get(path))
      await expect(pane(0).getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Outside source title')
      await writeFile(join(root, paths[0]!), originals.get(paths[0]!)!)
      await expect(pane(0).getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(source.title)
      await notice().getByRole('button', { name: 'Dismiss transfer notice', exact: true }).click()
    })
    await test.step('column destinations retain native structure and original-file undo', async () => {
      await pane(1).getByRole('textbox', { name: 'Document title', exact: true }).click(); await open(columns.title, 1)
      await startDrag('intro'); await drop('column-first', true)
      const left = (await read(paths[3]!)).blocks[0]!.children![0]!
      expect(left.children!.map(block => block.content)).toEqual([source.blocks[0]!.content, columns.blocks[0]!.children![0]!.children![0]!.content])
      await undo()
    })
    await test.step('different views of the same note use one structural edit and synchronized undo', async () => {
      await open(source.title, 1)
      for (const copy of [false, true]) {
        await startDrag('end'); await drop('intro', copy, true)
        await expect.poll(async () => (await read(paths[0]!)).blocks[0]!.content).toEqual(source.blocks[2]!.content)
        const changed = await read(paths[0]!)
        expect(changed.blocks.length).toBe(source.blocks.length + (copy ? 1 : 0))
        expect(changed.blocks[0]!.content).toEqual(source.blocks[2]!.content)
        if (copy) expect(changed.blocks[0]!.id).not.toBe('end')
        for (const index of [0, 1]) await expect(content(index, changed.blocks[0]!.id)).toContainText('Source ending.')
        await editor().getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect(notice()).toHaveCount(0)
        await expect.poll(async () => (await read(paths[0]!)).blocks).toEqual(source.blocks)
      }
      // Same-note edits retain ordinary autosave timestamps. Subsequent cross-file
      // transfers must restore these exact latest saved bytes, including that time.
      originals.set(paths[0]!, await readFile(join(root, paths[0]!), 'utf8'))
    })
    await test.step('an empty destination remains usable after a drop and app restart', async () => {
      await open(empty.title, 1); await startDrag('group'); await drop(undefined)
      await expect.poll(async () => (await read(paths[2]!)).blocks.map(block => block.id)).toEqual(['group'])
      await app!.close(); app = undefined; await launch()
      await expect(pane(1).getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(empty.title)
      await expect.poll(() => pane(1).getByRole('img', { name: 'Dragged image' }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(100)
      expect(await readFile(join(root, asset), 'utf8')).toBe(image)
      await page.screenshot({ path: join(artifacts, '04-reopened-content.png') })
      await action('Block transfers')
      const history = page.getByRole('dialog', { name: 'Block transfers', exact: true })
      await history.getByRole('navigation', { name: 'Recent block transfers', exact: true }).getByRole('button').filter({ hasText: 'Transfer complete' }).first().click()
      await history.getByRole('button', { name: 'Undo transfer', exact: true }).click()
      await expect(history.getByRole('button', { name: 'Undo transfer', exact: true })).toHaveCount(0); await exact()
      await history.getByRole('button', { name: 'Redo transfer', exact: true }).click()
      await expect(history.getByRole('button', { name: 'Undo transfer', exact: true })).toBeVisible()
      expect((await read(paths[2]!)).blocks.map(block => block.id)).toEqual(['group'])
      await history.getByRole('button', { name: 'Undo transfer', exact: true }).click()
      await expect(history.getByRole('button', { name: 'Redo transfer', exact: true })).toBeVisible(); await exact()
      await history.getByRole('button', { name: 'Close', exact: true }).click()
    })
    await test.step('the completed drop remains understandable and undoable in a narrow Chinese light window', async () => {
      await startDrag('group'); await drop(undefined)
      const stored = JSON.parse(await readFile(settings, 'utf8'))
      await writeFile(settings, JSON.stringify({ ...stored, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
      const win = await app!.browserWindow(page)
      await win.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 740) }); await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
      const localized = page.getByRole('region', { name: zh['Block drop'], exact: true })
      await expect(localized).toBeVisible(); await expect(localized.getByRole('button', { name: zh['Undo transfer'], exact: true })).toBeInViewport()
      expect(await localized.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      await page.screenshot({ path: join(artifacts, '05-chinese-light-narrow.png') })
      await localized.getByRole('button', { name: zh['Undo transfer'], exact: true }).click()
      await expect(localized.getByRole('status')).toHaveText(zh['Transfer undone']); await exact()
      await expect(localized.getByRole('button', { name: zh['Redo transfer'], exact: true })).toBeInViewport()
      const placeholder = page.getByRole('region', { name: zh['Document editor'], exact: true }).locator('[data-is-only-empty-block]').last()
      await expect.poll(() => placeholder.evaluate(node => getComputedStyle(node, '::after').content)).toBe(JSON.stringify(editorZh.placeholders.default))
      await page.screenshot({ path: join(artifacts, '06-chinese-redo.png') })
    })
    expect(errors).toEqual([]); succeeded = true
  } finally {
    await page?.keyboard.up('Control').catch(() => {}); await page?.mouse.up().catch(() => {})
    if (!succeeded) await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {})
    await writeFile(join(artifacts, 'result.json'), JSON.stringify({ root, succeeded, errors, stderr }, null, 2))
    await app?.close().catch(() => {}); if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
