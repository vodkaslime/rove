import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { strToU8, zipSync } from 'fflate'
import mammoth from 'mammoth'
import { inspectWordDocument, externalWordResource, invalidWordDocument } from '../src/shared/document-word.js'
import { readDocumentArchive } from '../src/shared/document-portability.js'
import { ImportResources } from '../src/client/document-import-resources.js'

const source = await readFile(new URL('../../../tests/fixtures/word-import/word-field-guide.docx', import.meta.url))
const original = readDocumentArchive(source)
const fixture = (changes: Record<string, Uint8Array>) => zipSync({ ...original, ...changes })
test('a real Writer DOCX passes bounded preflight and contains embedded original image bytes', async () => {
  assert.equal(inspectWordDocument(source).length, 1)
  const picture = await readFile(new URL('../../../tests/fixtures/word-import/word-picture.png', import.meta.url))
  assert.ok(Object.entries(original).some(([name, value]) => name.startsWith('word/media/') && Buffer.from(value).equals(picture)))
  const converted = await mammoth.convertToHtml({ buffer: source }, { externalFileAccess: false })
  assert.match(converted.value, /<h1>/); assert.match(converted.value, /<table>/)
  assert.match(converted.value, /footnote/); assert.match(converted.value, /data:image\/png/)
  assert.equal(converted.messages.filter(message => message.type === 'error').length, 0)
})
test('corrupt and legacy/encrypted documents fail with actionable guidance', () => {
  for (const bytes of [new Uint8Array(), strToU8('not a Word document'), new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])])
    assert.throws(() => inspectWordDocument(bytes), { message: invalidWordDocument })
})
test('Word packages require an ordinary document content type and reject macro payloads', () => {
  assert.throws(() => inspectWordDocument(fixture({ 'word/vbaProject.bin': new Uint8Array([1]) })), { message: invalidWordDocument })
  assert.throws(() => inspectWordDocument(fixture({ '[Content_Types].xml': strToU8(new TextDecoder().decode(original['[Content_Types].xml']).replace('wordprocessingml.document.main+xml', 'ms-word.document.macroEnabled.main+xml')) })), { message: invalidWordDocument })
  assert.throws(() => inspectWordDocument(fixture({ '[Content_Types].xml': strToU8('<Types/>') })), { message: invalidWordDocument })
})
test('external image, file and template relationships are refused; hyperlinks stay ordinary links', () => {
  for (const target of ['file:///tmp/private.png', 'https://example.invalid/image.png', '//example.invalid/image.png']) {
    const xml = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="external" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" TargetMode="External" Target="' + target + '"/></Relationships>'
    assert.throws(() => inspectWordDocument(fixture({ 'word/_rels/document.xml.rels': strToU8(xml) })), { message: externalWordResource })
    assert.doesNotThrow(() => inspectWordDocument(fixture({ 'word/_rels/document.xml.rels': strToU8(xml.replace('/image"', '/hyperlink"')) })))
  }
})
test('untrusted XML rejects entities, invalid nesting and oversized parts before conversion', () => {
  for (const xml of ['<!DOCTYPE x [<!ENTITY external SYSTEM "file:///etc/passwd">]><x>&external;</x>', '<a><b></a>', '<x>\u0000</x>'])
    assert.throws(() => inspectWordDocument(fixture({ 'word/document.xml': strToU8(xml) })), { message: invalidWordDocument })
  assert.throws(() => inspectWordDocument(fixture({ 'word/document.xml': new Uint8Array(16 * 1024 * 1024 + 1) })), /16 MiB/)
})
test('Word preflight retains original traversal, collision, count and expansion bounds', () => {
  for (const extra of [{ '../outside': new Uint8Array() }, { 'word/DOCUMENT.xml': new Uint8Array() },
    Object.fromEntries(Array.from({ length: 2049 }, (_, index) => ['extra/' + index, new Uint8Array()])),
    { 'huge': new Uint8Array(64 * 1024 * 1024 + 1) }])
    assert.throws(() => inspectWordDocument(fixture(extra)), /limits/)
})
test('preview resources read exact selected bytes, deny network/disk fallback and release URLs', async () => {
  const file = new File([new Uint8Array(600000).fill(97)], 'large.png', { type: 'image/png' })
  const resources = new ImportResources(new Map([['selected.png', file]]))
  const lease = resources.files.acquireFileBlob('selected.png')
  assert.deepEqual(new Uint8Array(await (await lease.blob).arrayBuffer()), new Uint8Array(await file.arrayBuffer()))
  const url = await resources.files.resolveFileUrl('selected.png')
  assert.equal((await fetch(url)).status, 200)
  for (const target of ['https://example.invalid/media.png', 'file:///tmp/local.png', 'blob:unowned']) {
    await assert.rejects(resources.files.resolveFileUrl(target), /not included/)
    const denied = resources.files.acquireFileUrl(target); await assert.rejects(denied.url, /not included/); denied.release()
  }
  resources.dispose(); resources.dispose(); lease.release(); lease.release()
  await assert.rejects(fetch(url)); await assert.rejects(resources.files.resolveFileUrl('selected.png'), /stopped/)
})
test('closing an in-flight preview revokes late URLs instead of publishing a resource', async () => {
  const resources = new ImportResources(new Map([['image', new File([new Uint8Array(900000)], 'large.png')]]))
  const lease = resources.files.acquireFileUrl('image')
  resources.dispose(); await assert.rejects(lease.url, /closed/); lease.release()
})
