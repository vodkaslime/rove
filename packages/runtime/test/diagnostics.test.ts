import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { createRoveRuntime } from '../dist/index.js'
import { RuntimeDiagnostics } from '../dist/diagnostics.js'
import { hooksFixture } from '../../../tests/hooks-fixture.js'

test('diagnostics retain original warnings, formatting and bounded snapshots without affecting logger ownership', async () => {
  const ctx = new Context()
  const diagnostics = new RuntimeDiagnostics(ctx)
  let changes = 0
  const off = diagnostics.subscribe(() => { changes++ })
  const logger = ctx.logger('diagnostic-fixture')
  try {
    logger.info('Informational noise')
    logger.debug('Debug noise')
    const cycle: Record<string, unknown> = { value: 42 }; cycle.self = cycle
    logger.warn('Value %d, object %o, %%', 7, cycle)
    logger.error(new Error('Original error stack'))
    assert.ok(!ctx.logger.buffer.some(row => row.type === 'warn'), 'default Cordis buffer does not capture WARN')
    assert.equal(diagnostics.read().entries.length, 2)
    assert.match(diagnostics.read().entries[0]!.message, /Value 7, object.*value: 42/s)
    assert.match(diagnostics.read().entries[0]!.message, /Circular/)
    assert.match(diagnostics.read().entries[1]!.message, /Error: Original error stack/)
    await Promise.resolve()
    assert.equal(changes, 1, 'one display invalidation for a synchronous log batch')
    const copy = diagnostics.read()
    copy.entries[0]!.message = 'Changed by reader'
    assert.notEqual(diagnostics.read().entries[0]!.message, 'Changed by reader')
    assert.doesNotThrow(() => logger.warn('%s', { toString() { throw new Error('Unformattable argument') } }))
    assert.match(diagnostics.read().entries.at(-1)!.message, /could not be formatted/)

    diagnostics.clear()
    const total = diagnostics.read().limit + 3
    for (let i = 0; i < total; i++) logger.warn(`${i}: ${'中\n'.repeat(2000)}`)
    const bounded = diagnostics.read()
    assert.equal(bounded.entries.length, bounded.limit)
    assert.equal(bounded.dropped, 3)
    assert.ok(bounded.entries[0]!.message.startsWith('3: '))
    assert.ok(bounded.entries.every(entry => entry.message.length === 2000 && entry.truncated))
    assert.ok(Buffer.byteLength(JSON.stringify(bounded)) < 2_000_000, 'the complete wire snapshot remains bounded')
    diagnostics.clear()
    assert.deepEqual(diagnostics.read(), { entries: [], dropped: 0, limit: bounded.limit })
    await Promise.resolve()
    off()
    const before = changes
    logger.warn('After unsubscribe')
    await Promise.resolve()
    assert.equal(changes, before)
    const retained = diagnostics.read()
    await ctx.fiber.dispose()
    logger.warn('After disposal')
    await Promise.resolve()
    assert.deepEqual(diagnostics.read(), retained)
  } finally { await ctx.fiber.dispose() }
})

test('the boot exporter captures real Loader startup warnings with entry ids and redacts the active key before truncation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-diagnostics-'))
  let runtime: Awaited<ReturnType<typeof createRoveRuntime>> | undefined
  try {
    const plugin = join(root, 'warning.mjs')
    const config = join(root, 'plugins.yml')
    await writeFile(plugin, `export const name = 'warning-fixture'; export function apply(ctx) { ctx.logger.warn('Plugin started with a configuration warning'); }`)
    await writeFile(config, JSON.stringify([{ id: 'warning', name: plugin }]))
    runtime = await createRoveRuntime({ rootDir: root, profile: { provider: 'fixture', model: 'test', endpoint: 'http://127.0.0.1:1/v1', apiKey: 'test-diagnostic-secret-value' }, composition: { pluginConfig: config } })
    const initial = runtime.diagnostics.read().entries.find(entry => entry.message.includes('configuration warning'))
    assert.equal(initial?.entryId, 'include:extensions:warning')
    assert.equal(initial?.severity, 'warn')
    assert.ok(initial?.source)
    runtime.ctx.logger('test-diagnostic-secret-value').warn(`${'a'.repeat(1990)}test-diagnostic-secret-value`)
    assert.equal(runtime.diagnostics.read().entries.at(-1)!.message, `${'a'.repeat(1990)}[redacted]`, 'redaction cannot leak a key prefix at the display boundary')
    assert.equal(runtime.diagnostics.read().entries.at(-1)!.truncated, false, 'an exactly fitting redacted message loses no text')
    runtime.ctx.logger.warn({ credential: 'test-diagnostic-secret-value', authorization: 'Bearer unrelated-value' })
    const output = JSON.stringify(runtime.diagnostics.read())
    assert.ok(!output.includes('test-diagnostic-secret-value'))
    assert.ok(!output.includes('unrelated-value'))
    assert.ok(output.includes('[redacted]'))
  } finally { await runtime?.dispose(); await rm(root, { recursive: true, force: true }) }
})

for (const dialect of ['codex', 'claude-code'] as const) {
  test(`${dialect} configuration warnings are visible before the initial session opens`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'rove-hook-diagnostic-'))
    let runtime: Awaited<ReturnType<typeof createRoveRuntime>> | undefined
    try {
      const hook = await hooksFixture(root, dialect, { shippedExample: true })
      await writeFile(hook.config, '{ broken JSON')
      runtime = await createRoveRuntime({ rootDir: root, profile: null, deferSessionStart: true, composition: { patches: [hook.patch] } })
      const warning = runtime.diagnostics.read().entries.find(entry => entry.entryId === `include:${dialect}-hooks`)
      assert.equal(warning?.severity, 'warn')
      assert.match(warning!.message, /JSON|config|parse/i)
      runtime.diagnostics.clear()
      assert.equal(runtime.diagnostics.read().entries.length, 0)
    } finally { await runtime?.dispose(); await rm(root, { recursive: true, force: true }) }
  })
}
