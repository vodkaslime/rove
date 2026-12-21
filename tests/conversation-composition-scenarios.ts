import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import type { ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture, planningReply } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { presetSurface } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const replacement = '@rove-example/conversation-composition'

/** Exercise original entry withdrawal while the Session and native terminal stay alive. */
export function conversationCompositionScenario(managed: boolean) {
  test('Conversation replacement releases input contributions and restores drafts without restarting the terminal', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-conversation-composition-'))
    const workspace = join(root, 'workspace'), author = join(root, 'author'), source = join(author, 'package')
    await mkdir(workspace)
    await mkdir(source, { recursive: true })
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const composition = (name: string) => [{ insert: [{ id: 'conversation-switch', name }] }]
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
          let release, remembered = [];
          const current = () => ctx.sessions.binding(ctx.sessions.list.getSnapshot().current);
          function Alternate() {
            const [notes, setNotes] = React.useState(0);
            return React.createElement('section', { 'aria-label': 'Alternative conversation' },
              React.createElement('p', null, 'Original Conversation is disabled.'),
              React.createElement('button', { onClick: () => setNotes(notes + 1) }, 'Notes: ' + notes));
          }
          function Controls() {
            const [disabled, setDisabled] = React.useState(false), [busy, setBusy] = React.useState(false);
            const [report, setReport] = React.useState('Original Conversation active');
            async function toggle() {
              setBusy(true);
              try {
                const entry = [...ctx.loader.entries()].find(row => row.options.name === '@deepseek-ai/dsh-client-ui-conversation');
                if (!entry) throw new Error('Original Conversation entry is missing');
                if (!disabled) {
                  console.info('[conversation-lifecycle] withdrawing');
                  remembered = [...ctx.get('conversation').input.for(current().ctx).state.getSnapshot().attachmentIds];
                  await entry.update({ disabled: true });
                  await ctx.loader.await();
                  console.info('[conversation-lifecycle] withdrawn');
                  release = ctx.slots.register({ name: 'main', key: 'conversation' }, Alternate);
                  const retained = remembered.filter(id => ctx.get('roveConversation')?.hasAttachment(id)).length;
                  setReport('Conversation service: ' + Boolean(ctx.get('conversation')) + '; retained captures: ' + retained);
                } else {
                  console.info('[conversation-lifecycle] restoring');
                  release(); release = undefined;
                  await entry.update({ disabled: false });
                  await ctx.loader.await();
                  console.info('[conversation-lifecycle] restored');
                  setReport('Original Conversation restored');
                }
                setDisabled(!disabled);
              } catch (error) { setReport(String(error)); }
              finally { setBusy(false); }
            }
            function insert() {
              const binding = current(), input = ctx.get('conversation').input.for(binding.ctx).state.getSnapshot();
              binding.ctx.bail(binding.ctx, 'slash/input-insert-text', {
                text: 'Inserted after restoration', span: { start: 0, end: input.draft.length, draftRev: input.draftRev },
              });
            }
            return React.createElement('div', { 'aria-label': 'Conversation plugin controls' },
              React.createElement('button', { onClick: toggle, disabled: busy }, disabled ? 'Restore Conversation' : 'Replace Conversation'),
              React.createElement('button', { onClick: insert, disabled: disabled || busy }, 'Insert conversation text'),
              React.createElement('p', { role: 'status' }, report));
          }
          ctx.slots.inject('rove.terminal.toolbar', () => ctx.slots.register({ name: 'rove.terminal.toolbar', id: 'conversation-composition' }, Controls));
        } };
      }
    });\n`)
    if (registry) {
      const archive = join(author, 'plugin.tgz')
      await tar.c({ gzip: true, file: archive, cwd: author }, ['package'])
      await registry.publishArchive(archive)
      await rm(author, { recursive: true, force: true })
    }
    const patch = join(root, 'conversation.patch.yml')
    if (!registry) await writeFile(patch, JSON.stringify(composition(join(source, 'index.js'))))
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_MODEL: 'conversation-composition', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '', ROVE_IMAGE_INPUT: '1' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_CONFIG_PATCH = patch
    let app: ElectronApplication | undefined, page!: Page
    let applicationPath = resolve('apps/desktop'), stderr = ''
    const errors: string[] = [], consoleErrors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: registry ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-24000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => {
        if (message.text().startsWith('[conversation-lifecycle]')) stderr += '\n' + message.text()
        if (message.type() === 'error') {
          consoleErrors.push(message.text())
          stderr = (stderr + '\n' + message.text()).slice(-24000)
        }
      })
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    }
    const terminal = async (id: string, command: string, output: string) => {
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command + '\n'), { id, command })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain(output)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', id)
    }
    const exercise = async () => {
      const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      const token = crypto.randomUUID()
      await terminal(id, `ROVE_RETAINED='${token}'; printf 'ready-%s\\n' "$ROVE_RETAINED"`, `ready-${token}`)
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      const controls = page.getByLabel('Conversation plugin controls')
      for (let cycle = 0; cycle < 2; cycle++) {
        await input.fill('Draft survives Conversation replacement')
        await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
        await expect(page.getByLabel('Attached terminal context')).toContainText('1/4')
        await page.getByLabel('Choose images or files', { exact: true }).setInputFiles([
          { name: 'replacement.txt', mimeType: 'text/plain', buffer: Buffer.from('RETAINED_CONVERSATION_FILE') },
          { name: 'replacement.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7ioAAAAASUVORK5CYII=', 'base64') },
        ])
        await expect(page.getByRole('status').filter({ hasText: 'Attachments saved on this device' })).toBeVisible()
        await controls.getByRole('button', { name: 'Replace Conversation', exact: true }).click()
        await expect(page.getByRole('region', { name: 'Alternative conversation' })).toBeVisible()
        await expect(input).toHaveCount(0)
        await expect(page.getByRole('button', { name: 'Attach screen', exact: true })).toHaveCount(0)
        await expect(page.locator('[data-slot="conversation.input.dock"]')).toHaveCount(0)
        await expect(controls.getByRole('status')).toHaveText('Conversation service: false; retained captures: 0')
        await page.getByRole('button', { name: 'Notes: 0', exact: true }).click()
        await terminal(id, `printf 'retained-${cycle}-%s\\n' "$ROVE_RETAINED"`, `retained-${cycle}-${token}`)
        await expect(page.getByRole('button', { name: 'Notes: 1', exact: true })).toBeVisible()
        await controls.getByRole('button', { name: 'Restore Conversation', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('Original Conversation restored')
        await expect(input).toHaveText('Draft survives Conversation replacement')
        await expect(page.getByLabel('Attached terminal context')).toContainText(token)
        await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('replacement.txt')
        await expect(page.getByRole('img', { name: 'replacement.png', exact: true })).toBeVisible()
        await page.getByRole('button', { name: 'Remove file replacement.txt', exact: true }).click()
        await page.getByRole('button', { name: 'Remove image replacement.png', exact: true }).click()
        await page.getByRole('button', { name: 'Remove terminal context from Terminal 1', exact: true }).click()
        await expect(page.getByRole('region', { name: 'Alternative conversation' })).toHaveCount(0)
        await expect(page.getByRole('button', { name: 'Attach screen', exact: true })).toBeVisible()
        await expect(presetSurface(page)).toContainText('Workspace')
        expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
      }
      await controls.getByRole('button', { name: 'Insert conversation text', exact: true }).click()
      await expect(input).toHaveText('Inserted after restoration')
      const requestCount = model.requests.length
      let held: ServerResponse | undefined
      model.respond((_body, response) => { held = response })
      await input.press('Enter')
      await expect.poll(() => model.requests.length).toBe(requestCount + 1)
      await controls.getByRole('button', { name: 'Replace Conversation', exact: true }).click()
      await expect(page.getByRole('region', { name: 'Alternative conversation' })).toBeVisible()
      await expect(controls.getByRole('status')).toHaveText('Conversation service: false; retained captures: 0')
      planningReply(held!, `Restored submission ${requestCount + 1}`)
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      await controls.getByRole('button', { name: 'Restore Conversation', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText(`Restored submission ${requestCount + 1}`)
      await expect(presetSurface(page)).toContainText('Workspace')
      expect(model.requests).toHaveLength(requestCount + 1)
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('Inserted after restoration')
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', id)
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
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
      await page.screenshot({ path: `.artifacts/application-composition/conversation-${managed ? 'installed' : 'source'}.png` })
      await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1000, 760))
      const editor = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      await expect(editor).toBeVisible()
      const bounds = await editor.boundingBox()
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(await page.evaluate(() => innerWidth))
      await page.screenshot({ path: `.artifacts/application-composition/conversation-${managed ? 'installed' : 'source'}-narrow.png` })
      await app!.close(); app = undefined
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Restored submission 1')
      await exercise()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(2)
      await app!.close(); app = undefined
      expect(errors).toEqual([])
      expect(consoleErrors).toEqual([])
      expect(stderr).not.toMatch(/host request pipe is unavailable|Client did not finish closing/)
    } catch (error) { console.error(stderr, errors); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
