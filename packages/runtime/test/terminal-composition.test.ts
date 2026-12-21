import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDesktopRuntime } from './desktop-runtime.js'

test('the terminal composition boots without creating an Agent or canonical conversation', { timeout: 30000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-composition-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dataHome = join(root, 'data')
  const runtime = await createDesktopRuntime({ rootDir: root, dataHome, profile: null, deferSessionStart: true,
    composition: { patches: [fileURLToPath(new URL('../../../apps/desktop/config/terminal.cordis.patch.yml', import.meta.url))] },
  })
  try {
    assert.equal(runtime.ctx.get('agents'), undefined)
    assert.equal(runtime.ctx.get('agent'), undefined)
    assert.equal(runtime.ctx.get('sessionController'), undefined)
    assert.equal((await runtime.ctx.terminal.run('printf', ['Terminal without a conversation'])).stdout, 'Terminal without a conversation')
    await assert.rejects(runtime.startSession(), /Conversation providers are unavailable/)
    const files = await readdir(dataHome, { recursive: true })
    assert.equal(files.some(path => path.endsWith('.jsonl')), false)
  } finally { await runtime.dispose() }
})

test('the original activation audit still refuses conversation consumers without their Agent provider', { timeout: 30000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-invalid-terminal-composition-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const patch = join(root, 'invalid.yml')
  await writeFile(patch, '- id: agents\n  disabled: true\n')
  await assert.rejects(createDesktopRuntime({ rootDir: root, profile: null, deferSessionStart: true,
    composition: { patches: [patch] },
  }), /did not activate[\s\S]*agents/)
})
