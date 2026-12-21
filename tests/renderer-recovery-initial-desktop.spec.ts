import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { recoveredPage } from './renderer-recovery-scenarios.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const { version } = require('./package.json') as { version: string }

test('a renderer failure before the first document finishes loading recovers without terminating native startup', async () => {
  test.setTimeout(60000)
  const root = await mkdtemp(join(tmpdir(), 'rove-first-renderer-'))
  const bootstrap = join(root, 'bootstrap'), workspace = join(root, 'workspace'), crash = join(root, 'crash.json')
  await mkdir(bootstrap); await mkdir(workspace)
  await writeFile(join(bootstrap, 'package.json'), JSON.stringify({ name: '@rove/desktop', version, type: 'module', main: 'main.mjs' }))
  await writeFile(join(bootstrap, 'main.mjs'), `import { BrowserWindow, protocol } from 'electron';
    import { writeFileSync } from 'node:fs';
    const handle = protocol.handle.bind(protocol);
    let firstDocument = true;
    protocol.handle = (scheme, handler) => handle(scheme, async request => {
      if (request.url.endsWith('/assets/recovery-pending.png')) {
        return new Promise(resolve => request.signal.addEventListener('abort', () => resolve(new Response('', { status: 499 })), { once: true }));
      }
      const response = await handler(request);
      if (firstDocument && request.url === 'rove-plugin://app/index.html') {
        firstDocument = false;
        const text = (await response.text()).replace('</body>', '<img src="/assets/recovery-pending.png"></body>');
        const headers = new Headers(response.headers); headers.delete('content-length');
        return new Response(text, { status: response.status, headers });
      }
      return response;
    });
    const load = BrowserWindow.prototype.loadURL;
    let firstLoad = true;
    BrowserWindow.prototype.loadURL = function(url, options) {
      if (firstLoad && url === 'rove-plugin://app/index.html') {
        firstLoad = false;
        this.webContents.once('dom-ready', () => {
          const contents = this.webContents;
          writeFileSync(${JSON.stringify(crash)}, JSON.stringify({ id: contents.id, pid: contents.getOSProcessId(), loading: contents.isLoadingMainFrame() }));
          process.kill(contents.getOSProcessId(), 'SIGKILL');
        });
      }
      return load.call(this, url, options);
    };
    await import(${JSON.stringify(pathToFileURL(resolve('apps/desktop/dist/electron/main.js')).href)});
  `)
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_MODEL: '', SHELL: '/bin/bash' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_RUNTIME_DIR', 'ROVE_NODE_BINARY', 'ROVE_API_KEY', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
  let app: ElectronApplication | undefined, stderr = ''
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, bootstrap], env })
    app.process().stderr?.on('data', chunk => { stderr += chunk.toString() })
    await expect.poll(() => readFile(crash, 'utf8').catch(() => '')).not.toBe('')
    const first = JSON.parse(await readFile(crash, 'utf8')) as { id: number; pid: number; loading: boolean }
    expect(first.loading).toBe(true)
    await expect.poll(() => recoveredPage(app!, `document.querySelector('.terminal-session')?.getAttribute('data-phase')`).catch(() => undefined), { timeout: 20000 }).toBe('ready')
    const restored = await app.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows()[0]!.webContents
      return { id: contents.id, pid: contents.getOSProcessId() }
    })
    expect(restored.id).toBe(first.id); expect(restored.pid).not.toBe(first.pid)
  } catch (error) { console.error('Initial renderer recovery:', stderr); throw error }
  finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})

test('an ordinary first-document resource failure still reports its error and closes native startup', async () => {
  test.setTimeout(45000)
  const root = await mkdtemp(join(tmpdir(), 'rove-first-resource-'))
  const bootstrap = join(root, 'bootstrap'), workspace = join(root, 'workspace')
  const failure = join(root, 'failure'), quitting = join(root, 'quitting.json')
  await mkdir(bootstrap); await mkdir(workspace)
  await writeFile(join(bootstrap, 'package.json'), JSON.stringify({ name: '@rove/desktop', version, type: 'module', main: 'main.mjs' }))
  await writeFile(join(bootstrap, 'main.mjs'), `import { app, BrowserWindow, protocol } from 'electron';
    import { appendFileSync, writeFileSync } from 'node:fs';
    const handle = protocol.handle.bind(protocol);
    protocol.handle = (scheme, handler) => handle(scheme, request => request.url === 'rove-plugin://app/index.html' ? Response.error() : handler(request));
    const report = console.error;
    console.error = (...args) => { appendFileSync(${JSON.stringify(failure)}, args.map(String).join(' ') + '\\n'); report(...args); };
    app.once('before-quit', () => writeFileSync(${JSON.stringify(quitting)}, JSON.stringify({ pid: process.pid, crashed: BrowserWindow.getAllWindows()[0]?.webContents.isCrashed() ?? false })));
    await import(${JSON.stringify(pathToFileURL(resolve('apps/desktop/dist/electron/main.js')).href)});
  `)
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_RUNTIME_DIR', 'ROVE_NODE_BINARY', 'ROVE_API_KEY', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
  let app: ElectronApplication | undefined
  try {
    // Native startup may already have closed before Playwright acquires it.
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, bootstrap], env }).catch(() => undefined)
    await expect.poll(() => readFile(failure, 'utf8').catch(() => '')).toContain('ERR_FAILED')
    const stopped = JSON.parse(await readFile(quitting, 'utf8')) as { pid: number; crashed: boolean }
    expect(stopped.crashed).toBe(false)
    await expect.poll(() => { try { process.kill(stopped.pid, 0); return false } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true
      throw error
    } }).toBe(true)
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
