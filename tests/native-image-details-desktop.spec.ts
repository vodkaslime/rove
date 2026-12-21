import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, writeFile, truncate } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { note, paragraph } from './native-document-fixture.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { DocumentRecovery } from '../packages/editor/src/client/documents.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const scope of ['primary', 'private'] as const) test(`${scope} native image details preview without uploading, retain one undo and recover through original owners`, async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-native-image-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  const oldBytes = clipboardPng([20, 180, 100]), newBytes = clipboardPng([230, 100, 30])
  const oldPath = 'Notes/assets/' + createHash('sha256').update(oldBytes).digest('hex') + '/original.png'
  const newPath = 'Notes/assets/' + createHash('sha256').update(newBytes).digest('hex') + '/replacement.png'
  for (const directory of [profile, evidence, join(root, oldPath, '..')]) await mkdir(directory, { recursive: true })
  await writeFile(join(root, oldPath), oldBytes)
  const oversized = join(root, 'oversized.png')
  await writeFile(oversized, ''); await truncate(oversized, 256 * 1024 * 1024 + 1)
  const original = note([paragraph('before', 'Original paragraph'), { id: 'image', type: 'image', props: {
    url: 'rove-asset:' + encodeURIComponent(oldPath) + '#image%2Fpng', alt: 'Original description', caption: 'Original caption', name: 'original.png', previewWidth: 160,
  } }, paragraph('after', 'Retained tail')])
  const path = join(root, 'Notes/writing.rove.json'), settings = join(profile, 'settings.json'), originalBytes = JSON.stringify(original)
  await writeFile(path, originalBytes); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Document editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'private' ? comments().locator('[data-suggestion-editor]') : shell().locator('[data-document-editor]').first()
  const showComments = async () => { if (!await comments().isVisible()) await shell().getByRole('button', { name: t('Document comments'), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, t('Text editor'))
    if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(1100, 900) })
    first = false
  }
  const read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const snapshot = async (): Promise<DocumentBlock[]> => scope === 'primary' ? (await read()).blocks : page.evaluate(id => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('rove.documents.pending.v2.')) {
      const value = JSON.parse(localStorage.getItem(key)!) as DocumentRecovery
      const draft = Object.values(value.commentDrafts ?? {}).find(draft => draft.documentId === id && draft.slot === 0)
      if (draft?.blockSuggestion) return draft.blockSuggestion.blocks
    }
    return []
  }, original.id)
  const pixels = async (image: Locator, color: number[]) => {
    await expect(image).toHaveJSProperty('naturalWidth', 160)
    await expect.poll(() => image.evaluate(node => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
      const context = canvas.getContext('2d')!; context.drawImage(node as HTMLImageElement, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data]
    })).toEqual([...color, 255])
  }
  const openDetails = async (original = false) => {
    await owner().locator('[data-id="image"] img').click()
    await page.getByRole('button', { name: t(original ? 'View original image' : 'Image details'), exact: true }).click()
    return page.getByRole('dialog', { name: t(original ? 'Original image' : 'Image details'), exact: true })
  }
  const choose = async (dialog: Locator) => {
    await dialog.locator('input[type=file]').setInputFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: newBytes })
    await pixels(dialog.locator('img'), [230, 100, 30])
  }
  const dialogStyles = (dialog: Locator) => dialog.evaluate(root => {
    const controls = { dialog: root, heading: root.querySelector('header strong')!, close: root.querySelector('header button')!,
      description: root.querySelector('input:not([type=file])')!, caption: root.querySelector('textarea')!, summary: root.querySelector('summary')!, apply: root.querySelector('button[type=submit]')! }
    return Object.fromEntries(Object.entries(controls).map(([name, node]) => {
      const style = getComputedStyle(node)
      return [name, { font: style.font, color: style.color, background: style.backgroundColor, border: style.border, borderRadius: style.borderRadius, padding: style.padding, lineHeight: style.lineHeight }]
    }))
  })
  try {
    await launch()
    if (scope === 'private') {
      await shell().locator('[data-document-editor] [data-id="image"] img').hover()
      await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
      await page.getByRole('menuitem', { name: t('Suggest block changes'), exact: true }).click()
    }
    await pixels(owner().locator('[data-id="image"] img'), [20, 180, 100])
    const baseline = await snapshot(); expect(baseline.length).toBeGreaterThan(0)
    let dialog = await openDetails(true)
    await pixels(dialog.locator('img'), [20, 180, 100]); await expect(dialog).toContainText('160 × 80')
    await dialog.getByRole('button', { name: t('Close image panel'), exact: true }).click()
    dialog = await openDetails()
    await dialog.locator('input[type=file]').setInputFiles(oversized)
    await expect(dialog.getByRole('alert')).toHaveText(t('Choose an attachment up to 256 MiB.'))
    await pixels(dialog.locator('img'), [20, 180, 100]); expect(await snapshot()).toEqual(baseline)
    await expect(dialog.getByRole('button', { name: t('Keep current image'), exact: true })).toHaveCount(0)
    await choose(dialog); await expect(dialog.getByRole('alert')).toHaveCount(0)
    expect(await readFile(join(root, newPath)).catch(() => null)).toBeNull(); expect(await snapshot()).toEqual(baseline)
    const darkStyles = await dialogStyles(dialog)
    await page.screenshot({ path: join(evidence, '01-local-candidate.png') })
    await dialog.getByRole('button', { name: t('Keep current image'), exact: true }).click()
    await pixels(dialog.locator('img'), [20, 180, 100]); await expect(dialog.getByLabel(t('Display name'), { exact: true })).toHaveValue('original.png')
    await choose(dialog); await dialog.press('Escape'); await expect(dialog).toHaveCount(0)
    expect(await readFile(join(root, newPath)).catch(() => null)).toBeNull(); expect(await snapshot()).toEqual(baseline)
    dialog = await openDetails(); await choose(dialog)
    await dialog.getByLabel(t('Alternative text'), { exact: true }).fill('Replacement description')
    await dialog.getByRole('textbox', { name: t('Image caption'), exact: true }).fill('Replacement caption')
    await dialog.getByLabel(t('Display name'), { exact: true }).fill('Review image')
    await dialog.getByLabel(t('Image width'), { exact: true }).fill('240')
    await dialog.getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(dialog).toHaveCount(0)
    await expect.poll(async () => (await snapshot()).find(block => block.id === 'image')?.props?.alt).toBe('Replacement description')
    const saved = await snapshot(), image = saved.find(block => block.id === 'image')!
    expect(image.props).toMatchObject({ alt: 'Replacement description', caption: 'Replacement caption', name: 'Review image', previewWidth: 240,
      url: 'rove-asset:' + encodeURIComponent(newPath) + '#image%2Fpng' })
    expect(await readFile(join(root, newPath))).toEqual(newBytes); expect(await readFile(join(root, oldPath))).toEqual(oldBytes)
    await pixels(owner().locator('[data-id="image"] img'), [230, 100, 30])
    if (scope === 'private') expect(await readFile(path, 'utf8')).toBe(originalBytes)
    await owner().locator('.bn-editor').press('Control+z'); await expect.poll(snapshot).toEqual(baseline)
    await pixels(owner().locator('[data-id="image"] img'), [20, 180, 100])
    await owner().locator('.bn-editor').press('Control+Shift+z'); await expect.poll(snapshot).toEqual(saved)
    await page.screenshot({ path: join(evidence, '02-applied-image.png') })
    await app!.close(); app = undefined; await launch(); if (scope === 'private') await showComments()
    await expect.poll(snapshot).toEqual(saved); await pixels(owner().locator('[data-id="image"] img'), [230, 100, 30])
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    dialog = await openDetails()
    await expect(dialog.getByLabel(t('Alternative text'), { exact: true })).toHaveValue('Replacement description')
    await dialog.locator('input[type=file]').setInputFiles(oversized)
    await expect(dialog.getByRole('alert')).toHaveText(t('Choose an attachment up to 256 MiB.'))
    await pixels(dialog.locator('img'), [230, 100, 30]); expect(await snapshot()).toEqual(saved)
    await expect(dialog.getByRole('button', { name: t('Apply image details'), exact: true })).toBeInViewport()
    await expect(dialog.getByRole('button', { name: t('Close image panel'), exact: true })).toBeInViewport()
    await writeFile(join(evidence, 'dialog-styles.json'), JSON.stringify({ dark: darkStyles, light: await dialogStyles(dialog) }, null, 2))
    await page.screenshot({ path: join(evidence, '03-narrow-chinese-details.png') })
    await dialog.getByRole('button', { name: t('Close image panel'), exact: true }).click()
    if (scope === 'private') {
      expect(await readFile(path, 'utf8')).toBe(originalBytes)
      await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click()
      await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
      await expect.poll(async () => (await read()).blocks.find(block => block.id === 'image')?.props).toEqual(image.props)
    }
    const final = await read()
    expect(final.blocks.filter(block => block.id !== 'image')).toEqual(original.blocks.filter(block => block.id !== 'image'))
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'saved-document.json'), await readFile(path))
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, oldPath, newPath, before: baseline, after: saved, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify(errors))
  }
})
