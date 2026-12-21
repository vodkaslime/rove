import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { readClipboardImages, completeDocumentClipboard } from '../electron/document-clipboard.js'

const token = '12345678-1234-4234-8234-123456789012'
const marked = '<p>Original image</p><!--rove-copy:' + token + '-->'
const clipboardItem: Parameters<typeof completeDocumentClipboard>[2] = data => ({ types: Object.keys(data),
  async getType(type: string) { if (!(data[type] instanceof Blob)) throw new Error('Unknown clipboard type'); return data[type] },
}) as ReturnType<Parameters<typeof completeDocumentClipboard>[2]>

test('outgoing clipboard replaces external HTML and preserves Chromium custom data and other formats', async () => {
  const custom = new Uint8Array([0, 255, 3, 0, 12]), png = new Uint8Array([137, 80, 78, 71])
  let current = [clipboardItem({ 'text/html': new Blob([marked + '\0']), 'text/plain': new Blob(['Exact text']),
    'chromium/x-web-custom-data': new Blob([custom]), 'image/png': new Blob([png]) })], writes = 0
  assert.equal(await completeDocumentClipboard({ token, html: '<p>Portable image</p>' }, {
    read: async () => current, write: async items => { writes++; current = items },
  }, clipboardItem), true)
  assert.equal(writes, 1)
  assert.equal(await (await current[0]!.getType('text/html')).text(), '<p>Portable image</p>')
  assert.equal(await (await current[0]!.getType('text/plain')).text(), 'Exact text')
  assert.deepEqual(new Uint8Array(await (await current[0]!.getType('chromium/x-web-custom-data')).arrayBuffer()), custom)
  assert.deepEqual(new Uint8Array(await (await current[0]!.getType('image/png')).arrayBuffer()), png)
})

test('outgoing clipboard refuses stale copies and a newer clipboard written during preparation', async () => {
  let writes = 0, reads = 0
  const old = clipboardItem({ 'text/html': new Blob([marked]) }), newer = clipboardItem({ 'text/html': new Blob(['New copy']) })
  const write = async () => { writes++ }
  assert.equal(await completeDocumentClipboard({ token, html: 'Portable' }, { read: async () => [newer], write }, clipboardItem), false)
  assert.equal(await completeDocumentClipboard({ token, html: 'Portable' }, { read: async () => ++reads === 1 ? [old] : [newer], write }, clipboardItem), false)
  assert.equal(await completeDocumentClipboard({ token, html: 'Portable' }, { read: async () => [], write }, clipboardItem), false)
  assert.equal(writes, 0)
})

test('outgoing clipboard bounds the complete payload and reports native write failure', async () => {
  let writes = 0
  const read = async () => [clipboardItem({ 'text/html': new Blob([marked]) })]
  await assert.rejects(completeDocumentClipboard({ token: 'invalid', html: '' }, { read, write: async () => { writes++ } }, clipboardItem), /Invalid/)
  await assert.rejects(completeDocumentClipboard({ token, html: 'x'.repeat(64 * 1024 * 1024 + 1) }, { read, write: async () => { writes++ } }, clipboardItem), /Invalid/)
  const large = clipboardItem({ 'text/html': new Blob([marked]), 'application/other': new Blob([new Uint8Array(64 * 1024 * 1024)]) })
  await assert.rejects(completeDocumentClipboard({ token, html: 'Portable' }, { read: async () => [large], write: async () => { writes++ } }, clipboardItem), /exceeds/)
  assert.equal(writes, 0)
  await assert.rejects(completeDocumentClipboard({ token, html: 'Portable' }, { read, write: async () => { throw new Error('Clipboard unavailable') } }, clipboardItem), /Clipboard unavailable/)
})

test('clipboard intake reads only image sources offered by the unchanged OS clipboard', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-clipboard-intake-'))
  try {
    const path = join(root, 'an image.png'), url = pathToFileURL(path).href
    const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
    await writeFile(path, bytes)
    const html = '<p>Before <img src="' + url + '"> after<img src="' + url + '"></p>'
    const files = await readClipboardImages(html, () => html + '\0', data => data.equals(bytes))
    assert.equal(files.length, 1); assert.equal(files[0]!.name, 'an image.png')
    assert.equal(files[0]!.mediaType, 'image/png'); assert.deepEqual(Buffer.from(files[0]!.data), bytes)
    await assert.rejects(readClipboardImages(html, () => '<p>different copy</p>', () => true), /clipboard changed/)
    let reads = 0
    await assert.rejects(readClipboardImages(html, () => ++reads === 1 ? html : '', () => true), /clipboard changed/)
    await assert.rejects(readClipboardImages(html, () => html, () => false), /not a supported image/)
    await writeFile(path, 'A text file is not an image')
    await assert.rejects(readClipboardImages(html, () => html, () => true), /not a supported image/)
    const link = join(root, 'link.png'); await symlink(path, link)
    const symlinkHtml = '<img src="' + pathToFileURL(link).href + '">'
    await assert.rejects(readClipboardImages(symlinkHtml, () => symlinkHtml, () => true))
    const remoteHtml = '<img src="file://other-computer/image.png">'
    await assert.rejects(readClipboardImages(remoteHtml, () => remoteHtml, () => true), /Unsupported/)
    assert.deepEqual(await readClipboardImages('<a href="' + url + '">file</a>', () => '<a href="' + url + '">file</a>', () => true), [])
  } finally { await rm(root, { recursive: true, force: true }) }
})
