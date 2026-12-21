import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { seedSearchHistory } from './session-search-fixture.js'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'
import { expandTool, normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function historyToolsScenario(managed: boolean) {
  test('the desktop Agent searches prior work, reads the exact event, and reopens original result cards after restart', async () => {
    test.setTimeout(120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-history-tools-desktop-'))
    const workspace = join(root, 'workspace')
    await mkdir(workspace)
    const records = await seedSearchHistory(workspace)
    const model = await planningFixture()
    let stage = 0
    model.respond((body, response) => {
      if (stage++ === 0) planningTool(response, 'session_search', { query: 'cobalt constellation' })
      else if (stage === 2) {
        const output = String(body.messages.findLast(message => message.role === 'tool')?.content)
        const match = /Best match: seq (\d+)/.exec(output)
        if (!match) { planningReply(response, 'History search did not return an event.'); return }
        planningTool(response, 'session_event_read', { session_id: records[0]!.id, seq: Number(match[1]) })
      } else planningReply(response, 'The earlier release discussion recorded the cobalt constellation.')
    })
    let app: ElectronApplication | undefined
    let stderr = ''
    try {
      const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: 'history-tools',
        ROVE_PROVIDER: 'fixture', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'FORCE_COLOR', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
      if (managed) env.ROVE_RUNTIME_DIR = process.env.ROVE_TEST_RUNTIME ?? resolve('.desktop-build/runtime')
      const launch = async () => {
        app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
        app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
        const page = await app.firstWindow()
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
        return page
      }
      let page = await launch()
      await normalTranscript(page)
      const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Find and read the release decision from our earlier conversation.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.getByText('The earlier release discussion recorded the cobalt constellation.', { exact: true })).toBeVisible()
      await expect(page.locator('[data-tool="session_search"]')).toHaveAttribute('data-state', 'ok')
      await expect(page.locator('[data-tool="session_search"]')).toContainText('session_search · cobalt constellation')
      await expect(page.locator('[data-tool="session_event_read"]')).toHaveAttribute('data-state', 'ok')
      const output = model.requests.at(-1)!.messages.findLast(message => message.role === 'tool')?.content
      expect(String(output)).toContain('Remember the cobalt constellation for later.')
      expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(terminal)
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      const count = model.requests.length
      await app!.close(); app = undefined
      page = await launch()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
      await expect(page.locator('[data-tool="session_search"]')).toHaveAttribute('data-state', 'ok')
      await expect(page.locator('[data-tool="session_event_read"]')).toHaveAttribute('data-state', 'ok')
      expect(model.requests.length).toBe(count)
      await expandTool(page.locator('[data-tool="session_event_read"]'))
      await expect(page.locator('[data-tool="session_event_read"]')).toContainText('Remember the cobalt constellation for later.')
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-history-tools${managed ? '-managed' : ''}.png` })
    } catch (error) { console.error(stderr); throw error }
    finally { try { await app?.close() } finally { await model.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
