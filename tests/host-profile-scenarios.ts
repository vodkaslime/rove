import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture, planningReply } from './planning-fixture.js'
import { paneAction, saveWorkspaceLayout } from './workbench-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const providers = [
  ['settings', '@deepseek-ai/dsh-settings-file', 'path: !!js ctx.roveLaunch.settingsPath'],
  ['credentials', 'cordis:rove-credentials', 'path: !!js ctx.roveLaunch.credentialsPath'],
  ['storage-json', '@deepseek-ai/dsh-storage-json', "root: !!js ctx.roveLaunch.dataHome + '/storage'"],
  ['storage-domain', '@deepseek-ai/dsh-storage-domain', 'backend: json'],
  ['session-persistence', '@deepseek-ai/dsh-session-persistence-jsonl', "root: !!js ctx.roveLaunch.dataHome + '/history'"],
  ['session-controller', '@deepseek-ai/dsh-api-session-controller'],
  ['agents', '@deepseek-ai/dsh-agent'],
  ['llm', '@deepseek-ai/dsh-llm'],
]
// Ordinary persisted profile composition using the original providers and
// deployment paths, with every core owner replaced in the same startup.
const alternative = providers.map(([id]) => `- id: ${id}\n  disabled: true\n`).join('') + '- insert:\n' +
  providers.map(([id, name, config]) => `    - id: persisted-${id}\n      name: "${name}"\n${config ? `      config:\n        ${config}\n` : ''}`).join('')

async function inventory(page: Page) {
  return page.evaluate(async () => {
    const rpcId = crypto.randomUUID(), method = 'pluginInventory/list'
    const result = await window.rove.remote.request(rpcId, `/api/${method}`, {
      type: 'client-request', rpcId, method, payload: { args: {} },
    }) as { result: { ok: boolean; value: { entries: Array<{ entryId: string; enabled: boolean; fiberPhase: string | null }> } } }
    if (!result.result.ok) throw new Error(JSON.stringify(result))
    return result.result.value.entries
  })
}

export function hostProfileScenario(managed: boolean) {
  test('persisted replacement of eight Host owners retains conversation, drafts, layouts and explicit model continuation', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-host-profile-'))
    const workspace = join(root, 'workspace'), userData = join(root, 'profile')
    await mkdir(workspace)
    const patch = managed ? join(userData, 'profiles/desktop/cordis.patch.yml') : join(root, 'core.patch.yml')
    if (!managed) await writeFile(patch, '[]\n')
    const model = await planningFixture()
    const env: NodeJS.ProcessEnv = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: workspace,
      ROVE_MODEL: 'host-profile', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: 'host-profile-fixture-key' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_SETTINGS_PATH', 'ROVE_DATA_HOME']) delete env[key]
    if (managed) env.ROVE_RUNTIME_DIR = resolve(process.env.ROVE_TEST_RUNTIME ?? '.desktop-build/runtime')
    else env.ROVE_CONFIG_PATCH = patch
    let app: ElectronApplication | undefined, page: Page, stderr = ''
    let applicationPath = resolve('apps/desktop')
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${userData}`, applicationPath], env, cwd: managed ? root : undefined })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-40000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    }
    const restart = async () => {
      await app!.close(); app = undefined
      if (managed) applicationPath = join(userData, 'profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
    }
    const configure = async (source: string) => {
      if (!managed) { await writeFile(patch, source); await restart(); return }
      const opened = app!.waitForEvent('window')
      await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(row => row.label === 'Rove')!.submenu!.items.find(row => row.label === 'Desktop Plugins…')!.click())
      const manager = await opened
      await manager.getByRole('textbox', { name: 'Core configuration YAML', exact: true }).fill(source)
      await manager.getByRole('button', { name: 'Apply and restart', exact: true }).click()
      await expect(manager.getByRole('region', { name: 'Package operation', exact: true })).toHaveAttribute('data-phase', 'completed', { timeout: 90000 })
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      await manager.close()
      expect(await readFile(patch, 'utf8')).toBe(source)
    }
    const input = () => page.getByRole('textbox', { name: 'Message to agent', exact: true })
    const run = async (prompt: string, reply: string) => {
      model.respond((_body, response) => planningReply(response, reply))
      await input().fill(prompt)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText(reply)
      await expect(page.getByRole('button', { name: 'Stop generating', exact: true })).toHaveCount(0)
    }
    try {
      await launch()
      const session = (await page!.evaluate(() => window.rove.state())).sessionId
      await run('Preserve this conversation across persisted Host composition.', 'Before persisted Host replacement.')
      const terminal = (await page!.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
      await page!.evaluate(id => window.rove.terminal.write(id, "printf 'persisted-profile-proof\\n'\n"), terminal)
      await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('persisted-profile-proof')
      await paneAction(page!, 'Terminal 1', 'Split right')
      await expect(page!.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      await saveWorkspaceLayout(page!)
      await expect(page!.locator('.layout-save-status')).toHaveText('Layout saved')
      await input().fill('Persisted composition draft')
      const verify = async (replaced: boolean, requests: number) => {
        const entries = await inventory(page)
        for (const [id] of providers) {
          expect(entries.find(row => row.entryId === `include:${id}`)?.enabled).toBe(!replaced)
          const owner = entries.find(row => row.entryId === `include:${replaced ? 'persisted-' : ''}${id}`)
          expect(owner?.enabled).toBe(true)
          expect(owner?.fiberPhase).toBe('active')
        }
        expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
        await expect(input()).toHaveText('Persisted composition draft')
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').filter({ hasText: 'Before persisted Host replacement.' })).toHaveCount(1)
        await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
        const current = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
        expect(current).not.toBe(terminal)
        await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, current)).toContain('persisted-profile-proof')
        expect(model.requests.length).toBe(requests)
      }
      await configure(alternative)
      await verify(true, 1)
      await restart()
      await verify(true, 1)
      await run('Continue explicitly under the persisted replacement owners.', 'Persisted Host continuation completed.')
      expect(model.requests.length).toBe(2)
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('Preserve this conversation')
      await input().fill('/plan')
      await page!.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page!.getByRole('button', { name: 'Plan mode on, press to turn off', exact: true })).toBeVisible()
      await page!.getByRole('button', { name: 'Plan mode on, press to turn off', exact: true }).click()
      await input().fill('Persisted composition draft')
      await mkdir('.artifacts/host-profile', { recursive: true })
      await page!.screenshot({ path: `.artifacts/host-profile/${managed ? 'installed' : 'source'}.png` })
      await configure('[]\n')
      await verify(false, 2)
      await restart()
      await verify(false, 2)
      await run('Continue explicitly after restoring the original owners.', 'Original Host composition restored.')
      expect(model.requests.length).toBe(3)
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('Persisted Host continuation completed.')
      await app!.close(); app = undefined
      expect(errors).toEqual([])
      expect(stderr).not.toMatch(/host request pipe is unavailable|Client did not finish closing|rove:terminal:close:|EBADF/)
    } catch (error) { console.error(stderr, errors); throw error }
    finally { try { await app?.close() } finally { await model.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
