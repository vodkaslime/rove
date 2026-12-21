import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown reading, outline and statistics retain local bytes, drafts, undo, media and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-reading-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff---\r\ntitle: Reading fixture\r\n---\r\n# Start\r\n\r\nA **bold** paragraph with [another note](other.md).\r\n\r\n- [ ] Keep unchanged\r\n\r\n![Local picture](picture.svg)\r\n\r\n| Name | Value |\r\n| --- | --- |\r\n| first | second |\r\n\r\n' + Array.from({ length: 80 }, (_, index) => `Passage ${index}: retained reading and writing.\r\n\r\n`).join('') + '## Destination\r\n\r\nNavigation destination.\r\n\r\n## Destination\r\n\r\nSecond destination.\r\n'
  await writeFile(join(root, 'reading.md'), original); await writeFile(join(root, 'other.md'), '# Other note\n')
  const imageBytes = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="64"><rect width="120" height="64" fill="#7d984a"/></svg>'
  await writeFile(join(root, 'picture.svg'), imageBytes)
  const mediaLayout = '# Local reading\n\n![Small local icon|16](picture.svg "Keep the small image caption.")\n\nProse after the small image.\n\n![Missing local picture](missing.svg)\n\n![Remote picture](https://example.invalid/picture.png)\n\nEnd of reading.\n'
  await writeFile(join(root, 'media-layout.md'), mediaLayout)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false, stderr = ''
  const errors: string[] = [], pids: number[] = []
  const label = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: label('Text editor'), exact: true })
  const content = () => editor().locator('.cm-content')
  const mode = () => editor().getByLabel(label('Markdown view'), { exact: true })
  const keyboardReadingFocus = async () => {
    await mode().focus()
    for (let index = 0; index < 30 && !await content().evaluate(node => node === document.activeElement); index++) await page.keyboard.press('Shift+Tab')
    await expect(content()).toBeFocused()
    expect(await content().evaluate(node => node.matches(':focus-visible'))).toBe(true)
    await content().press('Control+Home')
  }
  const disk = () => readFile(join(root, 'reading.md'), 'utf8')
  const action = async (name: keyof typeof en) => { await editor().getByLabel(label('Editor actions'), { exact: true }).click(); await editor().getByRole('button', { name: label(name), exact: true }).click() }
  const choose = async (path: string) => {
    await action('Browse files')
    const browser = editor().getByRole('complementary', { name: label('Browse files'), exact: true })
    await browser.getByLabel(label('File path'), { exact: true }).fill(path)
    await browser.getByRole('button', { name: label('Open'), exact: true }).click()
    await expect(browser).toHaveCount(0)
  }
  const draft = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.')).map(key => JSON.parse(localStorage.getItem(key)!)).find(value => value.path === 'reading.md'))
  const maximize = async () => {
    const pane = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) })
    const button = pane.getByRole('button', { name: 'Maximize pane', exact: true })
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await maximize()
    if (first) {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'reading.md')
    }
    first = false
  }
  const savePreference = async (enabled: boolean) => {
    await action('Editor settings')
    const panel = editor().getByRole('complementary', { name: label('Editor settings'), exact: true })
    await panel.getByLabel(label('Automatically save workspace files'), { exact: true }).setChecked(enabled)
    await panel.getByRole('button', { name: label('Apply editor preferences'), exact: true }).click()
    await expect(panel).toContainText(label('Editor preferences applied.'))
    await panel.getByRole('button', { name: label('Close editor panel'), exact: true }).click()
  }
  try {
    await launch(); await mode().selectOption('source')
    await content().press('Control+End'); await page.keyboard.insertText('Authored addition.')
    await mode().selectOption('reading')
    await expect(content()).toHaveAttribute('contenteditable', 'false'); await expect(content()).toHaveAttribute('aria-readonly', 'true')
    await expect(editor().locator('.cm-gutters')).toHaveCount(0)
    await expect(editor().locator('.cm-activeLine')).toHaveCount(0)
    await expect.poll(disk).toBe(original + 'Authored addition.')
    await keyboardReadingFocus()
    await expect(content()).toBeFocused()
    await expect(content()).toHaveCSS('outline-style', 'none')
    await expect(editor().locator('.cm-cursorLayer')).toBeHidden()
    await page.screenshot({ path: join(evidence, '04-reading-keyboard-focus.png') })
    await content().press('Control+a')
    await expect(editor().locator('.cm-selectionBackground').first()).toBeVisible()
    await editor().getByLabel(label('Editor actions'), { exact: true }).click()
    await expect(editor().getByLabel(label('Editor actions'), { exact: true }).locator('..').getByRole('button', { name: 'Ask Agent about selection', exact: true })).toBeDisabled()
    await editor().getByLabel(label('Editor actions'), { exact: true }).press('Escape')
    await content().press('Control+c')
    const copied = await app!.evaluate(({ clipboard }) => clipboard.readText())
    expect(copied).toBe(original + 'Authored addition.')
    await content().press('Backspace'); await content().press('Control+x'); await content().press('Control+v'); await content().press('Control+z')
    expect(await disk()).toBe(original + 'Authored addition.')
    expect((await draft()).text).toBe(original + 'Authored addition.')
    await content().press('Control+Home')
    await expect(editor().getByRole('checkbox', { name: 'Toggle Markdown checkbox', exact: true })).toBeDisabled()
    await expect.poll(() => editor().getByRole('img', { name: 'Local picture', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await expect(editor().getByRole('button', { name: 'Edit image source', exact: true })).toBeHidden()
    await expect(editor().getByRole('button', { name: 'Edit table source', exact: true })).toBeHidden()
    const picture = () => editor().locator('[data-markdown-embed="image"]')
    const originalImage = () => picture().getByRole('button', { name: label('View original image'), exact: true })
    const imageBox = await picture().boundingBox()
    // Reach the original-image action through the actual Tab order. It must
    // remain available without reserving a control row or moving the prose.
    await content().press('Control+Home')
    for (let index = 0; index < 20 && !await originalImage().evaluate(node => node === document.activeElement); index++) await page.keyboard.press('Tab')
    await expect(originalImage()).toBeFocused()
    await expect(originalImage()).toBeInViewport()
    await expect(picture().locator('.rove-markdown-media-actions')).toHaveCSS('opacity', '1')
    expect(await picture().boundingBox()).toEqual(imageBox)
    await page.screenshot({ path: join(evidence, '05-reading-image-keyboard.png') })
    await originalImage().press('Enter')
    const attachments = page.getByRole('dialog', { name: label('Document attachments'), exact: true })
    await expect(attachments).toBeVisible()
    await expect(attachments).toContainText('picture.svg')
    await attachments.getByRole('button', { name: label('Close document panel'), exact: true }).click()
    await editor().getByRole('button', { name: 'Row 2, column 1', exact: true }).click()
    await expect(editor().locator('[data-markdown-table] [data-editing]')).toHaveCount(0)
    await action('Document properties')
    const properties = editor().getByRole('complementary', { name: 'Document properties', exact: true })
    await expect(properties.getByRole('textbox', { name: 'Property title', exact: true })).toBeDisabled()
    await properties.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await content().press('Control+f')
    const search = editor().getByRole('textbox', { name: 'Find', exact: true })
    await search.pressSequentially('Navigation destination'); await search.press('Enter')
    await expect(editor().locator('.cm-searchMatch-selected')).toContainText('Navigation destination')
    await search.press('Escape')
    await action('Document outline')
    const outline = () => editor().getByRole('complementary', { name: label('Document outline'), exact: true })
    await expect(outline().getByRole('button', { name: 'Destination', exact: true })).toHaveCount(2)
    await outline().getByRole('button', { name: 'Destination', exact: true }).last().focus(); await page.keyboard.press('Enter')
    await expect(outline()).toHaveCount(0)
    await expect.poll(async () => (await draft()).anchor).toBe(original.replace(/\r\n/g, '\n').lastIndexOf('## Destination'))
    await expect(content().locator('.cm-line').filter({ hasText: 'Second destination.' })).toBeInViewport()
    await action('Document statistics')
    const statistics = () => editor().getByRole('complementary', { name: label('Document statistics'), exact: true })
    await expect(statistics().locator('dt').filter({ hasText: /^Words$/ }).locator('..').locator('dd')).not.toHaveText('0')
    await expect(statistics().locator('dt').filter({ hasText: /^Attachments$/ }).locator('..').locator('dd')).toHaveText('1')
    await page.screenshot({ path: join(evidence, '01-reading-statistics.png') })
    await statistics().getByRole('button', { name: 'Close editor panel', exact: true }).press('Escape'); await expect(statistics()).toHaveCount(0)
    await action('Edit document'); await expect(mode()).toHaveValue('source')
    await expect(editor().locator('.cm-cursorLayer')).not.toHaveCSS('display', 'none')
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(original + 'Authored addition.')
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await savePreference(false)
    await content().press('Control+End'); await page.keyboard.insertText('Manual draft.')
    await mode().selectOption('reading'); expect(await disk()).toBe(original)
    await openSourceFile(page, 'other.md'); await expect(mode()).toHaveValue('live')
    await openSourceFile(page, 'reading.md'); await expect(mode()).toHaveValue('reading')
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await maximize()
    await expect(mode()).toHaveValue('reading'); expect((await draft()).text).toBe(original + 'Manual draft.')
    await app!.close(); app = undefined; await launch()
    await expect(mode()).toHaveValue('reading'); await expect(content()).toHaveAttribute('contenteditable', 'false')
    expect((await draft()).text).toBe(original + 'Manual draft.'); expect(await disk()).toBe(original)
    await action('Edit document'); await expect(mode()).toHaveValue('source')
    await content().press('Control+s'); await expect.poll(disk).toBe(original + 'Manual draft.')
    await mode().selectOption('reading'); await savePreference(true)
    const outside = original.replace('## Destination', '## Outside heading') + 'Manual draft.'
    await writeFile(join(root, 'reading.md'), outside)
    await expect.poll(async () => (await draft()).text).toBe(outside)
    await action('Reload from disk'); await expect(mode()).toHaveValue('reading')
    await action('Document outline'); await expect(outline().getByRole('button', { name: 'Outside heading', exact: true })).toBeVisible()
    await outline().getByRole('button', { name: 'Start', exact: true }).click()
    const headingGeometry = await editor().locator('.rove-md-heading-1').evaluate(node => ({ top: node.getBoundingClientRect().top, scrollTop: node.closest('.cm-scroller')!.getBoundingClientRect().top, font: getComputedStyle(node).fontSize }))
    expect(headingGeometry.top).toBeGreaterThanOrEqual(headingGeometry.scrollTop)
    expect(parseFloat(headingGeometry.font)).toBeGreaterThan(await content().evaluate(node => parseFloat(getComputedStyle(node).fontSize)))
    await writeFile(join(evidence, 'heading-geometry.json'), JSON.stringify(headingGeometry))
    await page.screenshot({ path: join(evidence, '02-reading-media.png') })
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await keyboardReadingFocus()
    await expect(content()).toHaveCSS('outline-style', 'none')
    await expect(editor().locator('.cm-cursorLayer')).toBeHidden()
    await expect.poll(() => picture().locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await page.screenshot({ path: join(evidence, '06-chinese-light-reading-focus.png') })
    await picture().hover(); await expect(originalImage()).toBeInViewport()
    await expect(originalImage()).toHaveAttribute('title', label('View original image'))
    await page.screenshot({ path: join(evidence, '07-chinese-light-image-hover.png') })
    await choose('media-layout.md'); await mode().selectOption('reading')
    const small = editor().locator('[data-markdown-embed="image"]').filter({ has: page.getByRole('img', { name: 'Small local icon', exact: true }) })
    await expect(small.locator('img')).toHaveJSProperty('naturalWidth', 120)
    await expect(small.locator('.rove-markdown-image-caption')).toHaveText('Keep the small image caption.')
    const smallImageBox = await small.locator('img').boundingBox(); expect(smallImageBox!.width).toBe(16)
    const captionBox = (await small.locator('.rove-markdown-image-caption').boundingBox())!
    expect(captionBox.width).toBeGreaterThan(100); expect(captionBox.height).toBeLessThan(50)
    await keyboardReadingFocus(); await page.keyboard.press('Tab')
    const smallAction = small.getByRole('button', { name: label('View original image'), exact: true })
    await expect(smallAction).toBeFocused()
    const controlBox = (await smallAction.boundingBox())!, currentCaptionBox = (await small.locator('.rove-markdown-image-caption').boundingBox())!
    expect(controlBox.y + controlBox.height).toBeLessThanOrEqual(currentCaptionBox.y)
    await expect(editor().getByRole('button', { name: label('Retry image'), exact: true })).toBeVisible()
    const remote = editor().locator('[data-remote-image]')
    await expect(remote.getByRole('status')).toHaveText(label('Remote image'))
    await expect(remote.getByRole('button', { name: label('View original image'), exact: true })).toHaveCount(0)
    await page.screenshot({ path: join(evidence, '08-small-and-unavailable-images.png') })
    await writeFile(join(root, 'missing.svg'), imageBytes)
    await editor().getByRole('button', { name: label('Retry image'), exact: true }).click()
    await expect(editor().getByRole('img', { name: 'Missing local picture', exact: true })).toHaveJSProperty('naturalWidth', 120)
    await expect(editor().getByRole('button', { name: label('Retry image'), exact: true })).toHaveCount(0)
    expect(await readFile(join(root, 'media-layout.md'), 'utf8')).toBe(mediaLayout)
    expect(await readFile(join(root, 'picture.svg'), 'utf8')).toBe(imageBytes)
    await page.screenshot({ path: join(evidence, '09-recovered-reading-image.png') })
    await choose('reading.md')
    await action('Document outline'); await expect(outline()).toBeInViewport()
    await page.screenshot({ path: join(evidence, '03-chinese-light-outline.png') })
    await outline().getByRole('button', { name: 'Outside heading', exact: true }).click()
    await expect(content().locator('.cm-line').filter({ hasText: 'Navigation destination.' })).toBeInViewport()
    await action('Document statistics'); await expect(statistics()).toBeInViewport()
    await statistics().getByRole('button', { name: label('Close editor panel'), exact: true }).click()
    await action('Edit document'); await expect(content()).toHaveAttribute('contenteditable', 'true')
    expect(await disk()).toBe(outside); expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ pids, errors, autosave: true, manualDraft: true, moduleRestart: true, applicationRestart: true, originalUndo: true, externalChange: true, chineseNarrow: true, readingSelectionCopy: true, keyboardImageAccess: true, imageControlsKeepLayout: true, smallImageCaption: true, imageFailureRetry: true, remotePlaceholder: true }, null, 2))
    succeeded = true
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(evidence, 'failure.json'), JSON.stringify({ root, pids, errors, stderr }, null, 2)); throw error
  } finally { await app?.close(); if (succeeded) await rm(root, { recursive: true, force: true }) }
})
