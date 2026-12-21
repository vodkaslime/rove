import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function agentInstructionsScenario(managed: boolean) {
  test('workspace instructions reach model requests, refresh after a file read, and reconcile on desktop restart', async () => {
    test.setTimeout(120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-desktop-instructions-'))
    const workspace = join(root, 'workspace'), home = join(root, 'home'), nested = join(workspace, 'src')
    await mkdir(join(workspace, '.git'), { recursive: true }); await mkdir(nested); await mkdir(home)
    await writeFile(join(home, 'AGENTS.md'), 'GLOBAL_GUIDANCE: explain your verification.')
    await writeFile(join(workspace, 'AGENTS.md'), 'PROJECT_GUIDANCE: preserve existing user work.')
    await writeFile(join(nested, 'CLAUDE.md'), 'DIRECTORY_GUIDANCE: validate parser inputs.')
    await writeFile(join(nested, 'input.txt'), 'An ordinary workspace file.')
    const patch = join(root, 'instructions.patch.yml')
    await writeFile(patch, JSON.stringify([{ id: 'agent-instructions', config: { dshHome: home, maxBytes: 65536 } }]))
    const requests: Array<{ messages: Array<{ role: string; content: unknown }> }> = []
    let readNext = false
    const server = createServer(async (request, response) => {
      let body = ''; for await (const chunk of request) body += chunk
      requests.push(JSON.parse(body))
      const content = readNext ? { tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: {
        name: 'read', arguments: JSON.stringify({ file_path: join(nested, 'input.txt') }),
      } }] } : { content: 'I have received the applicable workspace guidance.' }
      readNext = false
      respondCompletion(response, { choices: [{ message: content }] })
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Model fixture did not start')
    let app: ElectronApplication | undefined
    let stderr = ''
    try {
      const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: 'instructions',
        ROVE_PROVIDER: 'fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}`, ROVE_API_KEY: '', ROVE_CONFIG_PATCH: patch }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV']) delete env[key]
      if (managed) env.ROVE_RUNTIME_DIR = process.env.ROVE_TEST_RUNTIME ?? resolve('.desktop-build/runtime')
      const launch = async () => {
        app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
        app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
        const page = await app.firstWindow()
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
        return page
      }
      const send = async (page: Page, text: string) => {
        const before = requests.length
        await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill(text)
        await page.getByRole('button', { name: 'Run task', exact: true }).click()
        await expect.poll(() => requests.length).toBeGreaterThan(before)
        await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      }
      let page = await launch()
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      await send(page, 'Read the project guidance before we begin.')
      expect(JSON.stringify(requests.at(-1)!.messages)).toContain('GLOBAL_GUIDANCE')
      expect(JSON.stringify(requests.at(-1)!.messages)).toContain('PROJECT_GUIDANCE')
      expect(JSON.stringify(requests.at(-1)!.messages)).not.toContain('DIRECTORY_GUIDANCE')
      readNext = true
      await send(page, 'Read src/input.txt and follow its directory conventions.')
      expect(JSON.stringify(requests.at(-1)!.messages)).toContain('DIRECTORY_GUIDANCE')
      expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(terminal)
      await writeFile(join(workspace, 'AGENTS.md'), 'RESTARTED_GUIDANCE: keep reviewable changes.')
      await app!.close(); app = undefined
      page = await launch()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
      await send(page, 'Continue with the updated project guidance.')
      expect(JSON.stringify(requests.at(-1)!.messages)).toContain('RESTARTED_GUIDANCE')
      await expect(page.getByText('I have received the applicable workspace guidance.', { exact: true }).last()).toBeVisible()
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-agent-instructions${managed ? '-managed' : ''}.png` })
    } catch (error) { console.error(stderr); throw error }
    finally {
      try { await app?.close() }
      finally { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); await rm(root, { recursive: true, force: true }) }
    }
  })
}
