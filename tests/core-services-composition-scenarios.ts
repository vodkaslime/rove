import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import type { ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture, planningReply } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const replacement = '@rove-example/core-services-composition'

/** Exercise stateful Client provider replacement while the native Host owns real work. */
export function coreServicesCompositionScenario(managed: boolean) {
  for (const target of ['Sessions', 'Settings', 'Gateway', 'Connection']) test(target + ' replacement recovers state without stopping native work', async () => {
    test.setTimeout(managed ? 360000 : 180000)
    const root = await mkdtemp(join(tmpdir(), 'rove-core-services-'))
    const workspace = join(root, 'workspace'), author = join(root, 'author'), source = join(author, 'package')
    await mkdir(workspace); await mkdir(source, { recursive: true })
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const composition = (name: string) => [{ insert: [{ id: 'core-services-fixture', name }] }]
    await writeFile(join(source, 'package.json'), JSON.stringify({
      name: replacement, version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web', inject: ['@deepseek-ai/dsh-client-modules'] }, bundle: { patch: './cordis.patch.yml' } },
    }))
    await writeFile(join(source, 'index.js'), 'export function apply() {}\n')
    await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify(composition(replacement)))
    await writeFile(join(source, 'client.js'), await readFile(resolve('tests/fixtures/core-services-composition/client.js')))
    if (registry) {
      const archive = join(author, 'plugin.tgz')
      await tar.c({ gzip: true, file: archive, cwd: author }, ['package'])
      await registry.publishArchive(archive)
      await rm(author, { recursive: true, force: true })
    }
    const patch = join(root, 'core-services.patch.yml')
    if (!registry) await writeFile(patch, JSON.stringify(composition(join(source, 'index.js'))))
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_MODEL: 'core-services', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_CONFIG_PATCH = patch
    let app: ElectronApplication | undefined
    let page!: Page
    let applicationPath = resolve('apps/desktop'), stderr = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: registry ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-30000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    }
    const exercise = async () => {
      const controls = page.getByLabel('Core service controls')
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      const first = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
      // Keep the proof on one terminal row at the larger tested font size.
      const token = crypto.randomUUID().slice(0, 12)
      await page.evaluate(({ first, token }) => window.rove.terminal.write(first, `ROVE_CORE_PROOF='${token}'; printf '\\162eady-%s\\n' "$ROVE_CORE_PROOF"\n`), { first, token })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain('ready-' + token)
      if (await page.locator('.terminal-session').count() === 1) await page.getByRole('button', { name: 'Split right', exact: true }).click()
      await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      const ids = await page.evaluate(async () => (await window.rove.terminal.list()).map(terminal => terminal.id).sort())
      for (let cycle = 0; cycle < 2; cycle++) {
        const size = String(16 + cycle)
        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
        await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
        await settings.getByLabel('Terminal font size', { exact: true }).fill(size)
        if (target === 'Settings') await settings.getByRole('checkbox', { name: 'Screen reader support', exact: true }).setChecked(cycle === 0)
        await settings.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
        await expect(settings.getByRole('status')).toContainText('Terminal settings saved.')
        await settings.getByRole('button', { name: 'Close', exact: true }).click()
        await expect(page.locator(`[data-terminal-id="${first}"] .xterm-rows`)).toHaveCSS('font-size', size + 'px')
        if (target === 'Settings') await expect(page.locator('.xterm-accessibility')).toHaveCount(cycle === 0 ? 2 : 0)
        let pending: ServerResponse | undefined
        model.respond((_body, response) => { pending = response })
        const count = model.requests.length
        await input.fill('Work across ' + target + ' replacement ' + token)
        await input.press('Enter')
        await expect.poll(() => pending !== undefined).toBe(true)
        await input.fill('Draft across ' + target)
        await controls.getByRole('button', { name: target + ': disabled', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText(target + ': disabled')
        expect(JSON.parse((await controls.getAttribute('data-state'))!).available).toBe(false)
        // Settings withdrawal detaches presentation; the original Host still owns these shells.
        expect(await page.evaluate(async () => (await window.rove.terminal.list()).map(terminal => terminal.id).sort())).toEqual(ids)
        await page.evaluate(({ first, target }) => window.rove.terminal.write(first, `printf '\\162etained-${target}-%s\\n' "$ROVE_CORE_PROOF"\n`), { first, target })
        await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain(`retained-${target}-${token}`)
        planningReply(pending!, 'Finished across ' + target)
        model.respond((_body, response) => planningReply(response))
        await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
        for (const mode of ['alternate', 'original']) {
          await controls.getByRole('button', { name: target + ': ' + mode, exact: true }).click()
          await expect(controls.getByRole('status')).toHaveText(target + ': ' + mode)
          const diagnostic = JSON.parse((await controls.getAttribute('data-state'))!)
          expect(diagnostic.available).toBe(true)
          expect(diagnostic.failures).toEqual([])
          await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
          if (target === 'Settings') await expect(page.locator('.xterm-accessibility')).toHaveCount(cycle === 0 ? 2 : 0)
          await expect(input).toHaveText('Draft across ' + target)
          expect(await page.evaluate(async () => (await window.rove.terminal.list()).map(terminal => terminal.id).sort())).toEqual(ids)
          expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
          await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Finished across ' + target)
          await expect(page.locator(`[data-terminal-id="${first}"] .xterm-rows`)).toContainText(`retained-${target}-${token}`)
          await expect(page.locator(`[data-terminal-id="${first}"] .xterm-rows`)).toHaveCSS('font-size', size + 'px')
        }
        expect(model.requests.length).toBe(count + 1)
        expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain(token)
      }
      await input.fill('Continue after core replacement')
      await input.press('Enter')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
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
      await page.getByLabel('Core service controls').evaluate(element => { (element as HTMLElement).hidden = true })
      await page.screenshot({ path: `.artifacts/application-composition/core-${target.toLowerCase()}-${managed ? 'installed' : 'source'}.png` })
      await app!.close(); app = undefined
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      await exercise()
      await app!.close(); app = undefined
      expect(errors).toEqual([])
      expect(stderr).not.toMatch(/host request pipe is unavailable|Client did not finish closing|rove:terminal:close:|EBADF/)
    } catch (error) { console.error(stderr, errors, await page!.getByLabel('Core service controls').getAttribute('data-state').catch(() => null)); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
