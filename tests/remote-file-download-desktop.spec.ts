import { test, expect, type Page, type ElectronApplication } from '@playwright/test'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { openWorkspacePicker } from './workbench-actions.js'

const evidence = resolve('.artifacts/remote-file-downloads')
async function connect(local: Page, app: ElectronApplication, loginUrl: string) {
  await openWorkspacePicker(local)
  await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
  const dialog = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
  await dialog.getByLabel('Host sign-in URL').fill(loginUrl)
  const opening = app.waitForEvent('window')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  const remote = await opening
  await expect(remote.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1, { timeout: 30000 })
  return remote
}
async function browse(page: Page, name: string) {
  await page.getByRole('button', { name: 'Files', exact: true }).click()
  await page.locator('[data-files-entry="file"]').getByRole('button', { name, exact: true }).click()
  await expect(page.locator('[data-sidebar-right-open]').getByRole('tab').filter({ hasText: name })).toBeVisible()
}
async function save(page: Page, name: string, open = false) {
  const hide = page.getByRole('button', { name: 'Hide download details' })
  if (await hide.isVisible()) await hide.click()
  await page.locator('[data-sidebar-right-open]').getByRole('tab').filter({ hasText: name }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: open ? 'Save and open…' : 'Save to this computer…', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: 'Save to this computer…', exact: true })).toHaveCount(0)
}

test('remote preview saves exact local bytes, retries changed files and opens only the downloaded copy', async () => {
  test.setTimeout(120000)
  await mkdir(evidence, { recursive: true })
  const root = await mkdtemp(join(tmpdir(), 'rove-file-window-'))
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  const localDirectory = join(f.root, 'downloads'), destination = join(localDirectory, 'report.txt'), opened = join(f.root, 'opened.jsonl')
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined, remote: Page | undefined
  try {
    await mkdir(localDirectory); await mkdir(join(f.root, 'bin')); await writeFile(opened, '')
    await writeFile(join(f.root, 'bin/xdg-open'), `#!${process.execPath}\nrequire('node:fs').appendFileSync(${JSON.stringify(opened)}, JSON.stringify(process.argv.slice(2))+'\\n')\n`, { mode: 0o755 })
    f.env.PATH = `${join(f.root, 'bin')}:${f.env.PATH}`
    const source = join(root, 'report.txt')
    await writeFile(source, 'Remote generated result: αβγ\n')
    await writeFile(destination, 'previous file')
    host = await remoteWorkspaceHost(root)
    const local = await f.launch()
    await f.app.evaluate(({ shell }) => {
      const open = shell.openPath
      const calls: string[] = []
      Reflect.set(globalThis, '__roveNativeFileOpens', calls)
      shell.openPath = async path => { calls.push(path); return open(path) }
    })
    remote = await connect(local, f.app, host.loginUrl)
    await expect(remote.evaluate(() => window.rove.files.reveal('report.txt'))).rejects.toThrow('This path belongs to the remote Host.')
    const terminal = await remote.locator('.terminal-session').getAttribute('data-terminal-id')
    await browse(remote, 'report.txt')
    await f.app.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' }) })
    await save(remote, 'report.txt')
    const panel = remote.getByRole('region', { name: 'File download', exact: true })
    await expect(panel.getByRole('status')).toHaveText('Download cancelled')
    expect(await readFile(destination, 'utf8')).toBe('previous file')

    await f.app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => {
        Reflect.set(globalThis, '__roveSaveChosen', true)
        await new Promise<void>(resolve => Reflect.set(globalThis, '__roveFinishSaveDialog', resolve))
        return { canceled: false, filePath: path }
      }
    }, destination)
    await panel.getByRole('button', { name: 'Try download again…' }).click()
    await expect.poll(() => f.app.evaluate(() => Reflect.get(globalThis, '__roveSaveChosen'))).toBe(true)
    await writeFile(source, 'Changed while choosing a destination.\n')
    await f.app.evaluate(() => Reflect.get(globalThis, '__roveFinishSaveDialog')())
    await expect(panel.getByRole('alert')).toContainText('remote file changed')
    expect(await readFile(destination, 'utf8')).toBe('previous file')
    await f.app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }) }, destination)
    await panel.getByRole('button', { name: 'Try download again…' }).click()
    await expect(panel.getByRole('status')).toHaveText('Saved to this computer')
    expect(await readFile(destination)).toEqual(await readFile(source))
    await panel.getByRole('button', { name: 'Open downloaded file' }).click()
    await expect(panel.getByRole('status')).toHaveText('Saved and opened')
    expect(await f.app.evaluate(() => Reflect.get(globalThis, '__roveNativeFileOpens'))).toEqual([destination])
    await expect.poll(async () => (await readFile(opened, 'utf8')).trim()).toBe(JSON.stringify([destination]))
    await remote.screenshot({ path: join(evidence, 'saved.png') })

    await f.app.evaluate(({ shell }) => {
      const original = shell.openPath
      Reflect.set(globalThis, '__roveOpenLocalFile', original)
      shell.openPath = async () => 'No application is associated with this file.'
    })
    await save(remote, 'report.txt', true)
    await expect(panel.getByRole('alert')).toContainText('Saved, but could not open the local copy')
    expect(await readFile(destination)).toEqual(await readFile(source))
    await remote.screenshot({ path: join(evidence, 'open-failed.png') })
    await f.app.evaluate(({ shell }) => { shell.openPath = Reflect.get(globalThis, '__roveOpenLocalFile') })
    await panel.getByRole('button', { name: 'Open downloaded file' }).click()
    await expect(panel.getByRole('status')).toHaveText('Saved and opened')
    await expect(panel.getByRole('alert')).toHaveCount(0)
    await save(remote, 'report.txt', true)
    await expect(panel.getByRole('status')).toHaveText('Saved and opened')
    expect(await f.app.evaluate(() => Reflect.get(globalThis, '__roveNativeFileOpens'))).toEqual([destination, destination, destination])
    await remote.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(remote.getByRole('button', { name: 'Downloads', exact: true })).toBeFocused()
    expect(await readdir(localDirectory)).toEqual(['report.txt'])
    expect(await remote.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(terminal)
    await expect(local.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  } catch (error) {
    if (remote && !remote.isClosed()) await remote.screenshot({ path: join(evidence, 'first-failure.png') }).catch(() => undefined)
    if (host) console.error(host.diagnostics())
    throw error
  } finally { await f.close(); await host?.stop(); await rm(root, { recursive: true, force: true }) }
})

test('download cancellation, disconnection and window closure drain in-flight reads without replacing local files', async () => {
  test.setTimeout(120000)
  await mkdir(evidence, { recursive: true })
  const root = await mkdtemp(join(tmpdir(), 'rove-file-cancel-window-'))
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  const localDirectory = join(f.root, 'downloads'), destination = join(localDirectory, 'report.txt')
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined, remote: Page | undefined
  try {
    await mkdir(localDirectory)
    await writeFile(join(root, 'report.txt'), 'A remote report.\n')
    await writeFile(destination, 'previous file')
    host = await remoteWorkspaceHost(root)
    const local = await f.launch()
    remote = await connect(local, f.app, host.loginUrl)
    await browse(remote, 'report.txt')
    await f.app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
      const original = globalThis.fetch
      const gate = { waiting: 0, aborted: 0 }
      const pending = new Set<() => void>()
      Reflect.set(globalThis, '__roveReleaseFileGate', () => { globalThis.fetch = original; for (const release of pending) release() })
      Reflect.set(globalThis, '__roveFileGate', gate)
      // Hold just the file read at the real native Fetch boundary. Other Host
      // requests and the event connection continue, so native cancellation owns it.
      globalThis.fetch = async (input, init) => {
        const request = new Request(input, init)
        if (new URL(request.url).pathname === '/api/rove/invoke' && request.method === 'POST') {
          const message = await request.clone().json()
          if (message.channel === 'rove:remote:request' && message.args[2]?.method === 'workspaceFiles/readBytes') {
            gate.waiting++
            try {
              await new Promise<void>((_resolve, reject) => {
                const release = () => { pending.delete(release); request.signal.removeEventListener('abort', aborted); reject(new Error('File fixture released.')) }
                const aborted = () => { gate.aborted++; pending.delete(release); reject(request.signal.reason) }
                pending.add(release)
                if (request.signal.aborted) aborted()
                else request.signal.addEventListener('abort', aborted, { once: true })
              })
            } finally { gate.waiting-- }
          }
        }
        return original(request)
      }
    }, destination)
    const idle = async () => {
      await expect.poll(() => f.app.evaluate(() => Reflect.get(globalThis, '__roveFileGate').waiting)).toBe(0)
      await expect.poll(async () => (await readdir(localDirectory)).sort()).toEqual(['report.txt'])
      expect(await readFile(destination, 'utf8')).toBe('previous file')
    }
    await save(remote, 'report.txt')
    const panel = remote.getByRole('region', { name: 'File download', exact: true })
    await expect(panel.getByRole('progressbar', { name: 'Download progress' })).toBeVisible()
    await expect.poll(() => f.app.evaluate(() => Reflect.get(globalThis, '__roveFileGate').waiting)).toBe(1)
    await remote.screenshot({ path: join(evidence, 'downloading.png') })
    await panel.getByRole('button', { name: 'Hide download details' }).click()
    await remote.locator('[data-sidebar-right-open]').getByRole('tab').filter({ hasText: 'report.txt' }).click({ button: 'right' })
    await remote.getByRole('menuitem', { name: 'Close', exact: true }).click()
    expect(await f.app.evaluate(() => Reflect.get(globalThis, '__roveFileGate').waiting)).toBe(1)
    await remote.getByRole('button', { name: 'Downloading…', exact: true }).click()
    await panel.getByRole('button', { name: 'Cancel download', exact: true }).click()
    await expect(panel.getByRole('status')).toHaveText('Download cancelled')
    await idle()
    await panel.getByRole('button', { name: 'Try download again…' }).click()
    await expect.poll(() => f.app.evaluate(() => Reflect.get(globalThis, '__roveFileGate').waiting)).toBe(1)
    await expect(panel.getByRole('button', { name: 'Cancel download', exact: true })).toBeEnabled()
    await test.step('disconnect while the original file request is pending', () => remote!.evaluate(() => window.rove.connections.disconnect()), { timeout: 15000 })
    await idle()
    await remote.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(remote.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1, { timeout: 30000 })
    // Reconnection replaces the page; retry remains accessible in native download state.
    await remote.getByRole('button', { name: 'Downloads', exact: true }).click()
    await panel.getByRole('button', { name: 'Try download again…' }).click()
    await expect.poll(() => f.app.evaluate(() => Reflect.get(globalThis, '__roveFileGate').waiting)).toBe(1)
    await test.step('close the remote native window while its download is pending', async () => {
      const closing = remote!.waitForEvent('close')
      const window = await f.app.browserWindow(remote!)
      await window.evaluate(window => window.close())
      await closing
    }, { timeout: 20000 }); remote = undefined
    await idle()
    expect(await f.app.evaluate(() => Reflect.get(globalThis, '__roveFileGate').aborted)).toBe(3)
    await expect(local.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  } catch (error) {
    if (remote && !remote.isClosed()) await remote.screenshot({ path: join(evidence, 'cancellation-failure.png') }).catch(() => undefined)
    if (host) console.error(host.diagnostics())
    throw error
  } finally {
    // Release test-owned gates even when an assertion fails. Only this fixture's
    // process may be forcibly retired if its graceful cleanup itself hangs.
    let forcedRetirement = false
    const retirement = setTimeout(() => { forcedRetirement = true; f.app?.process().kill('SIGKILL') }, 20000)
    try {
      await f.app?.evaluate(() => Reflect.get(globalThis, '__roveReleaseFileGate')?.()).catch(() => undefined)
      await f.close()
    } finally {
      clearTimeout(retirement); await host?.stop(); await rm(root, { recursive: true, force: true })
      if (forcedRetirement) throw new Error('The fixture desktop did not finish graceful cleanup.')
    }
  }
})
