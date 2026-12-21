import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { markdownWebSource } from '../packages/editor/src/shared/markdown-web.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
const require = createRequire(resolve('apps/desktop/package.json'))

test('nested blocks align with prose and retain source, controls, players, private drafts and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-container-presentation-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence]) await mkdir(directory, { recursive: true })
  const card = markdownWebSource({ href: 'https://vimeo.com/12345', title: 'Nested card', description: 'A card inside a quoted list.', siteName: 'Vimeo', display: 'embed' })
  const nestedCard = '> - ' + card.replaceAll('\n', '\n>   ')
  const corpus = nestedCard + '\n>   \n>   Card continuation.\n\n' +
    '> - | Name | Value |\n>   | --- | --- |\n>   | first | second |\n>   \n>   Table continuation.\n\n' +
    '> - $$\n>   x^2+y^2\n>   $$\n>   \n>   Formula continuation.\n\n' +
    '- > ```mermaid\n  > flowchart LR\n  > A[Write] --> B[Save]\n  > ```\n  > \n  > Diagram continuation.\n\n' +
    '> - ![Nested picture](picture.svg)\n>   Image continuation.\n\n' +
    '3. Numbered first.\n1. Numbered second.\n\n> - [x] Completed checkbox.\n\n' +
    '> ```text\n> - literal list\n> > literal quote\n> ```\n\n'
  const original = '\ufeff# Nested writing\r\n\nAnchor paragraph.\r\n\n' + corpus.replaceAll('\n', '\r\n') + 'Tail.\n'
  const path = join(root, 'writing.md'), settings = join(profile, 'settings.json')
  await writeFile(path, original); await writeFile(join(root, 'picture.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="48"><rect width="96" height="48" fill="#65d9b1"/></svg>')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false, players = 0
  const errors: string[] = [], pids: number[] = [], disk = () => readFile(path, 'utf8')
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const main = () => shell().locator('[data-document-writing-surface] .cm-content').first()
  const panel = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const replacement = () => panel().getByRole('textbox', { name: t('Markdown replacement'), exact: true })
  const primary = () => main().locator('[data-markdown-web-card]')
  const action = async (key: keyof typeof en) => { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t(key), exact: true }).click() }
  const resize = async (width: number) => { await app!.browserWindow(page).then(window => window.evaluate((win, width) => { win.setMinimumSize(520, 640); win.setSize(width, 1000) }, width)) }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await app.context().route('https://player.vimeo.com/video/**', async route => { players++; await route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>Nested player fixture</p><script>addEventListener("message", e => { if(e.data?.method === "ping") parent.postMessage({event:"ready"},"*") })</script>' }) })
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true }), open = page.getByRole('button', { name: 'Open view', exact: true })
    if (await enable.isVisible()) { try { await enable.click({ timeout: 3000 }) } catch (error) { if (!await open.isEnabled()) throw error } }
    await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await resize(1400)
    if (first) {
      const document = page.getByRole('region', { name: 'Document editor', exact: true })
      await document.getByLabel('Document actions', { exact: true }).click(); await document.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'writing.md'); await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    }
    first = false; await expect(main()).toBeVisible()
  }
  const top = async (text = main()) => { await text.press('Control+Home'); await shell().getByRole('tab', { selected: true }).first().click() }
  const geometry = async (text: Locator, selector: string, continuation: string) => {
    const block = text.locator(selector).first(); await block.scrollIntoViewIfNeeded(); await expect(block).toHaveAttribute('data-markdown-container', 'block')
    const metrics = await block.evaluate((node, continuation) => {
      const root = node.closest('.cm-content')!, box = node.getBoundingClientRect(), content = root.getBoundingClientRect(), style = getComputedStyle(root)
      const line = [...root.querySelectorAll('.cm-line')].find(line => line.textContent?.endsWith(continuation))
      const lineBox = line?.getBoundingClientRect(), gutter = node.querySelector(':scope > .rove-markdown-container-gutter')!, gutterBox = gutter.getBoundingClientRect()
      const marker = gutter.querySelector('.rove-markdown-container-marker')?.getBoundingClientRect()
      return { left: box.left, base: content.left + parseFloat(style.paddingLeft), right: box.right, available: content.right - parseFloat(style.paddingRight), indent: getComputedStyle(node).marginInlineStart,
        prose: lineBox && lineBox.left + parseFloat(getComputedStyle(line!).paddingLeft), gutter: { left: gutterBox.left, top: gutterBox.top, bottom: gutterBox.bottom }, top: box.top, bottom: box.bottom,
        marker: marker && { left: marker.left, right: marker.right, top: marker.top, bottom: marker.bottom }, detached: [...root.querySelectorAll('.cm-line')].map(line => { const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT); let value = ''; for (let text = walk.nextNode(); text; text = walk.nextNode()) if (parseFloat(getComputedStyle(text.parentElement!).fontSize) > 0) value += text.textContent; return value }).filter(value => /^[\s>•\d.)-]+$/.test(value) && !!value.trim()) }
    }, continuation)
    expect(metrics.left).toBeGreaterThan(metrics.base + 10); expect(metrics.right).toBeLessThanOrEqual(metrics.available + 1)
    expect(metrics.prose, JSON.stringify(metrics)).toBeDefined(); expect(Math.abs(metrics.left - metrics.prose!)).toBeLessThan(2)
    expect(metrics.gutter.left).toBeLessThan(metrics.left); expect(metrics.gutter.top).toBeGreaterThanOrEqual(metrics.top - 1)
    if (metrics.marker) { expect(metrics.marker.top).toBeGreaterThanOrEqual(metrics.top); expect(metrics.marker.bottom).toBeLessThanOrEqual(metrics.bottom); expect(metrics.marker.right).toBeLessThanOrEqual(metrics.left + 1) }
    expect(metrics.detached).toEqual([])
    return metrics
  }
  try {
    await launch(); await top(); await expect(primary()).toBeVisible()
    await expect(main().locator('[data-markdown-technical="math"] .katex')).toBeVisible(); await expect(main().locator('[data-markdown-technical="mermaid"] svg')).toBeVisible()
    const measured = []
    for (const [selector, prose] of [['.rove-markdown-web', 'Card continuation.'], ['[data-markdown-table]', 'Table continuation.'], ['[data-markdown-technical="math"]', 'Formula continuation.'], ['[data-markdown-technical="mermaid"]', 'Diagram continuation.']]) measured.push(await geometry(main(), selector!, prose!))
    await top(); await page.screenshot({ path: join(evidence, '01-nested-dark.png') })
    await primary().getByRole('button', { name: 'Load embedded content', exact: true }).click(); await expect(primary().locator('iframe')).toBeVisible(); await expect(primary().getByRole('status')).toHaveCount(0)
    const frame = (await primary().locator('iframe').elementHandle())!, loaded = players
    const table = main().locator('[data-markdown-table]'), cell = table.locator('[data-row="2"][data-column="0"]')
    await cell.getByRole('button').click(); const input = cell.locator('textarea'); await input.fill('Edited cell')
    await expect.poll(disk).toBe(original.replace('| first |', '| Edited cell |'))
    await input.press('Control+z'); await expect.poll(disk).toBe(original)
    expect(await frame.evaluate(node => node.isConnected)).toBe(true); expect(players).toBe(loaded)
    await top(); await primary().getByRole('button', { name: 'Edit link card', exact: true }).click()
    let dialog = page.getByRole('dialog', { name: 'Link card', exact: true }); await dialog.getByLabel('Link title', { exact: true }).fill('Edited nested card'); await dialog.getByRole('button', { name: 'Apply link card', exact: true }).click()
    await expect.poll(disk).toBe(original.replaceAll('Nested card', 'Edited nested card'))
    await main().press('Control+z'); await expect.poll(disk).toBe(original); await top()
    await primary().getByRole('button', { name: 'Edit embed source', exact: true }).click(); await expect(main()).toContainText('> - <figure'); await top()
    await main().locator('[data-markdown-technical="math"]').getByRole('button', { name: 'Edit formula', exact: true }).click(); await expect(main()).toContainText('> - $$'); await top()
    await main().locator('[data-markdown-technical="mermaid"]').getByRole('button', { name: 'Edit diagram', exact: true }).click(); await expect(main()).toContainText('- > ```mermaid'); await top()
    const picture = main().locator('[data-markdown-embed] img'); await picture.scrollIntoViewIfNeeded(); await expect.poll(() => picture.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(96)
    const prose = main().locator('.cm-line').filter({ hasText: 'Image continuation.' })
    const imageLeft = (await picture.boundingBox())!.x, proseLeft = await prose.evaluate(node => node.getBoundingClientRect().left + parseFloat(getComputedStyle(node).paddingLeft))
    expect(Math.abs(imageLeft - proseLeft)).toBeLessThan(2)
    await page.screenshot({ path: join(evidence, '04-media-and-lists.png') })
    await prose.click(); await expect.poll(() => main().evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('.cm-line')?.textContent)).toContain('Image continuation.')
    await page.keyboard.press('End'); await page.keyboard.insertText(' Edited.')
    await expect.poll(disk).toBe(original.replace('Image continuation.', 'Image continuation. Edited.'))
    await main().press('Control+z'); await expect.poll(disk).toBe(original); await top()
    await expect(main().locator('.rove-markdown-container-marker').filter({ hasText: /^4\.$/ })).toHaveCount(1)
    await expect(main().getByRole('checkbox', { name: 'Toggle Markdown checkbox', exact: true })).toBeChecked()
    const code = main().getByRole('group', { name: 'Code block', exact: true }); await code.getByRole('button', { name: 'Copy code', exact: true }).click(); await expect(code).toContainText('Copied')
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe('- literal list\n> literal quote')
    await code.getByRole('button', { name: 'Edit code source', exact: true }).click(); await expect(main()).toContainText('> ```text'); expect(await disk()).toBe(original)
    await top(); await resize(660); await geometry(main(), '.rove-markdown-web', 'Card continuation.'); await geometry(main(), '[data-markdown-table]', 'Table continuation.')
    expect(await shell().locator('[data-document-writing-surface] .cm-scroller').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    const preferences = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true; await top(); await page.screenshot({ path: join(evidence, '02-narrow-chinese-light.png') })
    await geometry(main(), '.rove-markdown-web', 'Card continuation.')
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } })); await expect(page.locator('html')).toHaveAttribute('lang', 'en'); chinese = false; await resize(1400)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source'); await main().press('Control+Home'); await main().press('Control+f')
    const find = shell().getByRole('textbox', { name: 'Find', exact: true }); await find.fill('Anchor paragraph.'); await find.press('Enter'); await find.press('Escape')
    await page.keyboard.press('Control+Alt+m'); await panel().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
    await panel().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source'); await replacement().fill('# Private writing\n\n' + corpus + 'Private tail.')
    await replacement().press('Control+Home'); await panel().getByLabel('Suggested Markdown view', { exact: true }).selectOption('live'); await replacement().press('Control+Home')
    await geometry(replacement(), '.rove-markdown-web', 'Card continuation.'); await geometry(replacement(), '[data-markdown-table]', 'Table continuation.')
    await replacement().locator('[data-markdown-web-card]').getByRole('button', { name: 'Edit link card', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Link card', exact: true }); await dialog.getByLabel('Link title', { exact: true }).fill('Private nested card'); await dialog.getByRole('button', { name: 'Apply link card', exact: true }).click()
    await expect(panel()).toContainText('Comment draft saved on this device.'); expect(await disk()).toBe(original)
    await replacement().press('Control+Home'); await page.screenshot({ path: join(evidence, '03-private-nesting.png') })
    await app!.close(); app = undefined; await launch(); if (!await panel().isVisible()) await action('Document comments')
    await replacement().press('Control+Home'); await expect(replacement().locator('[data-markdown-web-card]')).toContainText('Private nested card'); expect(await disk()).toBe(original)
    await panel().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source')
    const privateSource = '# Private writing\n\n' + corpus.replaceAll('Nested card', 'Private nested card') + 'Private tail.'
    await replacement().press('Control+a'); await replacement().press('Control+c')
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(privateSource)
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys(readMarkdownComments(await disk()).threads).length).toBe(1)
    const posted = await disk(), postedData = readMarkdownComments(posted), thread = Object.values(postedData.threads)[0]!
    expect(thread.comments[thread.initialCommentId!]!.suggestion!.replacement).toBe(privateSource)
    await panel().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect.poll(async () => readMarkdownComments(await disk()).threads[thread.id]?.comments[thread.initialCommentId!]?.suggestion?.decision?.accepted).toBe(true)
    const accepted = await disk(), acceptedData = readMarkdownComments(accepted)
    expect(accepted.slice(0, acceptedData.region!.from)).toBe(posted.slice(0, postedData.region!.from).replace('Anchor paragraph.', () => privateSource.replaceAll('\n', '\r\n')))
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await main().press('Control+z'); await expect.poll(disk).toBe(posted); await main().press('Control+Shift+z'); await expect.poll(disk).toBe(accepted)
    await app!.close(); app = undefined; await launch(); expect(await disk()).toBe(accepted)
    expect(errors).toEqual([]); succeeded = true
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ measured, players, succeeded }, null, 2))
  } finally {
    if (page && !page.isClosed() && !succeeded) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.txt'), await page.locator('body').innerText().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
