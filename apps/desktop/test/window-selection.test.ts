import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAppHost } from '../electron/app-host.js'
import type { NativeClientAddress } from '../electron/client-address.js'
import type { readApplicationState } from '../electron/application-state.js'
import type { RoveModule, ModuleDraftInfo, InspectedModuleDraft, ModuleView, TransportResult } from '@rove/runtime'
import type { SessionControlFrame } from '@deepseek-ai/dsh-api-session-controller/types'

test('native windows share global module source and drafts while runs, views and models retain their original Sessions', { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-window-selection-'))
  const firstDir = join(root, 'first'), secondDir = join(root, 'second')
  await mkdir(firstDir); await mkdir(secondDir)
  const environment = { ROVE_WORKSPACE: firstDir, ROVE_DATA_HOME: join(root, 'home'), ROVE_SETTINGS_PATH: join(root, 'settings.json') }
  const previous = Object.fromEntries(Object.keys(environment).map(key => [key, process.env[key]]))
  Object.assign(process.env, environment)
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  let events: Promise<void> | undefined
  const stopEvents = new AbortController()
  const views: Array<{ workspace: string; views: ModuleView[] }> = []
  try {
    host = await createAppHost()
    const invoke = async <T = unknown>(client: unknown, channel: string, ...args: unknown[]): Promise<T> => {
      const response = await host!.fetch(new Request('http://rove/invoke', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, args, client }),
      }))
      const body = await response.json() as { result: T; error?: string }
      if (body.error) throw new Error(body.error)
      assert.equal(response.status, 200)
      return body.result
    }
    const stream = await host.fetch(new Request('http://rove/events', { signal: stopEvents.signal }))
    events = (async () => {
      let pending = ''
      for await (const text of stream.body!.pipeThrough(new TextDecoderStream())) {
        pending += text
        let end: number
        while ((end = pending.indexOf('\n')) >= 0) {
          const message = JSON.parse(pending.slice(0, end))
          pending = pending.slice(end + 1)
          if (message.channel === 'rove:module:views') views.push(message.payload)
        }
      }
    })()
    await invoke(undefined, 'rove:model:configure', null)
    const first: NativeClientAddress = { windowId: 'first-window', pageId: 'first-page', selection: { workspace: firstDir } }
    const second: NativeClientAddress = { windowId: 'second-window', pageId: 'second-page', selection: { workspace: secondDir } }
    for (const client of [first, second]) await invoke(client, 'rove:client:boot')
    await assert.rejects(invoke({ ...first, selection: { workspace: 'relative' } }, 'rove:state'), /Invalid native workspace selection/)
    await assert.rejects(invoke({ ...first, selection: { workspace: firstDir, sessionId: '' } }, 'rove:state'), /Invalid native conversation selection/)
    await assert.rejects(invoke(first, 'rove:state'), /Choose a conversation/)
    for (const client of [first, second]) client.selection!.sessionId = await invoke<string>(client, 'rove:sessions:select')
    const state = (client: NativeClientAddress) => invoke<Awaited<ReturnType<typeof readApplicationState>>>(client, 'rove:state')
    assert.equal((await state(first)).workspace.rootDir, firstDir)
    assert.equal((await state(second)).workspace.rootDir, secondDir)
    assert.equal(await invoke(first, 'rove:sessions:current'), first.selection!.sessionId)
    assert.equal(await invoke(second, 'rove:sessions:current'), second.selection!.sessionId)
    await assert.rejects(invoke({ ...first, selection: { workspace: secondDir, sessionId: first.selection!.sessionId } }, 'rove:module:scan'), /belongs to another workspace/)

    const sourceDescription = 'Shared module source'
    const firstRun = await invoke<RoveModule>(first, 'rove:module:create', {
      name: 'same-name', description: sourceDescription, template: 'note',
    })
    await assert.rejects(invoke(second, 'rove:module:create', {
      name: 'same-name', description: 'Must not replace shared source', template: 'note',
    }), /Module already exists/)
    const secondRun = await invoke<RoveModule>(second, 'rove:module:load', 'same-name')
    const created = [firstRun, secondRun]
    assert.equal(created[0]!.sessionId, first.selection!.sessionId)
    assert.equal(created[1]!.sessionId, second.selection!.sessionId)
    assert.notEqual(created[0]!.pluginId, created[1]!.pluginId)
    assert.notEqual(created[0]!.runId, created[1]!.runId)
    const sourceDirectory = join(environment.ROVE_DATA_HOME, 'modules/same-name')
    for (const client of [first, second]) {
      const inspected = await invoke<{ manifest: { description: string; scope: string }; manifestPath: string; source: string }>(client, 'rove:module:inspect', 'same-name')
      assert.equal(inspected.manifest.description, sourceDescription)
      assert.equal(inspected.manifest.scope, 'global')
      assert.equal(inspected.manifestPath, join(sourceDirectory, 'module.json'))
      assert.equal(inspected.source, await readFile(join(sourceDirectory, 'index.js'), 'utf8'))
      assert.equal((await state(client)).views.find(row => row.module === 'same-name')?.text, sourceDescription)
    }
    for (const workspace of [firstDir, secondDir]) assert.ok(views.some(row => row.workspace === workspace && row.views.some(view => view.module === 'same-name' && view.text === sourceDescription)))

    const saved = await invoke<ModuleDraftInfo>(first, 'rove:plugin:save', firstRun.pluginId, firstRun.packageId, 'same-name')
    const draft = await invoke<InspectedModuleDraft>(second, 'rove:draft:inspect', saved.id)
    assert.equal(draft.author?.sessionId, first.selection!.sessionId)
    assert.equal(draft.digest, (await invoke<InspectedModuleDraft>(first, 'rove:draft:inspect', saved.id)).digest)
    await state(first)
    const applied = await invoke<RoveModule>(second, 'rove:draft:apply', draft.id, draft.digest)
    assert.equal(applied.sessionId, second.selection!.sessionId)
    assert.equal((await state(first)).modules.find(row => row.name === 'same-name')?.runId, firstRun.runId)
    for (const client of [first, second]) {
      assert.equal((await invoke<InspectedModuleDraft>(client, 'rove:draft:inspect', saved.id)).status, 'applied')
    }
    await invoke(first, 'rove:module:stop', 'same-name')
    assert.equal((await state(first)).views.some(row => row.module === 'same-name'), false)
    assert.equal((await state(second)).views.find(row => row.module === 'same-name')?.text, sourceDescription)
    await invoke(first, 'rove:module:load', 'same-name')
    await invoke(first, 'rove:module:create', { name: 'same-copy', description: 'Independent extra view' })
    await invoke(second, 'rove:module:load', 'same-copy')
    await invoke(second, 'rove:module:remove', 'same-copy')
    assert.ok((await state(first)).modules.some(row => row.name === 'same-copy' && row.status === 'active'))
    assert.ok((await state(second)).modules.some(row => row.name === 'same-copy' && row.status === 'disabled'))

    const firstProfile = { provider: 'compatible', model: 'first-model', endpoint: 'http://127.0.0.1:9/v1' }
    const secondProfile = { ...firstProfile, model: 'second-model' }
    const firstModelId = `model-${crypto.randomUUID()}`, secondModelId = `model-${crypto.randomUUID()}`
    const profiles = [
      { id: firstModelId, name: 'First', profile: firstProfile, credentialRequired: false },
      { id: secondModelId, name: 'Second', profile: secondProfile, credentialRequired: false },
    ]
    await invoke(undefined, 'rove:model:configure', firstProfile, { profiles }, false, undefined)
    await invoke(undefined, 'rove:model:configure', secondProfile, { profiles, selectedId: secondModelId }, true, second.selection!.sessionId)
    await state(second)
    await invoke(undefined, 'rove:model:configure', firstProfile, { profiles, selectedId: firstModelId }, true, first.selection!.sessionId)
    assert.deepEqual(await invoke(first, 'rove:remote:open', 'control', 'session/control', { args: {} }), { ok: true, value: null })
    const control = await invoke<TransportResult<IteratorResult<SessionControlFrame>>>(first, 'rove:remote:next', 'control')
    assert.ok(control.ok && !control.value.done && control.value.value.type === 'baseline')
    const projections = control.value.value.value.projections as Record<string, { values: { modelSelection?: { next: { model: string } | null } } }>
    assert.equal(projections[first.selection!.sessionId!]!.values.modelSelection?.next?.model, 'first-model')
    assert.equal(projections[second.selection!.sessionId!]!.values.modelSelection?.next?.model, 'second-model')
    await invoke(first, 'rove:remote:close', 'control')

    // A new conversation uses its window's project even after the other window navigates.
    await state(second)
    const another = await invoke<string>(first, 'rove:sessions:select')
    assert.equal((await invoke<{ workspace: string }>(undefined, 'rove:sessions:location', another)).workspace, firstDir)
    await invoke(first, 'rove:release-page')
    await assert.rejects(invoke(first, 'rove:module:inspect', 'same-name'), /page is closed/)
    assert.equal((await state(second)).views.find(row => row.module === 'same-name')?.text, sourceDescription)
  } finally {
    stopEvents.abort()
    try { try { await events } finally { await host?.dispose() } }
    finally {
      for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value }
      await rm(root, { recursive: true, force: true })
    }
  }
})
