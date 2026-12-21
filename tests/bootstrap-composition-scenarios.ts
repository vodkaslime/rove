import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const replacement = '@rove-example/bootstrap-composition'

/** Boot a real graph with no original renderer row, then restore native presentation. */
export function bootstrapCompositionScenario(managed: boolean) {
  test('application boot accepts a different renderer package and restores the remembered conversation', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-bootstrap-composition-'))
    const workspace = join(root, 'workspace'), author = join(root, 'author'), source = join(author, 'package')
    await mkdir(workspace); await mkdir(source, { recursive: true })
    const workspaceAlias = join(root, 'workspace link')
    await symlink(workspace, workspaceAlias, 'dir')
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const composition = (name: string) => [
      { id: 'client-renderer', disabled: true },
      { insert: [{ id: 'bootstrap-fixture', name }] },
    ]
    await writeFile(join(source, 'package.json'), JSON.stringify({
      name: replacement, version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web', inject: [] }, bundle: { patch: './cordis.patch.yml' } },
    }))
    await writeFile(join(source, 'index.js'), 'export function apply() {}\n')
    await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify(composition(replacement)))
    await writeFile(join(source, 'client.js'), await readFile(resolve('tests/fixtures/bootstrap-composition/client.js')))
    if (registry) {
      const archive = join(author, 'plugin.tgz')
      await tar.c({ gzip: true, file: archive, cwd: author }, ['package'])
      await registry.publishArchive(archive)
      await rm(author, { recursive: true, force: true })
    }
    const patch = join(root, 'bootstrap.patch.yml')
    const env: NodeJS.ProcessEnv = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_MODEL: 'bootstrap-composition', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined, page: Page
    let applicationPath = resolve('apps/desktop'), stderr = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: registry ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-24000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    }
    const nativeReady = () => expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    const graph = async () => {
      const row = await page.evaluate(async () => (await window.rove.client.boot()).find(row => row.kind === 'global' && row.name === '__DSH_BOOT__'))
      if (row?.kind !== 'global') throw new Error('Missing original Client graph')
      return (row.value as { entries: Array<{ id: string }> }).entries.map(row => row.id)
    }
    const openManager = async () => {
      const opened = app!.waitForEvent('window')
      await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(item => item.label === 'Rove')!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
      return opened
    }
    const send = async (message: string) => {
      const count = model.requests.length
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill(message)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => model.requests.length).toBe(count + 1)
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
    }
    try {
      await launch(); await nativeReady()
      const selected = (await page.evaluate(() => window.rove.state())).sessionId
      await send('Remember the older conversation for bootstrap composition')
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).not.toBe(selected)
      await send('This newer conversation must not replace the remembered selection')
      const newer = (await page.evaluate(() => window.rove.state())).sessionId
      await page.getByRole('button', { name: 'Conversations', exact: true }).click()
      await page.locator(`[data-session-id="${selected}"] .session-select`).click()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).toBe(selected)
      if (registry) {
        const manager = await openManager()
        await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill(`${replacement}@1.0.0`)
        await manager.getByRole('button', { name: 'Install', exact: true }).click()
        await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90000 })
        await manager.close()
      } else {
        await app!.close(); app = undefined
        await writeFile(patch, JSON.stringify(composition(join(source, 'index.js'))))
        env.ROVE_CONFIG_PATCH = patch
        await launch()
      }
      for (let cycle = 0; cycle < 2; cycle++) {
        const alternate = page.getByRole('main', { name: 'Alternative boot renderer' })
        await expect(alternate).toBeVisible({ timeout: 60000 })
        const names = await graph()
        expect(names).toContain(replacement)
        expect(names).toContain('@rove/desktop-client')
        expect(names).not.toContain('@deepseek-ai/dsh-client-ui-renderer')
        await expect(alternate.getByTestId('selected-session')).toHaveText(selected)
        expect((await page.evaluate(() => window.rove.state())).workspace.rootDir).toBe(await realpath(workspace))
        expect((await page.evaluate(() => window.rove.sessions.list())).map(row => row.id).sort()).toEqual([selected, newer].sort())
        await expect(alternate.getByTestId('native-locale')).toHaveText('en')
        await expect(alternate.getByTestId('common-dictionary')).toHaveText('Cancel')
        await alternate.getByRole('button', { name: 'Renderer clicks: 0', exact: true }).click()
        await expect(alternate.getByRole('button', { name: 'Renderer clicks: 1', exact: true })).toBeVisible()
        const count = model.requests.length
        await alternate.getByRole('button', { name: 'Run in selected conversation' }).click()
        await expect(alternate.getByTestId('submission-result')).toHaveText('Submitted')
        await expect.poll(() => model.requests.length).toBe(count + 1)
        await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
        expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('Remember the older conversation')
        expect(JSON.stringify(model.requests.at(-1)!.messages)).not.toContain('This newer conversation')
        if (cycle === 0) {
          await mkdir('.artifacts/application-composition', { recursive: true })
          await page.screenshot({ path: `.artifacts/application-composition/bootstrap-alternate-${managed ? 'installed' : 'source'}.png` })
          await app!.close(); app = undefined
          if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
          env.ROVE_WORKSPACE = workspaceAlias
          await launch()
          expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
        }
      }
      if (registry) {
        const manager = await openManager()
        await manager.getByRole('button', { name: 'Remove', exact: true }).click()
        await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90000 })
        await manager.close()
      } else {
        await app!.close(); app = undefined
        delete env.ROVE_CONFIG_PATCH
        await launch()
      }
      await nativeReady()
      expect(await graph()).toContain('@deepseek-ai/dsh-client-ui-renderer')
      expect(await graph()).not.toContain(replacement)
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).toBe(selected)
      await expect(page.getByRole('main', { name: 'Alternative boot renderer' })).toHaveCount(0)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(3)
      await send('Continue after restoring the original application renderer')
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('Continue from the alternative boot renderer')
      await page.screenshot({ path: `.artifacts/application-composition/bootstrap-restored-${managed ? 'installed' : 'source'}.png` })
      await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1000, 760))
      await page.screenshot({ path: `.artifacts/application-composition/bootstrap-restored-${managed ? 'installed' : 'source'}-narrow.png` })
      await app!.close(); app = undefined
      // An explicit Session remains authoritative even when the workspace path
      // is an alias and the native Settings remember another conversation.
      env.ROVE_SESSION_ID = newer
      await launch(); await nativeReady()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(newer)
      expect((await page.evaluate(() => window.rove.state())).workspace.rootDir).toBe(await realpath(workspace))
      expect((await page.evaluate(() => window.rove.sessions.list())).map(row => row.id).sort()).toEqual([selected, newer].sort())
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(1)
      await app!.close(); app = undefined
      expect(errors).toEqual([])
      expect(stderr).not.toMatch(/host request pipe is unavailable|Client did not finish closing|rove:terminal:close:|EBADF/)
    } catch (error) { console.error(stderr, errors, await page!.locator('body').innerText().catch(() => 'Page unavailable')); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
