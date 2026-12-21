import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { pluginAction } from './plugin-panel.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('original plugin settings stage, validate, persist and reset, and inventory searches real Host entries with retry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-plugin-settings-desktop-'))
  const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: '', ROVE_OPENED_DOCUMENT: join(root, 'opened-document') }
  delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID
  const opener = join(root, 'bin', 'xdg-open')
  const openerSource = '#!/bin/sh\nprintf \'%s\' "$1" > "$ROVE_OPENED_DOCUMENT"\n'
  if (process.platform === 'linux') {
    await mkdir(join(root, 'bin'))
    await writeFile(opener, openerSource, { mode: 0o755 })
    env.PATH = `${join(root, 'bin')}:${env.PATH}`
  }
  let app: ElectronApplication | undefined
  const launch = () => electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
  const stored = async () => JSON.parse(await readFile(join(root, 'profile', 'settings.json'), 'utf8'))
  const open = async (page: Page) => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
    await dialog.getByRole('button', { name: 'Plugins', exact: true }).click()
    return dialog
  }
  try {
    app = await launch()
    let page = await app.firstWindow()
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    let dialog = await open(page)
    if (process.platform === 'linux') {
      // The OS application launcher is the external boundary; the original
      // settings controller prepares and opens its own real document.
      await dialog.getByRole('button', { name: 'Open configuration file', exact: true }).click()
      await expect.poll(() => readFile(env.ROVE_OPENED_DOCUMENT, 'utf8').catch(() => '')).toBe(join(root, 'profile', 'settings.json'))
      await writeFile(opener, '#!/bin/sh\nexit 1\n')
      await dialog.getByRole('button', { name: 'Open configuration file', exact: true }).click()
      await expect(dialog).toContainText('Could not open configuration file')
      await writeFile(opener, openerSource)
      await dialog.getByRole('button', { name: 'Open configuration file', exact: true }).click()
      await expect(dialog).not.toContainText('Could not open configuration file')
    }
    await expect(dialog.getByRole('tab', { name: 'Plugin configuration', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(dialog.getByRole('button', { name: 'Show settings: Web search', exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Show settings: Subagent', exact: true })).toBeVisible()
    await dialog.getByRole('button', { name: 'Show settings: Shell', exact: true }).click()
    let shell = dialog.locator('li').filter({ has: page.getByRole('button', { name: /settings: Shell$/ }) })
    const timeout = dialog.getByLabel('Command timeout (ms)', { exact: true })
    const defaultTimeout = await timeout.inputValue()
    await timeout.fill('invalid')
    await expect(timeout).toHaveAttribute('aria-invalid', 'true')
    await expect(shell.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
    await timeout.fill('-1')
    await shell.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(shell.getByRole('status')).toContainText('did not accept')
    await expect(timeout).toHaveValue('-1')
    await shell.getByRole('button', { name: 'Discard', exact: true }).click()
    await expect(timeout).toHaveValue(defaultTimeout)
    await dialog.getByLabel('Output cap per stream (bytes)', { exact: true }).fill('64')
    await expect(shell).toContainText('Unsaved')

    await dialog.getByRole('tab', { name: 'Plugin list', exact: true }).click()
    const search = dialog.getByRole('searchbox', { name: 'Search plugins', exact: true })
    await search.fill('bash-sandbox')
    const row = dialog.locator('[data-plugin-entry="include:bash"]')
    await expect(row).toContainText('bash-sandbox')
    await row.getByRole('button').click()
    await expect(row).toContainText('@deepseek-ai/dsh-bash-sandbox')
    await expect(row).toContainText('Running')
    await search.fill('no-such-rove-plugin')
    await expect(dialog).toContainText('No matching plugins.')
    await dialog.getByRole('tab', { name: 'Plugin configuration', exact: true }).click()
    await expect(dialog.getByLabel('Output cap per stream (bytes)', { exact: true })).toHaveValue('64')
    await shell.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Show settings: Shell', exact: true })).toBeVisible()
    await expect.poll(async () => (await stored()).shell.maxOutputBytes).toBe(64)
    await dialog.getByRole('button', { name: 'Show settings: Agent loop', exact: true }).click()
    const loop = dialog.locator('li').filter({ has: page.getByRole('button', { name: /settings: Agent loop$/ }) })
    await dialog.getByLabel('Parallel tool calls', { exact: true }).fill('3')
    await loop.getByRole('button', { name: 'Save', exact: true }).click()
    await expect.poll(async () => (await stored())['agent-loop']?.maxParallelToolCalls).toBe(3)
    await dialog.getByRole('tab', { name: 'Plugin list', exact: true }).click()
    await expect(search).toHaveValue('no-such-rove-plugin')
    await search.fill('')
    await expect(dialog.locator('[data-plugin-scope="preset"]')).toContainText('Workspace')
    await dialog.getByRole('button', { name: 'Global plugins', exact: true }).click()
    await expect(dialog.locator('[data-plugin-entry="include:terminal"]')).toBeVisible()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1000, 680))
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-plugin-inventory.png' })
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeFocused()
    await page.screenshot({ path: '.artifacts/rove-settings-workspace.png' })
    expect(errors).toEqual([])

    await app.close(); app = await launch(); page = await app.firstWindow()
    dialog = await open(page)
    await dialog.getByRole('button', { name: 'Show settings: Shell', exact: true }).click()
    await expect(dialog.getByLabel('Output cap per stream (bytes)', { exact: true })).toHaveValue('64')
    await dialog.getByRole('button', { name: 'Show settings: Agent loop', exact: true }).click()
    await expect(dialog.getByLabel('Parallel tool calls', { exact: true })).toHaveValue('3')
    await page.screenshot({ path: '.artifacts/rove-plugin-configuration.png' })
    shell = dialog.locator('li').filter({ has: page.getByRole('button', { name: /settings: Shell$/ }) })
    await shell.getByRole('button', { name: 'Reset to default', exact: true }).click()
    expect((await stored()).shell.maxOutputBytes).toBe(64)
    await shell.getByRole('button', { name: 'Save', exact: true }).click()
    await expect.poll(async () => (await stored()).shell?.maxOutputBytes).toBeUndefined()

    // Inject one IPC read failure, leaving the original transport in place for
    // every other request and for the original component's Retry action.
    await app.evaluate(({ ipcMain }) => {
      const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers
      const original = handlers.get('rove:remote:request')!
      let fail = true
      ipcMain.removeHandler('rove:remote:request')
      ipcMain.handle('rove:remote:request', (event, id, path, message) => {
        if (fail && message.method === 'pluginInventory/list') {
          fail = false
          throw new Error('Fixture inventory read failure')
        }
        return original(event, id, path, message)
      })
    })
    await dialog.getByRole('tab', { name: 'Plugin list', exact: true }).click()
    await expect(dialog).toContainText('Plugins are temporarily unavailable.')
    await dialog.getByRole('button', { name: 'Retry', exact: true }).click()
    await dialog.getByRole('button', { name: 'Global plugins', exact: true }).click()
    await expect(dialog.locator('[data-plugin-entry="include:agent-loop"]')).toBeVisible()
    await dialog.getByRole('tab', { name: 'Plugin list', exact: true }).focus()
    await page.keyboard.press('ArrowLeft')
    await expect(dialog.getByRole('tab', { name: 'Plugin configuration', exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})

test('a generated Client card joins the original served-namespace settings slot and retracts on stop', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-generated-settings-'))
  let receipt = { pluginId: '', packageId: '' }
  const source = `return { inject: ['slots', 'settingsScope'], apply(ctx) {
    const scope = ctx.settingsScope.bind({ namespace: 'ui-theme' });
    ctx.slots.register({ name: 'settings.plugin.item', key: 'ui-theme' }, () => React.createElement('li', null,
      React.createElement('p', null, 'Generated appearance companion'),
      React.createElement('button', { onClick: () => scope.set('preference', 'dark') }, 'Use dark appearance')));
    ctx.slots.register({ name: 'settings.plugin.item', key: 'not-served' }, () => React.createElement('li', null, 'Unavailable provider card'));
  } }`
  let request = 0
  const server = createServer(async (incoming, response) => {
    let body = ''; for await (const chunk of incoming) body += chunk
    const payload = JSON.parse(body)
    const last = payload.messages.findLast((row: { role: string }) => row.role === 'tool')?.content
    const defined = typeof last === 'string' ? /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(last) : null
    if (defined) receipt = { pluginId: defined[1]!, packageId: defined[2]! }
    const call = request++ === 0 ? { name: 'cordis_define', arguments: { plugin: { kind: 'new', idPrefix: 'config' }, name: 'settings-companion', purpose: 'Contribute a configuration card', code: { client: source } } }
      : request === 2 ? { name: 'cordis_run', arguments: { ...receipt, mode: 'run' } } : undefined
    respondCompletion(response, { choices: [{ message: call ? { tool_calls: [{ id: `settings-${request}`, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] } : { content: 'Configuration card is ready.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Fixture did not listen')
  const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'fixture', ROVE_PROVIDER: 'fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}/v1`, ROVE_API_KEY: 'fixture' }
  delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID
  let app: ElectronApplication | undefined
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Create an appearance settings companion')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    try { await pluginAction(page, 'settings-companion', 'Allow this version only') }
    catch (error) { console.error('Generated settings fixture:', await page.evaluate(() => window.rove.state().then(state => JSON.stringify(state.events.filter(event => event.type === 'agent/action')))), 'requests:', request); throw error }
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
    await dialog.getByRole('button', { name: 'Plugins', exact: true }).click()
    await expect(dialog).toContainText('Generated appearance companion')
    await expect(dialog).not.toContainText('Unavailable provider card')
    await dialog.getByRole('button', { name: 'Use dark appearance', exact: true }).click()
    await expect.poll(async () => JSON.parse(await readFile(join(root, 'profile', 'settings.json'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return '{}'
      throw error
    }))['ui-theme']?.preference).toBe('dark')
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await pluginAction(page, 'settings-companion', 'Stop')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await dialog.getByRole('button', { name: 'Plugins', exact: true }).click()
    await expect(dialog).not.toContainText('Generated appearance companion')
    await expect(dialog.getByRole('button', { name: 'Show settings: Shell', exact: true })).toBeVisible()
  } finally {
    try { await app?.close() } finally {
      server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(root, { recursive: true, force: true })
    }
  }
})
