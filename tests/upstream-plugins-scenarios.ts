import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { mkdtemp, mkdir, readFile, realpath, writeFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { inspectUpstreamInstallation, upstreamArchives, upstreamBundle, upstreamPackageFixture } from './upstream-package-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function upstreamPluginsScenario(managed: boolean, executable?: string) {
  test('unmodified Harness npm plugins expose typed calls, guarded editing, packaged Skills and live Client jobs', async () => {
    test.setTimeout(executable ? 900000 : 180000)
    const root = await mkdtemp(join(tmpdir(), 'rove-upstream-desktop-'))
    const workspace = join(root, 'workspace')
    await mkdir(workspace)
    const editedFile = join(workspace, 'settings.txt')
    await writeFile(editedFile, 'interval=10\n')
    const model = await planningFixture()
    const registry = managed && !executable ? await registryFixture(root) : undefined
    let app: ElectronApplication | undefined
    let passed = false
    let diagnostics = ''
    try {
      const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace,
        ROVE_MODEL: 'upstream-fixture', ROVE_PROVIDER: 'openai-compatible', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'NODE_PATH', 'NODE_OPTIONS', 'ROVE_NODE_BINARY', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
      let bundle: Awaited<ReturnType<typeof upstreamBundle>> | undefined
      if (registry) {
        for (const record of await upstreamArchives()) await registry.publishArchive(record.archive)
        bundle = await upstreamBundle(root)
        await registry.publishArchive(bundle.archive)
        env.ROVE_RUNTIME_DIR = registry.runtime
      } else if (executable) {
        bundle = await upstreamBundle(root)
      } else {
        const fixture = await upstreamPackageFixture(join(root, 'plugins'))
        env.ROVE_PLUGIN_CONFIG = fixture.config
        env.ROVE_CONFIG_PATCH = fixture.patch
      }
      const launch = async (application: string) => {
        app = await electron.launch({ executablePath: executable ?? require('electron'),
          args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [application])],
          chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
        app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-20000) })
        if (executable) expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true)
        const page = await app.firstWindow()
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
        return page
      }
      let page = await launch(resolve(process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop'))
      if (registry) {
        await app!.close()
        const installed = await realpath(join(root, 'profile/profiles/desktop/node_modules/@rove/desktop'))
        page = await launch(installed)
        expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(installed)
      }
      const openManager = async () => {
        const opened = app!.waitForEvent('window')
        await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(item => item.label === 'Rove')!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
        return opened
      }
      if (bundle) {
        const previousTerminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
        expect(previousTerminal).toBeTruthy()
        const manager = await openManager()
        if (executable) {
          await app!.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }) }, bundle.archive)
          await manager.getByRole('button', { name: 'Install from file…', exact: true }).click()
        } else {
          await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill(`${bundle.name}@1.0.0`)
          await manager.getByRole('button', { name: 'Install', exact: true }).click()
        }
        await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: executable ? 600000 : 90000 })
        await manager.close()
        // The installer finishes before Client reload. Original Remote calls
        // must use the replacement page, whose Host owns a fresh terminal.
        await expect(page.locator('.terminal-session')).not.toHaveAttribute('data-terminal-id', previousTerminal!)
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
        const packages = await inspectUpstreamInstallation(join(root, 'profile/profiles/desktop'), test.info().outputPath('installation'))
        for (const installed of packages) {
          expect(installed.installedVersion).toBe(installed.expectedVersion)
          if (installed.name === '@deepseek-ai/dsh-session-reference') {
            expect(installed.resolution).toBe('pinned-core')
            expect(installed.matching).toContain('lib/index.js')
            // The original installer pins core identities; only publication
            // metadata and documentation differ from this published archive.
            expect(installed.differences.filter(name => !['package.json', 'README.md', 'README.zh.md', 'README.i18n.yaml'].includes(name))).toEqual([])
          } else {
            expect(installed.resolution).toBe('published-archive')
            expect(installed.differences).toEqual([])
          }
        }
      }
      const remote = (query: unknown) => page.evaluate(async query => {
        const rpcId = crypto.randomUUID()
        const method = 'sessionReferenceResolver/candidates'
        return await window.rove.remote.request(rpcId, `/api/${method}`, {
          type: 'client-request', rpcId, method,
          payload: { args: { agentId: (await window.rove.state()).sessionId, query } },
        }) as { result: { ok: boolean; value?: unknown; error?: { code: string } } }
      }, query)
      expect((await remote('')).result).toEqual({ ok: true, value: [] })
      expect((await remote(42)).result.error?.code).toBe('gateway/input-invalid')
      const askTool = async (name: string, args: object, prompt: string) => {
        const before = model.requests.length
        model.call(name, args)
        await page.getByRole('textbox', { name: 'Message to agent' }).fill(prompt)
        await page.getByRole('button', { name: 'Run task', exact: true }).click()
        await expect.poll(() => model.requests.length).toBeGreaterThan(before)
        await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).toBe('completed')
        return model.requests.at(-1)!.messages.findLast(message => message.role === 'tool')?.content
      }
      const change = { command: 'str_replace', path: editedFile, old_str: 'interval=10', new_str: 'interval=20' }
      await askTool('str_replace_editor', change, 'Try the installed editor before observing the file.')
      expect(await readFile(editedFile, 'utf8')).toBe('interval=10\n')
      await askTool('str_replace_editor', { command: 'view', path: editedFile }, 'Read the settings using the installed editor.')
      await askTool('str_replace_editor', change, 'Use the installed editor to update the observed settings.')
      expect(await readFile(editedFile, 'utf8')).toBe('interval=20\n')
      expect(JSON.stringify(await askTool('skill', { name: 'dsh-badge' }, 'Load the installed badge Skill.'))).toMatch(/powered.by.dsh/i)
      model.call('bash', { command: 'printf upstream-plugin-job; sleep 60', description: 'Published plugin compatibility', run_in_background: true })
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Start the background command for the installed plugin.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      const jobs = page.getByRole('button', { name: '1 background job running', exact: true })
      await expect(jobs).toBeVisible()
      await jobs.click()
      await expect(page.getByRole('list', { name: 'Background jobs', exact: true })).toContainText('printf upstream-plugin-job; sleep 60')
      const bounds = await page.getByRole('list', { name: 'Background jobs', exact: true }).boundingBox()
      expect(bounds!.x).toBeGreaterThanOrEqual(0)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(await page.evaluate(() => innerWidth))
      const screenshots = test.info().outputPath('reviewed')
      await mkdir(screenshots, { recursive: true })
      await page.screenshot({ path: join(screenshots, 'published-plugins.png') })
      await page.reload()
      await expect(jobs).toBeVisible()
      expect((await remote('')).result.ok).toBe(true)
      await page.getByRole('button', { name: 'Stop bash-1', exact: true }).click()
      await expect(page.getByRole('button', { name: '1 background job', exact: true })).toBeVisible()
      if (bundle) {
        const previousTerminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
        expect(previousTerminal).toBeTruthy()
        const manager = await openManager()
        await manager.getByRole('button', { name: 'Remove', exact: true }).click()
        await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: executable ? 600000 : 90000 })
        await manager.close()
        await expect(page.locator('.terminal-session')).not.toHaveAttribute('data-terminal-id', previousTerminal!)
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
        await expect(page.getByRole('button', { name: /^1 background job/ })).toHaveCount(0)
        // Removing the replacement restores the shipped reference provider.
        expect((await remote('')).result.ok).toBe(true)
        const before = model.requests.length
        await page.getByRole('textbox', { name: 'Message to agent' }).fill('Describe the remaining workspace tools.')
        await page.getByRole('button', { name: 'Run task', exact: true }).click()
        await expect.poll(() => model.requests.length).toBeGreaterThan(before)
        expect(model.requests.at(-1)!.tools?.some(tool => tool.function.name === 'str_replace_editor')).toBe(false)
        expect(await readFile(editedFile, 'utf8')).toBe('interval=20\n')
      }
      passed = true
    } catch (error) {
      const output = test.info().outputPath('failure')
      await mkdir(output, { recursive: true })
      await writeFile(join(output, 'desktop.log'), diagnostics)
      const captured = await Promise.allSettled((app?.windows() ?? []).map(async (page, index) => {
        await writeFile(join(output, `window-${index}.txt`), await page.locator('body').innerText({ timeout: 5000 }))
        await page.screenshot({ path: join(output, `window-${index}.png`), timeout: 5000 })
      }))
      for (const result of captured) if (result.status === 'rejected') console.error('Failure window capture:', result.reason)
      console.error(diagnostics)
      throw error
    }
    finally { try { await app?.close() } finally {
      await model.close(); await registry?.close()
      if (passed) await rm(root, { recursive: true, force: true })
      else console.error(`Published plugin evidence: ${root}`)
    } }
  })
}
