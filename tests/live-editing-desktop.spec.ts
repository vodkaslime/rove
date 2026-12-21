import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { documentLibrary } from './editor-actions.js'
import { openWorkspacePicker } from './workbench-actions.js'
import { en } from '../packages/runtime/src/i18n/en.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('independent networked desktops edit, save, undo and follow the same Markdown file through the original authenticated Host', async () => {
  test.setTimeout(240000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-live-editing-desktop-')), root = join(directory, 'workspace'), evidence = test.info().outputPath('evidence')
  await mkdir(join(root, 'Notes'), { recursive: true }); await mkdir(evidence, { recursive: true })
  const original = '\ufeff# Shared\r\n\nWriting\r\n'
  await writeFile(join(root, 'Notes/shared.md'), original)
  const applications: ElectronApplication[] = [], errors: string[] = [], pids: number[] = []
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  const editor = (page: Page) => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const canvas = (page: Page) => editor(page).getByRole('textbox', { name: 'Editor text', exact: true })
  const live = (page: Page) => editor(page).getByRole('complementary', { name: 'Live editing', exact: true })
  const read = () => readFile(join(root, 'Notes/shared.md'), 'utf8')
  const launch = async (name: string) => {
    const profile = join(directory, name), workspace = join(profile, 'workspace'), settings = join(profile, 'settings.json')
    await mkdir(workspace, { recursive: true }); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
    const app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    applications.push(app); pids.push(app.process().pid!)
    const local = await app.firstWindow(); await waitForNativeStartup(local)
    await openWorkspacePicker(local)
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const dialog = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await dialog.getByLabel('Host sign-in URL', { exact: true }).fill(host!.loginUrl)
    const opening = app.waitForEvent('window'); await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    const page = await opening
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.getByRole('button', { name: 'Modules', exact: true })).toBeVisible({ timeout: 45000 })
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 920)))
    const hideAgent = page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }); if (await hideAgent.isVisible()) await hideAgent.click()
    return { app, page }
  }
  const open = async (page: Page) => {
    await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true }); if (await enable.isVisible()) await enable.click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const nav = await documentLibrary(page)
    await nav.getByRole('button').filter({ has: page.getByText('Notes/shared.md', { exact: true }) }).click()
    await editor(page).getByLabel('Markdown view', { exact: true }).selectOption('source')
    await expect(canvas(page)).toBeVisible()
  }
  const showLive = async (page: Page) => {
    const actions = editor(page).getByLabel('Editor actions', { exact: true })
    await (await actions.count() ? actions : editor(page).getByLabel('Document actions', { exact: true })).click()
    await editor(page).getByRole('button', { name: 'Live editing', exact: true }).first().click()
    await expect(live(page)).toBeVisible()
  }
  const reviewOutside = async (page: Page) => {
    await editor(page).getByRole('button', { name: 'Compare file versions', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Compare file versions', exact: true })
    await expect(dialog.getByLabel('Disk file version', { exact: true })).toHaveValue('# Outside change\n')
    await dialog.getByRole('button', { name: 'Use disk file version', exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }
  try {
    host = await remoteWorkspaceHost(root)
    const a = await launch('first'), b = await launch('second')
    expect(a.app.process().pid).not.toBe(b.app.process().pid)
    for (const { page } of [a, b]) {
      await open(page); await showLive(page)
      await live(page).getByLabel(en['Live editing name'], { exact: true }).fill(page === a.page ? 'Ada' : 'Lin')
      await live(page).getByRole('button', { name: 'Join live editing', exact: true }).click()
      await expect(live(page)).toContainText('Live editing connected')
      await live(page).getByRole('button', { name: 'Close editor panel', exact: true }).click()
    }
    await showLive(a.page)
    const people = live(a.page).getByRole('list', { name: en['People in this document'], exact: true })
    await expect(people.locator('li')).toHaveCount(2); await expect(people).toContainText('Lin')
    await live(a.page).getByRole('button', { name: en['Close editor panel'], exact: true }).click()
    await canvas(b.page).click(); await b.page.keyboard.press('Control+Home'); await b.page.keyboard.press('ArrowDown'); await b.page.keyboard.press('ArrowDown'); await b.page.keyboard.press('Home'); await b.page.keyboard.press('Shift+End')
    await expect(canvas(a.page).locator('.rove-live-caret[title="Lin"]')).toHaveCount(1)
    await expect.poll(async () => (await canvas(a.page).locator('.rove-live-selection').allTextContents()).join('')).toBe('Writing')
    expect(await read()).toBe(original)
    await a.page.screenshot({ path: join(evidence, 'markdown-peer-selection.png') })
    await editor(a.page).getByLabel(en['Markdown view'], { exact: true }).selectOption('live')
    await expect(canvas(a.page).locator('.rove-live-caret[title="Lin"]')).toHaveCount(1)
    await expect.poll(async () => (await canvas(a.page).locator('.rove-live-selection').allTextContents()).join('')).toBe('Writing')
    await a.page.screenshot({ path: join(evidence, 'markdown-peer-live.png') })
    await editor(a.page).getByLabel(en['Markdown view'], { exact: true }).selectOption('source')
    await Promise.all([a, b].map(async ({ page }, index) => {
      await canvas(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.insertText(index ? 'RIGHT' : 'LEFT')
    }))
    await expect.poll(read).toMatch(/(?:LEFTRIGHT|RIGHTLEFT)$/)
    for (const { page } of [a, b]) { await expect(canvas(page)).toContainText('LEFT'); await expect(canvas(page)).toContainText('RIGHT') }
    const together = await read(); expect(together.startsWith(original)).toBe(true)
    await canvas(a.page).click(); await a.page.keyboard.press('Control+z'); await expect.poll(read).toBe(original + 'RIGHT')
    await expect(canvas(b.page)).not.toContainText('LEFT')
    await a.page.keyboard.press('Control+Shift+z'); await expect.poll(read).toBe(together)
    await showLive(b.page); await live(b.page).getByRole('button', { name: 'Leave live editing', exact: true }).click()
    await live(b.page).getByRole('button', { name: 'Follow live changes', exact: true }).click()
    await expect(live(b.page)).toContainText('Following live changes'); await expect(canvas(b.page)).toHaveAttribute('contenteditable', 'false')
    await canvas(a.page).click(); await a.page.keyboard.press('Control+End'); await a.page.keyboard.insertText(' watched')
    await expect.poll(read).toBe(together + ' watched'); await expect(canvas(b.page)).toContainText('watched')
    await a.page.screenshot({ path: join(evidence, 'writer-dark.png') }); await b.page.screenshot({ path: join(evidence, 'reader-dark.png') })
    await writeFile(join(root, 'Notes/shared.md'), '# Outside change\n')
    await showLive(a.page); await expect(live(a.page)).toContainText('Live editing needs attention')
    await expect(canvas(a.page).locator('.rove-live-caret')).toHaveCount(0)
    await expect(live(a.page).getByRole('list', { name: en['People in this document'], exact: true })).toHaveCount(0)
    await live(a.page).getByRole('button', { name: 'Leave live editing', exact: true }).click()
    await reviewOutside(a.page)
    await expect(canvas(a.page)).toContainText('Outside change')
    await live(a.page).getByRole('button', { name: 'Join live editing', exact: true }).click(); await expect(live(a.page)).toContainText('Live editing connected')
    await live(b.page).getByRole('button', { name: 'Leave live editing', exact: true }).click()
    await reviewOutside(b.page)
    await live(b.page).getByRole('button', { name: 'Follow live changes', exact: true }).click(); await expect(canvas(b.page)).toContainText('Outside change')
    await a.page.screenshot({ path: join(evidence, 'reviewed-new-epoch.png') })
    await expect(live(a.page).getByRole('list', { name: en['People in this document'], exact: true }).locator('li')).toHaveCount(2)
    await expect(live(b.page).getByLabel(en['Live editing name'], { exact: true })).toHaveValue('Lin')
    await live(b.page).getByRole('button', { name: en['Leave live editing'], exact: true }).click()
    await expect(live(a.page).getByRole('list', { name: en['People in this document'], exact: true }).locator('li')).toHaveCount(1)
    await expect(canvas(a.page).locator('.rove-live-caret')).toHaveCount(0)
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ pids, distinctProcesses: new Set(pids).size === 2, savedTogether: together, finalText: await read(), pageErrors: errors }, null, 2))
  } catch (error) {
    for (const [index, app] of applications.entries()) for (const [window, page] of app.windows().entries()) {
      await page.screenshot({ path: join(evidence, `failure-${index}-${window}.png`), mask: [page.locator('input')] }).catch(() => {})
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
