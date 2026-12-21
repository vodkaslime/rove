import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { encodeReadingSite, type ReadingSite, type ReadingSiteLabels } from '../src/shared/document-site.js'
import { readDocumentArchive, MAX_TRANSFER_BYTES } from '../src/shared/document-portability.js'

const labels: ReadingSiteLabels = { language: 'en', documents: 'Documents', search: 'Search this collection', noResults: 'No matching documents', results: '{count} matching documents', skip: 'Skip to document', close: 'Close navigation', readme: 'Open index.html.' }
const site = (): ReadingSite => ({ title: 'Reading together', pages: [
  { path: 'index.html', title: 'First', body: '<h1>First</h1><a href="note-1.html#passage-0">Next</a>', style: 'h1{line-height:1.3}', text: 'First visible body' },
  { path: 'note-1.html', title: 'Second', body: '<h2 id="passage-0">Second</h2><img src="assets/file-0.png">', style: '', text: 'A searchable second note' },
], assets: new Map([['assets/file-0.png', new Uint8Array([1, 7, 8, 2])]]), warnings: ['Static reading copies.'] })

test('a reading collection packages relative pages, local search and exact attachments without original source files', () => {
  const value = site(), before = structuredClone(value), files = readDocumentArchive(encodeReadingSite(value, labels))
  assert.deepEqual(Object.keys(files).sort(), ['README.txt', 'assets/file-0.png', 'index.html', 'note-1.html', 'site-data.js', 'site.css', 'site.js'].sort())
  assert.deepEqual(files['assets/file-0.png'], before.assets.get('assets/file-0.png'))
  const text = (path: string) => new TextDecoder().decode(files[path])
  assert.match(text('index.html'), /href="note-1.html#passage-0"/)
  assert.match(text('note-1.html'), /href="note-1.html" aria-current="page"/)
  assert.match(text('index.html'), /src="site-data.js" defer/)
  assert.match(text('index.html'), /default-src &#39;none&#39;/)
  const context: Record<string, unknown> = {}; runInNewContext(text('site-data.js'), context)
  assert.deepEqual(JSON.parse(JSON.stringify(context.roveReadingSite)), {
    pages: value.pages.map(({ path, title, text }) => ({ path, title, text })), noResults: labels.noResults, results: labels.results,
  })
  assert.equal(text('README.txt'), 'Open index.html.\n\nStatic reading copies.\n')
  assert.deepEqual(value, before)
})

test('untrusted titles and search strings remain text, including closing tags and Unicode separators', () => {
  const value = site(), attack = '</script><img src=x onerror="globalThis.executed=true">\u2028\u2029'
  value.title = attack; value.pages[0]!.title = attack; value.pages[0]!.text = attack
  const files = readDocumentArchive(encodeReadingSite(value, { ...labels, language: 'zh-CN', search: '<Search>' }))
  const html = new TextDecoder().decode(files['index.html']), data = new TextDecoder().decode(files['site-data.js'])
  assert.ok(!html.includes('<img src=x')); assert.match(html, /&lt;Search&gt;/); assert.match(html, /lang="zh-CN"/)
  assert.ok(!data.includes('</script>')); assert.ok(!data.includes('\u2028')); assert.ok(!data.includes('\u2029'))
  const context: Record<string, any> = {}; runInNewContext(data, context)
  assert.equal(context.executed, undefined); assert.equal(context.roveReadingSite.pages[0].text, attack)
})

test('unsafe or duplicate output paths and expanded-size overflows refuse a reading website', () => {
  for (const path of ['../index.html', '/index.html', 'file:///etc/passwd', 'index.html']) {
    const value = site(); value.pages[1]!.path = path
    assert.throws(() => encodeReadingSite(value, labels), /Invalid reading website/)
  }
  for (const path of ['assets/../../secret', 'assets/site.js', 'site-data.js']) {
    const value = site(); value.assets = new Map([[path, new Uint8Array()]])
    assert.throws(() => encodeReadingSite(value, labels), /Invalid reading website/)
  }
  const value = site(); value.assets = new Map([['assets/file-0.bin', new Uint8Array(MAX_TRANSFER_BYTES)]])
  assert.throws(() => encodeReadingSite(value, labels), /limited to 64 MiB/)
})
