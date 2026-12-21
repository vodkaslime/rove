import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from './desktop-runtime.js'
import { editorHostFixture } from './editor-host-fixture.js'
import type { RetainedHistoryList, HistoryRetentionPreview, HistoryRetentionResult } from '../../editor/src/shared/history-retention.js'
import type { NoteRecord } from '../../editor/src/shared/document.js'

test('original Host discovers and cleans retained history without the source document', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-retained-history-host-')), runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const call = await editorHostFixture(runtime.ctx, 'retained-history')
  let native = await call<NoteRecord>('notes.create', { title: 'Retained note' })
  for (let index = 0; index < 3; index++) native = await call<NoteRecord>('notes.save', { path: native.path, version: native.version, document: { ...native.document, title: 'Saved ' + index } })
  await rm(join(rootDir, native.path))
  const list = await call<RetainedHistoryList>('history.retained', { offset: 0 })
  assert.equal(list.entries.length, 1); assert.deepEqual(list.errors, [])
  const preview = await call<HistoryRetentionPreview>('history.previewCleanup', { path: list.entries[0]!.namespace, options: { olderThanDays: 0, keepLatest: 1 } })
  assert.equal(preview.protected, 1); assert.equal(preview.entries.length, 2)
  const result = await call<HistoryRetentionResult>('history.clean', { preview, selected: preview.entries.map(row => row.key) })
  assert.equal(result.deleted.length, 2); assert.equal(result.pending, undefined)
  for (const row of preview.entries) await assert.rejects(readFile(join(rootDir, row.files[0]!.path)), { code: 'ENOENT' })
  assert.equal((await call<RetainedHistoryList>('history.retained')).entries[0]!.versions, 1)
  assert.equal(runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})
