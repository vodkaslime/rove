import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { killRenderer, recoveredPage } from './renderer-recovery-scenarios.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const initialText = 'Original local content.'
const run = promisify(execFile)
type Format = 'native' | 'markdown'

async function fixture(name: string, work: (context: {
  root: string; profile: string; settings: string; artifacts: string;
  page(): Page; app(): ElectronApplication; launch(): Promise<void>; closeWindow(): Promise<void>; quit(): Promise<void>; killApp(): Promise<void>; restart(): Promise<void>;
  open(format: Format): Promise<void>; disk(format: Format): Promise<string>;
}) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'rove-document-recovery-')), profile = join(root, '.profile')
  const artifacts = resolve('.artifacts/document-recovery-desktop', name), settings = join(profile, 'settings.json')
  for (const path of [profile, artifacts, join(root, 'Notes'), join(root, 'Writing')]) await mkdir(path, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Recovery note',
    createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {},
    blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: initialText, styles: {} }] }] }
  await writeFile(join(root, 'Notes/version-notes.rove.json'), JSON.stringify(note))
  await writeFile(join(root, 'Writing/version-notes.md'), initialText)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = []
  const open = async (format: Format) => {
    const documents = page.getByRole('region', { name: 'Document editor', exact: true })
    if (format === 'markdown') {
      if (!(await source(page).isVisible())) {
        await documents.getByLabel('Document actions', { exact: true }).click()
        await documents.locator('details[open]').getByRole('button', { name: 'Open source editor', exact: true }).click()
      }
      await openSourceFile(page, 'Writing/version-notes.md')
      await source(page).getByLabel('Markdown view', { exact: true }).selectOption('source')
    } else {
      if (!(await documents.isVisible())) await source(page).getByRole('tab', { name: 'Recovery note', exact: true }).click()
      await expect(documents.getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Recovery note')
    }
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-18000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.count()) await maximize.click()
  }
  const closeWindow = async () => {
    const closed = app!.waitForEvent('close')
    await app!.browserWindow(page).then(window => window.evaluate(win => win.close()))
    await closed; app = undefined
  }
  const quit = async () => { await app!.close(); app = undefined }
  const restart = async () => { await quit(); await launch() }
  const killApp = async () => {
    // Target only the test's native process and its current descendants. Never
    // use a process-name kill or touch another running desktop instance.
    const child = app!.process(), pid = child.pid!
    const table = (await run('ps', ['-eo', 'pid=,ppid='])).stdout.trim().split('\n').map(line => line.trim().split(/\s+/).map(Number))
    const owned = new Set([pid])
    for (let count = -1; count !== owned.size;) { count = owned.size; for (const [id, parent] of table) if (owned.has(parent!)) owned.add(id!) }
    const closed = app!.waitForEvent('close')
    child.kill('SIGKILL')
    for (const id of owned) if (id !== pid) { try { process.kill(id, 'SIGKILL') } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error } }
    await closed; app = undefined
    await writeFile(join(artifacts, 'terminated-instance.json'), JSON.stringify({ pid, descendants: [...owned].filter(id => id !== pid), signal: child.signalCode }, null, 2))
    expect(child.signalCode).toBe('SIGKILL')
  }
  const disk = async (format: Format) => format === 'markdown' ? readFile(join(root, 'Writing/version-notes.md'), 'utf8')
    : JSON.stringify((JSON.parse(await readFile(join(root, 'Notes/version-notes.rove.json'), 'utf8')) as NoteDocument).blocks)
  try {
    await launch()
    await work({ root, profile, settings, artifacts, page: () => page, app: () => app!, launch, closeWindow, quit, killApp, restart, open, disk })
    expect(errors).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(artifacts, 'failure.png'), timeout: 5000 }).catch(() => {})
      await writeFile(join(artifacts, 'failure.html'), await page.content().catch(() => '')).catch(() => {})
    }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, stderr }, null, 2)); throw error
  } finally {
    await chmod(join(root, 'Notes'), 0o700); await chmod(join(root, 'Writing'), 0o700)
    // A failed guard assertion can intentionally leave the sole draft only in
    // memory. Retire this isolated instance if its normal close is still refused.
    const retirement = setTimeout(() => { if (app) void killApp().catch(() => {}) }, 15000)
    try { await app?.close() } finally { clearTimeout(retirement); await rm(root, { recursive: true, force: true }) }
  }
}

test('window close and app quit retain the live editor when both file and recovery storage fail', async () => {
  test.setTimeout(120000)
  test.skip(process.platform !== 'linux' || process.getuid?.() === 0, 'Uses real directory permission errors')
  await fixture('unstored-close-guard', async context => {
    await context.open('native')
    await context.page().evaluate(() => {
      const original = Storage.prototype.setItem
      Reflect.set(window, 'restoreRecoveryStorage', () => { Storage.prototype.setItem = original })
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('rove.documents.pending.') || key.startsWith('rove.editor.draft.')) throw new DOMException('Recovery storage is full', 'QuotaExceededError')
        return original.call(this, key, value)
      }
      Reflect.set(window, 'closeChecks', 0)
      addEventListener('beforeunload', () => Reflect.set(window, 'closeChecks', Reflect.get(window, 'closeChecks') + 1))
    })
    await chmod(join(context.root, 'Notes'), 0o500)
    let text = 'Keep the window open: this is the only copy. 不能丢失。'
    await input(context.page(), 'native').fill(text)
    await expect(context.page().getByRole('alert').filter({ hasText: 'cannot be recovered after closing' })).toBeVisible()
    await expect(context.page().getByRole('button', { name: 'Retry save', exact: true })).toBeVisible()
    for (const [index, quit] of [false, true].entries()) {
      if (quit) await context.app().evaluate(({ app }) => app.quit())
      else await context.app().browserWindow(context.page()).then(window => window.evaluate(win => win.close()))
      await expect.poll(() => context.page().evaluate(() => Reflect.get(window, 'closeChecks'))).toBe(index + 1)
      await expect(input(context.page(), 'native')).toHaveText(text)
      // A rejected native drain must leave the editor and its owner usable.
      // Keeping old pixels visible alone would miss premature service disposal.
      text += quit ? ' Continued after refused quit.' : ' Continued after refused window close.'
      await input(context.page(), 'native').fill(text)
      await expect(input(context.page(), 'native')).toHaveText(text)
      await expect(context.page().getByRole('button', { name: 'Retry save', exact: true })).toBeVisible()
    }
    await context.page().screenshot({ path: join(context.artifacts, '01-close-refused.png') })
    const settings = JSON.parse(await readFile(context.settings, 'utf8'))
    await writeFile(context.settings, JSON.stringify({ ...settings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await context.app().browserWindow(context.page()).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 780) }))
    const chinese = context.page().getByRole('region', { name: zh['Document editor'], exact: true })
    await expect(chinese.getByRole('button', { name: zh['Retry save'], exact: true })).toBeInViewport()
    expect((await chinese.getByRole('button', { name: zh['Retry save'], exact: true }).boundingBox())!.height).toBeLessThan(40)
    expect(await chinese.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)
    await context.page().screenshot({ path: join(context.artifacts, '02-chinese-narrow-recovery.png') })
    await writeFile(context.settings, JSON.stringify(settings))
    await chmod(join(context.root, 'Notes'), 0o700)
    await context.page().evaluate(() => Reflect.get(window, 'restoreRecoveryStorage')())
    await context.page().getByRole('button', { name: 'Retry save', exact: true }).click()
    await expect.poll(() => context.disk('native')).toContain(text)
    await context.closeWindow(); await context.launch(); await context.open('native')
    await expect(input(context.page(), 'native')).toHaveText(text)
  })
})
const source = (page: Page) => page.getByRole('region', { name: 'Text editor', exact: true })
const input = (page: Page, format: Format) => format === 'markdown' ? source(page).getByRole('textbox', { name: 'Editor text', exact: true })
  : page.getByRole('region', { name: 'Document editor', exact: true }).locator('[data-id="body"] .bn-inline-content').first()

for (const format of ['native', 'markdown'] as const) {
  for (const gesture of ['window', 'quit'] as const) test(`${format} pending autosave reaches the actual file on immediate ${gesture} close`, async () => {
    test.setTimeout(120000)
    await fixture(gesture + '-close-' + format, async context => {
      await context.open(format)
      const updated = 'Typed immediately before closing. 最后输入的内容。'
      await input(context.page(), format).fill(updated)
      // Prove the close begins before the ordinary debounce writes the file.
      expect(await context.disk(format)).not.toContain(updated)
      if (gesture === 'window') await context.closeWindow()
      else await context.quit()
      expect(await context.disk(format)).toContain(updated)
      await context.launch(); await context.open(format)
      await expect(input(context.page(), format)).toContainText(updated)
      await context.page().screenshot({ path: join(context.artifacts, '01-reopened.png') })
    })
  })

  test(`${format} actual permission failures retain later typing and retry the current draft`, async () => {
    test.setTimeout(120000)
    test.skip(process.platform === 'win32' || process.getuid?.() === 0, 'Uses real POSIX directory permissions')
    await fixture('write-failure-' + format, async context => {
      await context.open(format)
      const directory = join(context.root, format === 'native' ? 'Notes' : 'Writing')
      const region = () => context.page().getByRole('region', { name: format === 'native' ? 'Document editor' : 'Text editor', exact: true })
      const retry = () => region().getByRole('button', { name: format === 'native' ? 'Retry save' : 'Retry file save', exact: true })
      await chmod(directory, 0o500)
      await input(context.page(), format).fill('First draft rejected by the filesystem.')
      await expect(retry()).toBeEnabled()
      const error = region().getByRole('alert').filter({ hasText: 'Cannot save here. Check write permissions and retry.' })
      await expect(error).toBeVisible(); await expect(error.locator('pre')).not.toBeVisible()
      await error.getByText('Error details', { exact: true }).click()
      await expect(error.locator('pre')).toContainText('version-notes')
      await error.getByText('Error details', { exact: true }).click()
      expect(await context.disk(format)).not.toContain('First draft')
      const latest = 'Continue writing after a failed save. 保留最新修改。'
      await input(context.page(), format).fill(latest)
      await expect(input(context.page(), format)).toHaveText(latest)
      await context.page().screenshot({ path: join(context.artifacts, '01-write-failure.png') })
      await chmod(directory, 0o700); await retry().click()
      await expect.poll(() => context.disk(format)).toContain(latest)
      await expect(retry()).toHaveCount(0)
      await context.restart(); await context.open(format)
      await expect(input(context.page(), format)).toHaveText(latest)
    })
  })
}

for (const crash of ['renderer', 'application'] as const) {
  test(`${crash} termination recovers failed native saves and hidden manual Markdown drafts`, async () => {
    test.setTimeout(150000)
    test.skip(process.platform !== 'linux' || process.getuid?.() === 0, 'Uses scoped Linux process termination and filesystem permissions')
    await fixture(crash + '-crash', async context => {
      await context.open('markdown')
      await source(context.page()).getByRole('button', { name: 'Editor settings', exact: true }).click()
      const preferences = source(context.page()).getByRole('complementary', { name: 'Editor settings', exact: true })
      await preferences.getByLabel('Automatically save workspace files', { exact: true }).uncheck()
      await preferences.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
      await expect(preferences.getByRole('status')).toHaveText('Editor preferences applied.')
      await preferences.getByRole('button', { name: 'Close editor panel', exact: true }).click()
      const manual = 'Manual Markdown draft survives. 手动保存偏好不被覆盖。'
      await input(context.page(), 'markdown').fill(manual)
      await context.open('native')
      const native = 'Native draft survives a real crash. 崩溃前的修改。'
      await chmod(join(context.root, 'Notes'), 0o500)
      await input(context.page(), 'native').fill(native)
      await expect(context.page().getByRole('button', { name: 'Retry save', exact: true })).toBeVisible()
      const recovery = await context.page().evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(key => key.startsWith('rove.documents.pending.v2.') || key.startsWith('rove.editor.draft.v1.')).map(key => [key, localStorage.getItem(key)])))
      expect(JSON.stringify(recovery)).toContain(native); expect(JSON.stringify(recovery)).toContain(manual)
      expect(await context.disk('native')).not.toContain(native); expect(await context.disk('markdown')).toBe(initialText)
      await chmod(join(context.root, 'Notes'), 0o700)
      if (crash === 'application') {
        await context.killApp(); await context.launch()
      } else {
        await killRenderer(context.app(), true)
        await expect.poll(() => recoveredPage<string>(context.app(), 'JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter(key => key.startsWith("rove.editor.draft.v1.")).map(key => [key, localStorage.getItem(key)])))').catch(() => '')).toContain(manual)
        await expect.poll(() => context.disk('native')).toContain(native)
        const screenshot = await context.app().evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage()).toPNG().toString('base64'))
        await writeFile(join(context.artifacts, '01-renderer-restored.png'), Buffer.from(screenshot, 'base64'))
        await context.restart()
      }
      await context.open('native'); await expect(input(context.page(), 'native')).toHaveText(native)
      await expect.poll(() => context.disk('native')).toContain(native)
      await context.open('markdown'); await expect(input(context.page(), 'markdown')).toHaveText(manual)
      expect(await context.disk('markdown')).toBe(initialText)
      await input(context.page(), 'markdown').press('Control+s')
      await expect.poll(() => context.disk('markdown')).toBe(manual)
      await context.page().screenshot({ path: join(context.artifacts, '02-recovered-manual-draft.png') })
    })
  })
}
