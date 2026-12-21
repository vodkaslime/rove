import test from 'node:test'
import assert from 'node:assert/strict'
import { InlinePdfSession, pdfInitialPage } from '../src/client/inline-pdf-session.js'
import type { PdfPresentationBinding } from '../src/client/inline-pdf-session.js'

function fixture() {
  const provider = new AbortController(), bytes = Promise.withResolvers<Blob>(), loaded = Promise.withResolvers<any>()
  let starts = 0, releases = 0, disposals = 0, failed: ((error: any) => void) | undefined
  const binding: PdfPresentationBinding = { signal: provider.signal, presentation: {
    openPdf: (_bytes, signal, failure) => { starts++; failed = failure; signal.addEventListener('abort', () => loaded.reject(signal.reason), { once: true }); return { document: loaded.promise, dispose: async () => { disposals++ } } },
    renderPdfPage: async () => { throw new Error('Rendering belongs to the original provider.') },
  } }
  return { provider, bytes, loaded, binding, lease: { blob: bytes.promise, release: () => { releases++ } }, failure: (error: Error) => failed!(error), counts: () => ({ starts, releases, disposals }) }
}

test('leaving a preview during a pending attachment read prevents a PDF worker and releases the lease once', async () => {
  const f = fixture(), owner = new InlinePdfSession(f.binding, f.lease, () => assert.fail('Unexpected failure'))
  const rejected = assert.rejects(owner.document)
  owner.dispose(); owner.dispose(); f.bytes.resolve(new Blob(['pdf']))
  await rejected
  assert.deepEqual(f.counts(), { starts: 0, releases: 1, disposals: 0 })
})

test('provider withdrawal cancels a loaded document and cannot revive the old session', async () => {
  const f = fixture(), owner = new InlinePdfSession(f.binding, f.lease, () => assert.fail('Unexpected failure'))
  f.bytes.resolve(new Blob(['pdf'])); f.loaded.resolve({ numPages: 2 })
  assert.equal((await owner.document).numPages, 2)
  f.provider.abort(); owner.dispose()
  assert.equal(owner.signal.aborted, true)
  assert.deepEqual(f.counts(), { starts: 1, releases: 1, disposals: 1 })
})

test('pending PDF parsing is aborted by preview removal and rejects late results', async () => {
  const f = fixture(), owner = new InlinePdfSession(f.binding, f.lease, () => assert.fail('Unexpected failure'))
  const rejected = assert.rejects(owner.document)
  f.bytes.resolve(new Blob(['pdf'])); await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.counts().starts, 1)
  owner.dispose(); f.loaded.resolve({ numPages: 2 }); await rejected
  assert.deepEqual(f.counts(), { starts: 1, releases: 1, disposals: 1 })
})

test('file failure releases bytes; original password errors remain distinguishable', async () => {
  const f = fixture(), owner = new InlinePdfSession(f.binding, f.lease, () => {})
  const rejected = assert.rejects(owner.document, /missing/)
  f.bytes.reject(new Error('missing')); await rejected
  assert.deepEqual(f.counts(), { starts: 0, releases: 1, disposals: 0 })
  const p = fixture(), password = new InlinePdfSession(p.binding, p.lease, () => {})
  const error = new Error('protected'); error.name = 'PasswordException'
  const protectedResult = assert.rejects(password.document, value => value === error)
  p.bytes.resolve(new Blob(['pdf'])); await new Promise(resolve => setImmediate(resolve)); p.loaded.reject(error)
  await protectedResult
  assert.deepEqual(p.counts(), { starts: 1, releases: 1, disposals: 1 })
})

test('fatal worker failure after loading reaches the view and disposes the original session', async () => {
  const f = fixture(), errors: unknown[] = [], owner = new InlinePdfSession(f.binding, f.lease, error => errors.push(error))
  f.bytes.resolve(new Blob(['pdf'])); f.loaded.resolve({ numPages: 2 }); await owner.document
  const error = new Error('worker'); f.failure(error); f.failure(error)
  assert.deepEqual(errors, [error]); assert.deepEqual(f.counts(), { starts: 1, releases: 1, disposals: 1 })
})

test('authored PDF page fragments accept positive exact integers and reject invalid values', () => {
  assert.equal(pdfInitialPage('page=2'), 2); assert.equal(pdfInitialPage('zoom=125&page=8'), 8)
  for (const fragment of [undefined, '', 'page=0', 'page=-1', 'page=1.5', 'page=99999999999999999999', 'notpage=2']) assert.equal(pdfInitialPage(fragment), 1)
})
