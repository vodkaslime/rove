import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { clientInspector } from './client-reflection.js'
import { registryFixture } from './registry-fixture.js'

export function eventInspectionScenario(managed: boolean, executable?: string) {
test('exact event discovery supports a live listener, source updates and owned cleanup', async ({}, info) => {
  test.setTimeout(managed ? 180000 : 90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-event-desktop-'))
  const model = await planningFixture()
  const registry = managed && !executable ? await registryFixture(root) : undefined
  let app: ElectronApplication | undefined
  let passed = false
  const proof = crypto.randomUUID()
  const results: Array<{ method: string; input?: object; text: string }> = []
  let receipt: { path: string; version: string; packaged: boolean } | undefined
  const launches: Array<{ path: string; version: string; packaged: boolean }> = []
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined &&
      !key.startsWith('ROVE_') && !['ELECTRON_RUN_AS_NODE', 'NODE_PATH', 'NODE_OPTIONS'].includes(key))) as Record<string, string>
    Object.assign(env, { SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: 'event-inspection-fixture',
      ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '', ROVE_CONTEXT_WINDOW: '32768', ROVE_MAX_TOKENS: '8192' })
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    const expectedVersion = JSON.parse(await readFile(resolve('package.json'), 'utf8')).version
    const launch = async (application: string) => {
      app = await electron.launch({ executablePath: executable ?? createRequire(resolve('apps/desktop/package.json'))('electron'),
        args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [application])],
        chromiumSandbox: executable ? true : undefined, cwd: root, env })
      receipt = await app.evaluate(({ app }) => ({ path: app.getAppPath(), version: app.getVersion(), packaged: app.isPackaged }))
      launches.push(receipt)
      expect(receipt.version).toBe(expectedVersion)
      if (executable) expect(receipt.packaged).toBe(true)
      else expect(await realpath(receipt.path)).toBe(await realpath(application))
      const page = await app.firstWindow()
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      return page
    }
    let page = await launch(resolve('apps/desktop'))
    if (registry) {
      await app!.close()
      const installed = await realpath(join(root, 'profile/profiles/desktop/node_modules/@rove/desktop'))
      expect(installed.startsWith(resolve('.') + '/')).toBe(false)
      page = await launch(installed)
    }
    const terminal = await page.locator('.terminal-session').first().getAttribute('data-terminal-id')
    const { call } = clientInspector(page, model)
    const query = async (input?: object) => {
      const text = await call('cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'events', ...(input ? { input } : {}) })
      results.push({ method: 'events', input, text })
      expect(text).not.toContain('tool result middle pruned')
      return JSON.parse(text).data
    }
    const directory = await query()
    const event = (directory.events as Array<{ name: string }>).find(row => row.name === 'module/views')?.name
    expect(event).toBeDefined()
    const detail = await query({ event })
    expect(detail.events[0].typeNames).toEqual(['ModuleView'])
    const exact = await query({ event, type: 'ModuleView' })
    expect(exact.events[0].signature).toContain('(views: ModuleView[], rootDir: string)')
    expect(exact.events[0].types[0].declaration).toContain('interface ModuleView')
    const define = async (name: string, host: string, pluginId?: string) => {
      const text = await call('cordis_define', { plugin: pluginId ? { kind: 'existing', pluginId } : { kind: 'new', idPrefix: 'event' },
        name, purpose: 'Verify the inspected event payload through a live module', code: { host } })
      const match = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(text)
      expect(match).not.toBeNull()
      return { pluginId: match![1]!, packageId: match![2]! }
    }
    const observer = await define('event-observer', `return { inject: ['moduleViews'], apply(ctx) {
      let previous;
      ctx.on(${JSON.stringify(event)}, (views, rootDir) => {
        const source = views.find(view => view.module === 'event-source');
        if (!source || source.text === previous) return;
        previous = source.text;
        ctx.moduleViews.publish({ module: 'event-observer', title: 'Event observer', text: rootDir,
          values: { Observed: source.text } });
      });
    } }`)
    expect(model.requests.at(-1)!.messages.some(row => row.role === 'tool' && row.content === results[2]!.text),
      'a later model request must retain the complete event payload').toBe(true)
    await call('cordis_run', { ...observer, mode: 'run' })
    const publish = (value: string) => `return { inject: ['moduleViews'], apply(ctx) {
      ctx.moduleViews.publish({ module: 'event-source', title: 'Event source', text: ${JSON.stringify(value)}, values: {} });
    } }`
    const source = await define('event-source', publish(proof + '-1'))
    await call('cordis_run', { ...source, mode: 'run' })
    const observed = () => page.evaluate(async () => (await window.rove.state()).views.find(row => row.module === 'event-observer'))
    await expect.poll(async () => (await observed())?.values.Observed).toBe(proof + '-1')
    expect((await observed())?.text).toBe(root)
    await page.getByRole('button', { name: 'Views', exact: true }).click()
    await page.getByRole('button', { name: 'Open Event observer view', exact: true }).click()
    const view = page.getByRole('region', { name: 'Event observer view', exact: true })
    await expect(view).toContainText(proof + '-1')
    const update = await define('event-source', publish(proof + '-2'), source.pluginId)
    await call('cordis_run', { ...update, mode: 'update' })
    await expect(view).toContainText(proof + '-2')
    await page.screenshot({ path: info.outputPath('event-observer.png') })
    await call('cordis_stop', { pluginId: observer.pluginId })
    await expect.poll(observed).toBeUndefined()
    await expect(view).toContainText('Event observer is not available')
    const afterStop = await define('event-source', publish(proof + '-3'), source.pluginId)
    await call('cordis_run', { ...afterStop, mode: 'update' })
    expect((await page.evaluate(() => window.rove.state())).views.find(row => row.module === 'event-source')?.text).toBe(proof + '-3')
    expect(await observed()).toBeUndefined()
    expect(await page.locator('.terminal-session').first().getAttribute('data-terminal-id')).toBe(terminal)
    await call('cordis_stop', { pluginId: source.pluginId })
    passed = true
  } finally {
    if (!passed) await app?.windows()[0]?.screenshot({ path: info.outputPath('failure.png') }).catch(error => console.error(error))
    await writeFile(info.outputPath('event-inspection.json'), JSON.stringify({ passed, receipt, launches, results, proof,
      modelRequests: model.requests.length, scope: 'Actual source/independently installed/packaged desktop and original tools with scripted model decisions; not real-model generation quality.' }, null, 2) + '\n')
    try { await app?.close() } finally { await model.close(); await registry?.close(); if (passed) await rm(root, { recursive: true, force: true }); else console.error(`Event evidence retained: ${root}`) }
  }
})
}
