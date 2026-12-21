import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const commentLocales = createRequire(resolve('packages/editor/package.json'))('@blocknote/core/locales')
function wave() {
  const bytes = Buffer.alloc(44 + 16000 * 120)
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(16000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40); return bytes
}
for (const scope of ['primary', 'private'] as const) test(`${scope} Markdown retains media, technical hosts and table input through language and appearance changes`, async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-localization-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, evidence, join(root, 'media')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'writing.md')
  const body = '# Continuous writing\n\nEnergy $E=mc^2$.\n\n| Media | Words |\n| --- | --- |\n| ![Audio](media/sound.wav) | Original words |\n| ![Picture](media/image.svg) | Unchanged neighbor |\n\n```mermaid\nflowchart LR\n A[Writing] --> B[Retained]\n```\n\nTail.\n'
  const original = scope === 'primary' ? '\ufeff' + body.replaceAll('\n', '\r\n') + '\n![Pages](media/pages.pdf#page=2)\n' : '# Original document\n\nOriginal paragraph.\n\nTail.\n'
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  await writeFile(join(root, 'media/sound.wav'), wave()); await writeFile(join(root, 'media/pages.pdf'), pdfFixture())
  await writeFile(join(root, 'media/image.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="36"><rect width="80" height="36" fill="#34bb98"/></svg>')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, language: 'en' | 'zh' = 'en'
  const t = (key: keyof typeof en) => language === 'zh' ? zh[key] : en[key]
  const errors: string[] = [], stages: unknown[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'primary' ? page.locator('[data-source-pane]').first() : page.locator('[data-markdown-suggestion-editor]')
  const text = () => owner().locator('.cm-content').first()
  const appearance = async (locale: 'en' | 'zh', theme: 'light' | 'dark', size: number, width: number) => {
    const saved = JSON.parse(await readFile(settings, 'utf8')), namespace = Object.keys(saved).find(key => key.startsWith('rove-builtin-editor-'))!
    expect(namespace).toBeTruthy()
    saved[namespace] = { ...saved[namespace], documentFontSize: size, documentWidth: width, documentFontFamily: size === 18 ? 'Georgia, serif' : 'system-ui, sans-serif' }
    saved.locale = { preference: locale }; saved['ui-theme'] = { preference: theme }; await writeFile(settings, JSON.stringify(saved))
    await expect(page.locator('[data-source-pane]').first().locator('.cm-content').first()).toHaveCSS('font-size', `${size}px`)
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme)
    await expect(page.locator('html')).toHaveAttribute('lang', locale === 'zh' ? 'zh-CN' : 'en'); language = locale
  }
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await (await app.browserWindow(page)).evaluate(win => { win.setContentSize(1500, 1200) })
    await waitForNativeStartup(page)
    await page.evaluate(() => {
      const Native = window.Worker, active = new Set<Worker>(), counts = { started: 0, stopped: 0 }
      Reflect.set(window, 'continuityWorkers', counts)
      window.Worker = class extends Native {
        constructor(url: string | URL, options?: WorkerOptions) { super(url, options); active.add(this); counts.started++ }
        terminate() { if (active.delete(this)) counts.stopped++; super.terminate() }
      }
    })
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
    await preferences.getByLabel(t('Font size'), { exact: true }).fill('17')
    await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(preferences).toContainText('Editor preferences applied.')
    await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
    if (scope === 'private') {
      const primary = shell().locator('.cm-content').first()
      await primary.press('Control+Home'); await primary.press('Control+f')
      const find = shell().getByRole('textbox', { name: t('Find'), exact: true })
      await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape'); await page.keyboard.press('Control+Alt+m')
      await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
      await comments().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source')
      await text().fill(body); await comments().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('live')
    }
    await text().press('Control+End'); await owner().locator('[data-markdown-table]').waitFor()
    await expect(owner().locator('.katex')).toHaveCount(1); await expect(owner().locator('[data-markdown-technical=mermaid] svg')).toHaveCount(1)
    await expect.poll(() => owner().getByRole('img', { name: 'Picture', exact: true }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(80)
    if (scope === 'primary') await expect(owner().locator('[data-ready=true] canvas')).toHaveCount(1)
    const input = owner().locator('[data-row="2"][data-column="1"] textarea')
    await owner().locator('[data-row="2"][data-column="1"] .rove-markdown-cell-preview').focus()
    await expect(input).toBeFocused(); await input.press('End'); await page.keyboard.type(' edited')
    const edited = scope === 'primary' ? original.replace('Original words', 'Original words edited') : original
    await expect.poll(() => readFile(path, 'utf8')).toBe(edited)
    await owner().locator('audio').evaluate(async node => { const audio = node as HTMLAudioElement; audio.currentTime = 2; await audio.play() })
    const retained = await owner().evaluateHandle(element => ({
      nodes: [...element.querySelectorAll('[data-markdown-table], audio, .rove-markdown-image img, .katex, [data-markdown-technical], [data-ready=true] canvas, textarea')],
      audio: element.querySelector('audio')!, source: element.querySelector('audio')!.src,
      input: element.querySelector('[data-row="2"][data-column="1"] textarea') as HTMLTextAreaElement,
      time: element.querySelector('audio')!.currentTime,
      workers: JSON.stringify(Reflect.get(window, 'continuityWorkers')),
    }))
    for (const [locale, theme, size, width] of [['zh', 'light', 18, 710], ['en', 'dark', 16, 850], ['zh', 'light', 18, 730]] as const) {
      await appearance(locale, theme, size, width)
      await expect(owner().locator('[data-markdown-technical=mermaid] .rove-markdown-technical-preview')).toHaveAttribute('aria-busy', 'false')
      const status = await retained.evaluate(state => ({ connected: state.nodes.every(node => node.isConnected), playing: !state.audio.paused,
        source: state.audio.src === state.source, continued: state.audio.currentTime > state.time, focused: document.activeElement === state.input,
        value: state.input.value, caret: state.input.selectionStart, workers: JSON.stringify(Reflect.get(window, 'continuityWorkers')) === state.workers }))
      stages.push({ locale, theme, size, width, ...status })
      expect(status).toMatchObject({ connected: true, playing: true, source: true, continued: true, focused: true, value: 'Original words edited', caret: 'Original words edited'.length, workers: true })
      await expect(owner().locator('[data-markdown-table]')).toHaveAttribute('aria-label', t('Markdown table'))
      await expect(owner().locator('[data-markdown-technical=mermaid]')).toHaveAttribute('aria-label', t('Mermaid diagram'))
      await expect(owner().getByRole('button', { name: t('Edit embed source'), exact: true }).first()).toBeAttached()
      expect(await readFile(path, 'utf8')).toBe(edited)
    }
    await input.press('Control+z'); await expect(input).toHaveValue('Original words'); await expect.poll(() => readFile(path, 'utf8')).toBe(original)
    await input.press('Control+Shift+z'); await expect(input).toHaveValue('Original words edited')
    if (scope === 'private') {
      const rich = page.locator('[data-comment-composer] .bn-editor[contenteditable=true]')
      await expect.poll(() => rich.locator('.bn-block-content').evaluate(node => getComputedStyle(node, '::after').content)).toContain(t('Write a comment…'))
      await rich.fill('Private comment text.'); await rich.press('Control+a')
      const retainedComment = await rich.elementHandle()
      for (const locale of ['en', 'zh'] as const) {
        // Keep appearance constant so a theme rerender cannot mask stale controls.
        await appearance(locale, 'light', 18, 730)
        await expect(rich).toBeFocused(); await expect(rich).toHaveText('Private comment text.')
        expect(await retainedComment!.evaluate(node => node.isConnected)).toBe(true)
        expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('Private comment text.')
        await expect(comments().locator('[data-test=bold]')).toHaveAttribute('aria-label', commentLocales[locale].formatting_toolbar.bold.tooltip)
        expect(await retained.evaluate(state => state.audio.isConnected && !state.audio.paused && state.audio.src === state.source)).toBe(true)
      }
      await rich.press('Control+z'); await expect(rich).toHaveText('')
      await rich.press('Control+Shift+z'); await expect(rich).toHaveText('Private comment text.')
      expect(await readFile(path, 'utf8')).toBe(original)
      await retainedComment!.dispose()
    }
    await page.screenshot({ path: join(evidence, `${scope}-retained-localization.png`) })
    if (scope === 'primary') {
      await text().press('Control+f')
      const search = shell().getByRole('textbox', { name: t('Find'), exact: true })
      await search.fill('Tail'); await search.evaluate(node => (node as HTMLInputElement).setSelectionRange(1, 3))
      const originalSearch = await search.elementHandle()
      await appearance('en', 'dark', 16, 850)
      await expect(shell().getByRole('textbox', { name: t('Find'), exact: true })).toBeFocused()
      expect(await originalSearch!.evaluate(node => ({ connected: node.isConnected, value: (node as HTMLInputElement).value, from: (node as HTMLInputElement).selectionStart, to: (node as HTMLInputElement).selectionEnd })))
        .toEqual({ connected: true, value: 'Tail', from: 1, to: 3 })
      expect(await retained.evaluate(state => !state.audio.paused && state.audio.isConnected && state.audio.src === state.source)).toBe(true)
      await shell().getByRole('button', { name: t('Close'), exact: true }).click()
      await owner().locator('[data-row="2"][data-column="1"] .rove-markdown-cell-preview').focus()
      await expect(input).toBeFocused()
    }
    if (scope === 'private') {
      await comments().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source')
      expect((await text().locator('.cm-line').allTextContents()).join('\n')).toBe(body.replace('Original words', 'Original words edited'))
      expect(await readFile(path, 'utf8')).toBe(original)
    } else {
      await input.press('Control+z')
      await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Open in other pane'), exact: true }).click()
      await expect(page.locator('[data-source-pane]')).toHaveCount(2)
      for (const pane of await page.locator('[data-source-pane]').all()) {
        await pane.locator('.cm-content').press('Control+End'); await expect(pane.locator('.katex')).toHaveCount(1)
        await expect(pane.locator('[data-markdown-technical=mermaid] svg')).toHaveCount(1)
      }
      const peers = await page.locator('[data-source-pane]').evaluateAll(panes => panes.map(pane => { pane.dataset.continuity = crypto.randomUUID(); return pane.dataset.continuity }))
      const nodes = await page.evaluateHandle(() => [...document.querySelectorAll('[data-source-pane] .katex, [data-source-pane] audio, [data-source-pane] .rove-markdown-image img')])
      await appearance('en', 'dark', 16, 850)
      expect(await nodes.evaluate(nodes => nodes.every(node => node.isConnected))).toBe(true)
      expect(await page.locator('[data-source-pane]').evaluateAll(panes => panes.map(pane => pane.getAttribute('data-continuity')))).toEqual(peers)
      await nodes.dispose()
      expect(await readFile(path, 'utf8')).toBe(original)
      await page.screenshot({ path: join(evidence, 'split-retained-localization.png') })
      await page.locator('[data-source-pane]').first().getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
    }
    expect(await retained.evaluate(state => state.audio.paused && !state.audio.getAttribute('src'))).toBe(true)
    await retained.dispose(); expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, stages, errors, sourceRetained: true, historyRetained: true }, null, 2))
  } finally {
    if (page) await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, consoleErrors, stages }, null, 2))
  }
})
