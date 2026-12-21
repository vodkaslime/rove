import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('repeated quit requests drain an admitted workspace settings write before exit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-shutdown-desktop-'))
  const settings = join(root, 'profile/settings.json')
  const lock = `${settings}.lock`
  const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: root }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_MODEL', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH']) delete env[key]
  let app: ElectronApplication | undefined
  const errors: string[] = []
  let stderr = ''
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr += chunk })
    const page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await waitForNativeStartup(page)
    await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
    const previous = (await page.evaluate(() => window.rove.state())).sessionId
    const stream = crypto.randomUUID()
    expect(await page.evaluate(id => window.rove.remote.open(id, 'session/control', { args: {} }), stream)).toEqual({ ok: true, value: null })
    // Another writer holds the original lock while the native selection is admitted.
    await writeFile(lock, `${process.pid}\n`, { flag: 'wx' })
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    let selected: string | undefined
    // The original Client keeps displaying the old Session while native
    // creation waits for its remembered-selection write. Observe the created
    // conversation itself, not the native display projection's selection.
    await expect.poll(async () => selected = (await page.evaluate(() => window.rove.sessions.list())).find(session => session.id !== previous)?.id).toBeTruthy()
    const remembered = page.evaluate(id => window.rove.sessions.remember(id), selected!)
    // A subsequent IPC response establishes that the selection request was
    // admitted before quitting, even if the original Client has not selected it.
    await page.evaluate(() => window.rove.state())
    const quit = app.evaluate(({ app }) => new Promise<void>(resolve => {
      app.once('before-quit', () => resolve())
      app.quit(); app.quit()
    }))
    await quit
    // Client streams still belong to the live kernel while its admitted
    // selection write delays shutdown. The carrier must deliver their frames.
    const frame = await page.evaluate(id => window.rove.remote.next(id), stream) as { ok: boolean; value: { done: boolean; value: { type: string } } }
    expect(frame.ok).toBe(true)
    expect(frame.value.done).toBe(false)
    expect(frame.value.value.type).toBe('baseline')
    await page.evaluate(id => window.rove.remote.close(id), stream)
    await rm(lock)
    await remembered
    await app.close(); app = undefined
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    expect(saved['rove-workspaces'].sessions[root]).toBe(selected)
    await expect(readFile(lock, 'utf8')).rejects.toThrow(/ENOENT/)
    expect(errors).toEqual([])
    expect(stderr).not.toMatch(/host request pipe is unavailable|Client did not finish closing/)
  } finally {
    await rm(lock, { force: true })
    await app?.close()
    await rm(root, { recursive: true, force: true })
  }
})
