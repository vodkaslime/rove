import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const replacement = '@rove-example/client-composition'
const features = {
  'plan-ui': 'plan', 'goal-ui': 'goal', 'schedule-ui': 'schedule',
  'skills-ui': 'skill', 'trajectory-ui': 'trajectory',
  'model-settings': 'settings-models', 'plugin-inventory-ui': 'settings-plugin-inventory',
  'commands-ui': 'commands', 'permissions-ui': 'permission-presets', 'model-selection-ui': 'model-selection',
}

/** Replace real Client features through original source patches and installed bundles. */
export function clientCompositionScenario(managed: boolean) {
  test('Client feature composition survives replacement, restart and restoration while terminal and Agent remain usable', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-client-composition-'))
    const workspace = join(root, 'workspace'), author = join(root, 'author'), source = join(author, 'package')
    await mkdir(workspace)
    await mkdir(source, { recursive: true })
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const patch = join(root, 'client.patch.yml')
    const composition = (name: string) => [
      ...Object.keys(features).map(id => ({ id, disabled: true })),
      { insert: [{ id: 'planning-replacement', name }] },
    ]
    await writeFile(join(source, 'package.json'), JSON.stringify({
      name: replacement, version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web', inject: [] }, bundle: { patch: './cordis.patch.yml' } },
    }))
    await writeFile(join(source, 'index.js'), 'export function apply() {}\n')
    await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify(composition(replacement)))
    await writeFile(join(source, 'client.js'), `window.__ModuleLoader__.load({
      id: ${JSON.stringify(replacement)},
      factory(require) {
        const React = require('react');
        function PlanningNotes() {
          const [count, setCount] = React.useState(0);
          return React.createElement('button', { onClick: () => setCount(count + 1) }, 'Planning notes: ' + count);
        }
        return { inject: ['slots'], apply(ctx) {
          ctx.slots.inject('conversation.input.plan', () => ctx.slots.register({ name: 'conversation.input.plan' }, PlanningNotes));
          ctx.slots.inject('rove.status', () => ctx.slots.register({ name: 'rove.status', id: 'composition-fixture' }, () => React.createElement('span', null, 'Custom composition active')));
        } };
      }
    });\n`)
    if (registry) {
      const archive = join(author, 'plugin.tgz')
      await tar.c({ gzip: true, file: archive, cwd: author }, ['package'])
      await registry.publishArchive(archive)
      await rm(author, { recursive: true, force: true })
    }
    await writeFile(patch, '[]\n')
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: 'composition', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_CONFIG_PATCH = patch
    let app: ElectronApplication | undefined, page: Page
    let applicationPath = resolve('apps/desktop')
    let stderr = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: registry ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-24000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    }
    const send = async (text: string) => {
      const count = model.requests.length
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill(text)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => model.requests.length).toBeGreaterThan(count)
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain(text.replace(/^\/plan /, ''))
    }
    const original = async (enabled: boolean) => {
      const graph = await page.evaluate(async () => (await window.rove.client.boot()).find(row => row.kind === 'global' && row.name === '__DSH_BOOT__'))
      if (graph?.kind !== 'global') throw new Error('Missing original boot graph')
      const boot = graph.value as { entries: Array<{ id: string }> }
      for (const suffix of Object.values(features)) expect(boot.entries.some(row => row.id === `@deepseek-ai/dsh-client-ui-${suffix}`)).toBe(enabled)
      expect(boot.entries.some(row => row.id === replacement)).toBe(!enabled)
      await expect(page.getByRole('button', { name: 'Plan mode on, press to turn off', exact: true })).toHaveCount(enabled ? 1 : 0)
      await expect(page.getByRole('tab', { name: 'Trajectory', exact: true })).toHaveCount(enabled ? 1 : 0)
      await expect(page.getByRole('button', { name: /^Select model/ })).toHaveCount(enabled ? 1 : 0)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await expect(settings.getByRole('button', { name: 'Models', exact: true })).toHaveCount(enabled ? 1 : 0)
      await settings.getByRole('button', { name: 'Plugins', exact: true }).click()
      await expect(settings.getByRole('tab', { name: 'Plugin list', exact: true })).toHaveCount(enabled ? 1 : 0)
      await expect(settings.getByRole('button', { name: 'Show settings: Shell', exact: true })).toBeVisible()
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      await input.fill('/')
      await expect(page.getByRole('listbox', { name: 'Trigger suggestions', exact: true })).toHaveCount(enabled ? 1 : 0)
      // Original Conversation projects the retained Host plan even when its optional controls are absent.
      await expect(input).toHaveAttribute('data-placeholder', 'describe your task to generate plan')
      await input.fill('')
    }
    const terminal = async () => {
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const id = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      const token = crypto.randomUUID()
      // The complete marker is absent from the echoed command line.
      await page.evaluate(({ id, token }) => window.rove.terminal.write(id!, `printf 'composition-%s\\n' '${token}'\n`), { id, token })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id!)).text, id)).toContain(`composition-${token}`)
      return id
    }
    const replace = async (install: boolean) => {
      if (registry) {
        const opened = app!.waitForEvent('window')
        await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(item => item.label === 'Rove')!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
        const manager = await opened
        if (install) {
          await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill(`${replacement}@1.0.0`)
          await manager.getByRole('button', { name: 'Install', exact: true }).click()
        } else await manager.getByRole('button', { name: 'Remove', exact: true }).click()
        await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90000 })
        await manager.close()
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      } else {
        await app!.close(); app = undefined
        await writeFile(patch, JSON.stringify(install ? composition(join(source, 'index.js')) : []))
        await launch()
      }
    }
    const interactive = async () => {
      await original(false)
      await expect(page.getByText('Custom composition active', { exact: true })).toBeVisible()
      const id = await terminal()
      await page.getByRole('button', { name: 'Planning notes: 0', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Planning notes: 1', exact: true })).toBeVisible()
      await send('Use the Agent with the replacement Client composition.')
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', id!)
      await expect(page.getByRole('button', { name: 'Planning notes: 1', exact: true })).toBeVisible()
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
    }
    try {
      await launch()
      await send('/plan Verify configurable Client features.')
      await original(true)
      const sessionId = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await replace(true)
      await interactive()
      expect(await page.evaluate(async () => (await window.rove.state()).sessionId)).toBe(sessionId)
      await mkdir('.artifacts/client-composition', { recursive: true })
      await page.screenshot({ path: `.artifacts/client-composition/${managed ? 'installed' : 'source'}-replacement.png` })
      await app!.close(); app = undefined
      // The second installed launch also uses the installed Electron carrier
      // and renderer; only the external Electron executable comes from the test runner.
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      await interactive()
      await replace(false)
      await original(true)
      await expect(page.getByRole('button', { name: /^Planning notes:/ })).toHaveCount(0)
      await expect(page.getByText('Custom composition active', { exact: true })).toHaveCount(0)
      await terminal()
      await send('Continue with the original Client features restored.')
      await page.screenshot({ path: `.artifacts/client-composition/${managed ? 'installed' : 'source'}-restored.png` })
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
      expect(errors).toEqual([])
    } catch (error) { console.error(stderr); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
