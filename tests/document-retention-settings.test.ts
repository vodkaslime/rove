import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { editorHostFixture } from '../packages/runtime/test/editor-host-fixture.js'
import { defaultRetention, type RetentionConfiguration, type RetentionStatus } from '../packages/editor/src/shared/document-retention.js'

test('original Host exposes independent retention policies with checked revisions and no default cleanup', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-retention-settings-')), runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  await mkdir(join(rootDir, 'Notes')); const source = '# Keep ordinary writing\n'
  await writeFile(join(rootDir, 'Notes/note.md'), source)
  const a = await editorHostFixture(runtime.ctx, 'retention-settings'), b = await editorHostFixture(runtime.ctx, 'independent-retention-settings')
  const before = await a<RetentionConfiguration>('retention.configuration')
  assert.deepEqual(before.value, defaultRetention)
  assert.equal((await a<RetentionStatus>('retention.run')).phase, 'disabled')
  const after = await a<RetentionConfiguration>('retention.configure', { revision: before.revision, value: { historyEnabled: true, historyDays: 45, keepLatest: 5 } })
  assert.equal(after.value.historyEnabled, true); assert.equal(after.value.historyDays, 45)
  assert.equal(after.value.historyAllLocations, false); assert.equal(after.value.restoredEnabled, false); assert.equal(after.value.restoredDays, 30)
  assert.deepEqual((await b<RetentionConfiguration>('retention.configuration')).value, defaultRetention)
  await assert.rejects(a('retention.configure', { revision: before.revision, value: { historyEnabled: false } }), /revision|changed|stale/i)
  for (const value of [{ historyDays: 0 }, { trashDays: 0 }, { restoredDays: 0 }, { restoredEnabled: 'yes' }, { historyAllLocations: 'yes' }, { keepLatest: 0 }, { keepLatest: 1001 }, { unknown: true }])
    await assert.rejects(a('retention.configure', { revision: after.revision, value }))
  const result = await a<RetentionStatus>('retention.run'); assert.equal(result.phase, 'ready', JSON.stringify(result))
  assert.equal(await readFile(join(rootDir, 'Notes/note.md'), 'utf8'), source)
  await a('retention.configure', { revision: after.revision, value: { historyEnabled: false } })
  assert.equal((await a<RetentionStatus>('retention.status')).phase, 'disabled')
  assert.equal(runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})
