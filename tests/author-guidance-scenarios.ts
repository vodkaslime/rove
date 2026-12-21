import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture, planningReply, planningTool, planningCompaction } from './planning-fixture.js'
import { pluginAction } from './plugin-panel.js'
import { clientInspector } from './client-reflection.js'
import { registryFixture } from './registry-fixture.js'
import { presetSurface } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function authorGuidanceScenario(managed: boolean, executable?: string) {
for (const preset of ['Workspace', 'Creator mode', 'PTC mode']) {
test(`${preset}: live discovery and the model-visible view example survive frame restoration`, async ({}, info) => {
  test.setTimeout(managed ? 180000 : 90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-author-guidance-'))
  const workspace = join(root, 'workspace'), extension = join(root, 'extension')
  await mkdir(workspace); await mkdir(extension)
  const model = await planningFixture()
  const registry = managed && !executable ? await registryFixture(root) : undefined
  let app: ElectronApplication | undefined
  let registration = '', source = '', pluginId = '', packageId = '', step = 0
  let directory = '', serviceDirectory = '', exact = '', passed = false
  let eventGuidance = false
  let clientServiceGuidance = false
  const fileProof = `file-${crypto.randomUUID().slice(0, 8)}`
  const inputFile = join(workspace, 'guided-counter.txt')
  const slots: Array<{ root?: string; result: string }> = []
  let discoveredSlotKeys: string[] = []
  const launches: Array<{ path: string; version: string; packaged: boolean }> = []
  const errors: string[] = []
  try {
    await writeFile(inputFile, fileProof)
    await writeFile(join(extension, 'package.json'), JSON.stringify({
      name: '@rove-example/layout-composition', version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web', inject: [] } },
    }))
    await writeFile(join(extension, 'index.js'), 'export function apply() {}\n')
    const controls = await readFile(resolve('tests/fixtures/layout-composition/client.js'), 'utf8')
    await writeFile(join(extension, 'client.js'), controls.replace('bottom: 0, left: 0', 'top: 80, left: 0')
      .replace('window.holdNextDraftFailure = () => {', `window.authorGuidanceSlotKeys = () => {
        const names = nodes => nodes.flatMap(node => [node.name, ...names(node.children)]);
        return names(ctx.slots.snapshot()).sort();
      };
      ctx.effect(() => () => { delete window.authorGuidanceSlotKeys });
      window.holdNextDraftFailure = () => {`))
    const patch = join(root, 'layout.patch.yml')
    await writeFile(patch, JSON.stringify([{ insert: [{ id: 'layout-fixture', name: join(extension, 'index.js') }] }]))
    const definePlugin = () => model.respond((body, response) => {
      if (planningCompaction(body, response)) return
      const tool = (name: string, args: object) => {
        if (preset === 'PTC mode') {
          planningTool(response, 'run_code', { code: `return await tools.${name}(${JSON.stringify(args)});`, description: 'Create the guided workspace counter' })
        } else planningTool(response, name, args)
      }
      if (step++ === 0) {
        // Execute the example the application actually sent to the model. The
        // fixture supplies a component, but never repairs its registration.
        const prompt = body.messages.filter(row => row.role === 'system').map(row => typeof row.content === 'string' ? row.content : JSON.stringify(row.content)).join('\n')
        eventGuidance = prompt.includes('input:{event:"exactName",type:"exact returned type name"}')
        clientServiceGuidance = prompt.includes('provider:"Service", method:"listService"')
          && prompt.includes('Properties and overloads use their full returned signatures.')
        registration = /ctx\.slots\.(?:inject|register)\([^\n]*?Component\)\)?/.exec(prompt)?.[0] ?? ''
        if (!registration) { planningReply(response, 'No workspace registration example found.'); return }
        source = `return { inject: ['slots'], apply(ctx) {
          function Component() {
            const [value, setValue] = React.useState(0);
            return React.createElement('section', { 'aria-label': 'Guided counter' },
              React.createElement('output', null, String(value)),
              React.createElement('button', { onClick: async () => setValue(await host.call('increment')) }, 'Increment guided counter'));
          }
          ${registration};
        } }`
        tool('cordis_define', { plugin: { kind: 'new', idPrefix: 'guide' }, name: 'guided-counter',
          purpose: 'Exercise the application authoring example', code: {
            host: `return { inject: ['fs'], apply(ctx) {
              let count = 0;
              harness.handle('increment', async () => {
                const target = await ctx.fs.resolve(${JSON.stringify(inputFile)});
                const proof = await ctx.fs.readText(target);
                return proof + ': ' + (++count);
              });
            } };`, client: source,
          } })
        return
      }
      const result = String(body.messages.findLast(row => row.role === 'tool')?.content ?? '')
      const receipt = preset === 'PTC mode' && step === 2
        ? (() => { const value = JSON.parse(result); return ['', value.pluginId, value.packageId] })()
        : /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(result)
      if (receipt) {
        pluginId = receipt[1]!; packageId = receipt[2]!
        tool('cordis_run', { pluginId, packageId, mode: 'run' })
      } else planningReply(response, 'The plugin activation request is recorded.')
    })
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: workspace,
      ROVE_MODEL: 'author-guidance-fixture', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '', ROVE_CONFIG_PATCH: patch,
      ROVE_CONTEXT_WINDOW: '32768', ROVE_MAX_TOKENS: '8192' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'NODE_PATH', 'NODE_OPTIONS', 'ROVE_NODE_BINARY', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    const expectedVersion = JSON.parse(await readFile(resolve('package.json'), 'utf8')).version
    const launch = async (application: string) => {
      app = await electron.launch({ executablePath: executable ?? require('electron'),
        args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [application])],
        chromiumSandbox: executable ? true : undefined, cwd: root, env })
      const receipt = await app.evaluate(({ app }) => ({ path: app.getAppPath(), version: app.getVersion(), packaged: app.isPackaged }))
      launches.push(receipt)
      if (executable) expect(receipt.packaged).toBe(true)
      else expect(await realpath(receipt.path)).toBe(await realpath(application))
      expect(receipt.version).toBe(expectedVersion)
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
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
    const { call } = clientInspector(page, model)
    directory = await call('cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'services' })
    const keys = JSON.parse(directory).data.services.map((row: { key: string }) => row.key) as string[]
    expect(keys).toContain('fs')
    expect(directory).not.toContain('tool result middle pruned')
    serviceDirectory = await call('cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'services', input: { service: keys.find(key => key === 'fs') } })
    expect(serviceDirectory).not.toContain('tool result middle pruned')
    const methods = JSON.parse(serviceDirectory).data.service.methods as Array<{ signature: string }>
    for (const name of ['resolve', 'readText']) {
      const member = methods.find(method => method.signature.includes(`${name}(`))?.signature
      expect(member).toBeDefined()
      exact = await call('cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'services', input: { service: 'fs', member } })
      expect(exact).not.toContain('tool result middle pruned')
    }
    const readContract = JSON.parse(exact).data
    expect(readContract.typeNames.includes('FsTarget')).toBe(true)
    exact = await call('cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'services',
      input: { service: 'fs', member: readContract.service.methods[0].signature, type: 'FsTarget' } })
    expect(exact).toContain('readText(target: FsTarget')
    expect(exact).toContain('interface FsTarget')
    let slotRoot: string | undefined
    for (const next of ['layout.frame', 'rove.workspace.layout', 'rove.workspace', undefined]) {
      const result = await call('cordis_inspect_query', { platform: 'client', provider: 'Slots', method: 'listSubTree',
        ...(slotRoot ? { input: { root: slotRoot } } : {}) })
      slots.push({ root: slotRoot, result })
      expect(result).not.toContain('tool result middle pruned')
      const data = JSON.parse(result).data
      if (!slotRoot) {
        const retained = model.requests.at(-1)!.messages.find(row => row.role === 'tool' && row.content === exact)
        expect(retained, 'a later model request retains the complete readText documentation').toBeDefined()
      }
      if (slotRoot) expect(data.selected.name).toBe(slotRoot)
      if (next) {
        const child = data.trees.flatMap((tree: { children: Array<{ name: string; childCount: number }> }) => tree.children)
          .find((child: { name: string }) => child.name === next)
        expect(child).toBeDefined()
        expect(child.childCount).toBeGreaterThanOrEqual(0)
        slotRoot = child.name
      }
    }
    if (preset === 'Workspace') {
      const expected = await page.evaluate(() => (window as unknown as { authorGuidanceSlotKeys(): string[] }).authorGuidanceSlotKeys())
      const found = new Set<string>()
      const expanded = new Set<string>()
      const pending: Array<{ name: string; children: Array<{ name: string; childCount: number }> }> = JSON.parse(slots[0]!.result).data.trees
      for (const tree of pending) found.add(tree.name)
      while (pending.length) {
        const tree = pending.shift()!
        expect(expanded.has(tree.name), `Slot topology must not cycle at ${tree.name}`).toBe(false)
        expanded.add(tree.name)
        for (const child of tree.children) {
          found.add(child.name)
          if (child.childCount === 0) continue
          let result = slots.find(row => row.root === child.name)?.result
          if (!result) {
            result = await call('cordis_inspect_query', { platform: 'client', provider: 'Slots', method: 'listSubTree', input: { root: child.name } })
            slots.push({ root: child.name, result })
          }
          expect(result).not.toContain('tool result middle pruned')
          const data = JSON.parse(result).data
          expect(data.requestedRoot).toEqual({ name: child.name, available: true })
          pending.push(...data.trees)
        }
      }
      discoveredSlotKeys = [...found].sort()
      expect(discoveredSlotKeys).toEqual(expected)
    }
    if (preset !== 'Workspace') {
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await presetSurface(page).getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: new RegExp(`^${preset}`) }).click()
      await expect(presetSurface(page).getByRole('button', { name: preset, exact: true })).toBeVisible()
    }
    const terminal = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
    const token = crypto.randomUUID()
    await page.evaluate(({ terminal, token }) => window.rove.terminal.write(terminal, `ROVE_GUIDANCE_PROOF='${token}'; printf '\\162eady-%s\\n' "$ROVE_GUIDANCE_PROOF"\n`), { terminal, token })
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('ready-' + token)
    definePlugin()
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Create an interactive workspace counter.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => pluginId).not.toBe('')
    expect(eventGuidance, 'the chosen preset must teach exact event/type navigation').toBe(true)
    expect(clientServiceGuidance, 'the chosen preset must teach exact Client member/type navigation').toBe(true)
    if (preset !== 'PTC mode') await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
    await pluginAction(page, 'guided-counter', 'Allow future versions of this plugin')
    await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
    const view = page.getByRole('region', { name: 'Guided counter', exact: true })
    await expect(view).toBeVisible()
    await view.getByRole('button').click()
    await expect(view.locator('output')).toHaveText(`${fileProof}: 1`)
    const activeRun = (await page.evaluate(() => window.rove.state())).plugins.find(row => row.pluginId === pluginId)!.activeRun
    const requests = model.requests.length
    const frameControls = page.getByLabel('Layout plugin controls')
    for (let cycle = 0; cycle < 2; cycle++) {
      await writeFile(inputFile, `${fileProof}-${cycle}`)
      await frameControls.getByRole('button', { name: 'Use default frame', exact: true }).click()
      await expect(frameControls.getByRole('status')).toHaveText('Frame: default')
      await expect(view).toHaveCount(0)
      await frameControls.getByRole('button', { name: 'Use native frame', exact: true }).click()
      await expect(frameControls.getByRole('status')).toHaveText('Frame: native')
      await expect(view).toBeVisible()
      await view.getByRole('button').click()
      await expect(view.locator('output')).toHaveText(`${fileProof}-${cycle}: ${cycle + 2}`)
      expect((await page.evaluate(() => window.rove.state())).plugins.find(row => row.pluginId === pluginId)!.activeRun).toEqual(activeRun)
    }
    await page.evaluate(id => window.rove.terminal.write(id, `printf '\\162etained-%s\\n' "$ROVE_GUIDANCE_PROOF"\n`), terminal)
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('retained-' + token)
    await page.screenshot({ path: info.outputPath('restored.png') })
    await pluginAction(page, 'guided-counter', 'Stop')
    await expect(view).toHaveCount(0)
    await frameControls.getByRole('button', { name: 'Use default frame', exact: true }).click()
    await expect(frameControls.getByRole('status')).toHaveText('Frame: default')
    await frameControls.getByRole('button', { name: 'Use native frame', exact: true }).click()
    await expect(frameControls.getByRole('status')).toHaveText('Frame: native')
    await expect(view).toHaveCount(0)
    expect(model.requests).toHaveLength(requests)
    expect(errors).toEqual([])
    passed = true
  } finally {
    if (!passed) {
      for (const [index, page] of (app?.windows() ?? []).entries()) {
        await page.screenshot({ path: info.outputPath(`failure-${index}.png`) }).catch(error => console.error('Failure screenshot:', error))
      }
    }
    await writeFile(info.outputPath('guidance.json'), JSON.stringify({ preset, registration, source, pluginId, packageId,
      directory, serviceDirectory, exact, eventGuidance, clientServiceGuidance, fileProof, slots, discoveredSlotKeys, launches, passed, modelRequests: model.requests.length, errors,
      scope: 'Actual source/installed/packaged application with scripted model choices; not real-model generation quality.' }, null, 2) + '\n')
    try { await app?.close() } finally {
      await model.close(); await registry?.close()
      if (passed) await rm(root, { recursive: true, force: true })
      else console.error(`Author guidance evidence retained: ${root}`)
    }
  }
})
}
}
