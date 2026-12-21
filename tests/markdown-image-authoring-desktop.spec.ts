import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { markdownResources } from '../packages/editor/src/shared/markdown-resources.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const scope of ['primary', 'private'] as const) test(`${scope} Markdown images support details, pointer and keyboard sizing, history and local recovery`, async () => {
  test.setTimeout(210000)
  const root = await mkdtemp(join(tmpdir(), 'rove-image-authoring-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, evidence, join(root, 'media')]) await mkdir(path, { recursive: true })
  const bytes = clipboardPng(); await writeFile(join(root, 'media/picture.png'), bytes)
  const body = '## Local media\n\n![First][shared]\n\n![Peer][shared]\n\n> - ![[media/picture.png|120]]\n\n| Image | Neighbor |\n| --- | --- |\n| ![Cell](media/picture.png) | **Keep** |\n\n[shared]: media/picture.png "Shared caption"\n'
  const original = '\ufeff# Image authoring\r\n\nOriginal paragraph.\r\n\n' + (scope === 'primary' ? body.replaceAll('\n', '\r\n') : '') + '\nTail.\n'
  const path = join(root, 'writing.md'), settings = join(profile, 'settings.json')
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], phases: unknown[] = []
  const t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'primary' ? page.locator('[data-source-pane]').first() : comments().locator('[data-markdown-suggestion-editor]')
  const text = () => owner().locator('.cm-content').first()
  const images = () => owner().locator('.rove-markdown-image')
  const form = () => page.getByRole('dialog', { name: t('Image details'), exact: true })
  const mode = (value: string) => owner().getByLabel(t(scope === 'primary' ? 'Markdown view' : 'Suggested Markdown view'), { exact: true }).selectOption(value)
  const snapshot = async () => scope === 'primary' ? readFile(path, 'utf8') : page.evaluate(() => {
    for (const key of Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.'))) {
      const value = JSON.parse(localStorage.getItem(key)!)
      for (const buffer of [value, ...value.others ?? []]) if (buffer.path === 'writing.md' && buffer.commentDrafts?.['0']) return String(buffer.commentDrafts['0'].replacement)
    }
    throw new Error('The original private image draft is unavailable.')
  })
  const resources = async () => markdownResources('writing.md', await snapshot())
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    const open = page.getByRole('button', { name: t('Open view'), exact: true }); await expect(open).toBeEnabled(); await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(1000, 900) })
    if (first) {
      if (!await shell().isVisible()) {
        const rich = page.getByRole('region', { name: t('Document editor'), exact: true })
        await rich.getByLabel(t('Document actions'), { exact: true }).click(); await rich.getByRole('button', { name: t('Open source editor'), exact: true }).click()
      }
      await openSourceFile(page, 'writing.md')
    }
    first = false
  }
  const details = async (index: number) => {
    const image = images().nth(index); await image.scrollIntoViewIfNeeded(); await image.hover(); await image.getByRole('button', { name: t('Image details'), exact: true }).click()
    await expect(form()).toBeVisible()
  }
  const apply = async () => { await form().getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(form()).toHaveCount(0) }
  const width = async (index: number, expected: number | undefined) => expect.poll(async () => (await resources())[index]?.width).toBe(expected)
  const undo = async (before: string) => { await text().focus(); await text().press('Control+z'); await expect.poll(snapshot).toBe(before) }
  const redo = async (after: string) => { await text().press('Control+Shift+z'); await expect.poll(snapshot).toBe(after); await text().press('Control+Home') }
  const drag = async (slider: Locator, delta: number, cancel = false) => {
    await slider.scrollIntoViewIfNeeded(); const box = (await slider.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + delta, y, { steps: 6 })
    if (cancel) await page.keyboard.press('Escape')
  }
  try {
    await launch()
    if (scope === 'private') {
      const primary = shell().locator('.cm-content').first(); await primary.press('Control+Home'); await primary.press('Control+f')
      const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
      await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
      await mode('source'); await text().fill(body); await mode('live')
    }
    await text().press('Control+Home'); await expect(images()).toHaveCount(4)
    const baseline = await snapshot(); await details(0)
    await form().getByRole('textbox', { name: t('Alternative text'), exact: true }).fill('Edited diagram')
    await form().getByRole('textbox', { name: t('Image caption'), exact: true }).fill('Caption from image controls')
    await form().getByRole('spinbutton', { name: t('Image width'), exact: true }).fill('210'); await apply(); await width(0, 210)
    const edited = await snapshot(), firstResource = (await resources())[0]!
    expect(firstResource.alt).toBe('Edited diagram'); expect(firstResource.title).toBe('Caption from image controls')
    expect(edited).toBe(baseline.replace('![First][shared]', '![Edited diagram|210](<media/picture.png> "Caption from image controls")'))
    expect((await resources())[1]!.alt).toBe('Peer'); expect((await resources())[1]!.title).toBe('Shared caption')
    await expect(images().first().locator('.rove-markdown-image-caption')).toHaveText('Caption from image controls')
    await undo(baseline); await redo(edited)
    const slider = () => images().first().getByRole('slider', { name: t('Resize image'), exact: true })
    await expect.poll(() => images().first().locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await drag(slider(), 40); expect(await snapshot()).toBe(edited)
    await page.mouse.up(); await width(0, 250); const resized = await snapshot()
    await expect.poll(() => images().first().locator('img').evaluate(node => Math.round(node.getBoundingClientRect().width))).toBe(250)
    await undo(edited); await redo(resized)
    await slider().focus(); await slider().press('ArrowRight'); await width(0, 260); await expect(slider()).toBeFocused()
    const keyed = await snapshot(); await drag(slider(), -45, true); await page.mouse.up(); expect(await snapshot()).toBe(keyed)
    await details(0); await form().getByRole('button', { name: t('Reset image size'), exact: true }).click(); await apply(); await width(0, undefined)
    await undo(keyed); await text().press('Control+Home')
    await details(2); await form().getByRole('spinbutton', { name: t('Image width'), exact: true }).fill('180'); await apply(); await width(2, 180)
    expect(await snapshot()).toContain('![[media/picture.png|180]]')
    const beforeCell = await snapshot(); await details(3)
    await form().getByRole('textbox', { name: t('Alternative text'), exact: true }).fill('Cell | description')
    await form().getByRole('textbox', { name: t('Image caption'), exact: true }).fill('Cell caption')
    await form().getByRole('spinbutton', { name: t('Image width'), exact: true }).fill('96'); await apply(); await width(3, 96)
    const afterCell = await snapshot(); expect(afterCell.split('\n').length).toBe(beforeCell.split('\n').length); expect(afterCell).toContain('| **Keep** |')
    await expect(images().nth(3).locator('.rove-markdown-image-caption')).toHaveText('Cell caption')
    await page.screenshot({ path: join(evidence, '01-table-image-details.png') })
    await mode('source'); await text().press('Control+Home'); await text().press('Control+z'); await expect.poll(snapshot).toBe(beforeCell)
    await text().press('Control+Shift+z'); await expect.poll(snapshot).toBe(afterCell); await mode('live'); await text().press('Control+Home')
    if (scope === 'primary') {
      await mode('reading'); await expect(owner().getByRole('button', { name: t('Image details'), exact: true })).toHaveCount(0); await expect(owner().getByRole('slider')).toHaveCount(0); await mode('live')
    } else expect(await readFile(path, 'utf8')).toBe(original)
    phases.push({ stage: 'direct-editing-and-history', source: afterCell })
    await app!.close(); app = undefined; await launch()
    if (scope === 'private' && !await comments().isVisible()) { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Document comments'), exact: true }).click() }
    expect(await snapshot()).toBe(afterCell); await expect(images()).toHaveCount(4)
    await details(0)
    const configured = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...configured, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    await expect(form().getByRole('textbox', { name: t('Alternative text'), exact: true })).toHaveValue('Edited diagram')
    await expect(form().getByRole('button', { name: t('Close image panel'), exact: true })).toBeInViewport()
    await expect(form().getByRole('button', { name: t('Apply image details'), exact: true })).toBeInViewport()
    const presentation = await form().evaluate(node => {
      const style = (selector: string) => { const value = getComputedStyle(node.querySelector(selector)!); return { font: value.font, color: value.color, background: value.backgroundColor, padding: value.padding, margin: value.margin, display: value.display } }
      return { label: style('label'), help: style('p'), input: style('textarea'), close: style('header button'), apply: style('button[type=submit]') }
    })
    await page.screenshot({ path: join(evidence, '02-localized-image-form.png') })
    await form().getByRole('textbox', { name: t('Image caption'), exact: true }).fill('恢复后的图片说明'); await apply()
    await expect.poll(async () => (await resources())[0]?.title).toBe('恢复后的图片说明'); const final = await snapshot()
    if (scope === 'private') {
      expect(await readFile(path, 'utf8')).toBe(original)
      await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click()
      await expect.poll(async () => Object.keys(readMarkdownComments(await readFile(path, 'utf8')).threads).length).toBe(1)
      const posted = await readFile(path, 'utf8'), data = readMarkdownComments(posted), thread = Object.values(data.threads)[0]!
      await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
      await expect.poll(async () => readMarkdownComments(await readFile(path, 'utf8')).threads[thread.id]?.comments[thread.initialCommentId!]?.suggestion?.decision?.accepted).toBe(true)
      const accepted = await readFile(path, 'utf8')
      expect(accepted.slice(0, readMarkdownComments(accepted).region!.from)).toBe(posted.slice(0, data.region!.from).replace('Original paragraph.', final.replaceAll('\n', '\r\n')))
      phases.push({ stage: 'accepted', source: accepted })
    }
    expect(await readFile(join(root, 'media/picture.png'))).toEqual(bytes); expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, original, baseline, final, phases, presentation, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.mouse.up().catch(() => {}); await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}) }
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, phases }, null, 2))
  }
})
