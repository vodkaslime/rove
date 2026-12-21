import test from 'node:test'
import assert from 'node:assert/strict'
import { DocumentResources } from '../src/client/document-resources.js'
import { attachmentMediaType, documentAsset } from '../src/shared/media.js'
import type { Request } from '../src/client/controller.js'

const url = 'rove-asset:' + encodeURIComponent('Notes/assets/' + 'a'.repeat(64) + '/clip.wav') + '#audio%2Fwav'

test('image remounts reuse requests within a pixel-bounded working set and invalidation releases idle originals', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Image'), images: { src: string }[] = []
  let width = 1024, reads = 0, content = 'image'
  class ImageStub {
    src = ''; decoding = ''; complete = true; naturalWidth = width; naturalHeight = width
    constructor() { images.push(this) }
    removeAttribute() { this.src = '' }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: ImageStub })
  const resources = new DocumentResources((async (_method, args) => {
    if (args!.length !== 1) reads++
    return { data: btoa(content), bytes: content.length, version: content }
  }) as Request)
  const ref = (name: string) => url.replace('clip.wav', name + '.png').replace('audio%2Fwav', 'image%2Fpng')
  try {
    const first = resources.acquire(ref('first')), before = await first.url
    first.release()
    const remount = resources.acquire(ref('first'))
    assert.equal(await remount.url, before); assert.equal(reads, 1)
    remount.release(); content = 'new image'
    const changed = resources.acquire(ref('first')), changedUrl = await changed.url
    assert.notEqual(changedUrl, before); assert.equal(reads, 2)
    assert.equal(await (await fetch(changedUrl)).text(), content)
    await assert.rejects(fetch(before))
    changed.release(); resources.invalidate(documentAsset(ref('first'))!.path)
    await assert.rejects(fetch(changedUrl))

    const active = resources.acquire(ref('active')), activeUrl = await active.url
    width = 2048
    const second = resources.acquire(ref('second')), secondUrl = await second.url
    second.release()
    const third = resources.acquire(ref('third')), thirdUrl = await third.url
    third.release()
    await assert.rejects(fetch(secondUrl))
    assert.equal((await fetch(activeUrl)).status, 200)
    assert.equal((await fetch(thirdUrl)).status, 200)
    active.release()
    width = 4096
    const large = resources.acquire(ref('large')), largeUrl = await large.url
    large.release(); await assert.rejects(fetch(largeUrl))
    resources.dispose()
    await assert.rejects(fetch(activeUrl)); await assert.rejects(fetch(thirdUrl))

    width = 1024
    let resume!: () => void
    const gate = new Promise<void>(resolve => { resume = resolve })
    const delayed = new DocumentResources((async (_method, args) => {
      if (args!.length === 1) await gate
      return { data: btoa('image'), bytes: 5, version: 'v1' }
    }) as Request)
    const seed = delayed.acquire(ref('pending')), seedUrl = await seed.url
    seed.release()
    const pending = delayed.acquire(ref('pending'))
    pending.release(); resume()
    await assert.rejects(pending.url, /closed/); await assert.rejects(fetch(seedUrl))
    delayed.dispose()
    assert.ok(images.every(image => image.src === ''))
  } finally {
    resources.dispose()
    if (original) Object.defineProperty(globalThis, 'Image', original)
    else Reflect.deleteProperty(globalThis, 'Image')
  }
})

test('media panes share exact bytes until the last lease closes, while a fresh read can coexist with an older player', async () => {
  const bytes = Buffer.alloc(600000, 13); let reads = 0, version = 'v1'
  const resources = new DocumentResources((async (_method, args) => {
    reads++
    const offset = args!.offset as number
    return { data: bytes.subarray(offset, offset + (args!.length as number)).toString('base64'), bytes: bytes.length, version }
  }) as Request)
  const first = resources.acquire(url), second = resources.acquire(url)
  const original = await first.url
  assert.equal(await second.url, original); assert.equal(reads, 2)
  assert.deepEqual(Buffer.from(await (await fetch(original)).arrayBuffer()), bytes)
  first.release(); assert.equal((await fetch(original)).status, 200)
  version = 'v2'; bytes.fill(21)
  const refreshed = resources.acquire(url, true), next = await refreshed.url
  assert.notEqual(next, original); assert.equal(reads, 4)
  assert.equal(new Uint8Array(await (await fetch(original)).arrayBuffer())[0], 13)
  assert.equal(new Uint8Array(await (await fetch(next)).arrayBuffer())[0], 21)
  second.release(); await assert.rejects(fetch(original))
  refreshed.release(); await assert.rejects(fetch(next))
  resources.dispose()
})

test('closing an attachment during reading cancels publication, and changes between chunks cannot produce mixed bytes', async () => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const delayed = new DocumentResources((async () => { await gate; return { data: 'eA==', bytes: 1, version: 'v1' } }) as Request)
  const pending = delayed.acquire(url)
  pending.release(); release()
  await assert.rejects(pending.url, /closed/); delayed.dispose()
  const changing = new DocumentResources((async (_method, args) => ({ data: Buffer.alloc(args!.offset ? 1 : 512 * 1024).toString('base64'), bytes: 512 * 1024 + 1, version: args!.offset ? 'new' : 'old' })) as Request)
  const mixed = changing.acquire(url)
  await assert.rejects(mixed.url, /changed/); mixed.release(); changing.dispose()
})

test('pinned image URLs survive player release but all local URLs are revoked on session disposal', async () => {
  const resources = new DocumentResources((async () => ({ data: '', bytes: 0, version: 'empty' })) as Request)
  const original = await resources.resolve(url), player = resources.acquire(url)
  assert.equal(await player.url, original); player.release()
  assert.equal((await fetch(original)).status, 200)
  resources.dispose(); await assert.rejects(fetch(original))
  await assert.rejects(resources.acquire(url).url, /stopped/)
  const external = new DocumentResources((async () => { throw new Error('Unexpected read') }) as Request)
  assert.equal(await external.acquire('https://example.test/video.webm').url, 'https://example.test/video.webm')
  await assert.rejects(external.acquire('file:///etc/passwd').url, /Unsupported/)
  external.dispose()
})

test('attachment references and MIME fallback preserve local ownership and ordinary format detection', () => {
  assert.equal(documentAsset(url)?.name, 'clip.wav')
  assert.equal(documentAsset(url)?.mediaType, 'audio/wav')
  assert.throws(() => documentAsset('rove-asset:' + encodeURIComponent('Notes/assets/' + 'a'.repeat(64) + '/../outside')), /Invalid/)
  assert.equal(attachmentMediaType('Report.PDF', ''), 'application/pdf')
  assert.equal(attachmentMediaType('clip.webm', 'application/octet-stream'), 'video/webm')
  assert.equal(attachmentMediaType('voice.webm', 'audio/webm'), 'audio/webm')
  assert.equal(attachmentMediaType('other.bin', ''), 'application/octet-stream')
})

test('export reads original local Blob bytes without fetching object URLs and cancels a disposed lease', async () => {
  const resources = new DocumentResources((async () => ({ data: 'aGVsbG8=', bytes: 5, version: 'one' })) as Request)
  const lease = resources.acquireBlob(url)
  assert.equal(await (await lease.blob).text(), 'hello'); lease.release()
  await assert.rejects(resources.acquireBlob('https://example.test/media.wav').blob, /Only local/)
  const pending = resources.acquireBlob(url); pending.release()
  await assert.rejects(pending.blob, /closed/); resources.dispose()
})

test('inline PDF bytes share an attachment download lease; explicit retry rereads without revoking the older view', async () => {
  let reads = 0
  const resources = new DocumentResources((async () => { reads++; return { data: btoa('pdf-' + reads), bytes: 5, version: 'v' + reads } }) as Request)
  const download = resources.acquire(url), preview = resources.acquireBlob(url, false)
  const original = await download.url
  assert.equal(await (await preview.blob).text(), 'pdf-1'); assert.equal(reads, 1)
  preview.release(); assert.equal(await (await fetch(original)).text(), 'pdf-1')
  const retry = resources.acquireBlob(url)
  assert.equal(await (await retry.blob).text(), 'pdf-2'); assert.equal(reads, 2)
  retry.release(); download.release(); await assert.rejects(fetch(original)); resources.dispose()
})

test('repair invalidates every MIME reference to an original without revoking active players or unrelated resources', async () => {
  const path = documentAsset(url)!.path, alias = url.replace('audio%2Fwav', 'application%2Foctet-stream')
  const other = url.replace('clip.wav', 'other.wav')
  let content = 'old', reads = 0
  const resources = new DocumentResources((async () => { reads++; return { data: btoa(content), bytes: content.length, version: content } }) as Request)
  const first = resources.acquire(url), second = resources.acquire(alias), unaffected = resources.acquire(other)
  const [old, oldAlias, otherUrl] = await Promise.all([first.url, second.url, unaffected.url])
  const changes: string[] = []
  const remove = resources.subscribe(url, () => changes.push('player'))
  resources.subscribe(alias, () => changes.push('file'))
  resources.subscribe(other, () => changes.push('unrelated'))
  content = 'new'; resources.invalidate(path)
  assert.deepEqual(changes, ['player', 'file']); assert.equal(resources.revision(alias), 1)
  const fresh = resources.acquire(url), freshAlias = resources.acquire(alias), same = resources.acquire(other)
  assert.notEqual(await fresh.url, old); assert.notEqual(await freshAlias.url, oldAlias)
  assert.equal(await same.url, otherUrl); assert.equal(reads, 5)
  assert.equal(await (await fetch(old)).text(), 'old')
  assert.equal(await (await fetch(await fresh.url)).text(), 'new')
  first.release(); second.release(); await assert.rejects(fetch(old)); await assert.rejects(fetch(oldAlias))
  remove(); const stop = resources.subscribe(url, () => changes.push('replacement')); remove()
  resources.invalidate(path); assert.deepEqual(changes, ['player', 'file', 'file', 'replacement'])
  stop(); fresh.release(); freshAlias.release(); same.release(); unaffected.release(); resources.dispose()
  resources.invalidate(path); assert.equal(changes.length, 4)
})

test('a repaired original can be read while an older failed read is still completing', async () => {
  let reject!: (error: Error) => void, reads = 0
  const resources = new DocumentResources((async () => ++reads === 1 ? new Promise((_resolve, fail) => { reject = fail }) : { data: 'b2s=', bytes: 2, version: 'restored' }) as Request)
  const before = resources.acquire(url), failed = assert.rejects(before.url, /missing/)
  resources.invalidate(documentAsset(url)!.path)
  const after = resources.acquire(url), restored = await after.url
  reject(new Error('missing')); await failed
  const shared = resources.acquire(url)
  assert.equal(await shared.url, restored); assert.equal(reads, 2)
  before.release(); after.release(); shared.release(); resources.dispose()
})
