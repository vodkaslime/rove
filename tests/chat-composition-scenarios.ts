import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import type { ServerResponse } from 'node:http'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture, planningReply } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const replacement = '@rove-example/chat-composition'

/** Replace the Chat plugin while retaining original Session, Agent and terminal owners. */
export function chatCompositionScenario(managed: boolean) {
  test('Chat can be replaced, restarted and restored with complete conversation history', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-chat-composition-'))
    const workspace = join(root, 'workspace'), author = join(root, 'author'), source = join(author, 'package')
    await mkdir(workspace)
    await mkdir(source, { recursive: true })
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const patch = join(root, 'chat.patch.yml')
    const composition = (name: string) => [
      { id: 'chat-ui', disabled: true },
      { id: 'tool-ui', disabled: true },
      { insert: [{ id: 'chat-replacement', name }] },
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
        function Overview({ useSession, sessionId }) {
          const running = useSession(session => session.running || session.pendingSubmissions.length > 0);
          const [count, setCount] = React.useState(0);
          return React.createElement('section', { 'aria-label': 'Session overview', 'data-session-id': sessionId },
            React.createElement('p', { role: 'status' }, running ? 'Agent running' : 'Agent idle'),
            React.createElement('button', { onClick: () => setCount(count + 1) }, 'Overview notes: ' + count));
        }
        return { inject: ['slots'], apply(ctx) {
          ctx.slots.inject('conversation.view', () => ctx.slots.register({
            name: 'conversation.view', id: 'overview', order: 0, label: 'Overview',
          }, Overview));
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
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: 'chat-composition', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_CONFIG_PATCH = patch
    let app: ElectronApplication | undefined, page: Page
    let applicationPath = resolve('apps/desktop')
    let stderr = ''
    const errors: string[] = [], replies: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: registry ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-24000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    }
    const checkView = async (replaced: boolean) => {
      const graph = await page.evaluate(async () => (await window.rove.client.boot()).find(row => row.kind === 'global' && row.name === '__DSH_BOOT__'))
      if (graph?.kind !== 'global') throw new Error('Missing original boot graph')
      const boot = graph.value as { entries: Array<{ id: string }> }
      expect(boot.entries.some(row => row.id === '@deepseek-ai/dsh-client-ui-chat')).toBe(!replaced)
      expect(boot.entries.some(row => row.id === '@deepseek-ai/dsh-client-ui-tool')).toBe(!replaced)
      expect(boot.entries.some(row => row.id === replacement)).toBe(replaced)
      await expect(page.getByRole('tab', { name: 'Chat', exact: true })).toHaveCount(replaced ? 0 : 1)
      await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toHaveCount(replaced ? 1 : 0)
      await expect(page.getByRole('tab', { name: 'Trajectory', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'General', exact: true }).click()
      await expect(settings.getByText('Conversation display', { exact: true })).toHaveCount(replaced ? 0 : 1)
      if (!replaced && replies.length) await expect(settings.getByRole('button', { name: 'Normal', exact: true })).toBeVisible()
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      if (replaced) {
        await page.getByRole('tab', { name: 'Overview', exact: true }).click()
        const overview = page.getByRole('region', { name: 'Session overview', exact: true })
        await expect(overview).toHaveAttribute('data-session-id', (await page.evaluate(() => window.rove.state())).sessionId)
        await expect(overview.getByRole('status')).toHaveText('Agent idle')
        await expect(page.locator('[data-chat-flow-kind]')).toHaveCount(0)
      }
    }
    const send = async (text: string, replaced = false) => {
      let held: ServerResponse | undefined
      const reply = `Chat composition response ${replies.length + 1}.`
      model.respond((_body, response) => { held = response })
      const count = model.requests.length
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill(text)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => model.requests.length).toBeGreaterThan(count)
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain(text)
      for (const prior of replies) expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain(prior)
      if (replaced) await expect(page.getByRole('region', { name: 'Session overview' }).getByRole('status')).toHaveText('Agent running')
      planningReply(held!, reply)
      replies.push(reply)
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).events
        .filter(event => event.type === 'assistant/message' && event.data.mode === 'model').map(event => event.data.text))).toEqual(replies)
      if (replaced) await expect(page.getByRole('region', { name: 'Session overview' }).getByRole('status')).toHaveText('Agent idle')
      else await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText(reply)
    }
    const terminal = async () => {
      const id = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      const token = crypto.randomUUID()
      await page.evaluate(({ id, token }) => window.rove.terminal.write(id!, `printf 'chat-composition-%s\\n' '${token}'\n`), { id, token })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id!)).text, id)).toContain(`chat-composition-${token}`)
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
      await checkView(true)
      const id = await terminal()
      await page.getByRole('button', { name: 'Overview notes: 0', exact: true }).click()
      await send(`Continue in the replacement view, turn ${replies.length + 1}.`, true)
      await expect(page.getByRole('button', { name: 'Overview notes: 1', exact: true })).toBeVisible()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', id!)
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
    }
    try {
      await launch()
      // The original Conversation shows its hero until the first turn.
      await expect(page.getByRole('tab', { name: 'Chat', exact: true })).toHaveCount(0)
      await normalTranscript(page)
      await send('Start with the original Chat view.')
      await checkView(false)
      const sessionId = (await page.evaluate(() => window.rove.state())).sessionId
      await replace(true)
      await interactive()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(sessionId)
      await mkdir('.artifacts/chat-composition', { recursive: true })
      await page.screenshot({ path: `.artifacts/chat-composition/${managed ? 'installed' : 'source'}-replacement.png` })
      await app!.close(); app = undefined
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      await interactive()
      await replace(false)
      await checkView(false)
      await terminal()
      await send('Continue with the original Chat view restored.')
      const history = page.getByLabel('Task history')
      for (const reply of replies) await expect(history).toContainText(reply)
      await expect(history.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(replies.length)
      await page.screenshot({ path: `.artifacts/chat-composition/${managed ? 'installed' : 'source'}-restored.png` })
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
      expect(errors).toEqual([])
    } catch (error) { console.error(stderr); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
