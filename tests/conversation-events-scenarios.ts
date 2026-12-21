import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { seedConversationEvents } from '../packages/runtime/test/conversation-events-fixture.js'
import { seedSearchChildren } from './session-search-fixture.js'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function conversationEventsScenario(managed: boolean, executable?: string) {
  test('complete event search pages cold histories, inspects exact events and cancels original reads without disturbing work', async () => {
    test.setTimeout(managed ? 240000 : 180000)
    const root = await mkdtemp(join(tmpdir(), 'rove-event-search-desktop-')), workspace = join(root, 'workspace')
    const model = await planningFixture()
    let app: ElectronApplication | undefined
    let registry: Awaited<ReturnType<typeof registryFixture>> | undefined
    let diagnostics = ''
    try {
      const seeded = await seedConversationEvents(workspace)
      const children = await seedSearchChildren(workspace, model)
      const requestCount = model.allRequests.length
      model.respond((_body, response) => { response.writeHead(500).end('Event search must not call the model') })
      const started = join(root, 'started'), cancelled = join(root, 'cancelled'), hold = join(root, 'hold'), fail = join(root, 'fail')
      await writeFile(join(root, 'probe.mjs'), `import { appendFileSync, existsSync, unlinkSync } from 'node:fs';
export const inject = ['sessionQuery'];
export function apply(ctx) {
  const original = ctx.sessionQuery.observeSession.bind(ctx.sessionQuery);
  ctx.sessionQuery.observeSession = async (id, options) => {
    if (id === ${JSON.stringify(seeded.id)} && options?.projectionMode === 'none') {
      if (existsSync(${JSON.stringify(fail)})) { unlinkSync(${JSON.stringify(fail)}); throw new Error('Fixture complete history unavailable'); }
      if (existsSync(${JSON.stringify(hold)})) await new Promise((resolve, reject) => {
        appendFileSync(${JSON.stringify(started)}, 'started\\n');
        options.signal.addEventListener('abort', () => { appendFileSync(${JSON.stringify(cancelled)}, 'cancelled\\n'); reject(options.signal.reason); }, { once: true });
      });
    }
    return original(id, options);
  };
  ctx.effect(() => () => { ctx.sessionQuery.observeSession = original; });
}
`)
      const config = join(root, 'plugins.cordis.yml')
      await writeFile(config, '- id: event-search-probe\n  name: ./probe.mjs\n')
      registry = managed && !executable ? await registryFixture(root) : undefined
      const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_PLUGIN_CONFIG: config, ROVE_MODEL: '', SHELL: '/bin/bash' }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_API_KEY', 'ROVE_BASE_URL', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'FORCE_COLOR']) delete env[key]
      env.ROVE_MODEL = 'child-search'
      env.ROVE_PROVIDER = 'fixture'
      env.ROVE_BASE_URL = model.endpoint
      if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
      let application = resolve(process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop')
      const launches: { application: string; version: string }[] = []
      const launch = async () => {
        app = await electron.launch({ executablePath: executable ?? require('electron'),
          args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [application])],
          chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
        app.process().stderr?.on('data', data => { diagnostics = (diagnostics + data).slice(-30000) })
        const page = await app.firstWindow()
        await waitForNativeStartup(page, 60000)
        const receipt = await app.evaluate(({ app }) => ({ application: app.getAppPath(), version: app.getVersion() }))
        if (!executable) expect(receipt.application).toBe(application)
        launches.push(receipt)
        if (registry) application = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
        return page
      }
      let page = await launch()
      if (registry) {
        await app!.close(); app = undefined
        page = await launch()
      }
      const dialog = () => page.getByRole('dialog', { name: 'Conversations', exact: true })
      const results = () => dialog().getByRole('list', { name: 'Event results' }).locator('.event-row')
      const search = () => dialog().getByRole('searchbox', { name: 'Search conversations' })
      const open = async () => {
        await page.getByRole('button', { name: 'Conversations', exact: true }).click()
        await dialog().getByRole('combobox', { name: 'Conversation search mode' }).selectOption('events')
      }
      const input = () => page.getByRole('textbox', { name: 'Message to agent', exact: true })
      await input().fill('Retain my event search draft')
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const terminal = (await page.evaluate(() => window.rove.terminal.list()))[0]!
      await page.evaluate(id => window.rove.terminal.write(id, "export EVENT_SEARCH_ALIVE=retained; printf 'EVENT_SEARCH_READY\\n'\n"), terminal.id)
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), terminal.id)).text).toContain('EVENT_SEARCH_READY')
      const before = await page.evaluate(() => window.rove.state())
      await open()
      await search().fill('orchid archive')
      await expect(results()).toHaveCount(30)
      await expect(results().first()).toContainText('<img src=x onerror=alert(1)>')
      await expect(results().locator('img')).toHaveCount(0)
      await results().first().getByRole('button', { name: 'View event', exact: true }).click()
      await expect(dialog().getByLabel('Complete event', { exact: true })).toBeVisible()
      expect(JSON.parse(await dialog().getByLabel('Complete event', { exact: true }).innerText())).toEqual(seeded.events[34])
      await dialog().getByRole('button', { name: 'Close event', exact: true }).click()
      await writeFile(fail, 'fail next page')
      await dialog().getByRole('button', { name: 'Load more events', exact: true }).click()
      await expect(dialog().getByRole('alert')).toContainText('Fixture complete history unavailable')
      await expect(results()).toHaveCount(30)
      await dialog().getByRole('button', { name: 'Retry event search', exact: true }).click()
      await expect(results()).toHaveCount(35)
      expect(await results().evaluateAll(rows => new Set(rows.map(row => row.getAttribute('data-event-seq'))).size)).toBe(35)
      await expect(dialog().getByRole('button', { name: 'Load more events', exact: true })).toHaveCount(0)
      await search().fill('hidden cobalt message')
      await expect(results().filter({ hasText: 'user/message' })).toHaveCount(1)
      await search().fill('unpublished violet attempt')
      await expect(results().filter({ hasText: 'assistant/attempt' })).toHaveCount(1)
      await writeFile(hold, 'hold observation')
      await search().fill('cancel this read')
      await expect.poll(() => readFile(started, 'utf8').catch(() => '')).toContain('started')
      await dialog().getByRole('button', { name: 'Cancel event search', exact: true }).click()
      await expect(dialog()).toContainText('Event search cancelled.')
      await expect.poll(() => readFile(cancelled, 'utf8').catch(() => '')).toContain('cancelled')
      await expect(dialog()).not.toContainText('No events match your search.')
      await rm(hold)
      await search().fill('orchid archive')
      await expect(results()).toHaveCount(30)
      await writeFile(hold, 'hold exact read')
      await results().first().getByRole('button', { name: 'View event', exact: true }).click()
      await expect.poll(async () => (await readFile(started, 'utf8')).split('started').length).toBe(3)
      await dialog().getByRole('button', { name: 'Close event', exact: true }).click()
      await expect.poll(async () => (await readFile(cancelled, 'utf8')).split('cancelled').length).toBe(3)
      await rm(hold)
      expect((await page.evaluate(() => window.rove.state())).liveSessions.map(session => session.id)).toEqual(before.liveSessions.map(session => session.id))
      await mkdir(test.info().outputPath('evidence'), { recursive: true })
      await page.screenshot({ path: test.info().outputPath('evidence/event-search.png') })
      await dialog().getByRole('button', { name: 'Close', exact: true }).click()
      await expect(input()).toHaveText('Retain my event search draft')
      expect((await page.evaluate(() => window.rove.terminal.list()))[0]!.id).toBe(terminal.id)
      await page.evaluate(id => window.rove.terminal.write(id, "printf 'ALIVE:%s\\n' \"$EVENT_SEARCH_ALIVE\"\n"), terminal.id)
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), terminal.id)).text).toContain('ALIVE:retained')
      await page.reload(); await waitForNativeStartup(page, 60000)
      await expect(input()).toHaveText('Retain my event search draft')
      await open(); await search().fill('orchid archive'); await expect(results()).toHaveCount(30)
      await dialog().getByRole('button', { name: 'Close', exact: true }).click()
      await app!.close(); app = undefined
      page = await launch()
      await expect(input()).toHaveText('Retain my event search draft')
      await open(); await search().fill('orchid archive'); await expect(results()).toHaveCount(30)
      await results().first().getByRole('button', { name: 'Open conversation', exact: true }).click()
      await expect(dialog()).toHaveCount(0)
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).toBe(seeded.id)
      expect((await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
      await open(); await search().fill(children.grandchildQuery)
      const leafRows = dialog().locator(`.event-row[data-session-id="${children.grandchildId}"]`)
      await expect(leafRows.first()).toBeVisible()
      await leafRows.first().getByRole('button', { name: 'Open conversation', exact: true }).click()
      await expect(dialog()).toHaveCount(0)
      await expect(page.getByText('One-shot subagent record', { exact: true })).toBeVisible()
      await expect(input()).toHaveCount(0)
      await expect(page.getByLabel('Task history')).toContainText('The quartz observatory contains the final findings.')
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).toBe(children.parentId)
      expect(model.allRequests.length).toBe(requestCount)
      await writeFile(test.info().outputPath('evidence/launches.json'), JSON.stringify(launches, null, 2))
    } catch (error) {
      console.error(diagnostics)
      if (app) {
        const page = await app.firstWindow()
        await page.screenshot({ path: test.info().outputPath('failure.png') })
        await writeFile(test.info().outputPath('failure-aria.txt'), await page.locator('body').ariaSnapshot())
      }
      throw error
    }
    finally { try { await app?.close() } finally { await registry?.close(); await model.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
