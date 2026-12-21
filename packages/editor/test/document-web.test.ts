import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { WebRuntime, type WebFetchResult } from '@deepseek-ai/dsh-web'
import { DocumentWebScope, pageDetails } from '../src/host/document-web.js'
import { webAddress, webEmbed, webLinkParagraph } from '../src/shared/document-web.js'
import { documentText, type DocumentBlock } from '../src/shared/document.js'
import { fromEditorBlocks, toEditorBlocks } from '../src/client/document-block-conversion.js'

const html = (content: string, statusCode = 200): WebFetchResult => ({ url: 'https://example.org/article', statusCode, body: { kind: 'html', content }, truncated: false })

test('web addresses and supported players reject executable URLs, credential leakage and lookalike hosts', () => {
  assert.equal(webAddress(' https://example.org/a b?q=1 '), 'https://example.org/a%20b?q=1')
  for (const value of ['javascript:alert(1)', 'data:text/html,x', 'file:///tmp/test', 'https://user:secret@example.org', 'https://example.org/\nnext', '', 'x'.repeat(4097)]) assert.throws(() => webAddress(value))
  for (const value of ['https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ', 'https://evil.test/youtu.be/dQw4w9WgXcQ', 'https://youtube.com:8443/watch?v=dQw4w9WgXcQ', 'http://youtu.be/dQw4w9WgXcQ', 'https://youtu.be/short', 'https://vimeo.com.evil.test/123']) assert.equal(webEmbed(value), undefined)
  assert.equal(webEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1h2m3s')?.src, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0&start=3723')
  assert.equal(webEmbed('https://youtu.be/dQw4w9WgXcQ?start=90')?.src.endsWith('&start=90'), true)
  assert.equal(webEmbed('https://youtube.com/shorts/dQw4w9WgXcQ')?.id, 'dQw4w9WgXcQ')
  assert.equal(webEmbed('https://youtube.com/live/dQw4w9WgXcQ?t=999999')?.src.includes('start='), false)
  assert.equal(webEmbed('https://vimeo.com/12345/abcdef1234')?.src, 'https://player.vimeo.com/video/12345?dnt=1&h=abcdef1234')
  assert.equal(webEmbed('https://player.vimeo.com/video/12345?h=abcdef1234')?.src, 'https://player.vimeo.com/video/12345?dnt=1&h=abcdef1234')
})

test('inert metadata extraction decodes HTML entities, skips script/template data and bounds returned text', () => {
  const details = pageDetails(html('<title>Fallback &amp; title</title><meta property="og:title" content=" Preferred &amp; title "><meta name="description" content="First\n description"><meta property="og:description" content="Better &lt;description&gt;"><meta property="og:site_name" content="Example"><script><meta property="og:title" content="script"></script><template><meta property="og:title" content="template"></template>'))
  assert.deepEqual(details, { href: 'https://example.org/article', title: 'Preferred & title', description: 'Better <description>', siteName: 'Example' })
  assert.equal(pageDetails(html('<template><meta property="og:title" content="ignored"></template><title>Visible &amp; title</title>')).title, 'Visible & title')
  assert.equal(pageDetails(html('<meta property="og:title" content="' + 'x'.repeat(800) + '">')).title.length, 500)
  assert.equal(pageDetails(html('<div>'.repeat(12000) + '<meta name="description" content="Deep content">')).description, 'Deep content')
  assert.equal(pageDetails({ ...html(''), body: { kind: 'text', content: 'Text\n' + 'a'.repeat(3000) } }).description.length, 2000)
  assert.throws(() => pageDetails(html('Not found', 404)), /usable content/)
  assert.throws(() => pageDetails({ ...html(''), url: 'javascript:alert(1)' }))
})

test('bookmarks use the original selected WebRuntime provider and release it through Cordis', async t => {
  const ctx = new Context(), runtime = new WebRuntime(ctx, { fetchProvider: 'selected' })
  t.after(() => ctx.fiber.dispose())
  runtime.registerFetchProvider({ id: 'unused', available: () => true, async fetch() { throw new Error('Wrong provider') } })
  let requested = ''
  const unregister = runtime.registerFetchProvider({ id: 'selected', available: () => true, async fetch(request, signal) { requested = request.url; assert.ok(signal); return html('<title>Selected page</title>') } })
  const scope = new DocumentWebScope(() => runtime)
  assert.equal((await scope.fetch('one', 'https://example.org/')).title, 'Selected page')
  assert.equal(requested, 'https://example.org/')
  unregister()
  await assert.rejects(scope.fetch('two', 'https://example.org/'), /not registered/)
  scope.dispose()
  await assert.rejects(scope.fetch('three', 'https://example.org/'), /stopped/)
})

test('cancellation settles a request even when a provider ignores its signal; late completion has no effect', async () => {
  let signal!: AbortSignal, finish!: (value: WebFetchResult) => void
  const scope = new DocumentWebScope(() => ({ fetch: (_request, incoming) => { signal = incoming!; return new Promise(resolve => { finish = resolve }) } }))
  const result = scope.fetch('pending', 'https://example.org/')
  const rejection = assert.rejects(result, /cancelled/)
  scope.cancel('pending'); assert.equal(signal.aborted, true)
  await rejection; finish(html('<title>Too late</title>'))
  scope.dispose()
})

test('scope disposal and admission bounds cancel all owned requests without starting extra work', async () => {
  const signals: AbortSignal[] = []
  const scope = new DocumentWebScope(() => ({ fetch: (_request, signal) => { signals.push(signal!); return new Promise(() => {}) } }))
  const first = scope.fetch('request-0', 'https://example.org/')
  await assert.rejects(scope.fetch('request-0', 'https://example.org/'), /Invalid/)
  await assert.rejects(scope.fetch('../invalid', 'https://example.org/'), /Invalid/)
  const all = [first, ...Array.from({ length: 7 }, (_, index) => scope.fetch('request-' + (index + 1), 'https://example.org/'))]
  await assert.rejects(scope.fetch('ninth', 'https://example.org/'), /Wait/)
  const results = Promise.allSettled(all)
  scope.dispose(); assert.equal(signals.length, 8); assert.equal(signals.every(signal => signal.aborted), true)
  assert.equal((await results).every(result => result.status === 'rejected'), true)
  await assert.rejects(new DocumentWebScope(() => undefined).fetch('missing', 'https://example.org/'), /unavailable/)
})

test('web cards remain searchable and preserve unknown data through editor conversion and static Markdown fallback', () => {
  const block: DocumentBlock = { id: 'bookmark', type: 'webLink', props: { href: 'https://example.org/', title: 'Useful page', description: 'A searchable description', display: 'embed', opaque: { keep: [1, true, null] } }, children: [{ id: 'child', type: 'paragraph', content: [{ type: 'text', text: 'Nested text', styles: {} }] }] }
  const original = structuredClone(block)
  assert.match(documentText([block]), /Useful page[\s\S]*A searchable description[\s\S]*https:\/\/example.org\/[\s\S]*Nested text/)
  assert.deepEqual(fromEditorBlocks(toEditorBlocks([block]), [block]), [{ ...block, children: block.children!.map(child => ({ ...child, props: {} })) }])
  const paragraph = webLinkParagraph(block)
  assert.equal(paragraph.type, 'paragraph'); assert.deepEqual(paragraph.children, block.children)
  assert.match(JSON.stringify(paragraph.content), /https:\/\/example.org\//)
  assert.deepEqual(block, original)
})
