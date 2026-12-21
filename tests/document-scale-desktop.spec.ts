import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir, cpus, totalmem } from 'node:os'
import type { NoteDocument, DocumentBlock } from '../packages/editor/src/shared/document.js'
import { documentText } from '../packages/editor/src/shared/document.js'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { documentLibrary } from './editor-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
interface Measurements { phase: string; keys: { phase: string; duration: number; delay: number }[]; long: { phase: string; duration: number }[] }
declare global { interface Window { roveWritingMeasurements: Measurements } }
const percentile = (values: number[], quantile: number) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * quantile))] ?? 0

test('measure long native and Markdown writing with exact saves, undo and restart', async () => {
  test.setTimeout(300000)
  const count = Number(process.env.ROVE_WRITING_BLOCKS ?? 2000)
  if (!Number.isInteger(count) || count < 200 || count > 6000) throw new Error('ROVE_WRITING_BLOCKS must be an integer from 200 to 6000.')
  const root = await mkdtemp(join(tmpdir(), 'rove-writing-scale-')), profile = join(root, '.profile')
  const artifacts = await mkdtemp(resolve('.artifacts/writing-scale-desktop-')), settings = join(profile, 'settings.json')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const image = clipboardPng(), hash = createHash('sha256').update(image).digest('hex'), asset = 'Notes/assets/' + hash + '/image.png'
  await mkdir(join(root, asset, '..'), { recursive: true }); await writeFile(join(root, asset), image)
  const prose = 'Local documents should remain comfortable to edit, search and recover as ideas accumulate. 中文内容也需要完整保存。'
  const blocks: DocumentBlock[] = Array.from({ length: count }, (_, index) => ({ id: 'passage-' + index,
    type: index % 50 === 0 ? 'heading' : index % 10 === 0 ? 'bulletListItem' : 'paragraph',
    ...(index % 50 === 0 ? { props: { level: 2 } } : {}), content: [{ type: 'text', text: `Passage ${index}. ${prose}`, styles: {} }] }))
  for (let i = 100; i < count; i += 200) blocks.splice(i, 0, { id: 'picture-' + i, type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset), name: 'image.png', caption: 'Retained picture ' + i } })
  blocks.push({ id: 'opaque', type: 'futureWritingBlock', props: { exact: { keep: ['alpha', 7, false] } }, content: [{ type: 'text', text: 'Readable future content', styles: {} }] })
  const now = new Date().toISOString(), note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: randomUUID(), title: 'Long native note', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks }
  const nativePath = join(root, 'Notes/long.rove.json'), markdownPath = join(root, 'Notes/long.md')
  const markdown = Array.from({ length: count }, (_, i) => (i % 50 === 0 ? '## ' : '') + `Passage ${i}. ${prose}`).join('\n\n') + '\n'
  await writeFile(nativePath, JSON.stringify(note)); await writeFile(markdownPath, markdown)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = [], consoleErrors: string[] = [], pids: number[] = []
  const metrics: Record<string, unknown> = { count, nativeBytes: Buffer.byteLength(JSON.stringify(note)), markdownBytes: Buffer.byteLength(markdown), imageReferences: blocks.filter(block => block.type === 'image').length,
    hardware: { cpu: cpus()[0]?.model, cores: cpus().length, ram: totalmem() }, pids, errors, consoleErrors }
  const documentRegion = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const body = (id: string) => documentRegion().locator(`[data-id="${id}"] .bn-inline-content`).first()
  const disk = async () => JSON.parse(await readFile(nativePath, 'utf8')) as NoteDocument
  const frames = () => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const launch = async () => {
    const start = performance.now()
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await page.evaluate(() => {
      const metrics = window.roveWritingMeasurements = { phase: 'open', keys: [], long: [] } as Measurements
      document.addEventListener('keydown', event => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1 || !(event.target instanceof Element) || !event.target.closest('.bn-editor, .cm-content')) return
        const start = performance.now(), phase = metrics.phase, delay = Math.max(0, start - event.timeStamp)
        requestAnimationFrame(() => requestAnimationFrame(() => metrics.keys.push({ phase, delay, duration: performance.now() - start })))
      }, true)
      new PerformanceObserver(list => { for (const entry of list.getEntries()) metrics.long.push({ phase: metrics.phase, duration: entry.duration }) }).observe({ type: 'longtask' })
    })
    await waitForNativeStartup(page); metrics[first ? 'startupMs' : 'restartMs'] = performance.now() - start
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1440, 1000)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    const open = performance.now()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(documentRegion().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Long native note', { timeout: 60000 })
    await expect(body('passage-0')).toBeVisible({ timeout: 60000 }); await frames()
    metrics[first ? 'openMs' : 'reopenMs'] = performance.now() - open
    first = false
  }
  const input = async (phase: string, text: string) => {
    await page.evaluate(phase => { window.roveWritingMeasurements.phase = phase }, phase)
    const cdp = await app!.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.start')
    const start = performance.now(); await page.keyboard.type(text, { delay: 15 }); await frames()
    metrics[phase + 'WallMs'] = performance.now() - start
    const profile = await cdp.send('Profiler.stop'); await writeFile(join(artifacts, phase + '.cpuprofile'), JSON.stringify(profile.profile)); await cdp.detach()
  }
  try {
    await launch()
    await body('passage-0').click(); await page.keyboard.press('End'); await frames()
    await input('native', ' Natural writing stays responsive while every change is saved.')
    await expect.poll(async () => documentText((await disk()).blocks.slice(0, 1)), { timeout: 20000 }).toContain('Natural writing stays responsive')
    metrics.nativeSaved = true
    await page.keyboard.press('Control+z'); await expect.poll(async () => documentText((await disk()).blocks.slice(0, 1))).not.toContain('Natural writing stays responsive')
    await page.keyboard.press('Control+Shift+z'); await expect.poll(async () => documentText((await disk()).blocks.slice(0, 1))).toContain('Natural writing stays responsive')
    expect((await disk()).blocks.find(block => block.id === 'opaque')).toEqual(blocks.at(-1))
    expect(await readFile(join(root, asset))).toEqual(image)
    await page.screenshot({ path: join(artifacts, '01-long-native-dark.png') })
    const beforeMarkdown = performance.now()
    await (await documentLibrary(page)).locator('[data-document-drop-path="Notes/long.md"]').click()
    const source = page.getByRole('region', { name: 'Text editor', exact: true }), text = source.getByRole('textbox', { name: 'Editor text', exact: true })
    await expect(text).toBeVisible(); await text.click(); await page.keyboard.press('Control+Home'); await frames()
    metrics.markdownOpenMs = performance.now() - beforeMarkdown
    await input('markdown', 'Natural Markdown typing remains local. ')
    await expect.poll(() => readFile(markdownPath, 'utf8'), { timeout: 20000 }).toBe('Natural Markdown typing remains local. ' + markdown)
    await page.keyboard.press('Control+z'); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdown)
    await page.keyboard.press('Control+Shift+z'); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe('Natural Markdown typing remains local. ' + markdown)
    await page.screenshot({ path: join(artifacts, '02-long-markdown-dark.png') })
    const measurements = await page.evaluate(() => window.roveWritingMeasurements)
    metrics.measurements = measurements
    for (const phase of ['native', 'markdown']) {
      const samples = measurements.keys.filter(sample => sample.phase === phase)
      metrics[phase] = { samples: samples.length, p50: percentile(samples.map(sample => sample.duration), .5), p95: percentile(samples.map(sample => sample.duration), .95), max: Math.max(...samples.map(sample => sample.duration)),
        delayP95: percentile(samples.map(sample => sample.delay), .95) }
    }
    const cdp = await app!.context().newCDPSession(page)
    metrics.heap = await cdp.send('Runtime.getHeapUsage')
    // Collect only after input measurements and exact save/undo checks. This
    // separates retained renderer memory from a randomly timed heap snapshot.
    await cdp.send('HeapProfiler.collectGarbage')
    metrics.heapAfterCollection = await cdp.send('Runtime.getHeapUsage'); await cdp.detach()
    await page.getByRole('tab', { name: 'Long native note', exact: true }).click()
    await expect(body('passage-0')).toContainText('Natural writing stays responsive')
    await app!.close(); app = undefined; await launch()
    await expect(body('passage-0')).toContainText('Natural writing stays responsive')
    expect(await readFile(markdownPath, 'utf8')).toBe('Natural Markdown typing remains local. ' + markdown)
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'metrics.json'), JSON.stringify(metrics, null, 2))
    console.log('Long-writing measurements: ' + artifacts)
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); metrics.measurements = await page.evaluate(() => window.roveWritingMeasurements).catch(() => undefined) }
    await writeFile(join(artifacts, 'metrics.json'), JSON.stringify(metrics, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
