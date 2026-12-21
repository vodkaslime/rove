import { test, expect, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { remoteManagementFixture } from './remote-management-fixture.js'
import { sshServerFixture } from './ssh-server-fixture.js'
import { RemoteHostClient } from '../apps/desktop/electron/remote-host-client.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })

/** Hold an actual candidate inside its plugin apply, without replacing the installer or shutdown path. */
export function remoteManagementClosureScenarios(resolveExecutable?: () => string) {
test('remote management retains an admitted transaction through manager replacement, workspace closure and application quit', async () => {
  test.setTimeout(360000)
  const f = await remoteManagementFixture(resolveExecutable?.())
  const ssh = await sshServerFixture({ isolatedHome: true })
  const workspace = join(ssh.remoteHome!, 'remote closure project')
  const home = join(ssh.remoteHome!, '.local/share/rove/remote/projects', createHash('sha256').update(workspace).digest('hex'))
  const state = join(home, 'host.json'), patch = join(home, 'profiles/desktop/cordis.patch.yml')
  const artifacts = test.info().outputPath('reviewed')
  const releases: string[] = []
  let manager: Page | undefined
  const record = async () => JSON.parse(await readFile(state, 'utf8')) as { loginUrl: string; info: { instanceId: string } }

  async function openRemote(local: Page) {
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const form = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await form.getByLabel('Connection method', { exact: true }).selectOption('ssh-project')
    await form.getByLabel('SSH destination', { exact: true }).fill(ssh.destination)
    await form.getByLabel('Remote project directory', { exact: true }).fill(workspace)
    await form.getByText('SSH file options', { exact: true }).click()
    await form.getByLabel('SSH configuration file', { exact: true }).fill(ssh.configFile)
    await form.getByRole('button', { name: 'Connect', exact: true }).click()
    const prompt = local.getByRole('dialog', { name: 'SSH authentication', exact: true })
    await prompt.getByLabel('SSH response', { exact: true }).fill(ssh.passphrase)
    const opening = f.app.waitForEvent('window', { timeout: 120000 })
    await prompt.getByRole('button', { name: 'Continue', exact: true }).click()
    const remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    return remote
  }

  async function openManager(remote: Page) {
    await f.focus(remote)
    expect(await f.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('remote-plugins')!.enabled)).toBe(true)
    const opening = f.app.waitForEvent('window')
    await f.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('remote-plugins')!.click())
    manager = await opening
    await expect(manager.locator('#description')).toContainText(workspace)
    return manager
  }

  async function candidate(label: string) {
    const entered = join(workspace, `${label}-entered`), release = join(workspace, `${label}-release`)
    releases.push(release)
    const path = join(workspace, `${label}.mjs`)
    await writeFile(path, `import { existsSync, writeFileSync } from 'node:fs';
export const inject = ['moduleViews'];
export async function apply(ctx) {
  if (!existsSync(${JSON.stringify(release)})) {
    writeFileSync(${JSON.stringify(entered)}, 'Candidate entered its original plugin lifecycle.\\n');
    while (!existsSync(${JSON.stringify(release)})) await new Promise(resolve => setTimeout(resolve, 25));
  }
  ctx.moduleViews.publish({ module: 'closure-proof', title: 'Closure proof', text: ${JSON.stringify(label)}, values: {} });
}
`)
    const source = JSON.stringify([{ insert: [{ id: `closure-${label}`, name: path }] }], null, 2) + '\n'
    const editor = manager!.getByRole('textbox', { name: 'Core configuration YAML', exact: true })
    await expect(editor).toBeEditable()
    await editor.fill(source)
    await manager!.getByRole('button', { name: 'Apply and restart', exact: true }).click()
    await expect.poll(() => read(entered), { timeout: 180000 }).toContain('Candidate entered')
    await expect(manager!.locator('#progress-bar')).toBeVisible()
    return { source, release }
  }

  try {
    await mkdir(workspace); await mkdir(artifacts, { recursive: true }); await ssh.trust()
    let local = await f.launch(), remote = await openRemote(local)
    const localId = (await ready(local).getAttribute('data-terminal-id'))!
    await local.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > closure-local-before\n'), localId)
    await expect.poll(() => read(join(f.root, 'closure-local-before'))).toMatch(/^\d+$/)
    await remote.evaluate(() => window.rove.modules.create({ name: 'closure-note', description: 'Keep across native closure', template: 'note' }))
    const original = await record()
    await openManager(remote)
    const first = await candidate('workspace-close')

    await manager!.close()
    await openManager(remote)
    await expect(manager!.locator('#progress-title')).toHaveText('Apply core configuration')
    await expect(manager!.locator('#progress-bar')).toBeVisible()
    await expect(manager!.getByRole('button', { name: 'Apply and restart', exact: true })).toBeDisabled()
    await manager!.screenshot({ path: join(artifacts, 'manager-reopened-during-transaction.png'), fullPage: true })

    const nativeRemote = await f.app.browserWindow(remote)
    expect(await nativeRemote.evaluate(window => { window.close(); return window.isDestroyed() })).toBe(false)
    expect(remote.isClosed()).toBe(false)
    const elapsed = await manager!.locator('#progress-time').innerText()
    await expect(manager!.locator('#progress-time')).not.toHaveText(elapsed, { timeout: 2500 })
    await expect(manager!.locator('#progress-read-error')).toBeHidden()
    await expect(manager!.getByRole('button', { name: 'Apply and restart', exact: true })).toBeDisabled()
    await manager!.screenshot({ path: join(artifacts, 'workspace-closing-during-transaction.png'), fullPage: true })
    await local.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > closure-local-during\n'), localId)
    await expect.poll(() => read(join(f.root, 'closure-local-during'))).toBe(await read(join(f.root, 'closure-local-before')))
    await writeFile(first.release, 'Continue the admitted transaction.\n')
    await expect.poll(() => remote.isClosed(), { timeout: 180000 }).toBe(true)
    // A manager must not retain a retired SSH/window owner after closure.
    await expect.poll(() => manager!.isClosed()).toBe(true)
    expect(await read(patch)).toBe(first.source)
    expect((await record()).info.instanceId).not.toBe(original.info.instanceId)
    expect(await read(join(home, 'desktop/pending.json'))).toBe('')
    await expect(ready(local)).toHaveAttribute('data-terminal-id', localId)

    remote = await openRemote(local)
    await remote.getByRole('tab', { name: 'Closure proof', exact: true }).click()
    await expect(remote.getByRole('tabpanel', { name: 'Closure proof', exact: true })).toContainText('workspace-close')
    await expect(remote.getByRole('tab', { name: 'closure-note', exact: true })).toBeVisible()
    await remote.screenshot({ path: join(artifacts, 'workspace-reopened-after-transaction.png') })

    await openManager(remote)
    const second = await candidate('application-quit')
    const child = f.app.process()
    const exited = new Promise<number | null>(resolve => child.once('exit', resolve))
    const closed = f.app.waitForEvent('close')
    await f.app.evaluate(({ app }) => new Promise<void>(resolve => {
      app.once('before-quit', () => resolve())
      app.quit()
    }))
    // Keep Playwright's control channel open while the native quit waits for
    // the admitted candidate, and observe a subsequent main-process turn.
    await f.app.evaluate(() => new Promise<void>(resolve => setImmediate(resolve)))
    expect(child.exitCode).toBeNull()
    expect(remote.isClosed()).toBe(false)
    await writeFile(second.release, 'Complete before quitting the desktop.\n')
    expect(await exited).toBe(0)
    await closed
    await f.stop()
    expect(await read(patch)).toBe(second.source)
    expect(await read(join(home, 'desktop/pending.json'))).toBe('')

    local = await f.launch()
    remote = await openRemote(local)
    await remote.getByRole('tab', { name: 'Closure proof', exact: true }).click()
    await expect(remote.getByRole('tabpanel', { name: 'Closure proof', exact: true })).toContainText('application-quit')
    await expect(remote.getByRole('tab', { name: 'closure-note', exact: true })).toBeVisible()
    await remote.screenshot({ path: join(artifacts, 'application-reopened-after-transaction.png') })
  } catch (error) {
    if (manager && !manager.isClosed()) {
      await test.info().attach('management-state', { body: await manager.locator('body').innerText(), contentType: 'text/plain' })
      await manager.screenshot({ path: test.info().outputPath('management-failure.png'), fullPage: true })
    }
    throw error
  } finally {
    // Release the candidate before asking the original shutdown owner to drain.
    for (const release of releases) await writeFile(release, 'Release for teardown.\n').catch(() => undefined)
    try { await f.close() }
    finally {
      try {
        if (await read(state)) {
          const host = await RemoteHostClient.connect((await record()).loginUrl)
          try { await host.stop() } finally { host.disconnect() }
          await expect.poll(() => read(state)).toBe('')
        }
      } finally { await ssh.close() }
    }
  }
})
}
