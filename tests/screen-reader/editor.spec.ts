import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import { selectModule } from '../module-manager.js'
import { documentLibrary } from '../editor-actions.js'
import { waitForNativeStartup } from '../native-startup.js'
import { en } from '../../packages/runtime/src/i18n/en.js'
import { zh } from '../../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json')), exec = promisify(execFile)
const blockEn = createRequire(resolve('packages/editor/package.json'))('@blocknote/core/locales').en
type Accessible = { name: string; role: string; description: string; states: string[]; text?: string;
  selections?: Array<{ start: number; end: number; text: string }>; depth: number }
type Snapshot = { applications: Array<{ name: string; pid: number }>; requestedPids: number[]; rows: Accessible[] }

test('Orca exposes native and Markdown writing, table navigation, selection, saving and external-change review', async () => {
  const log = process.env.ROVE_TEST_SCREEN_READER_LOG, artifacts = process.env.ROVE_TEST_SCREEN_READER_ARTIFACTS
  if (!log || !artifacts) throw new Error('Run through the private Orca session driver')
  const root = await mkdtemp(join(tmpdir(), 'rove-editor-reader-')), profile = join(root, 'profile'), settings = join(profile, 'settings.json')
  for (const path of [profile, join(root, 'Notes')]) await mkdir(path, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const nativePath = join(root, 'Notes/reader.rove.json'), markdownPath = join(root, 'Notes/source.md')
  const text = (value: string) => [{ type: 'text', text: value, styles: {} }]
  const note = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Reader note',
    createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: {},
    blocks: [{ id: 'passage', type: 'paragraph', content: text('Native reader passage.') },
      { id: 'heading', type: 'heading', props: { level: 2 }, content: text('Reader section') },
      { id: 'table', type: 'table', content: { type: 'tableContent', rows: [
        { cells: [text('Cell alpha'), text('Cell beta')] }, { cells: [text('Cell gamma'), text('Cell delta')] },
      ] } }] }
  await writeFile(nativePath, JSON.stringify(note))
  await writeFile(markdownPath, '# Source reader\n\nMarkdown reader passage.\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '', XDG_SESSION_TYPE: 'x11' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'WAYLAND_DISPLAY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page | undefined
  const errors: string[] = [], consoleErrors: string[] = [], observations: Array<{ action: string; utterances: string[] }> = []
  const spoken = async () => (await readFile(log, 'utf8')).split('\n').filter(line => /SPEECH DISPATCHER: Speaking '.*' as string/.test(line))
  const since = async (offset: number) => (await spoken()).slice(offset).join('\n')
  const key = (...names: string[]) => exec('python3', [resolve('tests/screen-reader/native-key.py'), ...names])
  const snapshot = async (name: string) => {
    const pids = await app!.evaluate(({ BrowserWindow }) => [process.pid, ...BrowserWindow.getAllWindows().map(window => window.webContents.getOSProcessId())])
    const { stdout } = await exec('python3', [resolve('tests/screen-reader/atspi-snapshot.py'), ...pids.map(String)], { maxBuffer: 2 * 1024 * 1024 })
    const data = JSON.parse(stdout) as Snapshot
    expect(data.rows.length).toBeGreaterThan(0)
    await writeFile(join(artifacts, name + '-atspi.json'), JSON.stringify(data, null, 2) + '\n')
    return data
  }
  const record = async (action: string, offset: number) => {
    observations.push({ action, utterances: (await spoken()).slice(offset) })
    await writeFile(join(artifacts, 'editor-actions.json'), JSON.stringify(observations, null, 2) + '\n')
  }
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.focus())
    await expect.poll(() => app!.evaluate(({ app }) => app.isAccessibilitySupportEnabled())).toBe(true)
    await page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }).click()
    await selectModule(page, en['Text editor'])
    await page.getByRole('button', { name: en['Enable'], exact: true }).click()
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    const library = await documentLibrary(page)
    await library.getByRole('button').filter({ has: page.getByText(note.title, { exact: true }) }).click()
    const editor = page.getByRole('region', { name: en['Document editor'], exact: true })
    const title = editor.getByRole('textbox', { name: en['Document title'], exact: true })
    const body = editor.locator('.tiptap[contenteditable=true]')
    let offset = (await spoken()).length
    await title.focus()
    await expect.poll(() => since(offset)).toContain(en['Document title'])
    expect((await snapshot('native-title')).rows.some(row => row.name === en['Document title'] && row.states.includes('focused'))).toBe(true)
    await record('Native title focus', offset)
    offset = (await spoken()).length
    await key('Return')
    await expect(body).toBeFocused()
    expect((await snapshot('native-content')).rows.some(row => row.name === en['Document content'] && row.states.includes('focused'))).toBe(true)
    await expect.poll(() => since(offset)).toContain(en['Document content'])
    await record('Native content focus', offset)
    await key('Control_L', 'Home')
    offset = (await spoken()).length
    await key('End'); await key('x')
    await expect.poll(() => readFile(nativePath, 'utf8')).toContain('Native reader passage.x')
    await expect.poll(() => since(offset)).toContain(en['Saved locally'])
    await record('Native input and autosave', offset)
    offset = (await spoken()).length
    await key('Shift_L', 'Home')
    await expect.poll(() => since(offset)).toMatch(/selected/i)
    expect((await snapshot('native-selection')).rows.some(row => row.selections?.some(value => value.text === 'Native reader passage.x'))).toBe(true)
    await key('Control_L', 'b')
    await expect.poll(async () => JSON.parse(await readFile(nativePath, 'utf8')).blocks[0].content[0].styles.bold).toBe(true)
    await record('Keyboard passage selection and bold', offset)
    await key('Right')
    await body.locator('table tr').first().locator('td, th').first().click()
    offset = (await spoken()).length
    await key('Tab')
    const table = await snapshot('native-table')
    expect(table.rows.some(row => row.role === 'table')).toBe(true)
    expect(table.rows.some(row => row.selections?.some(value => value.text === 'Cell beta'))).toBe(true)
    // Tab selects the next cell. Ask Orca to read that selection with its
    // documented command; selection-delta speech alone is not reliable for Tab.
    await key('Insert', 'Shift_L', 'Up')
    await expect.poll(() => since(offset)).toContain('Cell beta')
    await record('Native next table cell and Orca read selection', offset)
    await page.screenshot({ path: join(artifacts, 'native-writing.png') })

    const beforeSuggestion = await readFile(nativePath, 'utf8')
    await body.locator('[data-id="passage"] .bn-inline-content').first().hover()
    await page.getByRole('button', { name: blockEn.side_menu.drag_handle_label, exact: true }).click()
    await page.getByRole('menuitem', { name: en['Suggest block changes'], exact: true }).click()
    const discussion = editor.getByRole('complementary', { name: en['Document comments'], exact: true })
    const privateBody = discussion.locator('[data-suggestion-editor] .tiptap[contenteditable=true]')
    offset = (await spoken()).length
    await privateBody.focus()
    await expect.poll(() => since(offset)).toContain(en['Suggested blocks'])
    expect((await snapshot('private-suggestion')).rows.some(row => row.name === en['Suggested blocks'] && row.states.includes('focused'))).toBe(true)
    await key('Control_L', 'End'); await key('x')
    await expect(privateBody).toContainText('Native reader passage.xx')
    await key('Control_L', 'z'); await expect(privateBody).toHaveText('Native reader passage.x')
    expect(await readFile(nativePath, 'utf8')).toBe(beforeSuggestion)
    await record('Named private suggestion input and undo without document writes', offset)
    await discussion.getByRole('button', { name: en['Close document panel'], exact: true }).click()

    const browse = await documentLibrary(page)
    const source = browse.getByRole('button').filter({ has: page.getByText('Source reader', { exact: true }) })
    offset = (await spoken()).length
    await source.focus(); await expect.poll(() => since(offset)).toContain('Source reader')
    await key('Return')
    await record('Keyboard document navigation', offset)
    const input = page.getByRole('textbox', { name: en['Editor text'], exact: true })
    offset = (await spoken()).length
    await input.focus(); await expect.poll(() => since(offset)).toContain(en['Editor text'])
    expect((await snapshot('markdown-content')).rows.some(row => row.name === en['Editor text'] && row.states.includes('focused'))).toBe(true)
    await record('Markdown content focus', offset)
    offset = (await spoken()).length
    await key('Control_L', 'End'); await key('x')
    await expect.poll(() => readFile(markdownPath, 'utf8')).toBe('# Source reader\n\nMarkdown reader passage.\nx')
    await expect.poll(() => since(offset)).toContain(en['File saved.'])
    await record('Markdown input and autosave', offset)
    await page.screenshot({ path: join(artifacts, 'markdown-writing.png') })
    const sourceEditor = page.getByRole('region', { name: en['Text editor'], exact: true })
    await sourceEditor.getByLabel(en['Editor actions'], { exact: true }).click()
    await sourceEditor.getByRole('button', { name: en['Editor settings'], exact: true }).click()
    const preferences = sourceEditor.getByRole('complementary', { name: en['Editor settings'], exact: true })
    await preferences.getByLabel(en['Automatically save workspace files'], { exact: true }).uncheck()
    await preferences.getByRole('button', { name: en['Apply editor preferences'], exact: true }).click()
    await expect(preferences.getByRole('status')).toHaveText(en['Editor preferences applied.'])
    await preferences.getByRole('button', { name: en['Close editor panel'], exact: true }).click()
    await input.focus()
    await key('y')
    await expect(page.getByRole('status').filter({ hasText: en['Unsaved changes'] })).toBeVisible()
    const local = '# Source reader\n\nMarkdown reader passage.\nxy', remote = '# Source reader\n\nOutside reader edit.\n'
    offset = (await spoken()).length
    await writeFile(markdownPath, remote)
    await expect(page.getByRole('alert')).toContainText(en['This file changed outside the editor. Both versions are retained.'])
    await expect.poll(() => since(offset)).toContain('Both versions are retained')
    await record('External change announcement', offset)
    const compare = page.getByRole('button', { name: en['Compare file versions'], exact: true })
    await compare.focus(); offset = (await spoken()).length; await key('Return')
    const comparison = page.getByRole('dialog', { name: en['Compare file versions'], exact: true })
    await expect.poll(() => since(offset)).toContain(en['Compare file versions'])
    await comparison.getByRole('textbox', { name: en['Your file version'], exact: true }).focus()
    await expect.poll(() => since(offset)).toContain(en['Your file version'])
    await expect(comparison.getByRole('textbox', { name: en['Your file version'], exact: true })).toHaveValue(local)
    await expect(comparison.getByRole('textbox', { name: en['Disk file version'], exact: true })).toHaveValue(remote)
    await snapshot('file-comparison'); await record('External change comparison', offset)
    await page.screenshot({ path: join(artifacts, 'file-comparison.png') })
    await key('Escape'); await expect(comparison).toHaveCount(0)
    await expect(compare).toBeFocused()
    expect(await readFile(markdownPath, 'utf8')).toBe(remote)
    await compare.press('Enter')
    await comparison.getByRole('button', { name: en['Keep my file version'], exact: true }).focus()
    await key('Return'); await expect(comparison).toHaveCount(0)
    await input.focus(); await key('Control_L', 's')
    await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(local)
    const returnLibrary = await documentLibrary(page)
    await returnLibrary.getByRole('button').filter({ has: page.getByText(note.title, { exact: true }) }).click()
    await expect(title).toHaveValue(note.title)
    const beforeLanguage = await readFile(nativePath, 'utf8')
    const translated = JSON.parse(await readFile(settings, 'utf8'))
    translated.locale = { preference: 'zh' }; await writeFile(settings, JSON.stringify(translated))
    const chinese = page.getByRole('region', { name: zh['Document editor'], exact: true })
    await expect(chinese).toBeVisible()
    await chinese.getByRole('textbox', { name: zh['Document title'], exact: true }).focus()
    offset = (await spoken()).length; await key('Return')
    expect((await snapshot('native-chinese')).rows.some(row => row.name === zh['Document content'] && row.states.includes('focused'))).toBe(true)
    await expect.poll(() => since(offset)).toContain(zh['Document content'])
    await record('Translated native content name', offset)
    expect(await readFile(nativePath, 'utf8')).toBe(beforeLanguage)
    await page.screenshot({ path: join(artifacts, 'native-chinese.png') })
    expect(errors).toEqual([])
    expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'editor-reader-result.json'), JSON.stringify({ status: 'passed',
      scope: 'Actual Orca speech-provider output and AT-SPI focus with native X11 input; ALSA null audio',
      audibleOutputQualified: false, actions: observations.map(item => item.action) }, null, 2) + '\n')
  } catch (error) {
    if (app && page && !page.isClosed()) {
      await snapshot('failure').catch(() => {})
      await page.screenshot({ path: join(artifacts, 'editor-failure.png') }).catch(() => {})
    }
    throw error
  } finally {
    await writeFile(join(artifacts, 'editor-errors.json'), JSON.stringify({ errors, consoleErrors }, null, 2) + '\n')
    await writeFile(join(artifacts, 'editor-utterances.json'), JSON.stringify(await spoken(), null, 2) + '\n')
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
