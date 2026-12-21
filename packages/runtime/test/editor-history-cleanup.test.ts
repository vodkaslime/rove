import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createDesktopRuntime } from './desktop-runtime.js'
import { editorHostFixture } from './editor-host-fixture.js'
import type { HistoryRetentionList, HistoryRetentionPreview, HistoryRetentionResult } from '../../editor/src/shared/history-retention.js'
import type { NoteRecord } from '../../editor/src/shared/document.js'

test('original editor Host routes review, selected cleanup and pending recovery through the existing repository', async t => {
  const rootDir = await mkdtemp(resolve('../../.artifacts/history-retention-host-')), runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(() => runtime.dispose())
  const call = await editorHostFixture(runtime.ctx, 'retention')
  let native = await call<NoteRecord>('notes.create', { title: 'Retained note' })
  for (let index = 0; index < 3; index++) native = await call<NoteRecord>('notes.save', { path: native.path, version: native.version, document: { ...native.document, title: 'Saved ' + index } })
  let source = await call<{ path: string; version: string }>('files.createMarkdown', { title: 'Retained source' })
  for (let index = 0; index < 3; index++) source = { ...source, ...await call<{ version: string }>('save', { path: source.path, version: source.version, text: '# Saved ' + index }) }
  for (const path of [native.path, source.path]) {
    const original = await readFile(join(rootDir, path), 'utf8')
    const preview = await call<HistoryRetentionPreview>('history.previewCleanup', { path, options: { olderThanDays: 0, keepLatest: 1 } })
    assert.ok(preview.entries.length >= 2); assert.equal(preview.protected, 1)
    const row = preview.entries.at(-1)!
    const result = await call<HistoryRetentionResult>('history.clean', { preview, selected: [row.key] })
    assert.deepEqual(result.deleted, [row.key]); assert.equal(result.pending, undefined)
    await assert.rejects(readFile(join(rootDir, row.files[0]!.path)), { code: 'ENOENT' })
    assert.equal(await readFile(join(rootDir, path), 'utf8'), original)
    await assert.rejects(call('history.clean', { preview, selected: [row.key] }), /changed/)
  }
  assert.deepEqual(await call<HistoryRetentionList>('history.pendingCleanup'), { entries: [], errors: [] })
  await assert.rejects(call('history.resumeCleanup', { key: '../outside' }), /damaged/)
  assert.equal(runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})
