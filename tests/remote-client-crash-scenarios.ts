import { test, expect, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { attachmentFixture } from './attachment-scenarios.js'
import { remotePackageFixture } from './remote-package-fixture.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })

export function remoteClientCrashScenarios(managed: boolean, executable?: string) {
test('a killed desktop recovers its saved remote project without orphaning terminals or disturbing another client', async () => {
  test.skip(process.platform !== 'linux', 'Requires actual process signals and shell identity checks')
  test.setTimeout(managed ? 300000 : 180000)
  let requests = 0
  const a = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
  const b = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-client-crash-'))
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  let first: Page | undefined, second: Page | undefined
  const counter = (page: Page) => page.getByRole('region', { name: 'Remote counter', exact: true })
  const connect = async (fixture: typeof a, local: Page, savedId?: string) => {
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const dialog = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    if (savedId) await dialog.getByLabel('Saved connection', { exact: true }).selectOption(savedId)
    await dialog.getByLabel('Host sign-in URL').fill(host!.loginUrl)
    const opening = fixture.app.waitForEvent('window')
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    const page = await opening
    if (fixture === a) first = page; else second = page
    await expect(ready(page)).toHaveCount(1, { timeout: 30000 })
    await expect(dialog).toHaveCount(0)
    return page
  }
  try {
    let local = await a.launch()
    // The first managed launch installs the profile. Reopen through that
    // installed application before creating the work that must survive a crash.
    if (managed && !executable) { await a.stop(); local = await a.launch() }
    const installed = managed ? await realpath(join(a.root, 'profile/profiles/desktop/node_modules/@rove/desktop')) : undefined
    const runtimeManifest = installed ? createRequire(join(installed, 'package.json')).resolve('@rove/runtime/package.json') : undefined
    if (installed && !executable) expect(await realpath(await a.app.evaluate(({ app }) => app.getAppPath()))).toBe(installed)
    if (executable) expect(await a.app.evaluate(({ app }) => app.isPackaged)).toBe(true)
    const plugin = await remotePackageFixture(root, runtimeManifest)
    host = await remoteWorkspaceHost(root, { ROVE_PLUGIN_CONFIG: plugin.config }, installed)
    await host.invoke('rove:model:configure', { provider: 'fixture', model: 'client-crash', endpoint: a.env.ROVE_BASE_URL })
    const layout = JSON.stringify({ version: 1, hiddenViews: [], model: { version: 1,
      root: { type: 'tabset', id: 'main', tabs: [{ id: 'shared-terminal', title: 'Saved terminal', data: { kind: 'terminal' } }] },
    } })
    const original = await host.invoke('rove:layout:read', root) as { revision: number }
    await host.invoke('rove:layout:save', layout, original.revision, root)
    await connect(a, local)
    let peer = await b.launch()
    if (managed && !executable) {
      await b.stop(); peer = await b.launch()
      expect(await realpath(await b.app.evaluate(({ app }) => app.getAppPath())))
        .toBe(await realpath(join(b.root, 'profile/profiles/desktop/node_modules/@rove/desktop')))
    }
    if (executable) expect(await b.app.evaluate(({ app }) => app.isPackaged)).toBe(true)
    await connect(b, peer)
    const firstId = (await ready(first!).getAttribute('data-terminal-id'))!
    const secondId = (await ready(second!).getAttribute('data-terminal-id'))!
    for (const [page, id, owner] of [[first!, firstId, 'first'], [second!, secondId, 'second']] as const) {
      const directory = join(root, owner); await mkdir(directory)
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id,
        command: `cd ${quote(directory)}; export ROVE_CRASH_OWNER=${owner}; printf '%s:%s' "$$" "$PWD" > ${quote(join(root, owner + '.pid'))}; printf '\\143rash-output-${owner}\\n'\n` })
      await expect.poll(() => read(join(root, owner + '.pid'))).toMatch(new RegExp(`^\\d+:${directory}$`))
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), id)).text).toContain(`crash-output-${owner}`)
      await page.evaluate(id => window.rove.terminal.saveOutput(id), id)
      await input(page).fill(`${owner} retained draft`)
    }
    await first!.getByRole('button', { name: 'Remote connection', exact: true }).click()
    const settings = first!.getByRole('dialog', { name: 'Remote connection', exact: true })
    await settings.getByLabel('Connection name', { exact: true }).fill('Recover after desktop crash')
    await settings.getByRole('button', { name: 'Save connection', exact: true }).click()
    await expect(settings.getByText('Connection saved.', { exact: true })).toBeVisible()
    await settings.getByRole('button', { name: 'Close', exact: true }).click()
    const saved = (await first!.evaluate(() => window.rove.connections.list())).connections[0]!
    const firstPid = Number((await read(join(root, 'first.pid'))).split(':')[0])
    const secondPid = Number((await read(join(root, 'second.pid'))).split(':')[0])
    await first!.reload()
    await expect(ready(first!)).toHaveAttribute('data-terminal-id', firstId)
    await expect(input(first!)).toHaveText('first retained draft')
    expect((await first!.evaluate(() => window.rove.state())).sessionId).toBe(saved.sessionId)
    await test.info().attach('before-crash-draft', { contentType: 'application/json', body: JSON.stringify(await first!.evaluate(async () => ({
      sessionId: (await window.rove.state()).sessionId,
      drafts: Object.fromEntries(Object.keys(localStorage).filter(key => key.startsWith('dsh.conversation.')).map(key => [key, localStorage.getItem(key)])),
    })), null, 2) })
    await counter(second!).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter(second!).getByLabel('Count', { exact: true })).toHaveText('1')

    await a.crash()
    process.kill(firstPid, 0); process.kill(secondPid, 0)
    await counter(second!).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter(second!).getByLabel('Count', { exact: true })).toHaveText('2')
    await expect(input(second!)).toHaveText('second retained draft')
    local = await a.launch()
    if (installed && !executable) expect(await realpath(await a.app.evaluate(({ app }) => app.getAppPath()))).toBe(installed)
    await connect(a, local, saved.id)
    expect((await first!.evaluate(() => window.rove.state())).sessionId).toBe(saved.sessionId)
    await expect(input(first!)).toHaveText('first retained draft')
    await first!.getByRole('tab', { name: 'remote-counter', exact: true }).click()
    await expect(counter(first!).getByLabel('Count', { exact: true })).toHaveText('2')
    expect(() => process.kill(firstPid, 0)).toThrow()
    process.kill(secondPid, 0)
    await expect(ready(second!)).toHaveAttribute('data-terminal-id', secondId)
    const restoredId = (await ready(first!).getAttribute('data-terminal-id'))!
    expect(restoredId).not.toBe(firstId)
    const capture = await first!.evaluate(id => window.rove.terminal.capture(id), restoredId)
    expect(capture.text).toContain('crash-output-first')
    expect(capture.text).not.toContain('crash-output-second')
    await first!.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: restoredId,
      command: `printf '%s:%s' "$$" "$PWD" > ${quote(join(root, 'restored.pid'))}\n` })
    await expect.poll(() => read(join(root, 'restored.pid'))).toMatch(new RegExp(`^\\d+:${join(root, 'first')}$`))
    await second!.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: secondId,
      command: `printf '%s:%s' "$$" "$ROVE_CRASH_OWNER" > ${quote(join(root, 'second-retained.pid'))}\n` })
    await expect.poll(() => read(join(root, 'second-retained.pid'))).toBe(`${secondPid}:second`)
    const screenshots = test.info().outputPath('reviewed'); await mkdir(screenshots, { recursive: true })
    await first!.screenshot({ path: join(screenshots, 'recovered-desktop.png') })
    await second!.screenshot({ path: join(screenshots, 'uninterrupted-desktop.png') })
    expect(requests).toBe(0)
  } catch (error) {
    for (const [name, page] of [['first', first], ['second', second]] as const) {
      if (!page || page.isClosed()) continue
      await test.info().attach(name, { body: await page.locator('body').innerText(), contentType: 'text/plain' })
      await test.info().attach(`${name}-drafts`, { contentType: 'application/json', body: JSON.stringify(await page.evaluate(async () => ({
        sessionId: (await window.rove.state()).sessionId,
        drafts: Object.fromEntries(Object.keys(localStorage).filter(key => key.startsWith('dsh.conversation.')).map(key => [key, localStorage.getItem(key)])),
      })), null, 2) })
      await page.screenshot({ path: test.info().outputPath(`${name}-failure.png`) })
    }
    throw error
  } finally {
    try { await a.close(); await b.close() }
    finally { await host?.stop(); await rm(root, { recursive: true, force: true }) }
  }
})
}
