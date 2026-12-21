import { openWorkspacePicker } from './workbench-actions.js'
import { test, expect, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import type { ServerResponse } from 'node:http'
import { attachmentFixture } from './attachment-scenarios.js'
import { remotePackageFixture } from './remote-package-fixture.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`

test('a remote native workspace keeps its own plugin bundles, browser data and live shells across disconnection', async () => {
  test.setTimeout(120000)
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-workspace-'))
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  let remotePage: Page | undefined
  try {
    const plugins = await remotePackageFixture(root)
    host = await remoteWorkspaceHost(root, { ROVE_PLUGIN_CONFIG: plugins.config })
    await host.invoke('rove:model:configure', { provider: 'fixture', model: 'remote-draft-fixture', endpoint: f.env.ROVE_BASE_URL })
    const local = await f.launch()
    await expect(ready(local)).toHaveCount(1)
    const localId = await ready(local).getAttribute('data-terminal-id')
    await local.evaluate(() => localStorage.setItem('remote-isolation-proof', 'local'))
    await local.getByRole('textbox', { name: 'Message to agent' }).fill('Local unsent draft')
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const dialog = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await dialog.getByLabel('Host sign-in URL').fill('invalid-address')
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('Enter the sign-in URL')
    await dialog.getByLabel('Host sign-in URL').fill(host.loginUrl)
    const opening = f.app.waitForEvent('window')
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    const remote = remotePage = await opening
    await expect(remote.getByRole('heading', { name: 'Workspace control' })).toBeVisible({ timeout: 30000 })
    await expect(dialog).toHaveCount(0)
    await expect(ready(remote)).toHaveCount(1)
    await expect(remote.getByRole('button', { name: 'Remote connection', exact: true })).toContainText(host.info.hostname)
    await expect(remote.getByRole('button', { name: 'Saved profiles', exact: true })).toHaveCount(0)
    expect(await remote.evaluate(() => localStorage.getItem('remote-isolation-proof'))).toBeNull()
    await remote.evaluate(() => localStorage.setItem('remote-isolation-proof', 'remote'))
    const counter = remote.getByRole('region', { name: 'Remote counter', exact: true })
    await expect(counter).toBeVisible()
    await expect(local.getByRole('region', { name: 'Remote counter', exact: true })).toHaveCount(0)
    await counter.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter.getByLabel('Count', { exact: true })).toHaveText('1')
    const id = (await ready(remote).getAttribute('data-terminal-id'))!
    await remote.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id,
      command: `export ROVE_REMOTE_PROOF=retained; printf '%s|%s|%s' "$$" "$ROVE_REMOTE_PROOF" "$PWD" > ${quote(join(root, 'before'))}\n` })
    await expect.poll(() => read(join(root, 'before'))).toContain(`|retained|${root}`)
    const proof = await read(join(root, 'before'))
    const attachment = Buffer.from('remote file bytes: αβγ\n')
    await remote.getByLabel('Choose images or files').setInputFiles({ name: 'remote-unsent.txt', mimeType: 'text/plain', buffer: attachment })
    const digest = createHash('sha256').update(attachment).digest('hex')
    await expect.poll(() => read(join(root, '.rove-data/attachments/v1/files', digest.slice(0, 2), digest, 'remote-unsent.txt'))).toBe(attachment.toString())
    await remote.getByRole('textbox', { name: 'Message to agent' }).fill('Remote unsent draft')
    await remote.getByRole('button', { name: 'Remote connection', exact: true }).click()
    await remote.getByRole('dialog', { name: 'Remote connection' }).getByRole('button', { name: 'Disconnect', exact: true }).click()
    await expect(remote.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible()
    await remote.screenshot({ path: '.artifacts/remote-workspace-windows/recovery.png' })
    await expect(local.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Local unsent draft')
    await expect(ready(local)).toHaveAttribute('data-terminal-id', localId!)
    expect(await host.invoke('rove:terminal:list', root)).toEqual(expect.arrayContaining([expect.objectContaining({ id })]))
    await remote.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(ready(remote)).toHaveAttribute('data-terminal-id', id)
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Remote unsent draft')
    await expect(remote.getByRole('group', { name: 'Pending attachments' })).toContainText('remote-unsent.txt')
    await expect(counter.getByLabel('Count', { exact: true })).toHaveText('1')
    expect(await remote.evaluate(() => localStorage.getItem('remote-isolation-proof'))).toBe('remote')
    expect(await local.evaluate(() => localStorage.getItem('remote-isolation-proof'))).toBe('local')
    await remote.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id,
      command: `printf '%s|%s|%s' "$$" "$ROVE_REMOTE_PROOF" "$PWD" > ${quote(join(root, 'after'))}\n` })
    await expect.poll(() => read(join(root, 'after'))).toBe(proof)
    const secondProject = join(root, 'another project')
    await mkdir(secondProject)
    await openWorkspacePicker(remote)
    await remote.getByRole('dialog', { name: 'Workspaces', exact: true }).getByRole('button', { name: 'Open folder…', exact: true }).click()
    const browser = remote.getByRole('dialog', { name: 'Select Workspace Directory', exact: true })
    await expect(browser).toBeVisible()
    await browser.getByRole('button', { name: 'Edit path', exact: true }).click()
    await browser.getByRole('textbox', { name: 'Edit path', exact: true }).fill(secondProject)
    await browser.getByRole('textbox', { name: 'Edit path', exact: true }).press('Enter')
    await expect(browser.getByRole('button', { name: 'Open', exact: true })).toBeEnabled()
    await browser.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(browser).toHaveCount(0)
    await expect.poll(async () => (await remote.evaluate(() => window.rove.state())).workspace.rootDir).toBe(secondProject)
    await expect(ready(remote)).toHaveCount(1)
    const secondId = (await ready(remote).getAttribute('data-terminal-id'))!
    expect(secondId).not.toBe(id)
    await remote.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: secondId,
      command: `pwd > ${quote(join(secondProject, 'directory-proof'))}\n` })
    await expect.poll(() => read(join(secondProject, 'directory-proof'))).toBe(secondProject + '\n')
    await openWorkspacePicker(remote)
    await remote.getByRole('dialog', { name: 'Workspaces', exact: true }).locator('[data-workspace-path]').filter({ hasText: root }).filter({ hasNotText: secondProject }).locator('.session-select').click()
    await expect(ready(remote)).toHaveAttribute('data-terminal-id', id)
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Remote unsent draft')
    await mkdir('.artifacts/remote-workspace-windows', { recursive: true })
    await remote.screenshot({ path: '.artifacts/remote-workspace-windows/connected.png' })
    await remote.close()
    await expect.poll(() => host!.invoke('rove:terminal:list', root)).toEqual([])
    await expect.poll(() => host!.invoke('rove:terminal:list', secondProject)).toEqual([])
    await expect(ready(local)).toHaveAttribute('data-terminal-id', localId!)
    expect((await host.invoke('rove:host:describe'))).toMatchObject({ instanceId: host.info.instanceId })
  } catch (error) {
    if (remotePage && !remotePage.isClosed()) {
      await writeFile('.artifacts/remote-workspace-windows/window-failure.txt', await remotePage.locator('body').innerText())
      await remotePage.screenshot({ path: '.artifacts/remote-workspace-windows/window-failure.png' })
    }
    throw error
  } finally {
    if (test.info().status !== test.info().expectedStatus && host) console.error(host.diagnostics())
    try { await f.close() } finally { await host?.stop(); await rm(root, { recursive: true, force: true }) }
  }
})

test('remote model settings belong to the Host and an Agent completes module creation while its window is disconnected', async () => {
  test.setTimeout(120000)
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  const model = await planningFixture()
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-agent-window-'))
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  let held: ServerResponse | undefined
  try {
    host = await remoteWorkspaceHost(root)
    const local = await f.launch()
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const dialog = local.getByRole('dialog', { name: 'Connect to Host' })
    await dialog.getByLabel('Host sign-in URL').fill(host.loginUrl)
    const opening = f.app.waitForEvent('window')
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    const remote = await opening
    await expect(remote.getByRole('heading', { name: 'Workspace control' })).toBeVisible({ timeout: 30000 })
    await remote.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = remote.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Models', exact: true }).click()
    await expect(settings).toContainText('stored on the remote Host')
    await settings.getByRole('button', { name: 'Add a custom provider', exact: true }).click()
    await settings.getByLabel('Provider ID', { exact: true }).fill('remote-fixture')
    await settings.getByLabel('Display name', { exact: true }).fill('Remote fixture')
    await settings.getByLabel('Base URL', { exact: true }).fill(model.endpoint + '/v1')
    await settings.getByLabel('API protocol', { exact: true }).selectOption('openai-completions')
    await settings.getByLabel('API key', { exact: true }).fill('remote-fixture-key')
    await settings.getByRole('button', { name: 'Add model', exact: true }).click()
    await settings.getByLabel('Model ID 1', { exact: true }).fill('remote-fixture')
    await settings.getByRole('button', { name: 'Create provider', exact: true }).click()
    await expect(settings.getByRole('button', { name: 'Edit Remote fixture (remote-fixture)', exact: true })).toBeVisible()
    await settings.getByRole('button', { name: 'Close', exact: true }).click()
    await remote.getByRole('button', { name: /^Select model/ }).click()
    await remote.getByRole('menuitem', { name: /^Model/ }).click()
    await remote.getByRole('group', { name: 'Remote fixture', exact: true }).getByRole('menuitemradio', { name: 'remote-fixture', exact: true }).click()
    expect(await read(join(root, '.rove-data/settings.json'))).toContain('Remote fixture')
    expect(await read(join(root, '.rove-data/.credentials.yaml'))).toContain('remote-fixture-key')
    expect(await read(join(f.root, 'profile/.credentials.yaml'))).not.toContain('remote-fixture-key')
    model.respond((_body, response) => {
      if (model.requests.length === 1) planningTool(response, 'cordis_define', {
        plugin: { kind: 'new', idPrefix: 'remote' }, name: 'remote-work', purpose: 'A remote workspace capability', code: {
          host: `return { inject: ['moduleViews'], apply(ctx) {
            ctx.moduleViews.publish({ module: 'remote-work', title: 'Remote work', text: 'Remote Agent completed the capability', values: {} });
            ctx.effect(() => () => ctx.moduleViews.remove('remote-work'));
          } }`,
        },
      })
      else if (model.requests.length === 2) held = response
      else planningReply(response, 'The remote capability is running.')
    })
    await remote.getByRole('textbox', { name: 'Message to agent' }).fill('Create a remote workspace capability.')
    await remote.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => Boolean(held)).toBe(true)
    const plugin = (await remote.evaluate(() => window.rove.state())).plugins[0]!
    await remote.getByRole('button', { name: 'Remote connection', exact: true }).click()
    await remote.getByRole('dialog', { name: 'Remote connection' }).getByRole('button', { name: 'Disconnect', exact: true }).click()
    await expect(remote.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible()
    expect(held!.destroyed).toBe(false)
    planningTool(held!, 'cordis_run', { pluginId: plugin.pluginId, packageId: plugin.packageId, mode: 'run' }); held = undefined
    await expect.poll(async () => (await host!.invoke('rove:state') as { agentBusy: boolean }).agentBusy).toBe(false)
    await remote.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(remote.getByRole('heading', { name: 'Workspace control' })).toBeVisible()
    await expect.poll(async () => (await remote.evaluate(() => window.rove.state())).views.map(view => view.text)).toContain('Remote Agent completed the capability')
    const state = await remote.evaluate(() => window.rove.state())
    expect(state.plugins[0]!.pluginId).toBe(plugin.pluginId)
    expect(state.events.filter(event => event.type === 'user/message')).toHaveLength(1)
    expect(model.requests).toHaveLength(3)
    expect((await local.evaluate(() => window.rove.state())).plugins).toHaveLength(0)
    await remote.getByRole('button', { name: 'Modules', exact: true }).click()
    await remote.getByRole('article', { name: 'Plugin remote-work', exact: true }).getByRole('button', { name: 'Source and save', exact: true }).click()
    await remote.getByRole('dialog', { name: 'Plugin source', exact: true }).getByRole('button', { name: 'Save draft', exact: true }).click()
    await remote.getByRole('button', { name: 'Review draft', exact: true }).click()
    await remote.getByRole('dialog', { name: 'Review draft', exact: true }).getByRole('button', { name: 'Install and run', exact: true }).click()
    const saved = remote.getByRole('article', { name: /^(?:Saved|Project) module remote-work$/, exact: true })
    await expect(saved).toBeVisible()
    await remote.getByRole('button', { name: 'Modules', exact: true }).click()
    await remote.getByRole('textbox', { name: 'Message to agent' }).fill('Draft before Host restart')
    const originalTerminal = await ready(remote).getAttribute('data-terminal-id')
    const originalSession = state.sessionId
    await host.stop()
    await expect(remote.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible()
    host = await remoteWorkspaceHost(root)
    await remote.getByLabel('Host sign-in URL', { exact: true }).fill(host.loginUrl)
    await remote.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(remote.getByRole('heading', { name: 'Workspace control' })).toBeVisible()
    await expect(remote.getByText('The remote Host restarted. Restored terminals start new shells.', { exact: true })).toBeVisible()
    await expect(ready(remote)).toHaveCount(1)
    expect(await ready(remote).getAttribute('data-terminal-id')).not.toBe(originalTerminal)
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Draft before Host restart')
    expect((await remote.evaluate(() => window.rove.state())).sessionId).toBe(originalSession)
    await remote.getByRole('button', { name: 'Modules', exact: true }).click()
    await saved.getByRole('button', { name: 'Review source', exact: true }).click()
    await remote.getByRole('dialog', { name: 'Review module', exact: true }).getByRole('button', { name: 'Run module', exact: true }).click()
    await expect.poll(async () => (await remote.evaluate(() => window.rove.state())).views.map(view => view.text)).toContain('Remote Agent completed the capability')
    await saved.getByRole('button', { name: 'Disable', exact: true }).click()
    await expect.poll(async () => (await remote.evaluate(() => window.rove.state())).views).toEqual([])
    model.respond((_body, response) => planningReply(response, 'The remote model route was restored.'))
    await remote.getByRole('textbox', { name: 'Message to agent' }).fill('Confirm the saved remote model route.')
    await remote.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(remote.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('The remote model route was restored.')
    expect(model.requests).toHaveLength(4)
  } finally {
    held?.destroy()
    if (test.info().status !== test.info().expectedStatus && host) console.error(host.diagnostics())
    try { await f.close() } finally { await host?.stop(); await model.close(); await rm(root, { recursive: true, force: true }) }
  }
})
