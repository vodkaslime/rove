import test from 'node:test'
import assert from 'node:assert/strict'
import { DocumentBuffer } from '../src/client/document-buffer.js'
import type { Request } from '../src/client/controller.js'
import type { NoteRecord } from '../src/shared/document.js'
import { isSaveConflict, saveFailureMessage } from '../src/shared/save-errors.js'

test('save failures distinguish original version guards from paths and malformed responses', () => {
  for (const detail of ['FS_STALE_VERSION', 'The document changed outside this editor. Your changes are retained.',
    'The file changed. Reload or compare its current version before saving.',
    'cannot write "/notes.md": file changed since it was read', 'cannot write "/notes.md": file no longer exists',
    'cannot overwrite existing "/notes.md" without reading it first']) assert.equal(isSaveConflict(detail), true, detail)
  for (const detail of ["EACCES: permission denied, mkdir '/notes/version.md.tmpdir'", "ENOSPC: no space left, write '/notes/stale.md'",
    'The file save did not return a version. Your draft is retained.', "EIO: read '/notes/changed-versions.md'"])
    assert.equal(isSaveConflict(detail), false, detail)
  assert.match(saveFailureMessage('EPERM: operation not permitted')!, /permissions/)
  assert.match(saveFailureMessage('EDQUOT: disk quota exceeded')!, /Storage is full/)
  assert.match(saveFailureMessage('EROFS: read-only file system')!, /read-only/)
  assert.equal(saveFailureMessage('Unknown provider failure'), undefined)
})

test('a permission failure for a version-named document remains retryable and retains subsequent typing', async () => {
  let record: NoteRecord = { path: 'Notes/version-notes.rove.json', version: 'one', document: {
    format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Before',
    createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [],
  } }
  let writable = false
  const request = (async (_method: string, args: Record<string, unknown>) => {
    if (!writable) throw new Error("EACCES: permission denied, mkdir '/workspace/Notes/version-notes.rove.json.tmpdir'")
    assert.equal(args.version, record.version)
    record = { ...record, version: 'two', document: args.document as NoteRecord['document'] }
    return structuredClone(record)
  }) as Request
  const buffer = new DocumentBuffer(record, 0, request, () => {})
  try {
    buffer.update({ title: 'First typing' }); await buffer.flush()
    assert.equal(buffer.getSnapshot().dirty, true)
    assert.equal(buffer.getSnapshot().conflict, false, 'filesystem permissions must not become a version conflict')
    buffer.update({ title: 'Latest typing' }); writable = true; await buffer.flush()
    assert.equal(record.document.title, 'Latest typing')
    assert.equal(buffer.getSnapshot().dirty, false)
  } finally { await buffer.dispose() }
})
