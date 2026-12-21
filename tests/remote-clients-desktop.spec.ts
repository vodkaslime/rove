import { test, expect, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { attachmentFixture } from './attachment-scenarios.js'
import { remotePackageFixture } from './remote-package-fixture.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })

test('two independent desktops share a remote plugin while retaining their own terminals, layouts and drafts through disconnect, quit and Host restart', async () => {
  test.setTimeout(180000)
  let requests = 0
  const a = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
  const b = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
  const root = await mkdtemp(join(tmpdir(), 'rove-native-remote-clients-'))
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  const capture = async (page: Page, id: string) => page.evaluate(id => window.rove.terminal.capture(id), id)
  const connect = async (fixture: typeof a, local: Page) => {
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const dialog = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await dialog.getByLabel('Host sign-in URL').fill(host!.loginUrl)
    const opening = fixture.app.waitForEvent('window')
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    const remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    await expect(dialog).toHaveCount(0)
    return remote
  }
  const controls = async (page: Page) => {
    await page.getByRole('button', { name: 'Remote connection', exact: true }).click()
    return page.getByRole('dialog', { name: 'Remote connection', exact: true })
  }
  const saveConnection = async (page: Page, name: string) => {
    const dialog = await controls(page)
    await dialog.getByLabel('Connection name', { exact: true }).fill(name)
    await dialog.getByRole('button', { name: 'Save connection', exact: true }).click()
    await expect(dialog.getByText('Connection saved.', { exact: true })).toBeVisible()
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  }
  try {
    const plugins = await remotePackageFixture(root)
    host = await remoteWorkspaceHost(root, { ROVE_PLUGIN_CONFIG: plugins.config })
    await host.invoke('rove:model:configure', { provider: 'fixture', model: 'multiple-clients', endpoint: a.env.ROVE_BASE_URL })
    const legacy = await host.invoke('rove:layout:read', root) as { revision: number }
    const layout = JSON.stringify({ version: 1, hiddenViews: [], model: { version: 1,
      root: { type: 'tabset', id: 'main', tabs: [{ id: 'shared-terminal', title: 'Shared saved terminal', data: { kind: 'terminal' } }] },
    } })
    await host.invoke('rove:layout:save', layout, legacy.revision, root)
    let localA = await a.launch()
    const localB = await b.launch()
    expect(a.app.process().pid).not.toBe(b.app.process().pid)
    let remoteA = await connect(a, localA)
    const remoteB = await connect(b, localB)
    const counter = (page: Page) => page.getByRole('region', { name: 'Remote counter', exact: true })
    for (const page of [remoteA, remoteB]) await expect(counter(page).getByLabel('Count', { exact: true })).toHaveText('0')
    await counter(remoteA).getByRole('button', { name: 'Increment', exact: true }).click()
    for (const page of [remoteA, remoteB]) await expect(counter(page).getByLabel('Count', { exact: true })).toHaveText('1')
    const firstId = (await ready(remoteA).getAttribute('data-terminal-id'))!
    const secondId = (await ready(remoteB).getAttribute('data-terminal-id'))!
    expect(firstId).not.toBe(secondId)
    for (const [page, id, name] of [[remoteA, firstId, 'first'], [remoteB, secondId, 'second']] as const) {
      const directory = join(root, name); await mkdir(directory)
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id,
        command: `cd ${quote(directory)}; export ROVE_CLIENT=${name}; printf '%s:%s' "$$" "$ROVE_CLIENT" > ${quote(join(root, name + '.pid'))}; printf '\\143lient-native-${name}\\n'\n` })
      await expect.poll(() => read(join(root, name + '.pid'))).toMatch(new RegExp(`^\\d+:${name}$`))
      await expect.poll(async () => (await capture(page, id)).text).toContain(`client-native-${name}`)
      await expect(ready(page).locator('.xterm-rows')).toContainText(`client-native-${name}`)
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(`${name} independent draft`)
      await saveConnection(page, name)
    }
    const firstPid = Number((await read(join(root, 'first.pid'))).split(':')[0])
    const secondPid = Number((await read(join(root, 'second.pid'))).split(':')[0])
    const savedA = await remoteA.evaluate(() => window.rove.connections.list())
    const savedB = await remoteB.evaluate(() => window.rove.connections.list())
    expect(savedA.connections[0]!.id).not.toBe(savedB.connections[0]!.id)
    const identities = await Promise.all([a, b].map(async f => JSON.parse(await read(join(f.root, 'profile/settings.json')))['rove-connections'].clientId))
    expect(identities[0]).not.toBe(identities[1])
    // A changed layout is retained only for the page's native window.
    await remoteA.getByRole('button', { name: '+ New terminal', exact: true }).click()
    await expect(ready(remoteA)).toHaveCount(2)
    await expect(ready(remoteB)).toHaveCount(1)
    await remoteA.getByRole('button', { name: 'Save layout', exact: true }).click()
    await expect(remoteA.locator('.layout-save-status')).toHaveText('Layout saved')
    await expect(remoteB.getByRole('textbox', { name: 'Message to agent' })).toHaveText('second independent draft')
    await remoteA.reload()
    await expect(ready(remoteA)).toHaveCount(2)
    await expect(ready(remoteB)).toHaveCount(1)
    await expect(remoteA.getByRole('textbox', { name: 'Message to agent' })).toHaveText('first independent draft')
    await remoteA.getByRole('tab', { name: 'remote-counter', exact: true }).click()
    await counter(remoteB).getByRole('button', { name: 'Increment', exact: true }).click()
    for (const page of [remoteA, remoteB]) await expect(counter(page).getByLabel('Count', { exact: true })).toHaveText('2')
    await (await controls(remoteA)).getByRole('button', { name: 'Disconnect', exact: true }).click()
    await expect(remoteA.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible()
    await counter(remoteB).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter(remoteB).getByLabel('Count', { exact: true })).toHaveText('3')
    process.kill(firstPid, 0); process.kill(secondPid, 0)
    await remoteA.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(ready(remoteA)).toHaveCount(2)
    await expect(counter(remoteA).getByLabel('Count', { exact: true })).toHaveText('3')
    await expect(remoteA.locator(`[data-terminal-id="${firstId}"]`)).toHaveAttribute('data-phase', 'ready')
    await a.stop()
    expect(() => process.kill(firstPid, 0)).toThrow()
    process.kill(secondPid, 0)
    await counter(remoteB).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter(remoteB).getByLabel('Count', { exact: true })).toHaveText('4')
    await remoteB.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: secondId,
      command: `printf '%s:%s' "$$" "$ROVE_CLIENT" > ${quote(join(root, 'still-live'))}; printf '\\163econd-still-live\\n'\n` })
    await expect.poll(() => read(join(root, 'still-live'))).toBe(`${secondPid}:second`)
    await expect(ready(remoteB).locator('.xterm-rows')).toContainText('second-still-live')
    localA = await a.launch()
    await localA.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    let dialog = localA.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await dialog.getByLabel('Saved connection', { exact: true }).selectOption(savedA.connections[0]!.id)
    await dialog.getByLabel('Host sign-in URL').fill(host.loginUrl)
    const opening = a.app.waitForEvent('window')
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    remoteA = await opening
    await expect(ready(remoteA)).toHaveCount(2, { timeout: 30000 })
    await remoteA.getByRole('tab', { name: 'remote-counter', exact: true }).click()
    await expect(remoteA.getByRole('textbox', { name: 'Message to agent' })).toHaveText('first independent draft')
    await expect(ready(remoteB)).toHaveAttribute('data-terminal-id', secondId)
    expect(JSON.parse(await read(join(a.root, 'profile/settings.json')))['rove-connections'].clientId).toBe(identities[0])
    const restartedFirst = (await remoteA.evaluate(root => window.rove.terminal.list(root), root)).find(row => row.tabId === 'shared-terminal')!
    await expect.poll(async () => (await capture(remoteA, restartedFirst.id)).text).toContain('client-native-first')
    expect((await capture(remoteA, restartedFirst.id)).text).not.toContain('client-native-second')
    await remoteB.evaluate(id => window.rove.terminal.saveOutput(id), secondId)
    await host.stop()
    for (const page of [remoteA, remoteB]) await expect(page.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible()
    host = await remoteWorkspaceHost(root, { ROVE_PLUGIN_CONFIG: plugins.config })
    for (const [page, count, draft] of [[remoteA, 2, 'first'], [remoteB, 1, 'second']] as const) {
      const reconnect = page.getByRole('region', { name: 'Remote connection recovery' })
      await reconnect.getByLabel('Host sign-in URL').fill(host.loginUrl)
      await reconnect.getByRole('button', { name: 'Reconnect', exact: true }).click()
      await expect(ready(page)).toHaveCount(count)
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveText(`${draft} independent draft`)
      await page.getByRole('tab', { name: 'remote-counter', exact: true }).click()
      await expect(counter(page).getByLabel('Count', { exact: true })).toHaveText('0')
    }
    const restartedSecond = (await ready(remoteB).getAttribute('data-terminal-id'))!
    await expect.poll(async () => (await capture(remoteB, restartedSecond)).text).toContain('client-native-second')
    expect((await capture(remoteB, restartedSecond)).text).not.toContain('client-native-first')
    await counter(remoteA).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter(remoteB).getByLabel('Count', { exact: true })).toHaveText('1')
    const screenshots = test.info().outputPath('reviewed'); await mkdir(screenshots, { recursive: true })
    await remoteA.screenshot({ path: join(screenshots, 'first-client-restored.png') })
    await remoteB.screenshot({ path: join(screenshots, 'second-client-restored.png') })
    expect(requests).toBe(0)
  } finally {
    try { await a.close(); await b.close() }
    finally { await host?.stop(); await rm(root, { recursive: true, force: true }) }
  }
})
