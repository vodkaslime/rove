import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { selectModule } from '../module-manager.js'
import { waitForNativeStartup } from '../native-startup.js'
import { openSourceFile } from '../editor-actions.js'
import { documentText, type NoteDocument } from '../../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json')), run = promisify(execFile)
const key = (...keys: string[]) => run('python3', ['tests/screen-reader/native-key.py', ...keys])
async function pinyin(text: string) { for (const letter of text) await key(letter) }

test('native libpinyin composition commits, cancels, undoes and autosaves prose, titles and Markdown across restart', async () => {
  const artifacts = process.env.ROVE_TEST_INPUT_METHOD_ARTIFACTS
  expect(artifacts, 'Run through tests/input-method/session.py').toBeTruthy()
  const root = await mkdtemp(join(tmpdir(), 'rove-native-input-')), profile = join(root, 'profile'), path = join(root, 'Notes/input.rove.json')
  await mkdir(profile); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native input',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tags: [], properties: {},
    blocks: [{ id: 'body', type: 'paragraph', content: [] }] }
  await writeFile(path, JSON.stringify(note)); await writeFile(join(root, 'Notes/input.md'), '# Input\n\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[name as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = [], composition: unknown[] = [], recorded = new Set<Page>()
  const doc = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const body = () => doc().locator('[data-id="body"] .bn-inline-content').first()
  const saved = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const events = () => page.evaluate(() => Reflect.get(window, 'nativeCompositionEvents') as { type: string; data: string; trusted: boolean }[])
  const capture = async () => { if (!recorded.has(page)) { composition.push(...await events().catch(() => [])); recorded.add(page) } }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await app.browserWindow(page).then(window => window.evaluate(win => { win.show(); win.focus() }))
    await page.evaluate(() => {
      const observed: unknown[] = []; Reflect.set(window, 'nativeCompositionEvents', observed)
      for (const type of ['compositionstart', 'compositionupdate', 'compositionend', 'keydown']) document.addEventListener(type, event => {
        const input = event as CompositionEvent & KeyboardEvent, target = event.target as HTMLElement
        observed.push({ type, data: input.data, key: input.key, composing: input.isComposing, trusted: input.isTrusted, target: target.tagName, label: target.getAttribute('aria-label') })
      }, true)
    })
  }
  try {
    await launch(); await body().click()
    await pinyin('nihao')
    await expect.poll(async () => (await events()).some(event => event.type === 'compositionstart' && event.trusted)).toBe(true)
    await page.screenshot({ path: join(artifacts!, '01-native-preedit.png') })
    await key('space'); await expect(body()).toHaveText('你好')
    await expect.poll(async () => documentText((await saved()).blocks)).toBe('你好')
    await key('Control_L', 'z'); await expect(body()).toHaveText('')
    await key('Control_L', 'Shift_L', 'z'); await expect(body()).toHaveText('你好')
    await pinyin('zhongwen'); await key('Escape'); await expect(body()).toHaveText('你好')
    await expect.poll(async () => documentText((await saved()).blocks)).toBe('你好')
    const title = doc().getByRole('textbox', { name: 'Document title', exact: true })
    await title.click(); await key('Control_L', 'a'); await pinyin('zhongwen')
    // Engines may deliver composing Enter instead of Linux IBus's Process key.
    await title.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
    await expect(title).toBeFocused(); await key('space')
    await expect(title).toHaveValue('中文'); await expect.poll(async () => (await saved()).title).toBe('中文')
    await key('Return'); await expect(doc().locator('.bn-editor')).toBeFocused()
    await doc().getByLabel('Document actions', { exact: true }).click()
    await doc().getByRole('button', { name: 'Open source editor', exact: true }).click()
    await openSourceFile(page, 'Notes/input.md')
    const source = page.getByRole('region', { name: 'Text editor', exact: true })
    const text = source.getByRole('textbox', { name: 'Editor text', exact: true })
    await text.click(); await key('Control_L', 'End'); await pinyin('zhongwen'); await key('space')
    await expect.poll(() => readFile(join(root, 'Notes/input.md'), 'utf8')).toBe('# Input\n\n中文')
    await page.screenshot({ path: join(artifacts!, '02-markdown-committed.png') })
    const observed = await events()
    expect(observed.filter(event => event.type === 'compositionstart' && event.trusted).length).toBeGreaterThanOrEqual(4)
    expect(observed.some(event => event.type === 'compositionupdate' && event.trusted && event.data === '中文')).toBe(true)
    // This Electron build reports untrusted compositionend even after trusted
    // native start/update. Keep that flag in evidence; verify committed files too.
    expect(observed.filter(event => event.type === 'compositionend' && /[\u3400-\u9fff]/.test(event.data)).length).toBeGreaterThanOrEqual(3)
    await capture()
    await app!.close(); app = undefined
    await launch()
    const restoredSource = page.getByRole('region', { name: 'Text editor', exact: true })
    if (await restoredSource.isVisible()) await restoredSource.getByRole('tab', { name: '中文', exact: true }).click()
    await expect(body()).toHaveText('你好')
    await expect(doc().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('中文')
    await doc().getByLabel('Document actions', { exact: true }).click()
    await doc().getByRole('button', { name: 'Open source editor', exact: true }).click()
    await openSourceFile(page, 'Notes/input.md')
    await expect(restoredSource.getByRole('textbox', { name: 'Editor text', exact: true })).toContainText('中文')
    await expect.poll(async () => documentText((await saved()).blocks)).toBe('你好')
    await expect.poll(() => readFile(join(root, 'Notes/input.md'), 'utf8')).toBe('# Input\n\n中文')
    await page.screenshot({ path: join(artifacts!, '03-reopened.png') })
    expect(errors).toEqual([])
  } finally {
    if (page && !page.isClosed()) {
      await capture()
      await page.screenshot({ path: join(artifacts!, 'last-state.png') }).catch(() => {})
    }
    await writeFile(join(artifacts!, 'events.json'), JSON.stringify({ composition, errors }, null, 2))
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
