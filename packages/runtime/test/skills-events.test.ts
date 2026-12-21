import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SkillProviderControl } from '@deepseek-ai/dsh-skill'
import { createDesktopRuntime } from './desktop-runtime.js'
import { createClientTransport } from '../dist/index.js'

test('original Skill invalidations reach Remote subscribers without leaking scoped catalog content', { timeout: 30000 }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-skill-events-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  const transport = await createClientTransport(runtime.ctx)
  t.after(async () => { try { await transport.closeAll(); await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const owner = runtime.ctx.agent.native()
  await runtime.ctx.agent.select()
  const other = runtime.ctx.agent.native()
  const list = async (sessionId: string) => {
    const rpcId = crypto.randomUUID()
    const response = await transport.request(rpcId, '/api/skills/list', { type: 'client-request', rpcId, method: 'skills/list', payload: { args: { request: { sessionId } } } })
    assert.equal(response.result.ok, true, JSON.stringify(response))
    if (!response.result.ok) throw new Error('Skill lookup failed')
    return (response.result.value as { skills: Array<{ name: string }> }).skills.map(skill => skill.name)
  }
  await list(owner.id); await list(other.id)
  assert.deepEqual(await transport.open('skill-page', '$events', { args: {} }), { ok: true, value: null })
  await transport.next('skill-page') // Original stream readiness frame.
  const changed = async () => {
    for (;;) {
      const frame = await transport.next('skill-page')
      assert.equal(frame.ok, true)
      if (!frame.ok) throw new Error('Skill stream failed')
      if (JSON.stringify(frame.value.value).includes('skills/change')) {
        assert.doesNotMatch(JSON.stringify(frame.value.value), /PRIVATE_SKILL|private-guide/)
        return
      }
    }
  }
  const dispose = owner.ctx.get('skills')!.register({ name: 'private-guide', description: 'PRIVATE_SKILL_DESCRIPTION', source: 'runtime', content: 'PRIVATE_SKILL_BODY' })
  await changed()
  assert.ok((await list(owner.id)).includes('private-guide'))
  assert.ok(!(await list(other.id)).includes('private-guide'))
  dispose()
  await changed()
  assert.ok(!(await list(owner.id)).includes('private-guide'))
  let control!: SkillProviderControl
  const unregister = owner.ctx.get('skills')!.registerProvider(value => {
    control = value
    return { name: 'event-provider', list: async () => [], get: async () => undefined }
  })
  await changed()
  control.invalidate()
  await changed()
  unregister()
  await changed()
  assert.ok(control.signal.aborted)
  let deliveries = 0
  const stop = runtime.ctx.on('skills/change', () => { deliveries++ })
  control.invalidate()
  assert.equal(deliveries, 0, 'a removed provider cannot invalidate a new catalog')
  stop()
  const pending = transport.next('skill-page')
  await transport.closeAll()
  assert.deepEqual(await pending, { ok: true, value: { value: undefined, done: true } })
  await assert.rejects(transport.next('skill-page'), /closed/)
})
