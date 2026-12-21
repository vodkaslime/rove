import { test, expect, type Page, type Locator } from '@playwright/test'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { respondCompletion } from './model-fixture.js'
import { normalTranscript } from './conversation.js'
import { pluginAction, pluginRow } from './plugin-panel.js'
import { waitForNativeStartup } from './native-startup.js'

const companion = `return { inject: ['slots', 'theme'], apply(ctx) {
  ctx.effect(() => ctx.theme.register({ id: 'status-fixture', colorScheme: 'light', tokens: { '--dsw-alias-state-success-primary': '#115e59' } }));
  ctx.slots.register({ name: 'rove.terminal.toolbar', id: 'status-theme' }, function StatusTheme() {
    const remove = React.useRef(() => {});
    return React.createElement('div', null,
      React.createElement('button', { onClick: () => ctx.theme.setTheme('status-fixture') }, 'Use custom status theme'),
      React.createElement('button', { onClick: () => { remove.current(); remove.current = ctx.theme.overrideTokens('status-proof', {
        '--dsw-alias-state-success-primary': { light: '#312e81', dark: '#c4b5fd' }
      }); } }, 'Override status color'),
      React.createElement('button', { onClick: () => remove.current() }, 'Remove status override'));
  });
} }`

async function colors(locator: Locator) {
  await expect(locator).toBeVisible()
  return locator.evaluate(element => {
    const rgba = (value: string) => {
      const values = value.match(/[\d.]+/g)!.map(Number)
      return [values[0]!, values[1]!, values[2]!, values[3] ?? 1]
    }
    const over = (front: number[], back: number[]) => front.slice(0, 3).map((n, i) => n * front[3]! + back[i]! * (1 - front[3]!))
    const backgrounds: string[] = []
    for (let parent: Element | null = element; parent; parent = parent.parentElement) backgrounds.unshift(getComputedStyle(parent).backgroundColor)
    const background = backgrounds.reduce((back, value) => over(rgba(value), back), [255, 255, 255])
    const style = getComputedStyle(element), foreground = over(rgba(style.color), background)
    const luminance = (values: number[]) => values.map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)
      .reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i]!, 0)
    const a = luminance(foreground), b = luminance(background)
    return { text: element.textContent, foreground, background, fontSize: style.fontSize,
      ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) }
  })
}

export function pluginStatusScenario(managed: boolean, executable?: string) {
test('original plugin statuses remain readable through activation, failure, theme overrides, disposal and page reconnection', async () => {
  const expectedVersion = (JSON.parse(await readFile(resolve('package.json'), 'utf8')) as { version: string }).version
  test.setTimeout(managed ? 300000 : 180000)
  type Call = { name: string; arguments: object }
  let script: Call[] = [], modelRequests = 0
  const f = await attachmentFixture(managed, (body, response) => {
    const tools = (body as typeof body & { tools?: unknown[] }).tools
    const call = tools?.length ? (modelRequests++, script.shift()) : undefined
    respondCompletion(response, { choices: [{ message: call
      ? { tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] }
      : { content: 'Status operation finished.' } }] })
  }, executable)
  let page: Page | undefined
  const observations: unknown[] = [], launches: unknown[] = []
  const output = test.info().outputPath('evidence')
  const terminalText = async (id: string) => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)
  const closePanel = async () => {
    const badge = page!.getByRole('button', { name: 'Cordis plugins', exact: true })
    if (await badge.evaluateAll(elements => elements.some(element => element.getAttribute('aria-expanded') === 'true'))) await badge.click()
  }
  const chooseTheme = async (name: 'Light' | 'Dark') => {
    await closePanel()
    await page!.getByRole('button', { name: 'Settings', exact: true }).click()
    const dialog = page!.getByRole('dialog', { name: 'Settings', exact: true })
    await dialog.getByRole('button', { name, exact: true }).click()
    await expect(dialog.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true')
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  }
  const ask = async (call: Call) => {
    await closePanel()
    await expect.poll(async () => (await page!.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
    script = [call]
    await page!.getByRole('textbox', { name: 'Message to agent', exact: true }).fill(`Exercise ${call.name}`)
    await page!.getByRole('button', { name: 'Run task', exact: true }).click()
  }
  const define = async (name: string, code: { host: string; client?: string }) => {
    await ask({ name: 'cordis_define', arguments: { plugin: { kind: 'new', idPrefix: 'status' }, name, purpose: 'Exercise original plugin status presentation', code } })
    await expect.poll(async () => (await page!.evaluate(() => window.rove.state())).plugins.some(row => row.name === name)).toBe(true)
    const row = (await page!.evaluate(() => window.rove.state())).plugins.find(row => row.name === name)!
    return { pluginId: row.pluginId, packageId: row.packages.at(-1)!.packageId }
  }
  const measure = async (name: string, id: string, status: string, phase: string, card: boolean) => {
    for (const mode of ['Light', 'Dark'] as const) {
      await chooseTheme(mode)
      const row = await pluginRow(page!, name)
      await expect(row).toHaveAttribute('data-cordis-status', status)
      const badge = await colors(row.locator('span[class$="_rowStatus"]'))
      expect(badge.ratio).toBeGreaterThanOrEqual(4.5)
      observations.push({ phase, mode, surface: 'panel', ...badge })
      await page!.screenshot({ path: join(output, `${phase}-${mode}-panel.png`) })
      await closePanel()
      if (card) {
        const result = page!.locator(`[data-tool="cordis_run"][data-cordis-plugin-id="${id}"]`).last()
        await result.scrollIntoViewIfNeeded()
        await expect(result).toHaveAttribute('data-cordis-status', status)
        const label = await colors(result.locator('span[class$="_status"]'))
        expect(label.ratio).toBeGreaterThanOrEqual(4.5)
        observations.push({ phase, mode, surface: 'card', ...label })
        await page!.screenshot({ path: join(output, `${phase}-${mode}-card.png`) })
      }
    }
  }
  const receipt = async () => {
    const value = await f.app.evaluate(({ app }) => ({ application: app.getAppPath(), version: app.getVersion(), executable: process.execPath, packaged: app.isPackaged }))
    expect(value.version).toBe(expectedVersion)
    if (!managed) expect(await realpath(value.application)).toBe(await realpath(resolve(process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop')))
    if (executable) expect(value.packaged).toBe(true)
    if (managed && !executable) expect(await realpath(value.application)).toBe(await realpath(join(f.root, 'profile/profiles/desktop/node_modules/@rove/desktop')))
    launches.push(value)
  }
  try {
    await mkdir(output, { recursive: true })
    page = await f.launch()
    if (managed && !executable) { await f.stop(); page = await f.launch() }
    await receipt()
    await normalTranscript(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminal = (await page.evaluate(() => window.rove.terminal.list()))[0]!
    await page.evaluate(id => window.rove.terminal.write(id, "export ROVE_STATUS_ALIVE=retained; printf 'STATUS_READY\\n'\n"), terminal.id)
    await expect.poll(() => terminalText(terminal.id)).toContain('STATUS_READY')
    const name = 'Status companion', defined = await define(name, { host: 'return () => {}', client: companion })
    await measure(name, defined.pluginId, 'idle', 'defined', false)
    await ask({ name: 'cordis_run', arguments: { ...defined, mode: 'run' } })
    // The original panel opens when approval arrives. Wait for that transition
    // before any manual toggle can race it and close the pending controls.
    await expect(page.getByRole('button', { name: 'Cordis plugins', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator(`[data-cordis-panel] [data-cordis-row="${defined.pluginId}"]`)).toHaveAttribute('data-cordis-status', 'awaiting-approval')
    await measure(name, defined.pluginId, 'awaiting-approval', 'approval', true)
    await pluginAction(page, name, 'Allow this version only')
    await expect(page.getByRole('button', { name: 'Use custom status theme', exact: true })).toBeVisible()
    await measure(name, defined.pluginId, 'running', 'running', true)
    await chooseTheme('Light')
    const result = () => page!.locator(`[data-tool="cordis_run"][data-cordis-plugin-id="${defined.pluginId}"]`).last().locator('span[class$="_status"]')
    await page.getByRole('button', { name: 'Use custom status theme', exact: true }).click()
    await expect(result()).toHaveCSS('color', 'rgb(17, 94, 89)')
    await page.getByRole('button', { name: 'Override status color', exact: true }).click()
    await expect(result()).toHaveCSS('color', 'rgb(49, 46, 129)')
    await chooseTheme('Dark')
    await expect(result()).toHaveCSS('color', 'rgb(196, 181, 253)')
    await page.getByRole('button', { name: 'Remove status override', exact: true }).click()
    await expect(result()).toHaveCSS('color', 'rgb(34, 197, 94)')
    await page.getByRole('button', { name: 'Use custom status theme', exact: true }).click()
    await expect(result()).toHaveCSS('color', 'rgb(17, 94, 89)')
    await page.getByRole('button', { name: 'Override status color', exact: true }).click()
    await expect(result()).toHaveCSS('color', 'rgb(49, 46, 129)')
    await pluginAction(page, name, 'Stop')
    await expect(page.getByRole('button', { name: 'Override status color', exact: true })).toHaveCount(0)
    await expect.poll(() => page!.locator('body').evaluate(body => body.style.getPropertyValue('--dsw-alias-state-success-primary'))).toBe('')
    await measure(name, defined.pluginId, 'idle', 'stopped', true)
    const failedName = 'Status failure', failed = await define(failedName, { host: 'throw new Error("Status fixture activation failure")' })
    await ask({ name: 'cordis_run', arguments: { ...failed, mode: 'run' } })
    await expect(await pluginRow(page, failedName)).toHaveAttribute('data-cordis-status', 'failed')
    await measure(failedName, failed.pluginId, 'failed', 'failed', true)
    await closePanel()
    await expect.poll(async () => (await page!.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
    const beforeReload = modelRequests
    await page.reload(); await waitForNativeStartup(page, 60000)
    await receipt()
    await measure(failedName, failed.pluginId, 'failed', 'reconnected-failure', true)
    expect(modelRequests).toBe(beforeReload)
    expect((await page.evaluate(() => window.rove.terminal.list()))[0]!.id).toBe(terminal.id)
    await page.evaluate(id => window.rove.terminal.write(id, 'printf "STATUS:%s\\n" "$ROVE_STATUS_ALIVE"\n'), terminal.id)
    await expect.poll(() => terminalText(terminal.id)).toContain('STATUS:retained')
  } catch (error) {
    if (page) await page.screenshot({ path: join(output, 'failure.png') })
    throw error
  } finally {
    await writeFile(join(output, 'measurements.json'), JSON.stringify({ observations, launches }, null, 2))
    await f.close()
  }
})
}
