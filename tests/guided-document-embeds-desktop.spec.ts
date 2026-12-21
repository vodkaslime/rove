import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { readMarkdownComments, withoutMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('guided embeds preserve exact files, live rich sources and private drafts through editing and recovery', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-guided-embeds-')), profile = join(root, '.profile'), settings = join(profile, 'settings.json')
  const evidence = test.info().outputPath('evidence'), path = join(root, 'writing.md'), targetPath = 'targets/source.md'
  await mkdir(profile); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'targets')); await mkdir(join(root, 'Notes'))
  const original = '\ufeff# Writer\r\n\nDraft anchor.\r\n\n'
  const targetOriginal = '# Destination\n\n## Details\n\n**Rich source text.**\n\n![Local diagram](picture.svg)\n\n## Other\n\nOutside selected section.\n\nNamed **paragraph**. ^chosen\n'
  const targetChanged = targetOriginal.replace('Rich source text.', 'Updated rich text.')
  const native = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native destination', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', tags: [], properties: {},
    blocks: [{ id: 'native-heading', type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: 'Overview', styles: {} }], children: [{ id: 'nested-stable', type: 'paragraph', content: [{ type: 'text', text: 'Nested destination', styles: {} }] }] }] }
  const nativeBytes = JSON.stringify(native)
  const pictureBytes = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="#16c466"/></svg>'
  await writeFile(join(root, 'targets/picture.svg'), pictureBytes)
  await writeFile(path, original); await writeFile(join(root, targetPath), targetOriginal); await writeFile(join(root, 'Notes/native.rove.json'), nativeBytes)
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const errors: string[] = [], stages: string[] = [], pids: number[] = []
  const t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const content = () => shell().locator('.cm-content').first(), disk = () => readFile(path, 'utf8')
  const panel = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const privateEditor = () => panel().locator('[data-markdown-suggestion-editor]')
  const replacement = () => privateEditor().getByRole('textbox', { name: t('Markdown replacement'), exact: true })
  const privateText = async () => (await replacement().locator('.cm-line').allTextContents()).join('\n')
  const dialog = () => page.getByRole('dialog', { name: new RegExp('^(' + t('Edit document embed') + '|' + t('Embed document') + ')$') })
  const primaryEmbeds = () => content().locator('[data-markdown-reference]')
  const privateEmbeds = () => privateEditor().locator('[data-markdown-reference]')
  const action = async (key: keyof typeof en) => { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t(key), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    const open = page.getByRole('button', { name: 'Open view', exact: true }); await expect(open).toBeEnabled(); await open.click()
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
    await shell().getByLabel(t('Markdown view'), { exact: true }).selectOption('source'); await content().press('Control+Home'); await content().press('Control+f')
    const search = shell().getByRole('textbox', { name: t('Find'), exact: true }); await search.fill(text); await search.press('Enter')
    await expect(shell().locator('.cm-searchMatch-selected')).toHaveText(text); await search.press('Escape')
  }
  const slash = async (view: Locator, replace = false, indented = false) => {
    if (replace) { await view.press('Home'); await view.press('Shift+End') }
    else await view.press('Control+End')
    await view.pressSequentially((indented ? '  ' : '') + '/embed')
    const option = page.getByRole('listbox', { name: t('Completions'), exact: true }).getByRole('option')
      .filter({ has: page.locator('.cm-completionLabel').filter({ hasText: new RegExp('^' + t('Embed document') + '$') }) })
    await expect(option).toBeVisible(); await option.click(); await expect(dialog()).toBeVisible()
  }
  const choose = async (name: string, passage?: string) => {
    const form = dialog()
    if (!await form.getByRole('combobox', { name: t('Search documents'), exact: true }).isVisible())
      await form.getByRole('button', { name: t('Choose a document'), exact: true }).click()
    await form.getByLabel(t('Link to'), { exact: true }).selectOption(passage ? 'passage' : 'document')
    const input = form.getByRole('combobox', { name: t('Search documents'), exact: true }); await input.fill(name)
    await expect(form.getByRole('listbox', { name: t('Documents'), exact: true }).getByRole('option')).toHaveCount(1)
    await input.press('Enter')
    if (passage) {
      const input = form.getByRole('combobox', { name: t('Search passages'), exact: true }); await input.fill(passage)
      await expect(form.getByRole('listbox', { name: t('Source passages'), exact: true }).getByRole('option')).toHaveCount(1)
      await input.press('Enter')
    }
    await expect(form.getByLabel(t('Link destination'), { exact: true })).toBeFocused()
  }
  const apply = async () => { await dialog().getByRole('button', { name: t('Apply embed'), exact: true }).click(); await expect(dialog()).toHaveCount(0) }
  const showPrimary = async () => { await shell().getByLabel(t('Markdown view'), { exact: true }).selectOption('live'); await content().press('Control+End') }
  const showPrivate = async () => { await privateEditor().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('live'); await replacement().press('Control+End') }
  const image = async (scope: Locator) => {
    const picture = scope.getByRole('img', { name: 'Local diagram', exact: true })
    await expect.poll(() => picture.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(160)
    expect(await picture.evaluate((node: HTMLImageElement) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; const context = canvas.getContext('2d')!; context.drawImage(node, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data] })).toEqual([22, 196, 102, 255])
  }
  try {
    await launch(); await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await slash(content())
    await writeFile(join(evidence, 'open-selection.json'), JSON.stringify(await content().evaluate(node => {
      const view = (node as HTMLElement & { cmTile: { view: { state: { selection: { toJSON(): unknown } } } } }).cmTile.view
      return view.state.selection.toJSON()
    }), null, 2))
    await dialog().getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(content()).toBeFocused(); await expect.poll(disk).toBe(original + '/embed')
    await writeFile(join(evidence, 'cancel-selection.json'), JSON.stringify(await page.evaluate(() => {
      const selected = window.getSelection()
      const node = document.querySelector('.cm-content') as HTMLElement & { cmTile: { view: { state: { selection: { toJSON(): unknown } } } } }
      return { state: node.cmTile.view.state.selection.toJSON(), text: selected?.toString(), anchor: selected?.anchorNode?.textContent, anchorOffset: selected?.anchorOffset,
        focus: selected?.focusNode?.textContent, focusOffset: selected?.focusOffset }
    }), null, 2))
    await expect.poll(() => content().evaluate(node => {
      const state = (node as HTMLElement & { cmTile: { view: { state: { selection: { main: { from: number; to: number } }; doc: { sliceString(from: number, to: number): string } } } } }).cmTile.view.state
      return state.doc.sliceString(state.selection.main.from, state.selection.main.to)
    })).toBe('/embed')
    await slash(content(), true, true); await choose('source.md', 'Details'); await apply()
    const embedded = original + '![Details](<targets/source.md#details>)\r\n\r\n'
    await expect.poll(disk).toBe(embedded); await expect(content()).toBeFocused()
    await page.keyboard.insertText('Continued writing.'); await expect.poll(disk).toBe(embedded + 'Continued writing.')
    const written = await disk()
    await content().press('Control+z'); await expect.poll(disk).toBe(embedded)
    await content().press('Control+z'); await expect.poll(disk).toBe(original + '  /embed')
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(embedded)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(written)
    await showPrimary(); await expect(primaryEmbeds()).toContainText('Rich source text.'); await image(primaryEmbeds())
    await expect(primaryEmbeds().locator('strong')).toHaveText('Rich source text.'); await expect(primaryEmbeds()).not.toContainText('Outside selected section.')
    await expect(primaryEmbeds().locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
    await primaryEmbeds().getByRole('button', { name: 'Edit document embed', exact: true }).click(); await apply(); expect(await disk()).toBe(written)
    await content().press('Control+End'); await primaryEmbeds().getByRole('button', { name: 'Edit document embed', exact: true }).click()
    await choose('source.md', 'chosen'); await apply()
    const retargeted = written.replace('#details', '#%5Echosen'); await expect.poll(disk).toBe(retargeted)
    await content().press('Control+End'); await expect(primaryEmbeds()).toContainText('Named paragraph.'); await expect(primaryEmbeds()).not.toContainText('Rich source text.')
    await primaryEmbeds().getByRole('button', { name: 'Edit document embed', exact: true }).click()
    await dialog().getByRole('button', { name: 'Remove embed', exact: true }).click()
    await expect.poll(disk).toBe(retargeted.replace('![Details](<targets/source.md#%5Echosen>)', ''))
    await content().press('Control+z'); await expect.poll(disk).toBe(retargeted)
    await content().press('Control+z'); await expect.poll(disk).toBe(written)
    await content().press('Control+End'); await expect(primaryEmbeds()).toContainText('Rich source text.')
    stages.push('primary-guided-insert-edit-remove-and-exact-history')
    await writeFile(join(root, targetPath), targetChanged); await expect(primaryEmbeds()).toContainText('Updated rich text.')
    const mounted = await primaryEmbeds().locator('.bn-editor').elementHandle()
    await page.waitForTimeout(2300); expect(await mounted!.evaluate(node => node.isConnected)).toBe(true)
    await rename(join(root, targetPath), join(root, targetPath + '.held'))
    await expect(primaryEmbeds()).toContainText('Source unavailable. Showing the last displayed content.')
    await expect(primaryEmbeds()).toContainText('Updated rich text.'); expect(await disk()).toBe(written)
    await rename(join(root, targetPath + '.held'), join(root, targetPath))
    await primaryEmbeds().getByRole('button', { name: 'Retry link', exact: true }).click()
    await expect(primaryEmbeds()).not.toContainText('Source unavailable.'); await image(primaryEmbeds())
    await page.screenshot({ path: join(evidence, '01-primary-live-embed.png') }); stages.push('source-refresh-retained-preview-missing-and-recovery')
    await find('Draft anchor.'); await content().press('Control+Alt+m')
    await panel().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
    await privateEditor().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source'); await replacement().fill('')
    await slash(replacement(), false, true); await choose('Native destination', 'Nested destination'); await apply()
    const nativeHref = documentLink({ documentId: native.id, blockId: 'nested-stable' })
    const privateNative = '![Nested destination](<' + nativeHref + '>)\n\n'
    await expect.poll(privateText).toBe(privateNative); expect(await disk()).toBe(written)
    await slash(replacement()); await choose('source.md', 'Details'); await apply()
    const privateWritten = privateNative + '![Details](<targets/source.md#details>)\n\n'
    await expect.poll(privateText).toBe(privateWritten); await showPrivate()
    await expect(privateEmbeds()).toHaveCount(2); await expect(privateEmbeds().first()).toContainText('Nested destination'); await image(privateEmbeds().last())
    await expect(privateEmbeds().first()).not.toContainText('Overview'); expect(await disk()).toBe(written)
    await privateEmbeds().first().getByRole('button', { name: 'Edit document embed', exact: true }).click()
    await dialog().getByRole('button', { name: 'Remove embed', exact: true }).click(); await expect(privateEmbeds()).toHaveCount(1)
    await replacement().press('Control+z'); await showPrivate(); await expect(privateEmbeds()).toHaveCount(2); expect(await disk()).toBe(written)
    await page.screenshot({ path: join(evidence, '02-private-rich-embeds.png') })
    await privateEmbeds().first().getByRole('button', { name: 'Native destination', exact: true }).click()
    const nativeView = page.getByRole('region', { name: 'Document editor', exact: true })
    await expect(nativeView.getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Native destination')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('[data-id]')?.getAttribute('data-id'))).toBe('nested-stable')
    await nativeView.getByLabel('Document actions', { exact: true }).click(); await nativeView.getByRole('button', { name: 'Open source editor', exact: true }).click()
    await openSourceFile(page, 'writing.md'); if (!await panel().isVisible()) await action('Document comments')
    await showPrivate(); await expect(privateEmbeds()).toHaveCount(2)
    stages.push('private-rich-media-preview-independent-history-and-navigation')
    await privateEmbeds().first().getByRole('button', { name: 'Edit document embed', exact: true }).click()
    await dialog().getByRole('button', { name: 'Choose a document', exact: true }).click()
    const query = dialog().getByRole('combobox', { name: 'Search documents', exact: true }); await query.fill('source.md')
    await dialog().getByLabel('Link to', { exact: true }).selectOption('passage')
    await expect(dialog().getByRole('listbox', { name: 'Documents', exact: true }).getByRole('option')).toHaveCount(1)
    await query.press('Enter'); await dialog().getByRole('combobox', { name: 'Search passages', exact: true }).fill('chosen')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await expect(dialog().getByRole('combobox', { name: t('Search passages'), exact: true })).toHaveValue('chosen')
    expect(await dialog().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '03-chinese-embed-picker.png') })
    await page.keyboard.press('Escape'); await expect(dialog().getByRole('combobox', { name: t('Search documents'), exact: true })).toBeFocused()
    await page.keyboard.press('Escape'); await expect(dialog().getByLabel(t('Link destination'), { exact: true })).toBeFocused()
    await page.keyboard.press('Escape'); await expect(dialog()).toHaveCount(0); await expect(replacement()).toBeFocused()
    await privateEditor().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source'); await expect.poll(privateText).toBe(privateWritten)
    expect(await disk()).toBe(written); stages.push('narrow-localized-picker-retains-selection-and-cancel-focus')
    const currentPrefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...currentPrefs, locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'en'); chinese = false
    await app!.close(); app = undefined; await launch()
    await app!.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1120, 950)))
    if (!await panel().isVisible()) await action('Document comments')
    await privateEditor().getByLabel('Suggested Markdown view', { exact: true }).selectOption('source'); await expect.poll(privateText).toBe(privateWritten)
    expect(await disk()).toBe(written); await showPrivate(); await expect(privateEmbeds()).toHaveCount(2); await image(privateEmbeds().last())
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.values(readMarkdownComments(await disk()).threads).length).toBe(1)
    const posted = await disk(); expect(posted.startsWith(written)).toBe(true)
    await panel().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect.poll(async () => Object.values(readMarkdownComments(await disk()).threads).flatMap(thread => Object.values(thread.comments)).some(comment => comment.suggestion?.decision?.accepted === true)).toBe(true)
    const acceptedBody = withoutMarkdownComments(posted).replace('Draft anchor.', privateWritten.replaceAll('\n', '\r\n'))
    await expect.poll(async () => withoutMarkdownComments(await disk())).toBe(acceptedBody)
    const accepted = await disk(); expect(accepted).not.toBe(posted)
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await content().press('Control+z'); await expect.poll(disk).toBe(posted)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(accepted)
    await showPrimary(); await expect(primaryEmbeds()).toHaveCount(3)
    expect(await readFile(join(root, targetPath), 'utf8')).toBe(targetChanged)
    expect(await readFile(join(root, 'Notes/native.rove.json'), 'utf8')).toBe(nativeBytes)
    expect(await readFile(join(root, 'targets/picture.svg'), 'utf8')).toBe(pictureBytes)
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    stages.push('private-restart-post-acceptance-and-exact-source-retention')
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, pids, stages, errors, original, embedded, written, privateWritten, posted, accepted, acceptedBody, targetChanged, nativeBytes, pictureBytes }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
  }
})
