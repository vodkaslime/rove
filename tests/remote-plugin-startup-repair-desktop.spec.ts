import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { remoteManagementFixture } from './remote-management-fixture.js'
import { sshServerFixture } from './ssh-server-fixture.js'
import { openSshSession } from '../apps/desktop/electron/ssh-tunnel.js'
import { provisionSshProject } from '../apps/desktop/electron/ssh-provision.js'
import { createSshPluginManagement } from '../apps/desktop/electron/ssh-plugin-management.js'
import { RemoteHostClient } from '../apps/desktop/electron/remote-host-client.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })

test('first-connection plugin repair follows its initiating window and another window can repair and open the project', async () => {
  test.setTimeout(360000)
  expect(process.env.ROVE_REMOTE_HOST_PACKAGE).toBeTruthy()
  const { Context } = await import(pathToFileURL(require.resolve('@deepseek-ai/cordis')).href) as typeof import('../vendor/cordis/lib/types/index.js')
  const { default: LocalSubprocess } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-subprocess-local')).href) as typeof import('../vendor/harness-subprocess-local/lib/types/index.js')
  const f = await remoteManagementFixture()
  const ssh = await sshServerFixture({ isolatedHome: true }), ctx = new Context()
  const workspace = join(ssh.remoteHome!, 'startup repair project'), flag = join(workspace, 'fail-startup')
  let state: string | undefined, managementPage: Page | undefined
  const artifacts = test.info().outputPath('reviewed')
  await mkdir(artifacts, { recursive: true })
  try {
    await mkdir(workspace); await ssh.trust(); await ctx.plugin(LocalSubprocess)
    const options = { destination: ssh.destination, configFile: ssh.configFile, project: workspace }
    const session = await openSshSession(ctx.subprocess, options, AbortSignal.timeout(15000), async () => ssh.passphrase)
    try {
      expect((await session.execute(['sh', '-c', 'printf "%s" "$HOME"'], undefined, AbortSignal.timeout(10000))).stdout).toBe(ssh.remoteHome)
      const prepared = await provisionSshProject(session, workspace, process.env.ROVE_REMOTE_HOST_PACKAGE!, AbortSignal.timeout(180000), () => undefined)
      state = join(prepared.project.home, 'host.json')
      const source = join(f.root, 'package'), name = '@rove-example/startup-repair'
      await mkdir(source)
      await writeFile(join(source, 'package.json'), JSON.stringify({ name, version: '1.0.0', type: 'module', exports: { '.': './index.js' }, dsh: { bundle: { patch: './cordis.patch.yml' } } }))
      await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify([{ insert: [{ id: 'startup-repair', name }] }]))
      await writeFile(join(source, 'index.js'), `import { existsSync } from 'node:fs'; export function apply() { if (existsSync(${JSON.stringify(flag)})) throw new Error('Installed plugin needs repair before startup'); }\n`)
      const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
      const archive = join(f.root, 'plugin.tgz')
      await tar.c({ gzip: true, file: archive, cwd: f.root }, ['package'])
      const plugins = createSshPluginManagement(session, prepared.project, options, prepared.tunnel)
      const installed = await plugins.addArchive(archive, undefined, prepared.info.instanceId, AbortSignal.timeout(180000))
      expect(installed.running).toBe(true)
      const host = await RemoteHostClient.connect(installed.loginUrl!)
      try { await host.stop() } finally { host.disconnect() }
      await expect.poll(() => read(state!)).toBe('')
      await writeFile(flag, 'installed plugin fails at the next startup\n')
    } finally { await session.close(); await ctx.fiber.dispose() }

    const local = await f.launch(), secondProject = join(f.root, 'second-project')
    await mkdir(secondProject)
    const secondOpening = f.app.waitForEvent('window')
    await local.evaluate(path => window.rove.workspaces.openWindow(path), secondProject)
    const second = await secondOpening
    await expect(ready(second)).toHaveCount(1, { timeout: 30000 })
    const secondId = (await ready(second).getAttribute('data-terminal-id'))!
    async function openRepair(page: Page) {
      await page.getByRole('button', { name: 'Connect to Host', exact: true }).click()
      const form = page.getByRole('dialog', { name: 'Connect to Host', exact: true })
      await form.getByLabel('Connection method', { exact: true }).selectOption('ssh-project')
      await form.getByLabel('SSH destination', { exact: true }).fill(ssh.destination)
      await form.getByLabel('Remote project directory', { exact: true }).fill(workspace)
      await form.getByText('SSH file options', { exact: true }).click()
      await form.getByLabel('SSH configuration file', { exact: true }).fill(ssh.configFile)
      await form.getByRole('button', { name: 'Connect', exact: true }).click()
      const prompt = page.getByRole('dialog', { name: 'SSH authentication', exact: true })
      await prompt.getByLabel('SSH response', { exact: true }).fill(ssh.passphrase)
      const opening = f.app.waitForEvent('window')
      await prompt.getByRole('button', { name: 'Continue', exact: true }).click()
      const repair = await opening
      managementPage = repair
      await expect(repair.locator('#description')).toContainText(workspace)
      await expect(repair.locator('#description')).toContainText('The Host could not start')
      await expect(form).toContainText('Installed plugin needs repair before startup')
      await expect(form.locator('.connection-error > p')).toContainText('Installed plugin needs repair before startup')
      await expect(form.locator('.connection-error pre')).toBeHidden()
      await expect(repair.locator('#plugins li')).toContainText('@rove-example/startup-repair')
      return { form, repair }
    }
    const first = await openRepair(local)
    await first.repair.screenshot({ path: join(artifacts, 'first-connection-repair.png') })
    const disconnected = () => (ssh.diagnostics().match(/Disconnected from user/g) ?? []).length
    const beforeClose = disconnected()
    await local.close()
    await expect.poll(() => first.repair.isClosed()).toBe(true)
    await expect.poll(disconnected).toBeGreaterThan(beforeClose)
    expect(await read(state!)).toBe('')
    await expect(ready(second)).toHaveAttribute('data-terminal-id', secondId)
    const next = await openRepair(second)
    await next.repair.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(next.repair.locator('#plugins li')).toHaveCount(0, { timeout: 180000 })
    await expect(next.repair.locator('#package-progress')).toHaveAttribute('data-phase', 'completed')
    const opening = f.app.waitForEvent('window')
    await next.form.getByRole('button', { name: 'Connect', exact: true }).click()
    const remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    await expect.poll(() => next.repair.isClosed()).toBe(true)
    await expect(next.form).toHaveCount(0)
    await expect(second.getByRole('dialog', { name: 'SSH authentication', exact: true })).toHaveCount(0)
    await expect(ready(second)).toHaveAttribute('data-terminal-id', secondId)
    await remote.screenshot({ path: join(artifacts, 'first-connection-repaired.png') })
  } catch (error) {
    if (managementPage && !managementPage.isClosed()) {
      await test.info().attach('management-state', { body: await managementPage.locator('body').innerText(), contentType: 'text/plain' })
      await managementPage.screenshot({ path: test.info().outputPath('management-failure.png'), fullPage: true })
    }
    throw error
  } finally {
    try { await f.close() }
    finally {
      try {
        if (state && await read(state)) {
          const host = await RemoteHostClient.connect((JSON.parse(await read(state)) as { loginUrl: string }).loginUrl)
          try { await host.stop() } finally { host.disconnect() }
          await expect.poll(() => read(state!)).toBe('')
        }
      } finally { await ctx.fiber.dispose(); await ssh.close() }
    }
  }
})
