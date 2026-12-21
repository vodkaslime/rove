import { openSourceFile, saveSourceAs } from './editor-actions.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
type Desktop = { page(): Page; root: string; settings: string; artifacts: string; app(): ElectronApplication; restart(): Promise<void>; openEditor(): Promise<void> }
async function desktop(name: string, seed: (root: string) => Promise<void>, work: (context: Desktop) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/markdown-files-desktop', name)
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await seed(root)
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const openEditor = async () => {
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (!(await editor(page).isVisible())) {
      const documents = page.getByRole('region', { name: 'Document editor', exact: true })
      await documents.getByLabel('Document actions', { exact: true }).click()
      await documents.getByRole('button', { name: 'Open source editor', exact: true }).click()
    }
    await expect(editor(page)).toBeVisible()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-14000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await openEditor(); first = false
  }
  try {
    await launch()
    await work({ page: () => page, root, settings, artifacts, app: () => app!, openEditor, restart: async () => { await app!.close(); app = undefined; await launch() } })
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}) }
    console.error({ errors, consoleErrors, stderr }); throw error
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
}
const editor = (page: Page) => page.getByRole('region', { name: 'Text editor', exact: true })
const text = (page: Page) => editor(page).getByRole('textbox', { name: 'Editor text', exact: true })
async function open(page: Page, path: string) {
  await openSourceFile(page, path)
  await expect(editor(page).getByRole('tab', { name: new RegExp(path.split('/').at(-1)!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })).toHaveAttribute('aria-selected', 'true')
}
async function autoSave(page: Page, enabled: boolean) {
  await editor(page).getByRole('button', { name: 'Editor settings', exact: true }).click()
  const settings = editor(page).getByRole('complementary', { name: 'Editor settings', exact: true })
  await settings.getByLabel('Automatically save workspace files', { exact: true }).setChecked(enabled)
  await settings.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
  await expect(settings.getByRole('status')).toHaveText('Editor preferences applied.')
  await settings.getByRole('button', { name: 'Close editor panel', exact: true }).click()
}

test('Markdown presentation preserves source bytes, edits local content and autosaves ordinary files through restart', async () => {
  test.setTimeout(180000)
  const original = '\ufeff---\r\ntitle: "Source preserved"\ncustom: [one, two]\r\n---\n# Local Markdown\r\n\nA **bold** paragraph with *emphasis* and `code`.\n- [ ] Remember this\r\n![Local illustration](./image.svg)\n[Open another note](./other.md)\n\n| Name | Value |\n| --- | --- |\n| exact | syntax |\n\n[[unsupported-wiki-link]]\n<widget data-custom="preserved" />\n<script>window.markdownExecuted = true</script>'
  await desktop('writing', async root => {
    await writeFile(join(root, 'notes.md'), original)
    await writeFile(join(root, 'other.md'), '# Another note\nLinked file\n')
    await writeFile(join(root, 'plain.txt'), 'Plain file\n')
    await writeFile(join(root, 'image.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="70"><rect width="140" height="70" fill="#a5bd24"/></svg>')
  }, async context => {
    let page = context.page()
    const disk = () => readFile(join(context.root, 'notes.md'), 'utf8')
    const modified = (await stat(join(context.root, 'notes.md'), { bigint: true })).mtimeNs
    await open(page, 'notes.md')
    await expect(editor(page).getByLabel('Markdown view', { exact: true })).toHaveValue('live')
    const picture = editor(page).getByRole('img', { name: 'Local illustration', exact: true })
    await expect(picture).toBeVisible()
    await expect.poll(() => picture.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(140)
    await expect(editor(page).locator('.rove-md-heading-1')).toContainText('Local Markdown')
    await expect(editor(page).locator('.rove-md-strong')).toContainText('bold')
    await editor(page).getByLabel('Markdown view', { exact: true }).selectOption('source')
    await expect(text(page)).toContainText('![Local illustration](./image.svg)')
    await editor(page).getByLabel('Markdown view', { exact: true }).selectOption('live')
    await expect(picture).toBeVisible()
    expect(await disk()).toBe(original)
    expect((await stat(join(context.root, 'notes.md'), { bigint: true })).mtimeNs).toBe(modified)
    expect(await page.evaluate(() => Reflect.get(window, 'markdownExecuted'))).toBeUndefined()
    await page.screenshot({ path: join(context.artifacts, '01-live-markdown.png') })

    await editor(page).getByRole('checkbox', { name: 'Toggle Markdown checkbox', exact: true }).check()
    const checked = original.replace('- [ ] Remember', '- [x] Remember')
    await expect.poll(disk).toBe(checked)
    await text(page).press('Control+z'); await expect.poll(disk).toBe(original)
    await editor(page).getByLabel('Markdown view', { exact: true }).selectOption('source')
    const heading = editor(page).locator('.cm-line').filter({ hasText: /^# Local Markdown$/ })
    await heading.click(); await page.keyboard.press('Home'); await page.keyboard.press('Shift+End'); await page.keyboard.insertText('# Updated Markdown')
    const updated = original.replace('# Local Markdown', '# Updated Markdown')
    await expect.poll(disk).toBe(updated)
    await text(page).press('Control+z'); await expect.poll(disk).toBe(original)
    await text(page).press('Control+Shift+z'); await expect.poll(disk).toBe(updated)
    await text(page).press('Control+Home'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Control+Shift+End')
    await page.keyboard.press('Control+b')
    const formatted = updated.replace('# Updated Markdown', '# **Updated Markdown**')
      .replace('A **bold** paragraph with *emphasis* and `code`.', '**A bold paragraph with *emphasis* and** `code`**.**')
      .replace('Remember this', '**Remember this**').replace('[Open another note]', '[**Open another note**]')
      .replace('| Name | Value |', '| **Name** | **Value** |').replace('| exact | syntax |', '| **exact** | **syntax** |')
    await expect.poll(disk).toBe(formatted)
    await text(page).press('Control+z'); await expect.poll(disk).toBe(updated)
    await text(page).press('Control+Shift+z'); await expect.poll(disk).toBe(formatted)
    await text(page).press('Control+z'); await expect.poll(disk).toBe(updated)
    // Literal HTML remains protected even at end-of-file. Formatting never wraps
    // metadata, code or unknown Wiki source just because the selection spans it.
    await text(page).press('Control+End'); await page.keyboard.press('Control+b')
    await expect(editor(page)).toContainText('Select complete words or prose to apply this Markdown format.')
    expect(await disk()).toBe(updated)
    await editor(page).getByLabel('Markdown view', { exact: true }).selectOption('live')
    await editor(page).locator('[data-markdown-link="./other.md"]').click({ modifiers: ['Control'] })
    await expect(text(page)).toContainText('Linked file')
    await open(page, 'plain.txt')
    const geometryWatch = await editor(page).locator('.cm-editor').evaluateHandle(node => {
      const heights = new Set([node.getBoundingClientRect().height]), observer = new ResizeObserver(() => heights.add(node.getBoundingClientRect().height))
      observer.observe(node); return { heights, observer }
    })
    await text(page).fill('Plain file saves automatically\n')
    await expect.poll(() => readFile(join(context.root, 'plain.txt'), 'utf8')).toBe('Plain file saves automatically\n')
    expect(await geometryWatch.evaluate(watch => { watch.observer.disconnect(); return [...watch.heights] })).toHaveLength(1)
    await geometryWatch.dispose()
    await open(page, 'notes.md')
    await editor(page).getByLabel('Markdown view', { exact: true }).selectOption('source')
    await context.restart(); page = context.page()
    await expect(editor(page).getByLabel('Markdown view', { exact: true })).toHaveValue('source')
    await expect(text(page)).toContainText('Updated Markdown')
    expect(await disk()).toBe(updated)
    await editor(page).getByLabel('Markdown view', { exact: true }).selectOption('live')
    await expect.poll(() => editor(page).getByRole('img', { name: 'Local illustration', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(140)
    const settings = JSON.parse(await readFile(context.settings, 'utf8'))
    await writeFile(context.settings, JSON.stringify({ ...settings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await context.app().evaluate(({ BrowserWindow }) => { const window = BrowserWindow.getAllWindows()[0]!; window.setMinimumSize(320, 360); window.setContentSize(900, 740) })
    const localized = page.getByRole('region', { name: '文本编辑器', exact: true })
    await expect(localized.getByRole('combobox', { name: 'Markdown 视图', exact: true })).toBeInViewport()
    const header = localized.locator('[data-editor-toolbar]')
    await expect(header).toBeInViewport()
    const geometry = await header.evaluate(node => ({ height: node.getBoundingClientRect().height, tabs: node.querySelector('[role=tablist]')!.getBoundingClientRect().width, width: node.getBoundingClientRect().width }))
    expect(geometry.height).toBeLessThan(48)
    expect(geometry.tabs).toBeGreaterThan(geometry.width * .4)
    await expect.poll(() => header.evaluate(node => {
      const strip = node.querySelector('[role=tablist]')!.getBoundingClientRect(), active = node.querySelector('[data-selected=true]')!.getBoundingClientRect()
      return active.left >= strip.left - 1 && active.right <= strip.right + 1
    })).toBe(true)
    await localized.getByLabel(zh['Editor actions'], { exact: true }).click()
    await localized.getByRole('button', { name: zh['Switch document'], exact: true }).click()
    await expect(page.getByRole('dialog', { name: zh['Switch document'], exact: true }).getByRole('combobox')).toBeFocused()
    await page.keyboard.press('Escape')
    await page.screenshot({ path: join(context.artifacts, '02-live-markdown-chinese-light.png') })
  })
})

test('workspace files refresh outside edits, review conflicts, save copies and retain drafts across module stop', async () => {
  test.setTimeout(180000)
  await desktop('conflicts', async root => {
    await writeFile(join(root, 'shared.txt'), 'Alpha\nMiddle\nOmega\n')
    await writeFile(join(root, 'rewritten.md'), 'Alpha\r\nMiddle\n')
  }, async context => {
    let page = context.page()
    const path = join(context.root, 'shared.txt'), disk = () => readFile(path, 'utf8')
    await open(page, 'shared.txt')
    await text(page).press('Control+Home'); await page.keyboard.insertText('Local ')
    await expect.poll(disk).toBe('Local Alpha\nMiddle\nOmega\n')
    await writeFile(path, 'Local Alpha\nMiddle\nOutside\n')
    await expect(text(page)).toContainText('Outside', { timeout: 10000 })
    await text(page).press('Control+z'); await expect.poll(disk).toBe('Alpha\nMiddle\nOutside\n')
    await autoSave(page, false)
    await text(page).fill('Mine\nMiddle\nOutside\n')
    await writeFile(path, 'Alpha\nMiddle\nRemote\n')
    await expect(editor(page).getByRole('button', { name: 'Compare file versions', exact: true })).toBeVisible({ timeout: 10000 })
    await editor(page).getByRole('button', { name: 'Compare file versions', exact: true }).click()
    const comparison = () => page.getByRole('dialog', { name: 'Compare file versions', exact: true })
    await expect(comparison().getByLabel('Your file version', { exact: true })).toHaveValue('Mine\nMiddle\nOutside\n')
    await expect(comparison().getByLabel('Disk file version', { exact: true })).toHaveValue('Alpha\nMiddle\nRemote\n')
    await comparison().getByRole('button', { name: 'Merge file changes', exact: true }).click()
    await expect(comparison()).toHaveCount(0)
    await expect(editor(page).locator('.cm-line')).toHaveText(['Mine', 'Middle', 'Remote', ''])
    await text(page).press('Control+z'); await expect(editor(page).locator('.cm-line')).toHaveText(['Mine', 'Middle', 'Outside', ''])
    await text(page).press('Control+Shift+z')
    await autoSave(page, true); await expect.poll(disk).toBe('Mine\nMiddle\nRemote\n')

    await autoSave(page, false)
    await text(page).fill('My overlap\nMiddle\nRemote\n')
    await writeFile(path, 'Their overlap\nMiddle\nRemote\n')
    await editor(page).getByRole('button', { name: 'Compare file versions', exact: true }).click({ timeout: 10000 })
    await comparison().getByRole('button', { name: 'Merge file changes', exact: true }).click()
    await expect(comparison().getByRole('alert')).toContainText('overlap')
    await writeFile(path, 'Newer outside\nMiddle\nRemote\n')
    await expect(comparison().getByRole('button', { name: 'Keep my file version', exact: true })).toBeDisabled({ timeout: 10000 })
    await page.screenshot({ path: join(context.artifacts, '01-stale-comparison.png') })
    await comparison().getByRole('button', { name: 'Close file comparison', exact: true }).click()
    await editor(page).getByRole('button', { name: 'Compare file versions', exact: true }).click()
    await comparison().getByRole('button', { name: 'Use disk file version', exact: true }).click()
    await expect(text(page)).toContainText('Newer outside')
    await text(page).press('Control+z'); await expect(text(page)).toContainText('My overlap')
    // Save As preserves the outside file, while subsequent writes follow the new path.
    await saveSourceAs(page, 'copy.txt')
    await expect.poll(() => readFile(join(context.root, 'copy.txt'), 'utf8').catch(() => '')).toBe('My overlap\nMiddle\nRemote\n')
    expect(await disk()).toBe('Newer outside\nMiddle\nRemote\n')
    await text(page).fill('Draft retained across stop\n')
    await selectModule(page, 'Text editor')
    await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await context.openEditor()
    await expect(text(page)).toContainText('Draft retained across stop')
    expect(await readFile(join(context.root, 'copy.txt'), 'utf8')).toBe('My overlap\nMiddle\nRemote\n')
    await autoSave(page, true)
    await expect.poll(() => readFile(join(context.root, 'copy.txt'), 'utf8')).toBe('Draft retained across stop\n')
    await open(page, 'rewritten.md')
    await editor(page).getByLabel('Markdown view', { exact: true }).selectOption('source')
    await text(page).press('Control+Home'); await page.keyboard.press('Shift+End'); await page.keyboard.insertText('Local')
    const rewritten = join(context.root, 'rewritten.md')
    await expect.poll(() => readFile(rewritten, 'utf8')).toBe('Local\r\nMiddle\n')
    await writeFile(rewritten, 'Local\nMiddle\n')
    await expect(editor(page).getByRole('status')).toContainText('markdown · UTF-8 · LF', { timeout: 10000 })
    await text(page).press('Control+z'); await expect.poll(() => readFile(rewritten, 'utf8')).toBe('Alpha\nMiddle\n')
    await text(page).press('Control+Shift+z'); await expect.poll(() => readFile(rewritten, 'utf8')).toBe('Local\nMiddle\n')
    await open(page, 'copy.txt')
    await context.restart(); page = context.page()
    await expect(text(page)).toContainText('Draft retained across stop')
    expect(await disk()).toBe('Newer outside\nMiddle\nRemote\n')
    await expect(editor(page).getByRole('alert')).toHaveCount(0)
    await autoSave(page, false)
    await text(page).fill('A draft to discard')
    await editor(page).getByLabel('Editor actions', { exact: true }).click()
    await editor(page).getByText('Discard changes…', { exact: true }).click()
    await editor(page).getByRole('button', { name: 'Discard draft and open', exact: true }).click()
    await expect(text(page)).toContainText('Draft retained across stop')
    expect(await readFile(join(context.root, 'copy.txt'), 'utf8')).toBe('Draft retained across stop\n')
  })
})
