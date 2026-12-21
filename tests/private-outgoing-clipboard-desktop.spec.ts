import { test, expect, _electron as electron, chromium, type ElectronApplication, type Page, type BrowserContext } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { note } from './native-document-fixture.js'
import { NativeDocumentCodec } from '../packages/editor/src/host/native-document.js'
import type { DocumentBlock } from '../packages/editor/src/shared/document.js'
import type { DocumentRecovery } from '../packages/editor/src/client/documents.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const { unzipSync } = createRequire(resolve('packages/editor/package.json'))('fflate') as { unzipSync(data: Uint8Array): Record<string, Uint8Array> }
test('private rich clipboard is portable, retains trailing media and refuses stale or failed cuts without publishing the draft', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-private-copy-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const folder of [profile, evidence, join(root, 'Notes')]) await mkdir(folder, { recursive: true })
  const picture = clipboardPng([30, 90, 220]), digest = createHash('sha256').update(picture).digest('hex'), asset = 'Notes/assets/' + digest + '/picture.png'
  await mkdir(join(root, asset, '..'), { recursive: true }); await writeFile(join(root, asset), picture)
  await writeFile(join(evidence, 'original-picture.png'), picture)
  const url = 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fpng', words = (text: string, styles = {}) => [{ type: 'text', text, styles }]
  const document = note([{ id: 'group', type: 'paragraph', content: words('Private mixed section'), children: [
    { id: 'prose', type: 'paragraph', content: [...words('Keep '), ...words('bold words', { bold: true }), ...words(' and '), { type: 'link', href: 'https://example.com/docs', content: words('source link') }] },
    { id: 'list', type: 'bulletListItem', content: words('Parent item'), children: [{ id: 'nested', type: 'bulletListItem', content: words('Nested item') }] },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [words('Name'), words('Picture')] }, { cells: [words('Retained cell'), [...words('Before '), { type: 'roveInlineImage', props: { url, alt: 'Cell image', caption: 'Cell caption', width: 160, height: 80, href: 'https://example.com/picture' } }, ...words(' after')]] }] } },
    { id: 'trailing-image', type: 'image', props: { url, alt: 'Trailing image', caption: 'Keep trailing media', previewWidth: 160 } },
  ] }, { id: 'outside', type: 'paragraph', content: words('Outside the suggestion') }])
  const path = join(root, 'Notes/private.rove.json'), original = JSON.stringify(document), settings = join(profile, 'settings.json')
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, browser: BrowserContext | undefined, page!: Page, external!: Page, first = true, chinese = false, office: ReturnType<typeof spawn> | undefined
  const errors: string[] = [], t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Document editor'), exact: true })
  const panel = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const privateView = () => panel().locator('[data-suggestion-editor]')
  const content = () => privateView().locator('.bn-editor')
  const status = (key: keyof typeof en) => panel().getByRole('status').filter({ hasText: t(key) })
  const snapshot = () => page.evaluate(id => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('rove.documents.pending.v2.')) {
      const value = JSON.parse(localStorage.getItem(key)!) as DocumentRecovery
      const draft = Object.values(value.commentDrafts ?? {}).find(draft => draft.documentId === id && draft.slot === 0)
      if (draft?.blockSuggestion) return draft.blockSuggestion.blocks
    }
    return []
  }, document.id)
  const canonical = (blocks: DocumentBlock[]) => new NativeDocumentCodec({ ...document, blocks }).node.toJSON()
  const countImages = (blocks: DocumentBlock[]) => (JSON.stringify(blocks).match(/"type":"(?:image|roveInlineImage)"/g) ?? []).length
  const sourceIntact = async () => expect(await readFile(path, 'utf8')).toBe(original)
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, t('Text editor')); if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(1100, 900) }); first = false
  }
  const suggest = async () => {
    if (await panel().isVisible()) await panel().getByRole('button', { name: t('Close document panel'), exact: true }).click()
    await shell().locator('[data-document-editor] [data-id="group"] .bn-inline-content').first().hover()
    await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
    await page.getByRole('menuitem', { name: t('Suggest block changes'), exact: true }).click(); await expect(privateView()).toBeVisible()
  }
  const selectAll = async () => {
    await page.bringToFront(); await privateView().locator('[data-id="group"] .bn-inline-content').first().click()
    await page.keyboard.press('Control+Home'); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+a')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toContain('Retained cell')
  }
  const holdClipboard = (fail = false) => app!.evaluate(({ ipcMain }, fail) => {
    const name = 'rove:document:complete-clipboard'
    const original = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers.get(name)!
    if (!original) throw new Error('The original clipboard handler is unavailable.')
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const state = { arrived: false, release() { ipcMain.removeHandler(name); ipcMain.handle(name, original); release() } }
    Object.assign(globalThis, { privateClipboardGate: state })
    ipcMain.removeHandler(name); ipcMain.handle(name, async (...args) => { state.arrived = true; await gate; if (fail) throw new Error('Fixture clipboard completion failed'); return original(...args) })
  }, fail)
  const waiting = () => app!.evaluate(() => (globalThis as unknown as { privateClipboardGate: { arrived: boolean } }).privateClipboardGate.arrived)
  const release = () => app!.evaluate(() => (globalThis as unknown as { privateClipboardGate: { release(): void } }).privateClipboardGate.release())
  const copy = async () => { await selectAll(); await content().press('Control+c'); await expect(status('Copied to clipboard')).toBeInViewport() }
  const consumerPixels = async () => {
    await expect(external.locator('#receiver img')).toHaveCount(2)
    for (const image of await external.locator('#receiver img').all()) {
      await expect(image).toHaveJSProperty('naturalWidth', 160)
      const src = await image.getAttribute('src'); expect(src).toMatch(/^data:image\/png;base64,/)
      expect(Buffer.from(src!.split(',')[1]!, 'base64')).toEqual(picture)
    }
  }
  let next = 0, officeLog = ''
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
  const command = (command: string, args: Record<string, string> = {}) => new Promise<unknown>((resolve, reject) => {
    const id = ++next, timer = setTimeout(() => { pending.delete(id); reject(new Error('Office command timed out: ' + command)) }, 30000)
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value) }, reject: error => { clearTimeout(timer); reject(error) } })
    office!.stdin!.write(JSON.stringify({ id, command, ...args }) + '\n')
  })
  try {
    await launch(); await suggest(); const before = await snapshot()
    await copy(); await sourceIntact(); expect(canonical(await snapshot())).toEqual(canonical(before))
    browser = await chromium.launchPersistentContext(join(root, '.chrome'), { executablePath: '/usr/bin/google-chrome', headless: false, args: ['--disable-gpu', '--ozone-platform=x11'], viewport: { width: 1000, height: 850 } })
    external = browser.pages()[0]!; await external.setContent('<!doctype html><html><body><div id="receiver" contenteditable="true" style="font:18px/1.5 system-ui;max-width:800px;margin:32px"></div></body></html>')
    await external.bringToFront(); await external.locator('#receiver').click(); await external.keyboard.press('Control+v')
    await consumerPixels(); await expect(external.locator('#receiver strong')).toHaveText('bold words')
    await expect(external.locator('#receiver ul ul')).toContainText('Nested item'); await expect(external.locator('#receiver table')).toContainText('Retained cell')
    await expect(external.locator('#receiver a').first()).toHaveAttribute('href', 'https://example.com/docs')
    await writeFile(join(evidence, 'browser-saved.html'), await external.content()); await external.screenshot({ path: join(evidence, '01-independent-browser.png') })
    office = spawn('/usr/bin/python3', [resolve('tests/fixtures/document-clipboard-office.py'), join(root, '.office')], { env: { ...process.env }, stdio: ['pipe', 'pipe', 'pipe'] })
    office.stderr!.on('data', chunk => { officeLog = (officeLog + chunk).slice(-24000) })
    const rejectPending = (error: Error) => { for (const request of pending.values()) request.reject(error); pending.clear() }
    office.on('error', rejectPending); office.on('exit', code => rejectPending(new Error('Office fixture exited: ' + code)))
    const lines = createInterface({ input: office.stdout! })
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Office fixture startup timed out.\n' + officeLog)), 30000)
      lines.on('line', line => { const value = JSON.parse(line); if (value.ready) { clearTimeout(timer); resolve() } else { const request = pending.get(value.id); pending.delete(value.id); if (value.error) request?.reject(new Error(value.error)); else request?.resolve(value.result) } })
    })
    const received = await command('writer-paste', { path: join(evidence, 'writer-received.odt') }) as { text: string; graphics: { width: number; height: number }[]; tables: number }
    expect(received.text).toContain('Private mixed section'); expect(received.tables).toBe(1); expect(received.graphics.map(image => image.width)).toEqual([160, 160])
    const odt = unzipSync(new Uint8Array(await readFile(join(evidence, 'writer-received.odt'))))
    const assets = Object.entries(odt).filter(([name]) => name.startsWith('Pictures/') && name.endsWith('.png'))
    expect(assets.length).toBeGreaterThan(0); for (const [, bytes] of assets) expect(Buffer.from(bytes)).toEqual(picture)
    await writeFile(join(evidence, 'writer-received.json'), JSON.stringify(received, null, 2))
    await page.bringToFront(); await content().press('Control+End'); await content().press('Control+v')
    await expect.poll(async () => countImages(await snapshot())).toBe(4)
    await content().press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(before))

    // Internal MIME is available while portable external HTML is preparing.
    // Hold the real completion boundary to test this state deterministically.
    await holdClipboard(); await selectAll(); await content().press('Control+c'); await expect.poll(waiting).toBe(true)
    await expect(status('Preparing clipboard…')).toBeVisible()
    await content().press('Control+End'); await content().press('Control+v')
    await expect.poll(async () => countImages(await snapshot())).toBe(4)
    await content().press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(before))
    await sourceIntact(); await release(); await expect(status('Copied to clipboard')).toBeVisible()

    await holdClipboard(); await selectAll(); await content().press('Control+x'); await expect.poll(waiting).toBe(true)
    await expect(status('Preparing clipboard…')).toBeVisible(); expect(canonical(await snapshot())).toEqual(canonical(before))
    await privateView().locator('[data-id="group"] .bn-inline-content').first().click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Kept while copying.')
    await expect.poll(async () => JSON.stringify(await snapshot())).toContain('Kept while copying.')
    await release(); await expect(panel().getByRole('alert')).toContainText(t('The document changed while copying. Nothing was cut.'))
    expect(countImages(await snapshot())).toBe(2); await content().press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(before)); await sourceIntact()

    await rm(join(root, asset)); await selectAll(); await content().press('Control+x')
    await expect(panel().getByRole('alert')).toContainText(t('Clipboard preparation failed. Nothing was cut. Copy the selection again.'))
    expect(canonical(await snapshot())).toEqual(canonical(before)); await sourceIntact()
    await writeFile(join(root, asset), picture); await copy(); await expect(panel().getByRole('alert')).toHaveCount(0)

    await holdClipboard(true); await selectAll(); await content().press('Control+x'); await expect.poll(waiting).toBe(true); await release()
    await expect(panel().getByRole('alert')).toContainText(t('Clipboard preparation failed. Nothing was cut. Copy the selection again.'))
    expect(canonical(await snapshot())).toEqual(canonical(before)); await expect(panel().getByRole('alert')).toBeInViewport()
    await page.screenshot({ path: join(evidence, '02-private-failure-dark.png') })
    await panel().getByRole('alert').getByRole('button', { name: t('Dismiss'), exact: true }).click(); await expect(panel().getByRole('alert')).toHaveCount(0)
    await copy(); await expect(panel().getByRole('alert')).toHaveCount(0)

    await holdClipboard(); await selectAll(); await content().press('Control+x'); await expect.poll(waiting).toBe(true)
    await external.setContent('<div contenteditable="true" id="new-copy">Newer independent clipboard</div>'); await external.bringToFront(); await external.locator('#new-copy').click(); await external.keyboard.press('Control+a'); await external.keyboard.press('Control+c')
    await expect.poll(() => app!.evaluate(({ clipboard }) => clipboard.readText())).toBe('Newer independent clipboard')
    await release(); await expect(status('Preparing clipboard…')).toHaveCount(0)
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe('Newer independent clipboard'); expect(canonical(await snapshot())).toEqual(canonical(before))

    await holdClipboard(); await selectAll(); await content().press('Control+x'); await expect.poll(waiting).toBe(true)
    await panel().getByRole('button', { name: t('Close document panel'), exact: true }).click(); await release()
    await shell().getByRole('button', { name: t('Document comments'), exact: true }).click(); expect(canonical(await snapshot())).toEqual(canonical(before))

    await holdClipboard(); await selectAll(); await content().press('Control+x'); await expect.poll(waiting).toBe(true)
    await panel().getByRole('button', { name: t('Discard comment'), exact: true }).click(); await suggest()
    await privateView().locator('[data-id="group"] .bn-inline-content').first().fill('Replacement private draft')
    const replacement = await snapshot(); await release(); await expect(status('Preparing clipboard…')).toHaveCount(0)
    expect(canonical(await snapshot())).toEqual(canonical(replacement)); await sourceIntact()
    await panel().getByRole('button', { name: t('Restore captured blocks'), exact: true }).click(); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(before))

    await selectAll(); await content().press('Control+x'); await expect(status('Copied to clipboard')).toBeVisible(); await expect.poll(async () => countImages(await snapshot())).toBe(0)
    await content().press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(before))
    await content().press('Control+Shift+z'); await expect.poll(async () => countImages(await snapshot())).toBe(0)
    await content().press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(before)); await sourceIntact()
    await app!.close(); app = undefined; await launch(); await shell().getByRole('button', { name: t('Document comments'), exact: true }).click()
    await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(before)); await sourceIntact()
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    await holdClipboard(true); await selectAll(); await content().press('Control+x'); await expect.poll(waiting).toBe(true); await release()
    await expect(panel().getByRole('alert')).toContainText(t('Clipboard preparation failed. Nothing was cut. Copy the selection again.'))
    await expect(panel().getByRole('alert')).toBeInViewport(); await page.screenshot({ path: join(evidence, '03-private-failure-chinese-light.png') })
    await panel().getByRole('alert').getByRole('button', { name: t('Dismiss'), exact: true }).click()
    await copy(); await sourceIntact(); await page.screenshot({ path: join(evidence, '04-private-copy-chinese-light.png') })
    await app!.close(); app = undefined
    await rm(join(root, asset)); await external.goto(pathToFileURL(join(evidence, 'browser-saved.html')).href); await consumerPixels()
    const reopened = await command('writer-open', { path: join(evidence, 'writer-received.odt') }) as typeof received
    expect(reopened.graphics).toEqual(received.graphics); expect(reopened.tables).toBe(1)
    await external.screenshot({ path: join(evidence, '05-independent-after-donor-exit.png') })
    await sourceIntact(); await writeFile(join(evidence, 'source-document.json'), await readFile(path))
    expect(errors).toEqual([]); await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, original, before, received, reopened, errors }, null, 2))
  } finally {
    if (app) await app.evaluate(async ({ clipboard }) => {
      for (const item of await clipboard.read()) if (item.types.includes('text/html')) return (await item.getType('text/html')).text()
      return ''
    }).then(html => writeFile(join(evidence, 'clipboard.html'), html)).catch(() => {})
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await browser?.close(); await app?.close()
    if (office && office.exitCode === null && office.signalCode === null) {
      const child = office, exited = new Promise<void>(resolve => child.once('exit', () => resolve())); child.stdin!.end(JSON.stringify({ id: ++next, command: 'close' }) + '\n')
      const timer = setTimeout(() => child.kill('SIGTERM'), 10000); try { await exited } finally { clearTimeout(timer) }
    }
    await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, officeLog }))
  }
})
