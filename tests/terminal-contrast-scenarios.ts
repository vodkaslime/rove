import { paneAction } from './workbench-actions.js'
import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { waitForNativeStartup } from './native-startup.js'

const samples = ['ANSI_YELLOW', 'ANSI_GREEN', 'LIGHT_RGB', 'DARK_RGB', 'CUSTOM_BACKGROUND']
const palette = "printf '\\033[2J\\033[3J\\033[H\\033[93mANSI_YELLOW\\033[0m\\n\\033[92mANSI_GREEN\\033[0m\\n\\033[38;2;238;238;238mLIGHT_RGB\\033[0m\\n\\033[38;2;32;32;32mDARK_RGB\\033[0m\\n\\033[38;2;250;250;210;48;2;255;255;255mCUSTOM_BACKGROUND\\033[0m\\n'"

/** Measure the colors of rendered text independently of xterm's option and color algorithms. */
async function renderedContrast(page: Page, id: string) {
  return page.locator(`.terminal-session[data-terminal-id="${id}"]`).evaluate((pane, samples) => {
    const rgb = (css: string) => {
      const values = css.match(/[\d.]+/g)?.map(Number)
      if (!values || values.length < 3 || (values.length === 4 && values[3] !== 1)) throw new Error(`Expected opaque rendered color: ${css}`)
      return values.slice(0, 3)
    }
    const luminance = (channels: number[]) => channels.map(channel => {
      const value = channel / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index]!, 0)
    const viewport = pane.querySelector('.xterm-viewport')!
    const background = getComputedStyle(viewport).backgroundColor
    return samples.map(sample => {
      const row = [...pane.querySelectorAll('.xterm-rows > div')].find(row => row.textContent?.trim() === sample)
      if (!row) throw new Error(`Rendered sample is absent: ${sample}`)
      const colors = [...row.querySelectorAll('span')].filter(span => span.textContent?.trim()).map(span => {
        const style = getComputedStyle(span)
        const foreground = style.color
        const bg = style.backgroundColor === 'rgba(0, 0, 0, 0)' ? background : style.backgroundColor
        const a = luminance(rgb(foreground)), b = luminance(rgb(bg))
        return { foreground, background: bg, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) }
      })
      if (!colors.length) throw new Error(`Rendered sample has no text colors: ${sample}`)
      return { sample, colors }
    })
  }, samples)
}

/** Exercise real shell output, both themes and live/persisted preferences without replacing the renderer. */
export function terminalContrastScenario(managed: boolean, executable?: string) {
  test('colored terminal text remains readable across themes, preference changes, reload and restart', async () => {
    test.skip(process.platform === 'win32', 'This journey uses Bash and POSIX shell identity')
    test.setTimeout(managed ? 240000 : 150000)
    let requests = 0
    const f = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
    f.env.SHELL = '/bin/bash'
    const evidence = test.info().outputPath('evidence')
    await mkdir(evidence, { recursive: true })
    const observations: Record<string, unknown> = {}
    let page: Page | undefined
    const settings = () => page!.getByRole('dialog', { name: 'Settings', exact: true })
    const chooseTheme = async (theme: 'Light' | 'Dark') => {
      await page!.getByRole('button', { name: 'Settings', exact: true }).click()
      await settings().getByRole('button', { name: 'General', exact: true }).click()
      await settings().getByRole('button', { name: theme, exact: true }).click()
      await settings().getByRole('button', { name: 'Close', exact: true }).click()
    }
    const chooseContrast = async (value: number | 'default') => {
      await page!.getByRole('button', { name: 'Settings', exact: true }).click()
      await settings().getByRole('button', { name: 'Terminal', exact: true }).click()
      if (value === 'default') await settings().getByRole('button', { name: 'Restore terminal defaults', exact: true }).click()
      else {
        await settings().getByLabel('Minimum text contrast', { exact: true }).fill(String(value))
        await settings().getByRole('button', { name: 'Save terminal settings', exact: true }).click()
      }
      await expect(settings().getByRole('status')).toContainText('Terminal settings saved.')
      await expect(settings().getByLabel('Minimum text contrast', { exact: true })).toHaveValue(String(value === 'default' ? 4.5 : value))
      await settings().getByRole('button', { name: 'Close', exact: true }).click()
    }
    const write = async (id: string, command: string) => page!.evaluate(({ id, command }) => window.rove.terminal.write(id, command + '\n'), { id, command })
    const paint = async (id: string) => {
      await write(id, 'stty -echo; ' + palette)
    }
    const measure = async (id: string, minimum: number, key: string) => {
      // A ready PTY can precede xterm's asynchronous write and DOM paint.
      await expect.poll(async () => {
        const rows = await page!.locator(`.terminal-session[data-terminal-id="${id}"] .xterm-rows > div`).allTextContents()
        return samples.every(sample => rows.some(row => row.trim() === sample))
      }).toBe(true)
      await expect.poll(async () => Math.min(...(await renderedContrast(page!, id)).flatMap(row => row.colors.map(color => color.ratio)))).toBeGreaterThanOrEqual(minimum)
      observations[key] = await renderedContrast(page!, id)
    }
    try {
      page = await f.launch()
      if (managed && !executable) {
        await f.stop(); page = await f.launch()
        expect(await realpath(await f.app.evaluate(({ app }) => app.getAppPath())))
          .toBe(await realpath(join(f.root, 'profile/profiles/desktop/node_modules/@rove/desktop')))
      }
      if (executable) expect(await f.app.evaluate(({ app }) => app.isPackaged)).toBe(true)
      const terminal = page.locator('.terminal-session')
      await expect(terminal).toHaveAttribute('data-phase', 'ready')
      const id = (await terminal.getAttribute('data-terminal-id'))!
      await write(id, 'export ROVE_CONTRAST_STATE=retained; printf "%s:%s" "$$" "$ROVE_CONTRAST_STATE" > before')
      await expect.poll(() => readFile(join(f.root, 'before'), 'utf8').catch(() => '')).toMatch(/^\d+:retained$/)
      const before = await readFile(join(f.root, 'before'), 'utf8')
      await chooseTheme('Light')
      await paint(id)
      await measure(id, 4.5, 'defaultLight')
      await page.screenshot({ path: join(evidence, 'light-readable.png') })
      await chooseContrast(1)
      await expect.poll(async () => (await renderedContrast(page!, id)).find(row => row.sample === 'LIGHT_RGB')!.colors[0]!.foreground).toBe('rgb(238, 238, 238)')
      expect((await renderedContrast(page, id)).find(row => row.sample === 'LIGHT_RGB')!.colors[0]!.ratio).toBeLessThan(2)
      observations.originalColors = await renderedContrast(page, id)
      await page.screenshot({ path: join(evidence, 'original-colors.png') })
      await chooseContrast(7)
      await measure(id, 7, 'higherLight')
      await chooseTheme('Dark')
      await measure(id, 7, 'higherDark')
      await page.screenshot({ path: join(evidence, 'dark-readable.png') })
      await page.reload()
      await waitForNativeStartup(page, 60000)
      await expect(page.locator(`.terminal-session[data-terminal-id="${id}"]`)).toHaveAttribute('data-phase', 'ready')
      await measure(id, 7, 'reloaded')
      await paneAction(page, 'Terminal 1', 'Split right')
      await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      const second = (await page.locator('.terminal-session').evaluateAll(rows => rows.map(row => row.getAttribute('data-terminal-id')!))).find(value => value !== id)!
      await paint(second)
      await measure(second, 7, 'newTerminal')
      await chooseContrast('default')
      await measure(id, 4.5, 'resetFirst')
      await measure(second, 4.5, 'resetSecond')
      await write(id, 'printf "%s:%s" "$$" "$ROVE_CONTRAST_STATE" > after')
      await expect.poll(() => readFile(join(f.root, 'after'), 'utf8').catch(() => '')).toBe(before)
      observations.retainedShell = before
      await chooseContrast(7)
      expect(JSON.parse(await readFile(join(f.root, 'profile/settings.json'), 'utf8'))['rove-terminal'].minimumContrastRatio).toBe(7)
      await f.stop(); page = await f.launch()
      const restarted = page.locator('.terminal-session').first()
      await expect(restarted).toHaveAttribute('data-phase', 'ready')
      const fresh = (await restarted.getAttribute('data-terminal-id'))!
      expect(fresh).not.toBe(id)
      await paint(fresh)
      await measure(fresh, 7, 'restarted')
      expect(requests).toBe(0)
      observations.status = 'passed'
    } catch (error) {
      observations.status = 'failed'; observations.error = String(error)
      if (page && !page.isClosed()) await page.screenshot({ path: join(evidence, 'failure.png') })
      throw error
    } finally {
      try { await writeFile(join(evidence, 'observations.json'), JSON.stringify(observations, null, 2) + '\n') }
      finally { await f.close() }
    }
  })
}
