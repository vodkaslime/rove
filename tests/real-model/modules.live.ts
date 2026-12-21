import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash, randomInt, randomUUID } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { liveConfiguration, redactEvidence } from './configuration.mjs'
import { cloudSettings } from './cloud-configuration.mjs'
import { modelRequestCount } from './request-evidence.mjs'
import { waitForNativeStartup } from '../native-startup.js'
import { selectModule, returnToWorkspace } from '../module-manager.js'
import { pluginAction } from '../plugin-panel.js'
import { presetSurface } from '../conversation.js'
import { moduleAction, saveWorkspaceLayout } from '../workbench-actions.js'

const configuration = liveConfiguration(process.env)
const state = (page: Page) => page.evaluate(() => window.rove.state())
const digest = (source: string) => createHash('sha256').update(source).digest('hex')
const definitions = [
  { name: 'test-results-panel', title: 'Test results', filename: 'test-results.json', field: 'status',
    values: ['passed', 'failed', 'skipped'], labels: ['Passed', 'Failed', 'Skipped'], format: 'a JSON object with a tests array; each test has name and status',
    encode: (rows: Record<string, string>[]) => JSON.stringify({ tests: rows }, null, 2) + '\n' },
  { name: 'log-summary-panel', title: 'Log summary', filename: 'development.jsonl', field: 'level',
    values: ['info', 'warn', 'error'], labels: ['Info', 'Warnings', 'Errors'], format: 'JSON Lines; each record has name and level',
    encode: (rows: Record<string, string>[]) => rows.map(row => JSON.stringify(row)).join('\n') + '\n' },
]

const presetSuffix = configuration.preset === 'workspace' ? '' : ` [${configuration.preset}]`
for (const definition of definitions) test(`${definition.name}${presetSuffix}: create, use, repair and retain a real-model-authored module`, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-real-model-'))
  const workspace = join(root, 'workspace'), profile = join(root, 'profile')
  await mkdir(workspace)
  const evidence = test.info().outputPath('evidence')
  await mkdir(evidence, { recursive: true })
  const redact = (text: string) => redactEvidence(text, configuration.apiKey)
  const record: Record<string, unknown> = { status: 'running', model: configuration.model, endpoint: configuration.endpoint,
    api: configuration.api, reasoningEffort: configuration.cloud?.reasoningEffort,
    preset: { id: configuration.preset, label: configuration.presetLabel },
    modelCapacity: { contextWindow: configuration.contextWindow, maxTokens: configuration.maxTokens },
    keyless: configuration.keyless, repetition: test.info().repeatEachIndex, scenario: definition.name, startedAt: new Date().toISOString(),
    stages: [], limitation: 'One selected model/application and synthetic developer task; broader model and workflow quality needs separate runs.' }
  const stages = record.stages as Array<Record<string, unknown>>
  const env: Record<string, string> = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined))
  for (const key of Object.keys(env)) if (key.startsWith('ROVE_') || key === 'ELECTRON_RUN_AS_NODE') delete env[key]
  Object.assign(env, { ROVE_WORKSPACE: workspace, SHELL: '/bin/bash' })
  if (configuration.cloud) {
    await mkdir(profile, { mode: 0o700 })
    await writeFile(join(profile, 'settings.json'), JSON.stringify(cloudSettings(configuration.cloud), null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    env[configuration.cloud.apiKeyEnv] = configuration.apiKey
  } else Object.assign(env, { ROVE_MODEL: configuration.model, ROVE_BASE_URL: configuration.endpoint,
    ROVE_API_KEY: configuration.apiKey, SHELL: '/bin/bash',
    ...(configuration.contextWindow === undefined ? {} : { ROVE_CONTEXT_WINDOW: String(configuration.contextWindow) }),
    ...(configuration.maxTokens === undefined ? {} : { ROVE_MAX_TOKENS: String(configuration.maxTokens) }),
  })
  let app: ElectronApplication | undefined, page: Page | undefined, diagnostics = ''
  let launches = 0
  const launch = async () => {
    const executable = configuration.executable ?? createRequire(join(configuration.application!, 'package.json'))('electron') as string
    app = await electron.launch({ executablePath: executable, chromiumSandbox: configuration.executable ? true : undefined,
      args: ['--disable-gpu', `--user-data-dir=${profile}`, ...(configuration.application ? [configuration.application] : [])], env, cwd: workspace })
    app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + redact(String(chunk))).slice(-100000) })
    page = await app.firstWindow()
    page.on('pageerror', error => { diagnostics = (diagnostics + '\n' + redact(error.message)).slice(-100000) })
    await waitForNativeStartup(page, 60000)
    await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    record.application = await app.evaluate(({ app }) => ({ version: app.getVersion(), path: app.getAppPath(), packaged: app.isPackaged }))
    if (configuration.executable) expect((record.application as { packaged: boolean }).packaged).toBe(true)
    if (configuration.cloud) {
      const settings = JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8'))
      const selected = cloudSettings(configuration.cloud)
      expect(settings['llm-pi-ai']).toEqual(selected['llm-pi-ai'])
      expect(settings['agent-default-model']).toEqual(selected['agent-default-model'])
      const effort = configuration.cloud.reasoningEffort
      const effortLabel = effort.charAt(0).toUpperCase() + effort.slice(1)
      const selectedModel = `Select model, current ${configuration.model}, reasoning effort ${effortLabel}`
      await expect(page.getByRole('button', { name: selectedModel, exact: true })).toBeVisible()
      record.modelSelector = selectedModel
    }
    if (launches === 0 && configuration.preset !== 'workspace') {
      await presetSurface(page).getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: new RegExp(`^${configuration.presetLabel}`) }).click()
    }
    // A started conversation displays the original read-only preset label.
    // Cold restart must retain it without another selection.
    await expect(presetSurface(page).getByText(configuration.presetLabel, { exact: true })).toBeVisible()
    launches++
    return page
  }
  const snapshot = async (label: string) => {
    const current = await state(page!)
    await writeFile(join(evidence, `${label}.json`), redact(JSON.stringify(current, null, 2)) + '\n')
    await page!.screenshot({ path: join(evidence, `${label}.png`) })
    return current
  }
  const ask = async (label: string, prompt: string) => {
    record.phase = label
    const before = await state(page!), lastEvent = before.events.at(-1)?.id ?? 0
    const requestsBefore = await modelRequestCount(workspace, before.sessionId)
    const stage: Record<string, unknown> = { name: label, prompt, status: 'running', startedAt: new Date().toISOString() }
    stages.push(stage)
    console.log(`${definition.name} #${test.info().repeatEachIndex + 1}: ${label}`)
    await page!.getByRole('textbox', { name: 'Message to agent', exact: true }).fill(prompt)
    await page!.getByRole('button', { name: 'Run task', exact: true }).click()
    const deadline = Date.now() + 240000
    while (Date.now() < deadline) {
      const current = await state(page!)
      for (const plugin of current.plugins.filter(plugin => plugin.latestRun?.status === 'awaiting-approval')) {
        expect(plugin.name, 'Only the requested task plugin is approved by this journey').toBe(definition.name)
        await pluginAction(page!, plugin.name, 'Allow this version only')
      }
      const finished = current.events.some(event => event.id > lastEvent && event.type === 'agent/status'
        && ['completed', 'failed', 'cancelled'].includes(String(event.data.phase)))
      if (finished && !current.agentBusy) {
        stage.status = `agent-${current.agent.phase}`
        stage.completedAt = new Date().toISOString()
        stage.modelRequests = await modelRequestCount(workspace, current.sessionId) - requestsBefore
        await snapshot(label)
        expect(current.agent.phase, current.agent.error).toBe('completed')
        expect(stage.modelRequests).toBeGreaterThan(0)
        return current
      }
      await new Promise(resolve => setTimeout(resolve, 300))
    }
    stage.status = 'timed-out'
    throw new Error(`${label} did not complete within four minutes; inspect the retained events and interface.`)
  }
  const fixture = () => {
    const counts = definition.values.map(() => randomInt(1, 7))
    const rows = definition.values.flatMap((value, index) => Array.from({ length: counts[index]! }, () => ({ name: `record-${randomUUID()}`, [definition.field]: value })))
    return { counts, bytes: definition.encode(rows) }
  }
  const nextFixture = (previous: number[]) => {
    let next = fixture()
    while (JSON.stringify(next.counts) === JSON.stringify(previous)) next = fixture()
    return next
  }
  const view = () => page!.getByRole('region', { name: definition.title, exact: true })
  const verify = async (counts: number[]) => {
    await expect(view()).toBeVisible()
    for (const [index, label] of definition.labels.entries()) await expect(view().getByText(`${label}: ${counts[index]}`, { exact: true })).toBeVisible()
  }
  try {
    let data = fixture()
    const original = join(workspace, definition.filename)
    await writeFile(original, data.bytes)
    await writeFile(join(evidence, `initial-${definition.filename}`), data.bytes)
    await launch()
    const terminalId = (await page!.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
    await page!.evaluate(id => window.rove.terminal.write(id, 'export ROVE_QUALITY_SHELL=retained; printf "%s:%s" "$$" "$ROVE_QUALITY_SHELL" > shell-before\n'), terminalId)
    await expect.poll(() => readFile(join(workspace, 'shell-before'), 'utf8').catch(() => '')).toMatch(/^\d+:retained$/)
    const shell = await readFile(join(workspace, 'shell-before'), 'utf8')
    const created = await ask('create', `Create and run a temporary Host/Client plugin named ${definition.name} for this workspace. Inspect the available runtime APIs as needed. Read ${definition.filename}, which contains ${definition.format}. Mount an interactive workspace view with an accessible region named "${definition.title}". Show the counts as exact labels ${definition.labels.map(label => `"${label}: N"`).join(', ')} and a button named "Refresh" that rereads the file without asking the model. Render a visible alert on read or parse failure. Read actual data; do not hardcode counts, change the input file, or create source files outside the reviewed module workflow. Leave the plugin running. Do not save it yet.`)
    await verify(data.counts)
    await selectModule(page!, definition.name)
    await snapshot('created-library')
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await verify(data.counts)
    expect(await readFile(original, 'utf8')).toBe(data.bytes)
    const plugin = created.plugins.find(plugin => plugin.name === definition.name)!
    expect(plugin?.currentPackageId).toBeTruthy()
    const firstPackage = await page!.evaluate(({ id, version }) => window.rove.plugins.inspect(id, version), { id: plugin.pluginId, version: plugin.currentPackageId! })
    expect(firstPackage.code.host?.trim()).toBeTruthy()
    expect(firstPackage.code.client?.trim()).toBeTruthy()
    record.originalPlugin = { pluginId: plugin.pluginId, packageId: plugin.currentPackageId }
    record.initialCounts = data.counts
    record.phase = 'refresh'
    const initialRequests = await modelRequestCount(workspace, created.sessionId)
    data = nextFixture(data.counts)
    await writeFile(original, data.bytes)
    await writeFile(join(evidence, `refreshed-${definition.filename}`), data.bytes)
    await view().getByRole('button', { name: 'Refresh', exact: true }).click()
    await verify(data.counts)
    expect(await modelRequestCount(workspace, created.sessionId)).toBe(initialRequests)
    expect(await readFile(original, 'utf8')).toBe(data.bytes)
    record.refreshedCounts = data.counts
    await snapshot('live-data')

    record.phase = 'observe-read-failure'
    const movedName = `relocated-${definition.filename}`, moved = join(workspace, movedName)
    await rename(original, moved)
    await view().getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(view().getByRole('alert')).toBeVisible()
    await snapshot('read-failure')
    const repaired = await ask('repair', `The data file has moved to ${movedName}; the original path is intentionally absent. Inspect the existing plugin ${plugin.pluginId} and its failure, then update that same plugin to read the new path. Keep the same view, labels and Refresh control. Do not recreate the old file, alter data, or replace the plugin with a separate identity. Leave the corrected version running.`)
    await verify(data.counts)
    await expect(access(original)).rejects.toThrow()
    expect(await readFile(moved, 'utf8')).toBe(data.bytes)
    const updated = repaired.plugins.find(item => item.pluginId === plugin.pluginId)!
    expect(updated.activeRun).toBeTruthy()
    expect(updated.currentPackageId).toBeTruthy()
    expect(updated.currentPackageId).not.toBe(plugin.currentPackageId)
    const source = await page!.evaluate(({ id, version }) => window.rove.plugins.inspect(id, version), { id: plugin.pluginId, version: updated.currentPackageId! })
    record.repairedPlugin = { pluginId: plugin.pluginId, packageId: updated.currentPackageId, hostSha256: digest(source.code.host!), clientSha256: digest(source.code.client!) }
    await writeFile(join(evidence, 'generated-host.js'), redact(source.code.host!))
    await writeFile(join(evidence, 'generated-client.js'), redact(source.code.client!))
    record.phase = 'verify-repaired-data'
    const repairedRequests = await modelRequestCount(workspace, repaired.sessionId)
    data = nextFixture(data.counts)
    await writeFile(moved, data.bytes)
    await writeFile(join(evidence, `repaired-${definition.filename}`), data.bytes)
    await view().getByRole('button', { name: 'Refresh', exact: true }).click()
    await verify(data.counts)
    expect(await modelRequestCount(workspace, repaired.sessionId)).toBe(repairedRequests)
    expect(await readFile(moved, 'utf8')).toBe(data.bytes)
    record.repairedCounts = data.counts
    await snapshot('repaired-live-data')

    const saved = await ask('save', `Save the exact running source of ${plugin.pluginId}/${updated.currentPackageId} as project module ${definition.name}, using the existing module review workflow. Do not rewrite its source or directly install it; leave the draft for me to review. Keep the current plugin running.`)
    const draft = saved.drafts.find(draft => draft.name === definition.name && draft.status === 'pending')!
    expect(draft).toBeTruthy()
    const review = await page!.evaluate(id => window.rove.drafts.inspect(id), draft.id)
    expect(review.source).toBe(source.code.host)
    expect(review.clientSource).toBe(source.code.client)
    record.phase = 'review-and-install'
    await selectModule(page!, definition.name)
    await page!.getByRole('button', { name: 'Review draft', exact: true }).click()
    await page!.getByRole('dialog', { name: 'Review draft', exact: true }).getByRole('button', { name: 'Install and run', exact: true }).click()
    await expect.poll(async () => (await state(page!)).plugins.find(item => item.pluginId === plugin.pluginId)?.activeRun).toEqual(updated.activeRun)
    record.promotedRun = updated.activeRun
    const card = page!.getByRole('article', { name: new RegExp(`^(?:Saved|Project) module ${definition.name}$`), exact: true })
    await moduleAction(page!, card, 'Review source')
    await page!.getByRole('dialog', { name: 'Review module', exact: true }).getByRole('button', { name: 'Run and start with workspace', exact: true }).click()
    await returnToWorkspace(page!)
    await verify(data.counts)
    await saveWorkspaceLayout(page!)
    await expect(page!.locator('.layout-save-status')).toHaveText('Layout saved')
    await page!.evaluate(id => window.rove.terminal.write(id, 'printf "%s:%s" "$$" "$ROVE_QUALITY_SHELL" > shell-after\n'), terminalId)
    await expect.poll(() => readFile(join(workspace, 'shell-after'), 'utf8').catch(() => '')).toBe(shell)
    await expect.poll(async () => (await state(page!)).agentBusy).toBe(false)
    const beforeRestart = await snapshot('saved')
    const savedRequests = await modelRequestCount(workspace, beforeRestart.sessionId)
    record.savedRequestCount = savedRequests
    record.phase = 'cold-restart'
    await app!.close(); app = undefined; page = undefined
    data = nextFixture(data.counts)
    await writeFile(moved, data.bytes)
    await writeFile(join(evidence, `restart-${definition.filename}`), data.bytes)
    record.restartedCounts = data.counts
    await launch()
    await verify(data.counts)
    const restored = await snapshot('restored')
    expect(restored.sessionId).toBe(beforeRestart.sessionId)
    const restoredRequests = await modelRequestCount(workspace, restored.sessionId)
    expect(restoredRequests).toBe(savedRequests)
    record.restoredRequestCount = restoredRequests
    expect(await readFile(join(workspace, '.rove/modules', definition.name, 'index.js'), 'utf8')).toBe(source.code.host)
    expect(await readFile(join(workspace, '.rove/modules', definition.name, 'client.js'), 'utf8')).toBe(source.code.client)
    record.phase = 'disable'
    await selectModule(page!, definition.name)
    await moduleAction(page!, page!.getByRole('article', { name: new RegExp(`^(?:Saved|Project) module ${definition.name}$`), exact: true }), 'Disable')
    await expect(view()).toHaveCount(0)
    await snapshot('disabled')
    record.status = 'passed'
    record.phase = 'complete'
  } catch (error) {
    record.status = 'failed'; record.error = redact(String(error))
    if (page && !page.isClosed()) {
      try { await snapshot('failure') } catch (captureError) { record.captureError = redact(String(captureError)) }
      try { await page.evaluate(() => window.rove.agent.cancel()) } catch (cancelError) { record.cancelError = redact(String(cancelError)) }
    }
    throw new Error(redact(String(error)), { cause: configuration.apiKey ? undefined : error })
  } finally {
    record.completedAt = new Date().toISOString()
    try {
      // Keep durable Rove request/display observations before deleting the workspace.
      // Full original Harness canonical storage now lives under application-data/history.
      try {
        const sessions = join(workspace, '.rove/sessions')
        const files = (await readdir(sessions)).filter(name => name.endsWith('.jsonl'))
        await mkdir(join(evidence, 'sessions'), { recursive: true })
        for (const name of files) await writeFile(join(evidence, 'sessions', name), redact(await readFile(join(sessions, name), 'utf8')))
        if (configuration.cloud) await writeFile(join(evidence, 'provider-settings.json'), redact(await readFile(join(profile, 'settings.json'), 'utf8')))
        record.retainedSessionFiles = files
      } catch (error) { record.canonicalEvidenceError = redact(String(error)) }
      await writeFile(join(evidence, 'qualification.json'), redact(JSON.stringify(record, null, 2)) + '\n')
      await writeFile(join(evidence, 'diagnostics.log'), redact(diagnostics))
    } finally {
      try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) }
    }
  }
})
