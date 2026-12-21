import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { markdownResources } from '../packages/editor/src/shared/markdown-resources.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const scope of ['primary', 'private'] as const) test(`${scope} visual Markdown cells receive actual file-manager drops and retain local media across restart`, async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-drop-table-')), profile = join(root, '.profile'), source = join(root, 'Source files'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, source, evidence]) await mkdir(path, { recursive: true })
  const originals: Record<string, Buffer> = { '01 diagram.png': clipboardPng(), '02 report.pdf': Buffer.from(pdfFixture()), '03 notes.txt': Buffer.from('A local table attachment.\n') }
  for (const [name, data] of Object.entries(originals)) await writeFile(join(source, name), data)
  const body = '| Files | Details |\n| --- | --- |\n| Before after | Neighbor words |\n\n'
  const original = '\ufeff# Native table drops\r\n\nOriginal paragraph.\r\n\n' + (scope === 'primary' ? body.replaceAll('\n', '\r\n') : '') + 'Tail.\n'
  const path = join(root, 'writing.md'), settings = join(profile, 'settings.json')
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, manager: ReturnType<typeof spawn> | undefined, managerLog = '', next = 0, first = true, chinese = false
  const errors: string[] = [], drops: unknown[] = [], phases: unknown[] = []
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
  const command = (command: string, args: Record<string, unknown> = {}) => new Promise<unknown>((resolve, reject) => {
    const id = ++next, timer = setTimeout(() => { pending.delete(id); reject(new Error('Native file-manager command timed out: ' + command)) }, 25000)
    pending.set(id, { resolve(value) { clearTimeout(timer); resolve(value) }, reject(error) { clearTimeout(timer); reject(error) } })
    manager!.stdin!.write(JSON.stringify({ id, command, ...args }) + '\n')
  })
  const closeManager = async () => {
    if (!manager || manager.exitCode !== null || manager.signalCode !== null) return
    const child = manager; manager = undefined
    const exited = new Promise<void>(resolve => child.once('exit', () => resolve()))
    child.stdin!.end(JSON.stringify({ id: ++next, command: 'close' }) + '\n')
    const timer = setTimeout(() => child.kill('SIGTERM'), 10000)
    try { await exited } finally { clearTimeout(timer) }
  }
  const t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'primary' ? page.locator('[data-source-pane]').first() : comments().locator('[data-markdown-suggestion-editor]')
  const text = () => owner().locator('.cm-content').first()
  const cell = () => owner().locator('[data-markdown-table] [data-row="2"][data-column="0"]')
  const view = (value: string) => owner().getByLabel(t(scope === 'primary' ? 'Markdown view' : 'Suggested Markdown view'), { exact: true }).selectOption(value)
  const disk = () => readFile(path, 'utf8')
  const snapshot = async () => {
    if (scope === 'primary') return disk()
    return page.evaluate(() => {
      for (const key of Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.'))) {
        const draft = JSON.parse(localStorage.getItem(key)!)
        for (const buffer of [draft, ...draft.others ?? []]) {
          const value = buffer.commentDrafts?.['0']?.replacement
          if (typeof value === 'string') return value
        }
      }
      throw new Error('The private source draft was not retained.')
    })
  }
  const resources = async () => markdownResources('writing.md', await snapshot())
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, 'Text editor')
    // Restarts restore the already-enabled module asynchronously. Wait for its
    // original Open view action instead of clicking a transient Enable control.
    if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    const open = page.getByRole('button', { name: t('Open view'), exact: true }); await expect(open).toBeEnabled(); await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setBounds({ x: 0, y: 30, width: 900, height: 880 }) })
    if (first) {
      if (!await shell().isVisible()) {
        const rich = page.getByRole('region', { name: t('Document editor'), exact: true })
        await rich.getByLabel(t('Document actions'), { exact: true }).click(); await rich.getByRole('button', { name: t('Open source editor'), exact: true }).click()
      }
      await openSourceFile(page, 'writing.md')
    }
    first = false
    await page.evaluate(() => {
      const events: unknown[] = []; Reflect.set(window, 'tableNativeDrops', events)
      document.addEventListener('drop', event => {
        const cell = (event.target as Element)?.closest('[data-row][data-column]')
        events.push({ trusted: event.isTrusted, row: cell?.getAttribute('data-row'), column: cell?.getAttribute('data-column'),
          private: !!cell?.closest('[data-markdown-suggestion-editor]'), files: [...event.dataTransfer?.files ?? []].map(file => ({ name: file.name, bytes: file.size })) })
      }, true)
    })
  }
  const startManager = async () => {
    manager = spawn('/usr/bin/python3', [resolve('tests/fixtures/document-file-drop.py'), source], { env: { ...process.env, GSK_RENDERER: 'cairo' }, stdio: ['pipe', 'pipe', 'pipe'] })
    manager.stderr!.on('data', chunk => { managerLog = (managerLog + chunk).slice(-24000) })
    const rejectPending = (error: Error) => { for (const request of pending.values()) request.reject(error); pending.clear() }
    manager.on('error', rejectPending); manager.on('exit', code => rejectPending(new Error('Native file manager exited: ' + code)))
    const lines = createInterface({ input: manager.stdout! })
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Native file manager startup timed out.\n' + managerLog)), 35000)
      manager!.once('exit', code => { clearTimeout(timer); reject(new Error('Native file manager exited: ' + code + '\n' + managerLog)) })
      lines.on('line', line => { const value = JSON.parse(line); if (value.ready) { clearTimeout(timer); resolve() } else { const request = pending.get(value.id); pending.delete(value.id); if (value.error) request?.reject(new Error(value.error)); else request?.resolve(value.result) } })
    })
    await command('screenshot', { path: join(evidence, 'file-manager.png') })
  }
  const drag = async (all = true) => {
    await cell().scrollIntoViewIfNeeded()
    const box = (await cell().boundingBox())!, bounds = await (await app!.browserWindow(page)).evaluate(win => win.getContentBounds())
    await command('drag', { name: Object.keys(originals)[0], all, selectionScreenshot: join(evidence, 'file-selection.png'), source: { x: 147, y: 144 }, x: bounds.x + box.x + Math.min(60, box.width / 2), y: bounds.y + box.y + Math.min(24, box.height / 2) })
  }
  const checkMedia = async () => {
    await cell().scrollIntoViewIfNeeded()
    await expect.poll(() => cell().locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await expect(cell().locator('[data-ready=true] canvas')).toHaveCount(1)
    await expect(cell()).toContainText('03 notes.txt')
    await expect(cell()).toContainText('Before after')
    for (const resource of await resources()) expect(await readFile(join(root, resource.path))).toEqual(originals[resource.name])
  }
  try {
    await launch()
    if (scope === 'private') {
      const primary = shell().locator('.cm-content').first(); await primary.press('Control+Home'); await primary.press('Control+f')
      const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
      await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
      await view('source'); await text().fill(body); await view('live')
    }
    await expect(cell()).toBeVisible(); const baseline = await snapshot()
    await startManager(); await drag()
    await expect.poll(async () => (await resources()).length).toBe(3)
    const imported = await snapshot()
    expect(imported.split('\n').length).toBe(baseline.split('\n').length)
    expect((await resources()).map(resource => resource.name)).toEqual(Object.keys(originals))
    await checkMedia()
    const events = await page.evaluate(() => Reflect.get(window, 'tableNativeDrops'))
    expect(events).toEqual([{ trusted: true, row: '2', column: '0', private: scope === 'private', files: Object.entries(originals).map(([name, bytes]) => ({ name, bytes: bytes.length })) }]); drops.push(...events)
    phases.push({ stage: 'imported', source: imported }); await page.screenshot({ path: join(evidence, '01-imported-cell.png') })
    if (scope === 'private') expect(await disk()).toBe(original)
    else {
      await view('reading'); await drag(false)
      expect(await disk()).toBe(imported)
      await view('live')
    }
    await closeManager()
    await cell().locator('.rove-markdown-cell-preview').focus(); await cell().locator('.rove-markdown-cell-preview').press('Enter')
    const input = cell().locator('textarea'); await expect(input).toBeFocused()
    // One actual file-manager gesture is one original source history entry.
    await input.press('Control+z'); await expect.poll(snapshot).toBe(baseline)
    await input.press('Control+Shift+z'); await expect.poll(snapshot).toBe(imported)
    await view('source'); await text().press('Control+a'); await text().press('Control+c')
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(imported)
    // A selected source range intentionally keeps the table source editable.
    await text().press('Control+End'); await view('live'); await checkMedia()
    await rm(source, { recursive: true }); await app!.close(); app = undefined; await launch()
    if (scope === 'private' && !await comments().isVisible()) {
      await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Document comments'), exact: true }).click()
    }
    expect(await snapshot()).toBe(imported); await checkMedia()
    if (scope === 'private') {
      expect(await disk()).toBe(original)
      await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click()
      await expect(owner()).toHaveCount(0)
      await expect.poll(async () => Object.keys(readMarkdownComments(await disk()).threads).length).toBe(1)
      const posted = await disk(); await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
      await expect.poll(async () => Object.values(readMarkdownComments(await disk()).threads).every(thread => thread.comments[thread.initialCommentId!]!.suggestion?.decision?.accepted === true)).toBe(true)
      const acceptedBody = await disk(), region = readMarkdownComments(acceptedBody).region!
      expect(acceptedBody.slice(0, region.from)).toBe(posted.slice(0, readMarkdownComments(posted).region!.from).replace('Original paragraph.', imported.replaceAll('\n', '\r\n')))
      const accepted = await disk(); await comments().getByRole('button', { name: t('Close document panel'), exact: true }).click()
      const primary = shell().locator('.cm-content').first(); await primary.press('Control+End'); await primary.press('Control+z'); await expect.poll(disk).toBe(posted)
      await primary.press('Control+Shift+z'); await expect.poll(disk).toBe(accepted)
      phases.push({ stage: 'accepted', source: accepted })
    }
    const saved = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await (await app!.browserWindow(page)).evaluate(win => { win.setContentSize(520, 850) })
    const finalTable = shell().locator('[data-markdown-table]').first(); await finalTable.scrollIntoViewIfNeeded()
    await expect.poll(() => finalTable.locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await page.screenshot({ path: join(evidence, '02-retained-chinese-table.png') })
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, drops, phases, errors, original, imported }, null, 2))
  } finally {
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
      await page.evaluate(() => Reflect.get(window, 'tableNativeDrops')).then(value => writeFile(join(evidence, 'final-events.json'), JSON.stringify(value, null, 2))).catch(() => {})
    }
    await closeManager(); await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, managerLog, phases }, null, 2))
  }
})
