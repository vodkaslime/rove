import { paneAction } from './workbench-actions.js'
import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { launchFixtureDesktop } from './desktop-launch-receipt.js'

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
const pane = (page: Page, id: string) => page.locator(`[data-terminal-id="${id}"]`)
const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const read = (file: string) => readFile(file, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })

const producer = `import os, sys, time
mode, receipt = sys.argv[1:]
row = ('build-output ' + 'x' * 100 + '\\n').encode()
block = row * 1024
try:
    if mode == 'burst':
        for _ in range(128):
            sys.stdout.buffer.write(block)
        for index in range(32):
            sys.stdout.buffer.write(('\\x1b[32mROVE-BURST-TAIL-%02d αβγ\\x1b[0m\\n' % index).encode())
        sys.stdout.buffer.write(b'\\nROVE-BURST-COMPLETE\\n')
        sys.stdout.buffer.flush()
        with open(receipt, 'w') as file:
            file.write(str(len(block) * 128))
    else:
        with open(receipt + '.pid', 'w') as file:
            file.write(str(os.getpid()))
        sequence = 0
        while True:
            sys.stdout.buffer.write(row * 128)
            sys.stdout.buffer.flush()
            sequence += 1
            if sequence % 20 == 0:
                with open(receipt, 'w') as file:
                    file.write(str(sequence))
            time.sleep(0.01)
except KeyboardInterrupt:
    sys.stdout.buffer.write(b'\\nROVE-STREAM-INTERRUPTED\\n')
    sys.stdout.buffer.flush()
    with open(receipt + '.stopped', 'w') as file:
        file.write('interrupted')
    sys.exit(130)
`

/** Exercise real PTY output, desktop rendering and interruption without replacing process ownership. */
export function terminalThroughputScenarios(managed: boolean, executable?: string) {
  const target = executable ? 'packaged' : managed ? 'installed' : 'source'
  const artifacts = resolve(process.env.ROVE_TEST_TERMINAL_THROUGHPUT_ARTIFACTS ?? '.artifacts/terminal-throughput', target)

  test('a large terminal burst reaches the Host and visible screen before the next command', async () => {
    test.setTimeout(120_000)
    test.skip(process.platform !== 'linux', 'This qualification uses Linux Bash and Python 3')
    let requests = 0
    const f = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
    f.env.SHELL = '/bin/bash'
    let page: Page | undefined
    try {
      await mkdir(artifacts, { recursive: true })
      const program = join(f.root, 'output.py'), receipt = join(f.root, 'burst-receipt')
      await writeFile(program, producer)
      page = await launchFixtureDesktop(f, managed, executable)
      await expect(ready(page)).toHaveCount(1)
      const id = (await ready(page).getAttribute('data-terminal-id'))!
      const started = Date.now()
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), {
        id, command: `python3 ${quote(program)} burst ${quote(receipt)}\n`,
      })
      await expect.poll(() => read(receipt), { timeout: 30_000 }).toBe(String(114 * 1024 * 128))
      const producedMs = Date.now() - started
      await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, id), { timeout: 10_000 }).toContain('ROVE-BURST-COMPLETE')
      const captured = await page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)
      for (let index = 0; index < 32; index++) expect(captured).toContain(`ROVE-BURST-TAIL-${String(index).padStart(2, '0')} αβγ`)
      await expect(pane(page, id).locator('.xterm-rows')).toContainText('ROVE-BURST-COMPLETE', { timeout: 10_000 })
      const displayedMs = Date.now() - started
      await pane(page, id).locator('.xterm-helper-textarea').pressSequentially("printf '\\141fter-burst-ready\\n'")
      await pane(page, id).locator('.xterm-helper-textarea').press('Enter')
      await expect(pane(page, id).locator('.xterm-rows')).toContainText('after-burst-ready')
      expect(requests).toBe(0)
      await page.screenshot({ path: join(artifacts, 'burst.png') })
      await writeFile(join(artifacts, 'burst.json'), JSON.stringify({ bytes: Number(await read(receipt)), producedMs, displayedMs, modelRequests: requests }, null, 2) + '\n')
    } catch (error) {
      await page?.screenshot({ path: join(artifacts, 'burst-failure.png') }).catch(() => {})
      throw error
    } finally { await f.close() }
  })

  test('two streaming terminals retain shell state through UI work and reload and can be interrupted independently', async () => {
    test.setTimeout(150_000)
    test.skip(process.platform !== 'linux', 'This qualification uses Linux Bash and Python 3')
    let requests = 0
    const f = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
    f.env.SHELL = '/bin/bash'
    let page: Page | undefined
    try {
      await mkdir(artifacts, { recursive: true })
      const program = join(f.root, 'output.py')
      await writeFile(program, producer)
      page = await launchFixtureDesktop(f, managed, executable)
      await expect(ready(page)).toHaveCount(1)
      const first = (await ready(page).getAttribute('data-terminal-id'))!
      await paneAction(page, 'Terminal 1', 'Split right')
      await expect(ready(page)).toHaveCount(2)
      const second = (await ready(page).nth(1).getAttribute('data-terminal-id'))!
      const terminals = [first, second]
      for (const [index, id] of terminals.entries()) {
        const receipt = join(f.root, `stream-${index}`)
        await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), {
          id, command: `export ROVE_STREAM_STATE=pane-${index}; python3 ${quote(program)} stream ${quote(receipt)}\n`,
        })
        await expect.poll(() => read(receipt)).not.toBe('')
      }
      const pids = await Promise.all(terminals.map((_, index) => read(join(f.root, `stream-${index}.pid`))))
      const started = Date.now()
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      await input.fill('Keep this draft while both terminals produce output.')
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await expect(settings).toBeVisible()
      await settings.getByRole('button', { name: 'Close', exact: true }).last().click()
      const interactionMs = Date.now() - started
      const reloading = Date.now()
      await page.reload()
      await expect(ready(page)).toHaveCount(2)
      await expect(input).toHaveText('Keep this draft while both terminals produce output.')
      const reloadMs = Date.now() - reloading
      for (const [index, id] of terminals.entries()) {
        await expect(pane(page, id).locator('.xterm-rows')).toContainText('build-output')
        expect(await read(join(f.root, `stream-${index}.pid`))).toBe(pids[index])
        process.kill(Number(pids[index]), 0)
      }
      const interrupts = []
      for (const [index, id] of terminals.entries()) {
        const receipt = join(f.root, `stream-${index}`)
        const interrupting = Date.now()
        await pane(page, id).locator('.xterm-helper-textarea').focus()
        await pane(page, id).getByRole('button', { name: 'Interrupt', exact: true }).click()
        await expect.poll(() => read(receipt + '.stopped')).toBe('interrupted')
        await expect(pane(page, id).locator('.xterm-rows')).toContainText('ROVE-STREAM-INTERRUPTED')
        interrupts.push(Date.now() - interrupting)
        await pane(page, id).locator('.xterm-helper-textarea').pressSequentially("printf '\\162etained:%s\\n' \"$ROVE_STREAM_STATE\"")
        await pane(page, id).locator('.xterm-helper-textarea').press('Enter')
        await expect(pane(page, id).locator('.xterm-rows')).toContainText(`retained:pane-${index}`)
        if (index === 0) {
          const otherReceipt = join(f.root, 'stream-1')
          const before = Number(await read(otherReceipt))
          await expect.poll(async () => Number(await read(otherReceipt))).toBeGreaterThan(before)
          expect(await read(otherReceipt + '.stopped')).toBe('')
        }
      }
      expect(requests).toBe(0)
      await page.screenshot({ path: join(artifacts, 'streams.png') })
      await writeFile(join(artifacts, 'streams.json'), JSON.stringify({ interactionMs, reloadMs, interruptMs: interrupts, modelRequests: requests }, null, 2) + '\n')
    } catch (error) {
      await page?.screenshot({ path: join(artifacts, 'streams-failure.png') }).catch(() => {})
      throw error
    } finally { await f.close() }
  })
}
