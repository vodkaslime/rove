import { conversationAction } from './workbench-actions.js'
import { test, expect, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { remoteManagementFixture } from './remote-management-fixture.js'
import { sshServerFixture } from './ssh-server-fixture.js'
import { RemoteHostClient } from '../apps/desktop/electron/remote-host-client.js'
import { invokeHost } from '../apps/desktop/electron/native-host-request.js'
import { seedDeletionFamily } from '../apps/desktop/test/fixtures/conversation-deletion-seed.js'
import { selectConversation } from './conversation.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`

export function remoteClientManagementScenarios(executable?: () => string) {
test('independent SSH desktops retain their work through competing package changes, core conflicts, failed candidates and shared conversation deletion', async () => {
  test.setTimeout(720000)
  const a = await remoteManagementFixture(executable?.()), b = await remoteManagementFixture(executable?.()), ssh = await sshServerFixture({ isolatedHome: true })
  const workspace = join(ssh.remoteHome!, 'shared management project 雪')
  const home = join(ssh.remoteHome!, '.local/share/rove/remote/projects', createHash('sha256').update(workspace).digest('hex'))
  const state = join(home, 'host.json'), patch = join(home, 'profiles/desktop/cordis.patch.yml')
  const patchSource = () => readFile(patch, 'utf8').catch(error => { if (error.code === 'ENOENT') return null; throw error })
  const parent = 'shared-management-parent', child = 'shared-management-child', branch = 'shared-management-branch', other = 'shared-management-other'
  const artifacts = test.info().outputPath('reviewed')
  const record = async () => JSON.parse(await readFile(state, 'utf8')) as { loginUrl: string; info: { instanceId: string } }
  const managers: Page[] = []
  const editors = (page: Page) => page.getByRole('textbox', { name: 'Core configuration YAML', exact: true })
  const apply = (page: Page) => page.getByRole('button', { name: 'Apply and restart', exact: true })
  const row = (page: Page) => page.locator('#plugins li').filter({ hasText: '@rove-example/shared-remote-view' })
  const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
  async function archive(version: string, broken = false) {
    const directory = join(a.root, 'archives', version), name = '@rove-example/shared-remote-view'
    await mkdir(join(directory, 'package'), { recursive: true })
    await writeFile(join(directory, 'package/package.json'), JSON.stringify({ name, version, type: 'module', exports: { '.': './index.js' }, dsh: { bundle: { patch: './cordis.patch.yml' } } }))
    await writeFile(join(directory, 'package/cordis.patch.yml'), JSON.stringify([{ insert: [{ id: 'shared-remote-view', name }] }]))
    await writeFile(join(directory, 'package/index.js'), broken ? "export function apply() { throw new Error('Shared remote candidate needs repair') }\n"
      : `export const inject = ['moduleViews']; export function apply(ctx) { ctx.moduleViews.publish({ module: 'shared-remote-view', title: 'Shared package view', text: ${JSON.stringify('Shared package ' + version)}, values: {} }); }\n`)
    const file = join(directory, 'package.tgz')
    await tar.c({ gzip: true, file, cwd: directory }, ['package'])
    return file
  }
  async function unlock(page: Page) {
    const prompt = page.getByRole('dialog', { name: 'SSH authentication', exact: true })
    await prompt.getByLabel('SSH response', { exact: true }).fill(ssh.passphrase)
    await prompt.getByRole('button', { name: 'Continue', exact: true }).click()
  }
  async function connect(fixture: typeof a, local: Page) {
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const form = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await form.getByLabel('Connection method', { exact: true }).selectOption('ssh-project')
    await form.getByLabel('SSH destination', { exact: true }).fill(ssh.destination)
    await form.getByLabel('Remote project directory', { exact: true }).fill(workspace)
    await form.getByText('SSH file options', { exact: true }).click()
    await form.getByLabel('SSH configuration file', { exact: true }).fill(ssh.configFile)
    await form.getByRole('button', { name: 'Connect', exact: true }).click()
    const opening = fixture.app.waitForEvent('window', { timeout: 180000 })
    await unlock(local)
    const remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    await expect(form).toHaveCount(0)
    return remote
  }
  async function reconnect(page: Page) {
    const recovery = page.getByRole('region', { name: 'Remote connection recovery' })
    await expect(recovery).toBeVisible()
    await recovery.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await unlock(page)
    await expect(ready(page)).toHaveCount(1, { timeout: 120000 })
  }
  async function manager(fixture: typeof a, remote: Page) {
    await fixture.focus(remote, true)
    const opening = fixture.app.waitForEvent('window')
    await fixture.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('remote-plugins')!.click())
    const page = await opening; managers.push(page)
    await expect(page.locator('#description')).toContainText(workspace)
    await expect(editors(page)).toBeEditable()
    return page
  }
  async function shellProof(page: Page, destination: string, marker: string) {
    const id = (await ready(page).getAttribute('data-terminal-id'))!
    await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id,
      command: `printf '%s:%s' "$$" "$PWD" > ${quote(destination)}; printf '${marker}\\n'\n` })
    await expect.poll(() => read(destination)).toMatch(/^\d+:/)
    await expect(ready(page).locator('.xterm-rows')).toContainText(marker)
    return { id, proof: await read(destination) }
  }
  async function packageVisible(page: Page) {
    await page.getByRole('tab', { name: 'Shared package view', exact: true }).click()
    await expect(page.getByRole('tabpanel', { name: 'Shared package view', exact: true })).toContainText('Shared package 1.0.0')
  }
  async function reloadProfile(page: Page) {
    await page.getByRole('button', { name: 'Reload saved configuration', exact: true }).click()
    await page.getByRole('button', { name: 'Discard edits and reload', exact: true }).click()
    await expect(editors(page)).toHaveValue((await patchSource()) ?? '[]\n')
  }
  try {
    await mkdir(workspace); await mkdir(artifacts, { recursive: true }); await ssh.trust()
    await seedDeletionFamily(join(home, 'application-data'), workspace, parent, child, branch, other)
    // Use actual window-switcher activation on the private Xwayland display;
    // Wayland denies background applications unsolicited activation.
    const nativePlatform = process.platform === 'linux' ? 'x11' : undefined
    const localA = await a.launch({ nativePlatform }), localB = await b.launch({ nativePlatform })
    const localBeforeA = await shellProof(localA, join(a.root, 'local-before'), 'local-first-ready')
    const localBeforeB = await shellProof(localB, join(b.root, 'local-before'), 'local-second-ready')
    const first = await connect(a, localA), original = await record()
    const second = await connect(b, localB)
    const originalPatch = await patchSource()
    expect((await record()).info.instanceId).toBe(original.info.instanceId)
    const client = await RemoteHostClient.connect(original.loginUrl)
    try { await invokeHost(client, undefined, 'rove:model:configure', { provider: 'fixture', model: 'shared-manager', endpoint: a.env.ROVE_BASE_URL }) }
    finally { client.disconnect() }
    await first.evaluate(() => window.rove.modules.create({ name: 'shared-kept-module', description: 'Retain across two desktop transactions', template: 'note' }))
    await selectConversation(first, other); await selectConversation(second, parent)
    await input(first).fill('First desktop retained draft')
    await input(second).fill('Second desktop deleted-family draft')
    await selectConversation(second, other)
    await input(second).fill('Second desktop independent draft')
    await selectConversation(second, parent)
    for (const [page, name] of [[first, 'first'], [second, 'second']] as const) {
      await shellProof(page, join(workspace, name + '-before'), name + '-remote-before')
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    }
    const managerA = await manager(a, first), managerB = await manager(b, second)
    console.info('Two-client SSH: independent desktops and native managers connected.')
    const competing = '- id: bash\n  config:\n    maxOutputBytes: 73\n'
    await editors(managerB).fill(competing)
    await a.app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) }, await archive('1.0.0'))
    await managerA.getByRole('button', { name: 'Install from file…', exact: true }).click()
    // Observe the real original controller lock while its package transaction
    // runs, then contend from the second independent SSH master and native UI.
    await expect.poll(() => read(join(home, 'host-control.lock'))).toMatch(/^\d+\n$/)
    await apply(managerB).click()
    await expect(managerB.locator('#profile-error')).toContainText('another package transaction is active', { timeout: 60000 })
    await expect(editors(managerB)).toHaveValue(competing)
    await expect(row(managerA)).toContainText('1.0.0', { timeout: 180000 })
    await expect(managerA.locator('#package-progress')).toHaveAttribute('data-phase', 'completed')
    await expect(ready(first)).toHaveCount(1, { timeout: 30000 })
    await reconnect(second)
    await expect(input(first)).toHaveText('First desktop retained draft')
    await expect(input(second)).toHaveText('Second desktop deleted-family draft')
    await packageVisible(first); await packageVisible(second)
    expect(await patchSource()).toBe(originalPatch)
    console.info('Two-client SSH: installation, competing transaction refusal and independent draft recovery passed.')
    await managerB.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(row(managerB)).toContainText('1.0.0')
    // Its original revision predates the installed dependency change. The
    // same editor must preserve this draft and require an explicit reload.
    await apply(managerB).click()
    await expect(managerB.locator('#profile-error')).toContainText('installed packages changed', { timeout: 60000 })
    await expect(editors(managerB)).toHaveValue(competing)
    await expect(ready(second)).toHaveCount(1, { timeout: 30000 })
    await reloadProfile(managerB)
    await editors(managerB).fill(competing)
    await apply(managerB).click()
    await expect(managerB.locator('#package-progress')).toHaveAttribute('data-phase', 'completed', { timeout: 180000 })
    expect(await read(patch)).toBe(competing)
    await expect(ready(second)).toHaveCount(1, { timeout: 30000 })
    await reconnect(first)
    await expect(input(first)).toHaveText('First desktop retained draft')
    await first.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = first.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Plugins', exact: true }).click()
    await settings.getByRole('button', { name: 'Show settings: Shell', exact: true }).click()
    await expect(settings.getByLabel('Output cap per stream (bytes)', { exact: true })).toHaveValue('73')
    await settings.getByRole('button', { name: 'Close', exact: true }).click()
    console.info('Two-client SSH: stale configuration refusal, explicit reload and shared configuration application passed.')
    await a.app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) }, await archive('2.0.0', true))
    await row(managerA).getByRole('button', { name: 'Replace from file…', exact: true }).click()
    await expect(managerA.locator('#package-progress')).toHaveAttribute('data-phase', 'failed', { timeout: 180000 })
    await expect(managerA.locator('#status')).toContainText('Shared remote candidate needs repair')
    await expect(row(managerA)).toContainText('1.0.0')
    await expect(ready(first)).toHaveCount(1, { timeout: 30000 })
    await reconnect(second)
    for (const page of [first, second]) await packageVisible(page)
    expect(await read(patch)).toBe(competing)
    await managerA.screenshot({ path: join(artifacts, 'rejected-candidate.png') })
    await managerB.screenshot({ path: join(artifacts, 'second-manager-retained.png') })
    console.info('Two-client SSH: rejected plugin replacement restored the original package for both desktops.')
    await selectConversation(first, parent)
    await expect(input(second)).toHaveText('Second desktop deleted-family draft')
    await a.app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async (...args: unknown[]) => {
        const options = args.at(-1) as { title?: string }
        if (options.title !== 'Delete remote conversation') throw new Error('Unexpected native confirmation')
        return { response: 0, checkboxChecked: false }
      }
    })
    await first.getByRole('button', { name: 'Conversations', exact: true }).click()
    await conversationAction(first.getByRole('dialog', { name: 'Conversations', exact: true }), parent, 'Delete')
    await expect.poll(async () => {
      try { return (await first.evaluate(() => window.rove.sessions.deleted())).includes(parent) } catch { return false }
    }, { timeout: 90000 }).toBe(true)
    await expect(ready(first)).toHaveCount(1, { timeout: 30000 })
    await reconnect(second)
    for (const page of [first, second]) {
      expect(await page.evaluate(() => window.rove.sessions.current())).not.toBe(parent)
      expect(await page.evaluate(id => localStorage.getItem(`dsh.conversation.${id}`), parent)).toBeNull()
      await page.getByRole('button', { name: 'Conversations', exact: true }).click()
      const conversations = page.getByRole('dialog', { name: 'Conversations', exact: true })
      await expect(conversations.locator(`[data-session-id="${parent}"]`)).toHaveCount(0)
      await expect(conversations.locator(`[data-session-id="${child}"]`)).toHaveCount(0)
      await expect(conversations.locator(`[data-session-id="${branch}"]`)).toBeVisible()
      await conversations.getByRole('button', { name: 'Close', exact: true }).click()
      await selectConversation(page, other)
    }
    await expect(input(first)).toHaveText('First desktop retained draft')
    await expect(input(second)).toHaveText('Second desktop independent draft')
    expect((await second.evaluate(() => window.rove.modules.inspect('shared-kept-module'))).source).toContain('Retain across two desktop transactions')
    console.info('Two-client SSH: shared conversation deletion and retained independent drafts passed.')
    await managerB.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(row(managerB)).toContainText('1.0.0')
    await row(managerB).getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(row(managerB)).toHaveCount(0, { timeout: 180000 })
    await expect(managerB.locator('#package-progress')).toHaveAttribute('data-phase', 'completed')
    await expect(ready(second)).toHaveCount(1, { timeout: 30000 })
    await reconnect(first)
    for (const [page, name] of [[first, 'first'], [second, 'second']] as const) {
      await page.getByRole('tab', { name: 'Terminal 1', exact: true }).click()
      await expect(ready(page).locator('.xterm-rows')).toContainText(name + '-remote-before')
      await expect(page.getByText('Shared package 1.0.0', { exact: true })).toHaveCount(0)
      const after = await shellProof(page, join(workspace, name + '-after'), name + '-remote-after')
      expect(after.proof).not.toBe(await read(join(workspace, name + '-before')))
    }
    expect((await shellProof(localA, join(a.root, 'local-after'), 'local-first-retained')).proof).toBe(localBeforeA.proof)
    expect((await shellProof(localB, join(b.root, 'local-after'), 'local-second-retained')).proof).toBe(localBeforeB.proof)
    expect(await read(join(home, 'desktop/pending.json'))).toBe('')
    expect(await read(join(home, 'host-control.lock'))).toBe('')
    await first.screenshot({ path: join(artifacts, 'first-recovered.png') })
    await second.screenshot({ path: join(artifacts, 'second-recovered.png') })
  } catch (error) {
    for (const [index, page] of managers.entries()) if (!page.isClosed()) {
      await test.info().attach(`manager-${index}`, { body: await page.locator('body').innerText(), contentType: 'text/plain' })
      await page.screenshot({ path: test.info().outputPath(`manager-${index}-failed.png`), fullPage: true })
    }
    throw error
  } finally {
    try { await a.close() } finally {
      try { await b.close() } finally {
        try {
          if (await read(state)) {
            const client = await RemoteHostClient.connect((await record()).loginUrl)
            try { await client.stop() } finally { client.disconnect() }
            await expect.poll(() => read(state)).toBe('')
          }
        } finally { await ssh.close() }
      }
    }
  }
})
}
