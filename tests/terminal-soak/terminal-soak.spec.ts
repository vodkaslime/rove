import { test, expect, type Page } from '@playwright/test'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { attachmentFixture } from '../attachment-scenarios.js'

const minutes = Number(process.env.ROVE_TEST_SOAK_MINUTES ?? '30')
if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) throw new Error('ROVE_TEST_SOAK_MINUTES must be an integer from 1 to 120')
const target = process.env.ROVE_TEST_SOAK_TARGET ?? 'source'
if (!['source', 'managed', 'packaged'].includes(target)) throw new Error('ROVE_TEST_SOAK_TARGET must be source, managed or packaged')
const executable = target === 'packaged' ? process.env.ROVE_TEST_EXECUTABLE : undefined
if (target === 'packaged' && !executable) throw new Error('Supply ROVE_TEST_EXECUTABLE for the packaged soak test')
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
const pane = (page: Page, id: string) => page.locator(`[data-terminal-id="${id}"]`)
const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const newestSequence = (text: string, index: number) => Math.max(-1,
  ...Array.from(text.matchAll(new RegExp(`ROVE-SOAK-${index}\\s+(\\d{9})`, 'g')), match => Number(match[1])))
interface Progress { pid: number; sequence: number; bytes: number; stopped: boolean }
const progress = async (path: string): Promise<Progress | undefined> => {
  try { return JSON.parse(await readFile(path, 'utf8')) as Progress }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error }
}
async function alive(pid: number) {
  try { return !/\) [ZX] /.test(await readFile(`/proc/${pid}/stat`, 'utf8')) }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error }
}

/** Observe only the launched desktop's descendants; summed RSS includes shared pages. */
async function memory(root: number) {
  const pending = [root], seen = new Set<number>(), processes: Array<{ pid: number; rssKiB: number }> = []
  while (pending.length) {
    const pid = pending.pop()!
    if (seen.has(pid)) continue
    seen.add(pid)
    try {
      const status = await readFile(`/proc/${pid}/status`, 'utf8')
      processes.push({ pid, rssKiB: Number(/^VmRSS:\s+(\d+) kB$/m.exec(status)?.[1] ?? 0) })
      const children = (await readFile(`/proc/${pid}/task/${pid}/children`, 'utf8')).trim()
      if (children) pending.push(...children.split(/\s+/).map(Number))
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
  }
  return { processes, summedRssKiB: processes.reduce((total, row) => total + row.rssKiB, 0) }
}

test(`four terminals sustain output and retain usable controls for ${minutes} minutes (${target})`, async () => {
  test.skip(process.platform !== 'linux', 'Uses real Bash/Python producers and Linux process observations')
  test.setTimeout(minutes * 60_000 + 240_000)
  const artifacts = resolve(process.env.ROVE_TEST_TERMINAL_SOAK_ARTIFACTS ?? test.info().outputPath('evidence'))
  await mkdir(artifacts, { recursive: true })
  let requests = 0
  const f = await attachmentFixture(target !== 'source', (_, response) => { requests++; response.writeHead(500).end() }, executable)
  f.env.SHELL = '/bin/bash'
  let page: Page | undefined
  const shells: number[] = [], producers: number[] = [], ids: string[] = []
  const report: {
    status: 'running' | 'passed' | 'failed'; target: string; requestedMinutes: number;
    scope: string; launch?: { application: string; version: string; executable: string; packaged: boolean; pid: number };
    terminals: string[]; shellPids: number[]; producerPids: number[];
    samples: Array<{ elapsedMs: number; interactionMs: number; reloadMs?: number; progress: Progress[]; memory: Awaited<ReturnType<typeof memory>> }>;
    interrupts: Array<{ terminal: string; elapsedMs: number }>; modelRequests: number;
    completedDurationMs?: number; cleanup?: boolean; failure?: string;
  } = { status: 'running', target, requestedMinutes: minutes,
    scope: minutes >= 30 ? 'Thirty minutes or more with four concurrent terminals on this machine; no other-platform or unlimited-load claim.' : 'Short driver smoke only; this does not qualify long-running output.',
    terminals: ids, shellPids: shells, producerPids: producers, samples: [], interrupts: [], modelRequests: 0 }
  const save = () => writeFile(join(artifacts, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  try {
    const program = join(f.root, 'output.py')
    await writeFile(program, await readFile(new URL('./output.py', import.meta.url)))
    page = await f.launch()
    if (target === 'managed') { await f.stop(); page = await f.launch() }
    report.launch = await f.app.evaluate(({ app }) => ({ application: app.getAppPath(), version: app.getVersion(), executable: process.execPath, packaged: app.isPackaged, pid: process.pid }))
    if (target === 'managed') expect(report.launch.application).toContain('/node_modules/@rove/desktop')
    if (target === 'packaged') expect(report.launch.packaged).toBe(true)
    await expect(ready(page)).toHaveCount(1)
    const first = (await ready(page).getAttribute('data-terminal-id'))!
    await page.getByRole('button', { name: 'Split right', exact: true }).click()
    await expect(ready(page)).toHaveCount(2)
    const second = (await ready(page).nth(1).getAttribute('data-terminal-id'))!
    for (const id of [first, second]) {
      await pane(page, id).locator('.xterm-helper-textarea').focus()
      await page.getByRole('button', { name: 'Split down', exact: true }).click()
    }
    await expect(ready(page)).toHaveCount(4)
    ids.push(...await ready(page).evaluateAll(elements => elements.map(element => element.getAttribute('data-terminal-id')!)))
    for (const [index, id] of ids.entries()) {
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id,
        command: `export ROVE_SOAK_STATE=pane-${index}; printf '%s' "$$" > ${quote(join(f.root, `shell-${index}`))}; python3 ${quote(program)} ${index} ${quote(join(f.root, `stream-${index}.json`))}\n` })
      await expect.poll(async () => (await progress(join(f.root, `stream-${index}.json`)))?.sequence ?? 0).toBeGreaterThan(0)
      producers.push((await progress(join(f.root, `stream-${index}.json`)))!.pid)
      shells.push(Number(await readFile(join(f.root, `shell-${index}`), 'utf8')))
    }
    const readProgress = async () => Promise.all(ids.map(async (_, index) => {
      const value = await progress(join(f.root, `stream-${index}.json`))
      expect(value).toBeDefined()
      return value!
    }))
    const started = Date.now(), deadline = started + minutes * 60_000
    const reloadEvery = Math.max(1, Math.floor(minutes / 3))
    let previous = await readProgress(), checkpoint = 0
    report.samples.push({ elapsedMs: 0, interactionMs: 0, progress: previous, memory: await memory(report.launch.pid) })
    await page.screenshot({ path: join(artifacts, 'started.png') })
    await save()
    while (Date.now() < deadline) {
      await page.waitForTimeout(Math.min(30_000, deadline - Date.now()))
      checkpoint++
      const interaction = Date.now(), draft = `Retain this unsent draft at soak checkpoint ${checkpoint}.`
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      await input.fill(draft)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
      await settings.getByLabel('Scrollback lines', { exact: true }).fill(checkpoint % 2 ? '1000' : '10000')
      await settings.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
      await expect(settings.getByRole('status')).toContainText('Terminal settings saved.')
      await settings.getByRole('button', { name: 'Close', exact: true }).last().click()
      const native = await f.app.browserWindow(page)
      await native.evaluate((window, size) => window.setContentSize(size.width, size.height), checkpoint % 2 ? { width: 1100, height: 760 } : { width: 1440, height: 900 })
      const interactionMs = Date.now() - interaction
      let reloadMs: number | undefined
      if (checkpoint % reloadEvery === 0) {
        const reloading = Date.now()
        await page.reload()
        await expect(ready(page)).toHaveCount(4)
        await expect(input).toHaveText(draft)
        reloadMs = Date.now() - reloading
      }
      const current = await readProgress()
      for (const [index, id] of ids.entries()) {
        expect(current[index]!.pid).toBe(producers[index])
        expect(current[index]!.bytes).toBeGreaterThan(previous[index]!.bytes)
        expect(current[index]!.stopped).toBe(false)
        expect(await alive(shells[index]!)).toBe(true)
        expect(await alive(producers[index]!)).toBe(true)
        const sequence = current[index]!.sequence - 1
        await expect.poll(async () => newestSequence(await page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, id), index)).toBeGreaterThanOrEqual(sequence)
        await expect.poll(async () => newestSequence(await pane(page!, id).locator('.xterm-rows').innerText(), index)).toBeGreaterThanOrEqual(sequence)
      }
      expect(requests).toBe(0)
      report.samples.push({ elapsedMs: Date.now() - started, interactionMs, reloadMs, progress: current, memory: await memory(report.launch.pid) })
      previous = current
      await save()
      console.log(`Soak ${target}: ${Math.floor((Date.now() - started) / 1000)}s, ${current.reduce((total, row) => total + row.bytes, 0)} bytes, four original producers alive`)
    }
    report.completedDurationMs = Date.now() - started
    expect(report.completedDurationMs).toBeGreaterThanOrEqual(minutes * 60_000)
    await page.screenshot({ path: join(artifacts, 'sustained.png') })
    for (const [index, id] of ids.slice(0, 3).entries()) {
      const receipt = join(f.root, `stream-${index}.json`), interrupting = Date.now()
      await pane(page, id).locator('.xterm-helper-textarea').focus()
      await pane(page, id).getByRole('button', { name: 'Interrupt', exact: true }).click()
      await expect.poll(async () => (await progress(receipt))?.stopped).toBe(true)
      await expect.poll(() => alive(producers[index]!)).toBe(false)
      report.interrupts.push({ terminal: id, elapsedMs: Date.now() - interrupting })
      await pane(page, id).locator('.xterm-helper-textarea').pressSequentially("printf '\\162etained:%s\\n' \"$ROVE_SOAK_STATE\"")
      await pane(page, id).locator('.xterm-helper-textarea').press('Enter')
      await expect(pane(page, id).locator('.xterm-rows')).toContainText(`retained:pane-${index}`)
      const before = (await progress(join(f.root, 'stream-3.json')))!.bytes
      await expect.poll(async () => (await progress(join(f.root, 'stream-3.json')))!.bytes).toBeGreaterThan(before)
      expect(await alive(producers[3]!)).toBe(true)
    }
    await pane(page, ids[3]!).locator('.xterm-helper-textarea').focus()
    await page.getByRole('button', { name: 'Close terminal', exact: true }).click()
    await expect.poll(() => alive(producers[3]!)).toBe(false)
    await expect.poll(() => alive(shells[3]!)).toBe(false)
    await expect(ready(page)).toHaveCount(3)
    expect(requests).toBe(0)
    await page.screenshot({ path: join(artifacts, 'interrupted.png') })
    report.status = 'passed'
  } catch (error) {
    report.status = 'failed'; report.failure = String(error)
    await page?.screenshot({ path: join(artifacts, 'failure.png'), timeout: 5000 }).catch(() => {})
    throw error
  } finally {
    try {
      await f.close()
      await expect.poll(async () => (await Promise.all([...shells, ...producers].map(alive))).some(Boolean)).toBe(false)
      report.cleanup = true
    } catch (error) { report.status = 'failed'; report.cleanup = false; report.failure ??= String(error); throw error }
    finally { report.modelRequests = requests; await save() }
  }
})
