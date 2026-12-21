import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../packages/runtime/test/editor-host-fixture.js'
import type { Settings } from '../packages/editor/src/client/controller.js'

test('original editor settings expose reusable property definitions, refuse stale writes and preserve document files', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-property-settings-')), runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  await mkdir(join(rootDir, 'Notes')); const content = '---\nrecorded: 2026-12-15\n---\n# Unchanged\n'
  await writeFile(join(rootDir, 'Notes/note.md'), content)
  const a = await editorHostFixture(runtime.ctx, 'property-definitions'), b = await editorHostFixture(runtime.ctx, 'independent-property-definitions')
  const before = await a<Settings>('settings')
  assert.deepEqual(before.value.propertyDefinitions, {})
  const propertyDefinitions = { recorded: { type: 'date' }, kind: { type: 'select', options: ['Article', 'Snippet'] } }
  const after = await a<Settings>('configure', { revision: before.revision, value: { propertyDefinitions } })
  assert.deepEqual(after.value.propertyDefinitions, propertyDefinitions)
  assert.deepEqual((await b<Settings>('settings')).value.propertyDefinitions, {})
  assert.equal(await readFile(join(rootDir, 'Notes/note.md'), 'utf8'), content)
  await assert.rejects(a('configure', { revision: before.revision, value: { propertyDefinitions: {} } }), /revision|changed|stale/i)
  for (const value of [{ x: { type: 'select', options: ['same', 'same'] } }, { x: { type: 'date', options: ['x'] } }, { x: { type: 'unknown' } }])
    await assert.rejects(a('configure', { revision: after.revision, value: { propertyDefinitions: value } }))
  const converted = await a<Settings>('configure', { revision: after.revision, value: { propertyDefinitions: { kind: { type: 'text' } } } })
  assert.deepEqual(converted.value.propertyDefinitions, { kind: { type: 'text' } })
  const cleared = await a<Settings>('configure', { revision: converted.revision, value: { propertyDefinitions: {} } })
  assert.deepEqual(cleared.value.propertyDefinitions, {})
  assert.equal(await readFile(join(rootDir, 'Notes/note.md'), 'utf8'), content)
  assert.equal(runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})
