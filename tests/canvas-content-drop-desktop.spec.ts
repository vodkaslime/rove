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

test('actual cross-format canvas dragging retains pointer placement, local resources, exact undo and pane ownership', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-canvas-drop-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, evidence, join(root, 'Notes')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const image = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><rect width="100" height="60" fill="#5987b9"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(image).digest('hex') + '/sample.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), image)
  const note = (title: string, blocks: DocumentBlock[]): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
    createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: [], properties: {}, blocks })
  const native = note('Rich donor', [paragraph('intro', 'Keep the introduction.'), paragraph('simple', 'Drag this paragraph.'),
    { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', alt: 'Local sample', name: 'sample.svg', previewWidth: 100 } },
    { ...paragraph('lossy', 'Notice paragraph.'), type: 'callout', props: { tone: 'warning' } }, paragraph('end', 'Keep the ending.')])
  const target = note('Rich destination', [paragraph('before', 'Existing destination start.'), { ...paragraph('parent', 'Destination group.'), children: [paragraph('child', 'Nested destination.')] }, paragraph('after', 'Existing destination end.')])
  const empty = note('Empty destination', [])
  const columns = note('Columns destination', [{ id: 'columns', type: 'roveColumns', children: [{ id: 'left', type: 'roveColumn', children: [] }, { id: 'right', type: 'roveColumn', children: [paragraph('right-child', 'Retained right column.')] }] }])
  const nativePath = 'Notes/donor.rove.json', targetPath = 'Notes/target.rove.json', sourcePath = 'source.md', destinationPath = 'destination.md'
  const markdown = '\ufeff---\r\nkeep: true\r\n---\r\n\r\n# Markdown donor\r\n\r\nMarkdown **selected** paragraph. ^selected\r\n\r\n![Local sample](' + asset + ')\r\n\r\nFinal donor paragraph.\n'
  const destination = '\ufeff---\r\nkeep: destination\r\n---\r\n\r\n# Markdown destination\r\n\r\nDestination pivot.\n\nFinal destination.\r\n'
  const listPath = 'lists.md', lists = '\ufeff# List destination\r\n\r\n7. Ordered first\r\n8. Ordered pivot\r\n   - Nested first\r\n   - Nested last\r\n9. Ordered last\n\n- [x] Checked first\n- [ ] Checked last\n\n0. Zero first\n1. Zero last\n'
  const nestedPath = 'nested-source.md', nestedFragment = '  - Selected **item** ^nested-selected\r\n\r\n    ![Local sample][nested-asset]\r\n\r\n    ^nested-picture\r\n\r\n    - Nested child ^nested-child\r\n\r\n    [nested-asset]: ' + asset
  const nestedSource = '\ufeff---\r\nkeep: true\r\n---\r\n\r\n# Nested donor\r\n\r\n[Selected](#^nested-selected)\r\n\r\n- Outside ![Shared][nested-asset] ^nested-outside\r\n- Parent\r\n' + nestedFragment + '\r\n  - Keep sibling ^nested-keep\r\n- Tail\n\n^nested-list\n'
  const references = '[Rich passage](' + documentLink({ documentId: native.id, blockId: 'simple' }) + ')\n[Markdown passage](source.md#^selected)\n[Nested passage](nested-source.md#^nested-selected) [Nested child](nested-source.md#^nested-child) [Original list](nested-source.md#^nested-list)\n'
  const originals = new Map([[nativePath, JSON.stringify(native)], [targetPath, JSON.stringify(target)], ['Notes/empty.rove.json', JSON.stringify(empty)], ['Notes/columns.rove.json', JSON.stringify(columns)],
    [sourcePath, markdown], [destinationPath, destination], [listPath, lists], [nestedPath, nestedSource], ['references.md', references], [asset, image]])
  for (const [path, text] of originals) await writeFile(join(root, path), text)
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const exact = async () => { for (const [path, value] of originals) expect(await read(path), path).toBe(value) }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false, chinese = false
  const errors: string[] = [], pids: number[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const workspace = () => page.locator('[data-editor-toolbar]').locator('..')
  const pane = (slot: number) => workspace().getByRole('group', { name: t(slot === 0 ? 'First editor pane' : 'Second editor pane'), exact: true })
  const notice = () => workspace().getByRole('region', { name: t('Block drop'), exact: true })
  const action = async (name: keyof typeof en) => {
    const direct = workspace().getByRole('button', { name: t(name), exact: true }).first()
    if (await direct.isVisible()) { await direct.click(); return }
    const source = workspace().getByLabel(t('Editor actions'), { exact: true }), rich = workspace().getByLabel(t('Document actions'), { exact: true })
    const menu = await source.isVisible() ? source : rich
    await menu.click(); await menu.locator('..').getByRole('button', { name: t(name), exact: true }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!)
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.count() && await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    first = false
  }
  const open = async (slot: number, title: string, source = false) => {
    const view = pane(slot).locator('.cm-content, .bn-editor').first()
    if (slot > 0) await expect(pane(slot)).toBeVisible()
    if (await view.count()) {
      if (await pane(slot).locator('.cm-content').count()) await view.click({ position: { x: 4, y: 4 } })
      else await view.focus()
      await expect(pane(slot)).toHaveAttribute('data-active', 'true')
    }
    await workspace().getByRole('button', { name: t('Switch document'), exact: true }).first().click()
    const picker = page.getByRole('dialog', { name: t('Switch document'), exact: true })
    await picker.getByRole('combobox').fill(title); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
    if (source) { await expect(pane(slot).locator('.cm-content')).toContainText(title); await pane(slot).getByLabel(t('Markdown view'), { exact: true }).selectOption('source') }
    else await expect(pane(slot).getByRole('textbox', { name: t('Document title'), exact: true })).toHaveValue(title)
  }
  const startNative = async (slot: number, id: string) => {
    await pane(slot).locator(`[data-id="${id}"] .bn-block-content`).first().hover()
    const box = (await page.getByRole('button', { name: chinese ? blockZh.side_menu.drag_handle_label : 'Open block menu', exact: true }).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2 - 12, { steps: 5 })
  }
  const startMarkdown = async (slot: number, whole = false, partial = false) => {
    const line = pane(slot).locator('.cm-line').filter({ hasText: /^Markdown \*\*selected\*\* paragraph/ }), box = (await line.boundingBox())!
    if (whole) await pane(slot).locator('.cm-content').press('Control+a')
    else if (partial) await page.mouse.dblclick(box.x + 26, box.y + box.height / 2)
    else { await page.mouse.click(box.x + 26, box.y + box.height / 2); await page.keyboard.press('Home'); await page.keyboard.press('Shift+End') }
    await page.mouse.move(box.x + 26, box.y + box.height / 2); await page.mouse.down()
    await page.mouse.move(box.x + 38, box.y + box.height / 2 + 12, { steps: 5 })
  }
  const startNested = async (slot: number, partial = false) => {
    const line = pane(slot).locator('.cm-line').filter({ hasText: /^\s*- Selected \*\*item\*\*/ })
    await line.scrollIntoViewIfNeeded()
    let box = (await line.boundingBox())!
    if (partial) await page.mouse.dblclick(box.x + 85, box.y + box.height / 2)
    else {
      await page.mouse.click(box.x + 85, box.y + box.height / 2); await page.keyboard.press('Home')
      // Shift-select to the next item's beginning. Visual-line End would stop
      // halfway through the wrapped resource definition on compact panes.
      const next = pane(slot).locator('.cm-line').filter({ hasText: /^\s*- Keep sibling/ })
      await next.scrollIntoViewIfNeeded()
      await next.click({ position: { x: 0, y: 2 }, modifiers: ['Shift'] })
      const selected = await page.evaluate(() => window.getSelection()?.toString() ?? '')
      expect(selected).toContain('[nested-asset]: ' + asset); expect(selected).not.toContain('Keep sibling')
    }
    await line.scrollIntoViewIfNeeded(); box = (await line.boundingBox())!
    await page.mouse.move(box.x + 85, box.y + box.height / 2); await page.mouse.down()
    await page.mouse.move(box.x + 97, box.y + box.height / 2 + 12, { steps: 5 })
  }
  const over = async (slot: number, format: 'native' | 'markdown', id: string, copy = false, after = false) => {
    if (copy) await page.keyboard.down('Control')
    const element = format === 'native' ? pane(slot).locator(`[data-id="${id}"] .bn-block-content`).first() : pane(slot).locator('.cm-line').filter({ hasText: id }).first()
    const box = (await element.boundingBox())!, y = after ? box.y + box.height - 2 : box.y + 2
    await page.mouse.move(box.x + box.width / 2, y, { steps: 14 }); await page.mouse.move(box.x + box.width / 2 + 1, y)
  }
  const drop = async (slot: number, format: 'native' | 'markdown', id: string, copy = false, after = false) => {
    await over(slot, format, id, copy, after)
    const marker = page.getByRole('status').filter({ hasText: t(copy ? 'Copy blocks here' : 'Move blocks here') })
    await expect(marker).toHaveCount(1); await expect(marker).toBeVisible()
    await page.mouse.up(); if (copy) await page.keyboard.up('Control')
  }
  const undo = async () => { await notice().getByRole('button', { name: t('Undo transfer'), exact: true }).click(); await expect(notice().getByRole('status')).toHaveText(t('Transfer undone')); await exact() }
  try {
    await launch(); await open(0, native.title)
    if (await workspace().getByRole('button', { name: t('Toggle document library'), exact: true }).getAttribute('aria-expanded') === 'true') await workspace().getByRole('button', { name: t('Toggle document library'), exact: true }).click()
    await action('Split editor'); await open(1, 'Markdown destination', true)
    for (const copy of [false, true]) await test.step(`native paragraph to Markdown ${copy ? 'copy after' : 'move before'} without a dialog`, async () => {
      await startNative(0, 'simple'); await drop(1, 'markdown', 'Destination pivot.', copy, copy)
      await expect(notice().getByRole('status')).toHaveText(t('Transfer complete')); await expect(page.getByRole('dialog')).toHaveCount(0)
      const output = await read(destinationPath)
      expect(output.startsWith('\ufeff---\r\nkeep: destination\r\n---\r\n')).toBe(true)
      expect(output.indexOf('Drag this paragraph.') < output.indexOf('Destination pivot.')).toBe(!copy)
      expect((await read(nativePath)).includes('Drag this paragraph.')).toBe(copy)
      if (!copy) expect(await read('references.md')).toContain('destination.md')
      await expect(pane(1).locator('.cm-content')).toBeFocused()
      await expect(page.getByRole('button', { name: 'Image details', exact: true })).not.toBeVisible()
      await page.screenshot({ path: join(evidence, `01-native-markdown-${copy ? 'copy' : 'move'}.png`) })
      await pane(1).locator('.cm-content').press('Control+End'); await page.keyboard.insertText('Temporary typing')
      await expect.poll(() => read(destinationPath)).toContain('Temporary typing')
      await page.keyboard.press('Control+z'); await expect.poll(() => read(destinationPath)).not.toContain('Temporary typing')
      await notice().getByRole('button', { name: t('Dismiss transfer notice'), exact: true }).click()
      if (copy) await action('Undo'); else await pane(1).locator('.cm-content').press('Control+z')
      await expect(notice().getByRole('status')).toHaveText(t('Transfer undone')); await exact()
      await pane(1).locator('.cm-content').press('Control+Shift+z'); await expect(notice().getByRole('status')).toHaveText(t('Transfer complete')); await undo()
    })
    await test.step('a local image remains decoded and owned by its original attachment after a direct drop', async () => {
      await startNative(0, 'picture'); await drop(1, 'markdown', 'Destination pivot.', true)
      await expect(notice().getByRole('status')).toHaveText(t('Transfer complete'))
      await pane(1).getByLabel(t('Markdown view'), { exact: true }).selectOption('live')
      await expect.poll(() => pane(1).getByRole('img', { name: 'Local sample', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(100)
      expect(await read(asset)).toBe(image); await undo(); await pane(1).getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
    })
    await test.step('actual drops enter ordered and nested Markdown list items with complete exact-file undo', async () => {
      await open(1, 'List destination', true)
      for (const [label, after, copy, marker] of [
        ['Ordered first', false, true, '7.'], ['Ordered pivot', false, false, '8.'], ['Ordered last', true, true, '10.'],
        ['Nested first', false, true, '   -'], ['Nested last', false, false, '   -'], ['Nested first', true, true, '   -'],
        ['Checked last', false, true, '- [ ]'], ['Zero first', false, true, '0.'],
      ] as const) {
        await startNative(0, 'simple'); await drop(1, 'markdown', label, copy, after)
        await expect(notice().getByRole('status')).toHaveText(t('Transfer complete')); await expect(page.getByRole('dialog')).toHaveCount(0)
        const text = await read(listPath)
        expect(text.indexOf('Drag this paragraph.') < text.indexOf(label)).toBe(!after)
        expect(text).toContain(marker + ' Drag this paragraph.')
        await undo()
      }
      await startNative(0, 'picture'); await drop(1, 'markdown', 'Nested last')
      await expect(notice().getByRole('status')).toHaveText(t('Transfer complete'))
      expect(await read(listPath)).toContain('   - ![Local sample]')
      await pane(1).getByLabel(t('Markdown view'), { exact: true }).selectOption('live')
      await expect.poll(() => pane(1).getByRole('img', { name: 'Local sample', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(100)
      await page.screenshot({ path: join(evidence, '05-list-media.png') }); await undo()
      await pane(1).getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
      await startNative(0, 'lossy'); await drop(1, 'markdown', 'Ordered pivot')
      let dialog = page.getByRole('dialog', { name: t('Move blocks to document'), exact: true })
      const preview = () => dialog.getByRole('region', { name: t('Destination preview'), exact: true })
      await expect(dialog.getByRole('button', { name: t('Move blocks'), exact: true })).toBeEnabled()
      await expect(preview().getByRole('region', { name: t('Preceding content'), exact: true })).toContainText('Ordered first')
      await expect(preview().getByRole('region', { name: t('Following content'), exact: true })).toContainText('Ordered pivot')
      await expect(preview().getByRole('region', { name: t('Preceding content'), exact: true }).locator('[data-content-type=numberedListItem]').first()).toHaveAttribute('data-index', '7')
      await expect(preview().getByRole('region', { name: t('Following content'), exact: true }).locator('[data-content-type=numberedListItem]').first()).toHaveAttribute('data-index', '9')
      const picker = dialog.getByRole('region', { name: t('Destination passages'), exact: true })
      await picker.getByRole('searchbox', { name: t('Search destination content'), exact: true }).fill('Nested last')
      await picker.getByRole('button', { name: 'Nested last', exact: true }).focus(); await page.keyboard.press('Enter')
      await expect(preview().getByRole('region', { name: t('Preceding content'), exact: true })).toContainText('Nested first')
      await expect(preview().getByRole('region', { name: t('Following content'), exact: true })).toContainText('Nested last')
      await page.screenshot({ path: join(evidence, '04-list-transfer-context.png') }); await exact()
      await writeFile(join(root, listPath), lists + '\nOutside destination edit.\n')
      await dialog.getByRole('button', { name: t('Move blocks'), exact: true }).click(); await expect(dialog.getByRole('alert')).toBeVisible()
      expect(await read(nativePath)).toBe(originals.get(nativePath)); expect(await read(listPath)).toContain('Outside destination edit.')
      await dialog.getByRole('button', { name: t('Close block transfer'), exact: true }).click()
      await expect(pane(1).locator('.cm-content')).toContainText('Outside destination edit.')
      await writeFile(join(root, listPath), lists); await expect(pane(1).locator('.cm-content')).not.toContainText('Outside destination edit.')
      await startNative(0, 'lossy'); await drop(1, 'markdown', 'Nested last')
      dialog = page.getByRole('dialog', { name: t('Move blocks to document'), exact: true })
      await dialog.getByRole('button', { name: t('Move blocks'), exact: true }).click(); await expect(dialog).toContainText(t('Transfer complete'))
      expect(await read(listPath)).toContain('Notice paragraph.')
      await dialog.getByRole('button', { name: t('Undo transfer'), exact: true }).click(); await expect(dialog).toContainText(t('Transfer undone')); await exact()
      await dialog.getByRole('button', { name: t('Close block transfer'), exact: true }).click()
      await startNative(0, 'lossy'); await drop(1, 'markdown', 'Zero last', true)
      dialog = page.getByRole('dialog', { name: t('Copy blocks to document'), exact: true })
      await expect(dialog.getByRole('button', { name: t('Copy blocks'), exact: true })).toBeEnabled()
      await expect(preview().getByRole('region', { name: t('Preceding content'), exact: true }).locator('[data-content-type=numberedListItem]').first()).toHaveAttribute('data-index', '0')
      await expect(preview().getByRole('region', { name: t('Inserted content'), exact: true }).locator('[data-content-type=numberedListItem]').first()).toHaveAttribute('data-index', '1')
      await expect(preview().getByRole('region', { name: t('Following content'), exact: true }).locator('[data-content-type=numberedListItem]').first()).toHaveAttribute('data-index', '2')
      await page.screenshot({ path: join(evidence, '07-zero-list-context.png') })
      await dialog.getByRole('button', { name: t('Copy blocks'), exact: true }).click(); await expect(dialog).toContainText(t('Transfer complete'))
      expect(await read(nativePath)).toBe(originals.get(nativePath)); expect(await read(listPath)).toContain('Notice paragraph.')
      await dialog.getByRole('button', { name: t('Undo transfer'), exact: true }).click(); await expect(dialog).toContainText(t('Transfer undone')); await exact()
      await dialog.getByRole('button', { name: t('Close block transfer'), exact: true }).click()
      await open(0, 'Markdown donor', true)
      await startMarkdown(0, true); await drop(1, 'markdown', 'Nested last')
      await expect(notice().getByRole('status')).toHaveText(t('Transfer complete'))
      const text = await read(listPath)
      expect(text).toContain('   - # Markdown donor'); expect(text).toContain('   - ![Local sample]')
      expect(await read('references.md')).toContain('lists.md'); expect(await read(sourcePath)).toContain('keep: true')
      expect(await read(sourcePath)).not.toContain('Markdown **selected**'); await undo()
      await open(0, native.title); await open(1, 'Markdown destination', true)
    })
    await test.step('individual nested source items move and copy to Markdown and native panes with shared media, links and exact undo', async () => {
      await open(0, 'Nested donor', true)
      for (const format of ['markdown', 'native'] as const) for (const copy of [false, true]) {
        await open(1, format === 'markdown' ? 'List destination' : target.title, format === 'markdown')
        await startNested(0); await drop(1, format, format === 'markdown' ? 'Nested last' : 'child', copy)
        await expect(notice().getByRole('status')).toHaveText(t('Transfer complete')); await expect(page.getByRole('dialog')).toHaveCount(0)
        const saved = await read(nestedPath), destination = await read(format === 'markdown' ? listPath : targetPath)
        expect(saved.includes('Selected **item**')).toBe(copy)
        expect(saved).toContain('Keep sibling ^nested-keep'); expect(saved).toContain('^nested-list')
        expect(saved.startsWith('\ufeff---\r\nkeep: true\r\n---\r\n')).toBe(true)
        expect(destination).toContain('Nested child'); expect(destination).not.toContain('Keep sibling')
        if (!copy) { expect(await read('references.md')).not.toContain('(nested-source.md#^nested-selected)'); expect(await read('references.md')).toContain('(nested-source.md#^nested-list)') }
        await pane(0).getByLabel(t('Markdown view'), { exact: true }).selectOption('live'); await pane(0).locator('.cm-content').press('Control+Home')
        await expect.poll(() => pane(0).getByRole('img', { name: 'Shared', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(100)
        if (format === 'markdown') await pane(1).getByLabel(t('Markdown view'), { exact: true }).selectOption('live')
        await expect.poll(() => pane(1).getByRole('img', { name: 'Local sample', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(100)
        await page.screenshot({ path: join(evidence, `08-nested-source-${format}-${copy ? 'copy' : 'move'}.png`) })
        await undo(); await pane(0).getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
      }
      await startNested(0, true); await drop(1, 'native', 'child')
      const dialog = page.getByRole('dialog', { name: t('Move blocks to document'), exact: true })
      await expect(dialog.getByRole('button', { name: t('Move blocks'), exact: true })).toBeEnabled()
      await dialog.getByText(t('Preview selected content'), { exact: true }).click()
      await expect(dialog).toContainText('Nested child'); await expect(dialog).not.toContainText('Keep sibling')
      await exact(); await dialog.getByRole('button', { name: t('Cancel'), exact: true }).click(); await exact()
      // Native navigation reuses an existing native companion. Restore the
      // source destination first so the next native opening uses the left pane.
      await open(1, 'Markdown destination', true); await open(0, native.title)
    })
    await test.step('lossy content reviews the actual pointer position and cancellation preserves both files', async () => {
      await startNative(0, 'lossy'); await drop(1, 'markdown', 'Destination pivot.')
      const dialog = page.getByRole('dialog', { name: t('Move blocks to document'), exact: true })
      await expect(dialog).toBeVisible(); await expect(dialog.getByLabel(t('Insert at'), { exact: true })).toHaveValue('before')
      await expect(dialog.getByRole('status').filter({ hasText: 'Before:' })).toContainText('Destination pivot.')
      await exact(); await dialog.getByRole('button', { name: t('Cancel'), exact: true }).click(); await exact()
    })
    await open(0, target.title); await open(1, 'Markdown donor', true)
    for (const copy of [false, true]) await test.step(`Markdown selection to native ${copy ? 'copy in nested group' : 'move before block'}`, async () => {
      await startMarkdown(1); await drop(0, 'native', copy ? 'child' : 'after', copy)
      await expect(notice().getByRole('status')).toHaveText(t('Transfer complete'))
      const changed = JSON.parse(await read(targetPath)) as NoteDocument
      expect(JSON.stringify(copy ? changed.blocks[1]!.children : changed.blocks.at(-2))).toContain('selected')
      expect((await read(sourcePath)).includes('Markdown **selected** paragraph.')).toBe(copy)
      await expect(pane(0).locator('.bn-editor')).toBeFocused(); await undo()
    })
    await test.step('Markdown rich media can move into an empty native document with retained frontmatter and exact undo', async () => {
      await open(0, empty.title); await startMarkdown(1, true)
      const box = (await pane(0).locator('.bn-editor').boundingBox())!
      await page.mouse.move(box.x + 60, box.y + 10, { steps: 12 }); await page.mouse.move(box.x + 61, box.y + 10); await page.mouse.up()
      await expect(notice().getByRole('status')).toHaveText(t('Transfer complete'))
      await expect.poll(() => pane(0).getByRole('img', { name: 'Local sample', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(100)
      expect(await read(sourcePath)).toContain('keep: true'); await undo()
    })
    await test.step('an empty column retains its captured insertion position through expanded-selection review', async () => {
      await open(0, columns.title); await startMarkdown(1, false, true)
      const box = (await pane(0).locator('[data-id="left"]').first().boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 14 }); await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2)
      await expect(page.getByRole('status').filter({ hasText: t('Move blocks here') })).toHaveCount(1); await page.mouse.up()
      const dialog = page.getByRole('dialog', { name: t('Move blocks to document'), exact: true })
      await expect(dialog.getByLabel(t('Insert at'), { exact: true })).toHaveValue('inside')
      await expect(dialog.getByRole('button', { name: t('Move blocks'), exact: true })).toBeEnabled(); await exact()
      await dialog.getByRole('button', { name: t('Move blocks'), exact: true }).click()
      await expect(dialog.getByRole('status').filter({ hasText: /^Transfer complete$/ })).toBeVisible()
      const changed = JSON.parse(await read('Notes/columns.rove.json')) as NoteDocument
      expect(JSON.stringify(changed.blocks[0]!.children![0]!.children)).toContain('selected')
      expect(changed.blocks[0]!.children![1]).toEqual(columns.blocks[0]!.children![1])
      await dialog.getByRole('button', { name: t('Undo transfer'), exact: true }).click(); await expect(dialog.getByRole('status').filter({ hasText: /^Transfer undone$/ })).toBeVisible(); await exact()
      await dialog.getByRole('button', { name: t('Done'), exact: true }).click()
    })
    await open(0, 'Markdown destination', true)
    await test.step('separate Markdown panes retain their own selections, exact raw offsets and one transfer marker', async () => {
      await startMarkdown(1); await drop(0, 'markdown', 'Destination pivot.')
      await expect(notice().getByRole('status')).toHaveText(t('Transfer complete'))
      const changed = await read(destinationPath)
      expect(changed.indexOf('Markdown **selected** paragraph.') < changed.indexOf('Destination pivot.')).toBe(true)
      expect(changed).toContain('Final destination.\r\n'); await page.screenshot({ path: join(evidence, '02-markdown-panes.png') })
      await undo()
    })
    await test.step('partial text selections disclose their complete block before any cross-file move', async () => {
      await startMarkdown(1, false, true); await drop(0, 'markdown', 'Destination pivot.')
      const dialog = page.getByRole('dialog', { name: t('Move blocks to document'), exact: true })
      await expect(dialog).toContainText(t('The selection expands to complete Markdown blocks. Review the included content before transferring.'))
      await expect(dialog.getByRole('button', { name: t('Move blocks'), exact: true })).toBeEnabled()
      await exact(); await dialog.getByRole('button', { name: t('Cancel'), exact: true }).click(); await exact()
    })
    await test.step('read-only targets and Escape never delete the original selection', async () => {
      await pane(0).getByLabel(t('Markdown view'), { exact: true }).selectOption('reading')
      await startMarkdown(1); await over(0, 'markdown', 'Destination pivot.')
      await expect(page.getByRole('status').filter({ hasText: t('Move blocks here') })).toHaveCount(0)
      await page.mouse.up(); await exact()
      await pane(0).getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
      await startMarkdown(1); await over(0, 'markdown', 'Destination pivot.'); await page.keyboard.press('Escape'); await page.mouse.up(); await exact()
    })
    await test.step('manual drafts on either side are retained and an outside edit invalidates a live drag', async () => {
      const autosave = async (enabled: boolean) => {
        await pane(0).locator('.cm-content').focus(); await action('Editor settings')
        const preferences = workspace().getByRole('complementary', { name: t('Editor settings'), exact: true })
        await preferences.getByLabel(t('Automatically save workspace files'), { exact: true }).setChecked(enabled)
        await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
        await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
      }
      await autosave(false)
      for (const index of [0, 1]) {
        await pane(index).locator('.cm-content').press('Control+End'); await page.keyboard.insertText('Manual retained draft.')
        await startMarkdown(1); await drop(0, 'markdown', 'Destination pivot.')
        await expect(notice().getByRole('alert')).toBeVisible(); await exact()
        await expect(pane(index).locator('.cm-content')).toContainText('Manual retained draft.')
        await pane(index).locator('.cm-content').press('Control+z'); await expect(pane(index).locator('.cm-content')).not.toContainText('Manual retained draft.')
      }
      await autosave(true)
      await startMarkdown(1); await over(0, 'markdown', 'Destination pivot.')
      await writeFile(join(root, sourcePath), markdown + 'Outside edit during drag.\n')
      await expect(pane(1).locator('.cm-content')).toContainText('Outside edit during drag.')
      await over(0, 'markdown', 'Destination pivot.'); await expect(page.getByRole('status').filter({ hasText: t('Move blocks here') })).toHaveCount(0); await page.mouse.up()
      expect(await read(destinationPath)).toBe(destination); expect(await read(sourcePath)).toBe(markdown + 'Outside edit during drag.\n')
      await writeFile(join(root, sourcePath), markdown); await expect(pane(1).locator('.cm-content')).not.toContainText('Outside edit during drag.'); await exact()
    })
    await test.step('module and application restart retain accepted content and durable undo', async () => {
      await open(0, 'List destination', true); await open(1, 'Nested donor', true)
      await startNested(1); await drop(0, 'markdown', 'Nested last'); await expect(notice().getByRole('status')).toHaveText(t('Transfer complete'))
      await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await expect(pane(0).locator('.cm-content')).toContainText('Selected')
      await app!.close(); app = undefined; await launch()
      await expect(pane(0).locator('.cm-content')).toContainText('Selected')
      await action('Block transfers')
      const history = page.getByRole('dialog', { name: t('Block transfers'), exact: true })
      await history.getByRole('navigation', { name: t('Recent block transfers'), exact: true }).getByRole('button').first().click()
      await history.getByRole('button', { name: t('Undo transfer'), exact: true }).click(); await expect(history.getByRole('navigation', { name: t('Recent block transfers'), exact: true }).getByRole('button').first()).toContainText(t('Transfer undone')); await exact()
      await history.getByRole('button', { name: t('Close'), exact: true }).click()
      await open(0, 'Markdown destination', true); await open(1, 'Markdown donor', true)
    })
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    const window = await app!.browserWindow(page)
    await window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(620, 900) })
    await startMarkdown(1); await drop(0, 'markdown', 'Destination pivot.', true)
    await expect(notice().getByRole('status')).toHaveText(t('Transfer complete'))
    await page.screenshot({ path: join(evidence, '03-chinese-stacked.png') }); await undo()
    await open(0, 'List destination', true)
    await startMarkdown(1, false, true); await drop(0, 'markdown', 'Nested last', true)
    const review = page.getByRole('dialog', { name: t('Copy blocks to document'), exact: true })
    await expect(review.getByRole('button', { name: t('Copy blocks'), exact: true })).toBeEnabled()
    await expect(review.getByRole('region', { name: t('Following content'), exact: true })).toContainText('Nested last')
    await page.screenshot({ path: join(evidence, '06-list-chinese-review.png') })
    await review.getByRole('button', { name: t('Copy blocks'), exact: true }).click(); await expect(review).toContainText(t('Transfer complete'))
    await review.getByRole('button', { name: t('Undo transfer'), exact: true }).click(); await expect(review).toContainText(t('Transfer undone')); await exact()
    await review.getByRole('button', { name: t('Close block transfer'), exact: true }).click()
    await open(1, 'Nested donor', true); await startNested(1, true); await drop(0, 'markdown', 'Nested last', true)
    const nestedReview = page.getByRole('dialog', { name: t('Copy blocks to document'), exact: true })
    await expect(nestedReview.getByRole('button', { name: t('Copy blocks'), exact: true })).toBeEnabled()
    await expect(nestedReview.getByRole('region', { name: t('Inserted content'), exact: true })).toContainText('Nested child')
    await page.screenshot({ path: join(evidence, '09-nested-source-chinese.png') })
    await nestedReview.getByRole('button', { name: t('Copy blocks'), exact: true }).click(); await expect(nestedReview).toContainText(t('Transfer complete'))
    await nestedReview.getByRole('button', { name: t('Undo transfer'), exact: true }).click(); await expect(nestedReview).toContainText(t('Transfer undone')); await exact()
    await nestedReview.getByRole('button', { name: t('Close block transfer'), exact: true }).click()
    expect(errors).toEqual([]); succeeded = true
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')); await writeFile(join(evidence, 'final.html'), await page.content().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, succeeded, errors }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
