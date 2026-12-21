import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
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
for (const scope of ['primary', 'private'] as const) test(`${scope} Markdown image replacement retains local files, details, original history and private recovery`, async () => {
  test.setTimeout(210000)
  const root = await mkdtemp(join(tmpdir(), 'rove-image-replacement-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, evidence, join(root, 'media')]) await mkdir(path, { recursive: true })
  const bytes = clipboardPng(); await writeFile(join(root, 'media/picture.png'), bytes)
  const body = '## Local media\n\n![First|160x80][shared]\n\n![Peer][shared]\n\n> - ![[media/picture.png|120]]\n\n| Image | Neighbor |\n| --- | --- |\n| ![Cell](media/picture.png) | **Keep** |\n\n[shared]: media/picture.png "Shared caption"\n'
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
    await page.evaluate(() => {
      const original = Worker.prototype.postMessage, requests: string[] = []; Reflect.set(window, 'imageReplacementUploads', requests)
      Worker.prototype.postMessage = function(message: unknown, ...rest: unknown[]) {
        const request = message as { url?: string }
        if (request?.url && new URL(request.url).pathname === '/api/session/uploadFileBinary') requests.push(new URL(request.url).searchParams.get('name') ?? '')
        Reflect.apply(original, this, [message, ...rest])
      }
    })
  }
  const details = async (index: number) => {
    const image = images().nth(index); await image.scrollIntoViewIfNeeded(); await image.hover(); await image.getByRole('button', { name: t('Image details'), exact: true }).click()
    await expect(form()).toBeVisible()
  }
  const apply = async () => { await form().getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(form()).toHaveCount(0) }
  const replacementBytes = clipboardPng([30, 90, 220]), replacementName = '新图 one.png'
  const digest = createHash('sha256').update(replacementBytes).digest('hex'), assetPath = 'Notes/assets/' + digest + '/' + replacementName
  const blocker = join(root, 'Notes/assets', digest)
  const receipts = () => page.evaluate(scope => {
    for (const key of Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.'))) {
      const value = JSON.parse(localStorage.getItem(key)!)
      for (const buffer of [value, ...value.others ?? []]) if (buffer.path === 'writing.md')
        return (scope === 'private' ? buffer.commentDrafts?.['0']?.attachments : buffer.attachments) ?? []
    }
    return []
  }, scope) as Promise<{ id: string; ref?: { attachmentId: string }; error?: string; image?: unknown }[]>
  const imports = () => scope === 'primary' ? shell().getByRole('complementary', { name: t('Attachment imports'), exact: true }) : owner().getByLabel(t('Attachment imports'), { exact: true })
  const openImports = async () => {
    if (scope === 'primary' && !await imports().isVisible()) {
      await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Attachment imports'), exact: true }).click()
    }
  }
  const closeImports = async () => { if (scope === 'primary' && await imports().isVisible()) await imports().getByRole('button', { name: t('Close editor panel'), exact: true }).click() }
  const pick = async (invalid = false) => {
    const chooser = page.waitForEvent('filechooser'); await form().getByRole('button', { name: t('Replace image'), exact: true }).click()
    await (await chooser).setFiles([{ name: invalid ? 'text.txt' : replacementName, mimeType: invalid ? 'text/plain' : 'image/png', buffer: invalid ? Buffer.from('Not an image') : replacementBytes }])
  }
  const pixels = async (blue: boolean) => {
    const preview = form().locator('img')
    await expect.poll(() => preview.evaluate(node => {
      const image = node as HTMLImageElement
      if (!image.complete || !image.naturalWidth) return []
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
      const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data]
    })).toEqual(blue ? [30, 90, 220, 255] : [20, 180, 100, 255])
  }
  const crash = async (name = 'interrupted-instance') => {
    const instance = app!, child = instance.process(), pid = child.pid!, owned = new Set([pid])
    const table = (await promisify(execFile)('ps', ['-eo', 'pid=,ppid='])).stdout.trim().split('\n').map(line => line.trim().split(/\s+/).map(Number))
    for (let size = -1; size !== owned.size;) { size = owned.size; for (const [id, parent] of table) if (owned.has(parent!)) owned.add(id!) }
    const closed = instance.waitForEvent('close'); child.kill('SIGKILL')
    for (const id of owned) if (id !== pid) { try { process.kill(id, 'SIGKILL') } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error } }
    await closed; app = undefined
    await writeFile(join(evidence, name + '.json'), JSON.stringify({ pid, owned: [...owned], signal: child.signalCode }, null, 2)); expect(child.signalCode).toBe('SIGKILL')
  }
  const uploads = () => page.evaluate(() => Reflect.get(window, 'imageReplacementUploads') as string[])
  try {
    await launch()
    if (scope === 'private') {
      const primary = shell().locator('.cm-content').first(); await primary.press('Control+Home'); await primary.press('Control+f')
      const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
      await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
      await mode('source'); await text().fill(body); await mode('live')
    }
    await text().press('Control+Home'); await expect(images()).toHaveCount(4)
    const baseline = await snapshot()
    await details(0); await pick(true); await expect(form().getByRole('alert')).toHaveText(t('Choose an image file.'))
    await pick(); await pixels(true)
    await expect(form().getByRole('textbox', { name: t('Alternative text'), exact: true })).toHaveValue('First')
    await expect(form().getByRole('spinbutton', { name: t('Image width'), exact: true })).toHaveValue('160')
    expect(await snapshot()).toBe(baseline); expect(await uploads()).toEqual([])
    await form().getByRole('button', { name: t('Keep current image'), exact: true }).click(); await pixels(false)
    await pick(); await pixels(true); await form().getByRole('button', { name: t('Cancel'), exact: true }).click()
    expect(await snapshot()).toBe(baseline); expect(await uploads()).toEqual([])
    await details(0); await pick(); await pixels(true)
    await form().getByRole('textbox', { name: t('Image caption'), exact: true }).fill('Replacement caption')
    await mkdir(join(root, 'Notes/assets'), { recursive: true }); await writeFile(blocker, 'An intentional fixture obstruction.')
    await apply(); await expect.poll(async () => !!(await receipts())[0]?.error).toBe(true)
    expect(await snapshot()).toBe(baseline); expect(await readFile(join(root, 'media/picture.png'))).toEqual(bytes)
    const failed = await receipts(); expect(failed[0]!.image).toBeTruthy(); expect(failed[0]!.ref!.attachmentId).toBe('sha256:' + digest)
    expect(await uploads()).toEqual([replacementName]); phases.push({ stage: 'failed', source: baseline, receipts: failed })
    await openImports(); await expect(imports().getByRole('button', { name: t('Cancel import'), exact: true })).toBeVisible()
    await crash(); await launch()
    if (scope === 'private' && !await comments().isVisible()) { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Document comments'), exact: true }).click() }
    await expect.poll(async () => !!(await receipts())[0]?.error).toBe(true); expect(await snapshot()).toBe(baseline)
    await openImports(); await rm(blocker)
    await imports().getByRole('button', { name: t(scope === 'primary' ? 'Retry attachment import' : 'Retry'), exact: true }).click()
    await expect.poll(async () => (await receipts()).length).toBe(0)
    await expect.poll(async () => (await resources())[0]?.path).toBe(assetPath)
    const replaced = await snapshot(), firstImage = (await resources())[0]!
    expect(firstImage.alt).toBe('First'); expect(firstImage.width).toBe(160); expect(firstImage.height).toBe(80); expect(firstImage.title).toBe('Replacement caption')
    expect((await resources())[1]!.path).toBe('media/picture.png'); expect(replaced).toContain('[shared]: media/picture.png "Shared caption"')
    expect(await uploads()).toEqual([]); expect(await readFile(join(root, assetPath))).toEqual(replacementBytes)
    await closeImports(); await text().focus(); await text().press('Control+z'); await expect.poll(snapshot).toBe(baseline)
    await text().press('Control+Shift+z'); await expect.poll(snapshot).toBe(replaced); await text().press('Control+Home')
    phases.push({ stage: 'recovered-and-undone', source: replaced, uploadsAfterRestart: await uploads() })
    await details(2); await pick(); await apply(); await expect.poll(async () => (await resources())[2]?.path).toBe(assetPath)
    expect((await resources())[2]!.width).toBe(120); expect((await resources())[2]!.alt).toBe('picture.png')
    await details(3); await pick(); await pixels(true)
    const configured = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...configured, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    await expect(form().getByRole('button', { name: t('Replace image'), exact: true })).toBeInViewport()
    await expect(form().getByRole('button', { name: t('Apply image details'), exact: true })).toBeInViewport()
    await expect(form().getByRole('button', { name: t('Close image panel'), exact: true })).toBeInViewport()
    await form().getByRole('textbox', { name: t('Alternative text'), exact: true }).fill('Cell | description')
    await form().getByRole('textbox', { name: t('Image caption'), exact: true }).fill('替换后的表格图片')
    await form().getByRole('spinbutton', { name: t('Image width'), exact: true }).fill('96')
    await form().getByRole('spinbutton', { name: t('Image height'), exact: true }).fill('48')
    await page.screenshot({ path: join(evidence, '01-replacement-form-chinese.png') }); await apply()
    await expect.poll(async () => (await resources())[3]?.path).toBe(assetPath)
    const final = await snapshot(), cell = (await resources())[3]!
    expect(cell.alt).toBe('Cell | description'); expect(cell.title).toBe('替换后的表格图片'); expect(cell.width).toBe(96); expect(cell.height).toBe(48)
    expect(final).toContain('| **Keep** |'); expect(final.split('\n').length).toBe(baseline.split('\n').length)
    await images().nth(3).scrollIntoViewIfNeeded(); await expect(images().nth(3).locator('img')).toBeInViewport()
    await page.screenshot({ path: join(evidence, '02-replaced-table-image.png') })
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
    expect(await readFile(join(root, 'media/picture.png'))).toEqual(bytes); expect(await readFile(join(root, assetPath))).toEqual(replacementBytes); expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, original, baseline, final, assetPath, phases, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.mouse.up().catch(() => {}); await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}) }
    if (app && (await receipts().catch(() => [])).length) await crash('failed-run-cleanup')
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, phases }, null, 2))
  }
})
