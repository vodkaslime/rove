import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { openSourceFile } from './editor-actions.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown formulas and diagrams preserve source, edit/undo locally and release parser/preview lifetimes', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-technical-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/markdown-technical-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'technical.md')
  const original = '\ufeff---\r\nkeep: "$literal$"\n---\r\n# Technical writing\n\nEnergy $E=mc^2$ and **ordinary text**.\r\n\n$$\n\\frac{a}{b}\r\n\n+c\n$$\r\n\n```mermaid\nflowchart LR\n A[Editor] --> B[Saved]\n```\r\n\n`$code literal$` and \\$escaped\\$.\n\nEnd of note.\r\n'
  const invalid = '# Invalid examples\n\n$$\n\\notARealFormula{\n$$\n\n```mermaid\nnot-a-diagram\n```\n\nEnd.\n'
  const nested = '# Nested content\n\n> $$\n> a+b\n> $$\n\n> ```mermaid\n> flowchart LR\n> A[Quoted] --> B[Diagram]\n> ```\n\n- Inline $x_i$ in a list.\n\nEnd.\n'
  const large = '# Large technical note\n\n' + 'Some text with **formatting** and a formula $x^2+y^2$.\n\n'.repeat(8000) + '\n```mermaid\nflowchart LR\n A[Last] --> B[Diagram]\n```\n\nEnd.\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, original); await writeFile(join(root, 'invalid.md'), invalid); await writeFile(join(root, 'large.md'), large)
  await writeFile(join(root, 'nested.md'), nested)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = [], shell = () => page.getByRole('region', { name: 'Text editor', exact: true }), text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const workerCount = () => page.evaluate(() => (Reflect.get(window, 'markdownWorkers') as { active: number }).active)
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) }); page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.evaluate(() => {
      const Native = window.Worker, state = { active: 0, started: 0 }; Reflect.set(window, 'markdownWorkers', state)
      window.Worker = class extends Native {
        private ended = false
        constructor(url: string | URL, options?: WorkerOptions) { super(url, options); state.active++; state.started++ }
        terminate() { if (!this.ended) { this.ended = true; state.active-- }; super.terminate() }
      }
    })
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (!(await shell().isVisible())) { const note = page.getByRole('region', { name: 'Document editor', exact: true }); await note.getByLabel('Document actions', { exact: true }).click(); await note.getByRole('button', { name: 'Open source editor', exact: true }).click() }
    await expect(shell()).toBeVisible(); first = false
  }
  const blur = async () => { await text().press('Control+End'); await shell().getByRole('tab', { selected: true }).click() }
  const replaceLine = async (before: string, after: string) => {
    await text().locator('.cm-line').filter({ hasText: before }).click()
    await expect.poll(() => text().evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('.cm-line')?.textContent)).toContain(before)
    // Smart Home first reaches the first non-whitespace column, then column 0.
    await page.keyboard.press('Home'); await page.keyboard.press('Home'); await page.keyboard.press('Shift+End'); await page.keyboard.insertText(after)
  }
  const formula = () => shell().locator('[data-markdown-technical="math"]'), diagram = () => shell().locator('[data-markdown-technical="mermaid"]')
  try {
    await launch(); await openSourceFile(page, 'technical.md')
    const modified = (await stat(path, { bigint: true })).mtimeNs
    await expect(formula().locator('.katex')).toBeVisible(); await expect(diagram().locator('svg')).toBeVisible()
    await expect(shell().getByRole('button', { name: 'Edit inline formula', exact: true })).toBeVisible()
    await expect(diagram()).toContainText('Editor'); await expect(diagram()).toContainText('Saved'); expect(await workerCount()).toBe(1)
    expect(await readFile(path, 'utf8')).toBe(original); expect((await stat(path, { bigint: true })).mtimeNs).toBe(modified)
    await page.screenshot({ path: join(artifacts, '01-technical-dark.png') })
    await shell().getByRole('button', { name: 'Edit inline formula', exact: true }).click()
    await replaceLine('Energy $E=mc^2$', 'Energy $E=mc^3$ and **ordinary text**.')
    await expect.poll(() => readFile(path, 'utf8')).toBe(original.replace('E=mc^2', 'E=mc^3'))
    await text().press('Control+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(original); await blur()
    await formula().getByRole('button', { name: 'Edit formula', exact: true }).click()
    await expect(text()).toContainText('\\frac{a}{b}'); await replaceLine('\\frac{a}{b}', '\\frac{2a}{b}')
    const changed = original.replace('\\frac{a}{b}', '\\frac{2a}{b}')
    await expect.poll(() => readFile(path, 'utf8')).toBe(changed)
    await text().press('Control+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(original)
    await text().press('Control+Shift+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(changed); await blur()
    await expect(formula().locator('annotation')).toHaveText('\\frac{2a}{b}\n\n+c')
    await diagram().getByRole('button', { name: 'Edit diagram', exact: true }).click(); await expect(text()).toContainText('flowchart LR')
    await replaceLine('A[Editor] --> B[Saved]', ' A[Edited] --> B[Saved]')
    const final = changed.replace(' A[Editor] --> B[Saved]', ' A[Edited] --> B[Saved]')
    await expect.poll(() => readFile(path, 'utf8')).toBe(final); await blur(); await expect(diagram()).toContainText('Edited')
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source'); await expect.poll(workerCount).toBe(0)
    await expect(text()).toContainText('```mermaid'); await expect(shell().locator('[data-markdown-technical]')).toHaveCount(0)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live'); await expect(diagram().locator('svg')).toBeVisible(); expect(await readFile(path, 'utf8')).toBe(final)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const unavailableWorker = await page.evaluateHandle(() => {
      const original = window.Worker
      window.Worker = new Proxy(original, { construct() { throw new Error('Parser unavailable fixture') } })
      return { restore() { window.Worker = original } }
    })
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await expect(shell().getByRole('alert')).toContainText('Preview unavailable. Your source is retained.'); await expect(text()).toContainText('```mermaid')
    expect(await readFile(path, 'utf8')).toBe(final)
    await unavailableWorker.evaluate(handle => handle.restore()); await unavailableWorker.dispose()
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source'); await shell().getByLabel('Markdown view', { exact: true }).selectOption('live'); await expect(diagram().locator('svg')).toBeVisible()

    await openSourceFile(page, 'invalid.md'); await expect(shell().locator('.rove-markdown-technical-error')).toHaveCount(2)
    expect(await readFile(join(root, 'invalid.md'), 'utf8')).toBe(invalid)
    await formula().getByRole('button', { name: 'Edit formula', exact: true }).click(); await replaceLine('\\notARealFormula{', 'x^2'); await blur()
    await expect(formula().locator('.katex')).toBeVisible(); await expect(diagram().locator('.rove-markdown-technical-error')).toBeVisible()
    await expect.poll(() => readFile(join(root, 'invalid.md'), 'utf8')).toBe(invalid.replace('\\notARealFormula{', 'x^2'))
    await openSourceFile(page, 'nested.md'); await expect(formula().locator('.katex')).toBeVisible(); await expect(diagram().locator('svg')).toBeVisible()
    await expect(diagram()).toContainText('Quoted'); await expect(shell().getByRole('button', { name: 'Edit inline formula', exact: true })).toBeVisible()
    expect(await readFile(join(root, 'nested.md'), 'utf8')).toBe(nested)

    await openSourceFile(page, 'large.md')
    const heartbeat = await page.evaluateHandle(() => {
      const data = { gaps: [] as number[], last: performance.now(), stopped: false }
      const tick = () => { const now = performance.now(); data.gaps.push(now - data.last); data.last = now; if (!data.stopped) requestAnimationFrame(tick) }; requestAnimationFrame(tick); return data
    })
    await text().press('Control+Home'); await page.keyboard.insertText('Fresh ')
    await expect.poll(() => readFile(join(root, 'large.md'), 'utf8')).toBe('Fresh ' + large)
    await text().press('Control+End'); await blur(); await expect(diagram().locator('svg')).toBeVisible({ timeout: 15000 }); await expect(diagram()).toContainText('Last')
    const timings = await heartbeat.evaluate(data => { data.stopped = true; return { frames: data.gaps.length, maxFrameGapMs: Math.max(...data.gaps), gapsAbove100ms: data.gaps.filter(value => value > 100).length } }); await heartbeat.dispose()
    await writeFile(join(artifacts, 'large-document.json'), JSON.stringify({ bytes: large.length, formulas: 8000, ...timings }, null, 2)); expect(timings.frames).toBeGreaterThan(5)
    expect(await workerCount()).toBe(1)

    await openSourceFile(page, 'technical.md'); await expect(diagram().locator('svg')).toBeVisible()
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(720, 850) }))
    const localized = page.getByRole('region', { name: zh['Text editor'], exact: true })
    await expect(localized.getByRole('button', { name: zh['Edit formula'], exact: true })).toBeVisible()
    await expect(localized.locator('[data-markdown-technical="mermaid"] svg')).toBeVisible()
    await expect.poll(() => localized.locator('.cm-scroller').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '02-technical-chinese-light.png') }); expect(await workerCount()).toBe(1)
    await writeFile(settings, JSON.stringify(prefs)); await app!.browserWindow(page).then(window => window.evaluate(win => win.setSize(1440, 900))); await expect(shell()).toBeVisible()
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable'); await expect.poll(workerCount).toBe(0)
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(diagram().locator('svg')).toBeVisible()
    await app!.close(); app = undefined; await launch(); await expect(diagram().locator('svg')).toBeVisible(); expect(await readFile(path, 'utf8')).toBe(final)
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([]); expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
  } catch (error) {
    await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); if (page) await writeFile(join(artifacts, 'failure.txt'), await page.locator('body').innerText().catch(() => ''))
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ error: String(error), errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
