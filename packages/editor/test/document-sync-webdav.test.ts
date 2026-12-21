import test from 'node:test'
import assert from 'node:assert/strict'
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment'
import { DocumentWebDav } from '../src/host/document-sync-webdav.js'

const token = '<opaquelocktoken:fixture>'
const lock = '<D:prop xmlns:D="DAV:"><D:lockdiscovery><D:activelock><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype><D:depth>0</D:depth><D:timeout>Second-299</D:timeout><D:locktoken><D:href>opaquelocktoken:fixture</D:href></D:locktoken></D:activelock></D:lockdiscovery></D:prop>'
const invalid = {
  missing: lock.replace('<D:timeout>Second-299</D:timeout>', ''),
  shared: lock.replace('<D:exclusive/>', '<D:shared/>'),
  mismatched: lock.replace('opaquelocktoken:fixture', 'opaquelocktoken:another-owner'),
  infinite: lock.replace('Second-299', 'Infinite'),
  excessive: lock.replace('Second-299', 'Second-3600'),
  expired: lock.replace('Second-299', 'Second-0'),
  malformed: '<D:prop xmlns:D="DAV:"><',
  entity: '<!DOCTYPE prop [<!ENTITY outside SYSTEM "file:///not-readable-by-lock-parser">]>' + lock,
  oversized: lock + ' '.repeat(64 * 1024),
}

for (const [name, body] of Object.entries(invalid)) test('an invalid ' + name + ' WebDAV lease cannot authorize publication and releases its known token', async t => {
  const requests: { url: string; method: string; token: string | null }[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const method = options?.method ?? 'GET'
    requests.push({ url: String(input), method, token: new Headers(options?.headers).get('lock-token') })
    if (method === 'LOCK') return new Response(body, { status: 200, headers: { 'Lock-Token': token } })
    if (method === 'UNLOCK') return new Response(null, { status: 204 })
    throw new Error('An invalid lease must not read or publish the manifest.')
  })
  const remote = new DocumentWebDav({ enabled: true, endpoint: 'https://example.test/library/', username: '', password: '', intervalSeconds: 60 }, {} as AttachmentStore, new AbortController().signal)
  await assert.rejects(remote.publish({ format: 'rove-document-sync', version: 1, libraryId: crypto.randomUUID(), folders: ['Notes'], files: {} }, {}), /invalid synchronization lock/)
  assert.deepEqual(requests.map(request => request.method), ['LOCK', 'UNLOCK'])
  assert.ok(requests.every(request => request.url === 'https://example.test/library/rove-notes-sync-v1/index.json'))
  assert.equal(requests[1]!.token, token)
})
