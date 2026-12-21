import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const replacement = '@rove-example/layout-composition'

export function layoutCompositionScenario(managed: boolean, capabilities = false) {
  test(capabilities
    ? 'native capability plugins independently withdraw, clean up and restore through the original Loader'
    : 'ordinary Layout panels and frame replacement retain the live terminal, unsaved layout and Conversation', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-layout-composition-'))
    const workspace = join(root, 'workspace'), author = join(root, 'author'), source = join(author, 'package')
    await mkdir(workspace); await mkdir(source, { recursive: true })
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const composition = (name: string) => [{ insert: [{ id: 'layout-fixture', name }] }]
    await writeFile(join(source, 'package.json'), JSON.stringify({
      name: replacement, version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web', inject: [] }, bundle: { patch: './cordis.patch.yml' } },
    }))
    await writeFile(join(source, 'index.js'), 'export function apply() {}\n')
    await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify(composition(replacement)))
    await writeFile(join(source, 'client.js'), await readFile(resolve('tests/fixtures/layout-composition/client.js')))
    if (registry) {
      const archive = join(author, 'plugin.tgz')
      await tar.c({ gzip: true, file: archive, cwd: author }, ['package'])
      await registry.publishArchive(archive)
      await rm(author, { recursive: true, force: true })
    }
    const patch = join(root, 'layout.patch.yml')
    if (!registry) await writeFile(patch, JSON.stringify(composition(join(source, 'index.js'))))
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_MODEL: 'layout-composition', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_CONFIG_PATCH = patch
    let app: ElectronApplication | undefined, page!: Page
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
    const exercise = capabilities ? async () => {
      const controls = page.getByLabel('Layout plugin controls')
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      const first = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
      const token = crypto.randomUUID()
      await page.evaluate(({ first, token }) => window.rove.terminal.write(first, `ROVE_CAPABILITY_PROOF='${token}'; printf '\\162eady-%s\\n' "$ROVE_CAPABILITY_PROOF"\n`), { first, token })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain('ready-' + token)
      const settingsHas = async (name: string, present: boolean) => {
        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
        await expect(settings.getByRole('button', { name, exact: true })).toHaveCount(present ? 1 : 0)
        await settings.getByRole('button', { name: 'Close', exact: true }).click()
      }
      for (let cycle = 0; cycle < 2; cycle++) {
        await input.fill('Draft survives integration replacement')
        await page.getByRole('button', { name: 'Attach screen', exact: true }).first().click()
        await expect(page.getByLabel('Attached terminal context')).toContainText('1/4')
        await settingsHas('Diagnostics', true)
        await controls.getByRole('button', { name: 'Disable integration', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('integration: disabled')
        await expect(page.getByRole('button', { name: 'Attach screen', exact: true })).toHaveCount(0)
        await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
        await expect(input).toHaveText('Draft survives integration replacement')
        await settingsHas('Diagnostics', false)
        await settingsHas('Terminal', true)
        await page.evaluate(({ first, cycle }) => window.rove.terminal.write(first, `printf '\\162etained-${cycle}-%s\\n' "$ROVE_CAPABILITY_PROOF"\n`), { first, cycle })
        await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain(`retained-${cycle}-${token}`)
        // No abandoned native attachment id may block the original Conversation.
        const count = model.requests.length
        const replies = await page.locator('[data-chat-flow-kind="assistant-step"]').count()
        await input.press('Enter')
        await expect.poll(() => model.requests.length).toBe(count + 1)
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(replies + 1)
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
        expect(JSON.stringify(model.requests.at(-1)!.messages)).not.toContain(token)
        await controls.getByRole('button', { name: 'Enable integration', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('integration: enabled')
        await expect(page.getByRole('button', { name: 'Attach screen', exact: true }).first()).toBeVisible()
        await expect(page.getByLabel('Attached terminal context')).toContainText('1/4')
        await expect(page.getByLabel('Attached terminal context')).toContainText(token)
        await page.getByRole('button', { name: 'Remove terminal context from Terminal 1', exact: true }).click()
        await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
        await settingsHas('Diagnostics', true)
      }
      for (const accept of [false, true]) {
        await app!.evaluate(({ app }, accept) => {
          const installed = process.getBuiltinModule('module').createRequire(`${app.getAppPath()}/package.json`)
          const { DesktopHostProcess } = installed('@rove/harness-desktop')
          delete (globalThis as unknown as { releaseDraftAdmission?: () => void }).releaseDraftAdmission
          const original = DesktopHostProcess.prototype.fetch
          DesktopHostProcess.prototype.fetch = async function (request: Request) {
            if (new URL(request.url).pathname === '/invoke' && (await request.clone().json()).channel === 'rove:agent:submit') {
              DesktopHostProcess.prototype.fetch = original
              return new Promise<Response>((resolve, reject) => {
                ;(globalThis as unknown as { releaseDraftAdmission: () => void }).releaseDraftAdmission = () => {
                  if (accept) void original.call(this, request).then(resolve, reject)
                  else resolve(new Response('Injected unadmitted capture', { status: 503 }))
                }
              })
            }
            return original.call(this, request)
          }
        }, accept)
        const beforeAdmission = model.requests.length
        if (!accept) await page.evaluate(() => (window as unknown as { holdNextDraftFailure(): void }).holdNextDraftFailure())
        await input.fill('Recover the in-flight capture after integration replacement')
        await page.getByRole('button', { name: 'Attach screen', exact: true }).first().click()
        await input.press('Enter')
        await expect.poll(() => app!.evaluate(() => typeof (globalThis as unknown as { releaseDraftAdmission?: () => void }).releaseDraftAdmission)).toBe('function')
        await controls.getByRole('button', { name: 'Disable integration', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('integration: disabled')
        await controls.getByRole('button', { name: 'Enable integration', exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('integration: enabled')
        await expect(page.getByRole('status').filter({ hasText: 'Restoring attachments…' })).toBeVisible()
        await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
        expect(model.requests).toHaveLength(beforeAdmission)
        await app!.evaluate(() => (globalThis as unknown as { releaseDraftAdmission: () => void }).releaseDraftAdmission())
        if (accept) {
          await expect.poll(() => model.requests.length).toBe(beforeAdmission + 1)
          await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
          await expect(input).toHaveText('')
          await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
          await expect(page.getByRole('status').filter({ hasText: 'Restoring attachments…' })).toHaveCount(0)
        } else {
          await expect.poll(() => page.evaluate(() => typeof (window as unknown as { releaseDraftFailure?: () => void }).releaseDraftFailure)).toBe('function')
          await expect(page.getByRole('status').filter({ hasText: 'Restoring attachments…' })).toHaveCount(0)
          await expect(input).toHaveText('')
          await page.evaluate(() => (window as unknown as { releaseDraftFailure(): void }).releaseDraftFailure())
          await expect(input).toHaveText('Recover the in-flight capture after integration replacement')
          await expect(page.getByLabel('Attached terminal context')).toContainText(token)
          await expect(page.getByRole('status').filter({ hasText: 'Attachments saved on this device' })).toBeVisible()
          expect(model.requests).toHaveLength(beforeAdmission)
          await page.getByRole('button', { name: 'Remove terminal context from Terminal 1', exact: true }).click()
        }
      }
      await input.fill('Terminal owner can be replaced')
      await page.getByRole('button', { name: 'Attach screen', exact: true }).first().click()
      const count = model.requests.length
      const replies = await page.locator('[data-chat-flow-kind="assistant-step"]').count()
      await input.press('Enter')
      await expect.poll(() => model.requests.length).toBe(count + 1)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(replies + 1)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain(token)
      if (await page.locator('.terminal-session').count() === 1) await page.getByRole('button', { name: 'Split right', exact: true }).click()
      await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      const save = page.getByRole('button', { name: 'Save layout', exact: true })
      if (await save.isEnabled()) await save.click()
      await expect(save).toBeDisabled()
      const oldIds = await page.evaluate(async () => (await window.rove.terminal.list()).map(terminal => terminal.id))
      const detachedProject = join(root, 'detached-project'); await mkdir(detachedProject, { recursive: true })
      const detached = crypto.randomUUID()
      await page.evaluate(async ({ id, workspace }) => {
        await window.rove.terminal.create(id, 'Other project', { tabId: 'other-project-tab', restore: false, workspace })
        window.rove.terminal.write(id, 'printf "detached-pid:%s\\n" "$$"\n')
      }, { id: detached, workspace: detachedProject })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, detached)).toMatch(/detached-pid:\d+/)
      const detachedPid = Number((await page.evaluate(id => window.rove.terminal.capture(id), detached)).text.match(/detached-pid:(\d+)/)![1])
      await page.reload()
      await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      expect(await page.evaluate(async () => (await window.rove.terminal.list()).map(terminal => terminal.id))).toEqual(oldIds)
      await input.fill('Draft survives terminal owner replacement')
      await controls.getByRole('button', { name: 'Disable terminal', exact: true }).click()
      await expect(controls.getByRole('status')).toHaveText('terminal: disabled')
      await expect(page.locator('.terminal-session')).toHaveCount(0)
      await expect.poll(() => page.evaluate(async () => (await window.rove.terminal.list()).length)).toBe(0)
      await expect.poll(() => page.evaluate(directory => window.rove.terminal.list(directory), detachedProject)).toEqual([])
      expect(() => process.kill(detachedPid, 0)).toThrow()
      await expect(input).toHaveText('Draft survives terminal owner replacement')
      await settingsHas('Terminal', false)
      await settingsHas('Diagnostics', true)
      await controls.getByRole('button', { name: 'Enable terminal', exact: true }).click()
      await expect(controls.getByRole('status')).toHaveText('terminal: enabled')
      await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      await expect(input).toHaveText('Draft survives terminal owner replacement')
      await settingsHas('Terminal', true)
      const fresh = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
      const newIds = await page.evaluate(async () => (await window.rove.terminal.list()).map(terminal => terminal.id))
      expect(newIds.some(id => oldIds.includes(id))).toBe(false)
      await page.evaluate(id => window.rove.terminal.write(id, "printf '\\146resh-%s\\n' \"${ROVE_CAPABILITY_PROOF-unset}\"\n"), fresh)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, fresh)).toContain('fresh-unset')
      await input.fill('')
      model.call('subagent', { description: 'Capability file review', prompt: 'CAPABILITY_FILE_CHILD' })
      await input.fill('Create a child to review a file')
      await input.press('Enter')
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
      await page.locator('button[aria-haspopup="tree"]').click()
      await page.getByRole('tree', { name: 'Subagent sessions', exact: true }).getByRole('treeitem').filter({ hasText: 'Capability file review' }).last().click()
      await expect(page.getByRole('complementary', { name: 'Subagent conversation', exact: true })).toBeVisible()
      const attachments = page.getByRole('group', { name: 'Pending attachments' })
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'retained-child.txt', mimeType: 'text/plain', buffer: Buffer.from('CHILD_CAPABILITY_BYTES') })
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
      const before = model.requests.length
      await controls.getByRole('button', { name: 'Disable integration', exact: true }).click()
      await expect(controls.getByRole('status')).toHaveText('integration: disabled')
      await expect(page.getByLabel('Choose images', { exact: true })).toBeAttached()
      await input.fill('RETAINED_CHILD_FILE_RETRY')
      await input.press('Enter')
      await expect(page.getByRole('alert').filter({ hasText: 'subagent continuation does not accept files' })).toBeVisible()
      await expect(attachments).toContainText('retained-child.txt')
      expect(model.requests).toHaveLength(before)
      await input.evaluate(element => {
        const transfer = new DataTransfer()
        transfer.items.add(new File(['Do not upload'], 'unavailable.txt', { type: 'text/plain' }))
        element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }))
      })
      await expect(page.getByRole('alert').filter({ hasText: 'Subagent conversations currently accept images only.' })).toBeVisible()
      await expect(attachments).not.toContainText('unavailable.txt')
      await controls.getByRole('button', { name: 'Enable integration', exact: true }).click()
      await expect(controls.getByRole('status')).toHaveText('integration: enabled')
      await expect(page.getByLabel('Choose images or files', { exact: true })).toBeAttached()
      await input.press('Enter')
      await expect(attachments).toHaveCount(0)
      await expect.poll(() => model.requests.some(request => request.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes('retained-child.txt')))).toBe(true)
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
    } : async () => {
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      await input.fill('Draft survives frame replacement')
      const first = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      const token = crypto.randomUUID()
      await page.evaluate(({ first, token }) => window.rove.terminal.write(first, `ROVE_FRAME_PROOF='${token}'; printf '\\162eady-%s\\n' "$ROVE_FRAME_PROOF"\n`), { first, token })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain('ready-' + token)
      await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
      await page.getByRole('button', { name: 'Plugin action: 0', exact: true }).click()
      await page.getByRole('button', { name: 'Split right', exact: true }).click()
      const secondPane = page.getByRole('region', { name: 'Terminal 2 terminal', exact: true })
      await expect(secondPane).toHaveAttribute('data-phase', 'ready')
      const second = (await secondPane.getAttribute('data-terminal-id'))!
      const controls = page.getByLabel('Layout plugin controls')
      for (let cycle = 0; cycle < 2; cycle++) {
        await controls.getByRole('button', { name: 'Open plugin panel', exact: true }).click()
        const panel = page.getByRole('region', { name: 'Plugin main panel' })
        await expect(panel).toBeVisible()
        await panel.getByRole('button', { name: 'Panel clicks: 0' }).click()
        await controls.getByRole('button', { name: 'Select invalid panel' }).click()
        await expect(controls.getByRole('status')).toHaveText('Invalid panel refused')
        await expect(panel.getByRole('button', { name: 'Panel clicks: 1' })).toBeVisible()
        await controls.getByRole('button', { name: 'Withdraw plugin panel' }).click()
        await expect(panel).toHaveCount(0)
        await expect(page.locator(`[data-terminal-id="${first}"]`)).toBeVisible()
        await controls.getByRole('button', { name: 'Restore plugin panel' }).click()
        for (const mode of ['alternate', 'default', 'native']) {
          await controls.getByRole('button', { name: `Use ${mode} frame`, exact: true }).click()
          await expect(controls.getByRole('status')).toHaveText('Frame: ' + mode)
          await expect(input).toHaveText('Draft survives frame replacement')
          await expect(page.getByLabel('Attached terminal context')).toContainText(token)
          await expect(page.getByRole('button', { name: 'Plugin action: 1', exact: true })).toHaveCount(mode === 'native' ? 1 : 0)
          expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
          const terminals = await page.evaluate(() => window.rove.terminal.list())
          expect(terminals.map(terminal => terminal.id).sort()).toEqual([first, second].sort())
          await page.evaluate(({ first, cycle, mode }) => window.rove.terminal.write(first, `printf '\\162etained-${cycle}-${mode}-%s\\n' "$ROVE_FRAME_PROOF"\n`), { first, cycle, mode })
          await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain(`retained-${cycle}-${mode}-${token}`)
        }
        await expect(page.locator('.terminal-session')).toHaveCount(2)
        await expect(page.locator(`[data-terminal-id="${first}"] .xterm-rows`)).toContainText(`retained-${cycle}-native-${token}`)
        await expect(page.getByRole('separator', { name: 'Resize terminal split' })).toHaveCount(1)
        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
        await expect(settings.getByRole('button', { name: 'Terminal', exact: true })).toBeVisible()
        await settings.getByRole('button', { name: 'Close', exact: true }).click()
      }
      const sidebar = page.locator('#rove-agent-panel-content')
      const separator = page.getByRole('separator', { name: 'Resize Agent sidebar', exact: true })
      await separator.focus()
      const initialWidth = await sidebar.evaluate(element => element.getBoundingClientRect().width)
      await separator.press('ArrowLeft')
      await expect.poll(() => sidebar.evaluate(element => element.getBoundingClientRect().width)).toBeGreaterThan(initialWidth)
      const chosenWidth = await sidebar.evaluate(element => element.getBoundingClientRect().width)
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await expect(sidebar).toBeHidden()
      for (const mode of ['alternate', 'native']) {
        await controls.getByRole('button', { name: `Use ${mode} frame`, exact: true }).click()
        await expect(controls.getByRole('status')).toHaveText('Frame: ' + mode)
        await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true, includeHidden: true })).toHaveText('Draft survives frame replacement')
        expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
      }
      await expect(sidebar).toBeHidden()
      await page.getByRole('button', { name: 'Show Agent sidebar', exact: true }).click()
      await expect.poll(async () => Math.abs(await sidebar.evaluate(element => element.getBoundingClientRect().width) - chosenWidth)).toBeLessThan(3)
      await expect(page.getByLabel('Attached terminal context')).toContainText(token)
      expect((await page.evaluate(() => window.rove.terminal.list())).map(row => row.id).sort()).toEqual([first, second].sort())
      const count = model.requests.length
      await input.press('Enter')
      await expect.poll(() => model.requests.length).toBe(count + 1)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(count + 1)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain(token)
      await page.getByRole('button', { name: 'Close Terminal 2', exact: true }).click()
      await expect.poll(() => page.evaluate(async () => (await window.rove.terminal.list()).length)).toBe(1)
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
      await page.screenshot({ path: `.artifacts/application-composition/${capabilities ? 'native-capabilities' : 'layout'}-${managed ? 'installed' : 'source'}.png` })
      await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1000, 760))
      await page.screenshot({ path: `.artifacts/application-composition/${capabilities ? 'native-capabilities' : 'layout'}-${managed ? 'installed' : 'source'}-narrow.png` })
      await app!.close(); app = undefined
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      await exercise()
      await app!.close(); app = undefined
      expect(errors).toEqual([])
      expect(stderr).not.toMatch(/host request pipe is unavailable|Client did not finish closing|rove:terminal:close:|EBADF/)
    } catch (error) { console.error(stderr, errors); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
