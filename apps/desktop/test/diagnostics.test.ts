import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DiagnosticsSnapshot } from '@rove/runtime'
import { createAppHost } from '../electron/app-host.js'
import { hooksFixture } from '../../../tests/hooks-fixture.js'
import { diagnosticsFixture } from '../../../tests/diagnostics-fixture.js'

test('native diagnostics expose startup and live logs, invalidate on clear and survive page release', { timeout: 20000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-native-diagnostics-'))
  const keys = ['ROVE_WORKSPACE', 'ROVE_SETTINGS_PATH', 'ROVE_SESSION_ID', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG'] as const
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  const invoke = async <T>(channel: string, ...args: unknown[]): Promise<T> => {
    const response = await host!.fetch(new Request('http://rove/invoke', { method: 'POST', body: JSON.stringify({ channel, args }) }))
    const body = await response.json() as { result: T; error?: string }
    if (!response.ok) throw new Error(body.error)
    return body.result
  }
  try {
    const hook = await hooksFixture(root, 'codex', { shippedExample: true })
    await writeFile(hook.config, '{ invalid JSON')
    Object.assign(process.env, { ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: join(root, 'settings.json'), ROVE_CONFIG_PATCH: hook.patch, ROVE_PLUGIN_CONFIG: await diagnosticsFixture(root) })
    delete process.env.ROVE_SESSION_ID
    host = await createAppHost()
    const initial = await invoke<DiagnosticsSnapshot>('rove:diagnostics:read')
    assert.ok(initial.entries.some(entry => entry.entryId === 'include:codex-hooks'))
    reader = (await host.fetch(new Request('http://rove/events'))).body!.getReader()
    const invalidation = reader.read()
    await invoke('rove:diagnostics:clear')
    assert.match(new TextDecoder().decode((await invalidation).value), /rove:diagnostics:changed/)
    assert.equal((await invoke<DiagnosticsSnapshot>('rove:diagnostics:read')).entries.length, 0)
    await invoke('rove:model:configure', null)
    await invoke('rove:module:create', { name: 'native-diagnostic', description: 'Native diagnostic fixture', template: 'note' })
    const live = await invoke<DiagnosticsSnapshot>('rove:diagnostics:read')
    assert.ok(live.entries.some(entry => entry.severity === 'error' && entry.message.includes('project module changed')))
    await invoke('rove:release-page')
    assert.deepEqual(await invoke('rove:diagnostics:read'), live)
    await reader.cancel(); reader = undefined
    await host.dispose(); host = undefined
    // A replacement Host captures startup anew; it does not restore cleared logs.
    await writeFile(hook.config, '{"hooks":{}}')
    host = await createAppHost()
    assert.equal((await invoke<DiagnosticsSnapshot>('rove:diagnostics:read')).entries.length, 0)
  } finally {
    try { await reader?.cancel(); await host?.dispose() } finally {
      for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key] }
      await rm(root, { recursive: true, force: true })
    }
  }
})
