import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('mixed Markdown and block panes retain actual files, independent undo, drafts, reading and stable layout through restart', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-mixed-editor-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, join(root, 'Notes'), evidence]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), id = crypto.randomUUID()
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff# Working note\r\n\r\nA local Markdown document beside the reference.\r\n\r\n![Local image](picture.svg)\r\n\r\n[Back to reference](' + documentLink({ documentId: id, blockId: 'body' }) + ')\r\n\r\n'
    + Array.from({ length: 40 }, (_, index) => 'Retained Markdown paragraph ' + index + '.\r\n\r\n').join('')
  await writeFile(join(root, 'working.md'), original)
  await writeFile(join(root, 'picture.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="64"><rect width="120" height="64" fill="#6e9375"/></svg>')
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'Reference note', createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: [], properties: {}, blocks: [
    { id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Reference prose.', styles: {} }] },
    { id: 'link', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId('working.md') }), content: [{ type: 'text', text: 'Open working note', styles: {} }] }] },
    ...Array.from({ length: 25 }, (_, index) => ({ id: 'paragraph-' + index, type: 'paragraph', content: [{ type: 'text', text: 'Retained reference paragraph ' + index + '.', styles: {} }] })),
  ] }
  await writeFile(join(root, 'Notes/reference.rove.json'), JSON.stringify(note))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, success = false
  const errors: string[] = [], pids: number[] = [], readingEvidence: unknown[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const workspace = () => page.locator('[data-editor-toolbar]').locator('..')
  const native = () => workspace().locator('[data-document-pane]:not([data-source-pane])')
  const source = () => workspace().locator('[data-source-pane]')
  const content = () => source().locator('.cm-content')
  const block = () => native().locator('[data-id=body] .bn-inline-content').first()
  const disk = () => readFile(join(root, 'working.md'), 'utf8')
  const nativeText = async () => ((JSON.parse(await readFile(join(root, 'Notes/reference.rove.json'), 'utf8')) as NoteDocument).blocks[0]!.content as { text: string }[]).map(value => value.text).join('')
  const draft = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.')).map(key => JSON.parse(localStorage.getItem(key)!)).find(value => value.path === 'working.md'))
  const recordReading = async (stage: string) => readingEvidence.push(await page.evaluate(stage => {
    const draft = Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.')).map(key => JSON.parse(localStorage.getItem(key)!)).find(value => value.path === 'working.md')
    const scroller = document.querySelector('[data-source-pane] .cm-scroller')
    return { stage, draft: draft && { anchor: draft.anchor, head: draft.head, readingPosition: draft.readingPosition, reading: draft.reading }, scroll: scroller && { top: scroller.scrollTop, height: scroller.clientHeight } }
  }, stage))
  const runningApp = (): ElectronApplication => { if (!app) throw new Error('The test application is not running.'); return app }
  const action = async (name: keyof typeof en) => {
    const direct = workspace().getByRole('button', { name: t(name), exact: true })
    if (await direct.isVisible()) { await direct.click(); return }
    const sourceMenu = workspace().getByLabel(t('Editor actions'), { exact: true })
    const menu = await sourceMenu.isVisible() ? sourceMenu : workspace().getByLabel(t('Document actions'), { exact: true })
    await menu.click(); await menu.locator('..').getByRole('button', { name: t(name), exact: true }).click()
  }
  const maximize = async () => {
    const tabset = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) })
    const button = tabset.getByRole('button', { name: 'Maximize pane', exact: true })
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!)
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await maximize(); first = false
  }
  const checkMixed = async (media = false) => {
    await expect(native()).toHaveCount(1); await expect(source()).toHaveCount(1)
    await expect(native().getByLabel(t('Document title'), { exact: true })).toHaveValue('Reference note')
    if (media) {
      await expect(source().getByRole('img', { name: 'Local image', exact: true })).toBeVisible()
      await expect.poll(() => source().getByRole('img', { name: 'Local image', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    }
  }
  const sourceScroller = () => source().locator('.cm-scroller')
  const nativeScroller = () => native().locator('[role=tabpanel]')
  const sourceReadingLine = () => sourceScroller().evaluate(node => {
    const top = node.getBoundingClientRect().top
    return [...node.querySelectorAll('.cm-line')].find(line => line.textContent?.trim() && line.getBoundingClientRect().bottom > top + 2)?.textContent ?? ''
  })
  let retainedSourceLine = '', retainedNativeBlock = ''
  const checkReading = async () => {
    await expect(content().locator('.cm-line').filter({ hasText: retainedSourceLine })).toBeInViewport()
    await expect(native().locator(`[data-id="${retainedNativeBlock}"] .bn-inline-content`).first()).toBeInViewport()
  }
  try {
    await launch(); await expect(block()).toHaveText('Reference prose.')
    await native().getByRole('link', { name: 'Open working note', exact: true }).click({ modifiers: ['Control'] })
    await checkMixed(true); await expect(source()).toHaveAttribute('data-document-pane', '1')
    await block().click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Native addition.')
    await expect.poll(nativeText).toBe('Reference prose. Native addition.')
    await content().press('Control+End'); await page.keyboard.insertText('Source addition.')
    await expect.poll(disk).toBe(original + 'Source addition.')
    await block().click(); await page.keyboard.press('Control+z')
    await expect.poll(nativeText).toBe('Reference prose.'); expect(await disk()).toBe(original + 'Source addition.')
    await page.keyboard.press('Control+Shift+z')
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(original + 'Source addition.')
    await expect.poll(nativeText).toBe('Reference prose. Native addition.')
    await content().press('Control+Home')
    await page.screenshot({ path: join(evidence, '01-mixed-dark.png') })
    await content().focus(); await action('Editor settings')
    const preferences = workspace().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await preferences.getByLabel(t('Automatically save workspace files'), { exact: true }).uncheck()
    await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(preferences).toContainText(t('Editor preferences applied.'))
    await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
    await content().press('Control+End'); await page.keyboard.insertText(' Manual draft.')
    await source().getByLabel(t('Markdown view'), { exact: true }).selectOption('reading')
    expect(await disk()).toBe(original + 'Source addition.')
    await block().click(); await expect(content()).toHaveAttribute('contenteditable', 'false')
    await content().focus(); await expect(source()).toHaveAttribute('data-active', 'true')
    await expect(native().locator('footer')).toContainText(t('Saved locally'))
    await expect(native().locator('.bn-editor')).toHaveAttribute('contenteditable', 'true')
    await content().press('Control+Home'); await sourceScroller().hover(); await page.mouse.wheel(0, 700)
    await expect.poll(() => sourceScroller().evaluate(node => node.scrollTop)).toBeGreaterThan(600)
    retainedSourceLine = await sourceReadingLine()
    expect(retainedSourceLine).toContain('Retained Markdown paragraph')
    await nativeScroller().hover(); await page.mouse.wheel(0, 320)
    await expect.poll(() => nativeScroller().evaluate(node => node.scrollTop)).toBeGreaterThan(250)
    retainedNativeBlock = await nativeScroller().evaluate(node => {
      const top = node.getBoundingClientRect().top
      return [...node.querySelectorAll('[data-id]')].find(block => block.getBoundingClientRect().top >= top + 2)?.getAttribute('data-id') ?? ''
    })
    expect(retainedNativeBlock).toMatch(/^paragraph-/); await checkReading()
    await recordReading('before-module-navigation')
    await selectModule(page, 'Text editor'); await recordReading('module-navigation')
    await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable'); await recordReading('disabled')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await maximize()
    await recordReading('reopened')
    await checkMixed(); await checkReading(); await expect(content()).toHaveAttribute('contenteditable', 'false')
    expect((await draft()).text).toBe(original + 'Source addition. Manual draft.')
    await runningApp().close(); app = undefined; await launch(); await checkMixed(); await checkReading()
    await expect(content()).toHaveAttribute('contenteditable', 'false')
    expect((await draft()).text).toBe(original + 'Source addition. Manual draft.'); expect(await disk()).toBe(original + 'Source addition.')
    await content().focus(); await action('Edit document'); await content().press('Control+s')
    await expect.poll(disk).toBe(original + 'Source addition. Manual draft.')
    await content().press('Control+Home')
    await source().locator('[data-markdown-link]').filter({ hasText: 'Back to reference' }).click({ modifiers: ['Control'] })
    await expect(native()).toHaveAttribute('data-active', 'true'); await checkMixed()
    await block().click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Keep this undo.')
    await expect.poll(nativeText).toContain('Keep this undo.')
    await content().focus(); await native().getByRole('button', { name: t('Close editor pane'), exact: true }).click()
    await expect(workspace().locator('[data-document-pane]')).toHaveCount(1)
    await expect(source()).toHaveAttribute('data-document-pane', '1')
    await action('Split editor')
    await expect(source()).toHaveAttribute('data-document-pane', '1')
    await workspace().getByRole('tab', { name: 'Reference note', exact: true }).click(); await checkMixed()
    await expect(native()).toHaveAttribute('data-document-pane', '0')
    await block().click(); await page.keyboard.press('Control+z')
    await expect.poll(nativeText).toBe('Reference prose. Native addition.')
    await page.keyboard.press('Control+Shift+z'); await expect.poll(nativeText).toContain('Keep this undo.')
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    const window = await runningApp().browserWindow(page)
    await window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) })
    await checkMixed()
    const sourceBox = await source().boundingBox(), nativeBox = await native().boundingBox()
    expect(sourceBox!.y + sourceBox!.height).toBeLessThanOrEqual(nativeBox!.y + 2)
    await page.screenshot({ path: join(evidence, '02-mixed-chinese-stacked.png') })
    await native().getByLabel(t('Document title'), { exact: true }).click()
    await source().getByRole('button', { name: t('Close editor pane'), exact: true }).click()
    await expect(source()).toHaveCount(0); await expect(native()).toHaveAttribute('data-document-pane', '0')
    await block().click(); await page.keyboard.press('Control+z')
    await expect.poll(nativeText).toBe('Reference prose. Native addition.')
    await page.screenshot({ path: join(evidence, '03-surviving-native.png') })
    await action('New document')
    const hiddenTitle = await native().getByLabel(t('Document title'), { exact: true }).inputValue()
    await workspace().getByRole('tab', { name: 'working.md', exact: true }).click()
    await expect(native()).toHaveCount(0); await expect(source()).toHaveCount(1)
    await workspace().getByRole('button', { name: t('Close document {name}').replace('{name}', hiddenTitle), exact: true }).click()
    await expect(native()).toHaveCount(0); await expect(source()).toHaveCount(1)
    await workspace().getByRole('tab', { name: 'Reference note', exact: true }).click()
    await expect(block()).toHaveText('Reference prose. Native addition.')
    expect(await disk()).toBe(original + 'Source addition. Manual draft.'); expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ pids, errors, actualFiles: true, independentUndo: true, manualDraft: true, reading: true, retainedSourceLine, retainedNativeBlock, readingEvidence, moduleRestart: true, appRestart: true, reversedSlots: true, chineseNarrow: true }, null, 2)); success = true
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await recordReading('failure').catch(() => {})
    await writeFile(join(evidence, 'failure.json'), JSON.stringify({ root, pids, errors, readingEvidence }, null, 2)); throw error
  } finally { await app?.close(); if (success) await rm(root, { recursive: true, force: true }) }
})
