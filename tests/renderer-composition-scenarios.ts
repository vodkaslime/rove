import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const replacement = '@rove-example/renderer-composition'

export function rendererCompositionScenario(managed: boolean) {
  test('original renderer withdrawal and replacement remount the application with retained terminals and drafts', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-renderer-composition-'))
    const workspace = join(root, 'workspace'), author = join(root, 'author'), source = join(author, 'package')
    await mkdir(workspace); await mkdir(source, { recursive: true })
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const composition = (name: string) => [{ insert: [{ id: 'renderer-fixture', name }] }]
    await writeFile(join(source, 'package.json'), JSON.stringify({
      name: replacement, version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web', inject: [] }, bundle: { patch: './cordis.patch.yml' } },
    }))
    await writeFile(join(source, 'index.js'), 'export function apply() {}\n')
    await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify(composition(replacement)))
    await writeFile(join(source, 'client.js'), await readFile(resolve('tests/fixtures/renderer-composition/client.js')))
    if (registry) {
      const archive = join(author, 'plugin.tgz')
      await tar.c({ gzip: true, file: archive, cwd: author }, ['package'])
      await registry.publishArchive(archive)
      await rm(author, { recursive: true, force: true })
    }
    const patch = join(root, 'renderer.patch.yml')
    if (!registry) await writeFile(patch, JSON.stringify(composition(join(source, 'index.js'))))
    const env: NodeJS.ProcessEnv = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_MODEL: 'renderer-composition', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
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
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    }
    const exercise = async () => {
      const controls = page.getByLabel('Renderer plugin controls')
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      const first = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
      const token = crypto.randomUUID()
      await page.evaluate(({ first, token }) => window.rove.terminal.write(first, `ROVE_RENDERER_PROOF='${token}'; printf '\\162eady-%s\\n' "$ROVE_RENDERER_PROOF"\n`), { first, token })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain('ready-' + token)
      if (await page.locator('.terminal-session').count() === 1) await page.getByRole('button', { name: 'Split right', exact: true }).click()
      await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      const ids = await page.evaluate(async () => (await window.rove.terminal.list()).map(terminal => terminal.id).sort())
      for (let cycle = 0; cycle < 2; cycle++) {
        await input.fill('Draft survives renderer replacement')
        await page.getByRole('button', { name: 'Attach screen', exact: true }).first().click()
        await expect(page.getByLabel('Attached terminal context')).toBeVisible()
        await controls.getByRole('button', { name: 'Use disabled renderer', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('Renderer: disabled')
        await expect(page.locator('#root')).toBeEmpty()
        expect(await page.evaluate(async () => (await window.rove.terminal.list()).map(terminal => terminal.id).sort())).toEqual(ids)
        await page.evaluate(({ first, cycle }) => window.rove.terminal.write(first, `printf '\\162etained-${cycle}-%s\\n' "$ROVE_RENDERER_PROOF"\n`), { first, cycle })
        await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain(`retained-${cycle}-${token}`)
        await controls.getByRole('button', { name: 'Use alternate renderer', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('Renderer: alternate')
        const alternate = page.getByRole('main', { name: 'Alternative renderer' })
        await expect(alternate).toBeVisible()
        await alternate.getByRole('button', { name: 'Renderer clicks: 0', exact: true }).click()
        await expect(alternate.getByRole('button', { name: 'Renderer clicks: 1', exact: true })).toBeVisible()
        const count = model.requests.length
        await page.evaluate(({ session, cycle }) => window.rove.agent.submit('Continue while renderer is replaced ' + cycle, session, 'queue', crypto.randomUUID(), []), { session, cycle })
        await expect.poll(() => model.requests.length).toBe(count + 1)
        await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
        await controls.getByRole('button', { name: 'Use original renderer', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('Renderer: original')
        expect(JSON.parse((await controls.getAttribute('data-state'))!).failures).toEqual([])
        await expect(alternate).toHaveCount(0)
        await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
        await expect(input).toHaveText('Draft survives renderer replacement')
        // The withdrawn Conversation releases its page-owned captures.
        await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
        expect(await page.evaluate(async () => (await window.rove.terminal.list()).map(terminal => terminal.id).sort())).toEqual(ids)
        expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
        await expect(page.locator(`[data-terminal-id="${first}"] .xterm-rows`)).toContainText(`retained-${cycle}-${token}`)
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(count + 1)
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
        await expect(settings.getByRole('button', { name: 'Terminal', exact: true })).toBeVisible()
        await settings.getByRole('button', { name: 'Close', exact: true }).click()
      }
      const count = model.requests.length
      await page.getByRole('button', { name: 'Attach screen', exact: true }).first().click()
      await input.press('Enter')
      await expect.poll(() => model.requests.length).toBe(count + 1)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(count + 1)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain(token)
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
      await page.screenshot({ path: `.artifacts/application-composition/renderer-${managed ? 'installed' : 'source'}.png` })
      await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1000, 760))
      await page.screenshot({ path: `.artifacts/application-composition/renderer-${managed ? 'installed' : 'source'}-narrow.png` })
      await app!.close(); app = undefined
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      await exercise()
      await app!.close(); app = undefined
      expect(errors).toEqual([])
      expect(stderr).not.toMatch(/host request pipe is unavailable|Client did not finish closing|rove:terminal:close:|EBADF/)
    } catch (error) { console.error(stderr, errors, await page!.getByLabel('Renderer plugin controls').getAttribute('data-state').catch(() => null)); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
