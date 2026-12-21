import test from 'node:test'
import assert from 'node:assert/strict'
import { clipboardImageDownloads } from '../src/client/clipboard-images.js'

test('a clipboard gesture downloads duplicate sources once in order and continues after a failed source', async () => {
  const calls: string[] = [], pending: (() => void)[] = []
  const get = clipboardImageDownloads({ fetchWebImage(href) {
    calls.push(href)
    return { cancel() {}, result: new Promise<File>((resolve, reject) => pending.push(() => href === 'failed'
      ? reject(new Error('Transport failed for https://example.com/?token=secret'))
      : resolve(new File([href], href + '.png', { type: 'image/png' })))) }
  } })
  const first = get('first'), duplicate = get('first'), failed = get('failed'), last = get('last')
  assert.equal(first, duplicate)
  const refused = assert.rejects(failed, error => error instanceof Error && /pasted web image/.test(error.message) && !error.message.includes('secret'))
  await Promise.resolve(); assert.deepEqual(calls, ['first'])
  pending.shift()!(); assert.equal(await (await first).text(), 'first')
  await Promise.resolve(); assert.deepEqual(calls, ['first', 'failed'])
  pending.shift()!(); await refused; await Promise.resolve()
  assert.deepEqual(calls, ['first', 'failed', 'last'])
  pending.shift()!(); assert.equal(await (await last).text(), 'last')
})

test('clipboard image bounds refuse extra sources and oversized batches before publication', async () => {
  let requests = 0
  const get = clipboardImageDownloads({ fetchWebImage() { requests++; return { cancel() {}, result: Promise.resolve(new File(['image'], 'image.png')) } } })
  await Promise.all(Array.from({ length: 32 }, (_, i) => get(String(i))))
  await assert.rejects(get('extra'), /32 different/); assert.equal(requests, 32)
  await get('0'); assert.equal(requests, 32)
  let largeRequests = 0
  const large = clipboardImageDownloads({ fetchWebImage() {
    largeRequests++
    const file = new File(['image'], 'large.png')
    Object.defineProperty(file, 'size', { value: 40 * 1024 * 1024 })
    return { cancel() {}, result: Promise.resolve(file) }
  } })
  await large('first')
  await assert.rejects(large('second'), /64 MiB/)
  await assert.rejects(large('third'), /64 MiB/); assert.equal(largeRequests, 2)
})

test('queued clipboard downloads do not invent a route after the original session stops', async () => {
  let closed = false, finish!: (file: File) => void
  const get = clipboardImageDownloads({ fetchWebImage() {
    if (closed) throw new Error('The editor has stopped.')
    return { cancel() {}, result: new Promise<File>(resolve => { finish = resolve }) }
  } })
  const first = get('first'), next = get('next'), refused = assert.rejects(next, /stopped/)
  await Promise.resolve(); closed = true; finish(new File(['image'], 'image.png'))
  await first; await refused
})
