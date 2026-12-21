import { test, expect } from '@playwright/test'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { attachmentFixture } from '../attachment-scenarios.js'
import { parseStat, processMemory } from './proc-memory.mjs'

const target = process.env.ROVE_TEST_MEMORY_TARGET ?? 'managed'
if (!['source', 'managed', 'packaged'].includes(target)) throw new Error('Invalid ROVE_TEST_MEMORY_TARGET')
const minutes = Number(process.env.ROVE_TEST_MEMORY_MINUTES ?? '30')
const warmupMinutes = Number(process.env.ROVE_TEST_MEMORY_WARMUP_MINUTES ?? '5')
for (const value of [minutes, warmupMinutes]) {
  if (!Number.isInteger(value) || value < 1 || value > 120) throw new Error('Memory durations must be integer minutes from 1 to 120')
}
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
interface Progress { pid: number; sequence: number; bytes: number; stopped: boolean }
const progress = async (path: string): Promise<Progress | undefined> => {
  try { return JSON.parse(await readFile(path, 'utf8')) as Progress }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error }
}
const identity = async (pid: number) => {
  try { return parseStat(await readFile(`/proc/${pid}/stat`, 'utf8')) }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error }
}

test(`collect fixed-setting terminal memory after warm-up (${target})`, async () => {
  test.skip(process.platform !== 'linux', 'Requires Linux procfs proportional/private memory observations')
  test.setTimeout((minutes + warmupMinutes) * 60_000 + 180_000)
  const expectedVersion = process.env.ROVE_TEST_MEMORY_VERSION
  expect(expectedVersion, 'Select the exact application version for this investigation').toBeTruthy()
  const executable = target === 'packaged' ? process.env.ROVE_TEST_EXECUTABLE : undefined
  if (target === 'packaged') expect(executable).toBeTruthy()
  const artifacts = resolve(process.env.ROVE_TEST_MEMORY_ARTIFACTS ?? test.info().outputPath('evidence'))
  await mkdir(artifacts, { recursive: true })
  let modelRequests = 0
  const f = await attachmentFixture(target !== 'source', (_, response) => { modelRequests++; response.writeHead(500).end() }, executable)
  f.env.SHELL = '/bin/bash'
  const ids: string[] = [], owned: Array<{ pid: number; startTimeTicks: string; role: string }> = []
  type Memory = Awaited<ReturnType<typeof processMemory>>
  const samples: Array<{ elapsedMs: number; phase: string; interactionMs: number; samplingMs: number;
    memory: Memory; electron: unknown; mainMemory: NodeJS.MemoryUsage; progress: Progress[] }> = []
  const report: Record<string, unknown> = { status: 'running', target, expectedVersion, minutes, warmupMinutes,
    settings: { width: 1100, height: 760, scrollback: 10000, terminals: 4, reloads: 0 }, owned, samples,
    scope: 'Diagnostic collection under fixed dimensions and scrollback. No forced GC, application reload or inference. Successful collection is not proof of memory stabilization or absence of leaks.' }
  const save = () => writeFile(join(artifacts, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  try {
    let page = await f.launch()
    if (target === 'managed') { await f.stop(); page = await f.launch() }
    const launch = await f.app.evaluate(({ app }) => ({ application: app.getAppPath(), version: app.getVersion(), packaged: app.isPackaged, executable: process.execPath, pid: process.pid }))
    report.launch = launch
    expect(launch.version).toBe(expectedVersion)
    expect(launch.packaged).toBe(target === 'packaged')
    if (target !== 'packaged') expect(await realpath(launch.application)).toBe(await realpath(target === 'managed'
      ? join(f.root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      : resolve(process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop')))
    let navigations = 0
    page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++ })
    const ready = page.locator('.terminal-session[data-phase="ready"]')
    await expect(ready).toHaveCount(1)
    const native = await f.app.browserWindow(page)
    const before = await native.evaluate(window => ({ size: window.getContentSize(), maximized: window.isMaximized() }))
    const sizing: Array<{ size: number[]; maximized: boolean; requestedResize: boolean }> = []
    report.windowSetup = { before, sizing }
    // Native unmaximization restores bounds asynchronously; settle it before resizing.
    if (before.maximized) {
      await native.evaluate(window => window.unmaximize())
      await expect.poll(() => native.evaluate(window => window.isMaximized())).toBe(false)
    }
    // A compositor can apply restored bounds after clearing its maximized flag.
    // Reconcile only during setup; sampling below never requests another resize.
    await expect.poll(async () => {
      const observation = await native.evaluate(window => {
        const size = window.getContentSize()
        const requestedResize = size[0] !== 1100 || size[1] !== 760
        if (requestedResize) window.setContentSize(1100, 760)
        return { size, maximized: window.isMaximized(), requestedResize }
      })
      sizing.push(observation)
      return observation.size
    }).toEqual([1100, 760])
    report.windowSetup = { before, sizing, settled: await native.evaluate(window => ({ size: window.getContentSize(), maximized: window.isMaximized() })) }
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
    // Enter the explicit value even when it matches the default, so Save is available.
    await settings.getByLabel('Scrollback lines', { exact: true }).fill('')
    await settings.getByLabel('Scrollback lines', { exact: true }).fill('10000')
    await settings.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
    await expect(settings.getByRole('status')).toContainText('Terminal settings saved.')
    await settings.getByRole('button', { name: 'Close', exact: true }).last().click()
    await page.getByRole('button', { name: 'Split right', exact: true }).click()
    await expect(ready).toHaveCount(2)
    const originals = await ready.evaluateAll(rows => rows.map(row => row.getAttribute('data-terminal-id')!))
    for (const id of originals) {
      await page.locator(`[data-terminal-id="${id}"] .xterm-helper-textarea`).focus()
      await page.getByRole('button', { name: 'Split down', exact: true }).click()
    }
    await expect(ready).toHaveCount(4)
    ids.push(...await ready.evaluateAll(rows => rows.map(row => row.getAttribute('data-terminal-id')!)))
    const program = join(f.root, 'output.py')
    await writeFile(program, await readFile(new URL('../terminal-soak/output.py', import.meta.url)))
    const remember = async (pid: number, role: string) => {
      const value = await identity(pid); expect(value).toBeDefined()
      owned.push({ pid, startTimeTicks: value!.startTimeTicks, role })
    }
    await remember(launch.pid, 'desktop-main')
    for (const [index, id] of ids.entries()) {
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id,
        command: `printf '%s' "$$" > ${quote(join(f.root, `shell-${index}`))}; python3 ${quote(program)} ${index} ${quote(join(f.root, `stream-${index}.json`))}\n` })
      await expect.poll(async () => (await progress(join(f.root, `stream-${index}.json`)))?.sequence ?? 0).toBeGreaterThan(0)
      await remember(Number(await readFile(join(f.root, `shell-${index}`), 'utf8')), `shell-${index}`)
      await remember((await progress(join(f.root, `stream-${index}.json`)))!.pid, `producer-${index}`)
    }
    const started = Date.now()
    let measurementStarted: number | undefined
    let previous: Progress[] | undefined
    while (true) {
      const interaction = Date.now()
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Unsent memory-investigation draft.')
      expect(await native.evaluate(window => window.getContentSize())).toEqual([1100, 760])
      expect(JSON.parse(await readFile(join(f.root, 'profile/settings.json'), 'utf8'))['rove-terminal'].scrollback).toBe(10000)
      const current: Progress[] = []
      for (const [index, id] of ids.entries()) {
        const value = await progress(join(f.root, `stream-${index}.json`)); expect(value).toBeDefined()
        expect(value!.stopped).toBe(false)
        if (previous) expect(value!.bytes).toBeGreaterThan(previous[index]!.bytes)
        current.push(value!)
        const sequence = value!.sequence - 1
        const newest = (text: string) => Math.max(-1, ...Array.from(text.matchAll(new RegExp(`ROVE-SOAK-${index}\\s+(\\d{9})`, 'g')), match => Number(match[1])))
        await expect.poll(async () => newest(await page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id))).toBeGreaterThanOrEqual(sequence)
        await expect.poll(async () => newest(await page.locator(`[data-terminal-id="${id}"] .xterm-rows`).innerText())).toBeGreaterThanOrEqual(sequence)
      }
      const interactionMs = Date.now() - interaction, sampling = Date.now()
      const electron = await f.app.evaluate(({ app }) => ({ metrics: app.getAppMetrics(), mainMemory: process.memoryUsage() }))
      const memory = await processMemory(launch.pid)
      for (const owner of owned) expect(memory.processes.find(row => row.pid === owner.pid)?.startTimeTicks).toBe(owner.startTimeTicks)
      expect(modelRequests).toBe(0)
      report.mainFrameNavigations = navigations
      expect(navigations, 'A page replacement would invalidate the fixed-setting observation').toBe(0)
      const elapsedMs = Date.now() - started
      if (measurementStarted === undefined && elapsedMs >= warmupMinutes * 60_000) measurementStarted = started + elapsedMs
      samples.push({ elapsedMs, phase: measurementStarted === undefined ? 'warmup' : 'measurement', interactionMs,
        samplingMs: Date.now() - sampling, memory, electron: electron.metrics, mainMemory: electron.mainMemory, progress: current })
      previous = current
      await save()
      if (samples.length === 1) await page.screenshot({ path: join(artifacts, 'started.png') })
      console.log(`Memory ${target}: ${Math.floor(elapsedMs / 1000)}s, PSS ${memory.summedPssKiB} KiB, private ${memory.summedPrivateKiB} KiB, complete=${memory.complete}`)
      if (measurementStarted !== undefined && started + elapsedMs >= measurementStarted + minutes * 60_000) break
      await page.waitForTimeout(30_000)
    }
    report.completedDurationMs = Date.now() - started
    const measured = samples.filter(sample => sample.phase === 'measurement')
    report.measuredDurationMs = measured.at(-1)!.elapsedMs - measured[0]!.elapsedMs
    expect(report.measuredDurationMs).toBeGreaterThanOrEqual(minutes * 60_000)
    await page.screenshot({ path: join(artifacts, 'collected.png') })
    report.status = samples.every(sample => sample.memory.complete) ? 'collected-awaiting-analysis' : 'collected-with-gaps-awaiting-analysis'
  } catch (error) { report.status = 'failed'; report.failure = String(error); throw error }
  finally {
    try {
      await f.close()
      await expect.poll(async () => (await Promise.all(owned.map(async owner => {
        const value = await identity(owner.pid)
        return value?.startTimeTicks === owner.startTimeTicks && !['Z', 'X'].includes(value.state)
      }))).some(Boolean)).toBe(false)
      report.cleanup = true
    } catch (error) { report.status = 'failed'; report.cleanup = false; report.failure ??= String(error); throw error }
    finally { report.modelRequests = modelRequests; await save() }
  }
})
