import { createDesktopRuntime } from './desktop-runtime.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClientTransport } from '../dist/index.js'

test('settings Remote validates, persists, forwards changes, and rejects stale writes', { timeout: 10000 }, async () => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-settings-'))
  const settingsPath = join(rootDir, 'user', 'settings.json')
  let runtime = await createDesktopRuntime({ rootDir, profile: null, composition: { settingsPath } })
  let transport = await createClientTransport(runtime.ctx)
  const request = async (method: string, args: Record<string, unknown> = {}) => {
    const id = crypto.randomUUID()
    return (await transport.request(id, `/api/settings/${method}`, { type: 'client-request', rpcId: id, method: `settings/${method}`, payload: { args } })).result
  }
  try {
    const description = await request('describe')
    assert.equal(description.ok, true)
    if (!description.ok) throw new Error(description.error.message)
    const { namespaces } = description.value as { namespaces: Array<{ ns: string; revision: number; value: unknown }> }
    const theme = namespaces.find(row => row.ns === 'ui-theme')!
    assert.deepEqual(theme.value, { preference: 'dark', fontSize: 14 })
    const invalid = await request('update', { ns: 'ui-theme', patch: { fontSize: 99 }, expectedRevision: theme.revision })
    assert.equal(invalid.ok, false)
    if (!invalid.ok) assert.equal(invalid.error.code, 'settings/rejected')
    const malformed = await request('update', { ns: 12, patch: {}, expectedRevision: theme.revision })
    assert.equal(malformed.ok, false)
    if (!malformed.ok) assert.equal(malformed.error.code, 'gateway/input-invalid')
    await transport.open('settings-events', '$events', { args: {} })
    await transport.next('settings-events')
    const notification = transport.next('settings-events')
    const updated = await request('mutate', { ns: 'ui-theme', ops: [
      { op: 'set', path: ['preference'], value: 'dark' }, { op: 'set', path: ['fontSize'], value: 16 },
    ], expectedRevision: theme.revision })
    assert.equal(updated.ok, true, JSON.stringify(updated))
    assert.match(JSON.stringify(await notification), /settings\/document-updated/)
    assert.deepEqual(JSON.parse(await readFile(settingsPath, 'utf8'))['ui-theme'], { preference: 'dark', fontSize: 16 })
    const stale = await request('update', { ns: 'ui-theme', patch: { preference: 'light' }, expectedRevision: theme.revision })
    assert.equal(stale.ok, false)
    if (!stale.ok) assert.equal(stale.error.code, 'settings/conflict')
    await transport.closeAll()
    await runtime.dispose()
    runtime = await createDesktopRuntime({ rootDir, profile: null, composition: { settingsPath } })
    transport = await createClientTransport(runtime.ctx)
    const reopened = await request('describe')
    assert.equal(reopened.ok, true)
    if (reopened.ok) assert.deepEqual((reopened.value as { namespaces: typeof namespaces }).namespaces.find(row => row.ns === 'ui-theme')!.value, { preference: 'dark', fontSize: 16 })
  } finally {
    await transport.closeAll()
    await runtime.dispose()
    await rm(rootDir, { recursive: true, force: true })
  }
})
