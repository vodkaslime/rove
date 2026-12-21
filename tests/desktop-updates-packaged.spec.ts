import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createServer } from 'node:https'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { nextDesktopVersion } from './desktop-update-version.js'

test('the packaged native application rejects damaged HTTPS updates and recovers after an emitted installer failure', async () => {
  test.skip(!process.env.ROVE_TEST_EXECUTABLE, 'Select an update-enabled packaged candidate')
  let modelRequests = 0
  const f = await attachmentFixture(true, (_, response) => { modelRequests++; response.writeHead(500).end() }, resolve(process.env.ROVE_TEST_EXECUTABLE!))
  f.env.XDG_CACHE_HOME = join(f.root, 'cache')
  await promisify(execFile)('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(f.root, 'key.pem'), '-out', join(f.root, 'cert.pem'), '-days', '1', '-subj', '/CN=127.0.0.1'])
  const archive = Buffer.from('Transport fixture; final executable installation is replaced by an emitted failure.\n')
  let mode = 'damaged'
  let holdMetadata = false
  const heldMetadata: Array<() => void> = []
  const releaseMetadata = () => {
    holdMetadata = false
    for (const respond of heldMetadata.splice(0)) respond()
  }
  const requests: string[] = []
  const server = createServer({ key: await readFile(join(f.root, 'key.pem')), cert: await readFile(join(f.root, 'cert.pem')) }, (request, response) => {
    requests.push(request.url!)
    if (request.url?.split('?')[0].endsWith('.yml')) {
      const sha512 = createHash('sha512').update(archive).digest('base64')
      const respond = () => response.writeHead(200).end(JSON.stringify({ version: nextDesktopVersion, files: [{ url: 'Rove.AppImage', sha512, size: archive.length }], path: 'Rove.AppImage', sha512, releaseDate: new Date().toISOString() }))
      if (holdMetadata) heldMetadata.push(respond)
      else respond()
    } else {
      const bytes = mode === 'damaged' ? Buffer.alloc(archive.length, 0) : archive
      response.writeHead(200, { 'Content-Length': bytes.length }).end(bytes)
    }
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const origin = `https://127.0.0.1:${(server.address() as { port: number }).port}/`
  const oldImage = join(f.root, 'Rove.AppImage')
  await writeFile(oldImage, 'Original fixture application')
  type Observation = { events: Array<{ type: string; message?: string }>; response: number }
  const events = () => f.app.evaluate(() => (globalThis as unknown as { updateObservation: Observation }).updateObservation.events)
  const click = () => f.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('rove-check-updates')!.click())
  try {
    const page = await f.launch()
    await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1)
    const artifacts = process.env.ROVE_TEST_DESKTOP_UPDATE_ARTIFACTS ?? '.artifacts/desktop-updates'
    await mkdir(artifacts, { recursive: true })
    await writeFile(join(artifacts, 'packaged-launch.json'), JSON.stringify(await f.app.evaluate(({ app }) => ({
      version: app.getVersion(), application: app.getAppPath(), executable: process.execPath,
      packaged: app.isPackaged, appimage: process.env.APPIMAGE ?? null,
    })), null, 2) + '\n')
    await f.app.evaluate(async ({ app, dialog, session }, { origin }) => {
      // The AppImage launcher sets APPIMAGE in its child even when the parent
      // environment omits it. Exercise the portable refusal in the actual app.
      delete process.env.APPIMAGE
      const { createRequire } = process.getBuiltinModule('node:module') as typeof import('node:module')
      const require = createRequire(app.getAppPath() + '/package.json')
      const { autoUpdater } = require('electron-updater') as typeof import('../apps/desktop/node_modules/electron-updater/out/main.js')
      session.fromPartition('electron-updater', { cache: false }).setCertificateVerifyProc((request, callback) => callback(request.hostname === '127.0.0.1' ? 0 : -3))
      autoUpdater.setFeedURL({ provider: 'generic', url: origin })
      const observation: Observation = { events: [], response: 0 }
      Object.assign(globalThis, { updateObservation: observation })
      dialog.showMessageBox = async options => {
        observation.events.push({ ...options, type: 'dialog' })
        return { response: observation.response, checkboxChecked: false }
      }
      autoUpdater.quitAndInstall = () => {
        observation.events.push({ type: 'installer' })
        observation.response = 1
        ;(autoUpdater as unknown as import('node:events').EventEmitter).emit('error', new Error('Packaged fixture installer failed'))
      }
    }, { origin })
    await click()
    await expect.poll(async () => (await events()).some(row => row.message?.includes('require launching the Rove AppImage'))).toBe(true)
    expect(requests).toHaveLength(0)
    await f.app.evaluate(({ }, path) => { process.env.APPIMAGE = path }, oldImage)
    const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    const proof = join(f.root, 'terminal.pid')
    await page.evaluate(({ id, proof }) => window.rove.terminal.write(id, `printf '%s' "$$" > '${proof}'\n`), { id, proof })
    await expect.poll(() => readFile(proof, 'utf8').catch(() => '')).toMatch(/^\d+$/)
    const pid = Number(await readFile(proof, 'utf8'))
    const editor = page.getByRole('textbox', { name: 'Message to agent' })
    await editor.fill('Packaged update draft stays available.')
    // The real HTTPS check must not block Client bootstrap's committed-history
    // read. Deletion mutations still wait for the update operation to settle.
    holdMetadata = true
    await click()
    await expect.poll(() => heldMetadata.length).toBeGreaterThan(0)
    expect(await page.evaluate(async () => {
      try { await window.rove.sessions.delete((await window.rove.state()).sessionId!); return 'Unexpected deletion admission' }
      catch (error) { return String(error) }
    })).toContain('Another desktop operation is in progress')
    expect(await page.evaluate(() => window.rove.sessions.deleted())).toEqual([])
    await page.reload()
    await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveAttribute('data-terminal-id', id)
    await expect(editor).toHaveText('Packaged update draft stays available.')
    expect(modelRequests).toBe(0)
    releaseMetadata()
    await expect.poll(async () => (await events()).some(row => row.message?.includes('checksum mismatch')), { timeout: 20000 }).toBe(true)
    process.kill(pid, 0)
    await expect(editor).toHaveText('Packaged update draft stays available.')
    expect((await events()).filter(row => row.type === 'installer')).toHaveLength(0)

    mode = 'valid'
    await click()
    await expect.poll(async () => (await events()).some(row => row.message === 'Packaged fixture installer failed'), { timeout: 60000 }).toBe(true)
    await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1)
    await expect(editor).toHaveText('Packaged update draft stays available.')
    expect(() => process.kill(pid, 0)).toThrow()
    expect(await readFile(oldImage, 'utf8')).toBe('Original fixture application')
    expect((await events()).filter(row => row.type === 'installer')).toHaveLength(1)
    expect(modelRequests).toBe(0)
    await writeFile(join(artifacts, 'packaged-events.json'), JSON.stringify({ events: await events(), requests, modelRequests }, null, 2) + '\n')
    await page.screenshot({ path: join(artifacts, 'packaged-recovered.png') })
  } finally { releaseMetadata(); await f.close(); server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())) }
})
