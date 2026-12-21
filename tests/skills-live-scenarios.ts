import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const skill = (description: string, flags = '', body = 'LIVE_SKILL_BODY') => `---\nname: live-guide\ndescription: ${description}\n${flags}---\n${body}\n`

/** Exercise the original filesystem registry and Remote-driven composer in every app form. */
export function liveSkillScenarios(managed: boolean, executable?: string) {
  test('Skill edits refresh an open menu, invocation policy and recovered conversations', async () => {
    test.setTimeout(managed ? 180000 : 90000)
    const root = await mkdtemp(join(tmpdir(), 'rove-live-skills-'))
    const registry = managed && !executable ? await registryFixture(root) : undefined
    const folder = join(root, '.agents/skills')
    await mkdir(folder, { recursive: true })
    const file = join(folder, 'live-guide.md')
    const requests: unknown[] = []
    const server = createServer(async (request, response) => {
      let body = ''; for await (const chunk of request) body += chunk
      requests.push(JSON.parse(body))
      respondCompletion(response, { choices: [{ message: { content: 'Live instructions received.' } }] })
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const port = (server.address() as { port: number }).port
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'live-skills', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_IMAGE_INPUT', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    let applicationPath = resolve('apps/desktop')
    const errors: string[] = []
    let diagnostics = ''
    const launch = async () => {
      app = await electron.launch({ executablePath: executable ?? require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [applicationPath])],
        chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
      app.process().stderr?.on('data', data => { diagnostics += data })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await waitForNativeStartup(page, 60000)
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      return page
    }
    try {
      let page = await launch()
      let input = page.getByRole('textbox', { name: 'Message to agent' })
      let menu = page.getByRole('listbox', { name: 'Trigger suggestions' })
      await input.fill('/')
      await expect(menu.getByRole('option', { name: /cordis-plugin-development/ })).toBeVisible()
      await writeFile(file, skill('Freshly created instructions'))
      await expect(menu.getByRole('option', { name: /live-guide/ })).toBeVisible({ timeout: 10000 })
      await writeFile(file, skill('Changed without closing the menu', 'disable-model-invocation: true\n', 'UPDATED_LIVE_SKILL_BODY'))
      await expect(menu.getByRole('option', { name: /live-guide/ })).toContainText('Changed without closing the menu')
      await expect(menu.getByRole('option', { name: /live-guide/ })).toContainText('user-only')
      await menu.getByRole('option', { name: /live-guide/ }).scrollIntoViewIfNeeded()
      await expect(menu.getByRole('option', { name: /live-guide/ })).toBeInViewport()
      await mkdir('.artifacts/live-skills', { recursive: true })
      await page.screenshot({ path: `.artifacts/live-skills/menu-${executable ? 'packaged' : managed ? 'installed' : 'source'}.png` })
      await writeFile(file, skill('Hidden from user invocation', 'user-invocable: false\n'))
      await expect(menu.getByRole('option', { name: /live-guide/ })).toHaveCount(0)
      await writeFile(file, skill('Visible again'))
      await expect(menu.getByRole('option', { name: /live-guide/ })).toBeVisible()
      await rm(file)
      await expect(menu.getByRole('option', { name: /live-guide/ })).toHaveCount(0)
      // Changes while the menu is closed must also invalidate its settled catalog.
      await input.fill('Unsent draft')
      await expect(menu).toHaveCount(0)
      await writeFile(file, skill('Ready for explicit invocation', 'disable-model-invocation: true\n', 'FINAL_LIVE_SKILL_BODY'))
      await input.fill('/live')
      await expect(menu.getByRole('option', { name: /live-guide/ })).toBeVisible()
      await input.press('Tab')
      await expect(input).toHaveText('/live-guide ')
      await input.pressSequentially('use the updated instructions')
      await input.press('Enter')
      await expect.poll(() => JSON.stringify(requests)).toContain('FINAL_LIVE_SKILL_BODY')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Live instructions received.')
      const sessionId = await page.evaluate(async () => (await window.rove.state()).sessionId)
      // The original connection reset discards the old page's catalog and listeners.
      await page.reload()
      await waitForNativeStartup(page, 60000)
      input = page.getByRole('textbox', { name: 'Message to agent' })
      menu = page.getByRole('listbox', { name: 'Trigger suggestions' })
      await input.fill('/live')
      await expect(menu.getByRole('option', { name: /live-guide/ })).toBeVisible()
      await rm(file)
      await expect(menu.getByRole('option', { name: /live-guide/ })).toHaveCount(0)
      await input.fill('Remember this draft')
      await app!.close(); app = undefined
      await writeFile(file, skill('Created while the app was closed'))
      page = await launch()
      expect(await page.evaluate(async () => (await window.rove.state()).sessionId)).toBe(sessionId)
      input = page.getByRole('textbox', { name: 'Message to agent' })
      await expect(input).toHaveText('Remember this draft')
      await input.fill('/live')
      await expect(page.getByRole('listbox', { name: 'Trigger suggestions' }).getByRole('option', { name: /live-guide/ })).toContainText('Created while the app was closed')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Live instructions received.')
      expect(requests).toHaveLength(1)
      expect(errors).toEqual([])
    } finally {
      if (test.info().status !== test.info().expectedStatus) console.error(diagnostics, errors)
      try { await app?.close() } finally {
        server.closeAllConnections(); await new Promise<void>(done => server.close(() => done()))
        await registry?.close(); await rm(root, { recursive: true, force: true })
      }
    }
  })
}
