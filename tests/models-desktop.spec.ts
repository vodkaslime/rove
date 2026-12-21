import { revealProfileSection } from './workbench-actions.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { respondCompletion } from './model-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
async function fixture(extraArgs: string[] = []) {
  const root = await mkdtemp(join(tmpdir(), 'rove-models-desktop-'))
  const requests: Array<{ body: any; authorization?: string }> = []
  let mode: 'ok' | 'denied' | 'wait' = 'ok'
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push({ body: JSON.parse(body), authorization: request.headers.authorization })
    if (mode === 'wait') return
    if (mode === 'denied') { response.writeHead(401, { 'content-type': 'application/json' }); response.end(JSON.stringify({ error: { message: `Invalid ${request.headers.authorization}` } })); return }
    respondCompletion(response, { choices: [{ message: { content: 'Model configuration works.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Fixture did not start')
  const endpoint = `http://127.0.0.1:${address.port}`
  const env = { ...process.env, ROVE_WORKSPACE: root }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'FORCE_COLOR', 'ROVE_MODEL', 'ROVE_API_KEY', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_SESSION_ID']) delete env[key]
  let app: ElectronApplication | undefined
  let hostLog = ''
  return { root, endpoint, requests, setMode(value: typeof mode) { mode = value },
    async launch() {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', ...extraArgs, `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env, timeout: 15000 })
      app.process().stderr?.on('data', chunk => { hostLog += chunk.toString() })
      const page = await app.firstWindow()
      await waitForNativeStartup(page)
      await expect(page.getByRole('heading', { name: 'Workspace control' })).toBeVisible()
      return page
    },
    async stop() { await app?.close(); app = undefined },
    async close() {
      await app?.close()
      server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(root, { recursive: true, force: true })
    },
    log: () => hostLog,
  }
}

test('saved model profiles switch, survive restart, test without a conversation, and delete from the desktop', async () => {
  const f = await fixture()
  try {
    let page = await f.launch()
    await expect(page.getByText('Connect a model', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
    let dialog = page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
    await dialog.getByLabel('Profile name', { exact: true }).fill('Local development')
    await dialog.getByPlaceholder('Model', { exact: true }).fill('local-fixture')
    await dialog.getByPlaceholder('Endpoint', { exact: true }).fill(f.endpoint)
    await revealProfileSection(dialog, 'options')
    await dialog.getByLabel('Context window (tokens)', { exact: true }).fill('65536')
    await dialog.getByLabel('Maximum output tokens', { exact: true }).fill('4096')
    const eventsBefore = await page.evaluate(async () => (await window.rove.state()).events)
    await dialog.getByRole('button', { name: 'Test connection' }).click()
    await expect(dialog.getByText(/Model responded in/)).toBeVisible()
    expect(f.requests[0]?.body.tools ?? []).toHaveLength(0)
    expect(await page.evaluate(async () => (await window.rove.state()).events)).toEqual(eventsBefore)
    await dialog.getByRole('button', { name: 'Save and use' }).click()
    await expect(dialog.getByLabel('Default model profile')).toContainText('local-fixture')
    await expect(dialog.getByRole('button', { name: 'Use Local development', exact: true })).toBeVisible()
    await dialog.getByRole('button', { name: 'New profile', exact: true }).click()
    await dialog.getByLabel('Profile name', { exact: true }).fill('Second model')
    await dialog.getByPlaceholder('Model', { exact: true }).fill('second-fixture')
    await dialog.getByPlaceholder('Endpoint', { exact: true }).fill(f.endpoint)
    await dialog.getByRole('button', { name: 'Save profile', exact: true }).click()
    await expect(dialog.getByText('Profile saved. It is available in the conversation model menu.')).toBeVisible()
    await dialog.getByRole('button', { name: 'Use Second model', exact: true }).click()
    await expect(dialog.getByLabel('Default model profile')).toContainText('second-fixture')
    await dialog.getByRole('button', { name: 'Use Local development', exact: true }).click()
    await expect(dialog.getByLabel('Default model profile')).toContainText('local-fixture')
    await dialog.getByRole('button', { name: 'Close saved profiles' }).click()
    await expect(page.getByRole('button', { name: 'Saved profiles', exact: true })).toBeFocused()
    await f.stop()
    page = await f.launch()
    await expect(page.locator('.model-status')).toHaveText('Models connected')
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Verify the saved model.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText('Model configuration works.')
    expect(f.requests.at(-1)?.body.model).toBe('local-fixture')
    expect(f.requests.at(-1)?.body.max_completion_tokens).toBe(4096)
    expect(f.requests.at(-1)?.authorization).toBe('Bearer rove-local')
    await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
    await expect(dialog.getByLabel('Profile name', { exact: true })).toHaveValue('Local development')
    await expect(dialog.getByLabel('Context window (tokens)', { exact: true })).toHaveValue('65536')
    await expect(dialog.getByLabel('Maximum output tokens', { exact: true })).toHaveValue('4096')
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-model-profiles.png' })
    await dialog.getByRole('button', { name: 'Close saved profiles' }).click()
    f.setMode('wait')
    const beforeWaiting = f.requests.length
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Wait for a model response.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => f.requests.length).toBe(beforeWaiting + 1)
    await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
    await expect(dialog.getByRole('button', { name: 'Use Second model', exact: true })).toBeDisabled()
    const refusal = await page.evaluate(async () => {
      const state = await window.rove.model.profiles()
      const second = state.profiles.find(profile => profile.name === 'Second model')!
      try { await window.rove.model.select(second.id, state.revision); return 'changed' }
      catch (error) { return String(error) }
    })
    expect(refusal).toContain('Wait for all running tasks')
    await dialog.getByRole('button', { name: 'Close saved profiles' }).click()
    await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
    await expect(page.locator('.agent-status')).toContainText('Cancelled')
    f.setMode('ok')
    await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
    await revealProfileSection(dialog, 'actions')
    await dialog.getByRole('button', { name: 'Delete profile', exact: true }).click()
    await dialog.getByRole('button', { name: 'Delete Local development', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Use Local development', exact: true })).toHaveCount(0)
    await expect(dialog.getByLabel('Default model profile')).toContainText('No default saved profile')
    const saved = JSON.parse(await readFile(join(f.root, 'profile', 'settings.json'), 'utf8'))
    expect(Object.values(saved['rove-models'].profiles)).toHaveLength(1)
  } catch (error) { console.error(f.log()); throw error } finally { await f.close() }
})

test('unavailable secure storage keeps keys in memory; failed and cancelled connection checks remain actionable', async () => {
  test.skip(process.platform !== 'linux', 'The basic-text backend is a Linux-only fallback')
  const f = await fixture(['--password-store=basic'])
  const key = 'desktop-memory-only-fixture-key'
  try {
    let page = await f.launch()
    await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
    await dialog.getByLabel('Profile name', { exact: true }).fill('Temporary key')
    await dialog.getByPlaceholder('Model', { exact: true }).fill('auth-fixture')
    await dialog.getByPlaceholder('Endpoint', { exact: true }).fill(f.endpoint)
    await dialog.getByLabel('API key', { exact: true }).fill(key)
    await expect(dialog.getByText(/System credential storage is unavailable/)).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Save and use' })).toBeDisabled()
    f.setMode('denied')
    await dialog.getByRole('button', { name: 'Test connection' }).click()
    await expect(dialog.getByText(/Authentication failed/)).toBeVisible()
    expect(f.requests.at(-1)?.authorization).toBe(`Bearer ${key}`)
    f.setMode('wait')
    const count = f.requests.length
    await dialog.getByRole('button', { name: 'Test connection' }).click()
    await expect.poll(() => f.requests.length).toBe(count + 1)
    await dialog.getByRole('button', { name: 'Cancel test' }).click()
    await expect(dialog.getByText('Connection test cancelled.')).toBeVisible()
    f.setMode('ok')
    await revealProfileSection(dialog, 'actions')
    await dialog.getByRole('button', { name: 'Use for this session' }).click()
    await expect(dialog).not.toBeVisible()
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Use the temporary key.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText('Model configuration works.')
    expect(f.requests.at(-1)?.authorization).toBe(`Bearer ${key}`)
    expect(JSON.stringify(await page.evaluate(async () => ({ state: await window.rove.state(), profiles: await window.rove.model.profiles() })))).not.toContain(key)
    await expect(readFile(join(f.root, 'profile', 'credentials.json'))).rejects.toMatchObject({ code: 'ENOENT' })
    await f.stop()
    page = await f.launch()
    await expect(page.locator('.model-status')).toHaveText('not configured')
  } catch (error) { console.error(f.log()); throw error } finally { await f.close() }
})

test('native OS encryption preserves a saved key across real Electron restarts without returning it to the renderer', async () => {
  const f = await fixture()
  const key = 'desktop-native-encrypted-fixture-key'
  try {
    let page = await f.launch()
    const storage = await page.evaluate(async () => (await window.rove.model.profiles()).storage)
    test.skip(!storage.available, `A secure OS backend is unavailable here (${storage.backend}); fallback refusal is covered separately`)
    await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
    let dialog = page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
    await dialog.getByLabel('Profile name', { exact: true }).fill('Encrypted provider')
    await dialog.getByPlaceholder('Model', { exact: true }).fill('encrypted-fixture')
    await dialog.getByPlaceholder('Endpoint', { exact: true }).fill(f.endpoint)
    await dialog.getByLabel('API key', { exact: true }).fill(key)
    await dialog.getByRole('button', { name: 'Save and use' }).click()
    await expect(dialog.getByText('Profile saved and selected for this conversation and new conversations. Other conversations keep their models.')).toBeVisible()
    await expect(dialog.getByLabel('API key', { exact: true })).toHaveValue('')
    expect(await readFile(join(f.root, 'profile', 'credentials.json'), 'utf8')).not.toContain(key)
    expect(await readFile(join(f.root, 'profile', 'settings.json'), 'utf8')).not.toContain(key)
    await f.stop()
    page = await f.launch()
    await expect(page.locator('.model-status')).toHaveText('Models connected')
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Use the saved key after restart.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText('Model configuration works.')
    expect(f.requests.at(-1)?.authorization).toBe(`Bearer ${key}`)
    expect(JSON.stringify(await page.evaluate(async () => ({ state: await window.rove.state(), models: await window.rove.model.profiles() })))).not.toContain(key)
    await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
    await expect(dialog.getByLabel('API key', { exact: true })).toHaveValue('')
    await revealProfileSection(dialog, 'actions')
    await dialog.getByRole('button', { name: 'Delete profile', exact: true }).click()
    await dialog.getByRole('button', { name: 'Delete Encrypted provider', exact: true }).click()
    await expect(dialog.getByText('Profile and saved key removed.')).toBeVisible()
    const envelope = JSON.parse(await readFile(join(f.root, 'profile', 'credentials.json'), 'utf8'))
    expect(envelope.refs).toHaveLength(0)
  } catch (error) { console.error(f.log()); throw error } finally { await f.close() }
})
