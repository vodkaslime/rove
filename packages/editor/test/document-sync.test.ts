import test from 'node:test'
import assert from 'node:assert/strict'
import { planSync, syncEndpoint, validateSyncManifest, type SyncEntry } from '../src/shared/document-sync.js'

const entry = (value: string): SyncEntry => ({ hash: value.repeat(64), bytes: 4, kind: 'markdown' })
const a = entry('a'), b = entry('b'), c = entry('c')
test('synchronization separates unchanged sides, independent edits, additions and deletions', () => {
  const plan = planSync({ 'Notes/edit.md': a, 'Notes/remove.md': b, 'Notes/remote.md': a },
    { 'Notes/edit.md': b, 'Notes/new.md': a, 'Notes/remote.md': a },
    { 'Notes/edit.md': a, 'Notes/remove.md': b, 'Notes/remote.md': c, 'Notes/other.md': c })
  assert.deepEqual(plan.push.map(row => [row.path, row.entry?.hash]), [['Notes/edit.md', b.hash], ['Notes/new.md', a.hash], ['Notes/remove.md', undefined]])
  assert.deepEqual(plan.pull.map(row => row.path), ['Notes/other.md', 'Notes/remote.md']); assert.deepEqual(plan.conflicts, [])
})
test('divergent edits and delete/edit conflicts require choices bound to all three versions', () => {
  const base = { 'Notes/a.md': a }, local = { 'Notes/a.md': b }, remote = { 'Notes/a.md': c }
  const conflict = planSync(base, local, remote).conflicts[0]!
  assert.equal(planSync(base, local, remote, [{ ...conflict, choice: 'remote' }]).pull.length, 1)
  assert.equal(planSync(base, local, remote, [{ ...conflict, choice: 'local' }]).push.length, 1)
  const both = planSync(base, local, remote, [{ ...conflict, choice: 'both' }])
  assert.deepEqual(both.copies, [conflict]); assert.deepEqual(both.push, [{ path: 'Notes/a.md', entry: b }]); assert.equal(both.pull.length, 0)
  assert.equal(planSync(base, local, remote, [{ ...conflict, remote: a, choice: 'local' }]).conflicts.length, 1)
  assert.equal(planSync(base, {}, remote).conflicts.length, 1)
  assert.equal(planSync(base, local, {}).conflicts.length, 1)
  assert.equal(planSync({}, local, remote).conflicts.length, 1)
  assert.deepEqual(planSync(base, local, local).equal, ['Notes/a.md'])
})
test('remote manifests cannot select outside paths, case aliases, file ancestors or unbounded payloads', () => {
  const value = { format: 'rove-document-sync', version: 1, libraryId: crypto.randomUUID(), folders: ['Notes'], files: { 'Notes/a.md': a } }
  assert.equal(validateSyncManifest(value).files['Notes/a.md']?.hash, a.hash)
  for (const files of [{ '../outside.md': a }, { 'Other/a.md': a }, { 'Notes/a.md': a, 'Notes/A.md': b },
    { 'Notes/a.md': a, 'Notes/a.md/nested.md': b }, { 'Notes/a.md': { ...a, bytes: 300 * 1024 * 1024 } }])
    assert.throws(() => validateSyncManifest({ ...value, files }), /invalid/)
  assert.equal(syncEndpoint('https://example.com/dav'), 'https://example.com/dav/')
  assert.equal(syncEndpoint('http://127.0.0.1:3210'), 'http://127.0.0.1:3210/')
  for (const url of ['http://example.com', 'https://user:password@example.com', 'https://example.com/?token=secret', 'file:///tmp/notes']) assert.throws(() => syncEndpoint(url), /HTTPS/)
})
