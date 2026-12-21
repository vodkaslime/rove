import { openWorkspacePicker } from './workbench-actions.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { cp, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { planningFixture, planningReply } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { nativePickerEnvironment } from './native-picker-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const name = '@rove-fixture/host-composition'
const targets = ['settings', 'credentials', 'storage-json', 'storage-domain', 'session-persistence', 'session-controller', 'agents', 'llm']

/** Real Host Loader controls travel through the original strict Remote transport. */
async function change(page: Page, target: string, mode: 'disabled' | 'alternate' | 'original') {
  return page.evaluate(async ({ target, mode }) => {
    const rpcId = crypto.randomUUID()
    const response = await window.rove.remote.request(rpcId, '/api/hostComposition/change', {
      type: 'client-request', rpcId, method: 'hostComposition/change', payload: { args: { target, mode } },
    }) as { result: { ok: boolean; value?: { active: boolean; owner: string; failures: string[] } } }
    if (!response.result.ok || !response.result.value) throw new Error(JSON.stringify(response))
    return response.result.value
  }, { target, mode })
}

export function hostCompositionScenarios(managed: boolean, mode: 'idle' | 'active' | 'withdrawn-close' | 'terminal-controls' = 'idle') {
  const active = mode === 'active'
  const selected = active ? ['session-controller', 'agents', 'llm'] : mode === 'terminal-controls' ? ['agents', 'session-controller', 'session-persistence', 'settings', 'storage-domain'] : mode === 'withdrawn-close' ? ['settings', 'storage-domain', 'session-persistence', 'agents'] : targets
  for (const target of selected) test(`Host ${target} replacement ${active ? 'cancels active work and ' : ''}restores conversation, uploads and terminal work${mode === 'withdrawn-close' ? ' and closes while withdrawn' : mode === 'terminal-controls' ? ' with terminal controls while withdrawn' : ''}`, async () => {
    test.setTimeout(managed ? 240000 : 150000)
    const root = await mkdtemp(join(tmpdir(), 'rove-host-composition-'))
    const workspace = join(root, 'workspace'), author = join(root, 'author'), source = join(author, 'package')
    const launchWorkspace = mode === 'terminal-controls' ? join(root, 'launch workspace') : workspace
    await mkdir(workspace)
    if (launchWorkspace !== workspace) await mkdir(launchWorkspace)
    await cp(resolve('tests/fixtures/host-composition'), source, { recursive: true })
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const compose = (specifier: string) => [{ insert: [{ id: 'host-composition-fixture', name: specifier }] }]
    await writeFile(join(source, 'package.json'), JSON.stringify({
      name, version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './typert': './schema.js', './package.json': './package.json' },
      dependencies: { '@deepseek-ai/dsh-typert-protocol': '0.1.5-alpha.2', zod: '^4.6.7' },
      dsh: { bundle: { patch: './cordis.patch.yml' } },
    }))
    await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify(compose(name)))
    const patch = join(root, 'host-composition.patch.yml')
    if (registry) {
      const archive = join(author, 'fixture.tgz')
      await tar.c({ gzip: true, file: archive, cwd: author }, ['package'])
      await registry.publishArchive(archive)
      await rm(author, { recursive: true, force: true })
    } else {
      for (const dependency of ['@deepseek-ai/dsh-typert-protocol', 'zod']) {
        const destination = join(root, 'node_modules', dependency)
        await mkdir(dirname(destination), { recursive: true })
        await symlink(dirname(require.resolve(`${dependency}/package.json`)), destination, 'dir')
      }
      const packageLink = join(root, 'node_modules', name)
      await mkdir(dirname(packageLink), { recursive: true })
      await symlink(source, packageLink, 'dir')
      await writeFile(patch, JSON.stringify([{ id: 'host-composition-fixture', name }]))
    }
    const picker = mode === 'terminal-controls' ? await nativePickerEnvironment(root) : {}
    const env: NodeJS.ProcessEnv = { ...process.env, ...picker, SHELL: '/bin/bash', ROVE_WORKSPACE: launchWorkspace, ROVE_MODEL: 'host-composition', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: 'host-composition-fixture-key' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_PLUGIN_CONFIG = patch
    let app: ElectronApplication | undefined, page: Page
    let applicationPath = resolve('apps/desktop'), stderr = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: registry ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-40000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    }
    const exercise = async () => {
      if (mode === 'terminal-controls' && (await page.evaluate(() => window.rove.state())).workspace.rootDir !== workspace) {
        await writeFile(env.ROVE_TEST_PICKER_FILE!, JSON.stringify(workspace))
        await openWorkspacePicker(page)
        await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
        await expect(page.locator('.workspace-chip')).toHaveText(workspace)
        await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
      }
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      const id = (await page.evaluate(() => window.rove.state())).sessionId
      const first = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
      const token = crypto.randomUUID().slice(0, 10)
      const reply = 'Completed Host ' + token
      model.respond((_body, response) => planningReply(response, reply))
      await page.evaluate(({ first, token }) => window.rove.terminal.write(first, `ROVE_HOST_PROOF='${token}'; printf '\\162eady-%s\\n' "$ROVE_HOST_PROOF"\n`), { first, token })
      await expect.poll(() => page.evaluate(async first => (await window.rove.terminal.capture(first)).text, first)).toContain('ready-' + token)
      const count = mode === 'terminal-controls' ? await page.locator('.terminal-session').count() + 1 : 2
      await page.getByRole('button', { name: 'Split right', exact: true }).click()
      await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(count)
      const terminals = await page.evaluate(async () => (await window.rove.terminal.list()).map(row => row.id).sort())
      await input.fill('Remember Host replacement ' + token)
      await input.press('Enter')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText(reply)
      const historicalReply = page.locator('[data-chat-flow-kind="assistant-step"]').filter({ hasText: reply })
      let before = model.requests.length
      for (let cycle = 0; cycle < 2; cycle++) {
        let disconnected = false
        if (active) {
          model.respond((_body, response) => { response.once('close', () => { disconnected = true }) })
          await input.fill('Hold this request during provider replacement ' + token + ' ' + cycle)
          await page.getByRole('button', { name: 'Run task', exact: true }).click()
          await expect.poll(() => model.requests.length).toBe(++before)
          await expect(page.getByRole('button', { name: 'Stop generating', exact: true })).toBeVisible()
        }
        await input.fill('Unsent Host draft ' + token)
        const disabled = await change(page, target, 'disabled')
        expect(disabled.active).toBe(false)
        expect(disabled.failures).toEqual([])
        if (active) await expect.poll(() => disconnected).toBe(true)
        if (mode === 'terminal-controls') {
          if (['agents', 'session-persistence', 'session-controller'].includes(target)) {
            await expect(page.evaluate(id => window.rove.modules.startup(id), id)).rejects.toThrow(/Conversations are unavailable/)
            await expect(page.evaluate(() => window.rove.modules.scan())).rejects.toThrow(/Conversations are unavailable/)
          }
          await page.getByRole('button', { name: '+ New terminal', exact: true }).click()
          await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(count + 1)
          let opened = (await page.evaluate(directory => window.rove.terminal.list(directory), workspace)).find(row => !terminals.includes(row.id))!
          expect(opened).toBeTruthy()
          expect((await page.evaluate(directory => window.rove.terminal.list(directory), launchWorkspace)).some(row => row.id === opened.id)).toBe(false)
          let pane = page.locator(`.terminal-session[data-terminal-id="${opened.id}"]`)
          const proof = `independent-${token}-${cycle}`
          await page.evaluate(({ id, proof }) => window.rove.terminal.write(id, `ROVE_INDEPENDENT='${proof}'; printf '\\162eady-%s\\n' "$ROVE_INDEPENDENT"\n`), { id: opened.id, proof })
          await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text.replaceAll('\n', ''), opened.id)).toContain('ready-' + proof)
          await page.evaluate(id => window.rove.terminal.write(id, "printf '\\160rove-directory:%s\\n' \"$PWD\"\n"), opened.id)
          await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text.replaceAll('\n', ''), opened.id)).toContain('prove-directory:' + workspace)
          await expect.poll(() => page.evaluate(id => window.rove.terminal.commands(id), opened.id)).not.toEqual([])
          await page.getByRole('button', { name: 'Rename', exact: true }).click()
          await page.getByLabel('Terminal name', { exact: true }).fill(proof)
          await page.getByRole('button', { name: 'Save name', exact: true }).click()
          await expect(page.getByRole('tab', { name: proof, exact: true })).toBeVisible()
          const previousId = opened.id
          await page.evaluate(id => window.rove.terminal.write(id, 'exit 0\n'), previousId)
          await expect(pane).toHaveAttribute('data-phase', 'exited')
          await pane.getByRole('button', { name: 'Restart shell', exact: true }).click()
          await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(count + 1)
          opened = (await page.evaluate(directory => window.rove.terminal.list(directory), workspace)).find(row => !terminals.includes(row.id))!
          expect(opened.id).not.toBe(previousId)
          pane = page.locator(`.terminal-session[data-terminal-id="${opened.id}"]`)
          await page.evaluate(({ id, proof }) => window.rove.terminal.write(id, `printf '\\162estarted-%s\\n' '${proof}'; printf '\\160rove-controls-pid:%s\\n' "$$"\n`), { id: opened.id, proof })
          await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text.replaceAll('\n', ''), opened.id)).toContain('restarted-' + proof)
          const text = (await page.evaluate(id => window.rove.terminal.capture(id), opened.id)).text.replaceAll('\n', '')
          const pid = Number(text.match(/prove-controls-pid:(\d+)/)?.[1])
          expect(pid).toBeGreaterThan(0)
          if (target === 'settings' || target === 'storage-domain') {
            await expect(pane.getByRole('alert')).toContainText('Terminal history is unavailable')
            await pane.getByRole('button', { name: 'Retry saving terminal history', exact: true }).click()
            await expect(pane.getByRole('alert')).toContainText('Terminal history storage is unavailable')
          }
          await page.getByRole('button', { name: 'Save layout', exact: true }).click()
          if (target === 'settings') {
            await expect(page.locator('.terminal-workspace').getByRole('alert').filter({ hasText: 'Workspace layout settings are unavailable' })).toBeVisible()
          } else {
            await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
            expect((await page.evaluate(directory => window.rove.layout.read(directory), workspace)).layout).toContain(proof)
          }
          if (cycle === 0) {
            await mkdir('.artifacts/terminal-providers', { recursive: true })
            await page.screenshot({ path: `.artifacts/terminal-providers/${target}-${managed ? 'installed' : 'source'}-withdrawn.png` })
          }
          await page.getByRole('button', { name: 'Close terminal', exact: true }).click()
          await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(count)
          expect((await page.evaluate(directory => window.rove.terminal.list(directory), workspace)).map(row => row.id).sort()).toEqual(terminals)
          await expect.poll(() => {
            try { process.kill(pid, 0); return true }
            catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false; throw error }
          }).toBe(false)
        }
        await page.evaluate(first => window.rove.terminal.write(first, `printf '\\162etained-%s\\n' "$ROVE_HOST_PROOF"\n`), first)
        await expect.poll(() => page.evaluate(async first => (await window.rove.terminal.capture(first)).text, first)).toContain('retained-' + token)
        for (const mode of ['alternate', 'original'] as const) {
          const result = await change(page, target, mode)
          expect(result.active).toBe(true)
          expect(result.failures).toEqual([])
          expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(id)
          await expect(input).toHaveText('Unsent Host draft ' + token)
          await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(count)
          expect(await page.evaluate(async () => (await window.rove.terminal.list()).map(row => row.id).sort())).toEqual(terminals)
          await expect(historicalReply).toHaveCount(1)
          if (active) {
            expect((await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
            await expect(page.getByRole('button', { name: 'Stop generating', exact: true })).toHaveCount(0)
          }
        }
      }
      expect(model.requests.length).toBe(before)
      model.respond((_body, response) => planningReply(response, 'Restored response ' + token))
      await page.getByLabel('Choose images or files').setInputFiles({ name: 'host-proof.txt', mimeType: 'text/plain', buffer: Buffer.from('Host upload ' + token) })
      await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('host-proof.txt')
      await input.fill('Continue with this uploaded file ' + token)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => model.requests.length).toBe(before + 1)
      await expect(input).toHaveText('')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Restored response ' + token)
      const messages = JSON.stringify(model.requests.at(-1)!.messages)
      expect(messages).toContain('Remember Host replacement ' + token)
      expect(messages).toContain('host-proof.txt')
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeDisabled()
      // A new live projection must reach the original control stream, beyond
      // merely rendering a recovered history page after remount.
      await input.fill('/plan')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      const plan = page.getByRole('button', { name: 'Plan mode on, press to turn off', exact: true })
      await expect(plan).toBeVisible()
      await plan.click()
      await expect(plan).toHaveCount(0)
      expect(model.requests.length).toBe(before + 1)
      if (active) {
        await mkdir('.artifacts/host-profile', { recursive: true })
        const diagnostics = await page.evaluate(() => window.rove.diagnostics.read())
        await writeFile(`.artifacts/host-profile/${target}-active-${managed ? 'installed' : 'source'}-${before}.json`, JSON.stringify(diagnostics, null, 2) + '\n')
        expect(diagnostics.dropped).toBe(0)
        expect(diagnostics.entries.length).toBeLessThanOrEqual(2)
        for (const entry of diagnostics.entries) {
          expect(entry.severity).toBe('warn')
          expect(entry.source).toBe('session-projection-cache')
          expect(entry.message).toBe(`session projection cache: turn/end write for "${id}" failed (cache stays stale): SessionHandleClosedError: session "${id}": flush on a closed handle`)
        }
      }
    }
    try {
      await launch()
      if (registry) {
        const opened = app!.waitForEvent('window')
        await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(item => item.label === 'Rove')!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
        const manager = await opened
        await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill(`${name}@1.0.0`)
        await manager.getByRole('button', { name: 'Install', exact: true }).click()
        await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90000 })
        await manager.close()
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      }
      await exercise()
      await mkdir('.artifacts/host-composition', { recursive: true })
      const screenshot = `${target}${mode === 'idle' ? '' : '-' + mode}-${managed ? 'installed' : 'source'}`
      await page!.screenshot({ path: `.artifacts/host-composition/${screenshot}.png` })
      if (target === 'session-controller') {
        await page!.setViewportSize({ width: 1100, height: 760 })
        await page!.screenshot({ path: `.artifacts/host-composition/${screenshot}-narrow.png` })
      }
      await app!.close(); app = undefined
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      await exercise()
      if (mode === 'terminal-controls' && registry) {
        const id = (await page!.evaluate(() => window.rove.state())).sessionId
        const requests = model.requests.length
        await change(page!, target, 'disabled')
        const opened = app!.waitForEvent('window')
        await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(row => row.label === 'Rove')!.submenu!.items.find(row => row.label === 'Desktop Plugins…')!.click())
        const manager = await opened
        await manager.getByRole('textbox', { name: 'Core configuration YAML', exact: true }).fill('# Restore configured providers.\n[]\n')
        await manager.getByRole('button', { name: 'Apply and restart', exact: true }).click()
        await expect(manager.getByRole('region', { name: 'Package operation', exact: true })).toHaveAttribute('data-phase', 'completed', { timeout: 90000 })
        await manager.close()
        await expect(page!.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
        expect((await page!.evaluate(() => window.rove.state())).sessionId).toBe(id)
        expect(model.requests.length).toBe(requests)
        await expect(page!.getByRole('textbox', { name: 'Message to agent', exact: true })).toBeVisible()
      }
      let terminalPid: number | undefined
      if (mode === 'withdrawn-close') {
        const id = (await page!.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
        const result = await change(page!, target, 'disabled')
        expect(result.active).toBe(false)
        expect(result.failures).toEqual([])
        await page!.evaluate(id => window.rove.terminal.write(id, "printf 'usable-before-quit\\n'; printf '\\160rove-close-pid:%s\\n' \"$$\"\n"), id)
        await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain('usable-before-quit')
        await expect.poll(async () => {
          const text = (await page!.evaluate(id => window.rove.terminal.capture(id), id)).text
          terminalPid = Number(text.match(/prove-close-pid:(\d+)/)?.[1]) || undefined
          return terminalPid
        }).toBeTruthy()
        if (target === 'settings' || target === 'storage-domain') {
          await expect(page!.locator('.terminal-session').first().getByRole('alert')).toContainText('Terminal history is unavailable')
        }
        const unavailable = page!.locator('.work-area > [role="alert"]').filter({ hasText: 'Conversations are unavailable' })
        if (target === 'settings') {
          // Settings withdrawal suspends persistence; the original Session
          // Controller and its current native projection remain available.
          await expect(unavailable).toHaveCount(0)
          expect((await page!.evaluate(() => window.rove.state())).agentBusy).toBe(false)
        } else {
          await expect(unavailable).toContainText('Your terminals remain usable.')
          await expect(unavailable).not.toContainText('Error invoking remote method')
        }
        await page!.screenshot({ path: `.artifacts/host-composition/${screenshot}-withdrawn.png` })
      }
      const applicationProcess = app!.process()
      await app!.close(); app = undefined
      expect(applicationProcess.exitCode).toBe(0)
      if (terminalPid !== undefined) await expect.poll(() => {
        try { process.kill(terminalPid!, 0); return true }
        catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false; throw error }
      }).toBe(false)
      // Withdrawing an original strict Remote definition terminally closes
      // its existing control stream. Preserve that upstream diagnostic;
      // subsequent original Session calls and canonical history must recover.
      const withdrawals = [
        '[session-controller] control stream failed: RemoteError: typert gateway: session/control: its strict definition was withdrawn and SRC fallback is forbidden',
        '[session-controller] control stream failed: RemoteError: typert gateway: session/control: active Service "sessionController" is unavailable',
      ]
      expect(errors.filter(error => !withdrawals.some(message => error.startsWith(message)))).toEqual([])
      const audit = mode === 'terminal-controls'
        ? stderr.replaceAll("Error occurred in handler for 'rove:terminal:history-save': Error: Terminal history storage is unavailable", '')
        : stderr
      expect(audit).not.toMatch(/host request pipe is unavailable|Client did not finish closing|rove:terminal:close:|EBADF|Cannot read properties of undefined|Terminal history storage is unavailable/)
    } catch (error) { console.error(stderr, errors); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
