import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { hooksFixture } from './hooks-fixture.js'
import { planningFixture, planningReply } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function hookScenarios(managed: boolean) {
  for (const dialect of ['codex', 'claude-code'] as const) {
    test(`${dialect} hooks gate desktop tools, preserve context and recover canonical history`, async () => {
      test.setTimeout(managed ? 180000 : 90000)
      const root = await mkdtemp(join(tmpdir(), 'rove-hooks-desktop-'))
      const hook = await hooksFixture(root, dialect, { shippedExample: true, rules: {
        UserPromptSubmit: { context: 'DESKTOP_HOOK_CONTEXT' },
        PreToolUse: { decision: 'deny', reason: 'Hook policy refused this file change.' },
      } })
      const model = await planningFixture()
      const registry = managed ? await registryFixture(root) : undefined
      const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'hooks', ROVE_BASE_URL: model.endpoint, ROVE_CONFIG_PATCH: hook.patch }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_API_KEY']) delete env[key]
      if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
      let app: ElectronApplication | undefined
      let diagnostics = ''
      const errors: string[] = []
      const launch = async () => {
        app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
        app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-20000) })
        const page = await app.firstWindow()
        page.on('pageerror', error => errors.push(error.message))
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
        await normalTranscript(page)
        return page
      }
      const write = async (page: Page, name: string) => {
        model.call('write', { file_path: name, content: `Content for ${name}` })
        await page.getByRole('textbox', { name: 'Message to agent' }).fill(`Write ${name}.`)
        await page.getByRole('button', { name: 'Run task', exact: true }).click()
      }
      const idle = async (page: Page) => expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
      const missing = async (name: string) => expect(readFile(join(root, name))).rejects.toMatchObject({ code: 'ENOENT' })
      try {
        let page = await launch()
        const id = (await page.evaluate(() => window.rove.state())).sessionId
        const terminal = (await page.evaluate(() => window.rove.terminal.list()))[0]!.id
        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
        await settings.getByRole('button', { name: 'Plugins', exact: true }).click()
        await settings.getByRole('tab', { name: 'Plugin list', exact: true }).click()
        await settings.getByRole('searchbox', { name: 'Search plugins', exact: true }).fill(`hooks-${dialect}`)
        const provider = settings.locator(`[data-plugin-entry="include:${dialect}-hooks"]`)
        await expect(provider).toBeVisible()
        await provider.getByRole('button').click()
        await expect(provider).toContainText('Running')
        await settings.getByRole('button', { name: 'Close', exact: true }).click()

        await write(page, 'refused.txt')
        await expect(page.getByLabel('Task history')).toContainText('Hook policy refused this file change.')
        await idle(page)
        await missing('refused.txt')
        expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('DESKTOP_HOOK_CONTEXT')
        await hook.rules({ PostToolUse: { context: 'DESKTOP_HOOK_RESULT_CONTEXT' } })
        await write(page, 'allowed.txt')
        await expect.poll(() => readFile(join(root, 'allowed.txt'), 'utf8').catch(() => '')).toBe('Content for allowed.txt')
        await expect.poll(() => JSON.stringify(model.requests.at(-1)!.messages)).toContain('DESKTOP_HOOK_RESULT_CONTEXT')
        await idle(page)
        expect((await page.evaluate(() => window.rove.terminal.list()))[0]!.id).toBe(terminal)
        await mkdir('.artifacts', { recursive: true })
        await page.screenshot({ path: `.artifacts/rove-hooks-${dialect}${managed ? '-managed' : ''}.png` })

        if (dialect === 'claude-code') {
          await hook.rules({ PreToolUse: { decision: 'ask', reason: 'Review the hook-requested file change.' } })
          await write(page, 'approved.txt')
          await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toBeVisible()
          await page.screenshot({ path: `.artifacts/rove-hooks-approval${managed ? '-managed' : ''}.png` })
          await page.getByRole('button', { name: 'Allow once', exact: true }).click()
          await expect.poll(() => readFile(join(root, 'approved.txt'), 'utf8').catch(() => '')).toBe('Content for approved.txt')
          await idle(page)
          await write(page, 'rejected.txt')
          await page.getByRole('button', { name: 'Reject', exact: true }).click()
          await idle(page)
          await missing('rejected.txt')
        }
        await hook.rules({ PreToolUse: { hold: true } })
        await write(page, 'cancelled.txt')
        await expect.poll(async () => (await hook.records()).some(row => row.phase === 'holding')).toBe(true)
        await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
        await idle(page)
        await missing('cancelled.txt')

        await app!.close(); app = undefined
        const before = await hook.records()
        env.ROVE_SESSION_ID = id
        delete env.ROVE_CONFIG_PATCH
        page = await launch()
        expect(await hook.records()).toEqual(before)
        await expect(page.getByLabel('Task history')).toContainText('Hook policy refused this file change.')
        model.respond((_body, response) => planningReply(response, 'Recovered the hook context without running hook commands.'))
        await page.getByRole('textbox', { name: 'Message to agent' }).fill('Continue from the saved hook context.')
        await page.getByRole('button', { name: 'Run task', exact: true }).click()
        await expect(page.getByLabel('Task history')).toContainText('Recovered the hook context without running hook commands.')
        await idle(page)
        expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('DESKTOP_HOOK_RESULT_CONTEXT')
        expect(await hook.records()).toEqual(before)
        expect(errors).toEqual([])
      } catch (error) { console.error(diagnostics); throw error }
      finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
    })
  }
}
