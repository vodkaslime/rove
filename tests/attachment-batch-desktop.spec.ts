import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { markdownResources } from '../packages/editor/src/shared/markdown-resources.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const scope of ['primary', 'private'] as const) test(`${scope} attachment batches wait, recover, undo and cancel through the original desktop controls`, async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-batch-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const path = join(root, 'writing.md'), settings = join(profile, 'settings.json'), original = '\ufeff# Attachments\r\n\nOriginal paragraph.\r\n\nTail.\n'
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], phases: unknown[] = []
  const t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'primary' ? page.locator('[data-source-pane]').first() : comments().locator('[data-markdown-suggestion-editor]')
  const text = () => owner().locator('.cm-content').first()
  const imports = () => scope === 'primary' ? shell().getByRole('complementary', { name: t('Attachment imports'), exact: true }) : owner().getByLabel(t('Attachment imports'), { exact: true })
  const retained = () => page.evaluate(scope => {
    for (const key of Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.'))) {
      const value = JSON.parse(localStorage.getItem(key)!)
      for (const buffer of [value, ...value.others ?? []]) if (buffer.path === 'writing.md') {
        const draft = scope === 'private' ? buffer.commentDrafts?.['0'] : buffer
        if (draft) return { text: String(scope === 'private' ? draft.replacement : draft.text), attachments: (draft.attachments ?? []) as { id: string; name: string; batch?: string; ref?: unknown; error?: string }[] }
      }
    }
    throw new Error('The original attachment owner is unavailable.')
  }, scope)
  const snapshot = async () => scope === 'primary' ? readFile(path, 'utf8') : (await retained()).text
  const action = async (name: 'Insert attachments' | 'Attachment imports') => {
    await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t(name), exact: true }).click()
  }
  const closeImports = async () => { if (scope === 'primary' && await imports().isVisible()) await imports().getByRole('button', { name: t('Close editor panel'), exact: true }).click() }
  const openImports = async () => { if (scope === 'primary' && !await imports().isVisible()) await action('Attachment imports') }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    await expect(page.getByRole('button', { name: t('Open view'), exact: true })).toBeEnabled(); await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(880, 860) })
    if (first) {
      if (!await shell().isVisible()) {
        const rich = page.getByRole('region', { name: t('Document editor'), exact: true })
        await rich.getByLabel(t('Document actions'), { exact: true }).click(); await rich.getByRole('button', { name: t('Open source editor'), exact: true }).click()
      }
      await openSourceFile(page, 'writing.md')
    }
    first = false
    await page.evaluate(() => {
      const original = Worker.prototype.postMessage, state = { hold: '', waiting: false, requests: [] as string[], release: undefined as (() => void) | undefined }
      Reflect.set(window, 'attachmentBatchTest', state)
      Worker.prototype.postMessage = function(message: unknown, ...rest: unknown[]) {
        const request = message as { url?: string }
        if (request?.url && new URL(request.url).pathname === '/api/session/uploadFileBinary') {
          const name = new URL(request.url).searchParams.get('name') ?? ''; state.requests.push(name)
          if (name === state.hold) {
            state.waiting = true; state.release = () => { state.hold = ''; state.waiting = false; state.release = undefined; Reflect.apply(original, this, [message, ...rest]) }; return
          }
        }
        Reflect.apply(original, this, [message, ...rest])
      }
    })
  }
  const requests = () => page.evaluate(() => Reflect.get(window, 'attachmentBatchTest').requests as string[])
  const crash = async (name: string) => {
    const instance = app!, child = instance.process(), pid = child.pid!, owned = new Set([pid])
    const table = (await promisify(execFile)('ps', ['-eo', 'pid=,ppid='])).stdout.trim().split('\n').map(line => line.trim().split(/\s+/).map(Number))
    for (let size = -1; size !== owned.size;) { size = owned.size; for (const [id, parent] of table) if (owned.has(parent!)) owned.add(id!) }
    const closed = instance.waitForEvent('close'); child.kill('SIGKILL')
    for (const id of owned) if (id !== pid) { try { process.kill(id, 'SIGKILL') } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error } }
    await closed; app = undefined
    await writeFile(join(evidence, name + '.json'), JSON.stringify({ pid, owned: [...owned], signal: child.signalCode }, null, 2))
    expect(child.signalCode).toBe('SIGKILL')
  }
  const hold = (name: string) => page.evaluate(name => { Reflect.get(window, 'attachmentBatchTest').hold = name }, name)
  const release = () => page.evaluate(() => Reflect.get(window, 'attachmentBatchTest')?.release?.())
  const pick = async (name: string, data: Buffer) => {
    await closeImports(); await text().focus(); await text().press('Control+End'); await hold(name)
    const chooser = page.waitForEvent('filechooser')
    if (scope === 'primary') await action('Insert attachments')
    else await owner().getByRole('button', { name: t('Insert attachments'), exact: true }).click()
    await (await chooser).setFiles([{ name: 'one.png', mimeType: 'image/png', buffer: clipboardPng() }, { name, mimeType: 'text/plain', buffer: data }])
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'attachmentBatchTest').waiting)).toBe(true)
    await expect.poll(async () => (await retained()).attachments.length).toBe(2)
  }
  const blocker = (data: Buffer) => join(root, 'Notes/assets', createHash('sha256').update(data).digest('hex'))
  const failed = () => expect.poll(async () => !!(await retained()).attachments[1]?.error).toBe(true)
  const assertWaiting = async () => {
    await openImports(); await expect(imports().getByText(t('Imported; waiting for the remaining files.'), { exact: true })).toBeVisible()
    await imports().getByRole('button', { name: t('Cancel batch'), exact: true }).scrollIntoViewIfNeeded()
    await expect(imports().getByRole('button', { name: t('Cancel batch'), exact: true })).toBeInViewport()
    await expect(imports().getByText(t('Imported; waiting for the remaining files.'), { exact: true })).toBeInViewport()
    expect((await retained()).attachments.map(row => row.name)).toEqual(['one.png', 'two.txt'])
  }
  try {
    await launch()
    if (scope === 'private') {
      await shell().getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
      const primary = shell().locator('.cm-content').first(); await primary.press('Control+Home'); await primary.press('Control+f')
      const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
      await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
      await owner().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source'); await text().fill('Private replacement.\n')
    } else await owner().getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
    const data = Buffer.from('Durable second member.\r\n中文\n')
    await pick('two.txt', data)
    await text().focus(); await text().press('Control+End'); await page.keyboard.insertText('Typed while files upload.\n')
    await expect.poll(async () => (await snapshot()).includes('Typed while files upload.')).toBe(true)
    const before = await snapshot()
    await writeFile(blocker(data), 'An intentional fixture obstruction.'); await release(); await failed(); await assertWaiting()
    expect(await snapshot()).toBe(before); expect(await requests()).toEqual(['one.png', 'two.txt'])
    phases.push({ stage: 'failed', source: before, uploads: await requests(), receipts: (await retained()).attachments })
    await page.screenshot({ path: join(evidence, '01-prepared-and-failed.png') })
    // Ordinary quit deliberately refuses pending imports. Exercise recovery
    // from an actual isolated process interruption instead of bypassing it.
    await crash('interrupted-instance'); await launch()
    if (scope === 'private' && !await comments().isVisible()) {
      await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Document comments'), exact: true }).click()
    }
    await failed(); await assertWaiting(); expect(await snapshot()).toBe(before)
    await rm(blocker(data)); await imports().getByRole('button', { name: t(scope === 'primary' ? 'Retry attachment import' : 'Retry'), exact: true }).last().click()
    await expect.poll(async () => (await retained()).attachments.length).toBe(0)
    await expect.poll(async () => markdownResources('writing.md', await snapshot()).length).toBe(2)
    const imported = await snapshot(), resources = markdownResources('writing.md', imported)
    expect(resources.map(row => row.name)).toEqual(['one.png', 'two.txt'])
    expect(await readFile(join(root, resources[0]!.path))).toEqual(clipboardPng()); expect(await readFile(join(root, resources[1]!.path))).toEqual(data)
    expect(await requests()).toEqual([])
    await closeImports(); await text().focus(); await text().press('Control+z'); await expect.poll(snapshot).toBe(before)
    await text().press('Control+Shift+z'); await expect.poll(snapshot).toBe(imported)
    phases.push({ stage: 'retried', source: imported, uploadsAfterRestart: await requests() })
    const cancelBytes = Buffer.from('A cancelled batch member.')
    await pick('cancel-second.txt', cancelBytes); await openImports()
    const configured = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...configured, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 860))
    await imports().getByRole('button', { name: t('Cancel batch'), exact: true }).scrollIntoViewIfNeeded()
    await expect(imports().getByRole('button', { name: t('Cancel batch'), exact: true })).toBeInViewport()
    await expect(imports().getByText(t('Imported; waiting for the remaining files.'), { exact: true })).toBeInViewport()
    await page.screenshot({ path: join(evidence, '02-narrow-cancel-batch.png') })
    await imports().getByRole('button', { name: t('Cancel batch'), exact: true }).click(); await release()
    await expect.poll(async () => (await retained()).attachments.length).toBe(0)
    expect(await snapshot()).toBe(imported)
    await closeImports(); await text().press('Control+z'); await expect.poll(snapshot).toBe(before)
    await text().press('Control+Shift+z'); await expect.poll(snapshot).toBe(imported)
    phases.push({ stage: 'cancelled-batch', source: await snapshot() })
    if (scope === 'private') expect(await readFile(path, 'utf8')).toBe(original)
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, original, phases, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await release().catch(() => {}) }
    if (app) {
      if ((await retained().catch(() => ({ attachments: [] }))).attachments.length) await crash('cleanup-instance')
      else await app.close()
    }
    await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, phases }, null, 2))
  }
})
