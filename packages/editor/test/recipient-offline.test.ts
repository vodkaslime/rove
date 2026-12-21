import test from 'node:test'
import assert from 'node:assert/strict'
import { recipientShellPath } from '../src/recipient/offline-policy.js'

const origin = 'http://127.0.0.1:1234', paths = new Set(['/share/index.html', '/share/app.js', '/share/assets/font.woff2'])
const request = (path: string, method = 'GET', headers: Record<string, string> = {}) => ({ url: origin + path, method, headers: new Headers(headers) })

test('offline presentation only admits exact current public build paths and the canonical entry', () => {
  assert.equal(recipientShellPath(request('/share/'), origin, paths), '/share/index.html')
  assert.equal(recipientShellPath(request('/share/index.html'), origin, paths), '/share/index.html')
  assert.equal(recipientShellPath(request('/share/assets/font.woff2'), origin, paths), '/share/assets/font.woff2')
  for (const path of ['/share/unknown.js', '/share/build-inputs.json', '/share/app.js.map', '/collaborate/info', '/share/app.js?invite=secret', '/workspace', '/share/offline-worker.js']) assert.equal(recipientShellPath(request(path), origin, paths), undefined)
})
test('offline presentation never handles mutations, partial responses, credentials or different origins', () => {
  for (const method of ['HEAD', 'POST', 'PUT', 'DELETE']) assert.equal(recipientShellPath(request('/share/app.js', method), origin, paths), undefined)
  const headers: Record<string, string>[] = [{ authorization: 'Bearer secret' }, { range: 'bytes=0-8' }]
  for (const value of headers) assert.equal(recipientShellPath(request('/share/app.js', 'GET', value), origin, paths), undefined)
  for (const url of ['https://example.com/share/app.js', 'http://127.0.0.1:1235/share/app.js', 'http://secret@127.0.0.1:1234/share/app.js']) assert.equal(recipientShellPath({ ...request('/'), url }, origin, paths), undefined)
})
