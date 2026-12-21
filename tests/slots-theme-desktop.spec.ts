import { pluginAction } from './plugin-panel.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const source = `return { inject: ['slots', 'theme'], apply(ctx) {
  ctx.theme.overrideTokens('custom-workspace', {
    '--dsw-alias-brand-primary': { light: '#7c3aed', dark: '#a78bfa' },
    '--dsw-alias-bg-base': { light: '#fffaf5', dark: '#171326' }
  });
  ctx.slots.register({ name: 'rove.terminal.toolbar', id: 'count' }, function Toolbar() {
    const [value, setValue] = React.useState(0);
    return React.createElement('button', { onClick: async () => setValue((await host.call('increment')).value) }, 'Host count ' + value);
  });
  ctx.slots.register({ name: 'rove.sidebar.actions', id: 'shortcut' }, () => React.createElement('span', null, 'Workspace shortcut'));
  ctx.slots.register({ name: 'rove.status', id: 'health' }, () => React.createElement('span', null, 'Services healthy'));
  ctx.slots.register({ name: 'rove.settings', id: 'configuration' }, () => React.createElement('p', null, 'Custom workspace settings'));
  ctx.slots.register({ name: 'rove.workspace', id: 'summary', children: { 'rove.fixture.detail': { kind: 'list', scope: 'root' } } },
    ({ renderSlot }) => React.createElement('section', { 'aria-label': 'Nested plugin content' }, renderSlot('rove.fixture.detail', {})));
  ctx.slots.register({ name: 'rove.fixture.detail', id: 'detail' }, function Detail() {
    const [value, setValue] = React.useState(0);
    return React.createElement('div', { style: { display: 'grid', gap: 12 } },
      React.createElement('p', null, 'Nested service detail'),
      React.createElement('label', null, 'Filter ', React.createElement('input', { 'aria-label': 'Filter details' })),
      React.createElement('label', null, 'Level ', React.createElement('select', { 'aria-label': 'Detail level' },
        React.createElement('option', null, 'All'), React.createElement('option', null, 'Errors'))),
      React.createElement('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
        React.createElement('button', { onClick: async () => setValue((await host.call('increment')).value) }, 'Refresh details ' + value),
        React.createElement('button', { disabled: true }, 'Waiting'),
        React.createElement('button', { className: 'fixture-authored-control', style: { borderRadius: 9, height: 22 } }, 'Authored style')),
      React.createElement('style', null, '.fixture-authored-control { background: #194157; color: #fff; border-radius: 0; }'));
  });
} }`

test('application slots, owned theme overrides and durable appearance work with a live terminal', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-theme-'))
  const inspections = new Map<string, unknown>()
  const discoveredSlots = new Set<string>()
  type Call = { name: string; arguments: Record<string, unknown> }
  let receipt = { pluginId: '', packageId: '' }
  let script: Array<() => Call> = [
    ...['root', 'layout.frame', 'rove.workspace.layout', 'sidebar.settings', 'settings.section', 'settings.general.item'].map(root =>
      () => ({ name: 'cordis_inspect_query', arguments: { platform: 'client', provider: 'Slots', method: 'listSubTree', input: { root } } })),
    () => ({ name: 'cordis_inspect_query', arguments: { platform: 'client', provider: 'Theme', method: 'listTokens', input: {} } }),
    () => ({ name: 'cordis_define', arguments: { plugin: { kind: 'new', idPrefix: 'shell' }, name: 'Workspace companion', purpose: 'Extend application locations with a shared theme',
      code: { host: 'let value = 0; harness.handle("increment", () => ({ value: ++value })); return () => {}', client: source } } }),
    () => ({ name: 'cordis_run', arguments: { ...receipt, mode: 'run' } }),
  ]
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    const last = payload.messages.findLast((message: { role: string }) => message.role === 'tool')?.content
    if (typeof last === 'string') {
      const defined = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(last)
      if (defined) receipt = { pluginId: defined[1]!, packageId: defined[2]! }
      try {
        const data = JSON.parse(last)
        if (data.provider) inspections.set(data.provider, data)
        if (data.provider === 'Slots') for (const tree of data.data.trees) {
          discoveredSlots.add(tree.name)
          for (const child of tree.children) discoveredSlots.add(child.name)
        }
      } catch { /* Definition receipts are plain text. */ }
    }
    const call = script.shift()?.()
    respondCompletion(response, { choices: [{ message: call ? { tool_calls: [{ id: `call-${crypto.randomUUID()}`, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] } : { content: 'Workspace extensions are ready.' } }] })
  })
  let app: ElectronApplication | undefined
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture did not start')
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
      ROVE_WORKSPACE: root, ROVE_MODEL: 'theme-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}` }
    delete env.ELECTRON_RUN_AS_NODE
    const launch = () => electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    app = await launch()
    let page = await app.firstWindow()
    await waitForNativeStartup(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.locator('.xterm')).toBeVisible()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    let settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Light', exact: true }).click()
    await expect(settings.getByRole('button', { name: 'Light', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await settings.getByRole('button', { name: 'Increase font size' }).click()
    await expect.poll(() => page.locator('body').evaluate(body => body.style.getPropertyValue('--dsh-content-font-size'))).toBe('15px')
    await settings.getByRole('button', { name: 'Close' }).click()
    // Observe and use the visible xterm's own PTY, retaining its shell variable
    // across theme updates; opening an unrelated test PTY would miss remounts.
    await page.evaluate(() => {
      const capture = { id: '', data: '' }
      Object.assign(window, { terminalCapture: capture })
      window.rove.terminal.onData(value => { capture.id = value.id; capture.data += value.data })
    })
    await page.locator('.xterm-helper-textarea').pressSequentially('export ROVE_THEME_PROOF=kept; printf "\\160\\164\\171-ready\\n"')
    await page.locator('.xterm-helper-textarea').press('Enter')
    await expect.poll(() => page.evaluate(() => (window as unknown as { terminalCapture: { data: string } }).terminalCapture.data)).toContain('pty-ready')
    const terminalId = await page.evaluate(() => (window as unknown as { terminalCapture: { id: string } }).terminalCapture.id)
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Create a workspace companion in the available application slots with a purple accent')
    await page.getByRole('button', { name: 'Run task' }).click()
    const card = page.getByRole('article', { name: 'Plugin Workspace companion' })
    await pluginAction(page, 'Workspace companion', 'Allow this version only')
    const toolbar = page.getByRole('toolbar', { name: 'Terminal toolbar' })
    await toolbar.getByRole('button', { name: 'Host count 0' }).click()
    await expect(toolbar.getByRole('button', { name: 'Host count 1' })).toBeVisible()
    await expect(page.getByLabel('Sidebar actions')).toContainText('Workspace shortcut')
    await expect(page.getByLabel('Workspace status')).toContainText('Services healthy')
    await expect(page.getByRole('region', { name: 'Nested plugin content' })).toContainText('Nested service detail')
    const detail = page.getByRole('region', { name: 'Nested plugin content' })
    await detail.getByRole('textbox', { name: 'Filter details' }).fill('Keep this filter')
    await detail.getByRole('combobox', { name: 'Detail level' }).selectOption('Errors')
    await detail.getByRole('button', { name: 'Refresh details 0', exact: true }).click()
    await expect(detail.getByRole('button', { name: 'Refresh details 2', exact: true })).toBeVisible()
    await expect(detail.getByRole('button', { name: 'Waiting', exact: true })).toBeDisabled()
    const authored = detail.getByRole('button', { name: 'Authored style', exact: true })
    await expect(authored).toHaveCSS('background-color', 'rgb(25, 65, 87)')
    await expect(authored).toHaveCSS('color', 'rgb(255, 255, 255)')
    await expect(authored).toHaveCSS('border-radius', '9px')
    await expect(authored).toHaveCSS('height', '22px')
    for (const slot of ['rove.workspace', 'rove.terminal.toolbar', 'rove.sidebar.actions', 'rove.status', 'rove.settings', 'settings.general.item']) {
      expect(discoveredSlots.has(slot)).toBe(true)
    }
    expect(JSON.stringify(inspections.get('Theme'))).toContain('--dsw-alias-brand-primary')
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 250, 245)')
    await mkdir(process.env.ROVE_TEST_THEME_ARTIFACTS ?? '.artifacts', { recursive: true })
    await page.screenshot({ path: join(process.env.ROVE_TEST_THEME_ARTIFACTS ?? '.artifacts', 'rove-slots-light.png') })
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(settings.getByLabel('Plugin settings')).toContainText('Custom workspace settings')
    await settings.getByRole('button', { name: 'Dark', exact: true }).click()
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(23, 19, 38)')
    await expect.poll(() => page.locator('body').evaluate(body => body.style.getPropertyValue('--dsw-alias-brand-primary'))).toBe('#a78bfa')
    await expect.poll(async () => JSON.parse(await readFile(join(root, 'profile', 'settings.json'), 'utf8'))['ui-theme']).toEqual({ preference: 'dark', fontSize: 15 })
    await settings.getByRole('button', { name: 'Close' }).click()
    await page.evaluate(id => window.rove.terminal.write(id, 'printf "\\160\\164\\171-%s\\n" "$ROVE_THEME_PROOF"\n'), terminalId)
    await expect.poll(() => page.evaluate(() => (window as unknown as { terminalCapture: { data: string } }).terminalCapture.data)).toContain('pty-kept')
    await expect(detail.getByRole('textbox', { name: 'Filter details' })).toHaveValue('Keep this filter')
    await expect(detail.getByRole('combobox', { name: 'Detail level' })).toHaveValue('Errors')
    await expect(authored).toHaveCSS('background-color', 'rgb(25, 65, 87)')
    await detail.getByRole('button', { name: 'Refresh details 2', exact: true }).click()
    await expect(detail.getByRole('button', { name: 'Refresh details 3', exact: true })).toBeVisible()
    await page.screenshot({ path: join(process.env.ROVE_TEST_THEME_ARTIFACTS ?? '.artifacts', 'rove-slots-dark.png') })
    await pluginAction(page, 'Workspace companion', 'Stop')
    await expect(toolbar).toBeHidden()
    await expect(page.getByText('Services healthy', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Workspace shortcut', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Nested plugin content' })).toHaveCount(0)
    await expect.poll(() => page.locator('body').evaluate(body => body.style.getPropertyValue('--dsw-alias-brand-primary'))).toBe('')
    script = [() => ({ name: 'cordis_inspect_query', arguments: { platform: 'client', provider: 'Slots', method: 'listSubTree', input: { root: 'rove.fixture.detail' } } })]
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Inspect the removed nested slot')
    await page.getByRole('button', { name: 'Run task' }).click()
    await expect.poll(() => JSON.stringify(inspections.get('Slots'))).toContain('"available":false')
    expect(errors).toEqual([])
    await app.close()
    app = await launch()
    page = await app.firstWindow()
    await waitForNativeStartup(page)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await expect(settings.getByRole('button', { name: 'Dark', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => page.locator('body').evaluate(body => body.style.getPropertyValue('--dsh-content-font-size'))).toBe('15px')
    await expect(settings.getByText('Custom workspace settings', { exact: true })).toHaveCount(0)
    await settings.getByRole('button', { name: 'System', exact: true }).click()
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(page.locator('body')).not.toHaveAttribute('data-ds-dark-theme', '')
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('body')).toHaveAttribute('data-ds-dark-theme', '')
    await page.screenshot({ path: join(process.env.ROVE_TEST_THEME_ARTIFACTS ?? '.artifacts', 'rove-appearance.png') })
    await page.keyboard.press('Escape')
    await expect(settings).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeFocused()
  } finally {
    try { await app?.close() } finally {
      server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(root, { recursive: true, force: true })
    }
  }
})
