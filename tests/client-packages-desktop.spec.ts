import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const require = createRequire(resolve('apps/desktop/package.json'))

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'rove-client-packages-desktop-'))
  await cp(resolve('examples/plugin-packages'), join(root, 'extensions'), { recursive: true })
  const config = join(root, 'extensions', 'plugins.cordis.yml')
  const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_PLUGIN_CONFIG: config, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID
  const launch = () => electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
  return { root, config, launch }
}

test('configured packages deliver real Client dependencies and shared UI through the Node Host carrier', async () => {
  const f = await fixture()
  let app: ElectronApplication | undefined
  try {
    app = await f.launch()
    let page = await app.firstWindow()
    const timer = page.getByRole('region', { name: 'Focus timer', exact: true })
    await expect(timer).toBeVisible()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(timer.getByLabel('Elapsed time')).toHaveText('00:00')
    await timer.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(timer.getByLabel('Elapsed time')).not.toHaveText('00:00')
    await timer.getByRole('button', { name: 'Pause', exact: true }).click()
    await timer.getByRole('button', { name: 'Reset', exact: true }).click()
    await expect(timer.getByLabel('Elapsed time')).toHaveText('00:00')
    const graph = await page.evaluate(async () => (await window.rove.client.boot()).find(row => row.kind === 'global' && row.name === '__DSH_BOOT__'))
    expect(graph?.kind).toBe('global')
    if (graph?.kind !== 'global') throw new Error('Missing original boot graph')
    const boot = graph.value as { entries: Array<{ id: string; url: string }> }
    expect(boot.entries.map(row => row.id)).toEqual(expect.arrayContaining(['@deepseek-ai/dsh-client-modules', '@rove-example/format-duration', '@rove-example/focus-timer']))
    const resource = boot.entries.find(row => row.id === '@rove-example/focus-timer')!
    const served = await app.evaluate(async ({ net }, url) => {
      const good = await net.fetch(`rove-plugin://app${url}`)
      const head = await net.fetch(`rove-plugin://app${url}`, { method: 'HEAD' })
      const unknown = await net.fetch('rove-plugin://app/plugins/unknown.js')
      const file = await net.fetch('rove-plugin://app/invoke')
      return { status: good.status, source: await good.text(), head: await head.text(), unknown: unknown.status, file: file.status }
    }, resource.url)
    expect(served.status).toBe(200)
    expect(served.source).toContain('@rove-example/focus-timer')
    expect(served.head).toBe('')
    expect(served.unknown).toBe(404)
    expect(served.file).toBe(404)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
    await dialog.getByRole('button', { name: 'Plugins', exact: true }).click()
    await dialog.getByRole('tab', { name: 'Plugin list', exact: true }).click()
    await dialog.getByRole('searchbox', { name: 'Search plugins' }).fill('focus-timer')
    await expect(dialog).toContainText('./focus-timer/index.js')
    await dialog.getByRole('searchbox', { name: 'Search plugins' }).fill('format-duration')
    await expect(dialog).toContainText('./format-duration/index.js')
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-client-packages.png' })
    await page.reload()
    await expect(timer).toBeVisible()
    await expect(timer.getByLabel('Elapsed time')).toHaveText('00:00')
    await app.close(); app = undefined
    await writeFile(f.config, (await readFile(f.config, 'utf8')).replace('- id: focus-timer', '- id: focus-timer\n  disabled: true'))
    app = await f.launch(); page = await app.firstWindow()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(page.getByRole('region', { name: 'Focus timer', exact: true })).toHaveCount(0)
  } finally { try { await app?.close() } finally { await rm(f.root, { recursive: true, force: true }) } }
})

test('a missing Client dependency names the packages on the startup error page', async () => {
  const f = await fixture()
  let app: ElectronApplication | undefined
  try {
    await writeFile(f.config, '- id: timer\n  name: ./focus-timer/index.js\n')
    app = await f.launch()
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('@rove-example/focus-timer')
    await expect(page.getByRole('alert')).toContainText('@rove-example/format-duration')
    await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible()
    await page.screenshot({ path: '.artifacts/rove-client-package-error.png' })
  } finally { try { await app?.close() } finally { await rm(f.root, { recursive: true, force: true }) } }
})

test('a transient bootstrap read failure can retry the actual package boot', async () => {
  const f = await fixture()
  let app: ElectronApplication | undefined
  try {
    app = await f.launch()
    const page = await app.firstWindow()
    await expect(page.getByRole('region', { name: 'Focus timer', exact: true })).toBeVisible()
    await app.evaluate(({ ipcMain }) => {
      const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers
      const original = handlers.get('rove:client:boot')!
      let fail = true
      ipcMain.removeHandler('rove:client:boot')
      ipcMain.handle('rove:client:boot', (...args) => {
        if (fail) { fail = false; throw new Error('Fixture bootstrap transport failure') }
        return original(...args)
      })
    })
    await page.reload()
    await expect(page.getByRole('alert')).toContainText('Fixture bootstrap transport failure')
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Focus timer', exact: true })).toBeVisible()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  } finally { try { await app?.close() } finally { await rm(f.root, { recursive: true, force: true }) } }
})

test('a pending Client package reports its dependency and recovers when a provider appears', async () => {
  const f = await fixture()
  let app: ElectronApplication | undefined
  try {
    const path = join(f.root, 'extensions', 'focus-timer', 'client.js')
    await writeFile(path, (await readFile(path, 'utf8')).replace("inject: ['slots']", "inject: ['slots', 'unavailableExampleService']"))
    const provider = join(f.root, 'extensions', 'provider')
    await mkdir(provider)
    await writeFile(join(provider, 'package.json'), JSON.stringify({
      name: '@rove-example/availability', version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web', inject: [] } },
    }))
    await writeFile(join(provider, 'index.js'), 'export function apply() {}\n')
    await writeFile(join(provider, 'client.js'), `window.__ModuleLoader__.load({ id: '@rove-example/availability', factory() {
      return { apply(ctx) {
        const button = document.createElement('button');
        button.textContent = 'Provide example service';
        Object.assign(button.style, { position: 'fixed', bottom: '32px', left: '8px', zIndex: '1000' });
        let provider;
        button.onclick = async () => {
          button.disabled = true;
          try {
            if (provider) { await provider.dispose(); provider = undefined; }
            else { provider = ctx.plugin({ apply(scope) { scope.provide('unavailableExampleService', {}); } }); await provider; }
            button.textContent = provider ? 'Withdraw example service' : 'Provide example service';
          } finally { button.disabled = false; }
        };
        document.body.append(button);
        ctx.effect(() => () => button.remove());
      } };
    } });\n`)
    await writeFile(f.config, (await readFile(f.config, 'utf8')) + '\n- id: availability\n  name: ./provider/index.js\n')
    app = await f.launch()
    const page = await app.firstWindow()
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const waiting = page.getByRole('alert', { name: 'Plugin startup failures' })
    const timer = page.getByRole('region', { name: 'Focus timer', exact: true })
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    await expect(waiting).toContainText('@rove-example/focus-timer')
    await expect(waiting).toContainText('unavailableExampleService')
    await expect(timer).toHaveCount(0)
    await page.getByRole('button', { name: 'Provide example service', exact: true }).click()
    await expect(timer).toBeVisible()
    await expect.poll(() => waiting.allTextContents()).toEqual([])
    await timer.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(timer.getByLabel('Elapsed time')).not.toHaveText('00:00')
    await page.getByRole('button', { name: 'Withdraw example service', exact: true }).click()
    await expect(timer).toHaveCount(0)
    await expect(waiting).toContainText('unavailableExampleService')
    await page.getByRole('button', { name: 'Provide example service', exact: true }).click()
    await expect(timer).toBeVisible()
    await expect.poll(() => waiting.allTextContents()).toEqual([])
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal!)
    await app.close(); app = undefined
    expect(errors).toEqual([])
  } finally { try { await app?.close() } finally { await rm(f.root, { recursive: true, force: true }) } }
})
