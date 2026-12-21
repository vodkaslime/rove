import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { seedSearchHistory } from './session-search-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function sessionSearchScenario(managed: boolean, executable?: string) {
  test('conversation search reads persisted messages, cancels obsolete queries and recovers from failures through the original Remote', async () => {
    test.setTimeout(180000)
    const root = await mkdtemp(join(tmpdir(), 'rove-history-search-'))
    const workspace = join(root, 'workspace')
    const registry = managed && !executable ? await registryFixture(root) : undefined
    let app: ElectronApplication | undefined
    let diagnostics = ''
    try {
      const records = await seedSearchHistory(workspace)
      await rm(join(workspace, '.rove/sessions'), { recursive: true })
      const events = join(root, 'search-events.txt')
      const fail = join(root, 'fail-next-search')
      // A test-owned cooperative plugin holds one real provider call. The
      // production Session Remote and native cancellation transport stay intact.
      await writeFile(join(root, 'probe.mjs'), `import { appendFileSync, existsSync, unlinkSync } from 'node:fs';
export const inject = ['sessionQuery'];
export function apply(ctx) {
  const original = ctx.sessionQuery.searchSessions.bind(ctx.sessionQuery);
  const replacement = async (request, exec) => {
    if (request.query === 'held lookup') return new Promise((resolve, reject) => {
      appendFileSync(${JSON.stringify(events)}, 'started\\n');
      exec.signal.addEventListener('abort', () => { appendFileSync(${JSON.stringify(events)}, 'cancelled\\n'); reject(exec.signal.reason); }, { once: true });
    });
    if (existsSync(${JSON.stringify(fail)})) { unlinkSync(${JSON.stringify(fail)}); throw new Error('Fixture temporary query failure'); }
    return original(request, exec);
  };
  ctx.sessionQuery.searchSessions = replacement;
  ctx.effect(() => () => { ctx.sessionQuery.searchSessions = original; });
}
`)
      const config = join(root, 'plugins.cordis.yml')
      await writeFile(config, '- id: search-probe\n  name: ./probe.mjs\n')
      const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_PLUGIN_CONFIG: config, ROVE_MODEL: '' }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_API_KEY', 'ROVE_BASE_URL', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'FORCE_COLOR']) delete env[key]
      if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
      let application = resolve(process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop')
      const expectedVersion = JSON.parse(await readFile(resolve('apps/desktop/package.json'), 'utf8')).version as string
      const launches: { application: string; version: string; executable: string }[] = []
      const launch = async () => {
        const launched = await electron.launch({ executablePath: executable ?? require('electron'),
          args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [application])],
          chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
        launched.process().stderr?.on('data', data => { diagnostics = (diagnostics + data).slice(-20000) })
        await waitForNativeStartup(await launched.firstWindow(), 60000)
        const receipt = await launched.evaluate(({ app }) => ({ application: app.getAppPath(), version: app.getVersion(), executable: process.execPath }))
        if (!executable) expect(receipt.application).toBe(application)
        expect(receipt.version).toBe(expectedVersion)
        launches.push(receipt)
        if (registry) application = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
        return launched
      }
      app = await launch()
      // Legacy project history imports into the application's data directory;
      // corrupt the actual derived index only after that import has finished.
      const dataHome = await app.evaluate(() => process.env.ROVE_DATA_HOME)
      expect(dataHome).toBeTruthy()
      const index = join(dataHome!, 'search.sqlite')
      await app.close(); app = undefined
      await writeFile(index, 'test-owned invalid index')
      app = await launch()
      let page = await app.firstWindow()
      const open = async () => {
        await page.getByRole('button', { name: 'Conversations', exact: true }).click()
        await expect(page.getByRole('dialog', { name: 'Conversations', exact: true })).toBeVisible()
      }
      const dialog = () => page.getByRole('dialog', { name: 'Conversations', exact: true })
      const search = () => dialog().getByRole('searchbox', { name: 'Search conversations' })
      const row = (id: string) => dialog().locator(`[data-session-id="${id}"]`)
      await open()
      await search().fill('Release notes')
      await expect(row(records[0]!.id)).toBeVisible()
      await expect(dialog().getByRole('alert')).toContainText('Message search is unavailable')
      await expect(dialog().getByRole('alert')).toContainText('file is not a database')
      await expect(dialog().getByRole('button', { name: 'Retry message search', exact: true })).toBeEnabled()
      expect(await readFile(index, 'utf8')).toBe('test-owned invalid index')
      await app.close(); app = undefined
      await rm(index)
      app = await launch(); page = await app.firstWindow()
      await open()
      const before = await page.evaluate(() => window.rove.state())
      expect(before.liveSessions.some(session => records.some(record => record.id === session.id))).toBe(false)
      await search().fill('cobalt constellation')
      await expect(row(records[0]!.id).locator('.session-snippet')).toContainText('cobalt constellation')
      await expect(dialog().locator('.session-row')).toHaveCount(1)
      await search().fill('amber lighthouse')
      await expect(row(records[1]!.id).locator('.session-snippet')).toContainText('<img src=x onerror=alert(1)>')
      await expect(dialog().locator('.session-snippet img')).toHaveCount(0)
      expect((await page.evaluate(() => window.rove.state())).liveSessions.map(session => session.id)).toEqual(before.liveSessions.map(session => session.id))
      await search().fill('AI')
      await expect(dialog()).toContainText('No conversations match your search.')
      await search().fill(records[0]!.id.slice(-14))
      await expect(row(records[0]!.id)).toBeVisible()
      await writeFile(fail, 'fail once')
      await search().fill('cobalt constellation')
      await expect(dialog().getByRole('alert')).toContainText('Fixture temporary query failure')
      await dialog().getByRole('button', { name: 'Retry message search', exact: true }).click()
      await expect(row(records[0]!.id).locator('.session-snippet')).toContainText('cobalt constellation')
      await expect(dialog().getByRole('alert')).toHaveCount(0)
      await search().fill('held lookup')
      await expect.poll(async () => readFile(events, 'utf8').catch(() => '')).toContain('started')
      await expect(dialog().getByRole('status')).toHaveText('Searching messages…')
      await search().fill('amber lighthouse')
      await expect.poll(async () => readFile(events, 'utf8')).toContain('cancelled')
      await expect(row(records[1]!.id).locator('.session-snippet')).toContainText('amber lighthouse')
      await search().fill('held lookup')
      await expect.poll(async () => (await readFile(events, 'utf8')).split('started').length).toBe(3)
      await dialog().getByRole('button', { name: 'Close', exact: true }).click()
      await expect.poll(async () => (await readFile(events, 'utf8')).split('cancelled').length).toBe(3)
      await open()
      await search().fill('cobalt constellation')
      await expect(row(records[0]!.id).locator('.session-snippet')).toBeVisible()
      await mkdir(test.info().outputPath('evidence'), { recursive: true })
      await page.screenshot({ path: test.info().outputPath('evidence/session-search.png') })
      await writeFile(test.info().outputPath('evidence/launches.json'), JSON.stringify(launches, null, 2))
      await row(records[0]!.id).getByRole('button', { name: /^Release notes/ }).click()
      await expect(dialog()).toHaveCount(0)
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).toBe(records[0]!.id)
      await expect(page.getByLabel('Task history')).toContainText(records[0]!.prompt)
      const after = await page.evaluate(() => window.rove.state())
      expect(after.agent.phase).not.toBe('running')
      expect(after.model).toBe('not configured')
    } catch (error) {
      console.error(diagnostics)
      if (app) {
        const page = await app.firstWindow()
        await page.screenshot({ path: test.info().outputPath('failure.png') })
        await writeFile(test.info().outputPath('failure-aria.txt'), await page.locator('body').ariaSnapshot())
      }
      throw error
    }
    finally { try { await app?.close() } finally { await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
