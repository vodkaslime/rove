import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { note, paragraph } from './native-document-fixture.js'
import { markdownWebSource } from '../packages/editor/src/shared/markdown-web.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
const require = createRequire(resolve('apps/desktop/package.json'))

for (const format of ['native', 'markdown'] as const) test(`${format} discussions leave writing usable and preserve editor, player and private draft across layouts`, async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-discussion-layout-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence, join(root, 'Notes')]) await mkdir(directory, { recursive: true })
  const card = { href: 'https://vimeo.com/12345', title: 'Primary card', description: 'A retained local reference.', siteName: 'Vimeo', display: 'embed' as const }
  const tail = Array.from({ length: 16 }, (_, index) => `Trailing paragraph ${index + 1}. ` + 'Writing stays available beside the discussion. '.repeat(8))
  const original = format === 'native' ? JSON.stringify(note([paragraph('anchor', 'Anchor paragraph.'), { id: 'card', type: 'webLink', props: card }, ...tail.map((value, index) => paragraph('tail-' + index, value))])) : '# Layout writing\n\nAnchor paragraph.\n\n' + markdownWebSource(card) + '\n\n' + tail.join('\n\n') + '\n'
  const path = join(root, 'Notes', format === 'native' ? 'writing.rove.json' : 'writing.md'), settings = join(profile, 'settings.json')
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false, players = 0
  const chrome: unknown[] = []
  const errors: string[] = [], pids: number[] = [], disk = () => readFile(path, 'utf8')
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const shell = () => page.locator('[data-editor-toolbar]').locator('..')
  const layout = () => shell().locator('[data-document-discussion-layout]').first()
  const writing = () => layout().locator(':scope > [data-document-writing-surface]')
  const main = () => writing().locator(format === 'native' ? '[data-document-editor] .bn-editor' : '.cm-content').first()
  const panel = () => layout().getByRole('complementary', { name: t('Document comments'), exact: true })
  const close = () => panel().getByRole('button', { name: t('Close document panel'), exact: true })
  const replacement = () => format === 'native' ? panel().locator('[data-suggestion-editor] [data-id="anchor"] .bn-inline-content').first() : panel().getByRole('textbox', { name: t('Markdown replacement'), exact: true })
  const primaryCard = () => writing().locator(format === 'native' ? '[data-web-link]' : '[data-markdown-web-card]')
  const action = async (key: keyof typeof en) => {
    await shell().getByLabel(t(format === 'native' ? 'Document actions' : 'Editor actions'), { exact: true }).click()
    await shell().getByRole('button', { name: t(key), exact: true }).click()
  }
  const show = async () => {
    if (await panel().isVisible()) return
    if (format === 'native') await shell().getByRole('button', { name: t('Document comments'), exact: true }).first().click()
    else await action('Document comments')
  }
  const resize = async (width: number) => { await app!.browserWindow(page).then(window => window.evaluate((win, width) => { win.setMinimumSize(520, 640); win.setSize(width, 940) }, width)) }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(12000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await app.context().route('https://player.vimeo.com/video/**', async route => {
      players++; await route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>Retained player fixture</p><script>addEventListener("message", e => { if(e.data?.method === "ping") parent.postMessage({event:"ready"},"*") })</script>' })
    })
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true }), open = page.getByRole('button', { name: 'Open view', exact: true })
    if (await enable.isVisible()) { try { await enable.click({ timeout: 3000 }) } catch (error) { if (!await open.isEnabled()) throw error } }
    await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await resize(1400)
    if (first && format === 'markdown') {
      const document = page.getByRole('region', { name: 'Document editor', exact: true })
      await document.getByLabel('Document actions', { exact: true }).click(); await document.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'Notes/writing.md'); await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    }
    first = false; await expect(main()).toBeVisible()
  }
  const geometry = async (stacked: boolean) => {
    await expect.poll(async () => {
      const body = await writing().boundingBox(), discussion = await panel().boundingBox()
      return !!body && !!discussion && (stacked ? discussion.y >= body.y + body.height - 1 : discussion.x >= body.x + body.width - 1)
    }).toBe(true)
    const body = (await writing().boundingBox())!, discussion = (await panel().boundingBox())!
    expect(body.width).toBeGreaterThan(300); expect(body.height).toBeGreaterThan(170)
    expect(discussion.width).toBeGreaterThan(250); expect(discussion.height).toBeGreaterThan(170)
    expect(await layout().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    const overflow = await panel().evaluate(node => ({ width: node.clientWidth, scroll: node.scrollWidth, children: [...node.querySelectorAll('*')].flatMap(child => { const box = child.getBoundingClientRect(); return box.width && box.right > node.getBoundingClientRect().right + 1 ? [{ tag: child.tagName, className: child.className, right: box.right, width: box.width }] : [] }) }))
    expect(overflow.scroll, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.width + 1)
  }
  const compactChrome = async (stage: string) => {
    await panel().evaluate(node => { node.scrollTop = 0 })
    await expect(panel().getByLabel(t('Show discussions'), { exact: true })).toHaveCount(0)
    await expect(panel().getByText(t('Select text and choose Add comment, or press Ctrl/⌘+Alt+M.'), { exact: true })).toHaveCount(0)
    const help = panel().locator('details').filter({ has: page.locator('summary').filter({ hasText: t('About discussions') }) })
    const summary = help.locator('summary')
    await expect(help).not.toHaveAttribute('open')
    const hint = help.getByText(t(format === 'native' ? 'Discussions are saved with this local document.' : 'Published discussions are stored in this Markdown file. Unposted drafts stay on this device.'), { exact: true })
    await expect(hint).not.toBeVisible()
    await summary.focus(); await summary.press('Enter'); await expect(hint).toBeVisible()
    await summary.press('Space'); await expect(hint).not.toBeVisible(); await expect(summary).toBeFocused()
    await expect(replacement()).toContainText('Private proposal.')
    const dimensions = await panel().evaluate(node => {
      const header = node.querySelector(':scope > header')!.getBoundingClientRect(), composer = node.querySelector('[data-comment-composer]')!.getBoundingClientRect()
      return { gap: composer.top - header.bottom, panelWidth: node.clientWidth, scrollWidth: node.scrollWidth }
    })
    expect(dimensions.gap).toBeGreaterThanOrEqual(0); expect(dimensions.gap).toBeLessThanOrEqual(80)
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.panelWidth + 1)
    chrome.push({ stage, ...dimensions })
  }
  const pointerCard = async () => {
    await primaryCard().getByRole('button', { name: t('Edit link card'), exact: true }).click()
    const dialog = page.getByRole('dialog', { name: t('Link card'), exact: true })
    await expect(dialog.getByLabel(t('Link title'), { exact: true })).toHaveValue('Primary card')
    await dialog.getByRole('button', { name: t('Close link card'), exact: true }).click()
    await expect(panel()).toBeVisible()
  }
  try {
    await launch(); await primaryCard().getByRole('button', { name: 'Load embedded content', exact: true }).click()
    await expect(primaryCard().locator('iframe')).toBeVisible(); await expect(primaryCard().getByRole('status')).toHaveCount(0)
    const editorNode = (await main().elementHandle())!, frameNode = (await primaryCard().locator('iframe').elementHandle())!, loaded = players
    const identities = async () => {
      expect(await editorNode.evaluate(node => node.isConnected)).toBe(true)
      expect(await main().evaluate((node, original) => node === original, editorNode)).toBe(true)
      expect(await frameNode.evaluate(node => node.isConnected)).toBe(true)
      expect(await primaryCard().locator('iframe').evaluate((node, original) => node === original, frameNode)).toBe(true)
      expect(players).toBe(loaded)
    }
    if (format === 'native') {
      await writing().locator('[data-id="anchor"] .bn-inline-content').first().hover()
      await page.getByRole('button', { name: 'Open block menu', exact: true }).click(); await page.getByRole('menuitem', { name: 'Suggest block changes', exact: true }).click()
    } else {
      await main().press('Control+Home'); await main().press('Control+f')
      const find = shell().getByRole('textbox', { name: 'Find', exact: true }); await find.fill('Anchor paragraph.'); await find.press('Enter'); await find.press('Escape')
      await page.keyboard.press('Control+Alt+m'); await panel().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
      await panel().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source')
    }
    const draft = 'Private proposal. ' + 'The draft stays private while writing remains usable. '.repeat(100)
    await replacement().fill(draft); await expect(panel()).toContainText('Comment draft saved on this device.')
    await compactChrome('wide'); await geometry(false); await identities(); await pointerCard()
    const scrollOwner = () => format === 'native' ? writing() : writing().locator('.cm-scroller')
    const primaryScroll = await scrollOwner().evaluate(node => node.scrollTop)
    await panel().evaluate(node => { node.scrollTop = node.scrollHeight })
    expect(await panel().evaluate(node => node.scrollTop)).toBeGreaterThan(100)
    expect(await scrollOwner().evaluate(node => node.scrollTop)).toBe(primaryScroll)
    const bounds = (await panel().boundingBox())!, button = (await close().boundingBox())!
    expect(button.y).toBeGreaterThanOrEqual(bounds.y); expect(button.y + button.height).toBeLessThan(bounds.y + bounds.height)
    await close().click(); await expect(panel()).not.toBeVisible(); await expect(main()).toBeFocused(); await identities()
    const full = (await writing().boundingBox())!, available = (await layout().boundingBox())!
    expect(full.width).toBeGreaterThanOrEqual(available.width - 1)
    await show(); await expect(replacement()).toContainText('Private proposal.'); await panel().evaluate(node => { node.scrollTop = 0 })
    await geometry(false); await page.screenshot({ path: join(evidence, '01-wide-dark.png') })
    await resize(720); await geometry(true); await identities(); await pointerCard()
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light'); await identities()
    await resize(1400); await geometry(false); await identities()
    await action('Split editor')
    const document = shell()
    await expect(document.getByRole('group', { name: 'Second editor pane', exact: true })).toBeVisible()
    // Activating another pane may hide its peer's discussion, but must retain the draft.
    await writing().getByText('Anchor paragraph.', { exact: true }).first().click(); await show(); await geometry(true); await identities(); await expect(replacement()).toContainText('Private proposal.')
    await panel().evaluate(node => { node.scrollTop = 0 }); await page.screenshot({ path: join(evidence, '03-split-light.png') })
    await document.getByRole('group', { name: 'Second editor pane', exact: true }).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    await show(); await geometry(false); await identities(); expect(await disk()).toBe(original)
    // Exercise the actual localized chrome and keyboard disclosure in the
    // stacked layout while preserving the original private draft.
    await resize(720)
    const localized = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...localized, locale: { preference: 'zh' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await expect(close()).toBeVisible(); await compactChrome('narrow-chinese'); await geometry(true); await pointerCard()
    await panel().evaluate(node => { node.scrollTop = 0 }); await page.screenshot({ path: join(evidence, '02-narrow-chinese-light.png') })
    const finalPreferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...finalPreferences, locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'en'); chinese = false
    await expect(panel()).toContainText('Comment draft saved on this device.')
    await app!.close(); app = undefined; await launch(); await show()
    await expect(replacement()).toContainText('Private proposal.'); expect(await replacement().textContent()).toContain(draft)
    expect(await disk()).toBe(original); await expect(primaryCard().locator('iframe')).toHaveCount(0)
    await geometry(false); expect(errors).toEqual([]); succeeded = true
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ format, players, original, draft, succeeded, chrome }, null, 2))
  } finally {
    if (page && !page.isClosed() && !succeeded) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.txt'), await page.locator('body').innerText().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
