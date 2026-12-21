import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir, cpus, totalmem } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLibrary } from './editor-actions.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import type { NoteDocument, DocumentBlock } from '../packages/editor/src/shared/document.js'
import { documentText } from '../packages/editor/src/shared/document.js'
import { processMemory } from './terminal-memory/proc-memory.mjs'

const require = createRequire(resolve('apps/desktop/package.json')), exec = promisify(execFile)
type Probe = { phase: string; keys: { phase: string; ms: number; delay: number }[]; blobs: Set<string>; workers: Set<Worker> }
declare global { interface Window { roveMediaProbe: Probe } }
const p95 = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length * .95)]!

test('sustained native and Markdown mixed-media writing saves exactly and releases owned resources', async () => {
  test.setTimeout(600000)
  const root = await mkdtemp(join(tmpdir(), 'rove-sustained-media-')), profile = join(root, '.profile')
  const evidence = test.info().outputPath('evidence'), settings = join(profile, 'settings.json')
  await mkdir(evidence, { recursive: true }); await mkdir(profile); await mkdir(join(root, 'Notes/media'), { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=1', '-frames:v', '12', '-threads', '1', join(root, 'Notes/media/image-%02d.png')])
  await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24', '-t', '3', '-c:v', 'libvpx', '-threads', '1', '-b:v', '400k', join(root, 'Notes/media/clip.webm')])
  await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=16000', '-t', '3', join(root, 'Notes/media/voice.wav')])
  await writeFile(join(root, 'Notes/media/guide.pdf'), Buffer.from(pdfFixture()))
  const text = (value: string) => [{ type: 'text' as const, text: value, styles: {} }]
  const blocks: DocumentBlock[] = [{ id: 'writing', type: 'paragraph', content: text('Native writing.') }]
  const markdownParts = ['# Markdown media', '', 'Markdown writing.', '']
  const assets = new Map<string, string>()
  for (let group = 0; group < 6; group++) {
    for (const [name, type, mime] of [
      [`image-${String(group * 2 + 1).padStart(2, '0')}.png`, 'image', 'image/png'],
      [`image-${String(group * 2 + 2).padStart(2, '0')}.png`, 'image', 'image/png'],
      ['voice.wav', 'audio', 'audio/wav'], ['clip.webm', 'video', 'video/webm'], ['guide.pdf', 'file', 'application/pdf'],
    ]) {
      const bytes = await readFile(join(root, 'Notes/media/' + name)), hash = createHash('sha256').update(bytes).digest('hex')
      const path = `Notes/assets/${hash}/${name}`
      if (!assets.has(path)) { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), bytes) }
      assets.set(path, hash)
      blocks.push({ id: `media-${group}-${name}`, type: type!, props: { url: 'rove-asset:' + encodeURIComponent(path) + '#' + encodeURIComponent(mime!), name, showPreview: true, previewWidth: 480 } })
      markdownParts.push(`![${name}](./assets/${hash}/${name})`, '')
    }
    for (let passage = 0; passage < 20; passage++) {
      const value = `Section ${group}, passage ${passage}. Local mixed media and writing should remain responsive. 中文内容保留。`
      blocks.push({ id: `passage-${group}-${passage}`, type: 'paragraph', content: text(value) }); markdownParts.push(value, '')
    }
  }
  const now = new Date().toISOString(), native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native media', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks }
  const nativePath = join(root, 'Notes/native.rove.json'), markdownPath = join(root, 'Notes/markdown.md')
  let expectedNative = documentText(blocks.slice(-1)), expectedMarkdown = markdownParts.join('\n')
  await writeFile(nativePath, JSON.stringify(native)); await writeFile(markdownPath, expectedMarkdown)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[name as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, passed = false
  const errors: string[] = [], memory: Array<{ phase: string; pssKiB: number; heap: number; heapDetails: unknown; dom: unknown; blobs: number; workers: number }> = []
  const measurements: Record<string, unknown> = { assets: Object.fromEntries(assets), mediaReferencesPerFormat: 30, prosePassagesPerFormat: 120,
    hardware: { cpu: cpus()[0]?.model, cores: cpus().length, ram: totalmem() }, memory, errors }
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const nativeText = async () => (JSON.parse(await readFile(nativePath, 'utf8')) as NoteDocument).blocks.at(-1)!.content
  const choose = async (path: string) => { const library = await documentLibrary(page); await library.locator(`[data-document-drop-path="Notes/${path}"]`).click() }
  const frames = () => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await waitForNativeStartup(page)
    await page.evaluate(() => {
      const probe = window.roveMediaProbe = { phase: 'setup', keys: [], blobs: new Set<string>(), workers: new Set<Worker>() } as Probe
      const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL)
      URL.createObjectURL = value => { const url = create(value); probe.blobs.add(url); return url }
      URL.revokeObjectURL = url => { probe.blobs.delete(url); revoke(url) }
      const OriginalWorker = window.Worker
      window.Worker = class extends OriginalWorker {
        constructor(url: string | URL, options?: WorkerOptions) { super(url, options); probe.workers.add(this) }
        terminate() { probe.workers.delete(this); super.terminate() }
      }
      document.addEventListener('keydown', event => {
        if (event.ctrlKey || event.altKey || event.metaKey || event.key.length !== 1 || !(event.target instanceof Element) || !event.target.closest('.bn-editor, .cm-content')) return
        const start = performance.now(), phase = probe.phase, delay = Math.max(0, start - event.timeStamp)
        requestAnimationFrame(() => requestAnimationFrame(() => probe.keys.push({ phase, ms: performance.now() - start, delay })))
      }, true)
    })
    if (first) await page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }).click()
    await selectModule(page, en['Text editor'])
    if (first) await page.getByRole('button', { name: en.Enable, exact: true }).click()
    await page.getByRole('button', { name: en['Open view'], exact: true }).click(); first = false
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: en['Maximize pane'], exact: true })
    if (await maximize.count()) await maximize.click()
  }
  const dumpMemory = async (phase: string) => {
    const cdp = await app!.context().newCDPSession(page), events: unknown[] = []
    cdp.on('Tracing.dataCollected', ({ value }) => events.push(...value))
    const completed = new Promise<void>(resolve => cdp.once('Tracing.tracingComplete', () => resolve()))
    try {
      await cdp.send('Tracing.start', { traceConfig: {
        excludedCategories: ['*'], includedCategories: ['disabled-by-default-memory-infra'], memoryDumpConfig: {},
      } })
      const dump = await cdp.send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' })
      await writeFile(join(evidence, phase + '-dump.json'), JSON.stringify(dump))
      await cdp.send('Tracing.end'); await completed
    } finally {
      await writeFile(join(evidence, phase + '-trace.json'), JSON.stringify({ traceEvents: events }))
      await cdp.detach()
    }
  }
  const sample = async (phase: string) => {
    const cdp = await app!.context().newCDPSession(page); await cdp.send('HeapProfiler.collectGarbage')
    const heap = await cdp.send('Runtime.getHeapUsage'), dom = await cdp.send('Memory.getDOMCounters'); await cdp.detach()
    const tree = await processMemory(app!.process().pid!)
    expect(tree.complete).toBe(true)
    await writeFile(join(evidence, phase + '-processes.json'), JSON.stringify(tree, null, 2))
    const resources = await page.evaluate(() => ({ blobs: window.roveMediaProbe.blobs.size, workers: window.roveMediaProbe.workers.size }))
    memory.push({ phase, pssKiB: tree.summedPssKiB, heap: heap.usedSize, heapDetails: heap, dom, ...resources })
    await writeFile(join(evidence, 'memory-progress.json'), JSON.stringify(memory, null, 2))
    if (process.env.ROVE_MEDIA_TRACE === '1' && ['initial', 'cycle-2', 'cycle-7', 'cycle-14', 'disabled'].includes(phase)) await dumpMemory(phase)
  }
  const play = async (target: Locator) => {
    await target.scrollIntoViewIfNeeded()
    await expect.poll(() => target.evaluate(node => (node as HTMLMediaElement).readyState >= 2)).toBe(true)
    await target.evaluate(async node => { const media = node as HTMLMediaElement; media.muted = true; media.loop = true; media.currentTime = 0; await media.play() })
    await expect.poll(() => target.evaluate(node => (node as HTMLMediaElement).currentTime)).toBeGreaterThan(.15)
  }
  const reveal = async (selector: string) => {
    const target = shell().locator(selector).first(), scroller = shell().locator('.cm-scroller')
    if (await scroller.count()) {
      await scroller.evaluate(node => { node.scrollTop = 0 }); await frames()
      for (let step = 0; !await target.count() && step < 24; step++) {
        await scroller.evaluate(node => { node.scrollTop += 300 }); await frames()
      }
    }
    await target.scrollIntoViewIfNeeded()
    return target
  }
  const inspectMedia = async () => {
    const image = await reveal('img[src]:not(.ProseMirror-separator)')
    await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(1280)
    // CodeMirror refines image/widget heights after re-entering the viewport.
    // Reacquire a virtualized node if measuring its position detaches it.
    await expect(async () => {
      const pdf = await reveal('[data-inline-pdf]')
      await pdf.scrollIntoViewIfNeeded({ timeout: 1000 }); await frames()
      await expect(pdf.locator('[data-ready=true]')).toHaveCount(1, { timeout: 1500 })
    }).toPass({ timeout: 15000 })
    const pdf = shell().locator('[data-inline-pdf]').first()
    expect(await pdf.locator('canvas').evaluate(node => { const c = node as HTMLCanvasElement; return c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data[0] })).toBeGreaterThan(180)
    await play(await reveal('audio')); await play(await reveal('video'))
  }
  const type = async (format: string, value: string) => {
    await page.evaluate(format => { window.roveMediaProbe.phase = format }, format)
    await page.keyboard.type(value, { delay: 25 }); await frames()
  }
  try {
    await launch(); await sample('initial')
    await choose('native.rove.json')
    // Decode every distinct image before measuring repeated writing. A single
    // visible thumbnail would not qualify the mixed-media corpus.
    for (let group = 0; group < 6; group++) for (let picture = 1; picture <= 2; picture++) {
      const name = `image-${String(group * 2 + picture).padStart(2, '0')}.png`
      const image = shell().locator(`[data-id="media-${group}-${name}"] img`)
      await image.scrollIntoViewIfNeeded()
      await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(1280)
    }
    const started = performance.now(); let cycles = 0
    while (cycles < 8 || performance.now() - started < 180000) {
      await choose('native.rove.json'); await inspectMedia()
      const content = shell().locator('[data-id="passage-5-19"] .bn-inline-content').first()
      await content.click(); await page.keyboard.press('Control+End')
      const addition = ` Cycle ${cycles}: media and writing remain local.`
      await type('native', addition); expectedNative += addition
      await expect.poll(nativeText).toEqual(text(expectedNative))
      await page.keyboard.press('Control+z'); await expect.poll(nativeText).toEqual(text(expectedNative.slice(0, -addition.length)))
      await page.keyboard.press('Control+Shift+z'); await expect.poll(nativeText).toEqual(text(expectedNative))
      await shell().locator('audio,video').evaluateAll(nodes => nodes.forEach(node => { (node as HTMLMediaElement).pause() }))
      await choose('markdown.md'); await inspectMedia()
      const input = shell().getByRole('textbox', { name: en['Editor text'], exact: true })
      await input.focus(); await page.keyboard.press('Control+Home')
      await type('markdown', addition); expectedMarkdown = addition + expectedMarkdown
      await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(expectedMarkdown)
      await page.keyboard.press('Control+z'); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(expectedMarkdown.slice(addition.length))
      await page.keyboard.press('Control+Shift+z'); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(expectedMarkdown)
      await shell().locator('audio,video').evaluateAll(nodes => nodes.forEach(node => { (node as HTMLMediaElement).pause() }))
      await sample('cycle-' + cycles)
      if (cycles === 0 || cycles === 7) await page.screenshot({ path: join(evidence, `cycle-${cycles}.png`) })
      cycles++
    }
    measurements.elapsedMs = performance.now() - started; measurements.cycles = cycles
    const keys = await page.evaluate(() => window.roveMediaProbe.keys); measurements.keys = keys
    for (const format of ['native', 'markdown']) {
      const samples = keys.filter(value => value.phase === format)
      measurements[format] = { samples: samples.length, p95: p95(samples.map(value => value.ms)), delayP95: p95(samples.map(value => value.delay)) }
      expect(samples.length).toBeGreaterThan(300); expect(p95(samples.map(value => value.ms))).toBeLessThan(100)
    }
    const warm = memory[3]!, last = memory.at(-1)!
    measurements.memoryBounds = { warm: warm.phase, pssGrowthKiB: last.pssKiB - warm.pssKiB,
      pssLimitKiB: Math.max(192 * 1024, warm.pssKiB * .25), heapGrowth: last.heap - warm.heap }
    await selectModule(page, en['Text editor'])
    await moduleAction(page, page.getByRole('region', { name: en['Workspace modules'], exact: true }), en.Disable)
    await expect.poll(() => page.evaluate(() => window.roveMediaProbe.blobs.size)).toBe(0)
    await expect.poll(() => page.evaluate(() => window.roveMediaProbe.workers.size)).toBe(0)
    await expect(page.locator('audio,video,[data-inline-pdf]')).toHaveCount(0)
    await sample('disabled')
    expect(last.pssKiB - warm.pssKiB).toBeLessThan(Math.max(192 * 1024, warm.pssKiB * .25))
    expect(last.heap - warm.heap).toBeLessThan(64 * 1024 * 1024)
    await page.getByRole('button', { name: en.Enable, exact: true }).click(); await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    await choose('native.rove.json'); await inspectMedia()
    await app!.close(); app = undefined; await launch(); await choose('native.rove.json')
    await expect(shell().locator('[data-id="passage-5-19"] .bn-inline-content').first()).toHaveText(expectedNative)
    expect(await nativeText()).toEqual(text(expectedNative)); expect(await readFile(markdownPath, 'utf8')).toBe(expectedMarkdown)
    for (const [path, hash] of assets) expect(createHash('sha256').update(await readFile(join(root, path))).digest('hex')).toBe(hash)
    measurements.restartContentVerified = true; measurements.attachmentHashesVerified = assets.size
    await inspectMedia()
    await page.screenshot({ path: join(evidence, 'restarted-media.png') })
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    passed = true
  } finally {
    if (!passed && page && !page.isClosed()) {
      await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {})
      measurements.keys = await page.evaluate(() => window.roveMediaProbe?.keys).catch(() => undefined)
    }
    measurements.passed = passed
    await writeFile(join(evidence, 'measurements.json'), JSON.stringify(measurements, null, 2))
    await app?.close(); if (passed) await rm(root, { recursive: true, force: true })
  }
})
