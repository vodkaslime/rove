import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { presetSurface } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const replacement = '@rove-example/preset-composition'

export function presetCompositionScenario(managed: boolean) {
  test('original Preset entry can be replaced and restored without changing the Session composition or terminal', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-preset-composition-'))
    const workspace = join(root, 'workspace'), author = join(root, 'author'), source = join(author, 'package')
    await mkdir(workspace)
    await mkdir(source, { recursive: true })
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const composition = (name: string) => [{ insert: [{ id: 'preset-switch', name }] }]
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
        return { inject: ['slots', 'sessions'], apply(ctx) {
          let release = () => {};
          function Alternate() {
            const [notes, setNotes] = React.useState(0);
            return React.createElement('button', { onClick: () => setNotes(notes + 1) }, 'Preset notes: ' + notes);
          }
          function Controls() {
            const [disabled, setDisabled] = React.useState(false), [busy, setBusy] = React.useState(false);
            const [report, setReport] = React.useState('Original Preset active');
            async function toggle() {
              setBusy(true);
              try {
                const entry = [...ctx.loader.entries()].find(row => row.options.name === '@deepseek-ai/dsh-client-ui-agent-preset');
                if (!entry) throw new Error('Original Preset entry is missing');
                if (ctx.get('roveAgentPresetSeat')) throw new Error('Native preset controller remains');
                if (!disabled) {
                  await entry.update({ disabled: true });
                  await ctx.loader.await();
                  const hero = ctx.slots.inject('conversation.hero.agentPreset', () => ctx.slots.register({ name: 'conversation.hero.agentPreset' }, Alternate));
                  const header = ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({ name: 'conversation.session.header.actions', id: 'alternate-preset' }, Alternate));
                  release = () => { hero(); header(); };
                  setReport('Original Preset withdrawn');
                } else {
                  release();
                  await entry.update({ disabled: false });
                  await ctx.loader.await();
                  setReport('Original Preset restored');
                }
                setDisabled(!disabled);
              } catch (error) { setReport(String(error)); }
              finally { setBusy(false); }
            }
            return React.createElement('div', { 'aria-label': 'Preset plugin controls' },
              React.createElement('button', { onClick: toggle, disabled: busy }, disabled ? 'Restore Preset' : 'Replace Preset'),
              React.createElement('p', { role: 'status' }, report));
          }
          ctx.slots.inject('rove.terminal.toolbar', () => ctx.slots.register({ name: 'rove.terminal.toolbar', id: 'preset-composition' }, Controls));
          ctx.effect(() => () => release());
        } };
      }
    });\n`)
    if (registry) {
      const archive = join(author, 'plugin.tgz')
      await tar.c({ gzip: true, file: archive, cwd: author }, ['package'])
      await registry.publishArchive(archive)
      await rm(author, { recursive: true, force: true })
    }
    const patch = join(root, 'preset.patch.yml')
    if (!registry) await writeFile(patch, JSON.stringify(composition(join(source, 'index.js'))))
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: 'preset-composition', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_CONFIG_PATCH = patch
    let app: ElectronApplication | undefined, page: Page
    let applicationPath = resolve('apps/desktop'), stderr = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: registry ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-24000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    }
    const settings = async () => {
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      return page.getByRole('dialog', { name: 'Settings', exact: true })
    }
    const exercise = async () => {
      const previous = (await page.evaluate(() => window.rove.state())).sessionId
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).sessionId)).not.toBe(previous)
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      await presetSurface(page).getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^Shell/ }).click()
      await expect(presetSurface(page)).toContainText('Shell')
      const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      const token = crypto.randomUUID()
      await page.evaluate(({ id, token }) => window.rove.terminal.write(id, `ROVE_PRESET_RETAINED='${token}'\n`), { id, token })
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      const controls = page.getByLabel('Preset plugin controls')
      await input.fill('Draft survives Preset replacement')
      for (let cycle = 0; cycle < 2; cycle++) {
        await controls.getByRole('button', { name: 'Replace Preset', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('Original Preset withdrawn')
        await page.getByRole('button', { name: 'Preset notes: 0', exact: true }).click()
        await expect(page.getByRole('button', { name: 'Preset notes: 1', exact: true })).toBeVisible()
        let dialog = await settings()
        await expect(dialog.getByRole('button', { name: 'Agent presets', exact: true })).toHaveCount(0)
        await dialog.getByRole('button', { name: 'Close', exact: true }).click()
        await expect(input).toHaveText('Draft survives Preset replacement')
        await controls.getByRole('button', { name: 'Restore Preset', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('Original Preset restored')
        await expect(presetSurface(page)).toContainText('Shell')
        await expect(page.getByRole('button', { name: /^Preset notes:/ })).toHaveCount(0)
        dialog = await settings()
        await expect(dialog.getByRole('button', { name: 'Agent presets', exact: true })).toBeVisible()
        await dialog.getByRole('button', { name: 'Close', exact: true }).click()
        expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', id)
      }
      await controls.getByRole('button', { name: 'Replace Preset', exact: true }).click()
      await expect(controls.getByRole('status')).toHaveText('Original Preset withdrawn')
      const count = model.requests.length
      await input.press('Enter')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Planning step finished.')
      expect(model.requests).toHaveLength(count + 1)
      expect(model.requests.at(-1)!.tools!.some(tool => tool.function.name === 'bash')).toBe(true)
      expect(model.requests.at(-1)!.tools!.some(tool => tool.function.name === 'cordis_define')).toBe(false)
      await controls.getByRole('button', { name: 'Restore Preset', exact: true }).click()
      await expect(presetSurface(page)).toContainText('Shell')
      await page.evaluate(id => window.rove.terminal.write(id, 'printf "preserved-%s\\n" "$ROVE_PRESET_RETAINED"\n'), id)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain('preserved-' + token)
    }
    try {
      await launch()
      if (registry) {
        const opened = app!.waitForEvent('window')
        await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(item => item.label === 'Rove')!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
        const manager = await opened
        await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill(`${replacement}@1.0.0`)
        await manager.getByRole('button', { name: 'Install', exact: true }).click()
        await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90000 })
        await manager.close()
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      }
      await exercise()
      await mkdir('.artifacts/application-composition', { recursive: true })
      await page.screenshot({ path: `.artifacts/application-composition/preset-${managed ? 'installed' : 'source'}.png` })
      await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1000, 760))
      await page.screenshot({ path: `.artifacts/application-composition/preset-${managed ? 'installed' : 'source'}-narrow.png` })
      await app!.close(); app = undefined
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      await expect(presetSurface(page)).toContainText('Shell')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Planning step finished.')
      await exercise()
      await app!.close(); app = undefined
      expect(errors).toEqual([])
      expect(stderr).not.toMatch(/host request pipe is unavailable|Client did not finish closing/)
    } catch (error) { console.error(stderr, errors); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
