import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown lists and code support direct writing, real clipboard, local bytes, reading and retained drafts', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-writing-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff# Writing structure\r\n\r\nA retained paragraph.\r\n\r\n- Parent\r\n  - Nested\r\n- [ ] Check me\r\n\r\n3. Third\r\n9. Fourth\r\n10. [ ] Numbered check\r\n\r\n```ts\r\nconst value = 1\r\n\r\n// **literal**, [link](unchanged)\r\n```\r\n# After code\r\n\r\n> ```js\r\n> quoted()\r\n>\r\n>   indented()\r\n> ```\r\n\r\n- Container\r\n\r\n  ```python\r\n  first()\r\n\r\n    second()\r\n  ```\r\n\r\n```\r\n```\r\n\r\n~~~customlang\n<button>literal</button>\n'
  await writeFile(join(root, 'writing.md'), original)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const pids: number[] = [], errors: string[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const content = () => editor().locator('.cm-content')
  const mode = () => editor().getByLabel(t('Markdown view'), { exact: true })
  const header = (language: string) => editor().getByRole('group', { name: t('Code block'), exact: true }).filter({ has: page.locator('.rove-markdown-code-language').filter({ hasText: new RegExp('^' + language + '$') }) })
  const disk = () => readFile(join(root, 'writing.md'), 'utf8')
  const action = async (name: keyof typeof en) => {
    await editor().getByLabel(t('Editor actions'), { exact: true }).click()
    await editor().getByRole('button', { name: t(name), exact: true }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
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
  const find = async (text: string) => {
    await content().press('Control+Home'); await content().press('Control+f')
    const search = editor().getByRole('textbox', { name: t('Find'), exact: true })
    await search.fill(''); await search.pressSequentially(text); await search.press('Enter')
    await expect(editor().locator('.cm-searchMatch-selected')).toHaveText(text)
    await search.press('Escape')
  }
  const preference = async (enabled: boolean) => {
    await action('Editor settings')
    const panel = editor().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await panel.getByLabel(t('Automatically save workspace files'), { exact: true }).setChecked(enabled)
    await panel.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(panel).toContainText(t('Editor preferences applied.')); await panel.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
  }
  const copyCode = async (language: string, expected: string) => {
    await header(language).getByRole('button', { name: t('Copy code'), exact: true }).click()
    await expect(header(language).getByRole('status')).toHaveText(t('Copied'))
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(expected)
  }
  try {
    await launch(); await content().press('Control+Home')
    await expect(header('ts')).toBeVisible(); await expect(content()).not.toContainText('```ts')
    await expect(editor().locator('.rove-markdown-bullet')).toHaveCount(3)
    await expect(content()).toContainText('3. Third'); await expect(content()).toContainText('4. Fourth')
    await expect(content().locator('.cm-line').filter({ hasText: 'Numbered check' }).locator('.rove-markdown-number')).toHaveText('5.')
    await expect(editor().locator('.rove-md-code-line.rove-md-blank')).toHaveCount(0)
    const spacing = await content().locator('.rove-md-blank').first().evaluate(node => ({ blank: node.getBoundingClientRect().height, prose: parseFloat(getComputedStyle(node.parentElement!).lineHeight) }))
    expect(spacing.blank).toBeLessThan(spacing.prose)
    const codeLine = content().locator('.cm-line').filter({ hasText: /^const value = 1$/ })
    await expect(codeLine.locator('span')).not.toHaveCount(0)
    await expect(content().locator('.cm-line').filter({ hasText: '// **literal**' }).locator('.rove-md-link')).toHaveCount(0)
    await copyCode('ts', 'const value = 1\n\n// **literal**, [link](unchanged)')
    expect(await disk()).toBe(original)
    await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: () => Promise.reject(new DOMException('Clipboard denied', 'NotAllowedError')) }))
    await header('ts').getByRole('button', { name: t('Copy code'), exact: true }).click()
    await expect(header('ts').getByRole('status')).toHaveText(t('Copy failed. Select the code and copy it manually.'))
    expect(await disk()).toBe(original)
    await page.evaluate(() => Reflect.deleteProperty(navigator.clipboard, 'writeText'))
    await copyCode('ts', 'const value = 1\n\n// **literal**, [link](unchanged)')
    await page.screenshot({ path: join(evidence, '01-live-writing.png') })
    await find('Fourth'); await expect(content()).toContainText('9. Fourth')
    await content().press('Control+Home'); await expect(content()).toContainText('4. Fourth')
    await find('const value = 1'); await page.keyboard.insertText('const value = 2')
    await expect.poll(disk).toBe(original.replace('value = 1', 'value = 2'))
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(original.replace('value = 1', 'value = 2'))
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await content().press('Control+Home'); await header('ts').getByRole('button', { name: t('Edit code source'), exact: true }).click()
    await content().press('Home'); await content().press('Shift+End')
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('```ts')
    await page.keyboard.insertText('```json'); await content().press('Control+Home')
    await expect(header('json')).toBeVisible(); await expect.poll(disk).toBe(original.replace('```ts', '```json'))
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await content().press('Control+Home'); await content().locator('.cm-line').filter({ hasText: 'Check me' }).getByRole('checkbox', { name: t('Toggle Markdown checkbox'), exact: true }).check()
    await expect.poll(disk).toBe(original.replace('[ ]', '[x]'))
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await mode().selectOption('reading'); await content().press('Control+Home')
    await expect(editor().getByRole('button', { name: t('Edit code source'), exact: true })).toHaveCount(0)
    await expect(content()).not.toContainText('```'); await expect(editor().locator('.rove-md-heading-1').filter({ hasText: 'After code' })).toHaveCount(1)
    await expect(content().locator('.cm-line').filter({ hasText: 'Check me' }).getByRole('checkbox', { name: t('Toggle Markdown checkbox'), exact: true })).toBeDisabled()
    await copyCode('ts', 'const value = 1\n\n// **literal**, [link](unchanged)')
    await find('quoted()'); await copyCode('js', 'quoted()\n\n  indented()')
    await find('first()'); await copyCode('python', 'first()\n\n  second()')
    await content().press('Control+End'); await copyCode('customlang', '<button>literal</button>\n')
    await expect(content().getByRole('button', { name: 'literal', exact: true })).toHaveCount(0)
    await content().press('Control+Home'); await page.screenshot({ path: join(evidence, '02-reading-writing.png') })
    await content().press('Control+a'); await content().press('Control+c')
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(original)
    await mode().selectOption('source'); await content().press('Control+Home'); await expect(content()).toContainText('```ts'); await expect(content()).toContainText('9. Fourth')
    await content().press('Control+a'); await content().press('Control+x')
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(original)
    await expect.poll(disk).toBe(''); await content().press('Control+z'); await expect.poll(disk).toBe(original)
    expect(await disk()).toBe(original); await mode().selectOption('live'); await preference(false)
    await find('const value = 1'); await page.keyboard.insertText('const value = 3'); await content().press('Control+Home')
    expect(await disk()).toBe(original)
    await app!.close(); app = undefined; await launch()
    await content().press('Control+Home'); await copyCode('ts', 'const value = 3\n\n// **literal**, [link](unchanged)'); expect(await disk()).toBe(original)
    await content().press('Control+s'); await expect.poll(disk).toBe(original.replace('value = 1', 'value = 3'))
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await content().press('Control+Home'); await copyCode('ts', 'const value = 3\n\n// **literal**, [link](unchanged)')
    await expect(editor().locator('.cm-gutters')).toHaveCount(0)
    await mode().selectOption('source'); await content().press('Control+Home')
    const gutter = await editor().locator('.cm-lineNumbers .cm-gutterElement').evaluateAll(nodes => nodes.filter(node => /^\d+$/.test(node.textContent ?? '') && getComputedStyle(node).visibility !== 'hidden').map(node => {
      const range = document.createRange(); range.selectNodeContents(node); const rect = range.getBoundingClientRect()
      return { line: node.textContent, top: rect.top, bottom: rect.bottom }
    }))
    expect(gutter.length).toBeGreaterThan(5)
    for (let index = 1; index < gutter.length; index++) expect(gutter[index]!.top).toBeGreaterThanOrEqual(gutter[index - 1]!.bottom - 0.5)
    await writeFile(join(evidence, 'gutter-geometry.json'), JSON.stringify(gutter, null, 2))
    await mode().selectOption('live'); await content().press('Control+Home')
    await expect(editor().locator('.cm-gutters')).toHaveCount(0)
    await page.screenshot({ path: join(evidence, '03-chinese-writing.png') })
    await header('ts').getByRole('button', { name: t('Edit code source'), exact: true }).focus(); await page.keyboard.press('Enter')
    await expect(content()).toBeFocused(); await expect(content()).toContainText('```ts')
    expect(errors).toEqual([]); succeeded = true
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')); await writeFile(join(evidence, 'final.html'), await page.content().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
