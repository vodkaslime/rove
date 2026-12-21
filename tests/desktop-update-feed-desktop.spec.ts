import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createServer } from 'node:https'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { nextDesktopVersion } from './desktop-update-version.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const url = (file: string) => pathToFileURL(resolve(file)).href

test('the original AppImage updater checks an HTTPS feed and rejects damaged bytes before application shutdown', async () => {
  test.setTimeout(60000)
  test.skip(process.platform !== 'linux')
  const root = await mkdtemp(join(tmpdir(), 'rove-update-feed-'))
  const bootstrap = join(root, 'bootstrap'), resources = join(root, 'resources')
  await mkdir(bootstrap); await mkdir(resources)
  await promisify(execFile)('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(root, 'key.pem'), '-out', join(root, 'cert.pem'), '-days', '1', '-subj', '/CN=127.0.0.1'])
  const requests: string[] = []
  const archive = Buffer.from('Local update transport fixture. The test never executes these bytes.\n')
  let mode: 'unavailable' | 'current' | 'damaged' | 'valid' = 'unavailable'
  const server = createServer({ key: await readFile(join(root, 'key.pem')), cert: await readFile(join(root, 'cert.pem')) }, (request, response) => {
    requests.push(request.url!)
    if (mode === 'unavailable') { response.writeHead(503).end('Update feed temporarily unavailable'); return }
    if (request.url?.split('?')[0].endsWith('.yml')) {
      const version = mode === 'current' ? require('./package.json').version : nextDesktopVersion
      const sha512 = createHash('sha512').update(archive).digest('base64')
      response.writeHead(200, { 'Content-Type': 'text/yaml' }).end(JSON.stringify({ version, files: [{ url: 'Rove.AppImage', sha512, size: archive.length }], path: 'Rove.AppImage', sha512, releaseDate: new Date().toISOString() }))
      return
    }
    const body = mode === 'damaged' ? Buffer.alloc(archive.length, 0) : archive
    response.writeHead(200, { 'Content-Length': body.length }).end(body)
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const origin = `https://127.0.0.1:${(server.address() as { port: number }).port}/`
  const oldImage = join(root, 'Rove.AppImage')
  await writeFile(oldImage, 'Previous application remains unchanged')
  await writeFile(join(resources, 'app-update.yml'), JSON.stringify({ provider: 'generic', url: origin, updaterCacheDirName: `rove-update-${root.split('/').at(-1)}` }))
  await writeFile(join(bootstrap, 'package.json'), JSON.stringify({ name: '@rove/desktop', version: require('./package.json').version, type: 'module', main: 'main.mjs' }))
  await writeFile(join(bootstrap, 'main.mjs'), `
    import { app, BrowserWindow, dialog, Menu, session } from 'electron';
    import { readFile } from 'node:fs/promises';
    Object.defineProperty(app, 'isPackaged', { value: true });
    Object.defineProperty(process, 'resourcesPath', { value: ${JSON.stringify(resources)} });
    app.whenReady().then(async () => {
    session.fromPartition('electron-updater', { cache: false }).setCertificateVerifyProc((request, callback) => callback(request.hostname === '127.0.0.1' ? 0 : -3));
    const { DesktopUpdates } = await import(${JSON.stringify(url('apps/desktop/dist/electron/desktop-updates.js'))});
    const { default: updater } = await import(${JSON.stringify(url('vendor/harness-desktop/node_modules/electron-updater/out/main.js'))});
    const events = [];
    dialog.showMessageBox = async options => { events.push({ ...options, type: 'dialog' }); return { response: 0, checkboxChecked: false }; };
    updater.autoUpdater.quitAndInstall = (silent, restart) => events.push({ type: 'installer', silent, restart });
    const updates = new DesktopUpdates(async () => { events.push({ type: 'before-install' }); }, async () => { events.push({ type: 'before-restart' }); });
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Rove', submenu: [updates.menuItem()] }]));
    const window = new BrowserWindow({ show: false });
    await window.loadURL('about:blank');
    globalThis.updateFixture = { check: () => updates.check(true), events, downloaded: async () => {
      const path = updater.autoUpdater.installerPath;
      return path ? { path, bytes: (await readFile(path)).toString('base64') } : undefined;
    } };
    app.on('before-quit', () => updates.dispose());
    }).catch(error => { console.error(error); app.exit(1); });
  `)
  let app: ElectronApplication | undefined, diagnostics = ''
  try {
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), APPIMAGE: oldImage, XDG_CACHE_HOME: join(root, 'cache') }
    delete env.ELECTRON_RUN_AS_NODE
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, bootstrap], env })
    app.process().stderr?.on('data', chunk => { diagnostics += chunk })
    await app.firstWindow()
    type Fixture = { check(): Promise<void>; events: Array<{ type: string; message?: string }>; downloaded(): Promise<{ path: string; bytes: string } | undefined> }
    const check = () => app!.evaluate(async () => { await (globalThis as unknown as { updateFixture: Fixture }).updateFixture.check() })
    const events = () => app!.evaluate(() => (globalThis as unknown as { updateFixture: Fixture }).updateFixture.events)
    await check()
    expect((await events()).some(row => row.message?.includes('503'))).toBe(true)
    mode = 'current'; await check()
    expect((await events()).some(row => row.message === 'You already have the latest version.')).toBe(true)
    mode = 'damaged'; await check()
    expect((await events()).some(row => row.message?.includes('checksum mismatch'))).toBe(true)
    expect((await events()).filter(row => row.type === 'before-restart' || row.type === 'installer')).toEqual([])
    expect(await readFile(oldImage, 'utf8')).toBe('Previous application remains unchanged')
    mode = 'valid'; await check()
    const final = await events()
    expect(final.filter(row => row.type === 'before-restart' || row.type === 'installer')).toEqual([
      { type: 'before-restart' }, { type: 'installer', silent: false, restart: true },
    ])
    const downloaded = await app.evaluate(() => (globalThis as unknown as { updateFixture: Fixture }).updateFixture.downloaded())
    expect(downloaded?.bytes).toBe(archive.toString('base64'))
    expect(requests.filter(path => path.split('?')[0].endsWith('.yml')).length).toBe(4)
    expect(requests.filter(path => path.split('?')[0].endsWith('.AppImage')).length).toBeGreaterThanOrEqual(2)
  } catch (error) { console.error(diagnostics); throw error }
  finally { await app?.close(); server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); await rm(root, { recursive: true, force: true }) }
})
