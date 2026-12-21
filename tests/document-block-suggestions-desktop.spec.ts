import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const blockEn = createRequire(resolve('packages/editor/package.json'))('@blocknote/core/locales').en
test('rich block suggestions preserve private media, survive restart, accept in another Client, undo and handle nontext deletion', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-block-suggestions-')), evidence = test.info().outputPath('evidence')
  await mkdir(join(root, 'Notes')); await mkdir(evidence, { recursive: true })
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#5692ee"/></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(svg).digest('hex') + '/original.svg'
  await mkdir(join(root, asset, '..'), { recursive: true }); await writeFile(join(root, asset), svg)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64')
  const text = (text: string) => [{ type: 'text', text, styles: {} }]
  const path = join(root, 'Notes/suggestions.rove.json'), at = '2026-12-15T01:00:00.000Z'
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Rich suggestions', createdAt: at, updatedAt: at, tags: ['review'], properties: { preserved: { exact: true } },
    blocks: [{ id: 'group', type: 'paragraph', content: text('Original section'), children: [
      { id: 'list', type: 'bulletListItem', content: text('Original list item'), children: [{ id: 'nested', type: 'numberedListItem', content: text('Nested item') }] },
      { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [text('Name'), text('Value')] }, { cells: [text('Original cell'), text('Keep cell')] }] } },
      { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', alt: 'Original media', previewWidth: 80 } },
      { id: 'new-image', type: 'image', props: { url: '' } },
      { id: 'opaque', type: 'provider.unavailable', props: { exact: [1, true, null] }, payload: { source: '保留 🚀' } } as never,
    ] }, { id: 'after', type: 'paragraph', content: text('Outside the suggestion') }] }
  await writeFile(path, JSON.stringify(original))
  let profile = join(root, '.profile-a'), app: ElectronApplication | undefined, page!: Page, succeeded = false
  const errors: string[] = [], read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const shell = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const primary = () => shell().locator('[data-document-editor]').first()
  const panel = () => shell().getByRole('complementary', { name: 'Document comments', exact: true })
  const proposed = () => panel().locator('[data-suggestion-editor]')
  const show = async () => { if (!await panel().isVisible()) await shell().getByRole('button', { name: 'Document comments', exact: true }).click() }
  const stop = async () => { await app!.close(); app = undefined }
  const launch = async (fresh = false) => {
    await mkdir(profile, { recursive: true }); const settings = join(profile, 'settings.json')
    if (fresh) await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (fresh) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true })
    if (await enable.isVisible()) await enable.click({ timeout: 1500 }).catch(async error => {
      // Saved module activation can complete between observing Enable and clicking.
      if (!await page.getByRole('button', { name: 'Open view', exact: true }).isEnabled()) throw error
    })
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Document editor', exact: true })).toBeVisible()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.count()) await maximize.click()
  }
  const suggest = async (id: string) => {
    if (await panel().isVisible()) await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    const block = primary().locator(`[data-id="${id}"]`).first(), text = block.locator('.bn-inline-content').first()
    await (await text.count() ? text : block).hover()
    await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Suggest block changes', exact: true }).click()
    await expect(proposed()).toBeVisible()
  }
  try {
    await launch(true); await suggest('group')
    await expect(panel().getByRole('button', { name: 'Post suggestion', exact: true })).toBeDisabled()
    await proposed().locator('[data-id="group"] .bn-inline-content').first().fill('Suggested section')
    await proposed().locator('[data-id="list"] .bn-inline-content').first().fill('Revised list item')
    await proposed().getByRole('cell', { name: 'Original cell', exact: true }).click()
    await page.keyboard.press('Home'); await page.keyboard.press('Shift+End'); await page.keyboard.insertText('Revised cell')
    await page.keyboard.press('Control+z'); await expect(proposed().getByRole('cell', { name: 'Original cell', exact: true })).toBeVisible()
    await page.keyboard.press('Control+Shift+z'); await expect(proposed().getByRole('cell', { name: 'Revised cell', exact: true })).toBeVisible()
    const fromCell = proposed().getByRole('cell', { name: 'Revised cell', exact: true }), toCell = proposed().getByRole('cell', { name: 'Keep cell', exact: true })
    const fromBox = (await fromCell.boundingBox())!, toBox = (await toCell.boundingBox())!
    await page.mouse.move(fromBox.x + 14, fromBox.y + fromBox.height / 2); await page.mouse.down()
    await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 12 }); await page.mouse.up()
    await expect(proposed().locator('.selectedCell')).toHaveCount(2)
    await page.getByRole('button', { name: blockEn.formatting_toolbar.table_cell_merge.tooltip, exact: true }).click()
    await expect(proposed().locator('table [colspan="2"]')).toHaveCount(1)
    await proposed().locator('.bn-editor').press('Control+z'); await expect(proposed().locator('table [colspan="2"]')).toHaveCount(0)
    await proposed().locator('.bn-editor').press('Control+Shift+z'); await expect(proposed().locator('table [colspan="2"]')).toHaveCount(1)
    await proposed().locator('[data-id="new-image"]').getByText('Add image', { exact: true }).click()
    await page.locator('.bn-panel input[type=file]').setInputFiles({ name: 'suggested.png', mimeType: 'image/png', buffer: png })
    await expect.poll(() => proposed().locator('[data-id="new-image"] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(1)
    await expect(panel()).toContainText('Comment draft saved on this device.')
    expect((await read()).blocks).toEqual(original.blocks); expect((await read()).comments).toBeUndefined()
    // Hiding the discussion keeps the proposal editor alive, then a process
    // restart restores the same proposal from original local recovery.
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click(); await show()
    await expect(proposed()).toContainText('Suggested section')
    const dimensions = await panel().evaluate(node => ({ width: node.clientWidth, scroll: node.scrollWidth, overflow: [...node.querySelectorAll('*')].flatMap(child => {
      const rect = child.getBoundingClientRect(); return rect.width && rect.right > node.getBoundingClientRect().right + 1 ? [{ tag: child.tagName, class: child.className, width: rect.width, right: rect.right }] : []
    }) }))
    await writeFile(join(evidence, 'private-panel-size.json'), JSON.stringify(dimensions, null, 2))
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width + 1)
    await page.screenshot({ path: join(evidence, '01-private-rich-draft.png') })
    await stop(); await launch(); await show()
    await expect(proposed()).toContainText('Revised list item'); await expect(proposed()).toContainText('Revised cell')
    await expect.poll(() => proposed().locator('[data-id="new-image"] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(1)
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys((await read()).comments ?? {}).length).toBe(1)
    const posted = await read(), threadId = Object.keys(posted.comments!)[0]!, commentId = posted.comments![threadId]!.initialCommentId!
    const value = posted.comments![threadId]!.comments[commentId]!.blockSuggestion!
    expect(posted.blocks).toEqual(original.blocks)
    expect(value.blocks[0]!.children!.find(block => block.id === 'opaque')).toEqual(original.blocks[0]!.children!.find(block => block.id === 'opaque'))
    const imported = value.blocks[0]!.children!.find(block => block.id === 'new-image')!.props!.url as string
    const importedPath = decodeURIComponent(imported.slice('rove-asset:'.length).split('#')[0]!)
    expect(await readFile(join(root, importedPath))).toEqual(png)
    await stop(); profile = join(root, '.profile-b'); await launch(true); await show()
    const review = () => panel().getByRole('region', { name: 'Suggested block changes', exact: true })
    await expect(review()).toContainText('Revised cell')
    await review().getByText('Before', { exact: true }).click(); await expect(review()).toContainText('Original list item')
    await page.screenshot({ path: join(evidence, '02-independent-rich-review.png') })
    await review().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect.poll(async () => (await read()).comments![threadId]!.comments[commentId]!.blockSuggestion!.decision?.accepted).toBe(true)
    expect((await read()).blocks).toEqual([...value.blocks, original.blocks[1]!])
    await shell().getByRole('button', { name: 'Undo accepted changes', exact: true }).click()
    await expect.poll(async () => (await read()).blocks).toEqual(original.blocks)
    expect((await read()).comments![threadId]!.comments[commentId]!.blockSuggestion!.decision).toBeUndefined()
    await shell().getByRole('button', { name: 'Redo accepted changes', exact: true }).click()
    await expect.poll(async () => (await read()).blocks).toEqual([...value.blocks, original.blocks[1]!])
    expect((await read()).comments![threadId]!.comments[commentId]!.blockSuggestion!.decision?.accepted).toBe(true)
    await shell().getByRole('button', { name: 'Undo accepted changes', exact: true }).click()
    await expect.poll(async () => (await read()).blocks).toEqual(original.blocks)
    await review().getByRole('button', { name: 'Reject suggestion', exact: true }).click()
    await expect.poll(async () => (await read()).comments![threadId]!.comments[commentId]!.blockSuggestion!.decision?.accepted).toBe(false)
    await suggest('image'); await panel().getByRole('button', { name: 'Suggest deleting these blocks', exact: true }).click()
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys((await read()).comments!).length).toBe(2)
    await panel().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect.poll(async () => (await read()).blocks[0]!.children!.some(block => block.id === 'image')).toBe(false)
    await shell().getByRole('button', { name: 'Undo accepted changes', exact: true }).click()
    await expect.poll(async () => (await read()).blocks).toEqual(original.blocks)
    expect(await readFile(join(root, asset))).toEqual(svg); expect(await readFile(join(root, importedPath))).toEqual(png)
    const changed = await read(); changed.blocks[0]!.children!.find(block => block.id === 'image')!.props!.alt = 'Changed after proposal'
    await writeFile(path, JSON.stringify(changed))
    await expect(panel()).toContainText('The suggested blocks changed. Post a new suggestion for the current content.')
    await expect(panel().getByRole('button', { name: 'Apply suggested edit', exact: true })).toBeDisabled()
    await page.screenshot({ path: join(evidence, '03-changed-nontext-target.png') })
    const settings = join(profile, 'settings.json'), preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(520, 640); win.setSize(620, 900) }))
    const chinese = page.getByRole('region', { name: zh['Document editor'], exact: true })
    await expect(chinese.getByRole('complementary', { name: zh['Document comments'], exact: true })).toBeVisible()
    await expect(chinese).toContainText(zh['Suggested block changes'])
    const localized = chinese.getByRole('complementary', { name: zh['Document comments'], exact: true })
    await localized.getByRole('button', { name: zh['Apply suggested edit'], exact: true }).scrollIntoViewIfNeeded()
    await expect(localized.getByRole('button', { name: zh['Apply suggested edit'], exact: true })).toBeDisabled()
    expect(await localized.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '04-chinese-light-narrow.png') })
    expect(errors).toEqual([]); await writeFile(join(evidence, 'saved-document.json'), JSON.stringify(await read(), null, 2))
    succeeded = true
  } finally {
    if (app) { if (!succeeded) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }; await app.close().catch(() => {}) }
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ succeeded, errors, workspace: root }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
