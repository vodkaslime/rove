import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { clientInspector } from './client-reflection.js'
import { registryFixture } from './registry-fixture.js'
import { pluginAction } from './plugin-panel.js'

export function hostReferenceScenario(managed: boolean, executable?: string) {
test('Host reference discovery supports an interactive file reader with complete contracts and owned cleanup', async ({}, info) => {
  test.setTimeout(managed ? 180000 : 90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-host-reference-'))
  const model = await planningFixture()
  const registry = managed && !executable ? await registryFixture(root) : undefined
  let app: ElectronApplication | undefined
  let passed = false
  const proof = crypto.randomUUID()
  const results: Array<{ input: object; text: string }> = []
  let authoring: { query: object; schema: string; slot: string; retainedGuideCharacters: number;
    references: Array<{ path: string; text: string }> } | undefined
  let saved: { guide: string; draft: { id: string; status: string; source?: string; clientSource?: string } } | undefined
  let toolDiscovery: { names: string[]; schema: string; readResult: string } | undefined
  let receipt: { path: string; version: string; packaged: boolean } | undefined
  const launches: Array<{ path: string; version: string; packaged: boolean }> = []
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined &&
      !key.startsWith('ROVE_') && !['ELECTRON_RUN_AS_NODE', 'NODE_PATH', 'NODE_OPTIONS'].includes(key))) as Record<string, string>
    Object.assign(env, { SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: 'host-reference-fixture',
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
    const guide = await call('skill', { name: 'cordis-plugin-development' })
    expect(guide).not.toContain('tool result middle pruned')
    expect(guide).toContain('Both `code.host` and `code.client` are plain JavaScript function bodies')
    const resourceBase = guide.match(/Base directory for this skill: (.+)/)?.[1]
    expect(resourceBase).toBeTruthy()
    const references: Array<{ path: string; text: string }> = []
    for (const [name, required] of [
      ['runtime', '## Manage side effects'],
      ['client-ui', 'slots.inject'],
      ['host-client', "harness.handle('read-state'"],
    ]) {
      const relative = `references/${name}.md`
      expect(guide).toContain(`](${relative})`)
      const path = join(resourceBase!, relative)
      const text = await call('read', { file_path: path })
      expect(text).not.toContain('tool result middle pruned')
      expect(text).toContain(required!)
      references.push({ path, text })
    }
    expect(guide).not.toContain('method schemas in one call')
    // Execute the exact nested-input example delivered by the installed Skill.
    // The scenario must not repair its arguments before invoking the original tool.
    const example = /then query `(\{"platform":"client"[^`]+\})`/.exec(guide)
    expect(example, 'the loaded Skill provides its workspace query').not.toBeNull()
    const guidedQuery = JSON.parse(example![1]!)
    const schema = await call('cordis_inspect_list', { platform: guidedQuery.platform,
      provider: guidedQuery.provider, method: guidedQuery.method })
    expect(JSON.parse(schema).mode).toBe('method')
    const slot = await call('cordis_inspect_query', guidedQuery)
    expect(JSON.parse(slot).data.selected.name).toBe('rove.workspace')
    const workspaceContract = JSON.parse(slot).data.selected.catalog
    expect(workspaceContract.description).toContain('dockable workspace')
    expect(workspaceContract.description).toContain('ctx.slots.inject')
    expect(workspaceContract.registration).toContainEqual(expect.objectContaining({ name: 'id', required: true }))
    expect(workspaceContract.registration).toContainEqual(expect.objectContaining({ name: 'label', required: false }))
    expect(slot).not.toContain('tool result middle pruned')
    const retainedGuide = model.requests.at(-1)!.messages.find(row => row.role === 'tool'
      && String(row.content).includes('Develop Dynamic Cordis Plugins'))
    expect(retainedGuide, 'a subsequent model request retains the navigation instructions').toBeDefined()
    expect(String(retainedGuide!.content)).toContain('Directory pages contain names, not schemas')
    expect(String(retainedGuide!.content)).toContain(example![1]!)
    for (const reference of references) {
      expect(model.requests.at(-1)!.messages.some(row => row.role === 'tool' && row.content === reference.text),
        `the subsequent model request retains ${reference.path}`).toBe(true)
    }
    authoring = { query: guidedQuery, schema, slot, retainedGuideCharacters: String(retainedGuide!.content).length, references }
    await writeFile(join(root, 'proof.txt'), proof)
    const toolNames: string[] = []
    let toolOffset: number | undefined
    do {
      const text = await call('cordis_inspect_query', { platform: 'host', provider: 'Tool', method: 'listTools',
        ...(toolOffset === undefined ? {} : { input: { offset: toolOffset } }) })
      expect(text).not.toContain('tool result middle pruned')
      const directory = JSON.parse(text).data
      expect(directory.mode).toBe('catalog')
      toolNames.push(...directory.tools.map((tool: { name: string }) => tool.name))
      if (directory.nextOffset !== undefined) expect(directory.nextOffset).toBeGreaterThan(toolOffset ?? 0)
      toolOffset = directory.nextOffset
    } while (toolOffset !== undefined)
    expect(toolNames).toContain('read')
    expect(new Set(toolNames).size).toBe(toolNames.length)
    const toolSchema = await call('cordis_inspect_query', { platform: 'host', provider: 'Tool', method: 'listTools', input: { name: 'read' } })
    expect(toolSchema).not.toContain('tool result middle pruned')
    const readTool = JSON.parse(toolSchema).data.tools[0]
    expect(readTool.name).toBe('read')
    expect(readTool.parameters.properties.file_path.type).toBe('string')
    const readResult = await call(readTool.name, { file_path: 'proof.txt' })
    expect(readResult).toContain(proof)
    expect(model.requests.at(-1)!.messages.some(row => row.role === 'tool' && row.content === toolSchema),
      'the subsequent file read retains the complete discovered Tool schema').toBe(true)
    toolDiscovery = { names: toolNames, schema: toolSchema, readResult }
    const query = async (provider: 'Service' | 'Event', input: object = {}) => {
      const text = await call('cordis_inspect_query', { platform: 'host', provider,
        method: provider === 'Service' ? 'listService' : 'listEvents', input })
      results.push({ input: { provider, ...input }, text })
      expect(text).not.toContain('tool result middle pruned')
      return JSON.parse(text).data
    }
    const keys: string[] = []
    let offset: number | undefined
    do {
      const page = await query('Service', offset === undefined ? {} : { offset })
      if (offset === undefined) expect(model.requests.at(-1)!.messages.some(row => row.role === 'tool' && row.content === slot),
        'the next model request retains the complete Rove workspace registration contract').toBe(true)
      keys.push(...page.services.map((row: { key: string }) => row.key))
      offset = page.nextOffset
    } while (offset !== undefined)
    expect(keys).toContain('fs')
    const methods: Array<{ signature: string }> = (await query('Service', { service: 'fs' })).service.methods
    for (const name of ['resolve(', 'readText(']) {
      const member = methods.find(row => row.signature.includes(name))!.signature
      const detail = await query('Service', { service: 'fs', member })
      expect(detail.service.methods[0].description.length).toBeGreaterThan(0)
      expect(detail.typeNames).toContain('FsTarget')
      const text = results.at(-1)!.text
      const exact = await query('Service', { service: 'fs', member, type: 'FsTarget' })
      expect(exact.referencedTypes.some((row: { declaration: string }) => row.declaration.includes('FsTarget'))).toBe(true)
      expect(model.requests.at(-1)!.messages.some(row => row.role === 'tool' && row.content === text),
        'the subsequent type query retains the complete filesystem member').toBe(true)
    }
    const listener = await query('Event', { event: 'session/created' })
    expect(listener.event.signature).toContain('Session')
    expect(listener.typeNames).toContain('Session')
    const listenerText = results.at(-1)!.text
    const payload = await query('Event', { event: 'session/created', type: 'Session' })
    expect(payload.referencedTypes.some((row: { name: string }) => row.name === 'Session')).toBe(true)
    expect(model.requests.at(-1)!.messages.some(row => row.role === 'tool' && row.content === listenerText)).toBe(true)
    const host = `return { inject: ['fs'], apply(ctx) {
      ctx.effect(() => harness.handle('read', async () => ctx.fs.readText(await ctx.fs.resolve('proof.txt'))));
    } }`
    const client = `return { inject: ['slots'], apply(ctx) {
      ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'host-reference', label: 'File reader' }, function View() {
        const [text, setText] = React.useState('Loading');
        const refresh = () => { host.call('read').then(setText, error => setText(String(error))); };
        React.useEffect(() => { refresh(); }, []);
        return React.createElement('section', { 'aria-label': 'Inspected file reader' },
          React.createElement('output', null, text),
          React.createElement('button', { onClick: refresh }, 'Refresh'));
      }));
    } }`
    const defined = await call('cordis_define', { plugin: { kind: 'new', idPrefix: 'reader' }, name: 'host-reference',
      purpose: 'Read real workspace data through the inspected filesystem contracts', code: { host, client } })
    const match = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(defined)
    expect(match, defined).not.toBeNull()
    await call('cordis_run', { pluginId: match![1]!, packageId: match![2]!, mode: 'run' })
    const view = page.getByRole('region', { name: 'Inspected file reader', exact: true })
    await expect(view).toHaveCount(0)
    await pluginAction(page, 'host-reference', 'Allow future versions of this plugin')
    await page.getByRole('tab', { name: 'File reader', exact: true }).click()
    await expect(view.locator('output')).toHaveText(proof)
    const requestsBeforeRefresh = model.requests.length
    await writeFile(join(root, 'proof.txt'), proof + '-updated')
    await view.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(view.locator('output')).toHaveText(proof + '-updated')
    expect(model.requests.length).toBe(requestsBeforeRefresh)
    const moduleGuide = await call('module_api', {})
    expect(moduleGuide).not.toContain('tool result middle pruned')
    const moduleInstructions = JSON.parse(moduleGuide).guide
    expect(moduleInstructions).toContain('module_save_plugin')
    expect(moduleInstructions).toContain('Saving never installs or runs code')
    const draft = JSON.parse(await call('module_save_plugin', {
      pluginId: match![1]!, packageId: match![2]!, name: 'saved-file-reader',
    }))
    expect(draft.status).toBe('pending')
    const reviewed = JSON.parse(await call('module_draft_inspect', { id: draft.id }))
    expect(reviewed.status).toBe('pending')
    expect(reviewed.source).toBe(host)
    expect(reviewed.clientSource).toBe(client)
    expect(model.requests.at(-1)!.messages.some(row => row.role === 'tool' && row.content === moduleGuide),
      'the complete module guide remains available while saving the actual plugin source').toBe(true)
    const modules = JSON.parse(await call('module_list', {}))
    expect(modules.some((module: { name: string }) => module.name === 'saved-file-reader')).toBe(false)
    await expect(view.locator('output')).toHaveText(proof + '-updated')
    saved = { guide: moduleGuide, draft: reviewed }
    await page.screenshot({ path: info.outputPath('host-reference.png') })
    await pluginAction(page, 'host-reference', 'Stop')
    await expect(view).toHaveCount(0)
    expect(await page.locator('.terminal-session').first().getAttribute('data-terminal-id')).toBe(terminal)
    passed = true
  } finally {
    if (!passed) await app?.windows()[0]?.screenshot({ path: info.outputPath('failure.png') }).catch(error => console.error(error))
    await writeFile(info.outputPath('host-reference.json'), JSON.stringify({ passed, receipt, launches, authoring, toolDiscovery, saved, results, proof,
      modelRequests: model.requests.length, scope: 'Actual source/independently installed/packaged desktop and original tools with scripted model decisions; not real-model authoring quality.' }, null, 2) + '\n')
    try { await app?.close() } finally { await model.close(); await registry?.close(); if (passed) await rm(root, { recursive: true, force: true }); else console.error(`Host discovery evidence retained: ${root}`) }
  }
})
}
