import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown panes retain independent private comments and only resume a withdrawn pane draft', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-comment-panes-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'writing.md'), original = '# Pane discussions\n\nFirst passage.\n\nSecond passage.\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, original)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false
  const errors: string[] = []
  const workspace = () => page.locator('[data-editor-toolbar]').locator('..')
  const pane = (slot: number) => workspace().locator(`[data-source-pane][data-document-pane="${slot}"]`)
  const content = (slot: number) => pane(slot).locator('.cm-content')
  const panel = (slot: number) => pane(slot).getByRole('complementary', { name: 'Document comments', exact: true })
  const composer = (slot: number) => panel(slot).locator('[data-comment-composer] .bn-editor[contenteditable=true]')
  const action = async (name: string) => { await workspace().getByLabel('Editor actions', { exact: true }).click(); await workspace().getByRole('button', { name, exact: true }).click() }
  const closePanel = async () => { const close = workspace().getByRole('button', { name: 'Close document panel', exact: true }); if (await close.isVisible()) await close.click() }
  const show = async (slot: number) => { await content(slot).focus(); await action('Document comments'); await expect(panel(slot)).toBeVisible() }
  const select = async (slot: number, word: string) => {
    await closePanel(); await content(slot).press('Control+Home'); await content(slot).press('Control+f')
    const search = pane(slot).getByRole('textbox', { name: 'Find', exact: true }); await search.fill(word); await search.press('Enter')
    await expect(pane(slot).locator('.cm-searchMatch-selected')).toHaveText(word); await search.press('Escape')
    await page.keyboard.press('Control+Alt+m'); await expect(composer(slot)).toBeVisible()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (first) {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'writing.md')
    }
    first = false
  }
  try {
    await launch(); await select(0, 'First'); await composer(0).fill('Left private draft.')
    await closePanel(); await action('Open in other pane'); await expect(workspace().locator('[data-source-pane]')).toHaveCount(2)
    await select(1, 'Second'); await composer(1).fill('Right private draft.')
    expect(await readFile(path, 'utf8')).toBe(original)
    await app!.close(); app = undefined; await launch()
    await expect(workspace().locator('[data-source-pane]')).toHaveCount(2)
    await show(0); await expect(composer(0)).toHaveText('Left private draft.')
    await panel(0).getByRole('button', { name: 'Discard comment', exact: true }).click()
    await expect(panel(0).getByRole('button', { name: 'Continue draft from other pane', exact: true })).toHaveCount(0)
    await closePanel(); await show(1); await expect(composer(1)).toHaveText('Right private draft.')
    await closePanel(); await show(0)
    await pane(1).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    await expect(workspace().locator('[data-source-pane]')).toHaveCount(1)
    await panel(0).getByRole('button', { name: 'Continue draft from other pane', exact: true }).click()
    await expect(composer(0)).toHaveText('Right private draft.')
    await expect(panel(0).locator('blockquote')).toHaveText('Second')
    await page.screenshot({ path: join(evidence, '01-resumed-withdrawn-pane.png') })
    await panel(0).getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect.poll(async () => Object.keys(readMarkdownComments(await readFile(path, 'utf8')).threads).length).toBe(1)
    const thread = Object.values(readMarkdownComments(await readFile(path, 'utf8')).threads)[0]!
    expect(thread.quote).toBe('Second'); expect(JSON.stringify(thread.comments)).toContain('Right private draft.'); expect(JSON.stringify(thread.comments)).not.toContain('Left private draft.')
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, thread }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
