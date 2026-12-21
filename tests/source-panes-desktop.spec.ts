import { observeSourceViewports, sourceViewportObservations } from './source-viewport-observer.js'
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
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('source panes retain shared bytes, independent histories, distinct drafts and reading across native navigation and restart', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-source-panes-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, join(root, 'Notes'), evidence]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), id = crypto.randomUUID()
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff# First note\r\n\r\nOriginal prose.\n\n![Local image](picture.svg)\r\n\r\n'
    + Array.from({ length: 45 }, (_, index) => 'First retained paragraph ' + index + '.\r\n\r\n').join('')
  const second = '# Second note\n\nIndependent prose.\n\n' + Array.from({ length: 45 }, (_, index) => 'Second retained paragraph ' + index + '.\n\n').join('')
  await writeFile(join(root, 'a.md'), original); await writeFile(join(root, 'b.md'), second)
  const script = 'export const answer = 42;\r\n'
  await writeFile(join(root, 'snippet.ts'), script)
  await writeFile(join(root, 'picture.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="64"><rect width="120" height="64" fill="#6e9375"/></svg>')
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'Reference note', createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: [], properties: {}, blocks: [
    { id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Native reference.', styles: {} }] },
    { id: 'link', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId('a.md') }), content: [{ type: 'text', text: 'Open first note', styles: {} }] }] },
  ] }
  await writeFile(join(root, 'Notes/reference.rove.json'), JSON.stringify(native))
  const media = '# Connected content\n\n![Native reference](' + documentLink({ documentId: id, blockId: 'body' }) + ')\n\n![Local report](report.pdf)\n'
  await writeFile(join(root, 'media.md'), media); await writeFile(join(root, 'report.pdf'), Buffer.from(pdfFixture()))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, success = false
  const errors: string[] = [], pids: number[] = [], homeEvidence: unknown[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const workspace = () => page.locator('[data-editor-toolbar]').locator('..')
  const pane = (slot: number) => workspace().locator(`[data-source-pane][data-document-pane="${slot}"]`)
  const content = (slot: number) => pane(slot).locator('.cm-content')
  const disk = (path: string) => readFile(join(root, path), 'utf8')
  const pdfWorkers = () => page.evaluate(() => (window as unknown as { __roveSourcePdfWorkers: number }).__roveSourcePdfWorkers)
  const drafts = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.')).map(key => JSON.parse(localStorage.getItem(key)!))[0])
  const action = async (name: keyof typeof en) => {
    const direct = workspace().getByRole('button', { name: t(name), exact: true })
    if (await direct.count() === 1 && await direct.isVisible()) { await direct.click(); return }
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
    page = await app.firstWindow(); await observeSourceViewports(page); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    await page.evaluate(() => {
      const OriginalWorker = window.Worker, active = new Set<Worker>()
      window.Worker = class extends OriginalWorker {
        constructor(url: string | URL, options?: WorkerOptions) { super(url, options); if (options?.name === 'dsh-pdf') active.add(this) }
        terminate() { active.delete(this); super.terminate() }
      }
      Object.defineProperty(window, '__roveSourcePdfWorkers', { get: () => active.size })
    })
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await maximize(); first = false
  }
  const openFile = async (slot: number, path: string) => {
    await content(slot).focus(); await action('Browse files')
    const browser = pane(slot).getByRole('complementary', { name: t('Browse files'), exact: true })
    await browser.getByLabel(t('File path'), { exact: true }).fill(path)
    await browser.getByRole('button', { name: t('Open'), exact: true }).click()
    await expect(browser).toHaveCount(0)
    await expect(pane(slot).locator('header').first()).toContainText(path)
  }
  const view = (slot: number, mode: string) => pane(slot).getByLabel(t('Markdown view'), { exact: true }).selectOption(mode)
  const append = async (slot: number, value: string) => { await content(slot).press('Control+End'); await page.keyboard.insertText(value) }
  const readingLine = (slot: number) => pane(slot).locator('.cm-scroller').evaluate(node => {
    const top = node.getBoundingClientRect().top
    return [...node.querySelectorAll('.cm-line')].find(line => line.textContent?.trim() && line.getBoundingClientRect().bottom > top + 2)?.textContent ?? ''
  })
  const retained = new Map<number, string>()
  const recordHome = async (stage: string) => homeEvidence.push(await pane(1).locator('.cm-scroller').evaluate((node, stage) => {
    const line = node.querySelector('.cm-line')!, bounds = node.getBoundingClientRect(), rect = line.getBoundingClientRect()
    return { stage, top: node.scrollTop, offset: rect.top - bounds.top, text: line.textContent }
  }, stage))
  const checkRetained = async (stage: string) => {
    const panes = await workspace().locator('[data-source-pane]').evaluateAll(nodes => nodes.map(node => {
      const scroll = node.querySelector('.cm-scroller')!, bounds = scroll.getBoundingClientRect()
      return { slot: node.getAttribute('data-document-pane'), top: scroll.scrollTop, height: scroll.clientHeight,
        lines: [...scroll.querySelectorAll('.cm-line')].flatMap(line => { const rect = line.getBoundingClientRect(); return rect.bottom > bounds.top - 70 && rect.top < bounds.top + 180 ? [{ text: line.textContent, offset: rect.top - bounds.top, height: rect.height }] : [] }) }
    }))
    await writeFile(join(evidence, stage + '-timeline.json'), JSON.stringify(await sourceViewportObservations(page, stage), null, 2))
    await writeFile(join(evidence, stage + '-positions.json'), JSON.stringify({ panes, retained: [...retained], draft: await drafts() }, null, 2))
    for (const [slot, line] of retained) await expect(content(slot).locator('.cm-line').filter({ hasText: line })).toBeInViewport()
  }
  try {
    await launch()
    await workspace().getByRole('link', { name: 'Open first note', exact: true }).click()
    await expect(content(0)).toBeVisible(); await action('Open in other pane')
    await expect(workspace().locator('[data-source-pane]')).toHaveCount(2)
    for (const slot of [0, 1]) await view(slot, 'source')
    await append(0, 'Left addition.'); await expect.poll(() => disk('a.md')).toBe(original + 'Left addition.')
    await append(1, 'Right addition.'); await expect.poll(() => disk('a.md')).toBe(original + 'Left addition.Right addition.')
    await content(0).press('Control+z'); await expect.poll(() => disk('a.md')).toBe(original + 'Right addition.')
    await content(1).press('Control+z'); await expect.poll(() => disk('a.md')).toBe(original)
    await content(0).press('Control+Shift+z'); await content(1).press('Control+Shift+z')
    await expect.poll(() => disk('a.md')).toBe(original + 'Left addition.Right addition.')
    await view(0, 'reading'); await view(1, 'live')
    await expect(content(0)).toHaveAttribute('contenteditable', 'false'); await expect(content(1)).toHaveAttribute('contenteditable', 'true')
    await content(1).press('Control+Home')
    await expect.poll(() => pane(1).getByRole('img', { name: 'Local image', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await recordHome('before-peer-focus')
    await content(0).press('Control+Home')
    await recordHome('after-peer-focus')
    await expect.poll(() => pane(1).locator('.cm-scroller').evaluate(node => node.querySelector('.cm-line')!.getBoundingClientRect().top - node.getBoundingClientRect().top)).toBeGreaterThanOrEqual(-1)
    await page.screenshot({ path: join(evidence, '01-shared-reading-and-writing.png') })
    await openFile(1, 'b.md'); await view(1, 'source')
    await expect(content(0)).toHaveAttribute('contenteditable', 'false')
    await content(1).focus(); await action('Editor settings')
    const preferences = workspace().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await preferences.getByLabel(t('Automatically save workspace files'), { exact: true }).uncheck()
    await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(preferences).toContainText(t('Editor preferences applied.'))
    await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
    await append(1, 'Manual second draft.')
    expect(await disk('b.md')).toBe(second)
    const outside = (original + 'Left addition.Right addition.').replace('Original prose.', 'Outside first change.')
    await writeFile(join(root, 'a.md'), outside)
    await expect(content(0)).toContainText('Outside first change.')
    expect(await disk('b.md')).toBe(second)
    for (const slot of [0, 1]) {
      await content(slot).press('Control+Home')
      await pane(slot).locator('.cm-scroller').hover(); await page.mouse.wheel(0, slot === 0 ? 680 : 450)
      await expect.poll(() => pane(slot).locator('.cm-scroller').evaluate(node => node.scrollTop)).toBeGreaterThan(slot === 0 ? 550 : 350)
      // Native wheel input can still animate after crossing the threshold.
      // Capture the final visible passage, not a frame partway through scrolling.
      await pane(slot).locator('.cm-scroller').evaluate(node => new Promise<void>(resolve => {
        let previous = node.scrollTop, stable = 0
        const frame = () => {
          stable = node.scrollTop === previous ? stable + 1 : 0; previous = node.scrollTop
          if (stable >= 6) resolve(); else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }))
      retained.set(slot, await readingLine(slot))
    }
    await checkRetained('before-disable')
    const before = await drafts(), identities = before.sourcePanes.map((pane: { slot: number; documentId: string }) => [pane.slot, pane.documentId])
    await selectModule(page, 'Text editor')
    await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await maximize()
    await expect(workspace().locator('[data-source-pane]')).toHaveCount(2); await checkRetained('after-enable')
    await expect(content(0)).toHaveAttribute('contenteditable', 'false'); await expect(content(1)).toHaveAttribute('contenteditable', 'true')
    await app!.close(); app = undefined; await launch()
    await expect(workspace().locator('[data-source-pane]')).toHaveCount(2); await checkRetained('after-restart')
    expect((await drafts()).sourcePanes.map((pane: { slot: number; documentId: string }) => [pane.slot, pane.documentId])).toEqual(identities)
    expect(await disk('b.md')).toBe(second)
    await content(1).press('Control+s'); await expect.poll(() => disk('b.md')).toBe(second + 'Manual second draft.')
    await content(1).focus(); await workspace().getByRole('tab', { name: 'Reference note', exact: true }).click()
    await expect(workspace().locator('[data-source-pane]')).toHaveCount(1)
    await expect(workspace().locator('[data-document-pane="1"] .bn-editor')).toBeVisible()
    await workspace().getByRole('tab', { name: 'b.md', exact: true }).click()
    await expect(workspace().locator('[data-source-pane]')).toHaveCount(2)
    await expect(content(0)).toHaveAttribute('contenteditable', 'false')
    await expect(pane(1).locator('header').first()).toContainText('b.md')
    await content(1).press('Control+Home')
    await page.screenshot({ path: join(evidence, '02-independent-source-files.png') })
    await openFile(1, 'media.md'); await view(1, 'live')
    await expect(pane(1).locator('[data-markdown-reference]')).toContainText('Native reference.')
    const pdf = (slot: number) => pane(slot).locator('[data-inline-pdf]')
    const pixels = async (slot: number, channel: number) => {
      await pdf(slot).scrollIntoViewIfNeeded()
      const canvas = pdf(slot).locator('[data-ready=true] canvas')
      await expect(canvas).toBeVisible()
      await expect.poll(() => canvas.evaluate((node, channel) => {
        const canvas = node as HTMLCanvasElement
        return canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[channel]!
      }, channel)).toBeGreaterThan(180)
    }
    await pixels(1, 0); await content(1).focus(); await action('Open in other pane')
    await pixels(0, 0)
    await pdf(1).getByRole('button', { name: t('Next PDF page'), exact: true }).click(); await pixels(1, 2)
    await expect(pdf(0).getByRole('spinbutton', { name: t('PDF page'), exact: true })).toHaveValue('1')
    await expect(pdf(1).getByRole('spinbutton', { name: t('PDF page'), exact: true })).toHaveValue('2')
    await expect.poll(pdfWorkers).toBeGreaterThan(0)
    await page.screenshot({ path: join(evidence, '04-independent-pdf-pages.png') })
    expect(await disk('media.md')).toBe(media)
    for (const slot of [0, 1]) { await content(slot).focus(); await workspace().getByRole('tab', { name: 'b.md', exact: true }).click() }
    await expect(workspace().locator('[data-inline-pdf]')).toHaveCount(0)
    await expect.poll(pdfWorkers).toBe(0)
    await openFile(0, 'snippet.ts')
    await expect(pane(0).getByLabel(t('Markdown view'), { exact: true })).toHaveCount(0)
    await append(0, 'export const label = "shared";'); await content(0).press('Control+s')
    await expect.poll(() => disk('snippet.ts')).toBe(script + 'export const label = "shared";')
    expect(await disk('b.md')).toBe(second + 'Manual second draft.')
    await workspace().getByRole('tab', { name: 'b.md', exact: true }).click()
    await pane(0).getByRole('button', { name: t('Close editor pane'), exact: true }).click()
    await expect(workspace().locator('[data-source-pane]')).toHaveCount(1)
    await expect(pane(1)).toBeVisible(); await action('Open in other pane')
    await expect(workspace().locator('[data-source-pane]')).toHaveCount(2)
    await expect(pane(0).locator('header').first()).toContainText('b.md')
    await append(0, 'Reopened peer.'); await content(1).press('Control+s')
    await expect.poll(() => disk('b.md')).toBe(second + 'Manual second draft.Reopened peer.')
    await append(0, ' Local tail.')
    const outsideSecond = (second + 'Manual second draft.Reopened peer.').replace('Independent prose.', 'Outside second change.')
    await writeFile(join(root, 'b.md'), outsideSecond)
    for (const slot of [0, 1]) await expect(pane(slot).getByRole('button', { name: t('Compare file versions'), exact: true })).toBeVisible()
    await pane(0).getByRole('button', { name: t('Compare file versions'), exact: true }).click()
    const comparison = page.getByRole('dialog', { name: t('Compare file versions'), exact: true })
    await expect(comparison.getByRole('textbox', { name: t('Your file version'), exact: true })).toContainText('Local tail.')
    await comparison.getByRole('button', { name: t('Merge file changes'), exact: true }).click()
    await expect(comparison).toHaveCount(0); await content(1).press('Control+s')
    await expect.poll(() => disk('b.md')).toBe(outsideSecond + ' Local tail.')
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    const window = await app!.browserWindow(page)
    await window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) })
    await content(1).press('Control+Home'); await content(0).press('Control+Home')
    const firstBox = await pane(1).boundingBox(), secondBox = await pane(0).boundingBox()
    expect(firstBox!.y + firstBox!.height).toBeLessThanOrEqual(secondBox!.y + 2)
    await page.screenshot({ path: join(evidence, '03-source-panes-chinese-stacked.png') })
    await pane(0).getByRole('button', { name: t('Close editor pane'), exact: true }).click()
    await expect(pane(1)).toBeVisible(); await expect(pane(0)).toHaveCount(0)
    expect(await disk('a.md')).toBe(outside)
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ pids, errors, actualFiles: true, independentUndo: true, sharedSaving: true, manualDraft: true, outsideChanges: true, conflictMerge: true, pdfPages: true, references: true, homeEvidence, retained: [...retained], identities, moduleRestart: true, appRestart: true, nativeNavigation: true, reversedSlots: true, chineseNarrow: true }, null, 2)); success = true
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(evidence, 'failure.json'), JSON.stringify({ root, pids, errors, homeEvidence, draft: page && !page.isClosed() ? await drafts().catch(() => undefined) : undefined }, null, 2)); throw error
  } finally { if (page && !page.isClosed()) await writeFile(join(evidence, 'final-timeline.json'), JSON.stringify(await sourceViewportObservations(page, 'final'), null, 2)); await app?.close(); if (success) await rm(root, { recursive: true, force: true }) }
})
