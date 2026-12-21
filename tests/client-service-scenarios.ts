import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { clientInspector } from './client-reflection.js'
import { registryFixture } from './registry-fixture.js'
import { pluginAction } from './plugin-panel.js'

export function clientServiceScenario(managed: boolean, executable?: string) {
test('Client discovery retains exact registration documentation through native routing, approval and cleanup', async ({}, info) => {
  test.setTimeout(managed ? 180000 : 90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-client-contract-'))
  const model = await planningFixture()
  const registry = managed && !executable ? await registryFixture(root) : undefined
  let app: ElectronApplication | undefined
  let passed = false
  const proof = crypto.randomUUID()
  const results: Array<{ input: object; text: string }> = []
  const catalog: Array<{ input: object; text: string }> = []
  let receipt: { path: string; version: string; packaged: boolean } | undefined
  const launches: Array<{ path: string; version: string; packaged: boolean }> = []
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined &&
      !key.startsWith('ROVE_') && !['ELECTRON_RUN_AS_NODE', 'NODE_PATH', 'NODE_OPTIONS'].includes(key))) as Record<string, string>
    Object.assign(env, { SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: 'client-contract-fixture',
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
    const inspectManifest = async (input: object) => {
      const text = await call('cordis_inspect_list', input)
      catalog.push({ input, text })
      expect(text).not.toContain('tool result middle pruned')
      return JSON.parse(text)
    }
    const providerKeys: string[] = []
    let offset: number | undefined
    do {
      const directory = await inspectManifest(offset === undefined ? {} : { offset })
      expect(directory.mode).toBe('directory')
      providerKeys.push(...directory.providers.map((provider: { platform: string; id: string }) => `${provider.platform}/${provider.id}`))
      offset = directory.nextOffset
    } while (offset !== undefined)
    expect(providerKeys).toEqual(expect.arrayContaining(['host/Service', 'host/RoveRuntime', 'client/Service', 'client/Slots', 'client/RoveClient']))
    const slotManifest = await inspectManifest({ platform: 'client', provider: 'Slots', method: 'listSubTree' })
    expect(slotManifest.providers[0].methods[0].inputSchema.properties.root.type).toBe('string')
    const slotManifestText = catalog.at(-1)!.text
    const presentation = await page.evaluate(async () => (await window.rove.state()).events.findLast(event =>
      event.type === 'agent/action' && event.data.phase === 'requested' && event.data.tool === 'cordis_inspect_list')?.data.callView)
    expect(presentation).toMatchObject({ title: 'Inspect Cordis client Slots.listSubTree schema' })
    const slotQuery = JSON.parse(await call('cordis_inspect_query', { platform: 'client', provider: 'Slots', method: 'listSubTree', input: { root: 'rove.workspace' } }))
    expect(slotQuery.data.requestedRoot).toEqual({ name: 'rove.workspace', available: true })
    const serviceManifest = await inspectManifest({ platform: 'client', provider: 'Service', method: 'listService' })
    expect(serviceManifest.providers[0].methods[0].inputSchema.properties.service.type).toBe('string')
    expect(model.requests.at(-1)!.messages.some(row => row.role === 'tool' && row.content === slotManifestText),
      'the subsequent query retains the complete Slot input schema before ordinary conversation compaction').toBe(true)
    const query = async (input: object) => {
      const text = await call('cordis_inspect_query', { platform: 'client', provider: 'Service', method: 'listService', input })
      results.push({ input, text })
      expect(text).not.toContain('tool result middle pruned')
      return JSON.parse(text).data
    }
    const slots = await query({ service: 'slots' })
    const member = (slots.service.methods as Array<{ signature: string }>).find(row => row.signature.includes('register:'))!.signature
    const detail = await query({ service: 'slots', member })
    expect(detail.typeNames).toContain('SlotCore')
    expect(detail.service.methods[0].description).toContain('disposal')
    const exact = await query({ service: 'slots', member, type: 'SlotCore' })
    expect(exact.referencedTypes).toHaveLength(1)
    expect(exact.referencedTypes[0].declaration).toContain('register')
    for (const service of ['sessions', 'locale']) {
      const directory = await query({ service })
      expect(directory.service.key).toBe(service)
      expect(directory.service.methods.length).toBeGreaterThan(0)
      expect(directory.service.methods.every((row: object) => Object.keys(row).join() === 'signature')).toBe(true)
    }
    const missing = await query({ service: 'slots', member: 'absent' })
    expect(missing.mode).toBe('missing')
    expect(missing.note).toContain('signature')
    const client = `return { inject: ['slots'], apply(ctx) {
      ctx.slots.register({ name: 'rove.workspace', id: 'client-contract', label: 'Client contract' }, function View() {
        const [count, setCount] = React.useState(0);
        return React.createElement('section', { 'aria-label': 'Inspected Client counter' },
          React.createElement('p', null, ${JSON.stringify(proof)}),
          React.createElement('output', null, String(count)),
          React.createElement('button', { onClick: () => setCount(count + 1) }, 'Increment contract counter'));
      });
    } }`
    const defined = await call('cordis_define', { plugin: { kind: 'new', idPrefix: 'view' }, name: 'client-contract',
      purpose: 'Exercise the inspected Client registration contract', code: { client } })
    const match = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(defined)
    expect(match, defined).not.toBeNull()
    expect(model.requests.at(-1)!.messages.some(row => row.role === 'tool' && row.content === results[2]!.text),
      'a later model request retains the full selected registration declaration').toBe(true)
    const pluginId = match![1]!, packageId = match![2]!
    await call('cordis_run', { pluginId, packageId, mode: 'run' })
    const view = page.getByRole('region', { name: 'Inspected Client counter', exact: true })
    await expect(view).toHaveCount(0)
    await pluginAction(page, 'client-contract', 'Allow future versions of this plugin')
    await page.getByRole('tab', { name: 'Client contract', exact: true }).click()
    await expect(view).toContainText(proof)
    await view.getByRole('button', { name: 'Increment contract counter' }).click()
    await expect(view.locator('output')).toHaveText('1')
    await page.screenshot({ path: info.outputPath('client-contract.png') })
    await pluginAction(page, 'client-contract', 'Stop')
    await expect(view).toHaveCount(0)
    expect(await page.locator('.terminal-session').first().getAttribute('data-terminal-id')).toBe(terminal)
    passed = true
  } finally {
    if (!passed) await app?.windows()[0]?.screenshot({ path: info.outputPath('failure.png') }).catch(error => console.error(error))
    await writeFile(info.outputPath('client-inspection.json'), JSON.stringify({ passed, receipt, launches, results, catalog, proof,
      modelRequests: model.requests.length, scope: 'Actual source/independently installed/packaged desktop and original tools with scripted model decisions; not real-model authoring quality.' }, null, 2) + '\n')
    try { await app?.close() } finally { await model.close(); await registry?.close(); if (passed) await rm(root, { recursive: true, force: true }); else console.error(`Client discovery evidence retained: ${root}`) }
  }
})
}
