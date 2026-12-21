import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const blockZh = createRequire(resolve('packages/editor/package.json'))('@blocknote/core/locales').zh
const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })

test('real rich and Markdown selection drags into the library preview the chosen document and retain files, media, links, undo and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-library-drop-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  for (const folder of [profile, evidence, join(root, 'Notes')]) await mkdir(folder, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const image = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><rect width="100" height="60" fill="#5987b9"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(image).digest('hex') + '/sample.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), image)
  const note = (title: string, blocks: DocumentBlock[]): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
    createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: [], properties: {}, blocks })
  const native = note('Library source', [paragraph('keep', 'Keep this introduction.'), { ...paragraph('group', 'Dragged rich paragraph'), children: [
    paragraph('child', 'Nested writing'), { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', alt: 'Dragged image', name: 'sample.svg', showPreview: true, previewWidth: 100 } },
  ] }, paragraph('end', 'Source ending.')])
  const target = note('Library destination', [paragraph('destination', 'Existing rich destination')])
  const richPath = 'Notes/source.rove.json', richTarget = 'Notes/target.rove.json', mdPath = 'Notes/source.md', mdTarget = 'Notes/target.md'
  const markdown = '# Markdown source\r\n\r\nMarkdown selected paragraph\r\n\r\n^paragraph\r\n\r\n![Dragged image](' + asset.slice(6) + ')\r\n'
  const originals = new Map([[richPath, JSON.stringify(native)], [richTarget, JSON.stringify(target)], [mdPath, markdown], [mdTarget, '# Markdown destination\n\nExisting Markdown destination\n'],
    ['Notes/references.md', '[Rich child](' + documentLink({ documentId: native.id, blockId: 'child' }) + ')\n\n[Source paragraph](source.md#^paragraph)\n'], [asset, image]])
  for (const [path, text] of originals) await writeFile(join(root, path), text)
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const exact = async () => { for (const [path, content] of originals) expect(await read(path), path).toBe(content) }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false, chinese = false, stderr = ''
  const errors: string[] = [], pids: number[] = []
  const text = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const rich = () => page.getByRole('region', { name: text('Document editor'), exact: true })
  const source = () => page.getByRole('region', { name: text('Text editor'), exact: true })
  const library = () => page.getByRole('navigation', { name: text('Document library'), exact: true })
  const row = (path: string) => library().locator('[data-document-drop-path]').filter({ has: page.locator('small[title="' + path + '"]') })
  const maximize = async () => {
    const button = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click()
    await expect.poll(() => page.getByRole('region', { name: /^(Document editor|Text editor)$/, exact: true }).evaluate(node => node.clientWidth)).toBeGreaterThan(1000)
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await page.evaluate(() => {
      const state = globalThis as unknown as { dragEvidence: unknown[] }; state.dragEvidence = []
      for (const capture of [true, false]) for (const name of ['dragstart', 'drop', 'dragend']) window.addEventListener(name, event => {
        const drag = event as DragEvent, element = event.target as Element
        state.dragEvidence.push({ name, capture, types: Array.from(drag.dataTransfer?.types ?? []), target: element?.outerHTML?.slice(0, 300), selected: getSelection()?.toString().slice(0, 220), prevented: event.defaultPrevented })
      }, { capture })
    })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await maximize()
    first = false
  }
  const showLibrary = async () => { if (!await library().isVisible()) await page.getByRole('button', { name: text('Toggle document library'), exact: true }).click(); await expect(library()).toBeVisible() }
  const open = async (format: 'native' | 'markdown') => {
    await showLibrary(); await row(format === 'native' ? richPath : mdPath).click()
    if (format === 'native') await expect(rich().getByRole('textbox', { name: text('Document title'), exact: true })).toHaveValue(native.title)
    else {
      await expect(source().getByRole('textbox', { name: text('Editor text'), exact: true })).toBeVisible()
      await source().getByLabel(text('Markdown view'), { exact: true }).selectOption('source')
      await expect(source().locator('.cm-content')).toContainText('Markdown selected paragraph')
    }
  }
  const start = async (format: 'native' | 'markdown', partial = false) => {
    if (format === 'native') {
      await rich().locator('[data-id=group] .bn-block-content').first().hover()
      const handle = (await page.getByRole('button', { name: chinese ? blockZh.side_menu.drag_handle_label : 'Open block menu', exact: true }).boundingBox())!
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down()
      await page.mouse.move(handle.x + handle.width / 2 + 12, handle.y + handle.height / 2 - 12, { steps: 5 })
    } else {
      const line = source().locator('.cm-line').filter({ hasText: /^Markdown selected paragraph$/ })
      const box = (await line.boundingBox())!
      if (partial) await page.mouse.dblclick(box.x + 24, box.y + box.height / 2)
      else await source().getByRole('textbox', { name: text('Editor text'), exact: true }).press('Control+a')
      // Dismiss the maintained formatting tooltip while retaining the selection.
      // Its first-line fallback can otherwise cover this selected drag point.
      await source().getByRole('textbox', { name: text('Editor text'), exact: true }).press('Escape')
      await page.mouse.move(box.x + 24, box.y + box.height / 2); await page.mouse.down()
      await page.mouse.move(box.x + 36, box.y + box.height / 2 + 12, { steps: 5 })
    }
  }
  const over = async (path: string, copy = false) => {
    if (copy) await page.keyboard.down('Control')
    const box = (await row(path).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 14 })
    await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2)
  }
  const drop = async (path: string, copy = false) => {
    await over(path, copy)
    await expect(row(path)).toHaveAttribute('data-document-drop', copy ? 'copy' : 'move')
    await expect(page.getByRole('status').filter({ hasText: text(copy ? 'Copy blocks here' : 'Move blocks here') })).toBeVisible()
    await page.mouse.up(); if (copy) await page.keyboard.up('Control')
    return page.getByRole('dialog', { name: text(copy ? 'Copy blocks to document' : 'Move blocks to document'), exact: true })
  }
  try {
    await launch()
    for (const from of ['native', 'markdown'] as const) for (const to of ['native', 'markdown'] as const) for (const copy of [false, true]) {
      await test.step(`${from} to ${to}: ${copy ? 'copy' : 'move'}, preview and exact undo`, async () => {
        await open(from); await start(from)
        const destination = to === 'native' ? richTarget : mdTarget, dialog = await drop(destination, copy)
        await expect(dialog).toBeVisible()
        await expect(dialog.getByRole('region', { name: 'Destination document', exact: true })).toContainText(destination)
        await expect(dialog.getByRole('searchbox', { name: 'Destination document', exact: true })).toHaveCount(0)
        const apply = dialog.getByRole('button', { name: copy ? 'Copy blocks' : 'Move blocks', exact: true })
        await expect(apply).toBeEnabled()
        const inserted = dialog.getByRole('region', { name: 'Inserted content', exact: true })
        await expect(inserted).toContainText(from === 'native' ? 'Nested writing' : 'Markdown selected paragraph')
        await expect.poll(() => inserted.getByRole('img', { name: 'Dragged image', exact: true }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(100)
        await exact()
        if (from === 'native' && to === 'markdown' && !copy) {
          await page.screenshot({ path: join(evidence, '01-rich-markdown-preview.png') })
          await dialog.getByRole('button', { name: 'Change destination', exact: true }).click()
          const search = dialog.getByRole('searchbox', { name: 'Destination document', exact: true })
          await expect(search).toBeFocused(); await search.fill(target.title)
          await expect(apply).toBeDisabled()
          await dialog.getByRole('navigation', { name: 'Destination documents', exact: true }).getByRole('button').filter({ hasText: target.title }).click()
          await expect(apply).toBeEnabled(); await exact()
          await dialog.getByRole('button', { name: 'Cancel', exact: true }).click(); await exact()
          await expect(rich().locator('.bn-editor')).toBeFocused()
          await start(from); await drop(destination, copy); await expect(apply).toBeEnabled()
        }
        await apply.click(); await expect(dialog.getByRole('status').filter({ hasText: /^Transfer complete$/ })).toBeVisible()
        expect(await read(destination)).toContain(from === 'native' ? 'Nested writing' : 'Markdown selected paragraph')
        if (copy) expect(await read(from === 'native' ? richPath : mdPath)).toBe(originals.get(from === 'native' ? richPath : mdPath))
        else {
          expect(await read(from === 'native' ? richPath : mdPath)).not.toContain(from === 'native' ? 'Nested writing' : 'Markdown selected paragraph')
          expect(await read('Notes/references.md')).not.toBe(originals.get('Notes/references.md'))
        }
        await dialog.getByRole('button', { name: 'Undo transfer', exact: true }).click()
        await expect(dialog.getByRole('status').filter({ hasText: /^Transfer undone$/ })).toBeVisible(); await exact()
        await dialog.getByRole('button', { name: 'Redo transfer', exact: true }).click()
        await expect(dialog.getByRole('status').filter({ hasText: /^Transfer complete$/ })).toBeVisible()
        await dialog.getByRole('button', { name: 'Undo transfer', exact: true }).click()
        await expect(dialog.getByRole('status').filter({ hasText: /^Transfer undone$/ })).toBeVisible(); await exact()
        await dialog.getByRole('button', { name: 'Done', exact: true }).click()
      })
    }
    await test.step('compact navigation reveals a guarded drop destination without stealing the source selection', async () => {
      await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(760, 900) }))
      await expect(library()).not.toBeVisible()
      const toggle = page.getByRole('button', { name: text('Toggle document library'), exact: true })
      const reveal = async () => {
        const box = (await toggle.boundingBox())!
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 })
        await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2)
        await expect(library()).toBeVisible()
        await expect(library().getByRole('searchbox')).not.toBeFocused()
      }
      for (const format of ['native', 'markdown'] as const) {
        await open(format); await expect(library()).not.toBeVisible(); await start(format); await reveal()
        const destination = format === 'native' ? mdTarget : richTarget
        const dialog = await drop(destination)
        await expect(dialog).toBeVisible(); await expect(library()).not.toBeVisible(); await exact()
        const inserted = dialog.getByRole('region', { name: 'Inserted content', exact: true })
        await expect.poll(() => inserted.getByRole('img', { name: 'Dragged image', exact: true }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(100)
        await dialog.getByRole('button', { name: 'Move blocks', exact: true }).click()
        await expect(dialog.getByRole('status').filter({ hasText: /^Transfer complete$/ })).toBeVisible()
        expect(await read(destination)).toContain(format === 'native' ? 'Nested writing' : 'Markdown selected paragraph')
        await dialog.getByRole('button', { name: 'Undo transfer', exact: true }).click()
        await expect(dialog.getByRole('status').filter({ hasText: /^Transfer undone$/ })).toBeVisible(); await exact()
        await dialog.getByRole('button', { name: 'Done', exact: true }).click()
        await start(format); await reveal()
        if (format === 'markdown') await page.screenshot({ path: join(evidence, '04-compact-drag-library.png') })
        await page.keyboard.press('Escape'); await page.mouse.up()
        await expect(library()).not.toBeVisible(); await expect(dialog).toHaveCount(0); await exact()
      }
      // A matching MIME type alone does not authorize an outside drag.
      const outside = await page.evaluateHandle(() => { const value = new DataTransfer(); value.setData('application/x-rove-document-blocks', 'outside'); return value })
      try { await toggle.dispatchEvent('dragenter', { dataTransfer: outside }); await expect(library()).not.toBeVisible() } finally { await outside.dispose() }
      await app!.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1440, 1000)))
      await expect(library()).toBeVisible()
    })
    await test.step('partial Markdown selection discloses the whole paragraph and cancel or invalid drops never cut it', async () => {
      await open('markdown'); await start('markdown', true)
      const dialog = await drop(richTarget)
      await expect(dialog.getByRole('button', { name: 'Move blocks', exact: true })).toBeEnabled()
      await expect(dialog.getByRole('region', { name: 'Inserted content', exact: true })).toContainText('Markdown selected paragraph')
      await expect(dialog.getByRole('region', { name: 'Inserted content', exact: true })).not.toContainText('Markdown source')
      await page.screenshot({ path: join(evidence, '02-partial-markdown-preview.png') })
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click(); await exact()
      await expect(source().locator('.cm-content')).toBeFocused()
      await start('markdown', true); await over(mdPath)
      await expect(row(mdPath)).not.toHaveAttribute('data-document-drop', /.+/)
      await page.mouse.up(); await expect(dialog).toHaveCount(0); await exact()
    })
    await test.step('ordinary Markdown dragging within the editor keeps native selection, saving and undo', async () => {
      await open('markdown'); await start('markdown', true)
      const end = (await source().locator('.cm-line').last().boundingBox())!
      await page.mouse.move(end.x + 3, end.y + end.height / 2, { steps: 12 }); await page.mouse.move(end.x + 4, end.y + end.height / 2); await page.mouse.up()
      await expect.poll(() => read(mdPath)).not.toBe(originals.get(mdPath))
      await expect(page.getByRole('dialog', { name: 'Move blocks to document', exact: true })).toHaveCount(0)
      await source().getByRole('textbox', { name: 'Editor text', exact: true }).press('Control+z')
      await expect.poll(() => read(mdPath)).toBe(originals.get(mdPath)); await exact()
    })
    await test.step('live Markdown selections use the same complete-passage drop preview', async () => {
      await open('markdown'); await source().getByLabel('Markdown view', { exact: true }).selectOption('live')
      await start('markdown', true)
      const dialog = await drop(richTarget, true)
      await expect(dialog.getByRole('button', { name: 'Copy blocks', exact: true })).toBeEnabled()
      await expect(dialog.getByRole('region', { name: 'Inserted content', exact: true })).toContainText('Markdown selected paragraph')
      await exact(); await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      await expect(source().locator('.cm-content')).toBeFocused()
    })
    await test.step('module disable releases a cancelled conversion and fresh source surfaces can drag after re-enable', async () => {
      await open('markdown'); await start('markdown', true)
      const dialog = await drop(richTarget)
      await expect(dialog.getByRole('button', { name: 'Move blocks', exact: true })).toBeEnabled()
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      await selectModule(page, 'Text editor')
      await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
      await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await maximize()
      await open('markdown'); await start('markdown', true); await drop(richTarget)
      await expect(dialog.getByRole('button', { name: 'Move blocks', exact: true })).toBeEnabled()
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click(); await exact()
    })
    await test.step('a destination changed after preview cannot be overwritten', async () => {
      await open('native'); await start('native')
      const dialog = await drop(mdTarget)
      await expect(dialog.getByRole('button', { name: 'Move blocks', exact: true })).toBeEnabled()
      await writeFile(join(root, mdTarget), originals.get(mdTarget)! + '\nExternal writing\n')
      await dialog.getByRole('button', { name: 'Move blocks', exact: true }).click()
      await expect(dialog.getByRole('alert')).toBeVisible()
      expect(await read(mdTarget)).toContain('External writing'); expect(await read(richPath)).toBe(originals.get(richPath))
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      await writeFile(join(root, mdTarget), originals.get(mdTarget)!)
    })
    await test.step('a source changed during dragging is not removed and Escape cancels a valid drag', async () => {
      await open('native'); await start('native'); await over(mdTarget)
      await expect(row(mdTarget)).toHaveAttribute('data-document-drop', 'move')
      const changed = structuredClone(native); changed.blocks[0] = paragraph('keep', 'External source writing')
      await writeFile(join(root, richPath), JSON.stringify(changed))
      await expect(rich().locator('[data-id=keep] .bn-block-content').first()).toContainText('External source writing')
      await page.mouse.up()
      await expect(page.getByRole('dialog', { name: 'Move blocks to document', exact: true })).toHaveCount(0)
      expect(await read(richPath)).toContain('Nested writing'); expect(await read(mdTarget)).toBe(originals.get(mdTarget))
      await writeFile(join(root, richPath), originals.get(richPath)!)
      await expect(rich().locator('[data-id=keep] .bn-block-content').first()).toContainText('Keep this introduction.')
      await start('native'); await over(mdTarget); await expect(row(mdTarget)).toHaveAttribute('data-document-drop', 'move')
      await page.keyboard.press('Escape'); await page.mouse.up()
      await expect(page.getByRole('dialog', { name: 'Move blocks to document', exact: true })).toHaveCount(0); await exact()
    })
    await test.step('manual-save drafts refuse a library transfer without writing or losing undo', async () => {
      await open('markdown')
      const configure = async (enabled: boolean) => {
        await source().getByLabel('Editor actions', { exact: true }).click(); await source().getByRole('button', { name: 'Editor settings', exact: true }).click()
        const preferences = source().getByRole('complementary', { name: 'Editor settings', exact: true })
        await preferences.getByLabel('Automatically save workspace files', { exact: true }).setChecked(enabled)
        await preferences.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
        await expect(preferences.getByRole('status')).toHaveText('Editor preferences applied.')
        await preferences.getByRole('button', { name: 'Close editor panel', exact: true }).click()
      }
      await configure(false)
      const input = source().getByRole('textbox', { name: 'Editor text', exact: true })
      await input.press('Control+End'); await page.keyboard.insertText('Manual writing')
      await start('markdown'); await over(richTarget); await expect(row(richTarget)).toHaveAttribute('data-document-drop', 'move'); await page.mouse.up()
      const notice = source().getByRole('region', { name: 'Block drop', exact: true })
      await expect(notice.getByRole('alert')).toContainText('Save or resolve')
      await expect(page.getByRole('dialog', { name: 'Move blocks to document', exact: true })).toHaveCount(0)
      await exact(); await expect(input).toContainText('Manual writing')
      await notice.getByRole('button', { name: 'Dismiss transfer notice', exact: true }).click()
      await input.press('Control+z'); await expect(input).not.toContainText('Manual writing'); await exact()
      await configure(true)
    })
    await test.step('a completed library drop is readable after restart and undoable in Chinese light narrow presentation', async () => {
      await open('markdown'); await start('markdown')
      const dialog = await drop(richTarget)
      await expect(dialog.getByRole('button', { name: 'Move blocks', exact: true })).toBeEnabled()
      await dialog.getByRole('button', { name: 'Move blocks', exact: true }).click()
      await expect(dialog.getByRole('button', { name: 'Open destination', exact: true })).toBeVisible()
      await dialog.getByRole('button', { name: 'Open destination', exact: true }).click()
      await expect(rich().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(target.title)
      await app!.close(); app = undefined; await launch()
      await expect(rich().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(target.title)
      await expect.poll(() => rich().getByRole('img', { name: 'Dragged image', exact: true }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(100)
      const saved = JSON.parse(await readFile(settings, 'utf8'))
      await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
      await expect(rich()).toBeVisible()
      const win = await app!.browserWindow(page); await win.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 740) })
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
      await rich().getByLabel(text('Document actions'), { exact: true }).click()
      await rich().getByRole('button', { name: text('Block transfers'), exact: true }).click()
      const history = page.getByRole('dialog', { name: text('Block transfers'), exact: true })
      await history.getByRole('navigation', { name: text('Recent block transfers'), exact: true }).getByRole('button').filter({ hasText: text('Transfer complete') }).first().click()
      await expect(history.getByRole('button', { name: text('Undo transfer'), exact: true })).toBeInViewport()
      expect(await history.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      await page.screenshot({ path: join(evidence, '03-chinese-light-history.png') })
      await history.getByRole('button', { name: text('Undo transfer'), exact: true }).click()
      await expect(history.getByRole('button', { name: text('Redo transfer'), exact: true })).toBeVisible(); await exact()
      await history.getByRole('button', { name: text('Close'), exact: true }).click()
      await win.evaluate(win => win.setSize(1440, 1000)); await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1440)
      await expect.poll(() => rich().evaluate(node => node.clientWidth)).toBeGreaterThan(1000)
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      await open('native'); await start('native')
      const review = await drop(mdTarget)
      await expect(review.getByRole('button', { name: text('Move blocks'), exact: true })).toBeEnabled()
      await win.evaluate(win => win.setSize(520, 740)); await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
      await expect(review.getByRole('button', { name: text('Change destination'), exact: true })).toBeVisible()
      await expect(review.getByRole('button', { name: text('Move blocks'), exact: true })).toBeInViewport()
      await expect(review.getByRole('button', { name: text('Close block transfer'), exact: true })).toBeInViewport()
      expect(await review.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      await page.screenshot({ path: join(evidence, '04-chinese-light-drop-preview.png') })
      await review.getByRole('button', { name: text('Move blocks'), exact: true }).click()
      await expect(review.getByRole('status').filter({ hasText: text('Transfer complete') })).toBeVisible()
      await review.getByRole('button', { name: text('Undo transfer'), exact: true }).click()
      await expect(review.getByRole('status').filter({ hasText: text('Transfer undone') })).toBeVisible(); await exact()
      await review.getByRole('button', { name: text('Done'), exact: true }).click()
    })
    expect(errors).toEqual([]); succeeded = true
  } finally {
    await page?.keyboard.up('Control').catch(() => {}); await page?.mouse.up().catch(() => {})
    if (!succeeded) await page?.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {})
    await writeFile(join(evidence, 'drag-events.json'), JSON.stringify(await page?.evaluate(() => (globalThis as unknown as { dragEvidence: unknown[] }).dragEvidence).catch(() => []), null, 2))
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, succeeded, errors, pids, stderr }, null, 2))
    await app?.close().catch(() => {}); if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
