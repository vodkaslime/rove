import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir, cpus, totalmem } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { createMixedLibrary } from './fixtures/mixed-library.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('a large mixed library finds exact saved content, follows outside changes and remains editable after restart', async () => {
  test.setTimeout(300000)
  const count = Number(process.env.ROVE_LIBRARY_NOTES ?? 2000), root = await mkdtemp(join(tmpdir(), 'rove-mixed-scale-')), profile = join(root, '.profile'), settings = join(profile, 'settings.json')
  const evidence = test.info().outputPath('evidence'); await mkdir(evidence, { recursive: true }); await mkdir(profile)
  const corpus = await createMixedLibrary(root, count); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  let app: ElectronApplication | undefined, page!: Page, chinese = false
  const errors: string[] = [], times: { name: string; ms: number }[] = [], memory: { name: string; metrics: unknown }[] = []
  const t = (key: keyof typeof zh) => chinese ? zh[key] : key
  const shell = () => page.getByRole('region', { name: new RegExp('^(' + t('Document editor') + '|' + t('Text editor') + ')$') })
  const library = () => shell().getByRole('navigation', { name: t('Document library'), exact: true })
  const row = (path: string) => library().getByRole('button').filter({ has: page.getByText(path, { exact: true }) })
  const measure = async (name: string, run: () => Promise<void>) => { const start = performance.now(); await run(); times.push({ name, ms: performance.now() - start }) }
  const showLibrary = async () => {
    if (!await library().isVisible()) await shell().getByRole('button', { name: t('Toggle document library'), exact: true }).click()
    await expect(library()).toBeVisible()
  }
  const search = async (text: string, matches: number, name: string) => {
    await showLibrary()
    await measure(name, async () => {
      await library().getByRole('searchbox').fill(text)
      await expect(library()).toHaveAttribute('aria-busy', 'true')
      await expect(library()).toHaveAttribute('aria-busy', 'false', { timeout: 30000 })
      await expect(library().getByRole('status')).toHaveText(t('{count} matching documents').replace('{count}', String(matches)))
    })
  }
  const heap = async (name: string) => {
    const cdp = await app!.context().newCDPSession(page)
    await cdp.send('HeapProfiler.collectGarbage'); memory.push({ name, metrics: await cdp.send('Runtime.getHeapUsage') }); await cdp.detach()
  }
  const visibleMatch = async (text: string) => {
    const excerpt = library().locator('small[title]').filter({ hasText: text }).first()
    await expect(excerpt).toBeVisible()
    expect(await excerpt.evaluate((element, text) => {
      const node = element.firstChild, offset = node?.textContent?.indexOf(text) ?? -1
      if (!node || offset < 0) return false
      const range = document.createRange(); range.setStart(node, offset); range.setEnd(node, offset + text.length)
      const box = element.getBoundingClientRect()
      return [...range.getClientRects()].every(rect => rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1 && rect.left >= box.left - 1 && rect.right <= box.right + 1)
    }, text)).toBe(true)
  }
  const launch = async (fresh: boolean) => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    await measure(fresh ? 'startup' : 'restart', async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--user-data-dir=' + profile, resolve('apps/desktop')], env })
      page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    })
    if (fresh) {
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor')
      await page.getByRole('button', { name: 'Enable', exact: true }).click()
      await measure('open-library', async () => {
        await page.getByRole('button', { name: 'Open view', exact: true }).click()
        await expect(shell().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Field note 00000', { timeout: 60000 })
        await showLibrary(); await expect(row(corpus.paths[0]!)).toBeVisible()
      })
    } else await expect(shell()).toBeVisible()
  }
  try {
    await launch(true); await heap('opened')
    for (let index = 0; index < 5; index++) await search(index % 2 ? '星云记录' : 'needle-observation', corpus.matches, 'search-' + index)
    await visibleMatch('needle-observation')
    await page.screenshot({ path: join(evidence, 'large-library-dark.png') })
    const native = corpus.paths[0]!, markdown = corpus.paths[1]!
    await search('Unique passage 00001', 1, 'find-markdown'); await row(markdown).click()
    const body = () => shell().getByRole('textbox', { name: t('Editor text'), exact: true })
    await expect(body()).toContainText('Unique passage 00001')
    await shell().getByLabel(t('Markdown view'), { exact: true }).selectOption('source')
    await body().press('Control+End')
    const inputState = () => body().evaluate(element => {
      const view = Reflect.get(element, 'cmTile')?.root?.view
      return { text: view?.state.doc.toString(), selection: view?.state.selection.toJSON(), html: element.innerHTML, focused: element === document.activeElement }
    })
    await writeFile(join(evidence, 'before-input.json'), JSON.stringify(await inputState(), null, 2))
    // Use the real multiline paste path; Chromium Input.insertText can collapse
    // a leading newline in an empty contenteditable line.
    await app!.evaluate(({ clipboard }) => clipboard.writeText('\nEditing at library scale.\n'))
    await body().press('Control+v')
    await writeFile(join(evidence, 'after-input.json'), JSON.stringify(await inputState(), null, 2))
    await expect.poll(() => readFile(join(root, markdown), 'utf8')).toBe(corpus.sources.get(markdown)! + '\nEditing at library scale.\n')
    await body().press('Control+z'); await expect.poll(() => readFile(join(root, markdown), 'utf8')).toBe(corpus.sources.get(markdown)!)
    await body().press('Control+Shift+z'); await expect.poll(() => readFile(join(root, markdown), 'utf8')).toContain('Editing at library scale.')
    // A newly added file is found by normal search without opening it first.
    const added = 'Notes/Incoming/new.md'; await mkdir(dirname(join(root, added)), { recursive: true }); await writeFile(join(root, added), '# Outside note\nOutside fresh token.\n')
    await search('Outside fresh token', 1, 'outside-add'); await expect(row(added)).toBeVisible()
    const renamed = 'Notes/Incoming/renamed.md'; await rename(join(root, added), join(root, renamed))
    await search('Outside note', 1, 'outside-rename'); await expect(row(renamed)).toBeVisible(); await expect(row(added)).toHaveCount(0)
    await rm(join(root, renamed)); await search('Outside fresh token', 0, 'outside-delete')
    await search('Unique passage 00000', 1, 'find-native'); await row(native).click()
    const paragraph = shell().locator('[data-id="intro-0"] .bn-inline-content').first()
    await paragraph.click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Native scale edit.')
    await expect.poll(async () => JSON.parse(await readFile(join(root, native), 'utf8')).blocks[0].content[0].text).toContain('Native scale edit.')
    await heap('after-search-edit')
    await app!.close(); app = undefined; await launch(false)
    await expect(shell()).toContainText('Native scale edit.')
    await search('Editing at library scale.', 1, 'restarted-search'); await row(markdown).click(); await expect(body()).toContainText('Editing at library scale.')
    const config = JSON.parse(await readFile(settings, 'utf8')); config.locale = { preference: 'zh' }; config['ui-theme'] = { preference: 'light' }; await writeFile(settings, JSON.stringify(config)); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(win => win.evaluate(win => { win.setMinimumSize(640, 600); win.setSize(700, 900) }))
    await search('星云记录', corpus.matches, 'narrow-search')
    await visibleMatch('星云记录')
    await page.screenshot({ path: join(evidence, 'large-library-chinese-light.png') })
    expect(await readFile(join(root, corpus.paths.at(-1)!), 'utf8')).toBe(corpus.sources.get(corpus.paths.at(-1)!))
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await writeFile(join(evidence, 'measurements.json'), JSON.stringify({ count, sourceBytes: corpus.sourceBytes, times, memory, errors, hardware: { cpu: cpus()[0]?.model, cores: cpus().length, memory: totalmem() } }, null, 2))
    if (app) { await page.screenshot({ path: join(evidence, 'last-screen.png') }).catch(() => {}); await app.close() }
    await rm(root, { recursive: true, force: true })
  }
})
