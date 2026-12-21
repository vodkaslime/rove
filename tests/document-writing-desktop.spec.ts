import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const paragraph = (id: string, text = ''): DocumentBlock => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
// Native caret motion reports selectionchange asynchronously. Let the editor
// observe it before issuing another synthetic keyboard command.
const settledSelection = (page: Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
async function fixture(name: string, blocks: DocumentBlock[]) {
  const root = await mkdtemp(join(tmpdir(), 'rove-writing-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-writing-desktop', name)
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'Notes'))
  const settingsPath = join(profile, 'settings.json'), path = join(root, 'Notes/writing.rove.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Writing laboratory', createdAt: '2026-12-10T00:00:00.000Z', updatedAt: '2026-12-10T00:00:00.000Z', blocks, tags: [], properties: {} }
  await writeFile(path, JSON.stringify(note))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page, first = true
  const errors: string[] = [], consoleErrors: string[] = []; let stderr = ''
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.stack ?? error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(page.getByRole('region', { name: 'Document editor', exact: true })).toBeVisible()
    expect(await page.locator('style[data-plugin-css="@rove/editor/document-engine"]').evaluate(node => {
      const sheet = (node as HTMLStyleElement).sheet!
      return [...sheet.cssRules].some(rule => rule.type === CSSRule.IMPORT_RULE)
    })).toBe(false)
    await page.locator('.bn-editor').focus()
    // ProseMirror ignores native selection jumps to document start during its
    // 200 ms initial-focus guard. Start keyboard journeys after that guard.
    await page.waitForTimeout(220)
  }
  return { root, path, artifacts, settingsPath, launch, page: () => page, app: () => app!,
    disk: async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument,
    restart: async () => { await app!.close(); app = undefined; await launch() },
    screenshot: (name: string) => page.screenshot({ path: join(artifacts, name + '.png') }),
    verify: async () => { expect(errors).toEqual([]); expect(consoleErrors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([]) },
    failure: async () => {
      await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {})
      if (page) {
        await page.content().then(html => writeFile(join(artifacts, 'failure.html'), html)).catch(() => {})
        await page.evaluate(() => ({ active: document.activeElement?.outerHTML.slice(0, 400), hasFocus: document.hasFocus() }))
          .then(focus => writeFile(join(artifacts, 'focus.json'), JSON.stringify(focus, null, 2))).catch(() => {})
      }
      await readFile(path).then(content => writeFile(join(artifacts, 'failure-document.json'), content)).catch(() => {})
      await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2))
    },
    close: async () => { await app?.close(); await rm(root, { recursive: true, force: true }) },
  }
}

test('writing controls format, create, nest, duplicate, undo and preserve blocks across restart', async () => {
  test.setTimeout(240000)
  const f = await fixture('blocks', [paragraph('format', 'Format sample'), { ...paragraph('move-a', 'Move Alpha'), props: { future: { keep: [1, 2, 3] } } }, paragraph('move-b', 'Move Beta'), paragraph('move-c', 'Move Gamma'),
    paragraph('callout'), paragraph('quote'), paragraph('list-parent'), paragraph('list-child'), paragraph('numbered'), paragraph('check'),
    { ...paragraph('toggle'), children: [paragraph('toggle-child', 'Hidden detail')] }, paragraph('code'), paragraph('divider'), paragraph('ime')])
  const editor = () => f.page().getByRole('region', { name: 'Document editor', exact: true })
  const block = (id: string) => editor().locator('[data-id="' + id + '"]').first()
  const content = (id: string) => block(id).locator('.bn-inline-content').first()
  const selectText = async (id: string) => {
    await content(id).click(); await f.page().keyboard.press('Home'); await settledSelection(f.page()); await f.page().keyboard.press('Shift+End'); await settledSelection(f.page())
    await expect.poll(() => f.page().evaluate(() => window.getSelection()?.toString())).toBe(await content(id).innerText())
  }
  const diskBlock = async (id: string): Promise<DocumentBlock | undefined> => {
    const find = (blocks: DocumentBlock[]): DocumentBlock | undefined => { for (const block of blocks) { if (block.id === id) return block; const child = find(block.children ?? []); if (child) return child } }
    return find((await f.disk()).blocks)
  }
  const insert = async (id: string, query: string, text = '') => {
    await content(id).click(); await f.page().keyboard.type('/' + query)
    await expect(f.page().locator('.bn-suggestion-menu')).toBeVisible()
    await f.page().keyboard.press('Enter'); if (text) await f.page().keyboard.insertText(text)
  }
  const blockAction = async (id: string, action: string) => { await content(id).hover(); await f.page().getByRole('button', { name: 'Open block menu', exact: true }).click(); await f.page().getByRole('menuitem', { name: action, exact: true }).click() }
  try {
    await f.launch()
    await test.step('inline formats and block operations', async () => {
      await selectText('format'); await f.page().keyboard.press('Control+b'); await f.page().keyboard.press('Control+i')
      await f.page().getByRole('button', { name: 'Strike', exact: true }).click()
      await expect.poll(async () => ((await diskBlock('format'))!.content as { styles: object }[])[0]!.styles).toMatchObject({ bold: true, italic: true, strike: true })
      await f.page().getByRole('button', { name: 'Code', exact: true }).click()
      await expect.poll(async () => JSON.stringify((await diskBlock('format'))?.content)).toContain('"code":true')
      const styles = ((await diskBlock('format'))!.content as { styles: object }[])[0]!.styles
      expect(styles).toMatchObject({ code: true })
      await blockAction('move-a', 'Duplicate block')
      await expect.poll(async () => (await f.disk()).blocks.filter(block => JSON.stringify(block.content).includes('Move Alpha')).length).toBe(2)
      let copies = (await f.disk()).blocks.filter(block => JSON.stringify(block.content).includes('Move Alpha'))
      const copyId = copies.find(block => block.id !== 'move-a')!.id
      expect(copies[1]!.props!.future).toEqual({ keep: [1, 2, 3] })
      await expect(f.page().locator('.bn-editor')).toBeFocused()
      await f.page().keyboard.press('Control+z')
      await expect.poll(async () => (await f.disk()).blocks.filter(block => JSON.stringify(block.content).includes('Move Alpha')).length).toBe(1)
      await f.page().keyboard.press('Control+Shift+z')
      await expect.poll(async () => (await diskBlock(copyId))?.props?.future).toEqual({ keep: [1, 2, 3] })
      await blockAction(copyId, 'Delete'); await expect(block(copyId)).toHaveCount(0)
      await f.page().keyboard.press('Control+z'); await expect(block(copyId)).toBeVisible()
      await expect.poll(async () => (await diskBlock(copyId))?.props?.future).toEqual({ keep: [1, 2, 3] })
      await blockAction('move-c', 'Move block up')
      await expect.poll(async () => { const ids = (await f.disk()).blocks.map(block => block.id); return ids.indexOf('move-c') < ids.indexOf('move-b') }).toBe(true)
      await content('move-b').hover()
      const handle = (await f.page().getByRole('button', { name: 'Open block menu', exact: true }).boundingBox())!
      const drop = (await block('move-a').locator('.bn-block-content').first().boundingBox())!
      await f.page().mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
      await f.page().mouse.down()
      await f.page().mouse.move(handle.x + handle.width / 2 + 12, handle.y + handle.height / 2 - 12, { steps: 5 })
      await f.page().mouse.move(drop.x + drop.width / 2, drop.y + 1, { steps: 12 })
      await f.page().mouse.move(drop.x + drop.width / 2 + 1, drop.y + 1)
      await expect(f.page().locator('.prosemirror-dropcursor-block-horizontal')).toBeVisible()
      await f.page().mouse.up()
      await expect.poll(async () => { const ids = (await f.disk()).blocks.map(block => block.id); return ids.indexOf('move-b') < ids.indexOf('move-a') }).toBe(true)
      await content('move-a').click(); await f.page().keyboard.press('Home'); await settledSelection(f.page())
      await f.page().keyboard.down('Shift'); await f.page().keyboard.press('ArrowDown'); await settledSelection(f.page()); await f.page().keyboard.press('End'); await f.page().keyboard.up('Shift'); await settledSelection(f.page())
      expect(await f.page().evaluate(() => getSelection()?.toString())).toMatch(/Move Alpha\s+Move Alpha/)
      await f.page().keyboard.press('Control+d')
      await expect.poll(async () => (await f.disk()).blocks.filter(block => JSON.stringify(block.content).includes('Move Alpha')).length).toBe(4)
      const multiple = (await f.disk()).blocks.filter(block => JSON.stringify(block.content).includes('Move Alpha'))
      expect(new Set(multiple.map(block => block.id)).size).toBe(4)
      expect(multiple.every(block => JSON.stringify(block.props?.future) === JSON.stringify({ keep: [1, 2, 3] }))).toBe(true)
      await f.page().keyboard.press('Control+z')
      await expect.poll(async () => (await f.disk()).blocks.filter(block => JSON.stringify(block.content).includes('Move Alpha')).length).toBe(2)
      await f.screenshot('01-format-and-blocks')
    })
    await test.step('block vocabulary, slash commands and nesting', async () => {
      await insert('callout', 'callout', 'A useful warning')
      await block('callout').getByRole('button', { name: 'Callout style: Note', exact: true }).click()
      await block('callout').getByRole('button', { name: 'Callout style: Tip', exact: true }).click()
      await expect.poll(async () => (await diskBlock('callout'))?.props?.tone).toBe('warning')
      await insert('quote', 'quote', 'Quoted words')
      await insert('list-parent', 'bullet', 'Parent item'); await insert('list-child', 'bullet', 'Child item')
      await f.page().keyboard.press('Tab')
      await expect.poll(async () => (await diskBlock('list-parent'))?.children?.[0]?.id).toBe('list-child')
      await f.page().keyboard.press('Shift+Tab')
      await expect.poll(async () => (await f.disk()).blocks.some(block => block.id === 'list-child')).toBe(true)
      await f.page().keyboard.press('Tab')
      await insert('numbered', 'numbered', 'Ordered item'); await insert('check', 'check', 'A checkbox')
      await block('check').getByRole('checkbox').check()
      await insert('toggle', 'toggle list', 'Toggle details')
      const toggle = block('toggle').getByRole('button', { name: 'Expand or collapse', exact: true })
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await expect(content('toggle-child')).not.toBeVisible()
      await toggle.click(); await expect(toggle).toHaveAttribute('aria-expanded', 'true'); await expect(content('toggle-child')).toBeVisible()
      await toggle.click(); await expect(content('toggle-child')).not.toBeVisible()
      await toggle.click(); await expect(content('toggle-child')).toBeVisible()
      await insert('code', 'code', 'const answer = 42;')
      await insert('divider', 'divider')
      for (const [id, type] of [['quote', 'quote'], ['list-parent', 'bulletListItem'], ['numbered', 'numberedListItem'], ['check', 'checkListItem'], ['toggle', 'toggleListItem'], ['code', 'codeBlock'], ['divider', 'divider']]) {
        await expect.poll(async () => (await diskBlock(id!))?.type).toBe(type)
      }
      expect((await diskBlock('check'))?.props?.checked).toBe(true)
      await f.screenshot('02-writing-blocks')
    })
    await test.step('Chromium composition and restart', async () => {
      await content('ime').click()
      const cdp = await f.page().context().newCDPSession(f.page())
      await cdp.send('Input.imeSetComposition', { text: '中文输入', selectionStart: 4, selectionEnd: 4 })
      await cdp.send('Input.insertText', { text: '中文输入完成' }); await cdp.detach()
      await expect.poll(async () => JSON.stringify((await diskBlock('ime'))?.content)).toContain('中文输入完成')
      const before = await f.disk()
      await f.restart()
      expect((await f.disk()).blocks).toEqual(before.blocks)
      await expect(content('callout')).toHaveText('A useful warning')
      await expect(block('callout').getByRole('button', { name: 'Callout style: Warning', exact: true })).toBeVisible()
      await expect(content('ime')).toHaveText('中文输入完成')
      await f.screenshot('03-reopened-blocks')
    })
    await f.verify()
  } catch (error) { await f.failure(); throw error } finally { await f.close() }
})

test('structured clipboard and image controls preserve content, alt text and local bytes', async () => {
  test.setTimeout(180000)
  const f = await fixture('clipboard-images', [{ ...paragraph('copy-a', 'First copied paragraph'), content: [{ type: 'text', text: 'First copied paragraph', styles: { bold: true } }] }, paragraph('copy-b', 'Second copied paragraph'), paragraph('paste'), paragraph('external'), paragraph('image-drop')])
  const editor = () => f.page().getByRole('region', { name: 'Document editor', exact: true })
  const content = (id: string) => editor().locator('[data-id="' + id + '"] .bn-inline-content').first()
  try {
    await f.launch()
    const prior = await f.app().evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length > 0).map(async item => new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
    try {
      await content('copy-a').click(); await f.page().keyboard.press('Home'); await settledSelection(f.page()); await f.page().keyboard.down('Shift'); await f.page().keyboard.press('ArrowDown'); await settledSelection(f.page()); await f.page().keyboard.press('End'); await f.page().keyboard.up('Shift'); await settledSelection(f.page())
      await expect.poll(() => f.page().evaluate(() => window.getSelection()?.toString())).toMatch(/First copied paragraph\s+Second copied paragraph/)
      await f.page().keyboard.press('Control+c')
      await content('paste').click(); await f.page().keyboard.press('Control+v')
      await expect.poll(async () => (await f.disk()).blocks.filter(block => JSON.stringify(block.content).includes('First copied paragraph')).length).toBe(2)
      expect((await f.disk()).blocks.filter(block => JSON.stringify(block.content).includes('First copied paragraph')).every(block => JSON.stringify(block.content).includes('"bold":true'))).toBe(true)
      const html = '<h2>Imported heading</h2><p>Keep <strong>bold words</strong> and <a href="https://example.com/docs">a link</a>.</p><ul><li>First list item</li><li>Second list item</li></ul><table><tr><td>One</td><td>Two</td></tr><tr><td>Three</td><td>Four</td></tr></table>'
      await f.app().evaluate(({ clipboard, ClipboardItem }, html) => clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob(['Imported heading'], { type: 'text/plain' }) })]), html)
      await content('external').click(); await f.page().keyboard.press('Control+v')
      await expect(editor().locator('h2').filter({ hasText: 'Imported heading' })).toBeVisible()
      await expect(editor().locator('a[href="https://example.com/docs"]')).toHaveText('a link')
      await expect(editor().locator('table')).toContainText('Four')
      await expect.poll(async () => (await f.disk()).blocks.some(block => block.type === 'table')).toBe(true)
    } finally { await f.app().evaluate(({ clipboard }, items) => items.length ? clipboard.write(items) : clipboard.clear(), prior); await prior.dispose() }
    const png = await editor().getByRole('textbox', { name: 'Document title', exact: true }).screenshot()
    const target = content('image-drop')
    const data = await f.page().evaluateHandle(({ base64 }) => {
      const transfer = new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(base64), character => character.charCodeAt(0))], 'dropped.png', { type: 'image/png' })); return transfer
    }, { base64: png.toString('base64') })
    await target.scrollIntoViewIfNeeded()
    const rect = (await target.boundingBox())!
    await target.dispatchEvent('drop', { dataTransfer: data, clientX: rect.x + 10, clientY: rect.y + 8 }); await data.dispose()
    const image = () => editor().locator('.bn-editor img')
    await expect(image()).toBeVisible({ timeout: 15000 })
    await image().click()
    await f.page().getByRole('button', { name: 'Image details', exact: true }).click()
    const details = () => f.page().getByRole('dialog', { name: 'Image details', exact: true })
    await details().getByLabel('Alternative text', { exact: true }).fill('A screenshot of the document title')
    await details().getByLabel('Image caption', { exact: true }).fill('An image kept with this note')
    await details().getByLabel('Image width', { exact: true }).fill('240')
    await f.screenshot('01-image-details')
    await details().getByRole('button', { name: 'Apply image details', exact: true }).click()
    await expect(image()).toHaveAttribute('alt', 'A screenshot of the document title')
    await expect(image()).toHaveAttribute('width', '240')
    await expect.poll(async () => (await f.disk()).blocks.find(block => block.type === 'image')?.props?.caption).toBe('An image kept with this note')
    await image().hover()
    const resizeHandle = editor().locator('.bn-resize-handle').last()
    await resizeHandle.hover(); await expect(resizeHandle).toHaveCSS('pointer-events', 'auto')
    const resize = (await resizeHandle.boundingBox())!
    await writeFile(join(f.artifacts, 'resize-start.json'), JSON.stringify(await resizeHandle.evaluate(node => {
      const box = node.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      return { bounds: box.toJSON(), hit: hit?.className, opacity: getComputedStyle(node).opacity, pointerEvents: getComputedStyle(node).pointerEvents }
    }), null, 2))
    await f.page().mouse.move(resize.x + resize.width / 2, resize.y + resize.height / 2)
    await f.page().mouse.down(); await expect(editor().locator('[data-resizing]')).toHaveCount(1)
    await f.page().mouse.move(resize.x + resize.width / 2 + 28, resize.y + resize.height / 2, { steps: 8 })
    await expect.poll(async () => (await image().boundingBox())!.width).toBeGreaterThan(260)
    await f.page().mouse.up()
    await expect.poll(async () => Number((await f.disk()).blocks.find(block => block.type === 'image')?.props?.previewWidth)).toBeGreaterThan(260)
    await image().click(); await f.page().getByRole('button', { name: 'View original image', exact: true }).click()
    const original = f.page().getByRole('dialog', { name: 'Original image', exact: true })
    await expect(original.locator('img')).toHaveAttribute('alt', 'A screenshot of the document title')
    await expect(original.getByText(/Original dimensions:/)).toBeVisible()
    await original.getByRole('button', { name: 'Close image panel', exact: true }).click()
    await image().click(); await f.page().getByRole('button', { name: 'Image details', exact: true }).click()
    const replacement = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYZkAAAAASUVORK5CYII=', 'base64')
    await details().locator('input[type=file]').setInputFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: replacement })
    await expect(details().getByLabel('Display name', { exact: true })).toHaveValue('replacement.png')
    await details().getByRole('button', { name: 'Apply image details', exact: true }).click()
    await expect.poll(async () => (await f.disk()).blocks.find(block => block.type === 'image')?.props?.name).toBe('replacement.png')
    let saved = (await f.disk()).blocks.find(block => block.type === 'image')!
    const asset = decodeURIComponent(String(saved.props!.url).slice('rove-asset:'.length).split('#')[0]!)
    expect(await readFile(join(f.root, asset))).toEqual(replacement)
    await expect(f.page().locator('.bn-editor')).toBeFocused()
    await f.page().keyboard.press('Control+z')
    await expect.poll(async () => (await f.disk()).blocks.find(block => block.type === 'image')?.props?.name).toBe('dropped.png')
    await f.page().keyboard.press('Control+Shift+z')
    await expect.poll(async () => (await f.disk()).blocks.find(block => block.type === 'image')?.props?.name).toBe('replacement.png')
    await f.restart(); await expect(image()).toHaveAttribute('alt', 'A screenshot of the document title')
    await expect.poll(() => image().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(1)
    await f.screenshot('02-clipboard-and-restored-image')
    const settings = JSON.parse(await readFile(f.settingsPath, 'utf8')); settings.locale = { preference: 'zh' }; settings['ui-theme'] = { preference: 'light' }
    await writeFile(f.settingsPath, JSON.stringify(settings))
    await expect(f.page().getByRole('region', { name: '文档编辑器', exact: true })).toBeVisible()
    await expect(f.page().locator('.bn-container')).toHaveAttribute('data-color-scheme', 'light')
    await f.app().browserWindow(f.page()).then(window => window.evaluate(win => win.setSize(760, 740)))
    await f.page().locator('.bn-editor img').click(); await f.page().getByRole('button', { name: '图片设置', exact: true }).click()
    const localized = f.page().getByRole('dialog', { name: '图片设置', exact: true })
    await expect(localized).toBeVisible(); await f.screenshot('03-chinese-light-image-details')
    const close = localized.getByRole('button', { name: '关闭图片面板', exact: true })
    const bounds = (await close.boundingBox())!, viewport = await f.page().evaluate(() => ({ width: innerWidth, height: innerHeight }))
    expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height)
    await close.click(); await expect(localized).not.toBeVisible(); await expect(f.page().locator('.bn-editor')).toBeFocused()
    await f.verify()
  } catch (error) { await f.failure(); throw error } finally { await f.close() }
})

test('rich prose and visual table operations save their structure and survive restart', async () => {
  test.setTimeout(180000)
  const f = await fixture('prose-tables', [paragraph('highlight', 'Remember this detail'), paragraph('link', 'Read the documentation'), paragraph('convert', 'A section title'), paragraph('table')])
  const content = (id: string) => f.page().locator('[data-id="' + id + '"] .bn-inline-content').first()
  const select = async (id: string) => {
    await content(id).click(); await f.page().keyboard.press('Home'); await settledSelection(f.page()); await f.page().keyboard.press('Shift+End'); await settledSelection(f.page())
    expect(await f.page().evaluate(() => getSelection()?.toString())).toBe(await content(id).innerText())
  }
  const clickTableHandle = async (name: string) => {
    const handle = f.page().getByRole('button', { name, exact: true })
    await expect(handle).toBeVisible()
    await handle.click()
  }
  const saved = async (id: string) => (await f.disk()).blocks.find(block => block.id === id)!
  try {
    await f.launch()
    await select('highlight')
    await f.page().getByRole('button', { name: 'Colors', exact: true }).click()
    await f.page().locator('[data-test="background-color-yellow"]').click()
    await expect.poll(async () => JSON.stringify((await saved('highlight')).content)).toContain('"backgroundColor":"yellow"')
    await select('link')
    await f.page().getByRole('button', { name: 'Create link', exact: true }).click()
    await f.page().getByPlaceholder('Edit URL', { exact: true }).fill('https://example.com/reference')
    await f.page().getByPlaceholder('Edit URL', { exact: true }).press('Enter')
    await expect(content('link').locator('a')).toHaveAttribute('href', 'https://example.com/reference')
    await select('convert')
    await f.page().getByRole('button', { name: 'Paragraph', exact: true }).click()
    await f.page().getByRole('menuitem', { name: 'Heading 2', exact: true }).click()
    await expect.poll(async () => (await saved('convert')).type).toBe('heading')
    expect((await saved('convert')).props?.level).toBe(2)
    await content('table').click(); await f.page().keyboard.type('/table'); await f.page().keyboard.press('Enter')
    const table = () => f.page().locator('[data-id="table"] table').first()
    await expect(table().locator('tr')).toHaveCount(2)
    const cell = (row: number, col: number) => table().locator('tr').nth(row).locator('td, th').nth(col)
    const hoverCell = async (row: number, col: number) => {
      await cell(row, col).scrollIntoViewIfNeeded(); await settledSelection(f.page()); await cell(row, col).hover()
    }
    await cell(0, 0).click(); await f.page().keyboard.insertText('Language'); await f.page().keyboard.press('Tab'); await f.page().keyboard.insertText('Runtime')
    await expect(cell(0, 1)).toHaveText('Runtime')
    await hoverCell(0, 0); await clickTableHandle('Row actions')
    await f.page().getByRole('menuitem', { name: 'Add row below', exact: true }).click()
    await expect(table().locator('tr')).toHaveCount(3)
    await expect(f.page().locator('.bn-menu-dropdown')).toHaveCount(0)
    await hoverCell(0, 0)
    expect(await f.page().locator('.file-workspace').evaluate(node => node.scrollLeft)).toBe(0)
    await clickTableHandle('Column actions')
    await f.page().getByRole('menuitem', { name: 'Add column right', exact: true }).click()
    await expect(table().locator('tr').first().locator('td, th')).toHaveCount(4)
    await expect(f.page().locator('.bn-menu-dropdown')).toHaveCount(0)
    await hoverCell(1, 1); await clickTableHandle('Column actions')
    await f.page().getByRole('menuitem', { name: 'Delete column', exact: true }).click()
    await expect(table().locator('tr').first().locator('td, th')).toHaveCount(3)
    await expect(f.page().locator('.bn-menu-dropdown')).toHaveCount(0)
    await hoverCell(1, 0); await clickTableHandle('Row actions')
    await f.page().getByRole('menuitem', { name: 'Delete row', exact: true }).click()
    await expect(table().locator('tr')).toHaveCount(2)
    const prior = await f.app().evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length > 0).map(async item => new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
    try {
      const html = '<table><tr><td>TypeScript</td><td>Node</td></tr><tr><td>Python</td><td>CPython</td></tr></table>'
      await f.app().evaluate(({ clipboard, ClipboardItem }, html) => clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob(['TypeScript\tNode\nPython\tCPython'], { type: 'text/plain' }) })]), html)
      await cell(1, 0).click(); await f.page().keyboard.press('Control+v')
      await expect(cell(1, 0)).toHaveText('TypeScript'); await expect(cell(2, 1)).toHaveText('CPython')
    } finally { await f.app().evaluate(({ clipboard }, items) => items.length ? clipboard.write(items) : clipboard.clear(), prior); await prior.dispose() }
    const first = (await cell(0, 0).boundingBox())!
    await f.page().mouse.move(first.x + first.width - 2, first.y + first.height / 2)
    await expect(f.page().locator('.bn-editor')).toHaveClass(/resize-cursor/)
    await f.page().mouse.down(); await f.page().mouse.move(first.x + first.width + 45, first.y + first.height / 2, { steps: 10 }); await f.page().mouse.up()
    await expect.poll(async () => (await cell(0, 0).boundingBox())!.width).toBeGreaterThan(first.width + 20)
    await expect.poll(async () => Number(((await saved('table')).content as { columnWidths?: (number | null)[] }).columnWidths?.[0] ?? 0)).toBeGreaterThan(first.width + 20)
    await expect.poll(async () => JSON.stringify((await saved('table')).content)).toContain('CPython')
    await f.screenshot('01-prose-and-table')
    const before = await f.disk(); await f.restart()
    expect((await f.disk()).blocks).toEqual(before.blocks)
    await expect(table()).toContainText('CPython')
    await expect(content('link').locator('a')).toHaveAttribute('href', 'https://example.com/reference')
    await f.screenshot('02-restored-prose-and-table')
    await f.page().getByRole('button', { name: 'Files', exact: true }).click()
    const files = f.page().locator('[data-sidebar-right-panel][data-sidebar-right-open="true"]')
    await expect(files).toBeVisible(); await expect(files).toBeInViewport()
    expect(await f.page().locator('.file-workspace').evaluate(node => node.scrollLeft)).toBe(0)
    await files.locator('[data-sidebar-right-toggle]').click()
    await expect(files).toHaveCount(0)
    await expect(table()).toBeVisible()
    expect(await f.page().locator('.file-workspace').evaluate(node => node.scrollLeft)).toBe(0)
    await f.verify()
  } catch (error) { await f.failure(); throw error } finally { await f.close() }
})

test('document find and replace preserves rich content, reveals folded matches and supports undo and local restart', async () => {
  test.setTimeout(180000)
  const f = await fixture('find-replace', [
    { ...paragraph('bold'), props: { future: { text: 'alpha metadata' } }, content: [{ type: 'text', text: 'alpha', styles: { bold: true } }, { type: 'text', text: ' alphabet ALPHA', styles: {} }] },
    { ...paragraph('linked'), content: [{ type: 'link', href: 'https://example.com/alpha', content: [{ type: 'text', text: 'alpha', styles: { italic: true } }] }] },
    { id: 'table-search', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'alpha', styles: {} }], [{ type: 'text', text: 'Keep this cell', styles: {} }]] }] } },
    { ...paragraph('fold', 'Collapsed section'), type: 'toggleListItem', children: [paragraph('inside-fold', 'alpha hidden')] },
    { id: 'opaque', type: 'future.widget', props: { label: 'alpha opaque data', values: [1, 2] } },
    paragraph('regex', 'code-12 code-34'),
  ])
  const panel = () => f.page().getByRole('region', { name: 'Find in document', exact: true })
  const query = () => panel().getByRole('textbox', { name: 'Find in document', exact: true })
  const searchCount = (count: number) => expect(panel().getByRole('status').first()).toContainText('of ' + count + ' matches')
  const close = async () => { await panel().getByRole('button', { name: 'Close document search', exact: true }).click(); await expect(panel()).not.toBeVisible(); await expect(f.page().locator('.bn-editor')).toBeFocused() }
  try {
    await f.launch()
    const original = await f.disk()
    await f.page().keyboard.press('Control+f')
    await expect(query()).toBeFocused(); await query().fill('alpha'); await searchCount(6)
    await expect(f.page().locator('.bn-formatting-toolbar')).toHaveCount(0)
    await panel().getByRole('checkbox', { name: 'Whole word', exact: true }).check(); await searchCount(5)
    await panel().getByRole('checkbox', { name: 'Match case', exact: true }).check(); await searchCount(4)
    const toggle = f.page().locator('[data-id="fold"] .bn-toggle-button').first()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await query().press('Shift+Enter')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(f.page().locator('[data-id="inside-fold"] .ProseMirror-active-search-match')).toHaveText('alpha')
    await query().press('Enter')
    await expect(f.page().locator('[data-id="bold"] .ProseMirror-active-search-match')).toHaveText('alpha')
    await expect(query()).toBeFocused()
    expect((await f.disk()).updatedAt).toBe(original.updatedAt)
    await f.page().keyboard.press('Control+h')
    await panel().getByRole('textbox', { name: 'Replace with', exact: true }).fill('omega')
    await panel().getByRole('button', { name: 'Replace', exact: true }).click()
    await expect.poll(async () => JSON.stringify((await f.disk()).blocks[0]!.content)).toContain('omega')
    expect((await f.disk()).blocks[0]!.content).toEqual([{ type: 'text', text: 'omega', styles: { bold: true } }, { type: 'text', text: ' alphabet ALPHA', styles: {} }])
    await panel().getByRole('button', { name: 'Replace all', exact: true }).click()
    await expect(panel().getByText('Replaced 3 matches.', { exact: true })).toBeVisible()
    await expect.poll(async () => JSON.stringify((await f.disk()).blocks[1]!.content)).toContain('omega')
    const replaced = await f.disk()
    expect(replaced.blocks[0]!.props!.future).toEqual({ text: 'alpha metadata' })
    expect(replaced.blocks.find(block => block.id === 'opaque')).toEqual(original.blocks.find(block => block.id === 'opaque'))
    expect(replaced.blocks[1]!.content).toEqual([{ type: 'link', href: 'https://example.com/alpha', content: [{ type: 'text', text: 'omega', styles: { italic: true } }] }])
    expect(JSON.stringify(replaced.blocks[2]!.content)).toContain('Keep this cell')
    await f.screenshot('01-rich-replacements')
    await close(); await f.page().keyboard.press('Control+z')
    await expect.poll(async () => JSON.stringify((await f.disk()).blocks[1]!.content)).toContain('"text":"alpha"')
    expect(JSON.stringify((await f.disk()).blocks[0]!.content)).toContain('omega')
    await f.page().keyboard.press('Control+z')
    await expect.poll(async () => JSON.stringify((await f.disk()).blocks[0]!.content)).toContain('"text":"alpha"')
    await f.page().keyboard.press('Control+Shift+z'); await f.page().keyboard.press('Control+Shift+z')
    await expect.poll(async () => JSON.stringify((await f.disk()).blocks[1]!.content)).toContain('omega')
    await f.page().keyboard.press('Control+h')
    await query().fill('code-(\\d+)')
    await panel().getByRole('checkbox', { name: 'Regular expression', exact: true }).check(); await searchCount(2)
    await panel().getByRole('textbox', { name: 'Replace with', exact: true }).fill('item-$1')
    await panel().getByRole('button', { name: 'Replace all', exact: true }).click()
    await expect.poll(async () => JSON.stringify((await f.disk()).blocks.find(block => block.id === 'regex')!.content)).toContain('item-12 item-34')
    await query().fill('(?=item-)'); await searchCount(2)
    await query().press('Enter'); await expect(panel().getByRole('status').first()).toHaveText('2 of 2 matches')
    await query().press('Shift+Enter'); await expect(panel().getByRole('status').first()).toHaveText('1 of 2 matches')
    await panel().getByRole('textbox', { name: 'Replace with', exact: true }).fill('#')
    await panel().getByRole('button', { name: 'Replace all', exact: true }).click()
    await expect.poll(async () => JSON.stringify((await f.disk()).blocks.find(block => block.id === 'regex')!.content)).toContain('#item-12 #item-34')
    await query().fill('['); await expect(panel().getByText('Invalid regular expression', { exact: true })).toBeVisible()
    await expect(panel().getByRole('button', { name: 'Replace all', exact: true })).toBeDisabled()
    await panel().getByRole('checkbox', { name: 'Regular expression', exact: true }).uncheck()
    await query().fill('item-12'); await panel().getByRole('textbox', { name: 'Replace with', exact: true }).fill('$& literal')
    await panel().getByRole('button', { name: 'Replace', exact: true }).click()
    await expect.poll(async () => JSON.stringify((await f.disk()).blocks.find(block => block.id === 'regex')!.content)).toContain('#$& literal #item-34')
    await query().press('Escape'); await expect(panel()).not.toBeVisible()
    await expect(f.page().locator('.ProseMirror-search-match, .ProseMirror-active-search-match')).toHaveCount(0)
    const beforeRestart = await f.disk(); await f.restart()
    expect((await f.disk()).blocks).toEqual(beforeRestart.blocks)
    await expect(f.page().locator('[data-id="linked"] a')).toHaveAttribute('href', 'https://example.com/alpha')
    const settings = JSON.parse(await readFile(f.settingsPath, 'utf8')); settings.locale = { preference: 'zh' }; settings['ui-theme'] = { preference: 'light' }
    await writeFile(f.settingsPath, JSON.stringify(settings))
    await expect(f.page().getByRole('region', { name: '文档编辑器', exact: true })).toBeVisible()
    await f.app().browserWindow(f.page()).then(window => window.evaluate(win => win.setSize(760, 740)))
    await f.page().locator('.bn-editor').focus(); await f.page().keyboard.press('Control+h')
    const localized = f.page().getByRole('region', { name: '在文档中查找', exact: true })
    await localized.getByRole('textbox', { name: '在文档中查找', exact: true }).fill('omega')
    await expect(localized.getByRole('status')).toContainText('4')
    await f.screenshot('02-chinese-light-search')
    const bounds = (await localized.getByRole('button', { name: '全部替换', exact: true }).boundingBox())!
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(await f.page().evaluate(() => innerWidth))
    await localized.getByRole('button', { name: '关闭文档查找', exact: true }).click()
    await expect(f.page().locator('.bn-editor')).toBeFocused()
    await f.verify()
  } catch (error) { await f.failure(); throw error } finally { await f.close() }
})
