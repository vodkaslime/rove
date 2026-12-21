import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { nativeCorpus, paragraph } from './native-document-fixture.js'
import { NativeDocumentCodec } from '../packages/editor/src/host/native-document.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { tmpdir } from 'node:os'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { documentLibrary } from './editor-actions.js'
import { openWorkspacePicker } from './workbench-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const blockEn = createRequire(resolve('packages/editor/package.json'))('@blocknote/core/locales').en
test('independent native desktops share rich structure, comments, metadata, local saves and original pane undo', async () => {
  test.setTimeout(240000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-live-blocks-desktop-')), root = join(directory, 'workspace'), evidence = test.info().outputPath('evidence')
  await mkdir(join(root, 'Notes'), { recursive: true }); await mkdir(evidence, { recursive: true })
  const original = nativeCorpus(), svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#27d5d0"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(svg).digest('hex') + '/image.svg'
  await mkdir(join(root, asset, '..'), { recursive: true }); await writeFile(join(root, asset), svg)
  original.blocks.find(block => block.id === 'image')!.props!.url = 'rove-asset:' + encodeURIComponent(asset) + '#' + encodeURIComponent('image/svg+xml')
  original.blocks.push(paragraph('last', 'Final passage'))
  const thread = crypto.randomUUID(), comment = crypto.randomUUID()
  original.comments = { [thread]: { id: thread, createdAt: original.createdAt, quote: 'world', anchors: [{ blockId: 'paragraph', from: 7, to: 12, text: 'world' }],
    comments: { [comment]: { id: comment, userId: crypto.randomUUID(), createdAt: original.createdAt, updatedAt: original.updatedAt, body: [paragraph('comment-body', 'Shared review')] } } } }
  await writeFile(join(root, 'Notes/shared.rove.json'), JSON.stringify(original))
  const offline = { ...original, id: crypto.randomUUID(), title: 'Offline table' }
  await writeFile(join(root, 'Notes/offline.rove.json'), JSON.stringify(offline))
  const applications: ElectronApplication[] = [], errors: string[] = [], pids: number[] = []
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  const editor = (page: Page) => page.getByRole('region', { name: en['Document editor'], exact: true })
  const canvas = (page: Page, index = 0) => editor(page).getByRole('group', { name: index === 0 ? en['First editor pane'] : en['Second editor pane'], exact: true }).locator('.bn-editor').filter({ has: page.locator('[data-id="paragraph"]') }).first()
  const block = (page: Page, id: string, index = 0) => canvas(page, index).locator('[data-id="' + id + '"] .bn-inline-content').first()
  const live = (page: Page) => editor(page).getByRole('complementary', { name: en['Live editing'], exact: true })
  const table = (page: Page) => canvas(page).locator('[data-id="table"] table')
  const read = async () => JSON.parse(await readFile(join(root, 'Notes/shared.rove.json'), 'utf8')) as NoteDocument
  const launch = async (name: string) => {
    const profile = join(directory, name), workspace = join(profile, 'workspace'), settings = join(profile, 'settings.json')
    await mkdir(workspace, { recursive: true }); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
    const app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    applications.push(app); pids.push(app.process().pid!)
    const local = await app.firstWindow(); await waitForNativeStartup(local)
    await openWorkspacePicker(local)
    await local.getByRole('button', { name: en['Connect to Host'], exact: true }).click()
    const dialog = local.getByRole('dialog', { name: en['Connect to Host'], exact: true })
    await dialog.getByLabel(en['Host sign-in URL'], { exact: true }).fill(host!.loginUrl)
    const opening = app.waitForEvent('window'); await dialog.getByRole('button', { name: en['Connect'], exact: true }).click()
    const page = await opening
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.getByRole('button', { name: en['Modules'], exact: true })).toBeVisible({ timeout: 45000 })
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 920)))
    const hideAgent = page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }); if (await hideAgent.isVisible()) await hideAgent.click()
    return { app, page }
  }
  const open = async (page: Page) => {
    await selectModule(page, en['Text editor'])
    const enable = page.getByRole('button', { name: en['Enable'], exact: true }); if (await enable.isVisible()) await enable.click()
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: en['Pane actions for {value}'].replace('{value}', en['Text editor']), exact: true }) }).getByRole('button', { name: en['Maximize pane'], exact: true })
    if (await maximize.isVisible()) await maximize.click()
    const nav = await documentLibrary(page)
    await nav.getByRole('button').filter({ has: page.getByText('Notes/shared.rove.json', { exact: true }) }).click()
    await expect(canvas(page)).toBeVisible()
  }
  const showLive = async (page: Page) => {
    const actions = editor(page).getByLabel(en['Editor actions'], { exact: true })
    await (await actions.count() ? actions : editor(page).getByLabel(en['Document actions'], { exact: true })).click()
    await editor(page).getByRole('button', { name: en['Live editing'], exact: true }).first().click()
    await expect(live(page)).toBeVisible()
  }
  const signature = (schema: NativeDocumentCodec['schema']) => ({
    nodes: Object.fromEntries(Object.entries(schema.nodes).map(([name, type]) => [name, { attrs: type.spec.attrs, content: type.spec.content, group: type.spec.group, inline: type.isInline,
      atom: type.isAtom, leaf: type.isLeaf, code: type.spec.code, defining: type.spec.defining, isolating: type.spec.isolating, selectable: type.spec.selectable }])),
    marks: Object.fromEntries(Object.entries(schema.marks).map(([name, type]) => [name, { attrs: type.spec.attrs, inclusive: type.spec.inclusive, excludes: type.spec.excludes, group: type.spec.group }])) })
  try {
    host = await remoteWorkspaceHost(root)
    const a = await launch('first'), b = await launch('second')
    expect(a.app.process().pid).not.toBe(b.app.process().pid)
    for (const { page } of [a, b]) {
      await open(page)
      if (page === a.page) {
        const nav = await documentLibrary(page)
        await nav.getByRole('button').filter({ has: page.getByText('Notes/offline.rove.json', { exact: true }) }).click()
        await a.app.browserWindow(page).then(window => window.evaluate(win => { win.show(); win.focus() }))
        await expect(canvas(page).locator('[data-id="formula"] .katex-display')).toBeVisible()
        await expect(canvas(page).locator('[data-id="diagram"] svg')).toBeVisible()
        const upper = table(page).locator('tr').first().locator('th,td').first(), lower = table(page).locator('tr').nth(1).locator('th,td').first()
        // The maintained table plugin also supports Shift-click ranges. Use
        // locator actionability for this freshly opened media-rich document;
        // the subsequent shared-cell cases retain their original drag gestures.
        await upper.click(); await lower.click({ modifiers: ['Shift'] })
        await expect(table(page).locator('.selectedCell')).toHaveCount(2)
        await page.getByRole('button', { name: blockEn.formatting_toolbar.table_cell_merge.tooltip, exact: true }).click()
        await expect.poll(async () => JSON.stringify(JSON.parse(await readFile(join(root, 'Notes/offline.rove.json'), 'utf8')).blocks.find((block: { id: string }) => block.id === 'table'))).toContain('"rowspan":2')
        await showLive(page); await live(page).getByRole('button', { name: en['Join live editing'], exact: true }).click()
        await expect(live(page)).toContainText(en['Live editing connected'])
        await live(page).getByRole('button', { name: en['Close document panel'], exact: true }).click()
        await table(page).locator('[rowspan="2"]').click(); await page.keyboard.press('Control+z')
        await expect(table(page).locator('[rowspan="2"]')).toHaveCount(0)
        await expect.poll(async () => {
          const saved = JSON.parse(await readFile(join(root, 'Notes/offline.rove.json'), 'utf8')) as NoteDocument
          return new NativeDocumentCodec(saved).node.eq(new NativeDocumentCodec(offline).node)
        }).toBe(true)
        await page.screenshot({ path: join(evidence, 'offline-join-original-undo.png') })
        await showLive(page); await live(page).getByRole('button', { name: en['Leave live editing'], exact: true }).click()
        await live(page).getByRole('button', { name: en['Close document panel'], exact: true }).click()
        const library = await documentLibrary(page)
        await library.getByRole('button').filter({ has: page.getByText('Notes/shared.rove.json', { exact: true }) }).click()
      }
      await showLive(page)
      await live(page).getByLabel(en['Live editing name'], { exact: true }).fill(page === a.page ? 'Ada' : 'Lin')
      await live(page).getByRole('button', { name: en['Join live editing'], exact: true }).click()
      await expect(live(page)).toContainText(en['Live editing connected'])
      await live(page).getByRole('button', { name: en['Close document panel'], exact: true }).click()
    }
    await showLive(a.page)
    const people = live(a.page).getByRole('list', { name: en['People in this document'], exact: true })
    await expect(people.locator('li')).toHaveCount(2); await expect(people).toContainText('Ada'); await expect(people).toContainText('Lin')
    await live(a.page).getByRole('button', { name: en['Close document panel'], exact: true }).click()
    await block(b.page, 'last').click(); await b.page.keyboard.press('Home'); await b.page.keyboard.press('Shift+End')
    await expect.poll(() => b.page.evaluate(() => window.getSelection()?.toString())).toBe('Final passage')
    await expect(canvas(a.page).locator('.rove-live-caret[title="Lin"]')).toHaveCount(1)
    await expect.poll(async () => (await canvas(a.page).locator('.rove-live-selection').allTextContents()).join('')).toBe('Final passage')
    expect(await readFile(join(root, 'Notes/shared.rove.json'), 'utf8')).toBe(JSON.stringify(original))
    await block(a.page, 'last').scrollIntoViewIfNeeded()
    await a.page.screenshot({ path: join(evidence, 'native-peer-selection.png'), caret: 'initial' })
    await block(a.page, 'last').click(); await a.page.keyboard.press('Home'); await a.page.keyboard.press('Shift+End'); await a.page.keyboard.press('Control+c')
    await expect.poll(() => a.app.evaluate(async ({ clipboard }) => (await clipboard.readText()).trim())).toBe('Final passage')
    const mounted = await canvas(a.page).evaluate(element => {
      const schema = (element as HTMLElement & { editor: { schema: import('../packages/editor/src/host/native-document.js').NativeDocumentCodec['schema'] } }).editor.schema
      return {
        nodes: Object.fromEntries(Object.entries(schema.nodes).map(([name, type]) => [name, { attrs: type.spec.attrs, content: type.spec.content, group: type.spec.group, inline: type.isInline,
          atom: type.isAtom, leaf: type.isLeaf, code: type.spec.code, defining: type.spec.defining, isolating: type.spec.isolating, selectable: type.spec.selectable }])),
        marks: Object.fromEntries(Object.entries(schema.marks).map(([name, type]) => [name, { attrs: type.spec.attrs, inclusive: type.spec.inclusive, excludes: type.spec.excludes, group: type.spec.group }])) }
    })
    expect(JSON.parse(JSON.stringify(mounted))).toEqual(JSON.parse(JSON.stringify(signature(new NativeDocumentCodec(original).schema))))
    await expect(canvas(a.page).locator('[data-id="image"] img')).toHaveJSProperty('naturalWidth', 80)
    await Promise.all([a, b].map(async ({ page }, index) => {
      await block(page, 'paragraph').click(); await page.keyboard.press('Home'); await page.keyboard.insertText(index ? 'RIGHT ' : 'LEFT ')
    }))
    await expect(block(a.page, 'paragraph')).toContainText('LEFT '); await expect(block(a.page, 'paragraph')).toContainText('RIGHT ')
    await expect(block(b.page, 'paragraph')).toHaveText(await block(a.page, 'paragraph').innerText())
    await expect.poll(async () => JSON.stringify((await read()).blocks[0])).toContain('LEFT ')
    await expect.poll(async () => JSON.stringify((await read()).blocks[0])).toContain('RIGHT ')
    const together = await read()
    expect(together.blocks.slice(1)).toEqual(original.blocks.slice(1)); expect(together.comments![thread]!.comments).toEqual(original.comments![thread]!.comments)
    expect(together.comments![thread]!.anchors[0]!.from).toBe(18)
    await block(a.page, 'paragraph').click(); await a.page.keyboard.press('Control+z')
    await expect(block(b.page, 'paragraph')).toHaveText('RIGHT Hello world')
    await a.page.keyboard.press('Control+Shift+z'); await expect(block(a.page, 'paragraph')).toContainText('LEFT ')
    // Merge through the original toolbar, then type from the other desktop.
    // Each participant's undo must preserve the other participant's changes.
    await a.app.browserWindow(a.page).then(window => window.evaluate(win => { win.show(); win.focus() }))
    const firstCell = table(a.page).locator('tr').nth(1).locator('td').first(), lastCell = table(a.page).locator('tr').nth(1).locator('td').last()
    await firstCell.scrollIntoViewIfNeeded(); const firstBox = (await firstCell.boundingBox())!, lastBox = (await lastCell.boundingBox())!
    await a.page.mouse.move(firstBox.x + 14, firstBox.y + firstBox.height / 2); await a.page.mouse.down()
    await a.page.mouse.move(lastBox.x + lastBox.width / 2, lastBox.y + lastBox.height / 2, { steps: 12 }); await a.page.mouse.up()
    await expect(table(a.page).locator('.selectedCell')).toHaveCount(2)
    await a.page.getByRole('button', { name: blockEn.formatting_toolbar.table_cell_merge.tooltip, exact: true }).click()
    await expect(table(b.page).locator('[colspan="2"]')).toHaveCount(1)
    await expect.poll(async () => JSON.stringify((await read()).blocks.find(block => block.id === 'table'))).toContain('"colspan":2')
    await table(b.page).locator('[colspan="2"]').click(); await b.page.keyboard.press('Home'); await b.page.keyboard.insertText('Peer ')
    await expect(table(a.page)).toContainText('Peer ')
    await table(a.page).locator('[colspan="2"]').click(); await a.page.keyboard.press('Control+z')
    await expect(table(b.page).locator('[colspan="2"]')).toHaveCount(0); await expect(table(b.page)).toContainText('Peer ')
    await a.page.keyboard.press('Control+Shift+z'); await expect(table(b.page).locator('[colspan="2"]')).toHaveCount(1)
    await expect(table(b.page)).toContainText('Peer ')
    await a.page.screenshot({ path: join(evidence, 'shared-merged-table.png') })
    await table(b.page).locator('[colspan="2"]').click(); await b.page.keyboard.press('Control+z')
    await expect(table(a.page)).not.toContainText('Peer '); await expect(table(a.page).locator('[colspan="2"]')).toHaveCount(1)
    await table(a.page).locator('[colspan="2"]').click(); await a.page.keyboard.press('Control+z')
    await expect.poll(async () => (await read()).blocks.find(block => block.id === 'table')).toEqual(original.blocks.find(block => block.id === 'table'))
    await expect(table(b.page).locator('[colspan="2"]')).toHaveCount(0)
    // A cross-row merge moves C past the unselected B cell. Undo must return
    // the actual paragraphs, including later peer input, to their original cell.
    const upper = table(a.page).locator('tr').first().locator('th,td').first(), lower = table(a.page).locator('tr').nth(1).locator('th,td').first()
    await upper.scrollIntoViewIfNeeded(); const upperBox = (await upper.boundingBox())!, lowerBox = (await lower.boundingBox())!
    await a.page.mouse.move(upperBox.x + 14, upperBox.y + upperBox.height / 2); await a.page.mouse.down()
    await a.page.mouse.move(lowerBox.x + lowerBox.width / 2, lowerBox.y + lowerBox.height / 2, { steps: 12 }); await a.page.mouse.up()
    await expect(table(a.page).locator('.selectedCell')).toHaveCount(2)
    await a.page.getByRole('button', { name: blockEn.formatting_toolbar.table_cell_merge.tooltip, exact: true }).click()
    await expect(table(b.page).locator('[rowspan="2"]')).toHaveCount(1)
    // Reopen the saved file while the first writer keeps the merged room alive.
    // A canonical file must mount with the same positions as the live document.
    await showLive(b.page); await live(b.page).getByRole('button', { name: en['Leave live editing'], exact: true }).click()
    // A reload must follow the acknowledged leave, not cancel its async RPC.
    await expect(live(b.page).getByRole('button', { name: en['Join live editing'], exact: true })).toBeVisible()
    await b.page.reload(); await expect(canvas(b.page)).toBeVisible({ timeout: 45000 })
    await expect(table(b.page).locator('[rowspan="2"]')).toHaveCount(1)
    await showLive(b.page); await expect(live(b.page).getByLabel(en['Live editing name'], { exact: true })).toHaveValue('Lin')
    await live(b.page).getByRole('button', { name: en['Join live editing'], exact: true }).click()
    await expect(live(b.page)).toContainText(en['Live editing connected'])
    await live(b.page).getByRole('button', { name: en['Close document panel'], exact: true }).click()
    const movedParagraph = table(b.page).locator('[rowspan="2"] p')
    await expect(movedParagraph).toHaveCount(1)
    await expect.poll(() => movedParagraph.innerText()).toBe('A\nC')
    await movedParagraph.scrollIntoViewIfNeeded()
    await movedParagraph.click({ position: { x: 10, y: (await movedParagraph.boundingBox())!.height - 4 } })
    await b.page.keyboard.press('Home'); await b.page.keyboard.press('Shift+End')
    await expect.poll(() => b.page.evaluate(() => window.getSelection()?.toString())).toBe('C')
    await b.page.keyboard.press('ArrowLeft'); await b.page.keyboard.insertText('Vertical ')
    await expect(table(a.page)).toContainText('Vertical C')
    await table(a.page).locator('[rowspan="2"]').click(); await a.page.keyboard.press('Control+z')
    await expect(table(b.page).locator('[rowspan="2"]')).toHaveCount(0)
    await expect(table(b.page).locator('tr').nth(1).locator('td').first()).toHaveText('Vertical C')
    await expect(table(b.page).locator('tr').first().locator('th').last()).toHaveText('B')
    await a.page.keyboard.press('Control+Shift+z'); await expect(table(b.page).locator('[rowspan="2"]')).toHaveCount(1)
    await expect(table(b.page)).toContainText('Vertical C')
    await a.page.screenshot({ path: join(evidence, 'shared-vertical-table.png') })
    await table(b.page).locator('[rowspan="2"]').click(); await b.page.keyboard.press('Control+z')
    await expect(table(a.page)).not.toContainText('Vertical '); await expect(table(a.page).locator('[rowspan="2"]')).toHaveCount(1)
    await table(a.page).locator('[rowspan="2"]').click(); await a.page.keyboard.press('Control+z')
    await expect.poll(async () => (await read()).blocks.find(block => block.id === 'table')).toEqual(original.blocks.find(block => block.id === 'table'))
    await expect(table(b.page).locator('[rowspan="2"]')).toHaveCount(0)
    const image = (page: Page) => canvas(page).locator('[data-id="image"] img')
    await a.app.browserWindow(a.page).then(window => window.evaluate(win => { win.show(); win.focus() }))
    const openComments = editor(a.page).getByRole('complementary', { name: en['Document comments'], exact: true })
    if (await openComments.isVisible()) await openComments.getByRole('button', { name: en['Close document panel'], exact: true }).click()
    await expect(canvas(a.page)).toBeFocused()
    await image(a.page).click()
    const imageButton = a.page.getByRole('button', { name: en['Image details'], exact: true })
    await expect(imageButton).toBeVisible()
    await a.page.screenshot({ path: join(evidence, 'image-toolbar-before.png'), caret: 'initial' })
    await imageButton.click()
    const details = a.page.getByRole('dialog', { name: en['Image details'], exact: true })
    const replacement = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYZkAAAAASUVORK5CYII=', 'base64')
    await details.locator('input[type=file]').setInputFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: replacement })
    await expect(details.getByLabel(en['Display name'], { exact: true })).toHaveValue('replacement.png')
    await details.getByRole('button', { name: en['Apply image details'], exact: true }).click()
    await expect(image(b.page)).toHaveJSProperty('naturalWidth', 1)
    await expect.poll(async () => (await read()).blocks.find(block => block.id === 'image')!.props!.name).toBe('replacement.png')
    const uploaded = (await read()).blocks.find(block => block.id === 'image')!, assetPath = decodeURIComponent(String(uploaded.props!.url).slice('rove-asset:'.length).split('#')[0]!)
    expect(await readFile(join(root, assetPath))).toEqual(replacement)
    expect(uploaded.props!.alt).toBe('Accessible image')
    await editor(a.page).getByLabel(en['Document title'], { exact: true }).fill('Shared native title')
    await expect(editor(b.page).getByLabel(en['Document title'], { exact: true })).toHaveValue('Shared native title')
    await block(a.page, 'last').click(); await a.page.keyboard.press('Home'); await a.page.keyboard.press('Shift+End'); await a.page.keyboard.press('Control+Alt+m')
    const discussion = editor(a.page).getByRole('complementary', { name: en['Document comments'], exact: true })
    await discussion.locator('.bn-editor[contenteditable=true]').click(); await a.page.keyboard.insertText('A new shared discussion')
    await discussion.getByRole('button', { name: en['Post comment'], exact: true }).click()
    await expect.poll(async () => Object.keys((await read()).comments ?? {}).length).toBe(2)
    await expect(block(b.page, 'last').locator('[data-bn-thread-id]')).toContainText('Final passage')
    for (const { page } of [a, b]) {
      const comments = editor(page).getByRole('complementary', { name: en['Document comments'], exact: true })
      if (await comments.isVisible()) await comments.getByRole('button', { name: en['Close document panel'], exact: true }).click()
    }
    await editor(a.page).getByLabel(en['Document actions'], { exact: true }).click()
    await editor(a.page).locator('details[open]').getByRole('button', { name: en['Open in other pane'], exact: true }).click()
    await expect(canvas(a.page, 1)).toBeVisible()
    await block(a.page, 'last', 1).click(); await a.page.keyboard.press('End'); await a.page.keyboard.insertText(' second-pane')
    await expect(block(b.page, 'last')).toContainText('second-pane')
    await block(b.page, 'last').click(); await b.page.keyboard.press('Home'); await b.page.keyboard.insertText('peer ')
    await expect(block(a.page, 'last', 1)).toContainText('peer ')
    await block(a.page, 'last', 1).click(); await a.page.keyboard.press('Control+z')
    await expect(block(b.page, 'last')).toHaveText('peer Final passage')
    await showLive(b.page); await live(b.page).getByRole('button', { name: en['Leave live editing'], exact: true }).click()
    await live(b.page).getByRole('button', { name: en['Follow live changes'], exact: true }).click()
    await expect(live(b.page)).toContainText(en['Following live changes']); await expect(canvas(b.page)).toHaveAttribute('contenteditable', 'false')
    await expect(editor(b.page).getByLabel(en['Document title'], { exact: true })).toHaveAttribute('readonly', '')
    await expect(editor(b.page).getByRole('button', { name: en['Edit document'], exact: true })).toHaveCount(0)
    await image(b.page).hover()
    await expect(canvas(b.page).locator('[data-id="image"] .bn-resize-handle').last()).toHaveCSS('opacity', '0')
    await block(a.page, 'last', 1).click(); await a.page.keyboard.press('End'); await a.page.keyboard.insertText(' followed')
    await expect(block(b.page, 'last')).toHaveText('peer Final passage followed')
    for (const comments of await editor(a.page).getByRole('complementary', { name: en['Document comments'], exact: true }).all()) {
      if (await comments.isVisible()) await comments.getByRole('button', { name: en['Close document panel'], exact: true }).click()
    }
    await showLive(a.page)
    for (const { page } of [a, b]) {
      await editor(page).getByLabel(en['Document title'], { exact: true }).first().scrollIntoViewIfNeeded()
      await expect(canvas(page).locator('[data-id="formula"] .katex-display')).toBeVisible()
      await expect(canvas(page).locator('[data-id="diagram"] svg')).toBeVisible()
    }
    await a.page.screenshot({ path: join(evidence, 'writer-rich-dark.png'), caret: 'initial' }); await b.page.screenshot({ path: join(evidence, 'reader-rich-dark.png'), caret: 'initial' })
    await expect(live(a.page).getByRole('list', { name: en['People in this document'], exact: true }).locator('li')).toHaveCount(2)
    await live(b.page).getByLabel(en['Live editing name'], { exact: true }).fill('林')
    await expect(live(a.page).getByRole('list', { name: en['People in this document'], exact: true })).toContainText('林')
    const preferences = join(root, '.rove-data/settings.json'), savedPreferences = JSON.parse(await readFile(preferences, 'utf8'))
    await writeFile(preferences, JSON.stringify({ ...savedPreferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await b.app.browserWindow(b.page).then(window => window.evaluate(win => win.setContentSize(980, 780)))
    const chinese = b.page.getByRole('region', { name: zh['Document editor'], exact: true }).getByRole('complementary', { name: zh['Live editing'], exact: true })
    await expect(chinese.getByLabel(zh['Live editing name'], { exact: true })).toHaveValue('林')
    await expect(chinese.getByRole('list', { name: zh['People in this document'], exact: true })).toContainText(zh['Reading'])
    await expect(b.page.getByText(zh['Rendering preview…'], { exact: true })).toHaveCount(0)
    await b.page.screenshot({ path: join(evidence, 'native-people-chinese-light.png'), caret: 'initial' })
    await chinese.getByRole('button', { name: zh['Leave live editing'], exact: true }).click()
    const remaining = a.page.getByRole('region', { name: zh['Document editor'], exact: true }).getByRole('list', { name: zh['People in this document'], exact: true })
    await expect(remaining.locator('li')).toHaveCount(1)
    await expect(a.page.locator('.rove-live-caret')).toHaveCount(0)
    await b.page.reload()
    const reopened = b.page.getByRole('region', { name: zh['Document editor'], exact: true })
    await expect(reopened).toBeVisible({ timeout: 45000 })
    const reopenedActions = reopened.getByLabel(zh['Editor actions'], { exact: true })
    await (await reopenedActions.count() ? reopenedActions : reopened.getByLabel(zh['Document actions'], { exact: true })).click()
    await reopened.getByRole('button', { name: zh['Live editing'], exact: true }).first().click()
    await expect(reopened.getByLabel(zh['Live editing name'], { exact: true })).toHaveValue('林')
    await expect(reopened.getByRole('list', { name: zh['People in this document'], exact: true })).toHaveCount(0)
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ pids, distinctProcesses: new Set(pids).size === 2, schemaParity: true, finalDocument: await read(), pageErrors: errors }, null, 2))
  } catch (error) {
    for (const [index, app] of applications.entries()) for (const [window, page] of app.windows().entries()) {
      await page.screenshot({ path: join(evidence, `failure-${index}-${window}.png`), caret: 'initial', mask: [page.locator('input')] }).catch(() => {})
      // Connection forms can contain sign-in credentials. Retain only editor
      // text when available, never the full native connection document.
      const region = editor(page)
      if (await region.count()) await writeFile(join(evidence, `failure-editor-${index}-${window}.txt`), await region.innerText())
    }
    throw error
  } finally {
    for (const app of applications.reverse()) await app.close().catch(() => {})
    await host?.stop(); await rm(directory, { recursive: true, force: true })
  }
})
