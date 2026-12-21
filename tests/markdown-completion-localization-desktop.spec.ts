import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const scope of ['primary', 'private'] as const) test(`${scope} Markdown translates open completion choices without replacing the menu, selection or query`, async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-completion-locale-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'writing.md'), original = '# Completion continuity\n\nOriginal paragraph.\n\n'
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, language: 'en' | 'zh' = 'en'
  const errors: string[] = [], stages: unknown[] = []
  const t = (key: keyof typeof en) => language === 'zh' ? zh[key] : en[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'primary' ? page.locator('[data-source-pane]').first() : page.locator('[data-markdown-suggestion-editor]')
  const text = () => owner().locator('.cm-content').first()
  const menu = () => page.locator('.cm-tooltip-autocomplete [role=listbox]')
  const selected = () => menu().locator('[aria-selected=true] .cm-completionLabel')
  const appearance = async (locale: 'en' | 'zh', theme: 'light' | 'dark', size = 17, mode: 'live' | 'source' = 'live') => {
    const saved = JSON.parse(await readFile(settings, 'utf8')), namespace = Object.keys(saved).find(key => key.startsWith('rove-builtin-editor-'))!
    expect(namespace).toBeTruthy(); saved[namespace] = { ...saved[namespace], documentFontSize: size }
    saved.locale = { preference: locale }; saved['ui-theme'] = { preference: theme }; await writeFile(settings, JSON.stringify(saved))
    await expect(page.locator('html')).toHaveAttribute('lang', locale === 'zh' ? 'zh-CN' : 'en'); await expect(page.locator('html')).toHaveCSS('color-scheme', theme)
    const expectedSize = mode === 'source' ? saved[namespace].fontSize : size
    expect(typeof expectedSize).toBe('number')
    await expect(page.locator('[data-source-pane]').first().locator('.cm-content').first()).toHaveCSS('font-size', `${expectedSize}px`); language = locale
  }
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await (await app.browserWindow(page)).evaluate(win => win.setContentSize(1500, 1200)); await waitForNativeStartup(page)
    await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click(); await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: t('Enable'), exact: true }); if (await enable.isVisible()) await enable.click()
    await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (!await shell().isVisible()) {
      const rich = page.getByRole('region', { name: t('Document editor'), exact: true })
      await rich.getByLabel(t('Document actions'), { exact: true }).click(); await rich.getByRole('button', { name: t('Open source editor'), exact: true }).click()
    }
    await openSourceFile(page, 'writing.md')
    await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Editor settings'), exact: true }).click()
    const preferences = shell().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await preferences.getByLabel(t('Font size'), { exact: true }).fill('17'); await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(preferences).toContainText('Editor preferences applied.'); await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
    if (scope === 'private') {
      const primary = shell().locator('.cm-content').first(); await primary.press('Control+Home'); await primary.press('Control+f')
      const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
      await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click(); await text().fill('')
    }
    await text().press('Control+End'); await text().pressSequentially('/'); await expect(menu()).toBeVisible()
    for (let index = 0; index < 14; index++) await text().press('ArrowDown')
    await expect(selected()).toHaveText(t('Mermaid diagram'))
    const held = await menu().evaluateHandle(node => ({ menu: node, choice: node.querySelector('[aria-selected=true]')!, label: node.querySelector('[aria-selected=true] .cm-completionLabel')!, scroll: node.scrollTop,
      selection: document.activeElement?.getAttribute('aria-activedescendant'), anchor: window.getSelection()?.anchorNode, offset: window.getSelection()?.anchorOffset }))
    for (const [locale, theme, size] of [['en', 'light', 17], ['zh', 'light', 17], ['en', 'dark', 18], ['zh', 'dark', 17]] as const) {
      await appearance(locale, theme, size)
      const state = await held.evaluate(value => ({ connected: value.menu.isConnected && value.choice.isConnected && value.label.isConnected, scroll: value.menu.scrollTop === value.scroll,
        selected: value.choice.getAttribute('aria-selected'), target: document.activeElement?.getAttribute('aria-activedescendant') === value.selection,
        anchor: window.getSelection()?.anchorNode === value.anchor && window.getSelection()?.anchorOffset === value.offset }))
      stages.push({ locale, theme, size, ...state }); expect(state).toEqual({ connected: true, scroll: true, selected: 'true', target: true, anchor: true })
      await expect(text()).toBeFocused(); await expect(selected()).toHaveText(t('Mermaid diagram')); await expect(menu()).toHaveAttribute('aria-label', t('Completions'))
      await expect(menu().locator('.cm-completionLabel').filter({ hasText: new RegExp('^' + t('Heading 1') + '$') })).toHaveCount(1)
      await expect.poll(() => readFile(path, 'utf8')).toBe(scope === 'primary' ? original + '/' : original)
    }
    await page.screenshot({ path: join(evidence, `${scope}-retained-choices.png`) })
    await text().press('Enter'); await expect(menu()).toHaveCount(0); await text().press('Control+End')
    await expect(owner().locator('[data-markdown-technical=mermaid] svg')).toHaveCount(1)
    await text().press('Control+z'); await expect(text()).toContainText('/'); await text().press('Control+Shift+z'); await text().press('Control+End')
    await expect(owner().locator('[data-markdown-technical=mermaid] svg')).toHaveCount(1)
    if (scope === 'primary') await expect.poll(() => readFile(path, 'utf8')).toContain('```mermaid\nflowchart LR\n  A --> B\n```')
    else expect(await readFile(path, 'utf8')).toBe(original)
    // A localized query retains its original meaning while its visible choice changes language.
    await text().press('Control+End'); await text().pressSequentially('/表格'); await expect(selected()).toHaveText(t('Insert table'))
    const filtered = await menu().elementHandle(); await appearance('en', 'light')
    expect(await filtered!.evaluate(node => node.isConnected)).toBe(true); await expect(selected()).toHaveText(t('Insert table'))
    await selected().click(); await text().press('Control+End'); await expect(owner().locator('[data-markdown-table]')).toHaveCount(1)
    if (scope === 'primary') {
      await owner().getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
      await text().press('Control+End'); await text().pressSequentially('[[Missing linked note')
      await expect(selected()).toHaveText(t('Create and open note'))
      const wiki = await selected().elementHandle(), list = await menu().elementHandle()
      await appearance('zh', 'light', 17, 'source'); await expect(selected()).toHaveText(t('Create and open note'))
      expect(await wiki!.evaluate(node => node.isConnected)).toBe(true); expect(await list!.evaluate(node => node.isConnected)).toBe(true)
      await expect(text()).toBeFocused(); await text().press('Escape'); await expect(menu()).toHaveCount(0)
      await expect.poll(() => readFile(path, 'utf8')).toContain('[[Missing linked note')
      await wiki!.dispose(); await list!.dispose()
    }
    expect(errors).toEqual([]); await held.dispose(); await filtered!.dispose()
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, stages, errors, sourceRetained: true, historyRetained: true }, null, 2))
  } finally {
    if (page) await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, stages }, null, 2))
  }
})
